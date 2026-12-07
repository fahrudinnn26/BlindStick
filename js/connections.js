/**
 * connections.js — Manajemen Koneksi MQTT HiveMQ WSS, Web Serial API (9600 baud),
 * Mode Simulasi, dan Parser Payload JSON maupun Teks Lama.
 */

import {
  DEFAULT_THRESHOLDS,
  MQTT_CONFIG,
  SENSOR_LIMITS,
  SERIAL_CONFIG,
  STORAGE_KEYS,
  storage,
} from './config.js';

const MQTT_CDN_URLS = [
  'https://cdn.jsdelivr.net/npm/mqtt@5/dist/mqtt.min.js',
  'https://unpkg.com/mqtt/dist/mqtt.min.js',
];

let mqttLoadPromise = null;

/**
 * Muat MQTT.js hanya saat pengguna benar-benar menyambungkan MQTT (zero blocking saat refresh).
 */
function ensureMqttLibrary() {
  if (typeof window !== 'undefined' && typeof window.mqtt !== 'undefined') {
    return Promise.resolve(window.mqtt);
  }
  if (mqttLoadPromise) return mqttLoadPromise;

  const tryLoad = (url) =>
    new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = url;
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.onload = () => {
        if (typeof window.mqtt !== 'undefined') resolve(window.mqtt);
        else reject(new Error('MQTT global tidak tersedia'));
      };
      script.onerror = () => {
        script.remove();
        reject(new Error(`Gagal memuat ${url}`));
      };
      document.head.appendChild(script);
    });

  mqttLoadPromise = (async () => {
    for (const url of MQTT_CDN_URLS) {
      try {
        return await tryLoad(url);
      } catch {
        // Coba CDN cadangan berikutnya
      }
    }
    mqttLoadPromise = null;
    throw new Error('Gagal memuat library MQTT dari CDN.');
  })();

  return mqttLoadPromise;
}

/**
 * Parse baris konfirmasi (ACK) 2 arah dari firmware Arduino.
 * Mendukung:
 * - ACK:SET:<batasJarak>,<batasAir>,<batasGelap>
 * - ACK:MODE:<mode>
 *
 * @param {string} line
 * @returns {{ type: 'set', valid: boolean, jarak?: number, air?: number, gelap?: number, raw: string } | { type: 'mode', mode: string, raw: string } | null}
 */
export function parseAckMessage(line) {
  const clean = (line || '').trim();
  if (!clean) return null;

  const setMatch = clean.match(/^ACK:SET:(.*)$/i);
  if (setMatch) {
    const parts = setMatch[1].split(',').map((s) => s.trim());
    if (parts.length >= 3) {
      const jarak = parseInt(parts[0], 10);
      const air = parseInt(parts[1], 10);
      const gelap = parseInt(parts[2], 10);
      if (!Number.isNaN(jarak) && !Number.isNaN(air) && !Number.isNaN(gelap)) {
        return { type: 'set', valid: true, jarak, air, gelap, raw: clean };
      }
    }
    return { type: 'set', valid: false, raw: clean };
  }

  const modeMatch = clean.match(/^ACK:MODE:(.*)$/i);
  if (modeMatch) {
    return { type: 'mode', mode: modeMatch[1].trim(), raw: clean };
  }

  return null;
}

/**
 * Parse payload dari MQTT atau Serial USB.
 * Mendukung:
 * 1. JSON: {"jarak": 25, "air": 120, "cahaya": 450} (termasuk alias distance/water/light/ldr)
 * 2. Format Teks Lama: "Jarak: 25 | Air: 120 | Cahaya: 450"
 *
 * @param {string} line
 * @returns {{ jarak: number, air: number, cahaya: number, clean: string } | null}
 */
