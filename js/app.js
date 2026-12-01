/**
 * app.js — Controller Utama Flagship IoT Dashboard (Apple.com + Bento Grid)
 * Mempertahankan 100% fitur koneksi USB/MQTT/Simulasi, 3D PBR Digital Twin,
 * Suara AI Anti-Spam Mode Gelap + Histeresis LDR, Gateway WA/Telegram,
 * Kontrol 2 Arah USB, Kalibrasi, Floating Pin A0, dan Log Export CSV.
 */

import {
  DEFAULT_THRESHOLDS,
  MQTT_CONFIG,
  PRESENTATION_THEMES,
  STORAGE_KEYS,
  storage,
} from './config.js';
import { ConnectionManager } from './connections.js';
import { NotificationGateway } from './notifications.js';
import { VoiceAssistant } from './voice.js';
import { TelemetryChart } from './charts.js';
import { DigitalTwinScene } from './scene3d.js';

const el = (id) => document.getElementById(id);

// ============================================================================
// RUNTIME STATE
// ============================================================================
const appState = {
  uiTheme: storage.get(STORAGE_KEYS.uiTheme, 'light'), // Default: Apple Clean Light
  themeMode: storage.get(STORAGE_KEYS.themeMode, 'stick'),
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
      voiceAssistant.speak('Dashboard terhubung ke server MQTT. Pemantauan sensor dimulai.', true);
    } else if (mode === 'usb') {
      voiceAssistant.speak('Arduino terhubung melalui USB. Pemantauan sensor dimulai.', true);
    } else if (mode === 'sim') {
      voiceAssistant.speak('Mode simulasi aktif. Silakan geser kontrol sensor.', true);
    }
  },
  onError: (msg) => {
    window.alert(msg);
  },
});

// ============================================================================
// TEMA UI (APPLE CLEAN LIGHT / APPLE PRO DARK)
// ============================================================================
function applyUiTheme(theme) {
  const valid = theme === 'dark' ? 'dark' : 'light';
  appState.uiTheme = valid;
  document.documentElement.setAttribute('data-theme', valid);
  storage.set(STORAGE_KEYS.uiTheme, valid);

  const iconSun = el('iconThemeSun');
  const iconMoon = el('iconThemeMoon');
  const btn = el('btnThemeToggle');
  if (iconSun) iconSun.style.display = valid === 'dark' ? 'block' : 'none';
  if (iconMoon) iconMoon.style.display = valid === 'light' ? 'block' : 'none';
  if (btn) {
    btn.title = valid === 'dark' ? 'Beralih ke Apple Clean Light' : 'Beralih ke Apple Pro Dark';
  }

  twinScene.setTheme(valid);
  chart.draw();
}

// ============================================================================
// MODE PRESENTASI (SMART BLIND STICK / SMART FLOOD MONITORING)
// ============================================================================
function applyPresentationTheme(mode) {
  const valid = PRESENTATION_THEMES[mode] ? mode : 'stick';
  appState.themeMode = valid;
  const t = PRESENTATION_THEMES[valid];

  el('navWordmarkText').textContent = t.wordmark;
  el('heroTitle').textContent = t.heroTitle;
  el('heroSubtitle').textContent = t.heroSubtitle;
  el('lblUltrasonic').textContent = t.ultrasonic;
  el('lblWater').textContent = t.water;
  el('lblLdr').textContent = t.ldr;
  document.title = `${t.wordmark} — Kelompok 3 PTI Universitas Lampung`;

  document.querySelectorAll('[data-theme-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.themeMode === valid);
  });

  storage.set(STORAGE_KEYS.themeMode, valid);

  if (appState.latestReadings) {
    const { rawJarak, rawAir, rawCahaya } = appState.latestReadings;
    processSensorData(rawJarak, rawAir, rawCahaya, '', true);
  }
}

// ============================================================================
// CONNECTION MODAL (APPLE FROSTED SHEET)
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
// NAVIGASI HUB (MACOS SEGMENTED CONTROL) & SMOOTH SCROLL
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

  if (valid === 'telemetry') {
    window.requestAnimationFrame(() => chart.draw());
  }
}

