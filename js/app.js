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
import { NotificationGateway, getModeLabelMeta } from './notifications.js';
import { VoiceAssistant } from './voice.js';
import { TelemetryChart } from './charts.js';
import { TeamSection } from './team.js';
import {
  NavbarScrollSpy,
  SegmentedIndicator,
  SmoothNumberAnimator,
  initGlassSheen,
  initHeroChoreoCleanup,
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
  lastEepromSignature: '',
  lastThresholdCache: '',
  lastLogCountText: '0',
  isPrinting: false,
  sessionStats: {
    obstacleCount: 0,
    waterCount: 0,
    minDistanceCm: null,
  },
};

// ============================================================================
// DEFERRED THREE.JS CONTROLLER (ZERO-BLOCKING FIRST PAINT & ANTI-STUCK SYNC)
// ============================================================================
function createDeferredTwinScene(hostEl, stageEl, callbacks = {}) {
  let instance = null;
  let loadingPromise = null;
  let queuedTheme = storage.get(STORAGE_KEYS.uiTheme, 'dark') === 'light' ? 'light' : 'dark';
  let queuedAutoRotate = false;
  let queuedFullscreenVideoActive = false;
  let queuedFocusKey = null;
  const queuedState = {};

  const markStageReady = () => {
    stageEl?.classList.add('is-3d-ready');
  };

  const mountNow = () => {
    if (instance || loadingPromise || !hostEl) return loadingPromise;
    loadingPromise = import('./scene3d.js')
      .then(({ DigitalTwinScene }) => {
        instance = new DigitalTwinScene(hostEl, {
          immediate: true,
          initialTheme: queuedTheme,
          initialAutoRotate: queuedAutoRotate,
          initialFullscreenVideoActive: queuedFullscreenVideoActive,
          initialState: queuedState,
          onReady: () => {
            markStageReady();
            if (queuedFocusKey) {
              const pending = queuedFocusKey;
              queuedFocusKey = null;
              instance?.setFocusPreset(pending);
            }
          },
          onVisibilityChange: callbacks.onVisibilityChange,
          onUserInteract: callbacks.onUserInteract,
          onFocusChange: callbacks.onFocusChange,
        });
        return instance;
      })
      .catch((err) => {
        loadingPromise = null;
        markStageReady();
        if (hostEl) {
          hostEl.innerHTML = `
            <div class="stage-fallback">
              <div>
                <strong>Tampilan 3D tidak dapat dimuat.</strong><br/>
                <span>${err?.message || 'Periksa koneksi internet untuk memuat modul WebGL.'}</span>
              </div>
            </div>`;
        }
        return null;
      });
    return loadingPromise;
  };

  // Jika user langsung menyentuh stage sebelum idle mount selesai, langsung muat & bangunkan 3D
  hostEl?.addEventListener(
    'pointerdown',
    () => {
      callbacks.onUserInteract?.();
      if (!instance) {
        mountNow();
      } else {
        instance.wakeUp();
      }
    },
    { passive: true }
  );

  const scheduleMount = () => {
    if (!hostEl) return;
    // Biarkan Hero + navbar + teks selesai first paint terlebih dahulu baru muat Three.js
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        window.setTimeout(() => {
          const trigger = () => {
            if (!queuedFullscreenVideoActive) {
              mountNow();
            }
          };
          if (typeof window.requestIdleCallback === 'function') {
            window.requestIdleCallback(trigger, { timeout: 360 });
          } else {
            trigger();
          }
        }, 100);
      });
    });
  };

  return {
    scheduleMount,
    setTheme(theme) {
      queuedTheme = theme === 'light' ? 'light' : 'dark';
      instance?.setTheme(queuedTheme);
    },
    updateState(nextState) {
      Object.assign(queuedState, nextState);
      instance?.updateState(nextState);
    },
    setFullscreenVideoActive(active) {
      queuedFullscreenVideoActive = Boolean(active);
      if (instance) {
        instance.setFullscreenVideoActive(queuedFullscreenVideoActive);
      } else if (!queuedFullscreenVideoActive && !loadingPromise) {
        mountNow();
      }
    },
    syncRenderLoop(forceInstantRender = false) {
      if (instance) {
        instance.syncRenderLoop(forceInstantRender);
      } else if (!queuedFullscreenVideoActive && !loadingPromise) {
        mountNow();
      }
    },
    wakeUp() {
      if (instance) {
        instance.wakeUp();
      } else if (!queuedFullscreenVideoActive && !loadingPromise) {
        mountNow();
      }
    },
    setFocusPreset(focusKey) {
      if (instance && instance.ready) {
        return instance.setFocusPreset(focusKey);
      }
      queuedFocusKey = focusKey;
      callbacks.onFocusChange?.(focusKey);
      mountNow();
      return focusKey;
    },
    toggleAutoRotate() {
      if (instance) {
        queuedAutoRotate = instance.toggleAutoRotate();
        return queuedAutoRotate;
      }
      queuedAutoRotate = !queuedAutoRotate;
      mountNow();
      return queuedAutoRotate;
    },
    resetCamera() {
      this.setFocusPreset('full');
    },
    isFullscreenVideoActive() {
      return instance ? instance.isFullscreenVideoActive : queuedFullscreenVideoActive;
    },
    isMounted() {
      return Boolean(instance && instance.ready);
    },
  };
}

let introVideoCtrl = null;

function syncFocusButtonsUI(activeKey) {
  document.querySelectorAll('.stage-focus-btn[data-cam-focus]').forEach((btn) => {
    const isActive = activeKey !== null && btn.dataset.camFocus === activeKey;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  });
}

// ============================================================================
// INISIALISASI MODUL INTI
// ============================================================================
const chart = new TelemetryChart(el('liveChart'), { maxPoints: 48 });
const twinScene = createDeferredTwinScene(el('twinCanvasHost'), el('heroStage'), {
  onVisibilityChange: (isVisible, ratio) => {
    introVideoCtrl?.handle3DVisibilityChange(isVisible, ratio);
  },
  onUserInteract: () => {
    introVideoCtrl?.pauseInlineFor3D();
  },
  onFocusChange: (focusKey) => {
    syncFocusButtonsUI(focusKey);
  },
});
const numberAnimator = new SmoothNumberAnimator(300);
const segmentedIndicator = new SegmentedIndicator(el('hubSegmented'));
const navScrollSpy = new NavbarScrollSpy(el('mainNavLinks'), {
  getActiveHubTab: () => appState.activeHubTab,
});

const notifGateway = new NotificationGateway({
  onStatus: (text, type) => setNotifStatus(text, type),
  getContext: () => ({
    mode: connManager.getMode(),
    mqttTopic: connManager.getActiveMqttTopic() || el('mqttTopic')?.value || MQTT_CONFIG.defaultTopic,
    thresholds: getThresholds(),
  }),
});

const voiceAssistant = new VoiceAssistant({
  deferVoices: true,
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
  onData: (jarak, air, cahaya, rawText, sourceLabel, eepromThresholds) => {
    if (eepromThresholds) {
      syncThresholdsFromTelemetry(eepromThresholds, sourceLabel);
    }
    processSensorData(jarak, air, cahaya, rawText);
  },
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
});