export function parseSensorPayload(line) {
  const clean = (line || '').trim();
  if (!clean) return null;

  // 1. Coba format JSON
  if (clean.startsWith('{') && clean.endsWith('}')) {
    try {
      const obj = JSON.parse(clean);
      const jarak = Number(obj.jarak ?? obj.distance ?? obj.distanceCm);
      const air = Number(obj.air ?? obj.water ?? obj.nilaiAir);
      const cahaya = Number(obj.cahaya ?? obj.light ?? obj.ldr ?? obj.nilaiCahaya);
      if (!Number.isNaN(jarak) && !Number.isNaN(air) && !Number.isNaN(cahaya)) {
        const rawBJarak = obj.bJarak ?? obj.batasJarak;
        const rawBAir = obj.bAir ?? obj.batasAir;
        const rawBGelap = obj.bGelap ?? obj.batasGelap;
        const bJarak = rawBJarak !== undefined ? parseInt(rawBJarak, 10) : NaN;
        const bAir = rawBAir !== undefined ? parseInt(rawBAir, 10) : NaN;
        const bGelap = rawBGelap !== undefined ? parseInt(rawBGelap, 10) : NaN;
        const hasEeprom = !Number.isNaN(bJarak) || !Number.isNaN(bAir) || !Number.isNaN(bGelap);
        const eepromThresholds = hasEeprom
          ? {
              jarak: Number.isNaN(bJarak) ? null : bJarak,
              air: Number.isNaN(bAir) ? null : bAir,
              gelap: Number.isNaN(bGelap) ? null : bGelap,
            }
          : null;
        return { jarak, air, cahaya, clean, eepromThresholds };
      }
    } catch {
      // Lanjut ke fallback regex teks
    }
  }

  // 2. Fallback format teks lama: Jarak: ... | Air: ... | Cahaya: ...
  const mJarak = clean.match(/Jarak:\s*(-?\d+(?:\.\d+)?)/i);
  const mAir = clean.match(/Air:\s*(-?\d+(?:\.\d+)?)/i);
  const mCahaya = clean.match(/Cahaya:\s*(-?\d+(?:\.\d+)?)/i);

  if (mJarak && mAir && mCahaya) {
    return {
      jarak: Math.round(parseFloat(mJarak[1])),
      air: Math.round(parseFloat(mAir[1])),
      cahaya: Math.round(parseFloat(mCahaya[1])),
      clean,
    };
  }

  return null;
}

export class ConnectionManager {
  constructor(callbacks = {}) {
    this.onStatusChange = callbacks.onStatusChange || (() => {});
    this.onData = callbacks.onData || (() => {});
    this.onAck = callbacks.onAck || (() => {});
    this.onRawMessage = callbacks.onRawMessage || (() => {});
    this.onConnectedAnnounce = callbacks.onConnectedAnnounce || (() => {});
    this.onError = callbacks.onError || (() => {});

    this.mode = 'offline'; // 'offline' | 'connecting' | 'mqtt' | 'usb' | 'sim'
    this.activeMqttTopic = storage.get(STORAGE_KEYS.mqttTopic, MQTT_CONFIG.defaultTopic);
    this.mqttClient = null;
    this.port = null;
    this.reader = null;
    this.writer = null;
    this.keepReading = false;
    this.simTimer = null;
    this.simGetter = null;
  }

  getMode() {
    return this.mode;
  }

  getActiveMqttTopic() {
    return this.activeMqttTopic || storage.get(STORAGE_KEYS.mqttTopic, MQTT_CONFIG.defaultTopic);
  }

  isConnected() {
    return this.mode === 'mqtt' || this.mode === 'usb' || this.mode === 'sim';
  }

  isSimulating() {
    return this.mode === 'sim';
  }

  hasSerialWriter() {
    return Boolean(this.writer);
  }

  _setMode(mode, label, detail = '') {
    this.mode = mode;
    this.onStatusChange(mode, label, detail);
  }

  _handleIncomingLine(line, sourceLabel) {
    const clean = (line || '').trim();
    if (!clean) return;

    // Tangkap balasan konfirmasi ACK:SET: / ACK:MODE: sebelum parsing JSON sensor
    const ack = parseAckMessage(clean);
    if (ack) {
      this.onRawMessage(`[${sourceLabel}] ${ack.raw}`);
      this.onAck(ack, sourceLabel);
      return;
    }

    const parsed = parseSensorPayload(clean);
    if (parsed) {
      this.onData(
        parsed.jarak,
        parsed.air,
        parsed.cahaya,
        `[${sourceLabel}] ${parsed.clean}`,
        sourceLabel,
        parsed.eepromThresholds || null
      );
    } else {
      this.onRawMessage(`${sourceLabel}: ${clean}`);
    }
  }