function navigateToTarget(targetId, optionalHubTab = null) {
  if (optionalHubTab) {
    setHubTab(optionalHubTab);
  }
  const target = el(targetId);
  if (target) {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  el('mobileNavSheet')?.classList.remove('open');
}

// ============================================================================
// KONEKSI UI, DYNAMIC ISLAND & STAGE HUD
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
    navText.textContent = 'USB Aktif';
    stageLiveLabel.textContent = 'LIVE USB';
    stageLiveDot.style.background = 'var(--sys-green)';
    modalActiveInfo.textContent = 'Terhubung melalui USB Serial (9600 baud)';
  } else if (mode === 'mqtt') {
    navPill.classList.add('state-mqtt');
    navText.textContent = 'MQTT Aktif';
    stageLiveLabel.textContent = 'LIVE MQTT';
    stageLiveDot.style.background = 'var(--accent)';
    modalActiveInfo.textContent = `Terhubung ke Broker MQTT (${el('mqttTopic').value})`;
  } else if (mode === 'sim') {
    navPill.classList.add('state-sim');
    navText.textContent = 'Simulasi';
    stageLiveLabel.textContent = 'LIVE SIMULASI';
    stageLiveDot.style.background = 'var(--sys-orange)';
    modalActiveInfo.textContent = 'Mode Simulasi Interaktif sedang berjalan';
  } else if (mode === 'connecting') {
    navPill.classList.add('state-connecting');
    navText.textContent = 'Menyambung...';
    stageLiveLabel.textContent = 'MENGHUBUNGKAN';
    stageLiveDot.style.background = 'var(--sys-orange)';
    modalActiveInfo.textContent = 'Menghubungkan ke server MQTT...';
  } else {
    navText.textContent = 'Offline';
    stageLiveLabel.textContent = 'STANDBY';
    stageLiveDot.style.background = 'var(--text-tertiary)';
    updateDynamicIsland('idle', 'Siap Terhubung', 'Standby');
    el('heroStage').classList.remove('stage-night');
  }

  navBtn.textContent = isLive ? 'Koneksi' : 'Hubungkan';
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

  island.className = 'dynamic-island';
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
}

