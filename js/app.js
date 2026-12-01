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
  } else if (mode === 'mqtt') {
    navPill.classList.add('state-mqtt');
    navText.textContent = 'Aktif • MQTT';
    stageLiveLabel.textContent = 'Aktif • MQTT';
    stageLiveDot.style.background = 'var(--sem-sky)';
    modalActiveInfo.textContent = `Tersambung ke MQTT (${el('mqttTopic').value})`;
  } else if (mode === 'sim') {
    navPill.classList.add('state-sim');
    navText.textContent = 'Mode Simulasi';
    stageLiveLabel.textContent = 'Mode Simulasi';
    stageLiveDot.style.background = 'var(--sem-amber)';
    modalActiveInfo.textContent = 'Mode Simulasi sedang berjalan';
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
// AMBANG BATAS, SWITCH SENSOR & TUKAR PIN A0/A1
// ============================================================================
function getThresholds() {
  const jarak = Math.min(200, Math.max(5, parseInt(el('cfgJarak').value, 10) || DEFAULT_THRESHOLDS.jarak));
  const air = Math.min(1000, Math.max(50, parseInt(el('cfgAir').value, 10) || DEFAULT_THRESHOLDS.air));
  const gelap = Math.min(1000, Math.max(100, parseInt(el('cfgGelap').value, 10) || DEFAULT_THRESHOLDS.gelap));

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

function persistThresholds() {
  const th = getThresholds();
  storage.set(STORAGE_KEYS.cfgJarak, th.jarak);
  storage.set(STORAGE_KEYS.cfgAir, th.air);
  storage.set(STORAGE_KEYS.cfgGelap, th.gelap);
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

  // 1. Kartu Sensor Jarak (Sky #0EA5E9 / Warm Amber saat Halangan)
  const isNear = uOn && jarak > 0 && jarak < th.jarak;
  const barJarak = el('barJarak');
  if (uOn) {
    numberAnimator.setNumber(el('valJarak'), jarak);
    const pct = Math.min(100, Math.max(0, (Math.min(jarak, 120) / 120) * 100));
    barJarak.style.width = `${pct.toFixed(1)}%`;
    barJarak.style.backgroundColor = isNear ? 'var(--sem-amber)' : 'var(--sem-sky)';
    barJarak.style.boxShadow = isNear
      ? '0 0 12px rgba(245, 158, 11, 0.45)'
      : '0 0 10px rgba(14, 165, 233, 0.35)';
    setCalmBadge('txtJarakStatus', isNear ? 'Halangan Dekat' : 'Aman', isNear ? 'pill-warn' : 'pill-ok');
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
      jarak: uOn ? `${jarak} cm` : 'Off',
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
    jarak: uOn ? jarak : 0,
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
      if (p === 'safe') {
        el('simJarak').value = 85;
        el('simAir').value = 35;
        el('simCahaya').value = 210;
      } else if (p === 'obstacle') {
        el('simJarak').value = 18;
        el('simAir').value = 35;
        el('simCahaya').value = 240;
      } else if (p === 'water') {
        el('simJarak').value = 65;
        el('simAir').value = 540;
        el('simCahaya').value = 280;
      } else if (p === 'dark') {
        el('simJarak').value = 85;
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

  // Batas Peringatan Sensor
  ['cfgJarak', 'cfgAir', 'cfgGelap'].forEach((id) => {
    el(id)?.addEventListener('input', () => {
      persistThresholds();
      if (appState.latestReadings) {
        const { rawJarak, rawAir, rawCahaya } = appState.latestReadings;
        processSensorData(rawJarak, rawAir, rawCahaya, '', true);
      }
    });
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

  // Batas Sensor
  el('cfgJarak').value = storage.getInt(STORAGE_KEYS.cfgJarak, DEFAULT_THRESHOLDS.jarak, 5, 200);
  el('cfgAir').value = storage.getInt(STORAGE_KEYS.cfgAir, DEFAULT_THRESHOLDS.air, 50, 1000);
  el('cfgGelap').value = storage.getInt(STORAGE_KEYS.cfgGelap, DEFAULT_THRESHOLDS.gelap, 100, 1000);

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