  /**
   * Koneksi 1: MQTT HiveMQ Secure WebSocket
   */
  async connectMqtt(rawTopic) {
    await this.disconnectAll();

    const topic = (rawTopic || '').trim() || MQTT_CONFIG.defaultTopic;
    this.activeMqttTopic = topic;
    storage.set(STORAGE_KEYS.mqttTopic, topic);

    this._setMode('connecting', 'Menghubungkan MQTT', topic);

    if (typeof window.mqtt === 'undefined') {
      this.onRawMessage('Memuat modul MQTT...');
      try {
        await ensureMqttLibrary();
      } catch {
        this._setMode('offline', 'Belum Tersambung', '');
        this.onError('Library MQTT gagal dimuat. Pastikan koneksi internet aktif lalu coba sambungkan kembali.');
        return false;
      }
    }

    if (this.mode !== 'connecting') return false;

    this.onRawMessage(`Menghubungkan ke ${MQTT_CONFIG.brokerUrl} (${topic})...`);

    const clientId = `iot_kel3_web_${Math.random().toString(16).slice(2, 10)}`;
    const client = window.mqtt.connect(MQTT_CONFIG.brokerUrl, {
      clientId,
      clean: true,
      reconnectPeriod: MQTT_CONFIG.reconnectPeriod,
    });

    this.mqttClient = client;

    client.on('connect', () => {
      if (this.mqttClient !== client) return;
      this._setMode('mqtt', 'MQTT Terhubung', topic);
      client.subscribe(topic);
      this.onRawMessage(`MQTT Aktif — Berlangganan topik: ${topic}`);
      this.onConnectedAnnounce('mqtt');
    });

    client.on('message', (_topic, payload) => {
      if (this.mqttClient !== client) return;
      this._handleIncomingLine(payload.toString(), 'MQTT');
    });

    client.on('reconnect', () => {
      if (this.mqttClient !== client) return;
      this._setMode('connecting', 'Menyambung Ulang MQTT', topic);
    });

    client.on('error', (err) => {
      if (this.mqttClient !== client) return;
      this.onRawMessage(`MQTT Error: ${err?.message || 'Koneksi terganggu'}`);
    });

    return true;
  }

  /**
   * Koneksi 2: Web Serial API (USB Arduino 9600 baud)
   */
  async connectSerial() {
    if (!('serial' in navigator)) {
      this.onError(
        'Browser tidak mendukung Web Serial API. Gunakan Google Chrome atau Microsoft Edge pada HTTPS/localhost, atau gunakan koneksi MQTT.'
      );
      return false;
    }

    await this.disconnectAll();

    try {
      this.port = await navigator.serial.requestPort();
      await this.port.open({ baudRate: SERIAL_CONFIG.baudRate });

      const textEncoder = new TextEncoderStream();
      textEncoder.readable.pipeTo(this.port.writable).catch(() => {});
      this.writer = textEncoder.writable.getWriter();

      const textDecoder = new TextDecoderStream();
      this.port.readable.pipeTo(textDecoder.writable).catch(() => {});
      this.reader = textDecoder.readable.getReader();

      this.keepReading = true;
      this._setMode('usb', 'USB Terhubung', `${SERIAL_CONFIG.baudRate} baud`);
      this.onRawMessage(`Port USB Serial terbuka pada ${SERIAL_CONFIG.baudRate} baud.`);
      this.onConnectedAnnounce('usb');

      // Mulai loop pembacaan stream secara asinkron
      this._readSerialLoop();
      return true;
    } catch (err) {
      if (err && err.name !== 'NotFoundError') {
        this.onError(
          `Gagal membuka port USB Arduino: ${err.message}. Jika py bridge.py sedang berjalan di CMD, hentikan proses tersebut atau gunakan mode MQTT.`
        );
      }
      await this.disconnectAll();
      return false;
    }
  }

  async _readSerialLoop() {
    let buffer = '';
    try {
      while (this.keepReading && this.reader) {
        const { value, done } = await this.reader.read();
        if (done) break;
        if (value) {
          buffer += value;
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() || '';
          for (const line of lines) {
            this._handleIncomingLine(line, 'USB');
          }
        }
      }
    } catch (err) {
      if (this.keepReading) {
        this.onRawMessage(`Koneksi USB terputus: ${err?.message || 'Port ditutup'}`);
        await this.disconnectAll();
      }
    }
  }