// ============================================================================
// THRESHOLDS, SWITCH SENSOR & SWAP A0/A1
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
    bandEl.textContent = `Masuk > ${gelap} • Keluar < ${exitHyst} (2d) • Reset 5d`;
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
// PEMROSESAN TELEMETRI REAL-TIME
// ============================================================================
function processSensorData(rawJarak, rawAir, rawCahaya, rawText = '', isSilentReeval = false) {
  appState.latestReadings = { rawJarak, rawAir, rawCahaya };

  const now = new Date();
  const nowMs = now.getTime();
  const timeStr = now.toLocaleTimeString('id-ID', { hour12: false });
  const th = getThresholds();
  const theme = PRESENTATION_THEMES[appState.themeMode] || PRESENTATION_THEMES.stick;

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

  // 1. Kartu Ultrasonik
  const isNear = uOn && jarak > 0 && jarak < th.jarak;
  if (uOn) {
    el('valJarak').textContent = jarak;
    const pct = Math.min(100, Math.max(0, (Math.min(jarak, 120) / 120) * 100));
    el('barJarak').style.width = `${pct.toFixed(1)}%`;
    el('barJarak').style.backgroundColor = isNear ? 'var(--sys-orange)' : 'var(--accent)';
    setCalmBadge('txtJarakStatus', isNear ? 'Halangan Dekat' : 'Aman', isNear ? 'pill-warn' : 'pill-ok');
  } else {
    el('valJarak').textContent = 'Off';
    el('barJarak').style.width = '0%';
    setCalmBadge('txtJarakStatus', 'Nonaktif', '');
  }

  // 2. Kartu Water Level
  const isWet = wOn && air > th.air;
  if (wOn) {
    el('valAir').textContent = air;
    const pct = Math.min(100, Math.max(0, (air / 1023) * 100));
    el('barAir').style.width = `${pct.toFixed(1)}%`;
    el('barAir').style.backgroundColor = isWet ? 'var(--sys-red)' : 'var(--sys-green)';
    setCalmBadge('txtAirStatus', isWet ? 'Air Terdeteksi' : 'Kering', isWet ? 'pill-danger' : 'pill-ok');
  } else {
    el('valAir').textContent = 'Off';
    el('barAir').style.width = '0%';
    setCalmBadge('txtAirStatus', 'Nonaktif', '');
  }

  // 3. Kartu Cahaya LDR
  const isDark = lOn && hyst.isDark;
  if (lOn) {
    el('valCahaya').textContent = cahaya;
    const pct = Math.min(100, Math.max(0, (cahaya / 1023) * 100));
    el('barCahaya').style.width = `${pct.toFixed(1)}%`;
    el('barCahaya').style.backgroundColor = isDark ? 'var(--sys-indigo)' : 'var(--sys-green)';
    setCalmBadge('txtCahayaStatus', isDark ? 'Suasana Gelap' : 'Terang', isDark ? 'pill-dark' : 'pill-ok');
  } else {
    el('valCahaya').textContent = 'Off';
    el('barCahaya').style.width = '0%';
    setCalmBadge('txtCahayaStatus', 'Nonaktif', '');
  }

  // Evaluasi Prioritas Sistem
  let stateKey = 'safe';
  let labelStatus = 'AMAN';
  let ledOn = false;
  let buzzOn = false;
  let islandText = theme.islandSafe;
  let islandMeta = 'Semua sensor normal';

  if (isWet) {
    stateKey = 'danger';
    labelStatus = 'BAHAYA AIR';
    ledOn = true;
    buzzOn = true;
    islandText = theme.islandDanger;
    islandMeta = `Water ${air} ADC • Buzzer Aktif`;
  } else if (isNear) {
    stateKey = 'warn';
    labelStatus = 'HALANGAN';
    ledOn = true;
    buzzOn = true;
    islandText = theme.islandWarn(jarak);
    islandMeta = 'Buzzer Peringatan Aktif';
  } else if (isDark) {
    stateKey = 'dark';
    labelStatus = 'GELAP (LED AKTIF)';
    ledOn = true;
    buzzOn = false;
    islandText = theme.islandDark;
    islandMeta = `LDR ${cahaya} ADC`;
  }

  // Update Dynamic Island & Stage Night Mood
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

  // Asisten Suara AI (Anti-Spam Mode Gelap & Histeresis)
  voiceAssistant.handleState({
    stateKey,
    jarak,
    themeMode: appState.themeMode,
    nowMs,
  });

  // Update Grafik Apple Health
  chart.pushPoint({
    jarak: uOn ? jarak : 0,
    air: wOn ? air : 0,
    cahaya: lOn ? cahaya : 0,
    timeLabel: timeStr,
  });

  // Rekam Log Riwayat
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

  // Notifikasi Otomatis WA / Telegram
  notifGateway.maybeSendAutoAlert({
    stateKey,
    labelStatus,
    jarak: uOn ? jarak : 0,
    air: wOn ? air : 0,
    cahaya: lOn ? cahaya : 0,
    timeStr,
    themeMode: appState.themeMode,
    nowMs,
  });
}

