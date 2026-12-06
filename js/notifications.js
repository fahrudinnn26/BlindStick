/**
 * notifications.js — Gateway Notifikasi Internet (WhatsApp Fonnte API & Telegram Bot)
 * Lengkap dengan penyimpanan localStorage, tes kirim manual, cooldown anti-spam,
 * serta pembedaan format pesan otomatis sesuai mode koneksi aktif:
 * - simulation (Mode Simulasi / Uji Coba)
 * - serial (USB Langsung 9600 baud + info batas EEPROM aktif)
 * - mqtt (Live Nirkabel via HiveMQ + nama topik dipantau)
 */

import {
  DEFAULT_THRESHOLDS,
  MQTT_CONFIG,
  PRODUCT_INFO,
  SERIAL_CONFIG,
  STORAGE_KEYS,
  storage,
} from './config.js';

const SIM_DISCLAIMER =
  'Catatan: Pesan ini berasal dari Mode Simulasi dashboard untuk keperluan uji coba, bukan kondisi darurat nyata.';

export function normalizeSourceMode(rawMode) {
  const m = String(rawMode || '').toLowerCase().trim();
  if (m === 'sim' || m === 'simulation') return 'simulation';
  if (m === 'usb' || m === 'serial') return 'serial';
  if (m === 'mqtt') return 'mqtt';
  return 'offline';
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatDistanceText(jarak) {
  if (jarak === 'Off' || jarak === null || jarak === undefined) return 'Nonaktif';
  const s = String(jarak).trim();
  if (!s) return 'Nonaktif';
  return s.toLowerCase().endsWith('cm') ? s : `${s} cm`;
}

function formatAdcText(value) {
  if (value === 'Off' || value === null || value === undefined) return 'Nonaktif';
  const s = String(value).trim();
  if (!s) return 'Nonaktif';
  return s.toLowerCase().endsWith('adc') ? s : `${s} ADC`;
}

function resolveThresholds(thresholds) {
  return {
    jarak: thresholds?.jarak ?? DEFAULT_THRESHOLDS.jarak,
    air: thresholds?.air ?? DEFAULT_THRESHOLDS.air,
    gelap: thresholds?.gelap ?? DEFAULT_THRESHOLDS.gelap,
  };
}

export function getModeLabelMeta(rawMode) {
  const key = normalizeSourceMode(rawMode);
  const productName = PRODUCT_INFO.name;

  if (key === 'simulation') {
    return {
      key,
      shortTag: 'SIMULASI',
      uiLabel: 'Format Pesan: Simulasi / Uji Coba',
      waHeader: `*[SIMULASI / UJI COBA] ${productName}*`,
      tgHeader: `<b>[SIMULASI / UJI COBA] ${escapeHtml(productName)}</b>`,
    };
  }
  if (key === 'serial') {
    return {
      key,
      shortTag: 'USB LANGSUNG',
      uiLabel: 'Format Pesan: Langsung • USB',
      waHeader: `*[PERINGATAN LANGSUNG • USB] ${productName}*`,
      tgHeader: `<b>[PERINGATAN LANGSUNG • USB] ${escapeHtml(productName)}</b>`,
    };
  }
  if (key === 'mqtt') {
    return {
      key,
      shortTag: 'LIVE MQTT',
      uiLabel: 'Format Pesan: Live • MQTT',
      waHeader: `*[PERINGATAN LIVE • MQTT] ${productName}*`,
      tgHeader: `<b>[PERINGATAN LIVE • MQTT] ${escapeHtml(productName)}</b>`,
    };
  }
  return {
    key: 'offline',
    shortTag: 'STANDBY',
    uiLabel: 'Format Pesan: Belum Tersambung',
    waHeader: `*[TES KONEKSI • BELUM TERSAMBUNG] ${productName}*`,
    tgHeader: `<b>[TES KONEKSI • BELUM TERSAMBUNG] ${escapeHtml(productName)}</b>`,
  };
}

/**
 * Susun pesan peringatan otomatis WhatsApp (Fonnte) & Telegram sesuai mode sumber data.
 */
export function buildAlertMessages({
  mode,
  labelStatus,
  jarak,
  air,
  cahaya,
  timeStr,
  thresholds,
  mqttTopic,
}) {
  const meta = getModeLabelMeta(mode);
  const th = resolveThresholds(thresholds);
  const topic = (mqttTopic || '').trim() || MQTT_CONFIG.defaultTopic;
  const distText = formatDistanceText(jarak);
  const airText = formatAdcText(air);
  const lightText = formatAdcText(cahaya);
  const safeStatus = escapeHtml(labelStatus);
  const safeDist = escapeHtml(distText);
  const safeAir = escapeHtml(airText);
  const safeLight = escapeHtml(lightText);
  const safeTime = escapeHtml(timeStr);
  const safeTopic = escapeHtml(topic);

  if (meta.key === 'simulation') {
    const waMsg =
      `${meta.waHeader}\n` +
      `Jenis Peringatan: ${labelStatus}\n` +
      `Nilai Sensor Simulasi:\n` +
      `- Jarak Ultrasonik: ${distText}\n` +
      `- Sensor Air: ${airText}\n` +
      `- Cahaya LDR: ${lightText}\n` +
      `Waktu: ${timeStr} WIB\n\n` +
      `_${SIM_DISCLAIMER}_`;

    const tgMsg =
      `${meta.tgHeader}\n` +
      `Jenis Peringatan: <b>${safeStatus}</b>\n` +
      `Nilai Sensor Simulasi:\n` +
      `• Jarak Ultrasonik: <b>${safeDist}</b>\n` +
      `• Sensor Air: <b>${safeAir}</b>\n` +
      `• Cahaya LDR: <b>${safeLight}</b>\n` +
      `Waktu: <b>${safeTime} WIB</b>\n\n` +
      `<i>${escapeHtml(SIM_DISCLAIMER)}</i>`;

    return { waMsg, tgMsg, meta };
  }

  if (meta.key === 'serial') {
    const waMsg =
      `${meta.waHeader}\n` +
      `Jenis Bahaya Aktif: ${labelStatus}\n` +
      `- Jarak Aktual: ${distText} (Batas EEPROM ≤ ${th.jarak} cm)\n` +
      `- Sensor Air: ${airText} (Batas EEPROM > ${th.air} ADC)\n` +
      `- Cahaya LDR: ${lightText} (Batas EEPROM > ${th.gelap} ADC)\n` +
      `Waktu Deteksi: ${timeStr} WIB\n` +
      `Status Perangkat: Terhubung langsung via kabel USB (${SERIAL_CONFIG.baudRate} baud)`;

    const tgMsg =
      `${meta.tgHeader}\n` +
      `Jenis Bahaya Aktif: <b>${safeStatus}</b>\n` +
      `• Jarak Aktual: <b>${safeDist}</b> (Batas EEPROM &le; ${th.jarak} cm)\n` +
      `• Sensor Air: <b>${safeAir}</b> (Batas EEPROM &gt; ${th.air} ADC)\n` +
      `• Cahaya LDR: <b>${safeLight}</b> (Batas EEPROM &gt; ${th.gelap} ADC)\n` +
      `Waktu Deteksi: <b>${safeTime} WIB</b>\n` +
      `Status Perangkat: Terhubung langsung via kabel USB (${SERIAL_CONFIG.baudRate} baud)`;

    return { waMsg, tgMsg, meta };
  }

  // Mode MQTT (live monitoring via broker HiveMQ)
  const waMsg =
    `${meta.waHeader}\n` +
    `Jenis Bahaya Aktif: ${labelStatus}\n` +
    `- Jarak Ultrasonik: ${distText}\n` +
    `- Sensor Air: ${airText}\n` +
    `- Cahaya LDR: ${lightText}\n` +
    `Topik MQTT: ${topic}\n` +
    `Waktu Deteksi: ${timeStr} WIB\n\n` +
    `Mohon segera periksa kondisi pengguna dan pastikan jalur di sekitarnya aman.`;

  const tgMsg =
    `${meta.tgHeader}\n` +
    `Jenis Bahaya Aktif: <b>${safeStatus}</b>\n` +
    `• Jarak Ultrasonik: <b>${safeDist}</b>\n` +
    `• Sensor Air: <b>${safeAir}</b>\n` +
    `• Cahaya LDR: <b>${safeLight}</b>\n` +
    `Topik MQTT: <code>${safeTopic}</code>\n` +
    `Waktu Deteksi: <b>${safeTime} WIB</b>\n\n` +
    `Mohon segera periksa kondisi pengguna dan pastikan jalur di sekitarnya aman.`;

  return { waMsg, tgMsg, meta };
}

/**
 * Susun pesan Tes Kirim manual WhatsApp (Fonnte) & Telegram dengan label mode aktif.
 */
export function buildTestMessages({ mode, timeStr, thresholds, mqttTopic }) {
  const meta = getModeLabelMeta(mode);
  const th = resolveThresholds(thresholds);
  const topic = (mqttTopic || '').trim() || MQTT_CONFIG.defaultTopic;
  const nowStr = timeStr || new Date().toLocaleTimeString('id-ID', { hour12: false });
  const footer = `${PRODUCT_INFO.team} — Pendidikan Teknologi Informasi, Universitas Lampung`;
  const safeTime = escapeHtml(nowStr);
  const safeFooter = escapeHtml(footer);
  const safeTopic = escapeHtml(topic);

  if (meta.key === 'simulation') {
    const waMsg =
      `${meta.waHeader}\n` +
      `Status: Tes Koneksi Berhasil\n` +
      `Mode Aktif: Mode Simulasi (Uji Coba Dashboard)\n` +
      `Gateway: Fonnte WhatsApp API\n` +
      `Waktu Tes: ${nowStr} WIB\n` +
      `${footer}\n\n` +
      `_${SIM_DISCLAIMER}_`;

    const tgMsg =
      `${meta.tgHeader}\n` +
      `Status: <b>Tes Koneksi Berhasil</b>\n` +
      `Mode Aktif: <b>Mode Simulasi (Uji Coba Dashboard)</b>\n` +
      `Gateway: Telegram Bot API\n` +
      `Waktu Tes: <b>${safeTime} WIB</b>\n` +
      `${safeFooter}\n\n` +
      `<i>${escapeHtml(SIM_DISCLAIMER)}</i>`;

    return { waMsg, tgMsg, meta };
  }

  if (meta.key === 'serial') {
    const waMsg =
      `${meta.waHeader}\n` +
      `Status: Tes Koneksi Berhasil\n` +
      `Mode Aktif: USB Langsung (${SERIAL_CONFIG.baudRate} baud)\n` +
      `Batas EEPROM Aktif: Jarak ≤ ${th.jarak} cm | Air > ${th.air} ADC | Gelap > ${th.gelap} ADC\n` +
      `Status Perangkat: Terhubung langsung via kabel USB\n` +
      `Gateway: Fonnte WhatsApp API\n` +
      `Waktu Tes: ${nowStr} WIB\n` +
      `${footer}`;

    const tgMsg =
      `${meta.tgHeader}\n` +
      `Status: <b>Tes Koneksi Berhasil</b>\n` +
      `Mode Aktif: <b>USB Langsung (${SERIAL_CONFIG.baudRate} baud)</b>\n` +
      `Batas EEPROM Aktif: Jarak &le; ${th.jarak} cm | Air &gt; ${th.air} ADC | Gelap &gt; ${th.gelap} ADC\n` +
      `Status Perangkat: Terhubung langsung via kabel USB\n` +
      `Gateway: Telegram Bot API\n` +
      `Waktu Tes: <b>${safeTime} WIB</b>\n` +
      `${safeFooter}`;

    return { waMsg, tgMsg, meta };
  }

  if (meta.key === 'mqtt') {
    const waMsg =
      `${meta.waHeader}\n` +
      `Status: Tes Koneksi Berhasil\n` +
      `Mode Aktif: Live Nirkabel via MQTT (HiveMQ)\n` +
      `Topik MQTT: ${topic}\n` +
      `Gateway: Fonnte WhatsApp API\n` +
      `Waktu Tes: ${nowStr} WIB\n` +
      `${footer}`;

    const tgMsg =
      `${meta.tgHeader}\n` +
      `Status: <b>Tes Koneksi Berhasil</b>\n` +
      `Mode Aktif: <b>Live Nirkabel via MQTT (HiveMQ)</b>\n` +
      `Topik MQTT: <code>${safeTopic}</code>\n` +
      `Gateway: Telegram Bot API\n` +
      `Waktu Tes: <b>${safeTime} WIB</b>\n` +
      `${safeFooter}`;

    return { waMsg, tgMsg, meta };
  }

  const waMsg =
    `${meta.waHeader}\n` +
    `Status: Tes Koneksi Berhasil\n` +
    `Mode Aktif: Belum Tersambung (Standby)\n` +
    `Gateway: Fonnte WhatsApp API\n` +
    `Waktu Tes: ${nowStr} WIB\n` +
    `${footer}\n\n` +
    `_Catatan: Sambungkan alat via USB, MQTT, atau jalankan Mode Simulasi agar label mode peringatan terbaca otomatis._`;

  const tgMsg =
    `${meta.tgHeader}\n` +
    `Status: <b>Tes Koneksi Berhasil</b>\n` +
    `Mode Aktif: <b>Belum Tersambung (Standby)</b>\n` +
    `Gateway: Telegram Bot API\n` +
    `Waktu Tes: <b>${safeTime} WIB</b>\n` +
    `${safeFooter}\n\n` +
    `<i>Catatan: Sambungkan alat via USB, MQTT, atau jalankan Mode Simulasi agar label mode peringatan terbaca otomatis.</i>`;

  return { waMsg, tgMsg, meta };
}

export class NotificationGateway {
  constructor(callbacks = {}) {
    this.onStatus = callbacks.onStatus || (() => {});
    this.getContext = callbacks.getContext || (() => ({}));
    this.lastNotifSent = 0;

    this.config = {
      fonnteToken: storage.get(STORAGE_KEYS.fonnteToken, ''),
      fonnteTarget: storage.get(STORAGE_KEYS.fonnteTarget, ''),
      tgToken: storage.get(STORAGE_KEYS.tgToken, ''),
      tgChatId: storage.get(STORAGE_KEYS.tgChatId, ''),
      channel: storage.get(STORAGE_KEYS.notifChannel, 'wa'),
      cooldownSec: storage.getInt(STORAGE_KEYS.notifCooldown, 25, 10, 300),
      autoEnabled: true,
    };
  }

  getConfig() {
    return { ...this.config };
  }

  hasAnySavedCredentials() {
    return Boolean(
      (this.config.fonnteToken && this.config.fonnteTarget) ||
      (this.config.tgToken && this.config.tgChatId)
    );
  }

  saveWhatsAppConfig(token, target) {
    const cleanToken = (token || '').trim();
    const cleanTarget = (target || '').trim().replace(/\s+/g, '');
    this.config.fonnteToken = cleanToken;
    this.config.fonnteTarget = cleanTarget;
    storage.set(STORAGE_KEYS.fonnteToken, cleanToken);
    storage.set(STORAGE_KEYS.fonnteTarget, cleanTarget);
    this.onStatus(`Konfigurasi Fonnte untuk tujuan (${cleanTarget || '-'}) telah disimpan.`, 'ok');
    return { token: cleanToken, target: cleanTarget };
  }

  saveTelegramConfig(token, chatId) {
    const cleanToken = (token || '').trim();
    const cleanChatId = (chatId || '').trim();
    this.config.tgToken = cleanToken;
    this.config.tgChatId = cleanChatId;
    storage.set(STORAGE_KEYS.tgToken, cleanToken);
    storage.set(STORAGE_KEYS.tgChatId, cleanChatId);
    this.onStatus('Konfigurasi Telegram Bot telah disimpan.', 'ok');
    return { token: cleanToken, chatId: cleanChatId };
  }

  setChannel(channel) {
    this.config.channel = channel || 'wa';
    storage.set(STORAGE_KEYS.notifChannel, this.config.channel);
  }

  setCooldown(seconds) {
    const clamped = Math.min(300, Math.max(10, parseInt(seconds, 10) || 25));
    this.config.cooldownSec = clamped;
    storage.set(STORAGE_KEYS.notifCooldown, clamped);
    return clamped;
  }

  setAutoEnabled(enabled) {
    this.config.autoEnabled = Boolean(enabled);
  }

  async sendWhatsAppFonnte(
    message,
    { tokenOverride, targetOverride, isManualTest = false, modeTag = '' } = {}
  ) {
    const token = (tokenOverride ?? this.config.fonnteToken).trim();
    const target = (targetOverride ?? this.config.fonnteTarget).trim().replace(/\s+/g, '');

    if (!token || !target) {
      if (isManualTest) {
        this.onStatus('Lengkapi Token Device Fonnte dan Nomor WA tujuan terlebih dahulu.', 'warn');
      }
      return false;
    }

    const tagPrefix = modeTag ? ` [${modeTag}]` : '';
    this.onStatus(`Mengirim pesan WhatsApp${tagPrefix} melalui Fonnte...`, 'muted');
    try {
      const formData = new FormData();
      formData.append('target', target);
      formData.append('message', message);
      formData.append('countryCode', '62');

      const res = await fetch('https://api.fonnte.com/send', {
        method: 'POST',
        headers: { Authorization: token },
        body: formData,
      });

      const data = await res.json();
      const nowStr = new Date().toLocaleTimeString('id-ID', { hour12: false });

      if (data.status) {
        this.onStatus(`Pesan WhatsApp${tagPrefix} berhasil terkirim via Fonnte (${nowStr} WIB).`, 'ok');
        return true;
      }

      this.onStatus(
        `Fonnte menolak permintaan: ${data.reason || 'Periksa Token dan status Connected'}`,
        'err'
      );
      return false;
    } catch (err) {
      this.onStatus(`Gagal mengirim WhatsApp: ${err.message}`, 'err');
      return false;
    }
  }

  async sendTelegram(
    message,
    { tokenOverride, chatIdOverride, isManualTest = false, modeTag = '' } = {}
  ) {
    const token = (tokenOverride ?? this.config.tgToken).trim();
    const chatId = (chatIdOverride ?? this.config.tgChatId).trim();

    if (!token || !chatId) {
      if (isManualTest) {
        this.onStatus('Lengkapi Bot Token dan Chat ID Telegram terlebih dahulu.', 'warn');
      }
      return false;
    }

    const tagPrefix = modeTag ? ` [${modeTag}]` : '';
    this.onStatus(`Mengirim pesan${tagPrefix} ke Telegram...`, 'muted');
    try {
      const url = `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: message,
          parse_mode: 'HTML',
        }),
      });

      const data = await res.json();
      const nowStr = new Date().toLocaleTimeString('id-ID', { hour12: false });

      if (data.ok) {
        this.onStatus(`Pesan${tagPrefix} berhasil terkirim ke Telegram (${nowStr} WIB).`, 'ok');
        return true;
      }

      this.onStatus(
        `Telegram gagal: ${data.description || 'Periksa Token dan Chat ID'}`,
        'err'
      );
      return false;
    } catch (err) {
      this.onStatus(`Gagal terhubung ke Telegram: ${err.message}`, 'err');
      return false;
    }
  }

  async testWhatsApp(tokenOverride, targetOverride, contextOverride = {}) {
    const liveCtx = this.getContext() || {};
    const { waMsg, meta } = buildTestMessages({
      mode: contextOverride.mode ?? liveCtx.mode,
      thresholds: contextOverride.thresholds ?? liveCtx.thresholds,
      mqttTopic: contextOverride.mqttTopic ?? liveCtx.mqttTopic,
      timeStr: contextOverride.timeStr,
    });

    return this.sendWhatsAppFonnte(waMsg, {
      tokenOverride,
      targetOverride,
      isManualTest: true,
      modeTag: meta.shortTag,
    });
  }

  async testTelegram(tokenOverride, chatIdOverride, contextOverride = {}) {
    const liveCtx = this.getContext() || {};
    const { tgMsg, meta } = buildTestMessages({
      mode: contextOverride.mode ?? liveCtx.mode,
      thresholds: contextOverride.thresholds ?? liveCtx.thresholds,
      mqttTopic: contextOverride.mqttTopic ?? liveCtx.mqttTopic,
      timeStr: contextOverride.timeStr,
    });

    return this.sendTelegram(tgMsg, {
      tokenOverride,
      chatIdOverride,
      isManualTest: true,
      modeTag: meta.shortTag,
    });
  }

  /**
   * Kirim notifikasi otomatis dengan proteksi cooldown anti-spam & pembedaan format per mode.
   */
  maybeSendAutoAlert({
    stateKey,
    labelStatus,
    jarak,
    air,
    cahaya,
    timeStr,
    mode,
    thresholds,
    mqttTopic,
    nowMs = Date.now(),
  }) {
    if (!this.config.autoEnabled) return false;
    if (stateKey !== 'danger' && stateKey !== 'warn') return false;

    const cooldownMs = this.config.cooldownSec * 1000;
    if (nowMs - this.lastNotifSent < cooldownMs) return false;

    this.lastNotifSent = nowMs;

    const liveCtx = this.getContext() || {};
    const { waMsg, tgMsg, meta } = buildAlertMessages({
      mode: mode ?? liveCtx.mode,
      labelStatus,
      jarak,
      air,
      cahaya,
      timeStr,
      thresholds: thresholds ?? liveCtx.thresholds,
      mqttTopic: mqttTopic ?? liveCtx.mqttTopic,
    });

    const channel = this.config.channel;

    if (channel === 'wa' || channel === 'both') {
      this.sendWhatsAppFonnte(waMsg, { isManualTest: false, modeTag: meta.shortTag });
    }

    if (channel === 'tg' || channel === 'both') {
      this.sendTelegram(tgMsg, { isManualTest: false, modeTag: meta.shortTag });
    }

    return true;
  }
}