// ============================================================================
// TEMA UI (CARBON DARK <-> WARM CERAMIC LIGHT)
// ============================================================================
function applyUiTheme(theme, animate = false, { persist = true } = {}) {
  const valid = theme === 'light' ? 'light' : 'dark';
  if (animate) triggerThemeTransition(360);

  appState.uiTheme = valid;
  if (document.documentElement.getAttribute('data-theme') !== valid) {
    document.documentElement.setAttribute('data-theme', valid);
  }
  if (persist) {
    storage.set(STORAGE_KEYS.uiTheme, valid);
  }

  const iconSun = el('iconThemeSun');
  const iconMoon = el('iconThemeMoon');
  const btn = el('btnThemeToggle');
  if (iconSun) iconSun.style.display = valid === 'dark' ? 'block' : 'none';
  if (iconMoon) iconMoon.style.display = valid === 'light' ? 'block' : 'none';
  if (btn) {
    btn.title = valid === 'dark' ? 'Ganti ke Tema Terang' : 'Ganti ke Tema Gelap';
    if (animate) {
      btn.classList.remove('is-switching');
      window.requestAnimationFrame(() => btn.classList.add('is-switching'));
      if (btn.dataset.animBound !== '1') {
        btn.dataset.animBound = '1';
        btn.addEventListener('animationend', () => btn.classList.remove('is-switching'));
      }
    }
  }

  twinScene.setTheme(valid);
  chart.invalidateTheme();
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
    segmentedIndicator.scheduleSync();
    if (valid === 'telemetry') {
      chart.draw();
    }
  });
}

function setMobileNavOpen(isOpen) {
  const sheet = el('mobileNavSheet');
  const btn = el('btnMobileNav');
  if (!sheet) return;
  sheet.classList.toggle('open', isOpen);
  sheet.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
  btn?.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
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
  setMobileNavOpen(false);
}

// ============================================================================
// VIDEO PENGENALAN PRODUK (FULLSCREEN PAUSED DARI HERO + SCROLL AUTOPLAY MUTED)
// ============================================================================
function getNativeFullscreenElement() {
  return (
    document.fullscreenElement ||
    document.webkitFullscreenElement ||
    document.msFullscreenElement ||
    null
  );
}

// ============================================================================
// PLAYLIST VIDEO SHOWCASE (Modular — tambah item baru di sini untuk Video 3+)
// ============================================================================
const VIDEO_PLAYLIST = [
  {
    id: 'intro',
    shortTitle: 'Pengenalan Alat & Dashboard',
    duration: '0:57',
    kicker: 'Showcase Produk • 0:57',
    subtitle:
      'Lihat cara Smart Blind Stick mendeteksi halangan, genangan air, dan cahaya gelap sekaligus tersinkron secara langsung dengan dashboard web.',
    src: './assets/video/smart-blind-stick-intro.mp4?v=20261208b',
    poster: './assets/video/intro-poster.webp',
    ariaLabel: 'Video 1 dari 2: Pengenalan alat dan dashboard Smart Blind Stick',
    playAriaLabel: 'Putar video pengenalan Smart Blind Stick dengan suara',
    playCaption: 'Putar Video Pengenalan',
    replayCaption: 'Putar Ulang Pengenalan',
    highlights: [
      { label: 'Ultrasonik HC-SR04', color: 'var(--sem-sky)' },
      { label: 'Deteksi Genangan Air', color: 'var(--sem-coral)' },
      { label: 'Lampu LED & LDR Otomatis', color: 'var(--sem-amber)' },
    ],
  },
  {
    id: 'final',
    shortTitle: 'Arsitektur & Demo Fitur',
    duration: '1:05',
    kicker: 'Showcase Final • 1:05',
    subtitle:
      'Telusuri arsitektur Arduino Uno R3, simulasi 3D Studio interaktif, tiga jalur konektivitas (USB, MQTT, Simulasi), dan skenario pemakaian harian.',
    src: './assets/video/smart-blind-stick-final.mp4',
    poster: './assets/video/final-poster.webp',
    ariaLabel: 'Video 2 dari 2: Showcase arsitektur dan demo fitur Smart Blind Stick',
    playAriaLabel: 'Putar video showcase arsitektur dan demo fitur Smart Blind Stick dengan suara',
    playCaption: 'Putar Video Showcase Final',
    replayCaption: 'Putar Ulang Showcase Final',
    highlights: [
      { label: 'Arsitektur Arduino Uno R3', color: 'var(--sem-sky)' },
      { label: '3D Studio Interaktif', color: 'var(--sem-violet)' },
      { label: 'USB, MQTT & Mode Simulasi', color: 'var(--sem-emerald)' },
    ],
  },
];

