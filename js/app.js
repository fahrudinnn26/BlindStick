/**
 * app.js — Controller Utama Smart Blind Stick Dashboard
 * Menghubungkan 100% fitur inti IoT (USB Web Serial 9600 baud + 2-way alarm,
 * MQTT HiveMQ, Mode Simulasi, Parser JSON & teks, Switch Sensor, Tukar Pin A0/A1,
 * Auto-Deteksi Floating Pin A0, Pemandu Suara + Histeresis LDR + Batas Ulang Gelap,
 * Peringatan WhatsApp Fonnte & Telegram, Grafik Real-Time, Riwayat CSV, 3D Studio,
 * serta Section Profil Tim Pengembang).
 */

import {
  DEFAULT_THRESHOLDS,
  MQTT_CONFIG,
  PRODUCT_INFO,
  SENSOR_LIMITS,
  STORAGE_KEYS,
  storage,
} from './config.js';
import { ConnectionManager } from './connections.js';
import { NotificationGateway } from './notifications.js';
import { VoiceAssistant } from './voice.js';
import { TelemetryChart } from './charts.js';
import { DigitalTwinScene } from './scene3d.js';
import { TeamSection } from './team.js';
import {
  NavbarScrollSpy,
  SegmentedIndicator,
  SmoothNumberAnimator,
  initGlassSheen,
  initMagneticButtons,
  initNavbarScroll,
  initScrollReveal,
  morphDynamicIsland,
  triggerThemeTransition,
} from './motion.js';

const el = (id) => document.getElementById(id);

// ============================================================================
// RUNTIME STATE
// ============================================================================
const appState = {
  uiTheme: storage.get(STORAGE_KEYS.uiTheme, 'dark'),
  activeHubTab: 'telemetry',
  logFilter: 'all',
  crosstalkStreak: 0,
  lastLogTime: 0,
  lastStateKey: '',
  logRows: [],
  latestReadings: null,
  thresholdDebounceTimer: null,
  ackTimeoutTimer: null,
  lastSyncedSignature: '',
};

// ============================================================================
// INISIALISASI MODUL INTI
// ============================================================================
const chart = new TelemetryChart(el('liveChart'), { maxPoints: 48 });
const twinScene = new DigitalTwinScene(el('twinCanvasHost'));
const numberAnimator = new SmoothNumberAnimator(300);
const segmentedIndicator = new SegmentedIndicator(el('hubSegmented'));
const navScrollSpy = new NavbarScrollSpy(el('mainNavLinks'), {
  getActiveHubTab: () => appState.activeHubTab,
});

const notifGateway = new NotificationGateway({
  onStatus: (text, type) => setNotifStatus(text, type),
});

const voiceAssistant = new VoiceAssistant({
  onVoicesLoaded: (sortedVoices, selectedName) => renderVoiceSelect(sortedVoices, selectedName),
  onSpeechStatus: (text, isSpeaking) => {
    const box = el('voiceLiveBox');
    const lbl = el('voiceStatusText');
    if (box) box.classList.toggle('speaking', isSpeaking);
    if (lbl) lbl.textContent = text;
  },
  onDarkGuardUpdate: (guard) => renderDarkGuardUI(guard),
});

const connManager = new ConnectionManager({
  onStatusChange: (mode, label) => handleConnectionUI(mode, label),
  onData: (jarak, air, cahaya, rawText) => processSensorData(jarak, air, cahaya, rawText),
  onAck: (ack, sourceLabel) => handleSerialAck(ack, sourceLabel),
  onRawMessage: (text) => {
    const line = el('rawSerialLine');
    if (line) line.textContent = text;
  },
  onConnectedAnnounce: (mode) => {
    voiceAssistant.resetSessionState();
    if (mode === 'mqtt') {
      voiceAssistant.speak('Smart Blind Stick tersambung ke MQTT. Pemantauan sensor dimulai.', true);
    } else if (mode === 'usb') {
      voiceAssistant.speak('Smart Blind Stick tersambung lewat kabel USB. Pemantauan sensor dimulai.', true);
    } else if (mode === 'sim') {
      voiceAssistant.speak('Mode simulasi aktif. Silakan geser pengatur sensor untuk mencoba.', true);
    }
  },
  onError: (msg) => {
    window.alert(msg);
  },
});

const teamSection = new TeamSection({
  gridEl: el('teamGrid'),
  modalEl: el('teamModal'),
  modalBodyEl: el('teamModalBody'),
  modalCloseBtn: el('teamModalClose'),
  onAfterRender: () => {
    initGlassSheen('[data-glass-sheen]');
  },
});

// ============================================================================
// TEMA UI (CARBON DARK <-> WARM CERAMIC LIGHT)
// ============================================================================
function applyUiTheme(theme, animate = false) {
  const valid = theme === 'light' ? 'light' : 'dark';
  if (animate) triggerThemeTransition(400);

  appState.uiTheme = valid;
  document.documentElement.setAttribute('data-theme', valid);
  storage.set(STORAGE_KEYS.uiTheme, valid);

  const iconSun = el('iconThemeSun');
  const iconMoon = el('iconThemeMoon');
  const btn = el('btnThemeToggle');
  if (iconSun) iconSun.style.display = valid === 'dark' ? 'block' : 'none';
  if (iconMoon) iconMoon.style.display = valid === 'light' ? 'block' : 'none';
  if (btn) {
    btn.title = valid === 'dark' ? 'Ganti ke Tema Terang' : 'Ganti ke Tema Gelap';
  }

  twinScene.setTheme(valid);
  chart.draw();
}

// ============================================================================
// CONNECTION MODAL (LIQUID GLASS SHEET)
// ============================================================================
function openConnectionModal() {
  const modal = el('connModal');
  if (!modal) return;
  el('modalMqttTopic').value = el('mqttTopic').value;
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
}

function closeConnectionModal() {
  const modal = el('connModal');
  if (!modal) return;
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
}

// ============================================================================
// NAVIGASI HUB (SEGMENTED CONTROL) & SMOOTH SCROLL
// ============================================================================
function setHubTab(tabName) {
  const valid = ['telemetry', 'notifications', 'control', 'logs'].includes(tabName)
    ? tabName
    : 'telemetry';
  appState.activeHubTab = valid;

  document.querySelectorAll('.seg-btn[data-hub-tab]').forEach((btn) => {
    const isActive = btn.dataset.hubTab === valid;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
  });

  document.querySelectorAll('.hub-panel[data-hub-panel]').forEach((panel) => {
    panel.classList.toggle('active', panel.dataset.hubPanel === valid);
  });

  navScrollSpy.syncHubTab(valid);

  window.requestAnimationFrame(() => {
    segmentedIndicator.sync();
    if (valid === 'telemetry') {
      chart.draw();
    }
  });
}

