/**
 * config.js — Konstanta Produk, Ambang Batas Default, dan Helper localStorage
 * Smart Blind Stick — Kelompok 3, Pendidikan Teknologi Informasi, Universitas Lampung
 */

export const PRODUCT_INFO = {
  name: 'Smart Blind Stick',
  tagline: 'Tongkat pintar untuk langkah yang lebih aman.',
  team: 'Kelompok 3',
  program: 'Program Studi S-1 Pendidikan Teknologi Informasi',
  faculty: 'FKIP Universitas Lampung',
  year: '2026',
  island: {
    safe: 'Jalur Aman',
    warn: (jarak) => `Halangan ${jarak} cm`,
    danger: 'Ada Genangan Air',
    dark: 'Suasana Gelap • Lampu Menyala',
  },
};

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

export const SENSOR_LIMITS = {
  ultrasonicMin: 2,
  ultrasonicMax: 400,
  outOfRangeSentinel: 999,
  jarakMin: 5,
  jarakMax: 400,
  airMin: 10,
  airMax: 1023,
  gelapMin: 10,
  gelapMax: 1023,
  adcMax: 1023,
  usbAutoSyncDebounceMs: 400,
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
  uiTheme: 'iot_ui_theme_v2',
  cfgJarak: 'iot_cfg_jarak',
  cfgAir: 'iot_cfg_air',
  cfgGelap: 'iot_cfg_gelap',
  autoSyncUsb: 'iot_cfg_auto_sync_usb',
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