// ============================================================================
// UI ASISTEN SUARA AI & DARK GUARD
// ============================================================================
function renderVoiceSelect(sortedVoices, selectedName) {
  const select = el('voiceSelect');
  if (!select) return;
  select.innerHTML = '';

  if (!sortedVoices || sortedVoices.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'Suara Default Browser (id-ID)';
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
// GATEWAY NOTIFIKASI UI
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
// LOG RIWAYAT, FILTER & EXPORT CSV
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

  if (tabCount) tabCount.textContent = String(appState.logRows.length);

  const filtered =
    appState.logFilter === 'all'
      ? appState.logRows
      : appState.logRows.filter((r) => r.stateKey === appState.logFilter);

  if (rowCounter) {
    rowCounter.textContent = `${filtered.length} dari ${appState.logRows.length} entri`;
  }

  if (!tbody) return;

  if (filtered.length === 0) {
    const emptyMsg =
      appState.logRows.length === 0
        ? 'Belum ada data sensor yang terekam.'
        : 'Tidak ada entri yang cocok dengan filter status terpilih.';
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
    window.alert('Belum ada data log untuk diekspor.');
    return;
  }
  const header = 'Waktu,Jarak,Water_ADC,LDR_ADC,Status\n';
  const body = appState.logRows
    .map((r) => `${r.time},"${r.jarak}","${r.air}","${r.cahaya}","${r.label}"`)
    .join('\n');
  const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = `log-iot-kelompok3-${Date.now()}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ============================================================================
// SCROLL-REVEAL ANIMATION (APPLE INTERSECTION OBSERVER)
// ============================================================================
function initScrollReveal() {
  const targets = document.querySelectorAll('.reveal');
  if (!('IntersectionObserver' in window)) {
    targets.forEach((node) => node.classList.add('is-visible'));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.08, rootMargin: '0px 0px -30px 0px' }
  );

  targets.forEach((node) => observer.observe(node));
}

// ============================================================================
// PENGIKATAN EVENT LISTENER
// ============================================================================
function bindEvents() {
  // Navbar links & smooth scroll + hub tab auto-activation
  document.querySelectorAll('[data-scroll-target]').forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      navigateToTarget(link.dataset.scrollTarget, link.dataset.openHub || null);
    });
  });

  // Mobile nav toggle
  el('btnMobileNav')?.addEventListener('click', () => {
    el('mobileNavSheet')?.classList.toggle('open');
  });

  // Theme Toggle (Light / Dark)
  el('btnThemeToggle')?.addEventListener('click', () => {
    applyUiTheme(appState.uiTheme === 'light' ? 'dark' : 'light');
  });

  // Presentation Mode Switcher (Smart Blind Stick / Smart Flood Monitoring)
  document.querySelectorAll('[data-theme-mode]').forEach((btn) => {
    btn.addEventListener('click', () => applyPresentationTheme(btn.dataset.themeMode));
  });

  // Connection Modal Open/Close
  el('btnOpenConnModal')?.addEventListener('click', openConnectionModal);
  el('btnHeroConnect')?.addEventListener('click', openConnectionModal);
  el('btnCloseConnModal')?.addEventListener('click', closeConnectionModal);
  el('connModal')?.addEventListener('click', (e) => {
    if (e.target === el('connModal')) closeConnectionModal();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeConnectionModal();
  });

  // Sinkronisasi input topik MQTT di Modal & di tab Kontrol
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

  // macOS Segmented Control Tabs
  document.querySelectorAll('.seg-btn[data-hub-tab]').forEach((btn) => {
    btn.addEventListener('click', () => setHubTab(btn.dataset.hubTab));
  });

  // Switch Sensor, Swap A0/A1 & Floating Pin Quick Action
  ['toggleUltrasonic', 'toggleWater', 'toggleLdr', 'swapAnalogPins'].forEach((id) => {
    el(id)?.addEventListener('change', syncSensorCardsUI);
  });
  el('btnQuickDisableWater')?.addEventListener('click', () => {
    el('toggleWater').checked = false;
    syncSensorCardsUI();
  });

  // Threshold Calibration
  ['cfgJarak', 'cfgAir', 'cfgGelap'].forEach((id) => {
    el(id)?.addEventListener('input', () => {
      persistThresholds();
      if (appState.latestReadings) {
        const { rawJarak, rawAir, rawCahaya } = appState.latestReadings;
        processSensorData(rawJarak, rawAir, rawCahaya, '', true);
      }
    });
  });

  // 2-Way USB Commands ('1', '0', 'A')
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

  // Asisten Suara AI + Anti-Spam Gelap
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
    voiceAssistant.testSpeech('warn', appState.themeMode);
  });
  el('btnTestVoiceWater')?.addEventListener('click', () => {
    syncVoiceToggleUI(true);
    voiceAssistant.testSpeech('danger', appState.themeMode);
  });
  el('btnTestVoiceDark')?.addEventListener('click', () => {
    syncVoiceToggleUI(true);
    voiceAssistant.testSpeech('dark', appState.themeMode);
  });

  // Notification Gateway Sub-Tabs (WA / Telegram)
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
    notifGateway.testWhatsApp(appState.themeMode, el('fonnteToken').value, el('fonnteTarget').value);
  });
  el('btnTestTg')?.addEventListener('click', () => {
    notifGateway.testTelegram(appState.themeMode, el('tgToken').value, el('tgChatId').value);
  });
  el('notifChannel')?.addEventListener('change', (e) => notifGateway.setChannel(e.target.value));
  el('notifCooldown')?.addEventListener('change', (e) => {
    e.target.value = notifGateway.setCooldown(e.target.value);
  });
  el('notifAuto')?.addEventListener('change', (e) => notifGateway.setAutoEnabled(e.target.checked));

  // Filter Log, Clear & CSV Export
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
  applyUiTheme(storage.get(STORAGE_KEYS.uiTheme, 'light'));

  // Gateway Notifikasi
  const nc = notifGateway.getConfig();
  el('fonnteToken').value = nc.fonnteToken;
  el('fonnteTarget').value = nc.fonnteTarget;
  el('tgToken').value = nc.tgToken;
  el('tgChatId').value = nc.tgChatId;
  el('notifChannel').value = nc.channel;
  el('notifCooldown').value = nc.cooldownSec;
  if (notifGateway.hasAnySavedCredentials()) {
    setNotifStatus('Konfigurasi gateway tersimpan dan siap digunakan.', 'ok');
  }

  // MQTT & Suara AI
  const savedTopic = storage.get(STORAGE_KEYS.mqttTopic, MQTT_CONFIG.defaultTopic);
  el('mqttTopic').value = savedTopic;
  el('modalMqttTopic').value = savedTopic;

  const vs = voiceAssistant.getSettings();
  el('voiceCooldown').value = vs.alertCooldownSec;
  el('voiceDarkMax').value = vs.darkMaxRepeats;
  el('voiceDarkInterval').value = vs.darkIntervalSec;
  syncVoiceToggleUI(vs.enabled);

  // Thresholds
  el('cfgJarak').value = storage.getInt(STORAGE_KEYS.cfgJarak, DEFAULT_THRESHOLDS.jarak, 5, 200);
  el('cfgAir').value = storage.getInt(STORAGE_KEYS.cfgAir, DEFAULT_THRESHOLDS.air, 50, 1000);
  el('cfgGelap').value = storage.getInt(STORAGE_KEYS.cfgGelap, DEFAULT_THRESHOLDS.gelap, 100, 1000);

  // Sensor Toggles & Pin Swap
  el('toggleUltrasonic').checked = storage.getBool(STORAGE_KEYS.enUltrasonic, true);
  el('toggleWater').checked = storage.getBool(STORAGE_KEYS.enWater, true);
  el('toggleLdr').checked = storage.getBool(STORAGE_KEYS.enLdr, true);
  el('swapAnalogPins').checked = storage.getBool(STORAGE_KEYS.swapAnalog, false);

  // Presentation Mode
  applyPresentationTheme(storage.get(STORAGE_KEYS.themeMode, 'stick'));

  // Initial UI Sync
  getThresholds();
  syncSensorCardsUI();
  handleConnectionUI('offline');
  setHubTab('telemetry');
  voiceAssistant.evaluateLdrHysteresis(200, getThresholds().gelap, el('toggleLdr').checked, Date.now());
  renderLogTable();
  initScrollReveal();
}

bindEvents();
hydrateSavedConfig();
