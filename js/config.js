/**
 * config.js — Konstanta Tema, Threshold Default, dan Helper localStorage
 * Smart Blind Stick / Smart Flood Monitoring — Kelompok 3 PTI Universitas Lampung
 */

export const MQTT_CONFIG = {
  brokerUrl: 'wss://broker.hivemq.com:8884/mqtt',
  defaultTopic: 'blindstick/fida/sensor123',
  reconnectPeriod: 3000,
};

export const SERIAL_CONFIG = {
  baudRate: 9600,
};

export const DEFAULT_THRESHOLDS = {
  jarak: 40,
  air: 300,
  gelap: 600,
};

export const VOICE_DEFAULTS = {
  cooldownSec: 6,
  darkMaxRepeats: 3,
  darkIntervalSec: 8,
  hysteresisMargin: 60,
  brightConfirmMs: 2000,
  brightResetCountMs: 5000,
};

export const STORAGE_KEYS = {
  fonnteToken: 'iot_fonnte_token',
  fonnteTarget: 'iot_fonnte_target',
  tgToken: 'iot_tg_token',
  tgChatId: 'iot_tg_chatid',
  notifChannel: 'iot_notif_channel',
  notifCooldown: 'iot_notif_cooldown',
  mqttTopic: 'iot_mqtt_topic',
  voiceName: 'iot_voice_name',
  voiceCooldown: 'iot_voice_cooldown',
  voiceDarkMax: 'iot_voice_dark_max',
  voiceDarkInterval: 'iot_voice_dark_interval',
  enUltrasonic: 'iot_en_ultrasonic',
  enWater: 'iot_en_water',
  enLdr: 'iot_en_ldr',
  swapAnalog: 'iot_swap_analog',
  themeMode: 'iot_theme_mode',
  uiTheme: 'iot_ui_theme_v2',
  cfgJarak: 'iot_cfg_jarak',
  cfgAir: 'iot_cfg_air',
  cfgGelap: 'iot_cfg_gelap',
};

export const PRESENTATION_THEMES = {
  stick: {
    modeLabel: 'Smart Blind Stick',
    wordmark: 'Smart Blind Stick',
    heroTitle: 'Smart Blind Stick.',
    heroSubtitle: 'Navigasi cerdas. Presisi real-time.',
    ultrasonic: 'Sensor Ultrasonik',
    water: 'Sensor Water Level',
    ldr: 'Sensor Cahaya (LDR)',
    islandSafe: 'Jalur Aman',
    islandWarn: (jarak) => `Halangan ${jarak} cm`,
    islandDanger: 'Genangan Air Terdeteksi',
    islandDark: 'Mode Gelap — LED Aktif',
  },
  flood: {
    modeLabel: 'Smart Flood Monitoring',
    wordmark: 'Smart Flood Monitoring',
    heroTitle: 'Smart Flood Monitoring.',
    heroSubtitle: 'Deteksi dini. Pemantauan presisi.',
    ultrasonic: 'Ultrasonik (Permukaan Air)',
    water: 'Sensor Luapan Air',
    ldr: 'Sensor Cahaya (Cuaca)',
    islandSafe: 'Ketinggian Air Aman',
    islandWarn: (jarak) => `Air Meningkat (${jarak} cm)`,
    islandDanger: 'Luapan Kritis Terdeteksi',
    islandDark: 'Kondisi Gelap — LED Aktif',
  },
};

/**
 * Safe localStorage wrapper
 */
export const storage = {
  get(key, fallback = '') {
    try {
      const value = window.localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch {
      return fallback;
    }
  },

  set(key, value) {
    try {
      window.localStorage.setItem(key, String(value));
    } catch {
      // Abaikan jika penyimpanan lokal dibatasi
    }
  },

  getBool(key, fallback = false) {
    try {
      const value = window.localStorage.getItem(key);
      if (value === null) return fallback;
      return value === '1' || value === 'true';
    } catch {
      return fallback;
    }
  },

  getInt(key, fallback = 0, min = -Infinity, max = Infinity) {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === null) return fallback;
      const num = parseInt(raw, 10);
      if (Number.isNaN(num)) return fallback;
      return Math.min(max, Math.max(min, num));
    } catch {
      return fallback;
    }
  },
};