function initIntroVideoShowcase() {
  const section = el('pengenalan');
  const sectionKicker = el('videoSectionKicker');
  const sectionSubtitle = el('videoSectionSubtitle');
  const card = el('videoShowcaseCard');
  const frame = el('videoStageFrame');
  const video = el('introVideo');
  const videoSource = el('introVideoSource');
  const overlay = el('videoPlayOverlay');
  const playBtn = el('btnPlayIntroVideo');
  const playCaption = el('videoPlayCaption');
  const heroWatchBtn = el('btnHeroWatchIntro');
  const closeFsBtn = el('btnCloseVideoFs');
  const unmutePill = el('btnVideoUnmute');
  const muteToggleBtn = el('btnVideoMuteToggle');
  const iconVolMuted = el('iconVideoVolMuted');
  const iconVolOn = el('iconVideoVolOn');
  const lblMuteToggle = el('lblVideoMuteToggle');
  const openFsBtn = el('btnVideoOpenFs');
  const fsModal = el('videoFsModal');
  const fsModalSlot = el('videoFsModalSlot');
  const prevBtn = el('btnVideoPrev');
  const nextBtn = el('btnVideoNext');
  const carouselBar = el('videoCarouselBar');
  const carouselTracksEl = el('videoCarouselTracks');
  const carouselDotsEl = el('videoCarouselDots');
  const carouselCounterEl = el('videoCarouselCounter');
  const highlightsEl = el('videoHighlights');
  const fsSlideNumEl = el('videoFsSlideNum');
  const fsSlideTitleEl = el('videoFsSlideTitle');

  if (!video || !frame || !VIDEO_PLAYLIST.length) return null;

  const origParent = frame.parentNode;
  const origNextSibling = frame.nextSibling;

  let activeIndex = 0;
  let switchTimerId = null;
  let isNativeFs = false;
  let isModalFs = false;
  let isOpeningFs = false;
  let isProgrammaticPause = false;
  let userManuallyPausedInView = false;
  let suppressAutoplayUntil = 0;
  let autoplayRetryTimerId = null;
  let heroVisibilityRatio = 1;
  let videoVisibilityRatio = 0;
  let isVideoCardInView = false;
  let savedScrollY = 0;
  let previousFocusEl = null;

  const getActiveItem = () => VIDEO_PLAYLIST[activeIndex] || VIDEO_PLAYLIST[0];
  const getDefaultPlayCaption = () => getActiveItem().playCaption || 'Putar Video';
  const getReplayCaption = () => getActiveItem().replayCaption || 'Putar Ulang Video';

  const clearAutoplayRetry = () => {
    if (autoplayRetryTimerId !== null) {
      window.clearTimeout(autoplayRetryTimerId);
      autoplayRetryTimerId = null;
    }
  };

  const isFullscreenActive = () => isNativeFs || isModalFs || isOpeningFs;

  // Gunakan preload="metadata" agar loading halaman awal dan perpindahan slide tetap cepat
  video.preload = 'metadata';

  // Sembunyikan kontrol bawaan saat overlay tombol Play kustom masih tampil (zero overlap di poster)
  video.controls = false;

  const restoreFrameToCard = () => {
    if (!origParent || frame.parentNode === origParent) return;
    if (origNextSibling && origNextSibling.parentNode === origParent) {
      origParent.insertBefore(frame, origNextSibling);
    } else {
      origParent.prepend(frame);
    }
  };

  const syncAudioUI = () => {
    const isMuted = Boolean(video.muted || video.volume === 0);
    const isPlayingNow = !video.paused && !video.ended;

    if (unmutePill) {
      unmutePill.classList.toggle('is-visible', isPlayingNow && isMuted);
    }
    if (iconVolMuted) iconVolMuted.style.display = isMuted ? 'block' : 'none';
    if (iconVolOn) iconVolOn.style.display = isMuted ? 'none' : 'block';
    if (lblMuteToggle) lblMuteToggle.textContent = isMuted ? 'Aktifkan Suara' : 'Suara Aktif';
    if (muteToggleBtn) {
      muteToggleBtn.classList.toggle('is-muted', isMuted);
      muteToggleBtn.setAttribute('aria-pressed', isMuted ? 'true' : 'false');
    }
  };

  const showPlayOverlay = (captionText = getDefaultPlayCaption()) => {
    video.controls = false;
    if (playCaption) playCaption.textContent = captionText;
    overlay?.classList.remove('is-hidden');
  };

  const setPlayingVisual = (isPlaying, { isEnded = false, isError = false } = {}) => {
    document.body.classList.toggle('video-playing', isPlaying);
    card?.classList.toggle('is-playing', isPlaying);

    if (isPlaying) {
      video.controls = true;
      overlay?.classList.add('is-hidden');
    } else if (isEnded) {
      showPlayOverlay(getReplayCaption());
    } else if (isError) {
      showPlayOverlay('Gagal Memuat · Coba Lagi');
    }

    syncAudioUI();
  };

  const pauseProgrammatically = ({ revealOverlay = false, caption = '' } = {}) => {
    if (!video.paused) {
      isProgrammaticPause = true;
      video.pause();
    }
    setPlayingVisual(false, { isEnded: video.ended });
    if (revealOverlay) {
      const label =
        caption ||
        (video.ended
          ? getReplayCaption()
          : video.currentTime > 0.25
          ? 'Lanjutkan Video'
          : getDefaultPlayCaption());
      showPlayOverlay(label);
    }
  };

  const startPlayback = ({ muted = false } = {}) => {
    if (video.preload === 'none') {
      video.preload = 'metadata';
    }
    if (video.ended) {
      video.currentTime = 0;
    }
    video.muted = Boolean(muted);
    if (!video.muted && video.volume === 0) {
      video.volume = 1;
    }
    video.controls = true;
    overlay?.classList.add('is-hidden');
    syncAudioUI();

    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        showPlayOverlay(getDefaultPlayCaption());
        setPlayingVisual(false);
      });
    }
  };

  // Render dinamis tombol label judul/nomor & dots dari array VIDEO_PLAYLIST
  const renderCarouselControls = () => {
    const total = VIDEO_PLAYLIST.length;
    const hasMultiple = total > 1;

    if (prevBtn) prevBtn.hidden = !hasMultiple;
    if (nextBtn) nextBtn.hidden = !hasMultiple;
    if (carouselBar) carouselBar.hidden = !hasMultiple;
    if (!hasMultiple) return;

    if (carouselTracksEl) {
      carouselTracksEl.textContent = '';
      VIDEO_PLAYLIST.forEach((item, idx) => {
        const isCurrent = idx === activeIndex;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = isCurrent ? 'video-track-pill active' : 'video-track-pill';
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-selected', isCurrent ? 'true' : 'false');
        btn.dataset.videoIndex = String(idx);

        const numSpan = document.createElement('span');
        numSpan.className = 'video-track-num tabular-nums';
        numSpan.textContent = `${idx + 1} / ${total}`;

        const titleSpan = document.createElement('span');
        titleSpan.className = 'video-track-title';
        titleSpan.textContent = item.shortTitle;

        const durSpan = document.createElement('span');
        durSpan.className = 'video-track-dur tabular-nums';
        durSpan.textContent = item.duration;

        btn.append(numSpan, titleSpan, durSpan);
        carouselTracksEl.appendChild(btn);
      });
    }

    if (carouselDotsEl) {
      carouselDotsEl.textContent = '';
      VIDEO_PLAYLIST.forEach((item, idx) => {
        const isCurrent = idx === activeIndex;
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = isCurrent ? 'video-carousel-dot active' : 'video-carousel-dot';
        dot.dataset.videoIndex = String(idx);
        dot.setAttribute('aria-label', `Pilih Video ${idx + 1} dari ${total}: ${item.shortTitle}`);
        dot.title = `${idx + 1} / ${total} · ${item.shortTitle}`;
        dot.setAttribute('aria-current', isCurrent ? 'true' : 'false');
        carouselDotsEl.appendChild(dot);
      });
    }
  };

  // Sinkronkan indikator aktif, judul, durasi, highlights, dan metadata aksesibilitas
  const syncActiveSlideUI = () => {
    const item = getActiveItem();
    const total = VIDEO_PLAYLIST.length;
    const counterText = `${activeIndex + 1} / ${total}`;

    if (sectionKicker) sectionKicker.textContent = item.kicker;
    if (sectionSubtitle) sectionSubtitle.textContent = item.subtitle;
    if (carouselCounterEl) carouselCounterEl.textContent = counterText;
    if (fsSlideNumEl) fsSlideNumEl.textContent = counterText;
    if (fsSlideTitleEl) fsSlideTitleEl.textContent = item.shortTitle;

    if (playBtn) {
      playBtn.setAttribute('aria-label', item.playAriaLabel || item.playCaption);
    }

    if (highlightsEl && Array.isArray(item.highlights)) {
      highlightsEl.textContent = '';
      item.highlights.forEach((hl) => {
        const span = document.createElement('span');
        span.className = 'video-highlight-item';

        const dot = document.createElement('i');
        dot.className = 'legend-dot';
        dot.style.background = hl.color;

        span.append(dot, document.createTextNode(hl.label));
        highlightsEl.appendChild(span);
      });
    }

    carouselTracksEl?.querySelectorAll('.video-track-pill').forEach((btn) => {
      const isCurrent = Number(btn.dataset.videoIndex) === activeIndex;
      btn.classList.toggle('active', isCurrent);
      btn.setAttribute('aria-selected', isCurrent ? 'true' : 'false');
    });

    carouselDotsEl?.querySelectorAll('.video-carousel-dot').forEach((dot) => {
      const isCurrent = Number(dot.dataset.videoIndex) === activeIndex;
      dot.classList.toggle('active', isCurrent);
      dot.setAttribute('aria-current', isCurrent ? 'true' : 'false');
    });
  };

  const applyVideoMediaSource = (item) => {
    video.preload = 'metadata';
    video.poster = item.poster;
    video.setAttribute('aria-label', item.ariaLabel);

    if (videoSource) {
      videoSource.setAttribute('src', item.src);
    } else {
      video.src = item.src;
    }

    video.load();
    showPlayOverlay(item.playCaption);
    syncAudioUI();
  };

  /**
   * Berpindah video di carousel secara halus:
   * jeda video aktif, transisi fade/glide, perbarui src + poster dengan preload="metadata".
   */
  const switchVideo = (targetIndex, { direction = 'next' } = {}) => {
    const total = VIDEO_PLAYLIST.length;
    if (total <= 1) return;

    const nextIndex = ((targetIndex % total) + total) % total;
    if (nextIndex === activeIndex) return;

    if (switchTimerId !== null) {
      window.clearTimeout(switchTimerId);
      switchTimerId = null;
    }

    clearAutoplayRetry();
    suppressAutoplayUntil = performance.now() + 520;
    // Biarkan user melihat poster & judul video baru tanpa langsung diinterupsi scroll autoplay muted
    userManuallyPausedInView = true;

    // 1. Jeda video sebelumnya terlebih dahulu
    pauseProgrammatically({ revealOverlay: false });

    // 2. Perbarui indeks & indikator UI secara instan
    activeIndex = nextIndex;
    const nextItem = getActiveItem();
    syncActiveSlideUI();

    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion) {
      frame.classList.remove('is-switching', 'is-switching-next', 'is-switching-prev');
      applyVideoMediaSource(nextItem);
      return;
    }

    // 3. Transisi halus keluar -> swap src & poster -> masuk kembali
    frame.classList.remove('is-switching-next', 'is-switching-prev');
    frame.classList.add(
      'is-switching',
      direction === 'prev' ? 'is-switching-prev' : 'is-switching-next'
    );

    switchTimerId = window.setTimeout(() => {
      switchTimerId = null;
      applyVideoMediaSource(nextItem);
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          frame.classList.remove('is-switching', 'is-switching-next', 'is-switching-prev');
        });
      });
    }, 175);
  };

  const maybeAutoplayOnScroll = () => {
    clearAutoplayRetry();
    if (
      isFullscreenActive() ||
      document.hidden ||
      userManuallyPausedInView ||
      !video.paused ||
      video.ended
    ) {
      return;
    }
    if (!isVideoCardInView || videoVisibilityRatio < 0.40) return;
    // Jangan mulai autoplay bila panggung 3D masih mendominasi layar
    if (heroVisibilityRatio > videoVisibilityRatio && heroVisibilityRatio >= 0.42) return;

    const remaining = suppressAutoplayUntil - performance.now();
    if (remaining > 0) {
      autoplayRetryTimerId = window.setTimeout(() => {
        autoplayRetryTimerId = null;
        maybeAutoplayOnScroll();
      }, remaining + 30);
      return;
    }

    startPlayback({ muted: true });
  };

  const openModalFallback = () => {
    if (!fsModal || !fsModalSlot) {
      isOpeningFs = false;
      twinScene.setFullscreenVideoActive(false);
      document.body.classList.remove('video-fullscreen-active');
      section?.classList.remove('is-fs-host');
      frame.classList.remove('is-fullscreen');
      return;
    }
    isNativeFs = false;
    isModalFs = true;
    isOpeningFs = false;

    fsModalSlot.appendChild(frame);
    frame.classList.add('is-fullscreen', 'is-modal-fs');
    fsModal.classList.add('open');
    fsModal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('video-fs-scroll-lock');

    window.requestAnimationFrame(() => {
      if (video.paused && playBtn && !overlay?.classList.contains('is-hidden')) {
        playBtn.focus({ preventScroll: true });
      } else {
        closeFsBtn?.focus({ preventScroll: true });
      }
    });
  };

  const finishExitFullscreen = () => {
    const wasActive = isNativeFs || isModalFs || isOpeningFs || frame.classList.contains('is-fullscreen');
    if (!wasActive) return;

    isOpeningFs = false;
    isNativeFs = false;
    clearAutoplayRetry();
    suppressAutoplayUntil = performance.now() + 360;

    // Pastikan video otomatis di-pause saat keluar dari mode fullscreen
    pauseProgrammatically({
      revealOverlay: true,
      caption: video.ended
        ? getReplayCaption()
        : video.currentTime > 0.25
        ? 'Lanjutkan Video'
        : getDefaultPlayCaption(),
    });

    if (isModalFs) {
      isModalFs = false;
      fsModal?.classList.remove('open');
      fsModal?.setAttribute('aria-hidden', 'true');
      frame.classList.remove('is-modal-fs');
      document.body.classList.remove('video-fs-scroll-lock');
    }
    restoreFrameToCard();

    frame.classList.remove('is-fullscreen');
    section?.classList.remove('is-fs-host');
    document.body.classList.remove('video-fullscreen-active');

    // Kembalikan posisi scroll & fokus tanpa merusak layout maupun kanvas 3D
    const restoreScrollAndFocus = () => {
      if (Math.abs(window.scrollY - savedScrollY) > 4) {
        window.scrollTo({ top: savedScrollY, behavior: 'instant' });
      }
      if (previousFocusEl && document.contains(previousFocusEl)) {
        try {
          previousFocusEl.focus({ preventScroll: true });
        } catch {
          // Abaikan jika elemen tidak lagi fokusabel
        }
      }
    };

    restoreScrollAndFocus();
    twinScene.setFullscreenVideoActive(false);

    window.requestAnimationFrame(() => {
      restoreScrollAndFocus();
      twinScene.wakeUp();
    });
    window.setTimeout(() => {
      twinScene.wakeUp();
    }, 150);
  };

  const closeFullscreen = () => {
    const activeFs = getNativeFullscreenElement();
    if (activeFs) {
      const exitFn =
        document.exitFullscreen ||
        document.webkitExitFullscreen ||
        document.msExitFullscreen;
      if (typeof exitFn === 'function') {
        try {
          const maybePromise = exitFn.call(document);
          if (maybePromise && typeof maybePromise.catch === 'function') {
            maybePromise.catch(() => finishExitFullscreen());
          }
          return;
        } catch {
          finishExitFullscreen();
          return;
        }
      }
    }
    if (isModalFs || isOpeningFs || frame.classList.contains('is-fullscreen')) {
      finishExitFullscreen();
    }
  };

  /**
   * Buka video ke mode Fullscreen (native Fullscreen API + fallback modal Liquid Glass).
   * Saat forcePaused = true (tombol "Tonton Pengenalan" di Hero), video TIDAK langsung diputar.
   */
  const openFullscreen = async ({ forcePaused = true } = {}) => {
    if (isFullscreenActive()) return;

    savedScrollY = window.scrollY;
    previousFocusEl =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    isOpeningFs = true;
    clearAutoplayRetry();
    suppressAutoplayUntil = performance.now() + 500;

    // Jeda render 3D hanya selama mode fullscreen video aktif
    twinScene.setFullscreenVideoActive(true);

    // Pastikan section tidak terlewat oleh content-visibility: auto atau opacity 0
    section?.classList.add('is-visible', 'is-fs-host');
    document.body.classList.add('video-fullscreen-active');
    frame.classList.add('is-fullscreen');

    if (forcePaused) {
      // JANGAN panggil play(): tampilkan dalam keadaan paused di poster/frame awal + tombol Play jelas
      video.muted = false;
      if (video.readyState > 0 && video.currentTime > 0) {
        try {
          video.currentTime = 0;
        } catch {
          // Abaikan jika stream belum seekable
        }
      }
      pauseProgrammatically({ revealOverlay: true, caption: getDefaultPlayCaption() });
    } else if (video.paused) {
      showPlayOverlay(video.ended ? getReplayCaption() : getDefaultPlayCaption());
    }

    const requestFn =
      frame.requestFullscreen ||
      frame.webkitRequestFullscreen ||
      frame.msRequestFullscreen;
    const nativeAllowed =
      document.fullscreenEnabled !== false &&
      document.webkitFullscreenEnabled !== false;

    if (typeof requestFn !== 'function' || !nativeAllowed) {
      openModalFallback();
      return;
    }

    try {
      const res = requestFn.call(frame);
      if (res && typeof res.then === 'function') {
        // Race terhadap timeout 260ms agar fallback modal Liquid Glass tetap muncul
        // bila webview/browser tidak pernah me-resolve promise requestFullscreen()
        await Promise.race([
          res,
          new Promise((resolve) => window.setTimeout(resolve, 260)),
        ]);
      } else {
        await new Promise((resolve) => window.setTimeout(resolve, 120));
      }
      if (!isOpeningFs) return;

      const fsEl = getNativeFullscreenElement();
      if (fsEl === frame || fsEl === video) {
        isNativeFs = true;
        isOpeningFs = false;
        window.requestAnimationFrame(() => {
          if (video.paused && playBtn && !overlay?.classList.contains('is-hidden')) {
            playBtn.focus({ preventScroll: true });
          }
        });
      } else {
        openModalFallback();
      }
    } catch {
      if (isOpeningFs) openModalFallback();
    }
  };

  // Sinkronisasi native fullscreenchange (termasuk tombol Esc bawaan browser)
  const onNativeFsChange = () => {
    const fsEl = getNativeFullscreenElement();
    if (fsEl === frame || fsEl === video) {
      // Jika fallback modal sempat terbuka sebelum event native datang, tutup wrapper modal dengan rapi
      if (isModalFs) {
        isModalFs = false;
        fsModal?.classList.remove('open');
        fsModal?.setAttribute('aria-hidden', 'true');
        frame.classList.remove('is-modal-fs');
        document.body.classList.remove('video-fs-scroll-lock');
      }
      isNativeFs = true;
      isOpeningFs = false;
      frame.classList.add('is-fullscreen');
      document.body.classList.add('video-fullscreen-active');
      twinScene.setFullscreenVideoActive(true);
    } else if (isNativeFs && !isModalFs) {
      finishExitFullscreen();
    }
  };
  document.addEventListener('fullscreenchange', onNativeFsChange);
  document.addEventListener('webkitfullscreenchange', onNativeFsChange);

  // Navigasi Carousel: Tombol Prev / Next
  prevBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    switchVideo(activeIndex - 1, { direction: 'prev' });
  });

  nextBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    switchVideo(activeIndex + 1, { direction: 'next' });
  });

  // Navigasi Carousel: Klik langsung pada label judul/nomor video (1 / 2, 2 / 2, dst.)
  carouselTracksEl?.addEventListener('click', (e) => {
    const targetBtn = e.target instanceof Element ? e.target.closest('.video-track-pill') : null;
    if (!targetBtn) return;
    const targetIdx = Number(targetBtn.dataset.videoIndex);
    if (Number.isNaN(targetIdx) || targetIdx === activeIndex) return;
    switchVideo(targetIdx, { direction: targetIdx < activeIndex ? 'prev' : 'next' });
  });

  // Navigasi Carousel: Klik langsung pada indikator titik (dots)
  carouselDotsEl?.addEventListener('click', (e) => {
    const targetDot = e.target instanceof Element ? e.target.closest('.video-carousel-dot') : null;
    if (!targetDot) return;
    const targetIdx = Number(targetDot.dataset.videoIndex);
    if (Number.isNaN(targetIdx) || targetIdx === activeIndex) return;
    switchVideo(targetIdx, { direction: targetIdx < activeIndex ? 'prev' : 'next' });
  });

  // Navigasi Keyboard (ArrowLeft / ArrowRight) pada kontrol carousel tanpa mengganggu seek native <video>
  card?.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    if (document.activeElement === video) return;
    const targetEl = e.target instanceof Element ? e.target : null;
    const onCarouselControl = Boolean(
      targetEl?.closest(
        '.video-carousel-arrow, .video-carousel-bar, .video-play-overlay, .video-play-btn'
      )
    );
    if (!onCarouselControl) return;
    e.preventDefault();
    if (e.key === 'ArrowLeft') {
      switchVideo(activeIndex - 1, { direction: 'prev' });
    } else {
      switchVideo(activeIndex + 1, { direction: 'next' });
    }
  });

  // Gestur geser (swipe) horizontal di perangkat sentuh saat overlay Play aktif
  let swipeStartX = 0;
  let swipeStartY = 0;
  let suppressOverlayClick = false;
  overlay?.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1) return;
      swipeStartX = e.touches[0].clientX;
      swipeStartY = e.touches[0].clientY;
    },
    { passive: true }
  );
  overlay?.addEventListener(
    'touchend',
    (e) => {
      if (e.changedTouches.length !== 1) return;
      const dx = e.changedTouches[0].clientX - swipeStartX;
      const dy = e.changedTouches[0].clientY - swipeStartY;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        suppressOverlayClick = true;
        window.setTimeout(() => {
          suppressOverlayClick = false;
        }, 320);
        if (dx < 0) {
          switchVideo(activeIndex + 1, { direction: 'next' });
        } else {
          switchVideo(activeIndex - 1, { direction: 'prev' });
        }
      }
    },
    { passive: true }
  );

  // Event tombol Hero "Tonton Pengenalan": langsung buka Fullscreen dalam keadaan PAUSED
  heroWatchBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    openFullscreen({ forcePaused: true });
  });

  // Tombol "Layar Penuh" di footer kartu video
  openFsBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    openFullscreen({ forcePaused: false });
  });

  // Tombol Tutup Fullscreen & klik backdrop modal fallback
  closeFsBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    closeFullscreen();
  });

  fsModal?.addEventListener('click', (e) => {
    if (e.target === fsModal || e.target === fsModalSlot) {
      closeFullscreen();
    }
  });

  // Klik overlay atau tombol Play: mulai putar BERSUARA atas pilihan user
  overlay?.addEventListener('click', (e) => {
    e.preventDefault();
    if (suppressOverlayClick) return;
    userManuallyPausedInView = false;
    startPlayback({ muted: false });
  });

  playBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (suppressOverlayClick) return;
    userManuallyPausedInView = false;
    startPlayback({ muted: false });
  });

  // Kontrol cepat Unmute / Toggle Suara
  unmutePill?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    video.muted = false;
    if (video.volume === 0) video.volume = 1;
    syncAudioUI();
  });

  muteToggleBtn?.addEventListener('click', () => {
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    if (!nextMuted && video.volume === 0) video.volume = 1;
    syncAudioUI();
  });

  video.addEventListener('volumechange', syncAudioUI);
  video.addEventListener('play', () => setPlayingVisual(true));
  video.addEventListener('playing', () => setPlayingVisual(true));
  video.addEventListener('pause', () => {
    if (isProgrammaticPause) {
      isProgrammaticPause = false;
    } else if (!video.ended) {
      userManuallyPausedInView = true;
    }
    if (!video.ended) {
      setPlayingVisual(false);
    }
  });
  video.addEventListener('ended', () => {
    userManuallyPausedInView = false;
    setPlayingVisual(false, { isEnded: true });
  });
  video.addEventListener('error', () => {
    setPlayingVisual(false, { isError: true });
  });

  // Jeda otomatis jika tab browser tidak aktif
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !video.paused) {
      pauseProgrammatically({ revealOverlay: false });
    }
  });

  // IntersectionObserver untuk scroll manual ke section #pengenalan:
  // Autoplay muted saat masuk viewport, otomatis pause saat keluar viewport
  if (typeof IntersectionObserver !== 'undefined' && (card || section)) {
    const videoObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (!entry) return;

        isVideoCardInView = Boolean(entry.isIntersecting);
        videoVisibilityRatio = isVideoCardInView ? entry.intersectionRatio || 0 : 0;

        if (isFullscreenActive()) return;

        if (isVideoCardInView && videoVisibilityRatio >= 0.40) {
          maybeAutoplayOnScroll();
        } else if (!isVideoCardInView || videoVisibilityRatio < 0.14) {
          clearAutoplayRetry();
          userManuallyPausedInView = false;
          if (!video.paused) {
            pauseProgrammatically({ revealOverlay: false });
          }
          twinScene.syncRenderLoop(false);
        }
      },
      { threshold: [0, 0.14, 0.3, 0.45, 0.65, 0.85] }
    );
    videoObserver.observe(card || section);
  }

  renderCarouselControls();
  syncActiveSlideUI();
  syncAudioUI();

  return {
    isModalFullscreen: () => isModalFs,
    isFullscreenActive,
    closeFullscreen,
    switchVideo,
    getPlaylist: () => VIDEO_PLAYLIST.slice(),
    pauseInlineFor3D: () => {
      if (!isFullscreenActive() && !video.paused) {
        pauseProgrammatically({ revealOverlay: false });
      }
    },
    handle3DVisibilityChange: (isVisible, ratio) => {
      heroVisibilityRatio = isVisible ? ratio : 0;
      if (isFullscreenActive()) return;

      // Begitu user scroll kembali ke atas ke area 3D, otomatis hentikan video inline agar nol konflik GPU
      if (isVisible && ratio >= 0.42 && ratio > videoVisibilityRatio && !video.paused) {
        clearAutoplayRetry();
        pauseProgrammatically({ revealOverlay: false });
      } else if (isVideoCardInView && videoVisibilityRatio >= 0.40) {
        // Jika rasio 3D baru saja turun setelah video masuk layar, izinkan autoplay muted langsung berjalan
        maybeAutoplayOnScroll();
      }
    },
  };
}