function navigateToTarget(targetId, optionalHubTab = null, navKey = null) {
  if (optionalHubTab) {
    setHubTab(optionalHubTab);
  }
  if (navKey) {
    navScrollSpy.setActiveByKey(navKey, 750);
  }
  const target = el(targetId);
  if (target) {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  el('mobileNavSheet')?.classList.remove('open');
}

// ============================================================================
// STATUS KONEKSI, DYNAMIC ISLAND & STAGE HUD
// ============================================================================
function handleConnectionUI(mode) {
  const navPill = el('connBadge');
  const navText = el('connBadgeText');
  const navBtn = el('btnOpenConnModal');
  const stageLiveLabel = el('stageLiveLabel');
  const stageLiveDot = el('stageLiveDot');
  const modalActiveBar = el('modalActiveBar');
  const modalActiveInfo = el('modalActiveInfo');
  const simBox = el('simBox');

  navPill.className = 'nav-conn-indicator';

  const isLive = mode === 'mqtt' || mode === 'usb' || mode === 'sim';

  if (mode === 'usb') {
    navPill.classList.add('state-usb');
    navText.textContent = 'Aktif • USB';
    stageLiveLabel.textContent = 'Aktif • USB';
    stageLiveDot.style.background = 'var(--sem-emerald)';
    modalActiveInfo.textContent = 'Tersambung lewat Kabel USB (9600 baud)';
    appState.lastSyncedSignature = '';
    setThresholdSyncStatus(
      'USB aktif. Ubah nilai batas atau klik "Terapkan ke Alat" untuk menyinkronkan ke Arduino.',
      'muted'
    );
  } else if (mode === 'mqtt') {
    navPill.classList.add('state-mqtt');
    navText.textContent = 'Aktif • MQTT';
    stageLiveLabel.textContent = 'Aktif • MQTT';
    stageLiveDot.style.background = 'var(--sem-sky)';
    modalActiveInfo.textContent = `Tersambung ke MQTT (${el('mqttTopic').value})`;
    clearThresholdSyncTimers();
    appState.lastSyncedSignature = '';
    setThresholdSyncStatus(
      'Mode MQTT aktif. Perubahan batas diterapkan di dashboard (hubungkan USB untuk menyimpan ke memori Arduino).',
      'muted'
    );
  } else if (mode === 'sim') {
    navPill.classList.add('state-sim');
    navText.textContent = 'Mode Simulasi';
    stageLiveLabel.textContent = 'Mode Simulasi';
    stageLiveDot.style.background = 'var(--sem-amber)';
    modalActiveInfo.textContent = 'Mode Simulasi sedang berjalan';
    clearThresholdSyncTimers();
    appState.lastSyncedSignature = '';
    setThresholdSyncStatus(
      'Mode Simulasi aktif. Perubahan batas diterapkan di dashboard (hubungkan USB untuk menyimpan ke memori Arduino).',
      'muted'
    );
  } else if (mode === 'connecting') {
    navPill.classList.add('state-connecting');
    navText.textContent = 'Menyambungkan...';
    stageLiveLabel.textContent = 'Menyambungkan...';
    stageLiveDot.style.background = 'var(--sem-amber)';
    modalActiveInfo.textContent = 'Menyambungkan ke server MQTT...';
  } else {
    navText.textContent = 'Belum Tersambung';
    stageLiveLabel.textContent = 'Belum Tersambung';
    stageLiveDot.style.background = 'var(--text-tertiary)';
    updateDynamicIsland('idle', 'Belum Tersambung', '');
    el('heroStage').classList.remove('stage-night');
    clearThresholdSyncTimers();
    appState.lastSyncedSignature = '';
    setThresholdSyncStatus(
      'Atur batas sensor lalu klik Terapkan ke Alat untuk menyinkronkan ke Arduino via USB.',
      'muted'
    );
  }

  navBtn.textContent = isLive ? 'Koneksi' : 'Sambungkan';
  modalActiveBar.classList.toggle('visible', isLive || mode === 'connecting');
  simBox.classList.toggle('visible', mode === 'sim');

  twinScene.updateState({
    connected: isLive,
    connectionMode: mode,
  });
}

function updateDynamicIsland(stateKey, title, meta = '') {
  const island = el('dynamicIsland');
  const textEl = el('islandStatusText');
  const metaEl = el('islandMetaText');
  const sepEl = el('islandSep');
  if (!island || !textEl) return;

  island.classList.remove('state-safe', 'state-warn', 'state-danger', 'state-dark');
  if (stateKey === 'safe') island.classList.add('state-safe');
  else if (stateKey === 'warn') island.classList.add('state-warn');
  else if (stateKey === 'danger') island.classList.add('state-danger');
  else if (stateKey === 'dark') island.classList.add('state-dark');

  textEl.textContent = title;
  if (metaEl && sepEl) {
    metaEl.textContent = meta;
    metaEl.style.display = meta ? 'inline' : 'none';
    sepEl.style.display = meta ? 'inline-block' : 'none';
  }

  morphDynamicIsland(island, stateKey);
}

// ============================================================================
// AMBANG BATAS, SINKRONISASI 2 ARAH USB, SWITCH SENSOR & TUKAR PIN A0/A1
// ============================================================================
function clampThreshold(rawValue, fallback, min, max) {
  const parsed = parseInt(String(rawValue ?? '').trim(), 10);
  if (Number.isNaN(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function setThresholdSyncStatus(text, type = 'muted') {
  const box = el('thresholdSyncStatus');
  if (!box) return;
  box.textContent = text;
  box.className = 'status-note';
  if (type === 'ok') box.classList.add('type-ok');
  else if (type === 'warn') box.classList.add('type-warn');
  else if (type === 'err') box.classList.add('type-err');
}

function clearThresholdSyncTimers() {
  if (appState.thresholdDebounceTimer) {
    window.clearTimeout(appState.thresholdDebounceTimer);
    appState.thresholdDebounceTimer = null;
  }
  if (appState.ackTimeoutTimer) {
    window.clearTimeout(appState.ackTimeoutTimer);
    appState.ackTimeoutTimer = null;
  }
}

function getThresholds({ normalizeInputs = false } = {}) {
  const jarak = clampThreshold(
    el('cfgJarak')?.value,
    DEFAULT_THRESHOLDS.jarak,
    SENSOR_LIMITS.jarakMin,
    SENSOR_LIMITS.jarakMax
  );
  const air = clampThreshold(
    el('cfgAir')?.value,
    DEFAULT_THRESHOLDS.air,
    SENSOR_LIMITS.airMin,
    SENSOR_LIMITS.airMax
  );
  const gelap = clampThreshold(
    el('cfgGelap')?.value,
    DEFAULT_THRESHOLDS.gelap,
    SENSOR_LIMITS.gelapMin,
    SENSOR_LIMITS.gelapMax
  );

  if (normalizeInputs) {
    if (el('cfgJarak')) el('cfgJarak').value = String(jarak);
    if (el('cfgAir')) el('cfgAir').value = String(air);
    if (el('cfgGelap')) el('cfgGelap').value = String(gelap);
  }

  el('showBatasJarak').textContent = jarak;
  el('showBatasAir').textContent = air;
  el('showBatasGelap').textContent = gelap;

  const exitHyst = Math.max(0, gelap - 60);
  const bandEl = el('hysteresisBandText');
  if (bandEl) {
    bandEl.textContent = `Gelap > ${gelap} · Terang < ${exitHyst} (2 dtk) · Reset 5 dtk`;
  }

  chart.setThresholds({ jarak, air, gelap });
  return { jarak, air, gelap };
}

function persistThresholds({ normalizeInputs = false } = {}) {
  const th = getThresholds({ normalizeInputs });
  storage.set(STORAGE_KEYS.cfgJarak, th.jarak);
  storage.set(STORAGE_KEYS.cfgAir, th.air);
  storage.set(STORAGE_KEYS.cfgGelap, th.gelap);
  return th;
}

function hasCompleteThresholdInputs() {
  const specs = [
    { id: 'cfgJarak', min: SENSOR_LIMITS.jarakMin },
    { id: 'cfgAir', min: SENSOR_LIMITS.airMin },
    { id: 'cfgGelap', min: SENSOR_LIMITS.gelapMin },
  ];
  return specs.every(({ id, min }) => {
    const raw = (el(id)?.value ?? '').trim();
    if (!raw) return false;
    const num = parseInt(raw, 10);
    return !Number.isNaN(num) && num >= min;
  });
}

function reevaluateLatestReadings() {
  if (appState.latestReadings) {
    const { rawJarak, rawAir, rawCahaya } = appState.latestReadings;
    processSensorData(rawJarak, rawAir, rawCahaya, '', true);
  } else {
    const th = getThresholds();
    twinScene.updateState({
      batasJarak: th.jarak,
      batasAir: th.air,
      batasGelap: th.gelap,
    });
    voiceAssistant.evaluateLdrHysteresis(200, th.gelap, el('toggleLdr').checked, Date.now());
  }
}

async function applyThresholds({ syncToHardware = true, isAuto = false, isReset = false } = {}) {
  if (appState.thresholdDebounceTimer) {
    window.clearTimeout(appState.thresholdDebounceTimer);
    appState.thresholdDebounceTimer = null;
  }

  const th = persistThresholds({ normalizeInputs: !isAuto });
  reevaluateLatestReadings();

  const signature = `${th.jarak},${th.air},${th.gelap}`;
  const isUsbReady = connManager.getMode() === 'usb' && connManager.hasSerialWriter();

  if (!syncToHardware) return;

  if (!isUsbReady) {
    if (isReset) {
      setThresholdSyncStatus(
        `Batas default (Jarak ≤ ${th.jarak} cm, Air > ${th.air}, Gelap > ${th.gelap}) diterapkan di dashboard (hubungkan USB untuk menyimpan ke memori Arduino)`,
        'warn'
      );
    } else if (!isAuto) {
      setThresholdSyncStatus(
        'Batas diterapkan di dashboard (hubungkan USB untuk menyimpan ke memori Arduino)',
        'warn'
      );
    }
    return;
  }

  if (isAuto && signature === appState.lastSyncedSignature) {
    return;
  }

  if (appState.ackTimeoutTimer) {
    window.clearTimeout(appState.ackTimeoutTimer);
    appState.ackTimeoutTimer = null;
  }

  setThresholdSyncStatus(
    isReset
      ? `Mengembalikan batas default ke Arduino (SET:${signature})...`
      : isAuto
      ? `Menyinkronkan otomatis ke Arduino (SET:${signature})...`
      : `Mengirim ke Arduino (SET:${signature})...`,
    'muted'
  );

  const res = await connManager.sendThresholds(th.jarak, th.air, th.gelap);
  if (!res.ok) {
    setThresholdSyncStatus(res.message, res.noUsb ? 'warn' : 'err');
    return;
  }

  appState.lastSyncedSignature = signature;
  appState.ackTimeoutTimer = window.setTimeout(() => {
    appState.ackTimeoutTimer = null;
    if (connManager.getMode() === 'usb') {
      setThresholdSyncStatus(
        `Perintah ${res.cmd} terkirim via USB, namun belum ada balasan ACK:SET dari Arduino.`,
        'warn'
      );
    }
  }, 3000);
}

function scheduleAutoSyncThresholds() {
  if (appState.thresholdDebounceTimer) {
    window.clearTimeout(appState.thresholdDebounceTimer);
    appState.thresholdDebounceTimer = null;
  }

  const isUsbReady = connManager.getMode() === 'usb' && connManager.hasSerialWriter();
  const autoEnabled = Boolean(el('cfgAutoSyncUsb')?.checked);

  if (!isUsbReady) {
    setThresholdSyncStatus(
      'Batas diterapkan di dashboard (hubungkan USB untuk menyimpan ke memori Arduino)',
      'muted'
    );
    return;
  }

  if (!autoEnabled) {
    setThresholdSyncStatus(
      'Perubahan tersimpan di dashboard. Klik "Terapkan ke Alat" untuk mengirim ke Arduino.',
      'warn'
    );
    return;
  }

  if (!hasCompleteThresholdInputs()) {
    setThresholdSyncStatus(
      'Melengkapi angka batas... akan dikirim otomatis setelah nilai valid.',
      'muted'
    );
    return;
  }

  appState.thresholdDebounceTimer = window.setTimeout(() => {
    appState.thresholdDebounceTimer = null;
    applyThresholds({ syncToHardware: true, isAuto: true });
  }, SENSOR_LIMITS.usbAutoSyncDebounceMs);
}

function handleSerialAck(ack) {
  if (!ack) return;

  if (ack.type === 'set') {
    if (appState.ackTimeoutTimer) {
      window.clearTimeout(appState.ackTimeoutTimer);
      appState.ackTimeoutTimer = null;
    }

    if (ack.valid) {
      const j = clampThreshold(ack.jarak, DEFAULT_THRESHOLDS.jarak, SENSOR_LIMITS.jarakMin, SENSOR_LIMITS.jarakMax);
      const a = clampThreshold(ack.air, DEFAULT_THRESHOLDS.air, SENSOR_LIMITS.airMin, SENSOR_LIMITS.airMax);
      const g = clampThreshold(ack.gelap, DEFAULT_THRESHOLDS.gelap, SENSOR_LIMITS.gelapMin, SENSOR_LIMITS.gelapMax);

      if (el('cfgJarak')) el('cfgJarak').value = String(j);
      if (el('cfgAir')) el('cfgAir').value = String(a);
      if (el('cfgGelap')) el('cfgGelap').value = String(g);

      appState.lastSyncedSignature = `${j},${a},${g}`;
      persistThresholds({ normalizeInputs: false });
      reevaluateLatestReadings();

      setThresholdSyncStatus(
        `Tersinkron ke Arduino (Jarak ≤ ${j} cm, Air > ${a}, Gelap > ${g})`,
        'ok'
      );
    } else {
      setThresholdSyncStatus(`Konfirmasi diterima dari Arduino (${ack.raw})`, 'ok');
    }
    return;
  }

  if (ack.type === 'mode') {
    const fb = el('controlFeedback');
    if (!fb) return;
    const token = (ack.mode || '').toUpperCase();
    const labelMap = {
      '1': 'Alarm Manual Aktif (1)',
      ON: 'Alarm Manual Aktif',
      MANUAL_ON: 'Alarm Manual Aktif',
      '0': 'Alarm Manual Mati (0)',
      OFF: 'Alarm Manual Mati',
      MANUAL_OFF: 'Alarm Manual Mati',
      A: 'Mode Otomatis (A)',
      AUTO: 'Mode Otomatis',
    };
    const label = labelMap[token] || ack.mode || 'Dikonfirmasi';
    fb.textContent = `Tersinkron ke Arduino: ${label} (${ack.raw})`;
    fb.className = 'status-note type-ok';
  }
}

function syncSensorCardsUI() {
  const uOn = el('toggleUltrasonic').checked;
  const wOn = el('toggleWater').checked;
  const lOn = el('toggleLdr').checked;
  const swapped = el('swapAnalogPins').checked;

  el('cardJarak').classList.toggle('disabled-card', !uOn);
  el('cardAir').classList.toggle('disabled-card', !wOn);
  el('cardCahaya').classList.toggle('disabled-card', !lOn);

  el('pinLabelAir').textContent = swapped ? 'Pin Analog A1 (Ditukar)' : 'Pin Analog A0';
  el('pinLabelLdr').textContent = swapped ? 'Pin Analog A0 (Ditukar)' : 'Pin Analog A1';

  if (!wOn) {
    el('diagAlert').classList.remove('visible');
    appState.crosstalkStreak = 0;
  }

  storage.set(STORAGE_KEYS.enUltrasonic, uOn ? '1' : '0');
  storage.set(STORAGE_KEYS.enWater, wOn ? '1' : '0');
  storage.set(STORAGE_KEYS.enLdr, lOn ? '1' : '0');
  storage.set(STORAGE_KEYS.swapAnalog, swapped ? '1' : '0');

  chart.setVisibility({ jarak: uOn, air: wOn, cahaya: lOn });
  twinScene.updateState({ uOn, wOn, lOn });

  if (appState.latestReadings) {
    const { rawJarak, rawAir, rawCahaya } = appState.latestReadings;
    processSensorData(rawJarak, rawAir, rawCahaya, '', true);
  }
}

function setCalmBadge(id, text, cls) {
  const b = el(id);
  if (!b) return;
  b.textContent = text;
  b.className = 'calm-badge' + (cls ? ' ' + cls : '');
}

// ============================================================================
// PEMROSESAN DATA SENSOR LANGSUNG
// ============================================================================
function processSensorData(rawJarak, rawAir, rawCahaya, rawText = '', isSilentReeval = false) {
  appState.latestReadings = { rawJarak, rawAir, rawCahaya };

  const now = new Date();
  const nowMs = now.getTime();
  const timeStr = now.toLocaleTimeString('id-ID', { hour12: false });
  const th = getThresholds();

  const uOn = el('toggleUltrasonic').checked;
  const wOn = el('toggleWater').checked;
  const lOn = el('toggleLdr').checked;
  const swapped = el('swapAnalogPins').checked;

  const jarak = rawJarak;
  const air = swapped ? rawCahaya : rawAir;
  const cahaya = swapped ? rawAir : rawCahaya;

  if (rawText) {
    el('rawSerialLine').textContent = `[${timeStr}] ${rawText}`;
  }
  el('valTimeUpdate').textContent = timeStr;

  // Auto-Deteksi Floating Pin A0 / ADC Crosstalk
  if (
    wOn &&
    lOn &&
    air > th.air &&
    cahaya > 300 &&
    Math.abs(air - cahaya) <= 35 &&
    !connManager.isSimulating()
  ) {
    appState.crosstalkStreak += 1;
    if (appState.crosstalkStreak >= 5) {
      el('diagAlert').classList.add('visible');
    }
  } else if (Math.abs(air - cahaya) > 50) {
    appState.crosstalkStreak = 0;
    el('diagAlert').classList.remove('visible');
  }

  // Evaluasi Histeresis LDR
  const hyst = voiceAssistant.evaluateLdrHysteresis(cahaya, th.gelap, lOn, nowMs);

  // 1. Kartu Sensor Jarak (Sky #0EA5E9 / Warm Amber saat Halangan, skala penuh 0–400 cm)
  const isOutOfRange =
    uOn && (jarak >= SENSOR_LIMITS.outOfRangeSentinel || jarak > SENSOR_LIMITS.ultrasonicMax);
  const isNear = uOn && !isOutOfRange && jarak > 0 && jarak <= th.jarak;
  const barJarak = el('barJarak');
  if (uOn) {
    if (isOutOfRange) {
      numberAnimator.setText(el('valJarak'), '>400');
      barJarak.style.width = '100%';
      barJarak.style.backgroundColor = 'var(--sem-sky)';
      barJarak.style.boxShadow = '0 0 10px rgba(14, 165, 233, 0.35)';
      setCalmBadge('txtJarakStatus', 'Di luar jangkauan > 400 cm', 'pill-ok');
    } else {
      numberAnimator.setNumber(el('valJarak'), jarak);
      const pct = Math.min(
        100,
        Math.max(0, (Math.min(jarak, SENSOR_LIMITS.ultrasonicMax) / SENSOR_LIMITS.ultrasonicMax) * 100)
      );
      barJarak.style.width = `${pct.toFixed(1)}%`;
      barJarak.style.backgroundColor = isNear ? 'var(--sem-amber)' : 'var(--sem-sky)';
      barJarak.style.boxShadow = isNear
        ? '0 0 12px rgba(245, 158, 11, 0.45)'
        : '0 0 10px rgba(14, 165, 233, 0.35)';
      setCalmBadge('txtJarakStatus', isNear ? 'Halangan Dekat' : 'Aman', isNear ? 'pill-warn' : 'pill-ok');
    }
  } else {
    numberAnimator.setText(el('valJarak'), 'Off');
    barJarak.style.width = '0%';
    barJarak.style.boxShadow = 'none';
    setCalmBadge('txtJarakStatus', 'Nonaktif', '');
  }

  // 2. Kartu Sensor Air (Emerald saat Kering / Coral #F43F5E saat Basah)
  const isWet = wOn && air > th.air;
  const barAir = el('barAir');
  if (wOn) {
    numberAnimator.setNumber(el('valAir'), air);
    const pct = Math.min(100, Math.max(0, (air / 1023) * 100));
    barAir.style.width = `${pct.toFixed(1)}%`;
    barAir.style.backgroundColor = isWet ? 'var(--sem-coral)' : 'var(--sem-emerald)';
    barAir.style.boxShadow = isWet
      ? '0 0 12px rgba(244, 63, 94, 0.48)'
      : '0 0 10px rgba(16, 185, 129, 0.32)';
    setCalmBadge('txtAirStatus', isWet ? 'Ada Genangan' : 'Kering', isWet ? 'pill-danger' : 'pill-ok');
  } else {
    numberAnimator.setText(el('valAir'), 'Off');
    barAir.style.width = '0%';
    barAir.style.boxShadow = 'none';
    setCalmBadge('txtAirStatus', 'Nonaktif', '');
  }

  // 3. Kartu Sensor Cahaya LDR (Warm Amber #F59E0B saat Gelap / Emerald saat Terang)
  const isDark = lOn && hyst.isDark;
  const barCahaya = el('barCahaya');
  if (lOn) {
    numberAnimator.setNumber(el('valCahaya'), cahaya);
    const pct = Math.min(100, Math.max(0, (cahaya / 1023) * 100));
    barCahaya.style.width = `${pct.toFixed(1)}%`;
    barCahaya.style.backgroundColor = isDark ? 'var(--sem-amber)' : 'var(--sem-emerald)';
    barCahaya.style.boxShadow = isDark
      ? '0 0 12px rgba(245, 158, 11, 0.46)'
      : '0 0 10px rgba(16, 185, 129, 0.32)';
    setCalmBadge('txtCahayaStatus', isDark ? 'Suasana Gelap' : 'Terang', isDark ? 'pill-dark' : 'pill-ok');
  } else {
    numberAnimator.setText(el('valCahaya'), 'Off');
    barCahaya.style.width = '0%';
    barCahaya.style.boxShadow = 'none';
    setCalmBadge('txtCahayaStatus', 'Nonaktif', '');
  }

  // Evaluasi Prioritas Kondisi
  let stateKey = 'safe';
  let labelStatus = 'AMAN';
  let ledOn = false;
  let buzzOn = false;
  let islandText = PRODUCT_INFO.island.safe;
  let islandMeta = 'Semua sensor normal';

  if (isWet) {
    stateKey = 'danger';
    labelStatus = 'GENANGAN AIR';
    ledOn = true;
    buzzOn = true;
    islandText = PRODUCT_INFO.island.danger;
    islandMeta = `Air ${air} ADC · Buzzer Aktif`;
  } else if (isNear) {
    stateKey = 'warn';
    labelStatus = 'HALANGAN';
    ledOn = true;
    buzzOn = true;
    islandText = PRODUCT_INFO.island.warn(jarak);
    islandMeta = 'Buzzer Peringatan Aktif';
  } else if (isDark) {
    stateKey = 'dark';
    labelStatus = 'GELAP (LED AKTIF)';
    ledOn = true;
    buzzOn = false;
    islandText = PRODUCT_INFO.island.dark;
    islandMeta = `LDR ${cahaya} ADC`;
  }

  // Update Dynamic Island & Panggung 3D Mode Gelap
  const isConnected = connManager.isConnected();
  if (isConnected) {
    updateDynamicIsland(stateKey, islandText, islandMeta);
    el('heroStage').classList.toggle('stage-night', isDark);
  }

  // Update Actuator Pills
  el('pillLed').classList.toggle('active-led', ledOn);
  el('valLedState').textContent = ledOn ? 'Menyala' : 'Mati';
  el('pillBuzz').classList.toggle('active-buzz', buzzOn);
  el('valBuzzState').textContent = buzzOn ? 'Aktif' : 'Mati';

  // Sinkronkan 3D Digital Twin
  twinScene.updateState({
    connected: isConnected,
    connectionMode: connManager.getMode(),
    jarak,
    air,
    cahaya,
    batasJarak: th.jarak,
    batasAir: th.air,
    batasGelap: th.gelap,
    uOn,
    wOn,
    lOn,
    obstacleActive: isNear,
    waterActive: isWet,
    darkActive: isDark,
    ledOn,
    buzzOn,
  });

  if (isSilentReeval) return;

  // Pemandu Suara (Anti-Spam Mode Gelap & Histeresis LDR)
  voiceAssistant.handleState({
    stateKey,
    jarak,
    nowMs,
  });

  // Update Grafik Real-Time
  chart.pushPoint({
    jarak: uOn ? jarak : 0,
    air: wOn ? air : 0,
    cahaya: lOn ? cahaya : 0,
    timeLabel: timeStr,
  });

  // Rekam Riwayat
  if (stateKey !== appState.lastStateKey || nowMs - appState.lastLogTime >= 2000) {
    appState.lastLogTime = nowMs;
    appendLog({
      time: timeStr,
      jarak: !uOn ? 'Off' : isOutOfRange ? '> 400 cm' : `${jarak} cm`,
      air: wOn ? String(air) : 'Off',
      cahaya: lOn ? String(cahaya) : 'Off',
      stateKey,
      label: labelStatus,
    });
  }
  appState.lastStateKey = stateKey;

  // Peringatan Otomatis WA / Telegram
  notifGateway.maybeSendAutoAlert({
    stateKey,
    labelStatus,
    jarak: uOn ? (isOutOfRange ? '> 400' : jarak) : 0,
    air: wOn ? air : 0,
    cahaya: lOn ? cahaya : 0,
    timeStr,
    nowMs,
  });
}

// ============================================================================
// UI PEMANDU SUARA & BATAS ULANG MODE GELAP
// ============================================================================
function renderVoiceSelect(sortedVoices, selectedName) {
  const select = el('voiceSelect');
  if (!select) return;
  select.innerHTML = '';

  if (!sortedVoices || sortedVoices.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'Suara Bawaan Browser (id-ID)';
    select.appendChild(opt);
    return;
  }

  sortedVoices.forEach((v) => {
    const opt = document.createElement('option');
    opt.value = v.name;
    const isIndo = v.lang.toLowerCase().startsWith('id');
    opt.textContent = `${isIndo ? '[ID] ' : ''}${v.name} (${v.lang})`;
    select.appendChild(opt);
  });

  if (selectedName && sortedVoices.some((v) => v.name === selectedName)) {
    select.value = selectedName;
  }
}

function syncVoiceToggleUI(enabled) {
  const sw = el('btnToggleVoice');
  if (sw && sw.type === 'checkbox') {
    sw.checked = Boolean(enabled);
  }
}

function renderDarkGuardUI(guard) {
  const box = el('darkGuardBox');
  const statusEl = el('darkGuardStatus');
  const hystEl = el('hysteresisStateText');

  if (box) box.classList.toggle('silenced', guard.silenced);
  if (statusEl) statusEl.textContent = guard.statusText;
  if (hystEl) hystEl.textContent = `Histeresis: ${guard.hysteresisLabel}`;
}

// ============================================================================
// STATUS NOTIFIKASI WA & TELEGRAM
// ============================================================================
function setNotifStatus(text, type = 'muted') {
  const box = el('notifStatus');
  if (!box) return;
  box.textContent = text;
  box.className = 'status-note';
  if (type === 'ok') box.classList.add('type-ok');
  else if (type === 'warn') box.classList.add('type-warn');
  else if (type === 'err') box.classList.add('type-err');
}

// ============================================================================
// TABEL RIWAYAT, FILTER & EXPORT CSV
// ============================================================================
function appendLog(row) {
  appState.logRows.unshift(row);
  if (appState.logRows.length > 200) appState.logRows.pop();
  renderLogTable();
}

function renderLogTable() {
  const tbody = el('logBody');
  const tabCount = el('hubLogCount');
  const rowCounter = el('logRowCounter');

  if (tabCount) {
    tabCount.textContent = String(appState.logRows.length);
    segmentedIndicator.sync();
  }

  const filtered =
    appState.logFilter === 'all'
      ? appState.logRows
      : appState.logRows.filter((r) => r.stateKey === appState.logFilter);

  if (rowCounter) {
    rowCounter.textContent = `${filtered.length} dari ${appState.logRows.length} catatan`;
  }

  if (!tbody) return;

  if (filtered.length === 0) {
    const emptyMsg =
      appState.logRows.length === 0
        ? 'Belum ada data sensor yang tercatat.'
        : 'Tidak ada catatan untuk filter ini.';
    tbody.innerHTML = `<tr><td colspan="5" class="empty-cell">${emptyMsg}</td></tr>`;
    return;
  }

  const fragment = document.createDocumentFragment();
  filtered.slice(0, 80).forEach((r) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td class="num-cell">${r.time}</td>
      <td class="num-cell">${r.jarak}</td>
      <td class="num-cell">${r.air}</td>
      <td class="num-cell">${r.cahaya}</td>
      <td><span class="log-badge tag-${r.stateKey}">${r.label}</span></td>
    `;
    fragment.appendChild(tr);
  });

  tbody.innerHTML = '';
  tbody.appendChild(fragment);
}

function exportLogCsv() {
  if (appState.logRows.length === 0) {
    window.alert('Belum ada data riwayat untuk diekspor.');
    return;
  }
  const header = 'Waktu,Jarak,Air_ADC,Cahaya_ADC,Kondisi\n';
  const body = appState.logRows
    .map((r) => `${r.time},"${r.jarak}","${r.air}","${r.cahaya}","${r.label}"`)
    .join('\n');
  const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = `riwayat-smart-blind-stick-kel3-${Date.now()}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ============================================================================
// PENGIKATAN EVENT LISTENER
// ============================================================================
function bindEvents() {
  // Navbar links & smooth scroll + hub tab auto-activation + sliding pill
  document.querySelectorAll('[data-scroll-target]').forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      navigateToTarget(
        link.dataset.scrollTarget,
        link.dataset.openHub || null,
        link.dataset.navKey || null
      );
    });
  });

  // Mobile nav toggle
  el('btnMobileNav')?.addEventListener('click', () => {
    el('mobileNavSheet')?.classList.toggle('open');
  });

  // Theme Toggle (Dark Carbon <-> Warm Ceramic Light)
  el('btnThemeToggle')?.addEventListener('click', () => {
    applyUiTheme(appState.uiTheme === 'dark' ? 'light' : 'dark', true);
  });

  // Connection Modal Open/Close
  el('btnOpenConnModal')?.addEventListener('click', openConnectionModal);
  el('btnHeroConnect')?.addEventListener('click', openConnectionModal);
  el('btnCloseConnModal')?.addEventListener('click', closeConnectionModal);
  el('connModal')?.addEventListener('click', (e) => {
    if (e.target === el('connModal')) closeConnectionModal();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeConnectionModal();
      teamSection.closeModal();
    }
  });

  // Sinkronisasi input topik MQTT di Modal & di tab Pengaturan
  const syncTopicInputs = (val) => {
    const clean = val.trim();
    el('mqttTopic').value = clean;
    el('modalMqttTopic').value = clean;
    storage.set(STORAGE_KEYS.mqttTopic, clean || MQTT_CONFIG.defaultTopic);
  };
  el('mqttTopic')?.addEventListener('change', (e) => syncTopicInputs(e.target.value));
  el('modalMqttTopic')?.addEventListener('change', (e) => syncTopicInputs(e.target.value));

  // Aksi Koneksi (MQTT / USB / Simulasi / Putuskan)
  el('btnMqttConnect')?.addEventListener('click', async () => {
    const topic = el('modalMqttTopic').value.trim() || MQTT_CONFIG.defaultTopic;
    syncTopicInputs(topic);
    closeConnectionModal();
    await connManager.connectMqtt(topic);
  });

  el('btnMqttPanelConnect')?.addEventListener('click', async () => {
    const topic = el('mqttTopic').value.trim() || MQTT_CONFIG.defaultTopic;
    syncTopicInputs(topic);
    await connManager.connectMqtt(topic);
  });

  el('btnConnect')?.addEventListener('click', async () => {
    closeConnectionModal();
    await connManager.connectSerial();
  });

  el('btnDisconnect')?.addEventListener('click', async () => {
    await connManager.disconnectAll();
    closeConnectionModal();
  });

  const startOrToggleSim = async () => {
    if (connManager.isSimulating()) {
      await connManager.disconnectAll();
    } else {
      closeConnectionModal();
      await connManager.startSimulation(() => ({
        jarak: parseInt(el('simJarak').value, 10),
        air: parseInt(el('simAir').value, 10),
        cahaya: parseInt(el('simCahaya').value, 10),
      }));
    }
  };

  el('btnSimulate')?.addEventListener('click', startOrToggleSim);
  el('btnStopSimInline')?.addEventListener('click', () => connManager.disconnectAll());

  // Slider Simulasi & Preset Cepat
  const syncSimReadouts = () => {
    el('simJarakOut').textContent = `${el('simJarak').value} cm`;
    el('simAirOut').textContent = `${el('simAir').value} ADC`;
    el('simCahayaOut').textContent = `${el('simCahaya').value} ADC`;
    if (connManager.isSimulating()) {
      connManager.triggerSimulationTick();
    }
  };
  ['simJarak', 'simAir', 'simCahaya'].forEach((id) => {
    el(id)?.addEventListener('input', syncSimReadouts);
  });

  document.querySelectorAll('[data-sim-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = btn.dataset.simPreset;
      const th = getThresholds();
      const safeDist = Math.min(SENSOR_LIMITS.ultrasonicMax, Math.max(85, th.jarak + 40));
      if (p === 'safe') {
        el('simJarak').value = safeDist;
        el('simAir').value = 35;
        el('simCahaya').value = 210;
      } else if (p === 'obstacle') {
        el('simJarak').value = Math.max(SENSOR_LIMITS.ultrasonicMin, Math.min(18, th.jarak));
        el('simAir').value = 35;
        el('simCahaya').value = 240;
      } else if (p === 'water') {
        el('simJarak').value = Math.min(SENSOR_LIMITS.ultrasonicMax, Math.max(65, th.jarak + 25));
        el('simAir').value = 540;
        el('simCahaya').value = 280;
      } else if (p === 'dark') {
        el('simJarak').value = safeDist;
        el('simAir').value = 30;
        el('simCahaya').value = 780;
      }
      syncSimReadouts();
    });
  });

  // Kontrol Kamera 3D Stage
  el('btnTwinResetCam')?.addEventListener('click', () => twinScene.resetCamera());
  el('btnTwinAutoRotate')?.addEventListener('click', () => {
    const active = twinScene.toggleAutoRotate();
    el('btnTwinAutoRotate').classList.toggle('active', active);
  });

  // Segmented Control Tabs
  document.querySelectorAll('.seg-btn[data-hub-tab]').forEach((btn) => {
    btn.addEventListener('click', () => setHubTab(btn.dataset.hubTab));
  });

  // Switch Sensor, Tukar Pin A0/A1 & Aksi Cepat Floating Pin
  ['toggleUltrasonic', 'toggleWater', 'toggleLdr', 'swapAnalogPins'].forEach((id) => {
    el(id)?.addEventListener('change', syncSensorCardsUI);
  });
  el('btnQuickDisableWater')?.addEventListener('click', () => {
    el('toggleWater').checked = false;
    syncSensorCardsUI();
  });

  // Batas Peringatan Sensor + Sinkronisasi 2 Arah Arduino (Manual & Auto-Sync USB 400 ms)
  ['cfgJarak', 'cfgAir', 'cfgGelap'].forEach((id) => {
    const input = el(id);
    if (!input) return;

    input.addEventListener('input', () => {
      persistThresholds({ normalizeInputs: false });
      reevaluateLatestReadings();
      scheduleAutoSyncThresholds();
    });

    input.addEventListener('change', () => {
      persistThresholds({ normalizeInputs: true });
      reevaluateLatestReadings();
      const isUsbReady = connManager.getMode() === 'usb' && connManager.hasSerialWriter();
      if (isUsbReady && el('cfgAutoSyncUsb')?.checked) {
        scheduleAutoSyncThresholds();
      }
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        applyThresholds({ syncToHardware: true, isAuto: false });
      }
    });
  });

  el('btnApplyThresholds')?.addEventListener('click', () => {
    applyThresholds({ syncToHardware: true, isAuto: false });
  });

  el('btnResetThresholds')?.addEventListener('click', () => {
    if (el('cfgJarak')) el('cfgJarak').value = String(DEFAULT_THRESHOLDS.jarak);
    if (el('cfgAir')) el('cfgAir').value = String(DEFAULT_THRESHOLDS.air);
    if (el('cfgGelap')) el('cfgGelap').value = String(DEFAULT_THRESHOLDS.gelap);
    applyThresholds({ syncToHardware: true, isAuto: false, isReset: true });
  });

  el('cfgAutoSyncUsb')?.addEventListener('change', (e) => {
    const enabled = Boolean(e.target.checked);
    storage.set(STORAGE_KEYS.autoSyncUsb, enabled ? '1' : '0');
    if (connManager.getMode() === 'usb' && connManager.hasSerialWriter()) {
      setThresholdSyncStatus(
        enabled
          ? 'Kirim otomatis via USB aktif (jeda 400 ms).'
          : 'Kirim otomatis dimatikan. Gunakan tombol "Terapkan ke Alat" untuk mengirim ke Arduino.',
        'muted'
      );
    }
  });

  // Perintah 2 Arah USB ('1', '0', 'A')
  const sendCmd = async (cmd) => {
    const res = await connManager.sendSerialCommand(cmd);
    const fb = el('controlFeedback');
    if (fb) {
      fb.textContent = res.message;
      fb.className = 'status-note ' + (res.ok ? 'type-ok' : 'type-warn');
    }
    if (!res.ok) window.alert(res.message);
  };
  el('btnAlarmOn')?.addEventListener('click', () => sendCmd('1'));
  el('btnAlarmOff')?.addEventListener('click', () => sendCmd('0'));
  el('btnAlarmAuto')?.addEventListener('click', () => sendCmd('A'));

  // Pemandu Suara + Anti-Spam Mode Gelap
  el('btnToggleVoice')?.addEventListener('change', (e) => {
    voiceAssistant.setEnabled(e.target.checked, true);
  });
  el('voiceSelect')?.addEventListener('change', (e) => voiceAssistant.setVoiceName(e.target.value));
  el('voiceCooldown')?.addEventListener('change', (e) => {
    e.target.value = voiceAssistant.setAlertCooldown(e.target.value);
  });
  el('voiceDarkMax')?.addEventListener('change', (e) => {
    e.target.value = voiceAssistant.setDarkMaxRepeats(e.target.value);
  });
  el('voiceDarkInterval')?.addEventListener('change', (e) => {
    e.target.value = voiceAssistant.setDarkInterval(e.target.value);
  });
  el('btnResetVoiceCounter')?.addEventListener('click', () => {
    voiceAssistant.resetDarkCounter();
  });

  el('btnTestVoiceWarn')?.addEventListener('click', () => {
    syncVoiceToggleUI(true);
    voiceAssistant.testSpeech('warn');
  });
  el('btnTestVoiceWater')?.addEventListener('click', () => {
    syncVoiceToggleUI(true);
    voiceAssistant.testSpeech('danger');
  });
  el('btnTestVoiceDark')?.addEventListener('click', () => {
    syncVoiceToggleUI(true);
    voiceAssistant.testSpeech('dark');
  });

  // Sub-Tab Peringatan (WA / Telegram)
  document.querySelectorAll('.sub-seg-btn[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.sub-seg-btn[data-tab]').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-pane').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      el(`tab-${btn.dataset.tab}`)?.classList.add('active');
    });
  });

  el('btnSaveWa')?.addEventListener('click', () => {
    const saved = notifGateway.saveWhatsAppConfig(el('fonnteToken').value, el('fonnteTarget').value);
    el('fonnteTarget').value = saved.target;
  });
  el('btnSaveTg')?.addEventListener('click', () => {
    notifGateway.saveTelegramConfig(el('tgToken').value, el('tgChatId').value);
  });
  el('btnTestWa')?.addEventListener('click', () => {
    notifGateway.testWhatsApp(el('fonnteToken').value, el('fonnteTarget').value);
  });
  el('btnTestTg')?.addEventListener('click', () => {
    notifGateway.testTelegram(el('tgToken').value, el('tgChatId').value);
  });
  el('notifChannel')?.addEventListener('change', (e) => notifGateway.setChannel(e.target.value));
  el('notifCooldown')?.addEventListener('change', (e) => {
    e.target.value = notifGateway.setCooldown(e.target.value);
  });
  el('notifAuto')?.addEventListener('change', (e) => notifGateway.setAutoEnabled(e.target.checked));

  // Filter Riwayat, Bersihkan & Export CSV
  document.querySelectorAll('.filter-chip[data-log-filter]').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.filter-chip[data-log-filter]').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      appState.logFilter = chip.dataset.logFilter || 'all';
      renderLogTable();
    });
  });

  el('btnClearLog')?.addEventListener('click', () => {
    appState.logRows.length = 0;
    renderLogTable();
  });
  el('btnExportCsv')?.addEventListener('click', exportLogCsv);
}