  /**
   * Kirim perintah 2 arah ke Arduino melalui Web Serial ('1', '0', 'A')
   */
  async sendSerialCommand(cmd) {
    if (!this.writer) {
      return {
        ok: false,
        message: 'Kontrol manual alarm fisik hanya aktif saat terhubung melalui mode USB Langsung.',
      };
    }

    try {
      await this.writer.write(`${cmd}\n`);
      this.onRawMessage(`Perintah dikirim ke Arduino (USB): ${cmd}`);
      return { ok: true, message: `Perintah "${cmd}" berhasil dikirim ke Arduino.` };
    } catch (err) {
      return { ok: false, message: `Gagal mengirim perintah serial: ${err.message}` };
    }
  }

  /**
   * Kirim kalibrasi ambang batas sensor 2 arah ke Arduino:
   * SET:<batasJarak>,<batasAir>,<batasGelap>\n
   */
  async sendThresholds(jarak, air, gelap) {
    const numJ = Math.round(Number(jarak));
    const numA = Math.round(Number(air));
    const numG = Math.round(Number(gelap));
    const j = Math.min(
      SENSOR_LIMITS.jarakMax,
      Math.max(SENSOR_LIMITS.jarakMin, Number.isFinite(numJ) ? numJ : DEFAULT_THRESHOLDS.jarak)
    );
    const a = Math.min(
      SENSOR_LIMITS.airMax,
      Math.max(SENSOR_LIMITS.airMin, Number.isFinite(numA) ? numA : DEFAULT_THRESHOLDS.air)
    );
    const g = Math.min(
      SENSOR_LIMITS.gelapMax,
      Math.max(SENSOR_LIMITS.gelapMin, Number.isFinite(numG) ? numG : DEFAULT_THRESHOLDS.gelap)
    );
    const cmd = `SET:${j},${a},${g}`;

    if (!this.writer || this.mode !== 'usb') {
      return {
        ok: false,
        noUsb: true,
        cmd,
        jarak: j,
        air: a,
        gelap: g,
        message: 'Batas diterapkan di dashboard (hubungkan USB untuk menyimpan ke memori Arduino)',
      };
    }

    try {
      await this.writer.write(`${cmd}\n`);
      this.onRawMessage(`Sinkronisasi batas dikirim (USB): ${cmd}`);
      return {
        ok: true,
        noUsb: false,
        cmd,
        jarak: j,
        air: a,
        gelap: g,
        message: `Mengirim ${cmd} ke Arduino... menunggu konfirmasi.`,
      };
    } catch (err) {
      return {
        ok: false,
        noUsb: false,
        cmd,
        jarak: j,
        air: a,
        gelap: g,
        message: `Gagal mengirim ${cmd} ke Arduino: ${err.message}`,
      };
    }
  }

  /**
   * Koneksi 3: Mode Simulasi Interaktif
   */
  async startSimulation(getValuesFn) {
    await this.disconnectAll();
    this.simGetter = getValuesFn;
    this._setMode('sim', 'Mode Simulasi', '700 ms tick');
    this.onConnectedAnnounce('sim');

    this.triggerSimulationTick();
    this.simTimer = window.setInterval(() => {
      this.triggerSimulationTick();
    }, 700);
  }

  triggerSimulationTick() {
    if (this.mode !== 'sim' || typeof this.simGetter !== 'function') return;
    const { jarak, air, cahaya } = this.simGetter();
    const raw = `[SIMULASI] {"jarak":${jarak},"air":${air},"cahaya":${cahaya}}`;
    this.onData(jarak, air, cahaya, raw, 'SIMULASI');
  }

  stopSimulation() {
    if (this.simTimer) {
      window.clearInterval(this.simTimer);
      this.simTimer = null;
    }
    this.simGetter = null;
  }

  /**
   * Putuskan seluruh koneksi aktif (MQTT, Serial USB, maupun Simulasi)
   */
  async disconnectAll() {
    this.stopSimulation();

    if (this.mqttClient) {
      try {
        this.mqttClient.end(true);
      } catch {
        // Abaikan error penutupan klien
      }
      this.mqttClient = null;
    }

    this.keepReading = false;
    try {
      if (this.reader) {
        await this.reader.cancel();
        this.reader.releaseLock();
      }
    } catch {
      // Abaikan
    }
    this.reader = null;

    try {
      if (this.writer) {
        await this.writer.close();
        this.writer.releaseLock();
      }
    } catch {
      // Abaikan
    }
    this.writer = null;

    try {
      if (this.port) {
        await this.port.close();
      }
    } catch {
      // Abaikan
    }
    this.port = null;

    this._setMode('offline', 'Belum Tersambung', '');
  }
}