// ============================================================================
// STATUS KONEKSI, DYNAMIC ISLAND & STAGE HUD
// ============================================================================
function handleConnectionUI(mode, _label = '', { silentIsland = false } = {}) {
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
    updateDynamicIsland('idle', 'Belum Tersambung', '', silentIsland);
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

  if (!isLive) {
    appState.lastEepromSignature = '';
  }

  updateNotifModeBadge(mode);
  renderSessionMetrics();

  twinScene.updateState({
    connected: isLive,
    connectionMode: mode,
  });
}

function updateNotifModeBadge(mode) {
  const badge = el('notifModeBadge');
  const textEl = el('notifModeBadgeText');
  if (!badge || !textEl) return;
  const meta = getModeLabelMeta(mode);
  badge.className = 'notif-mode-pill';
  if (meta.key === 'serial') badge.classList.add('mode-usb');
  else if (meta.key === 'mqtt') badge.classList.add('mode-mqtt');
  else if (meta.key === 'simulation') badge.classList.add('mode-sim');
  textEl.textContent = meta.uiLabel;
}

function updateDynamicIsland(stateKey, title, meta = '', silent = false) {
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

  morphDynamicIsland(island, stateKey, silent);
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

  const cacheSig = `${jarak},${air},${gelap}`;
  if (appState.lastThresholdCache !== cacheSig) {
    appState.lastThresholdCache = cacheSig;
    el('showBatasJarak').textContent = jarak;
    el('showBatasAir').textContent = air;
    el('showBatasGelap').textContent = gelap;

    const exitHyst = Math.max(0, gelap - 60);
    const bandEl = el('hysteresisBandText');
    if (bandEl) {
      bandEl.textContent = `Gelap > ${gelap} · Terang < ${exitHyst} (2 dtk) · Reset 5 dtk`;
    }

    chart.setThresholds({ jarak, air, gelap });
  }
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

function syncSensorCardsUI({ persist = true } = {}) {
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

  if (persist) {
    storage.set(STORAGE_KEYS.enUltrasonic, uOn ? '1' : '0');
    storage.set(STORAGE_KEYS.enWater, wOn ? '1' : '0');
    storage.set(STORAGE_KEYS.enLdr, lOn ? '1' : '0');
    storage.set(STORAGE_KEYS.swapAnalog, swapped ? '1' : '0');
  }

  chart.setVisibility({ jarak: uOn, air: wOn, cahaya: lOn });
  twinScene.updateState({ uOn, wOn, lOn });

  if (appState.latestReadings) {
    const { rawJarak, rawAir, rawCahaya } = appState.latestReadings;
    processSensorData(rawJarak, rawAir, rawCahaya, '', true);
  }
}

/**
 * Baca & sinkronkan batas EEPROM Arduino (bJarak/bAir/bGelap) dari payload JSON telemetri
 * selama pengguna tidak sedang mengetik dan tidak ada pengiriman SET: yang sedang menunggu ACK.
 */
function syncThresholdsFromTelemetry(eeprom, sourceLabel = '') {
  if (!eeprom || connManager.isSimulating()) return;
  if (appState.thresholdDebounceTimer || appState.ackTimeoutTimer) return;

  const activeId = document.activeElement?.id;
  if (activeId === 'cfgJarak' || activeId === 'cfgAir' || activeId === 'cfgGelap') {
    return;
  }

  const cur = getThresholds();
  const j =
    eeprom.jarak !== null
      ? clampThreshold(eeprom.jarak, cur.jarak, SENSOR_LIMITS.jarakMin, SENSOR_LIMITS.jarakMax)
      : cur.jarak;
  const a =
    eeprom.air !== null
      ? clampThreshold(eeprom.air, cur.air, SENSOR_LIMITS.airMin, SENSOR_LIMITS.airMax)
      : cur.air;
  const g =
    eeprom.gelap !== null
      ? clampThreshold(eeprom.gelap, cur.gelap, SENSOR_LIMITS.gelapMin, SENSOR_LIMITS.gelapMax)
      : cur.gelap;

  const sig = `${j},${a},${g}`;
  if (sig === appState.lastEepromSignature) return;
  appState.lastEepromSignature = sig;
  appState.lastSyncedSignature = sig;

  if (j !== cur.jarak || a !== cur.air || g !== cur.gelap) {
    if (el('cfgJarak')) el('cfgJarak').value = String(j);
    if (el('cfgAir')) el('cfgAir').value = String(a);
    if (el('cfgGelap')) el('cfgGelap').value = String(g);
    persistThresholds({ normalizeInputs: false });
    const src = sourceLabel ? ` (${sourceLabel})` : '';
    setThresholdSyncStatus(
      `Batas EEPROM terbaca dari perangkat${src}: Jarak ≤ ${j} cm, Air > ${a}, Gelap > ${g}`,
      'ok'
    );
  }
}

function setCalmBadge(id, text, cls) {
  const b = el(id);
  if (!b) return;
  const nextClass = 'calm-badge' + (cls ? ' ' + cls : '');
  const currentBase = b.className.replace(/\bis-pop\b/g, '').replace(/\s+/g, ' ').trim();
  if (b.textContent === text && currentBase === nextClass) return;
  b.textContent = text;
  b.className = nextClass;
  window.requestAnimationFrame(() => {
    b.classList.add('is-pop');
  });
  if (b.dataset.animBound !== '1') {
    b.dataset.animBound = '1';
    b.addEventListener('animationend', () => b.classList.remove('is-pop'));
  }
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

  // 1. Kartu Sensor Jarak (Sky #0EA5E9 / Warm Amber saat Halangan, skala penuh 0–400 cm, 100% GPU scaleX)
  const isOutOfRange =
    uOn && (jarak >= SENSOR_LIMITS.outOfRangeSentinel || jarak > SENSOR_LIMITS.ultrasonicMax);
  const isNear = uOn && !isOutOfRange && jarak > 0 && jarak <= th.jarak;
  const barJarak = el('barJarak');
  if (uOn) {
    if (isOutOfRange) {
      numberAnimator.setText(el('valJarak'), '>400');
      barJarak.style.transform = 'scaleX(1)';
      barJarak.style.backgroundColor = 'var(--sem-sky)';
      setCalmBadge('txtJarakStatus', 'Di luar jangkauan > 400 cm', 'pill-ok');
    } else {
      numberAnimator.setNumber(el('valJarak'), jarak);
      const ratio = Math.min(
        1,
        Math.max(0, Math.min(jarak, SENSOR_LIMITS.ultrasonicMax) / SENSOR_LIMITS.ultrasonicMax)
      );
      barJarak.style.transform = `scaleX(${ratio.toFixed(4)})`;
      barJarak.style.backgroundColor = isNear ? 'var(--sem-amber)' : 'var(--sem-sky)';
      setCalmBadge('txtJarakStatus', isNear ? 'Halangan Dekat' : 'Aman', isNear ? 'pill-warn' : 'pill-ok');
    }
  } else {
    numberAnimator.setText(el('valJarak'), 'Off');
    barJarak.style.transform = 'scaleX(0)';
    setCalmBadge('txtJarakStatus', 'Nonaktif', '');
  }

  // 2. Kartu Sensor Air (Emerald saat Kering / Coral #F43F5E saat Basah, 100% GPU scaleX)
  const isWet = wOn && air > th.air;
  const barAir = el('barAir');
  if (wOn) {
    numberAnimator.setNumber(el('valAir'), air);
    const ratio = Math.min(1, Math.max(0, air / 1023));
    barAir.style.transform = `scaleX(${ratio.toFixed(4)})`;
    barAir.style.backgroundColor = isWet ? 'var(--sem-coral)' : 'var(--sem-emerald)';
    setCalmBadge('txtAirStatus', isWet ? 'Ada Genangan' : 'Kering', isWet ? 'pill-danger' : 'pill-ok');
  } else {
    numberAnimator.setText(el('valAir'), 'Off');
    barAir.style.transform = 'scaleX(0)';
    setCalmBadge('txtAirStatus', 'Nonaktif', '');
  }

  // 3. Kartu Sensor Cahaya LDR (Warm Amber #F59E0B saat Gelap / Emerald saat Terang, 100% GPU scaleX)
  const isDark = lOn && hyst.isDark;
  const barCahaya = el('barCahaya');
  if (lOn) {
    numberAnimator.setNumber(el('valCahaya'), cahaya);
    const ratio = Math.min(1, Math.max(0, cahaya / 1023));
    barCahaya.style.transform = `scaleX(${ratio.toFixed(4)})`;
    barCahaya.style.backgroundColor = isDark ? 'var(--sem-amber)' : 'var(--sem-emerald)';
    setCalmBadge('txtCahayaStatus', isDark ? 'Suasana Gelap' : 'Terang', isDark ? 'pill-dark' : 'pill-ok');
  } else {
    numberAnimator.setText(el('valCahaya'), 'Off');
    barCahaya.style.transform = 'scaleX(0)';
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

  // Perbarui jarak terdekat sesi dari pembacaan ultrasonik valid
  if (uOn && !isOutOfRange && Number.isFinite(jarak) && jarak > 0) {
    const roundedDist = Math.round(jarak);
    if (
      appState.sessionStats.minDistanceCm === null ||
      roundedDist < appState.sessionStats.minDistanceCm
    ) {
      appState.sessionStats.minDistanceCm = roundedDist;
      renderSessionMetrics();
    }
  }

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

  // Peringatan Otomatis WA / Telegram (dibedakan per mode koneksi aktif)
  notifGateway.maybeSendAutoAlert({
    mode: connManager.getMode(),
    thresholds: th,
    mqttTopic: connManager.getActiveMqttTopic() || el('mqttTopic')?.value || MQTT_CONFIG.defaultTopic,
    stateKey,
    labelStatus,
    jarak: uOn ? (isOutOfRange ? '> 400' : jarak) : 'Off',
    air: wOn ? air : 'Off',
    cahaya: lOn ? cahaya : 'Off',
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
// RINGKASAN METRIK SESI, TABEL RIWAYAT, FILTER, EXPORT CSV & CETAK LAPORAN
// ============================================================================
function getActiveSourceDisplay(mode) {
  if (mode === 'usb') return { label: 'USB Langsung', cls: 'source-usb' };
  if (mode === 'mqtt') return { label: 'MQTT Live', cls: 'source-mqtt' };
  if (mode === 'sim') return { label: 'Mode Simulasi', cls: 'source-sim' };
  if (mode === 'connecting') return { label: 'Menyambungkan...', cls: 'source-sim' };
  return { label: 'Belum Tersambung', cls: '' };
}

function renderSessionMetrics() {
  const obsEl = el('metricObstacleCount');
  const waterEl = el('metricWaterCount');
  const distEl = el('metricMinDistance');
  const srcEl = el('metricActiveSource');
  const srcChip = el('metricSourceChip');

  const obsText = String(appState.sessionStats.obstacleCount);
  const waterText = String(appState.sessionStats.waterCount);
  const distText =
    appState.sessionStats.minDistanceCm === null
      ? '--'
      : `${appState.sessionStats.minDistanceCm} cm`;

  if (obsEl && obsEl.textContent !== obsText) obsEl.textContent = obsText;
  if (waterEl && waterEl.textContent !== waterText) waterEl.textContent = waterText;
  if (distEl && distEl.textContent !== distText) distEl.textContent = distText;

  const mode = connManager.getMode();
  const src = getActiveSourceDisplay(mode);
  if (srcEl && srcEl.textContent !== src.label) srcEl.textContent = src.label;
  if (srcChip) {
    srcChip.className = 'session-metric-chip' + (src.cls ? ` ${src.cls}` : '');
  }
}

function appendLog(row) {
  appState.logRows.unshift(row);
  if (appState.logRows.length > 200) appState.logRows.pop();
  if (row.stateKey === 'warn') appState.sessionStats.obstacleCount += 1;
  else if (row.stateKey === 'danger') appState.sessionStats.waterCount += 1;
  renderSessionMetrics();
  renderLogTable();
}

function renderLogTable() {
  const tbody = el('logBody');
  const tabCount = el('hubLogCount');
  const rowCounter = el('logRowCounter');

  const countText = String(appState.logRows.length);
  if (tabCount && appState.lastLogCountText !== countText) {
    const lengthChanged = appState.lastLogCountText.length !== countText.length;
    appState.lastLogCountText = countText;
    tabCount.textContent = countText;
    if (lengthChanged) {
      segmentedIndicator.scheduleSync(true);
    }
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

  const rowsToRender = appState.isPrinting ? filtered : filtered.slice(0, 80);
  const fragment = document.createDocumentFragment();
  rowsToRender.forEach((r) => {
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

function preparePrintReportMetadata() {
  const now = new Date();
  const stamp = now.toLocaleString('id-ID', {
    dateStyle: 'long',
    timeStyle: 'medium',
    hour12: false,
  });
  const mode = connManager.getMode();
  const src = getActiveSourceDisplay(mode);
  const topicNote =
    mode === 'mqtt' ? ` (${connManager.getActiveMqttTopic() || MQTT_CONFIG.defaultTopic})` : '';
  const th = getThresholds();
  const filteredCount =
    appState.logFilter === 'all'
      ? appState.logRows.length
      : appState.logRows.filter((r) => r.stateKey === appState.logFilter).length;

  const tsEl = el('printReportTimestamp');
  const srcEl = el('printReportSource');
  const thEl = el('printReportThresholds');
  const cntEl = el('printReportCount');

  if (tsEl) tsEl.textContent = `${stamp} WIB`;
  if (srcEl) srcEl.textContent = `${src.label}${topicNote}`;
  if (thEl) thEl.textContent = `Jarak ≤ ${th.jarak} cm · Air > ${th.air} ADC · Gelap > ${th.gelap} ADC`;
  if (cntEl) cntEl.textContent = `${filteredCount} catatan`;
}

function printSessionReport() {
  preparePrintReportMetadata();
  appState.isPrinting = true;
  renderLogTable();
  window.print();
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
    const isOpen = !el('mobileNavSheet')?.classList.contains('open');
    setMobileNavOpen(isOpen);
  });

  // Jeda drift ambient orb saat tab browser tidak aktif
  document.addEventListener('visibilitychange', () => {
    document.body.classList.toggle('page-hidden', document.hidden);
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
      if (introVideoCtrl?.isModalFullscreen()) {
        e.preventDefault();
        introVideoCtrl.closeFullscreen();
        return;
      }
      closeConnectionModal();
      teamSection.closeModal();
      setMobileNavOpen(false);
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

  // Kontrol Kamera & Fokus Cepat 3D Stage (Penuh, Ultrasonik, Sensor Air, LED & LDR)
  document.querySelectorAll('.stage-focus-btn[data-cam-focus]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.camFocus || 'full';
      introVideoCtrl?.pauseInlineFor3D();
      twinScene.setFocusPreset(key);
    });
  });

  el('btnTwinResetCam')?.addEventListener('click', () => {
    introVideoCtrl?.pauseInlineFor3D();
    twinScene.resetCamera();
  });
  el('btnTwinAutoRotate')?.addEventListener('click', () => {
    introVideoCtrl?.pauseInlineFor3D();
    const active = twinScene.toggleAutoRotate();
    el('btnTwinAutoRotate').classList.toggle('active', active);
  });

  // Segmented Control Tabs
  document.querySelectorAll('.seg-btn[data-hub-tab]').forEach((btn) => {
    btn.addEventListener('click', () => setHubTab(btn.dataset.hubTab));
  });

  // Switch Sensor, Tukar Pin A0/A1 & Aksi Cepat Floating Pin
  ['toggleUltrasonic', 'toggleWater', 'toggleLdr', 'swapAnalogPins'].forEach((id) => {
    el(id)?.addEventListener('change', () => syncSensorCardsUI());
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
    notifGateway.testWhatsApp(el('fonnteToken').value, el('fonnteTarget').value, {
      mode: connManager.getMode(),
      mqttTopic: connManager.getActiveMqttTopic() || el('mqttTopic')?.value || MQTT_CONFIG.defaultTopic,
      thresholds: getThresholds(),
    });
  });
  el('btnTestTg')?.addEventListener('click', () => {
    notifGateway.testTelegram(el('tgToken').value, el('tgChatId').value, {
      mode: connManager.getMode(),
      mqttTopic: connManager.getActiveMqttTopic() || el('mqttTopic')?.value || MQTT_CONFIG.defaultTopic,
      thresholds: getThresholds(),
    });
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
    appState.sessionStats.obstacleCount = 0;
    appState.sessionStats.waterCount = 0;
    appState.sessionStats.minDistanceCm = null;
    renderSessionMetrics();
    renderLogTable();
  });
  el('btnExportCsv')?.addEventListener('click', exportLogCsv);
  el('btnPrintReport')?.addEventListener('click', printSessionReport);

  window.addEventListener('beforeprint', () => {
    preparePrintReportMetadata();
    if (!appState.isPrinting) {
      appState.isPrinting = true;
      renderLogTable();
    }
  });
  window.addEventListener('afterprint', () => {
    if (appState.isPrinting) {
      appState.isPrinting = false;
      renderLogTable();
    }
  });
}

// ============================================================================
// BOOTSTRAP KONFIGURASI AWAL
// ============================================================================
function hydrateSavedConfig() {
  applyUiTheme(storage.get(STORAGE_KEYS.uiTheme, 'dark'), false, { persist: false });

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

  // Inisialisasi UI & Engine Motion (nol tulis ulang localStorage & nol render grafik ganda saat refresh)
  const initialThresholds = getThresholds();
  syncSensorCardsUI({ persist: false });
  handleConnectionUI('offline', '', { silentIsland: true });
  setHubTab('telemetry');
  voiceAssistant.evaluateLdrHysteresis(
    200,
    initialThresholds.gelap,
    el('toggleLdr').checked,
    Date.now()
  );
  renderLogTable();

  introVideoCtrl = initIntroVideoShowcase();
  initHeroChoreoCleanup();
  initGlassSheen();
  initMagneticButtons();
  initScrollReveal();
  initNavbarScroll(el('appleNav'));

  // Aktifkan ambient mesh drift, suara TTS, dan Three.js 3D setelah first paint selesai
  window.requestAnimationFrame(() => {
    document.body.classList.toggle('page-hidden', document.hidden);
    document.body.classList.add('ambient-ready');
  });

  const bootVoices = () => voiceAssistant.initVoices();
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(bootVoices, { timeout: 600 });
  } else {
    window.setTimeout(bootVoices, 220);
  }

  twinScene.scheduleMount();
}

bindEvents();
hydrateSavedConfig();