// ============================================================================
// BOOTSTRAP KONFIGURASI AWAL
// ============================================================================
function hydrateSavedConfig() {
  applyUiTheme(storage.get(STORAGE_KEYS.uiTheme, 'dark'), false);

  // Peringatan WA & Telegram
  const nc = notifGateway.getConfig();
  el('fonnteToken').value = nc.fonnteToken;
  el('fonnteTarget').value = nc.fonnteTarget;
  el('tgToken').value = nc.tgToken;
  el('tgChatId').value = nc.tgChatId;
  el('notifChannel').value = nc.channel;
  el('notifCooldown').value = nc.cooldownSec;
  if (notifGateway.hasAnySavedCredentials()) {
    setNotifStatus('Pengaturan notifikasi sudah tersimpan dan siap digunakan.', 'ok');
  }

  // MQTT & Pemandu Suara
  const savedTopic = storage.get(STORAGE_KEYS.mqttTopic, MQTT_CONFIG.defaultTopic);
  el('mqttTopic').value = savedTopic;
  el('modalMqttTopic').value = savedTopic;

  const vs = voiceAssistant.getSettings();
  el('voiceCooldown').value = vs.alertCooldownSec;
  el('voiceDarkMax').value = vs.darkMaxRepeats;
  el('voiceDarkInterval').value = vs.darkIntervalSec;
  syncVoiceToggleUI(vs.enabled);

  // Batas Sensor (5–400 cm, 10–1023 ADC) & Opsi Auto-Sync USB
  el('cfgJarak').value = storage.getInt(
    STORAGE_KEYS.cfgJarak,
    DEFAULT_THRESHOLDS.jarak,
    SENSOR_LIMITS.jarakMin,
    SENSOR_LIMITS.jarakMax
  );
  el('cfgAir').value = storage.getInt(
    STORAGE_KEYS.cfgAir,
    DEFAULT_THRESHOLDS.air,
    SENSOR_LIMITS.airMin,
    SENSOR_LIMITS.airMax
  );
  el('cfgGelap').value = storage.getInt(
    STORAGE_KEYS.cfgGelap,
    DEFAULT_THRESHOLDS.gelap,
    SENSOR_LIMITS.gelapMin,
    SENSOR_LIMITS.gelapMax
  );
  if (el('cfgAutoSyncUsb')) {
    el('cfgAutoSyncUsb').checked = storage.getBool(STORAGE_KEYS.autoSyncUsb, true);
  }

  // Switch Sensor & Tukar Pin A0/A1
  el('toggleUltrasonic').checked = storage.getBool(STORAGE_KEYS.enUltrasonic, true);
  el('toggleWater').checked = storage.getBool(STORAGE_KEYS.enWater, true);
  el('toggleLdr').checked = storage.getBool(STORAGE_KEYS.enLdr, true);
  el('swapAnalogPins').checked = storage.getBool(STORAGE_KEYS.swapAnalog, false);

  // Inisialisasi UI & Engine Motion
  getThresholds();
  syncSensorCardsUI();
  handleConnectionUI('offline');
  setHubTab('telemetry');
  voiceAssistant.evaluateLdrHysteresis(200, getThresholds().gelap, el('toggleLdr').checked, Date.now());
  renderLogTable();

  initGlassSheen();
  initMagneticButtons();
  initScrollReveal();
  initNavbarScroll(el('appleNav'));
}

bindEvents();
hydrateSavedConfig();
