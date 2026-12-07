/**
 * scene3d.js — Studio 3D Interaktif Smart Blind Stick (Three.js PBR, 60 FPS)
 * - Cyclorama atmosferik radial sinkron Dark (Obsidian Emerald-Sky) & Light (Apple Ceramic Studio)
 * - 72 partikel cahaya mikro (THREE.Points shader murni di GPU)
 * - Lantai grid radar melingkar dengan edge fade & cincin denyut sonar dinamis
 * - Pencahayaan studio 3 titik (Warm Key, Cool Rim, Soft Fill) + bounce reaktif
 * - Efek sensor dinamis: gelombang ultrasonik + halangan hologram (5–400 cm),
 *   riak air biru berpendar, dan redup studio + kerucut cahaya volumetrik LED D4
 * - Tombol fokus kamera cepat (Penuh, Ultrasonik, Sensor Air, LED & LDR) + ring highlight
 * - Anti-stuck render controller tunggal syncRenderLoop() + WebGL context-loss recovery
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DEFAULT_THRESHOLDS, SENSOR_LIMITS } from './config.js';

// Framing lensa telephoto 34 deg agar seluruh tongkat (y: 0.00..2.47) selalu utuh,
// proporsional, dan terpusat sempurna dengan jarak aman dari Dynamic Island & kontrol bawah
const CAMERA_PRESETS = {
  safe: {
    pos: new THREE.Vector3(3.48, 1.98, 6.46),
    target: new THREE.Vector3(0, 1.12, 0.06),
  },
  obstacle: {
    pos: new THREE.Vector3(3.90, 1.94, 6.34),
    target: new THREE.Vector3(0, 1.12, 0.36),
  },
  water: {
    pos: new THREE.Vector3(3.32, 1.88, 6.26),
    target: new THREE.Vector3(0, 1.04, 0.14),
  },
  dark: {
    pos: new THREE.Vector3(3.66, 2.02, 6.38),
    target: new THREE.Vector3(0, 1.10, 0.38),
  },
};

// Preset fokus kamera cepat untuk inspeksi komponen tongkat secara dekat
const FOCUS_PRESETS = {
  full: {
    pos: new THREE.Vector3(3.48, 1.98, 6.46),
    target: new THREE.Vector3(0, 1.12, 0.06),
    ring: null,
  },
  ultrasonic: {
    pos: new THREE.Vector3(1.02, 1.32, 1.74),
    target: new THREE.Vector3(0, 1.09, 0.08),
    ring: {
      pos: new THREE.Vector3(0, 1.092, 0.045),
      radius: 0.255,
      color: 0x38bdf8,
      tiltX: 0.12,
    },
  },
  water: {
    pos: new THREE.Vector3(0.92, 0.62, 1.56),
    target: new THREE.Vector3(0, 0.27, 0.17),
    ring: {
      pos: new THREE.Vector3(0, 0.272, 0.165),
      radius: 0.185,
      color: 0x0ea5e9,
      tiltX: -0.165,
    },
  },
  led: {
    pos: new THREE.Vector3(0.90, 1.78, 1.52),
    target: new THREE.Vector3(0, 1.60, 0.01),
    ring: {
      pos: new THREE.Vector3(0, 1.605, -0.012),
      radius: 0.235,
      color: 0xfbbf24,
      tiltX: -0.165,
    },
  },
};

// Pencahayaan Studio 3 Titik: Warm Key Light, Cool Rim Light, & Soft Fill Light
const LIGHT_PRESETS = {
  safe: {
    keyColor: new THREE.Color(0xfffdf8),
    keyInt: 2.25,
    fillColor: new THREE.Color(0xeaf0f6),
    fillInt: 0.88,
    rimColor: new THREE.Color(0xc2e6ff), // Cool Rim Light untuk siluet metalik tajam
    rimInt: 1.58,
    hemiInt: 0.82,
    envInt: 0.96,
    bounceColor: new THREE.Color(0x10b981),
    bounceInt: 0.36,
    bouncePos: new THREE.Vector3(0, 0.52, 0.48),
    floorRoughness: 0.26,
    sonarColor: new THREE.Color(0x10b981),
    auraAccent: new THREE.Color(0x0ea5e9),
  },
  obstacle: {
    keyColor: new THREE.Color(0xfff7ed),
    keyInt: 1.88,
    fillColor: new THREE.Color(0xfde68a),
    fillInt: 0.72,
    rimColor: new THREE.Color(0xfbbf24),
    rimInt: 1.65,
    hemiInt: 0.64,
    envInt: 0.82,
    bounceColor: new THREE.Color(0xf59e0b),
    bounceInt: 1.05,
    bouncePos: new THREE.Vector3(0, 0.58, 1.15),
    floorRoughness: 0.22,
    sonarColor: new THREE.Color(0xf59e0b),
    auraAccent: new THREE.Color(0xf59e0b),
  },
  water: {
    keyColor: new THREE.Color(0xf4f9ff),
    keyInt: 1.82,
    fillColor: new THREE.Color(0xbae6fd),
    fillInt: 0.86,
    rimColor: new THREE.Color(0x38bdf8), // Cool Aqua Rim saat genangan air aktif
    rimInt: 1.72,
    hemiInt: 0.62,
    envInt: 0.86,
    bounceColor: new THREE.Color(0x0ea5e9),
    bounceInt: 1.25,
    bouncePos: new THREE.Vector3(0, 0.28, 0.20),
    floorRoughness: 0.16,
    sonarColor: new THREE.Color(0x38bdf8),
    auraAccent: new THREE.Color(0x0ea5e9),
  },
  dark: {
    keyColor: new THREE.Color(0xa8b4c4),
    keyInt: 0.13,
    fillColor: new THREE.Color(0x71717a),
    fillInt: 0.15,
    rimColor: new THREE.Color(0xfde68a),
    rimInt: 0.62,
    hemiInt: 0.08,
    envInt: 0.14,
    bounceColor: new THREE.Color(0xf59e0b),
    bounceInt: 0.98,
    bouncePos: new THREE.Vector3(0, 0.28, 1.48),
    floorRoughness: 0.17,
    sonarColor: new THREE.Color(0xfbbf24),
    auraAccent: new THREE.Color(0xf59e0b),
  },
};

const FLOOR_COLORS = {
  darkStudio: new THREE.Color(0x0e1116),
  lightStudio: new THREE.Color(0xf5f5f7),
  nightStudio: new THREE.Color(0x06070a),
};

const HEMI_SKY_COLORS = {
  dark: new THREE.Color(0xeef6ff),
  light: new THREE.Color(0xffffff),
};

const HEMI_GROUND_COLORS = {
  dark: new THREE.Color(0x13191e),
  light: new THREE.Color(0xe5e6eb),
};

const PARTICLE_COUNT = 72;

/**
 * Tekstur brushed metal halus untuk batang anodized aluminum/titanium
 */
function createBrushedMetalTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y++) {
    const v = 112 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, 256, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 10);
  return tex;
}

/**
 * Tekstur alpha radial untuk lantai studio reflektif agar menyatu seamless tanpa tepi keras
 */
function createStudioFloorAlphaTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Three.js alphaMap membaca kanal luminans grayscale (putih = 1.0, hitam = 0.0)
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 512, 512);

  const grad = ctx.createRadialGradient(256, 256, 12, 256, 256, 248);
  grad.addColorStop(0.0, '#ffffff');
  grad.addColorStop(0.24, '#cccccc');
  grad.addColorStop(0.48, '#585858');
  grad.addColorStop(0.74, '#141414');
  grad.addColorStop(1.0, '#000000');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);
  return new THREE.CanvasTexture(canvas);
}

/**
 * Tekstur micro-grain halus pada permukaan lantai studio obsidian reflektif
 */
function createStudioFloorBumpTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const imgData = ctx.createImageData(256, 256);
  const data = imgData.data;

  for (let i = 0; i < data.length; i += 4) {
    const v = 120 + Math.floor(Math.random() * 16);
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

/**
 * Tekstur mesh akustik halus pada kedua mata transducer HC-SR04
 */
function createTransducerMeshTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#181C24';
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = '#64748B';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 128; i += 8) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 128);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(128, i);
    ctx.stroke();
  }

  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(64, 64, 46, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Tekstur papan sensor Water Level dengan jejak konduktor emas/tembaga realistis
 */
function createWaterProbeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#8B1A1A';
  ctx.fillRect(0, 0, 128, 256);

  ctx.strokeStyle = '#B91C1C';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 124, 252);

  ctx.fillStyle = '#6B1414';
  ctx.fillRect(8, 8, 112, 48);

  [28, 64, 100].forEach((x) => {
    ctx.fillStyle = '#EAB308';
    ctx.beginPath();
    ctx.arc(x, 28, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1C1C1E';
    ctx.beginPath();
    ctx.arc(x, 28, 3.6, 0, Math.PI * 2);
    ctx.fill();
  });

  for (let i = 0; i < 10; i++) {
    const x = 13 + i * 10.6;
    const even = i % 2 === 0;
    const grad = ctx.createLinearGradient(x, 68, x + 5, 240);
    grad.addColorStop(0, even ? '#FDE047' : '#F59E0B');
    grad.addColorStop(0.5, even ? '#FACC15' : '#D97706');
    grad.addColorStop(1, '#B45309');
    ctx.fillStyle = grad;
    ctx.fillRect(x, even ? 66 : 78, 5.4, 166);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Tekstur elemen optik LDR CdS bergelombang
 */
function createLdrOpticalTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#DFC9A6';
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = '#A62822';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const y = 22 + i * 16.5;
    if (i % 2 === 0) {
      ctx.moveTo(22, y);
      ctx.lineTo(106, y);
    } else {
      ctx.moveTo(106, y);
      ctx.lineTo(22, y);
    }
  }
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Tekstur contact shadow lembut berlapis di bawah ujung karet tongkat
 */
function createContactShadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createRadialGradient(128, 128, 4, 128, 128, 122);
  grad.addColorStop(0.0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.24, 'rgba(0, 0, 0, 0.36)');
  grad.addColorStop(0.58, 'rgba(0, 0, 0, 0.12)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(canvas);
}

/**
 * Tekstur hologram scanline halus (repeating) untuk bidang halangan 3D
 */
function createHologramBarrierTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.14)');
  grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.38)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.14)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  for (let y = 0; y < 256; y += 8) {
    ctx.fillRect(0, y, 256, 2);
  }

  // Garis grid vertikal tipis bergaya sonar HUD
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  for (let x = 0; x < 256; x += 32) {
    ctx.fillRect(x, 0, 1, 256);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Tekstur alpha radial halus untuk genangan air berpendar biru tanpa tepi tajam
 */
function createWaterPuddleAlphaTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 256, 256);

  const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 124);
  grad.addColorStop(0.0, '#ffffff');
  grad.addColorStop(0.45, '#e2e2e2');
  grad.addColorStop(0.74, '#6e6e6e');
  grad.addColorStop(0.92, '#1c1c1c');
  grad.addColorStop(1.0, '#000000');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(canvas);
}

/**
 * Tekstur lingkaran cahaya lembut di lantai untuk sorotan LED
 */
function createFloorLightPoolTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createRadialGradient(128, 128, 6, 128, 128, 124);
  grad.addColorStop(0.0, 'rgba(255, 252, 230, 0.96)');
  grad.addColorStop(0.32, 'rgba(254, 240, 138, 0.56)');
  grad.addColorStop(0.68, 'rgba(253, 224, 71, 0.16)');
  grad.addColorStop(1.0, 'rgba(253, 230, 138, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Geometri kotak polycarbonate dengan sudut chamfer/bevel halus ala hardware Apple
 */
function createRoundedBoxGeometry(width, height, depth, radius = 0.022, bevel = 0.012) {
  const shape = new THREE.Shape();
  const w = width / 2 - bevel;
  const h = height / 2 - bevel;
  const r = Math.min(radius, w, h);

  shape.moveTo(-w + r, -h);
  shape.lineTo(w - r, -h);
  shape.quadraticCurveTo(w, -h, w, -h + r);
  shape.lineTo(w, h - r);
  shape.quadraticCurveTo(w, h, w - r, h);
  shape.lineTo(-w + r, h);
  shape.quadraticCurveTo(-w, h, -w, h - r);
  shape.lineTo(-w, -h + r);
  shape.quadraticCurveTo(-w, -h, -w + r, -h);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, depth - bevel * 2),
    bevelEnabled: true,
    bevelSegments: 5,
    steps: 1,
    bevelSize: bevel,
    bevelThickness: bevel,
  });
  geo.center();
  return geo;
}

export class DigitalTwinScene {
  constructor(containerEl, options = {}) {
    this.container = containerEl;
    this.onReady = typeof options.onReady === 'function' ? options.onReady : null;
    this.onVisibilityChange =
      typeof options.onVisibilityChange === 'function' ? options.onVisibilityChange : null;
    this.onUserInteract =
      typeof options.onUserInteract === 'function' ? options.onUserInteract : null;
    this.onFocusChange =
      typeof options.onFocusChange === 'function' ? options.onFocusChange : null;

    this.ready = false;
    this.disposed = false;
    this.isContextLost = false;

    this.uiTheme = options.initialTheme === 'light' ? 'light' : 'dark';
    this.userAutoRotate = Boolean(options.initialAutoRotate);
    this.manualCameraLock = false;
    this.isDragging = false;
    this.activeFocusKey = 'full';
    this.focusLerpActive = false;
    this._focusGoalPos = new THREE.Vector3();
    this._focusGoalTarget = new THREE.Vector3();
    this._focusRingTargetAlpha = 0;
    this._focusRingAlpha = 0;

    this.powerUpProgress = null;

    // 3 state utama yang dipantau satu pintu oleh syncRenderLoop()
    this.is3DVisible = true;
    this.isFullscreenVideoActive = Boolean(
      options.initialFullscreenVideoActive ?? options.initialPausedByVideo
    );
    this.visibilityRatio = 1;

    this.rafId = null;
    this._initRafId = null;
    this._initTimerId = null;
    this._fsResizeTimerId = null;
    this._hasAnimated = false;
    this._elapsed = 0;
    this._boundAnimate = () => this._animate();

    // Scratch vectors/colors (zero per-frame heap allocation)
    this._tempCamGoal = new THREE.Vector3();
    this._tempTargetGoal = new THREE.Vector3();
    this._tempCamOffset = new THREE.Vector3();
    this._tempWheelOffset = new THREE.Vector3();
    this._tempLedWorldPos = new THREE.Vector3();
    this._tempRadarWorldPos = new THREE.Vector3();
    this._tempBouncePos = new THREE.Vector3();
    this._tempCriticalColor = new THREE.Color(0xf43f5e);
    this._tempSkyColor = new THREE.Color(0x0ea5e9);
    this._tempEmeraldColor = new THREE.Color(0x10b981);
    this._tempAmberColor = new THREE.Color(0xf59e0b);
    this._tempFloorColor = new THREE.Color();
    this._tempHemiSky = new THREE.Color();
    this._tempHemiGround = new THREE.Color();
    this._tempSonarColor = new THREE.Color(0x10b981);
    this._tempAuraColor = new THREE.Color(0x0ea5e9);

    this.state = {
      connected: false,
      connectionMode: 'offline',
      jarak: 100,
      air: 0,
      cahaya: 200,
      batasJarak: 40,
      batasAir: 300,
      batasGelap: 600,
      uOn: true,
      wOn: true,
      lOn: true,
      obstacleActive: false,
      waterActive: false,
      darkActive: false,
      ledOn: false,
      buzzOn: false,
    };

    this.smooth = {
      darkFactor: 0,
      lightThemeFactor: this.uiTheme === 'light' ? 1 : 0,
      offlineFactor: 1,
      obstacleAlpha: 0,
      obstacleDangerAlpha: 0,
      obstacleZ: 2.1,
      waterAlpha: 0,
      ledPower: 0,
      radarPhase: 0,
      floorSonarPhase: 0,
      ripplePhase: 0,
      thresholdRingRadius: 1.45,
    };

    if (options.initialState) {
      Object.assign(this.state, options.initialState);
    }

    this._scheduleInit(Boolean(options.immediate));
  }

  _scheduleInit(immediate = false) {
    if (!this.container || this.disposed) return;
    if (immediate) {
      this._initRafId = window.requestAnimationFrame(() => {
        this._initRafId = null;
        if (!this.disposed) this._init();
      });
      return;
    }
    // Tunda inisialisasi berat Three.js tepat setelah first paint agar refresh Hero instan tanpa freeze
    this._initRafId = window.requestAnimationFrame(() => {
      this._initRafId = null;
      if (this.disposed) return;
      this._initTimerId = window.setTimeout(() => {
        this._initTimerId = null;
        if (!this.disposed) this._init();
      }, 100);
    });
  }

  _getResponsiveCamPosFrom(preset, out = new THREE.Vector3(), maxPull = 1.24) {
    const width = Math.max(this.container?.clientWidth || 960, 240);
    const height = Math.max(this.container?.clientHeight || 480, 240);
    const aspect = width / height;

    // Sedikit mundurkan kamera pada viewport sempit agar subjek tetap utuh di frame
    const pullFactor = aspect < 1.25 ? THREE.MathUtils.clamp(1.25 / aspect, 1.0, maxPull) : 1.0;
    this._tempCamOffset.copy(preset.pos).sub(preset.target).multiplyScalar(pullFactor);
    return out.copy(preset.target).add(this._tempCamOffset);
  }

  _getResponsiveCamPos(presetKey, out = new THREE.Vector3()) {
    const preset = CAMERA_PRESETS[presetKey] || CAMERA_PRESETS.safe;
    return this._getResponsiveCamPosFrom(preset, out, 1.24);
  }

  _getActiveVisualState() {
    const s = this.state;
    if (!s.connected) return 'safe';
    if (s.waterActive && s.wOn) return 'water';
    if (s.obstacleActive && s.uOn) return 'obstacle';
    if (s.darkActive && s.lOn) return 'dark';
    return 'safe';
  }

  _buildEnvironmentMap() {
    if (!this.renderer || !this.scene) return;
    if (this.envRenderTarget) {
      this.envRenderTarget.dispose();
      this.envRenderTarget = null;
    }
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.94;
    roomEnv.dispose();
    pmremGenerator.dispose();
  }

  _init() {
    if (!this.container) return;

    try {
      const width = Math.max(this.container.clientWidth || 960, 240);
      const height = Math.max(this.container.clientHeight || 480, 240);

      this.scene = new THREE.Scene();

      // Lensa telephoto 34 deg (perspektif produk flagship tanpa distorsi sudut lebar)
      this.camera = new THREE.PerspectiveCamera(34, width / height, 0.08, 60);
      this.camera.position.copy(this._getResponsiveCamPos('safe'));

      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(width, height);
      this.renderer.setClearColor(this.uiTheme === 'light' ? 0xf2f3f6 : 0x07080b, 1);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.08;

      const canvas = this.renderer.domElement;
      canvas.style.opacity = '0';
      canvas.style.transition = 'opacity 460ms cubic-bezier(0.22, 1, 0.36, 1)';
      canvas.style.pointerEvents = 'auto';
      this.container.innerHTML = '';
      this.container.appendChild(canvas);

      // Tangani kehilangan & pemulihan konteks WebGL agar kanvas tidak pernah blank/macet
      this._handleContextLost = (e) => {
        e.preventDefault();
        this.isContextLost = true;
        if (this.rafId !== null) {
          window.cancelAnimationFrame(this.rafId);
          this.rafId = null;
        }
      };
      this._handleContextRestored = () => {
        if (this.disposed) return;
        this.isContextLost = false;
        this._buildEnvironmentMap();
        this.handleResize();
        if (this.controls) this.controls.enabled = true;
        this.syncRenderLoop(true);
      };
      canvas.addEventListener('webglcontextlost', this._handleContextLost, false);
      canvas.addEventListener('webglcontextrestored', this._handleContextRestored, false);

      // PMREM Studio HDR Environment Map untuk refleksi PBR autentik pada logam & lantai
      this._buildEnvironmentMap();

      // OrbitControls 360 derajat halus (nonaktifkan wheel zoom default agar scroll halaman mulus)
      this.controls = new OrbitControls(this.camera, canvas);
      this.controls.target.copy(CAMERA_PRESETS.safe.target);
      this.controls.enabled = true;
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.065;
      this.controls.enablePan = false;
      this.controls.enableZoom = false;
      this.controls.maxPolarAngle = Math.PI / 2 - 0.03;
      this.controls.minPolarAngle = 0.14;
      this.controls.minDistance = 1.1; // Mendukung fokus close-up Ultrasonik, Sensor Air, LED & LDR
      this.controls.maxDistance = 9.8;
      this.controls.autoRotate = true;
      this.controls.autoRotateSpeed = 0.56;

      // Bangunkan loop render secara instan saat user menyentuh / mengklik / menyeret kanvas 3D
      this._handlePointerWake = () => {
        if (this.disposed) return;
        if (this.onUserInteract) this.onUserInteract();
        if (this.controls) this.controls.enabled = true;
        this.is3DVisible = true;
        this.syncRenderLoop(true);
      };
      canvas.addEventListener('pointerdown', this._handlePointerWake, { passive: true });
      canvas.addEventListener('touchstart', this._handlePointerWake, { passive: true });

      // Zoom presisi saat menahan Ctrl/Cmd + Scroll, sekaligus bangunkan loop jika terjeda
      this._handleWheelZoom = (e) => {
        if (this.disposed) return;
        if (this.controls) this.controls.enabled = true;
        if (!this.isFullscreenVideoActive) {
          this.is3DVisible = true;
          this.syncRenderLoop(false);
        }
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        if (this.onUserInteract) this.onUserInteract();
        this._releaseFocusToManual();

        this._tempWheelOffset.copy(this.camera.position).sub(this.controls.target);
        const factor = e.deltaY > 0 ? 1.08 : 0.92;
        const nextLen = THREE.MathUtils.clamp(
          this._tempWheelOffset.length() * factor,
          this.controls.minDistance,
          this.controls.maxDistance
        );
        this._tempWheelOffset.setLength(nextLen);
        this.camera.position.copy(this.controls.target).add(this._tempWheelOffset);
        this.syncRenderLoop(true);
      };
      canvas.addEventListener('wheel', this._handleWheelZoom, { passive: false });

      this.controls.addEventListener('start', () => {
        this.isDragging = true;
        if (this.onUserInteract) this.onUserInteract();
        this._releaseFocusToManual();
        this.is3DVisible = true;
        this.syncRenderLoop(false);
      });
      this.controls.addEventListener('end', () => {
        this.isDragging = false;
      });

      // Pecah pembangunan geometri & shader compile ke frame berikutnya agar nol micro-freeze saat refresh
      this._initRafId = window.requestAnimationFrame(() => {
        this._initRafId = null;
        if (this.disposed) return;
        try {
          this._buildStudioCyclorama();
          this._buildStudioLighting();
          this._buildStudioFloor();
          this._buildAmbientParticles();
          this._buildSmartBlindStick();
          this._buildReactiveEffects();
          this._buildFocusHighlightRing();

          this.clock = new THREE.Clock();
          this._setupResizeObserver();
          this._setupVisibilityObserver();

          this.ready = true;
          this.setTheme(this.uiTheme);
          this.controls.autoRotate = this.userAutoRotate || !this.state.connected;

          this._initRafId = window.requestAnimationFrame(() => {
            this._initRafId = null;
            if (this.disposed || !this.renderer) return;
            // Render frame perdana lalu tampilkan kanvas dengan fade GPU halus 0 -> 1
            this.controls.update();
            this.renderer.render(this.scene, this.camera);
            if (this.onReady) this.onReady();
            window.requestAnimationFrame(() => {
              if (!this.disposed && this.renderer?.domElement) {
                this.renderer.domElement.style.opacity = '1';
              }
            });
            this.syncRenderLoop(false);
          });
        } catch (stageErr) {
          this._renderFallback(stageErr);
        }
      });
    } catch (err) {
      this._renderFallback(err);
    }
  }

  _releaseFocusToManual() {
    this.manualCameraLock = true;
    this.focusLerpActive = false;
    if (this.activeFocusKey !== null) {
      this.activeFocusKey = null;
      this._focusRingTargetAlpha = 0;
      if (this.onFocusChange) this.onFocusChange(null);
    }
  }

  _renderFallback(err) {
    this.ready = false;
    if (this.onReady) this.onReady();
    if (!this.container) return;
    this.container.innerHTML = `
      <div class="stage-fallback">
        <div>
          <strong>Tampilan 3D tidak dapat dibuka di perangkat ini.</strong><br/>
          <span>${err?.message || 'Dukungan grafis WebGL belum aktif di browser Anda.'}</span>
        </div>
      </div>`;
  }

  /**
   * Latar Cyclorama Studio Atmosferik Radial di dalam kanvas 3D (sinkron Dark/Light/Night)
   * - Dark Mode: obsidian gelap dengan aura lembut emerald-biru
   * - Light Mode: studio produk Apple putih bersih dengan gradasi mutiara halus
   */
  _buildStudioCyclorama() {
    this.cycloramaMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uLightFactor: { value: this.uiTheme === 'light' ? 1 : 0 },
        uDarkFactor: { value: 0 },
        uAuraAccent: { value: new THREE.Color(0x0ea5e9) },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(wp.xyz - vec3(0.0, 1.2, 0.0));
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uLightFactor;
        uniform float uDarkFactor;
        uniform vec3 uAuraAccent;
        varying vec3 vWorldDir;

        void main() {
          vec3 d = normalize(vWorldDir);
          float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
          float horizon = exp(-pow((d.y + 0.02) * 3.1, 2.0));

          // 1. Dark Mode: Obsidian Studio + aura lembut emerald & sky-blue
          vec3 darkZenith = vec3(0.024, 0.028, 0.038);
          vec3 darkHorizon = vec3(0.068, 0.086, 0.106);
          vec3 darkNadir = vec3(0.018, 0.020, 0.026);
          vec3 darkCol = mix(darkNadir, darkHorizon, smoothstep(0.08, 0.48, h));
          darkCol = mix(darkCol, darkZenith, smoothstep(0.48, 0.96, h));

          float driftA = sin(uTime * 0.16) * 0.14;
          float driftB = cos(uTime * 0.13) * 0.14;
          vec3 emDir = normalize(vec3(0.46 + driftA, 0.24, -0.78));
          vec3 skyDir = normalize(vec3(-0.56 + driftB, 0.10, -0.72));
          vec3 topSpotDir = normalize(vec3(0.0, 0.78, -0.36));

          float emGlow = pow(max(dot(d, emDir), 0.0), 3.6);
          float skyGlow = pow(max(dot(d, skyDir), 0.0), 3.2);
          float spotGlow = pow(max(dot(d, topSpotDir), 0.0), 4.0);

          vec3 emeraldTint = vec3(0.063, 0.725, 0.506);
          darkCol += emeraldTint * (emGlow * 0.145 + horizon * 0.028);
          darkCol += uAuraAccent * (skyGlow * 0.135 + horizon * 0.022);
          darkCol += vec3(0.18, 0.22, 0.27) * spotGlow * 0.12;

          // 2. Light Mode: Putih bersih bergaya studio produk Apple + vignette sangat lembut
          vec3 lightZenith = vec3(0.915, 0.922, 0.942);
          vec3 lightCenter = vec3(0.996, 0.996, 1.000);
          vec3 lightNadir = vec3(0.925, 0.929, 0.942);
          vec3 lightCol = mix(lightNadir, lightCenter, smoothstep(0.10, 0.48, h));
          lightCol = mix(lightCol, lightZenith, smoothstep(0.54, 0.96, h));
          lightCol = mix(lightCol, vec3(0.935, 0.975, 0.985), skyGlow * 0.26);
          lightCol = mix(lightCol, vec3(0.935, 0.982, 0.964), emGlow * 0.20);

          vec3 baseCol = mix(darkCol, lightCol, uLightFactor);

          // 3. LDR Night Mode: Meredup dramatis ke obsidian malam agar kerucut LED D4 menonjol
          vec3 nightBase = vec3(0.012, 0.014, 0.020) + vec3(0.032, 0.028, 0.022) * horizon * 0.45;
          vec3 finalCol = mix(baseCol, nightBase, uDarkFactor * 0.92);

          gl_FragColor = vec4(finalCol, 1.0);
        }
      `,
      side: THREE.BackSide,
      depthWrite: false,
    });

    const dome = new THREE.Mesh(new THREE.SphereGeometry(24, 32, 20), this.cycloramaMat);
    dome.renderOrder = -2;
    this.scene.add(dome);
  }

  /**
   * 72 Partikel Cahaya Mikro Melayang (1 draw call GPU-only, ringan di 60 FPS)
   */
  _buildAmbientParticles() {
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const seeds = new Float32Array(PARTICLE_COUNT * 3); // x: phase, y: speed, z: size
    const tints = new Float32Array(PARTICLE_COUNT); // 0..1 mix emerald/sky/ivory

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      // Distribusi silindris-sferis mengelilingi tongkat dengan jarak aman di tengah
      const angle = (i / PARTICLE_COUNT) * Math.PI * 2 + (Math.random() - 0.5) * 0.7;
      const radius = 1.15 + Math.pow(Math.random(), 0.72) * 3.85;
      const height = 0.14 + Math.random() * 3.15;

      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = height;
      positions[i * 3 + 2] = Math.sin(angle) * radius + 0.15;

      seeds[i * 3] = Math.random() * Math.PI * 2;
      seeds[i * 3 + 1] = 0.28 + Math.random() * 0.55;
      seeds[i * 3 + 2] = 0.75 + Math.random() * 1.45;

      tints[i] = Math.random();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
    geo.setAttribute('aTint', new THREE.BufferAttribute(tints, 1));

    this.particlesMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uLightFactor: { value: this.uiTheme === 'light' ? 1 : 0 },
        uDarkFactor: { value: 0 },
        uAccentColor: { value: new THREE.Color(0x38bdf8) },
      },
      vertexShader: `
        attribute vec3 aSeed;
        attribute float aTint;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vAlpha;
        varying float vTint;

        void main() {
          float phase = aSeed.x;
          float speed = aSeed.y;
          float size = aSeed.z;

          vec3 pos = position;
          float t = uTime * speed;
          pos.x += sin(t * 0.72 + phase) * 0.16;
          pos.y += sin(t * 0.54 + phase * 1.7) * 0.19;
          pos.z += cos(t * 0.65 + phase * 1.2) * 0.16;

          vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
          float dist = max(1.0, -mvPos.z);
          gl_PointSize = clamp((19.0 * size * uPixelRatio) / dist, 1.8, 13.0);

          float twinkle = 0.45 + 0.55 * sin(uTime * (0.9 + speed) + phase * 2.3);
          float heightFade = smoothstep(0.05, 0.45, pos.y) * smoothstep(3.55, 2.75, pos.y);
          vAlpha = twinkle * heightFade;
          vTint = aTint;

          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uLightFactor;
        uniform float uDarkFactor;
        uniform vec3 uAccentColor;
        varying float vAlpha;
        varying float vTint;

        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float glow = pow(smoothstep(0.5, 0.0, d), 1.85);

          vec3 darkEmerald = vec3(0.204, 0.827, 0.600);
          vec3 darkIvory = vec3(0.94, 0.97, 1.0);
          vec3 darkCol = vTint < 0.42
            ? darkEmerald
            : (vTint < 0.80 ? uAccentColor : darkIvory);

          // Partikel debu emas lembut saat mode gelap LDR aktif
          vec3 nightDust = mix(vec3(0.99, 0.88, 0.52), vec3(0.98, 0.75, 0.14), vTint);
          darkCol = mix(darkCol, nightDust, uDarkFactor * 0.82);

          // Di Light Mode, gunakan glint halus bernuansa sky/emerald agar tetap elegan di atas putih
          vec3 lightCol = vTint < 0.5
            ? vec3(0.05, 0.58, 0.48)
            : vec3(0.06, 0.50, 0.78);

          vec3 col = mix(darkCol, lightCol, uLightFactor);
          float baseAlpha = mix(0.66, 0.29, uLightFactor);
          baseAlpha = mix(baseAlpha, 0.56, uDarkFactor);

          gl_FragColor = vec4(col, glow * vAlpha * baseAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.ambientParticles = new THREE.Points(geo, this.particlesMat);
    this.ambientParticles.frustumCulled = false;
    this.scene.add(this.ambientParticles);
  }

  _buildStudioLighting() {
    // 3-Point Studio Lighting (Warm Key + Cool Rim + Soft Fill) + Bounce Reaktif
    this.hemiLight = new THREE.HemisphereLight(0xeef6ff, 0x13191e, 0.82);
    this.scene.add(this.hemiLight);

    // 1. Key Light (hangat crisp + soft shadow map 1024x1024 frustum ketat = tajam & 4x lebih hemat GPU)
    this.keyLight = new THREE.DirectionalLight(0xfffdf8, 2.25);
    this.keyLight.position.set(3.2, 5.4, 3.6);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 0.6;
    this.keyLight.shadow.camera.far = 14;
    const d = 2.65;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.00035;
    this.keyLight.shadow.radius = 3.2;
    this.scene.add(this.keyLight);

    // 2. Soft Studio Fill Light
    this.fillLight = new THREE.DirectionalLight(0xeaf0f6, 0.88);
    this.fillLight.position.set(-3.9, 2.6, 2.2);
    this.scene.add(this.fillLight);

    // 3. Cool Rim / Edge Light untuk siluet titanium & sensor tajam berdimensi
    this.rimLight = new THREE.DirectionalLight(0xc2e6ff, 1.58);
    this.rimLight.position.set(-1.9, 4.1, -3.6);
    this.scene.add(this.rimLight);

    // State-Reactive Studio Floor Bounce Light
    this.accentBounceLight = new THREE.PointLight(0x10b981, 0.36, 5.0, 1.55);
    this.accentBounceLight.position.set(0, 0.52, 0.48);
    this.scene.add(this.accentBounceLight);
  }

  _buildStudioFloor() {
    // 1. Permukaan Lantai Studio Reflektif Adaptif (Obsidian di Dark / Ceramic Apple di Light)
    const floorAlpha = createStudioFloorAlphaTexture();
    const floorBump = createStudioFloorBumpTexture();

    this.studioFloorMat = new THREE.MeshPhysicalMaterial({
      color: FLOOR_COLORS.darkStudio.clone(),
      roughness: 0.26,
      metalness: 0.20,
      clearcoat: 0.54,
      clearcoatRoughness: 0.24,
      envMapIntensity: 0.38,
      bumpMap: floorBump,
      bumpScale: 0.0022,
      alphaMap: floorAlpha,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    });

    const studioFloor = new THREE.Mesh(new THREE.CircleGeometry(8.4, 72), this.studioFloorMat);
    studioFloor.rotation.x = -Math.PI / 2;
    studioFloor.position.y = -0.001;
    studioFloor.receiveShadow = true;
    this.scene.add(studioFloor);

    // 2. Layer bayangan lembut agar jatuhan bayangan tongkat tajam namun natural di Dark & Light
    this.shadowFloorMat = new THREE.ShadowMaterial({ opacity: 0.34 });
    const shadowFloor = new THREE.Mesh(new THREE.CircleGeometry(6.2, 64), this.shadowFloorMat);
    shadowFloor.rotation.x = -Math.PI / 2;
    shadowFloor.position.y = 0.0005;
    shadowFloor.receiveShadow = true;
    this.scene.add(shadowFloor);

    // 3. Lantai Grid Radar Melingkar + Edge Fade Halus + Cincin Denyut Sonar Sinkron Sensor
    const radarRadius = 5.4;
    this.radarFloorMat = new THREE.ShaderMaterial({
      uniforms: {
        uSonarPhase: { value: 0 },
        uSonarColor: { value: new THREE.Color(0x10b981) },
        uSonarStrength: { value: 0.55 },
        uLightFactor: { value: this.uiTheme === 'light' ? 1 : 0 },
        uDarkFactor: { value: 0 },
        uThresholdNorm: { value: 0.27 }, // radius cincin batas jarak ternormalisasi (0..1)
        uMaxRadius: { value: radarRadius },
      },
      vertexShader: `
        varying vec2 vLocal;
        void main() {
          // CircleGeometry berada di bidang XY sebelum diputar -PI/2 di sumbu X:
          // vLocal.x = world X, vLocal.y = -world Z (jadi depan +Z adalah vLocal.y < 0)
          vLocal = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uSonarPhase;
        uniform vec3 uSonarColor;
        uniform float uSonarStrength;
        uniform float uLightFactor;
        uniform float uDarkFactor;
        uniform float uThresholdNorm;
        uniform float uMaxRadius;
        varying vec2 vLocal;

        void main() {
          float dist = length(vLocal);
          float r = dist / uMaxRadius;
          if (r >= 1.0) discard;

          // Edge fade radial mulus agar menyatu tanpa batas kasar
          float outerFade = smoothstep(1.0, 0.20, r);
          float innerClear = smoothstep(0.02, 0.075, r);
          float mask = outerFade * innerClear;

          // Anti-aliased concentric rings tiap 0.65 unit
          float ringStep = dist / 0.65;
          float ringFrac = abs(fract(ringStep + 0.5) - 0.5);
          float ringFw = max(fwidth(ringStep), 0.006);
          float rings = 1.0 - smoothstep(0.0, ringFw * 1.45, ringFrac);

          // Cincin mayor setiap 2 ring
          float majorStep = dist / 1.30;
          float majorFrac = abs(fract(majorStep + 0.5) - 0.5);
          float majorFw = max(fwidth(majorStep), 0.005);
          float majorRings = 1.0 - smoothstep(0.0, majorFw * 1.65, majorFrac);

          // 12 garis polar radial tipis
          float angle = atan(-vLocal.y, vLocal.x); // +PI/2 mengarah ke depan (+Z)
          float spokeCoord = angle / (3.14159265 / 6.0);
          float spokeFrac = abs(fract(spokeCoord + 0.5) - 0.5);
          float spokeFw = max(fwidth(spokeCoord), 0.006);
          float spokes = (1.0 - smoothstep(0.0, spokeFw * 1.25, spokeFrac)) * smoothstep(0.07, 0.15, r);

          // Sektor sapuan depan (+Z, arah sensor ultrasonik HC-SR04)
          vec2 fwd = vec2(0.0, -1.0);
          float cosFwd = dot(normalize(vLocal + vec2(1e-5)), fwd);
          float sector = smoothstep(0.76, 0.96, cosFwd) * smoothstep(0.78, 0.08, r);

          // Cincin batas ambang ultrasonik (halus, sinkron batasJarak)
          float thDiff = abs(r - uThresholdNorm);
          float thRing = smoothstep(0.009, 0.001, thDiff) * smoothstep(0.95, 0.1, r);

          // 2 cincin denyut sonar memancar dari pusat dasar tongkat
          float p1 = fract(uSonarPhase);
          float p2 = fract(uSonarPhase + 0.5);
          float s1 = smoothstep(0.030, 0.002, abs(r - p1 * 0.88)) * (1.0 - p1) * smoothstep(0.0, 0.06, p1);
          float s2 = smoothstep(0.030, 0.002, abs(r - p2 * 0.88)) * (1.0 - p2) * smoothstep(0.0, 0.06, p2);
          float trail1 = smoothstep(0.11, 0.0, p1 * 0.88 - r) * step(r, p1 * 0.88) * (1.0 - p1) * 0.24;
          float trail2 = smoothstep(0.11, 0.0, p2 * 0.88 - r) * step(r, p2 * 0.88) * (1.0 - p2) * 0.24;
          float sonar = (s1 + s2 + trail1 + trail2) * outerFade * uSonarStrength;

          // Warna grid sinkron tema Dark / Light / Night
          vec3 gridDark = mix(vec3(0.16, 0.74, 0.66), vec3(0.22, 0.68, 0.94), r);
          vec3 gridLight = vec3(0.24, 0.30, 0.38);
          vec3 gridCol = mix(gridDark, gridLight, uLightFactor);

          float gridBaseAlpha = mix(0.20, 0.11, uLightFactor) * mix(1.0, 0.42, uDarkFactor);
          float gridVal = (rings * 0.58 + majorRings * 0.62 + spokes * 0.36) * mask;

          vec3 col = gridCol * (gridVal * gridBaseAlpha);
          float alpha = gridVal * gridBaseAlpha;

          // Tambahkan sektor depan + cincin batas + denyut sonar
          float sectorAlpha = sector * mix(0.065, 0.045, uLightFactor) * mix(1.0, 0.4, uDarkFactor);
          float thAlpha = thRing * mix(0.28, 0.19, uLightFactor) * mix(1.0, 0.45, uDarkFactor);
          float sonarAlpha = sonar * mix(0.46, 0.32, uLightFactor) * mix(1.0, 0.55, uDarkFactor);

          col += uSonarColor * (sectorAlpha + thAlpha + sonarAlpha);
          alpha = clamp(alpha + sectorAlpha + thAlpha + sonarAlpha, 0.0, 0.85);

          if (alpha < 0.002) discard;
          gl_FragColor = vec4(col / max(alpha, 0.001), alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
    });

    const radarFloor = new THREE.Mesh(
      new THREE.CircleGeometry(radarRadius, 72),
      this.radarFloorMat
    );
    radarFloor.rotation.x = -Math.PI / 2;
    radarFloor.position.set(0, 0.0022, 0.16);
    this.scene.add(radarFloor);

    // 4. Soft contact shadow berlapis tepat di bawah ujung karet tongkat (z = 0.16)
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 1.18), this.contactShadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.set(0, 0.0038, 0.16);
    this.scene.add(contactShadow);
  }

  _buildSmartBlindStick() {
    this.stickGroup = new THREE.Group();
    this.scene.add(this.stickGroup);

    // Posisikan ujung tongkat sedikit maju (+0.16 Z) sehingga pusat visual tongkat tepat di tengah panggung
    this.stickPivot = new THREE.Group();
    this.stickPivot.position.set(0, 0, 0.16);
    this.stickPivot.rotation.x = -0.165;
    this.stickGroup.add(this.stickPivot);

    const brushedTex = createBrushedMetalTexture();

    const titaniumShaftMat = new THREE.MeshPhysicalMaterial({
      color: 0xe8ebf0,
      metalness: 0.88,
      roughness: 0.23,
      clearcoat: 0.38,
      clearcoatRoughness: 0.16,
      bumpMap: brushedTex,
      bumpScale: 0.0018,
    });

    const crimsonAnodizedMat = new THREE.MeshPhysicalMaterial({
      color: 0xc92a2a,
      metalness: 0.72,
      roughness: 0.24,
      clearcoat: 0.58,
      clearcoatRoughness: 0.14,
    });

    const chromeAccentMat = new THREE.MeshPhysicalMaterial({
      color: 0xf1f5f9,
      metalness: 0.95,
      roughness: 0.13,
      clearcoat: 0.45,
    });

    const siliconeGripMat = new THREE.MeshPhysicalMaterial({
      color: 0x1d1d21,
      roughness: 0.84,
      metalness: 0.05,
      sheen: 0.32,
      sheenColor: new THREE.Color(0x52525b),
    });

    const polycarbonateMat = new THREE.MeshPhysicalMaterial({
      color: 0x1c1e24,
      roughness: 0.38,
      metalness: 0.18,
      clearcoat: 0.28,
      clearcoatRoughness: 0.26,
    });

    const pcbBlueMat = new THREE.MeshPhysicalMaterial({
      color: 0x1a3f8f,
      roughness: 0.32,
      metalness: 0.24,
      clearcoat: 0.48,
    });

    // 1. Ujung Karet Anti-Selip Berkontur menyentuh y = 0
    const tipPoints = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.036, 0.004),
      new THREE.Vector2(0.045, 0.025),
      new THREE.Vector2(0.044, 0.068),
      new THREE.Vector2(0.037, 0.125),
      new THREE.Vector2(0.033, 0.145),
    ];
    const rubberTip = new THREE.Mesh(new THREE.LatheGeometry(tipPoints, 32), siliconeGripMat);
    rubberTip.castShadow = true;
    this.stickPivot.add(rubberTip);

    // 2. Segmen Bawah Merah Anodized Reflektif
    const lowerBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.031, 0.032, 0.5, 32),
      crimsonAnodizedMat
    );
    lowerBand.position.y = 0.395;
    lowerBand.castShadow = true;
    this.stickPivot.add(lowerBand);

    // 3. Batang Utama Brushed Titanium / Aluminum
    const mainShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.031, 0.031, 1.32, 32),
      titaniumShaftMat
    );
    mainShaft.position.y = 1.305;
    mainShaft.castShadow = true;
    this.stickPivot.add(mainShaft);

    // Cincin sambungan CNC presisi
    [0.645, 0.96, 1.44].forEach((yPos) => {
      const joint = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0355, 0.0355, 0.034, 32),
        chromeAccentMat
      );
      joint.position.y = yPos;
      this.stickPivot.add(joint);
    });

    // 4. Gagang Ergonomis Matte Silicone
    const gripCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.035, 0.055, 32),
      chromeAccentMat
    );
    gripCollar.position.y = 1.99;
    gripCollar.castShadow = true;
    this.stickPivot.add(gripCollar);

    // Cincin LED Status Heartbeat Terbenam di Leher Gagang
    this.heartbeatMat = new THREE.MeshStandardMaterial({
      color: 0x3f3f46,
      emissive: 0x10b981,
      emissiveIntensity: 0,
      roughness: 0.18,
      metalness: 0.1,
    });
    const heartbeatRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.046, 0.0075, 16, 40),
      this.heartbeatMat
    );
    heartbeatRing.rotation.x = Math.PI / 2;
    heartbeatRing.position.y = 2.018;
    this.stickPivot.add(heartbeatRing);

    this.heartbeatLight = new THREE.PointLight(0x10b981, 0, 1.0);
    this.heartbeatLight.position.set(0, 2.02, 0.09);
    this.stickPivot.add(this.heartbeatLight);

    const gripProfile = [
      new THREE.Vector2(0.044, 2.025),
      new THREE.Vector2(0.051, 2.11),
      new THREE.Vector2(0.054, 2.22),
      new THREE.Vector2(0.050, 2.34),
      new THREE.Vector2(0.046, 2.41),
      new THREE.Vector2(0.049, 2.445),
      new THREE.Vector2(0.035, 2.465),
      new THREE.Vector2(0.0, 2.472),
    ];
    const gripBody = new THREE.Mesh(new THREE.LatheGeometry(gripProfile, 36), siliconeGripMat);
    gripBody.castShadow = true;
    this.stickPivot.add(gripBody);

    for (let i = 0; i < 5; i++) {
      const groove = new THREE.Mesh(
        new THREE.TorusGeometry(0.0515, 0.0032, 10, 32),
        chromeAccentMat
      );
      groove.rotation.x = Math.PI / 2;
      groove.position.y = 2.09 + i * 0.068;
      this.stickPivot.add(groove);
    }

    const capRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.046, 0.005, 12, 32),
      chromeAccentMat
    );
    capRing.rotation.x = Math.PI / 2;
    capRing.position.y = 2.445;
    this.stickPivot.add(capRing);

    const strap = new THREE.Mesh(
      new THREE.TorusGeometry(0.088, 0.0065, 12, 36),
      new THREE.MeshPhysicalMaterial({ color: 0x2c2c2e, roughness: 0.9, sheen: 0.25 })
    );
    strap.position.set(0, 2.41, -0.095);
    strap.rotation.y = Math.PI / 2;
    strap.rotation.x = 0.38;
    this.stickPivot.add(strap);

    // 5. Modul Sensor Water Level (Pelat PCB Emas) di Ujung Bawah Tongkat
    const waterModule = new THREE.Group();
    waterModule.position.set(0, 0.27, 0.048);
    this.stickPivot.add(waterModule);

    const waterBracket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.039, 0.039, 0.044, 24),
      polycarbonateMat
    );
    waterBracket.position.set(0, 0.048, -0.048);
    waterModule.add(waterBracket);

    const waterTex = createWaterProbeTexture();
    const sidePcbMat = new THREE.MeshStandardMaterial({ color: 0x6b1414, roughness: 0.45 });
    const frontProbeMat = new THREE.MeshPhysicalMaterial({
      map: waterTex,
      roughness: 0.26,
      metalness: 0.68,
      clearcoat: 0.35,
    });
    const waterBoard = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.205, 0.015), [
      sidePcbMat,
      sidePcbMat,
      sidePcbMat,
      sidePcbMat,
      frontProbeMat,
      sidePcbMat,
    ]);
    waterBoard.castShadow = true;
    waterModule.add(waterBoard);

    this.waterLedMat = new THREE.MeshStandardMaterial({
      color: 0x4c1111,
      emissive: 0xf43f5e,
      emissiveIntensity: 0,
      roughness: 0.2,
    });
    const waterLed = new THREE.Mesh(new THREE.SphereGeometry(0.013, 14, 14), this.waterLedMat);
    waterLed.position.set(0, 0.072, 0.013);
    waterModule.add(waterLed);

    this.waterPointLight = new THREE.PointLight(0xf43f5e, 0, 1.9);
    this.waterPointLight.position.set(0, 0.04, 0.14);
    waterModule.add(this.waterPointLight);

    // 6. Modul Sensor Ultrasonik HC-SR04 Presisi (dikompensasi horizontal ke +Z)
    this.ultrasonicMount = new THREE.Group();
    this.ultrasonicMount.position.set(0, 1.1, 0.048);
    this.ultrasonicMount.rotation.x = 0.165;
    this.stickPivot.add(this.ultrasonicMount);

    const usCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.042, 0.072, 24),
      polycarbonateMat
    );
    usCollar.position.set(0, 0, -0.048);
    this.ultrasonicMount.add(usCollar);

    const usPcb = new THREE.Mesh(
      createRoundedBoxGeometry(0.32, 0.145, 0.024, 0.014, 0.005),
      pcbBlueMat
    );
    usPcb.castShadow = true;
    this.ultrasonicMount.add(usPcb);

    const crystal = new THREE.Mesh(
      createRoundedBoxGeometry(0.062, 0.022, 0.018, 0.008, 0.003),
      chromeAccentMat
    );
    crystal.position.set(0, 0.045, 0.018);
    this.ultrasonicMount.add(crystal);

    const meshTex = createTransducerMeshTexture();
    const eyeMeshMat = new THREE.MeshStandardMaterial({
      map: meshTex,
      roughness: 0.55,
      metalness: 0.6,
    });

    [-0.088, 0.088].forEach((xOff) => {
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.052, 0.052, 0.082, 32),
        chromeAccentMat
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(xOff, -0.005, 0.048);
      barrel.castShadow = true;
      this.ultrasonicMount.add(barrel);

      const acousticMesh = new THREE.Mesh(new THREE.CircleGeometry(0.042, 28), eyeMeshMat);
      acousticMesh.position.set(xOff, -0.005, 0.09);
      this.ultrasonicMount.add(acousticMesh);

      const chamferRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.046, 0.0055, 12, 32),
        chromeAccentMat
      );
      chamferRing.position.set(xOff, -0.005, 0.088);
      this.ultrasonicMount.add(chamferRing);
    });

    this.radarOrigin = new THREE.Object3D();
    this.radarOrigin.position.set(0, -0.005, 0.11);
    this.ultrasonicMount.add(this.radarOrigin);

    // 7. Modul Kontrol Utama Chamfered Polycarbonate + Kubah Kaca LED + LDR
    const controlModule = new THREE.Group();
    controlModule.position.set(0, 1.63, 0.058);
    this.stickPivot.add(controlModule);

    const housing = new THREE.Mesh(
      createRoundedBoxGeometry(0.168, 0.31, 0.115, 0.026, 0.012),
      polycarbonateMat
    );
    housing.castShadow = true;
    controlModule.add(housing);

    const displayFrame = new THREE.Mesh(
      createRoundedBoxGeometry(0.11, 0.042, 0.01, 0.008, 0.002),
      new THREE.MeshPhysicalMaterial({
        color: 0x050507,
        roughness: 0.08,
        metalness: 0.2,
        clearcoat: 1.0,
      })
    );
    displayFrame.position.set(0, 0.105, 0.056);
    controlModule.add(displayFrame);

    this.recessedLedMat = new THREE.MeshStandardMaterial({
      color: 0x2c2c2e,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0,
      roughness: 0.2,
    });
    const recessedBar = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.01, 0.006), this.recessedLedMat);
    recessedBar.position.set(0, 0.105, 0.06);
    controlModule.add(recessedBar);

    const sideBtn = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, 0.022, 20),
      chromeAccentMat
    );
    sideBtn.rotation.z = Math.PI / 2;
    sideBtn.position.set(0.088, 0.045, 0.0);
    controlModule.add(sideBtn);

    this.buzzerMat = new THREE.MeshStandardMaterial({
      color: 0x161618,
      emissive: 0xf59e0b,
      emissiveIntensity: 0,
      roughness: 0.38,
    });
    const buzzerPort = new THREE.Mesh(
      new THREE.CylinderGeometry(0.026, 0.026, 0.018, 24),
      this.buzzerMat
    );
    buzzerPort.rotation.z = Math.PI / 2;
    buzzerPort.position.set(-0.086, 0.03, 0);
    controlModule.add(buzzerPort);

    const ldrBezel = new THREE.Mesh(
      new THREE.TorusGeometry(0.026, 0.005, 12, 28),
      chromeAccentMat
    );
    ldrBezel.position.set(0, 0.036, 0.058);
    controlModule.add(ldrBezel);

    const ldrDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.023, 0.023, 0.012, 24),
      new THREE.MeshPhysicalMaterial({
        map: createLdrOpticalTexture(),
        roughness: 0.25,
        clearcoat: 0.8,
      })
    );
    ldrDisc.rotation.x = Math.PI / 2;
    ldrDisc.position.set(0, 0.036, 0.057);
    controlModule.add(ldrDisc);

    // Modul Lampu LED Kubah Kaca Transparan
    this.ledHeadGroup = new THREE.Group();
    this.ledHeadGroup.position.set(0, -0.068, 0.06);
    this.ledHeadGroup.rotation.x = 0.5;
    controlModule.add(this.ledHeadGroup);

    const ledHousing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.038, 0.042, 32),
      chromeAccentMat
    );
    ledHousing.rotation.x = Math.PI / 2;
    this.ledHeadGroup.add(ledHousing);

    this.ledCoreMat = new THREE.MeshStandardMaterial({
      color: 0xfffbeb,
      emissive: 0xfef08a,
      emissiveIntensity: 0,
      roughness: 0.15,
    });
    const ledCore = new THREE.Mesh(new THREE.SphereGeometry(0.018, 16, 16), this.ledCoreMat);
    ledCore.position.z = 0.012;
    this.ledHeadGroup.add(ledCore);

    // Kaca clearcoat fisik ringan (tanpa double-render pass transmission yang membebani GPU 2x lipat)
    const glassDomeMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      opacity: 0.30,
      transparent: true,
      roughness: 0.05,
      metalness: 0.12,
      reflectivity: 1.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 1.85,
      depthWrite: false,
    });
    const ledDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.036, 28, 20, 0, Math.PI * 2, 0, Math.PI / 2),
      glassDomeMat
    );
    ledDome.rotation.x = Math.PI / 2;
    ledDome.position.z = 0.016;
    this.ledHeadGroup.add(ledDome);

    // SpotLight & Volumetric Beam Cone untuk sorotan malam hari (aktif hanya saat LED menyala)
    this.ledSpotLight = new THREE.SpotLight(0xfff4cc, 0, 7.6, Math.PI / 4.6, 0.72, 1.15);
    this.ledSpotLight.castShadow = true;
    this.ledSpotLight.shadow.mapSize.set(512, 512);
    this.ledSpotLight.visible = false;
    this.scene.add(this.ledSpotLight);

    this.ledSpotTarget = new THREE.Object3D();
    this.ledSpotTarget.position.set(0, 0, 1.56);
    this.scene.add(this.ledSpotTarget);
    this.ledSpotLight.target = this.ledSpotTarget;

    this.ledOrigin = new THREE.Object3D();
    this.ledOrigin.position.set(0, 0, 0.044);
    this.ledHeadGroup.add(this.ledOrigin);

    const coneHeight = 2.25;
    const coneGeo = new THREE.ConeGeometry(0.96, coneHeight, 44, 1, true);
    coneGeo.translate(0, -coneHeight / 2, 0);
    coneGeo.rotateX(-Math.PI / 2);

    // Volumetric Shader dengan Fresnel edge-feathering agar tepi kerucut cahaya lembut natural
    this.volumetricConeMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0xfef3c7) },
        uOpacity: { value: 0 },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        void main() {
          vUv = uv;
          vNormalView = normalize(normalMatrix * normal);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mvPos.xyz;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        void main() {
          vec3 n = normalize(vNormalView);
          vec3 v = normalize(vViewPos);
          float fresnel = pow(abs(dot(n, v)), 1.65);
          float axial = smoothstep(0.0, 0.22, vUv.y) * pow(vUv.y, 1.35);
          float alpha = fresnel * axial * uOpacity;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.volumetricCone = new THREE.Mesh(coneGeo, this.volumetricConeMat);
    this.volumetricCone.visible = false;
    this.scene.add(this.volumetricCone);

    // Inti kerucut sorotan LED dalam (hotspot lembut untuk kedalaman volumetrik)
    const innerConeGeo = new THREE.ConeGeometry(0.46, coneHeight * 0.92, 32, 1, true);
    innerConeGeo.translate(0, -(coneHeight * 0.92) / 2, 0);
    innerConeGeo.rotateX(-Math.PI / 2);
    this.volumetricInnerMat = this.volumetricConeMat.clone();
    this.volumetricInnerMat.uniforms = {
      uColor: { value: new THREE.Color(0xfffbeb) },
      uOpacity: { value: 0 },
    };
    this.volumetricInnerCone = new THREE.Mesh(innerConeGeo, this.volumetricInnerMat);
    this.volumetricInnerCone.visible = false;
    this.scene.add(this.volumetricInnerCone);

    this.floorLightPoolMat = new THREE.MeshBasicMaterial({
      map: createFloorLightPoolTexture(),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.floorLightPool = new THREE.Mesh(new THREE.CircleGeometry(1.22, 44), this.floorLightPoolMat);
    this.floorLightPool.rotation.x = -Math.PI / 2;
    this.floorLightPool.position.set(0, 0.006, 1.56);
    this.scene.add(this.floorLightPool);

    // 8. Cincin Energi Power-Up saat Baru Terhubung
    this.powerUpMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.powerUpRing = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.011, 14, 36), this.powerUpMat);
    this.powerUpRing.rotation.x = Math.PI / 2;
    this.powerUpRing.position.y = 0.1;
    this.stickPivot.add(this.powerUpRing);

    this.powerUpLight = new THREE.PointLight(0x10b981, 0, 1.6);
    this.powerUpLight.position.set(0, 0.1, 0.12);
    this.stickPivot.add(this.powerUpLight);
  }

  _buildReactiveEffects() {
    // 1. Gelombang Cincin Radar Ultrasonik 3D (5 gelombang halus menuju bidang halangan)
    this.radarWaves = [];
    const waveCount = 5;
    const sharedWaveGeo = new THREE.RingGeometry(0.105, 0.130, 44);
    for (let i = 0; i < waveCount; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x0ea5e9,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(sharedWaveGeo, mat);
      this.scene.add(ring);
      this.radarWaves.push({ mesh: ring, mat, offset: i / waveCount });
    }

    // 2. Bidang Halangan Holografik Transparan Dinamis (bergerak halus mengikuti 5–400 cm)
    this.obstacleGroup = new THREE.Group();
    this.obstacleGroup.position.set(0, 0, 2.1);
    this.scene.add(this.obstacleGroup);

    this.holoBarrierTex = createHologramBarrierTexture();
    const obsGeo = new THREE.BoxGeometry(0.92, 1.18, 0.08);
    this.obstacleMat = new THREE.MeshStandardMaterial({
      map: this.holoBarrierTex,
      color: 0x0ea5e9,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.48,
      transparent: true,
      opacity: 0,
      roughness: 0.16,
      metalness: 0.12,
      depthWrite: false,
    });
    const obsMesh = new THREE.Mesh(obsGeo, this.obstacleMat);
    obsMesh.position.y = 0.62;
    this.obstacleGroup.add(obsMesh);

    const edgeGeo = new THREE.EdgesGeometry(obsGeo);
    this.obstacleEdgeMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
    });
    const obsEdges = new THREE.LineSegments(edgeGeo, this.obstacleEdgeMat);
    obsEdges.position.y = 0.62;
    this.obstacleGroup.add(obsEdges);

    // Pantulan garis lantai di bawah bidang halangan holografik
    const footGeo = new THREE.PlaneGeometry(1.06, 0.28);
    this.obstacleFootMat = new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const footPlane = new THREE.Mesh(footGeo, this.obstacleFootMat);
    footPlane.rotation.x = -Math.PI / 2;
    footPlane.position.y = 0.007;
    this.obstacleGroup.add(footPlane);

    // 3. Efek Riak Air Biru Berpendar di Lantai Tepat di Bawah Ujung Tongkat (z = 0.16)
    this.waterPuddleGroup = new THREE.Group();
    this.waterPuddleGroup.position.set(0, 0.0085, 0.16);
    this.waterPuddleGroup.visible = false;
    this.scene.add(this.waterPuddleGroup);

    const puddleAlpha = createWaterPuddleAlphaTexture();
    this.puddleDiscMat = new THREE.MeshPhysicalMaterial({
      color: 0x0ea5e9,
      emissive: 0x0284c7,
      emissiveIntensity: 0.72,
      alphaMap: puddleAlpha,
      transparent: true,
      opacity: 0,
      roughness: 0.04,
      metalness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      depthWrite: false,
    });
    this.puddleDisc = new THREE.Mesh(new THREE.CircleGeometry(0.92, 56), this.puddleDiscMat);
    this.puddleDisc.rotation.x = -Math.PI / 2;
    this.waterPuddleGroup.add(this.puddleDisc);

    // Inti pendar biru lembut tepat di titik kontak ujung tongkat
    this.puddleCoreMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      alphaMap: puddleAlpha,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.puddleCore = new THREE.Mesh(new THREE.CircleGeometry(0.46, 40), this.puddleCoreMat);
    this.puddleCore.rotation.x = -Math.PI / 2;
    this.puddleCore.position.y = 0.002;
    this.waterPuddleGroup.add(this.puddleCore);

    this.waterRipples = [];
    const rippleCount = 5;
    const sharedRippleGeo = new THREE.RingGeometry(0.13, 0.156, 56);
    for (let i = 0; i < rippleCount; i++) {
      const rippleHex = i % 2 === 0 ? 0x38bdf8 : 0x7dd3fc;
      const rippleMat = new THREE.MeshBasicMaterial({
        color: rippleHex,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ripple = new THREE.Mesh(sharedRippleGeo, rippleMat);
      ripple.rotation.x = -Math.PI / 2;
      ripple.position.y = 0.003 + i * 0.0008;
      this.waterPuddleGroup.add(ripple);
      this.waterRipples.push({ mesh: ripple, mat: rippleMat, offset: i / rippleCount });
    }
  }

  /**
   * Ring highlight tipis di sekitar komponen saat tombol fokus kamera cepat dipilih
   */
  _buildFocusHighlightRing() {
    this.focusRingGroup = new THREE.Group();
    this.focusRingGroup.visible = false;
    this.scene.add(this.focusRingGroup);

    this.focusRingOuterMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.focusRingOuter = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.0, 64),
      this.focusRingOuterMat
    );
    this.focusRingGroup.add(this.focusRingOuter);

    this.focusRingInnerMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.focusRingInner = new THREE.Mesh(
      new THREE.RingGeometry(0.84, 0.865, 64),
      this.focusRingInnerMat
    );
    this.focusRingGroup.add(this.focusRingInner);

    this.focusRingRadius = 0.24;
  }

  handleResize() {
    if (!this.ready || this.disposed || this.isContextLost || !this.container) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (!width || !height) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);

    if (this.particlesMat) {
      this.particlesMat.uniforms.uPixelRatio.value = dpr;
    }

    if (this.is3DVisible && !this.isFullscreenVideoActive && !document.hidden) {
      if (this.controls) this.controls.update();
      this.renderer.render(this.scene, this.camera);
    }
  }

  _setupResizeObserver() {
    this._handleResize = () => this.handleResize();

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this._handleResize());
      this.resizeObserver.observe(this.container);
    }
    window.addEventListener('resize', this._handleResize, { passive: true });

    // Sinkronkan ulang ukuran & status loop saat masuk/keluar native fullscreen
    this._handleFullscreenChange = () => {
      if (this.disposed) return;
      if (this._fsResizeTimerId !== null) window.clearTimeout(this._fsResizeTimerId);
      window.requestAnimationFrame(() => {
        if (this.disposed) return;
        this.handleResize();
        this.recheckViewportVisibility();
        this.syncRenderLoop(true);
      });
      this._fsResizeTimerId = window.setTimeout(() => {
        this._fsResizeTimerId = null;
        if (this.disposed) return;
        this.handleResize();
        this.recheckViewportVisibility();
        this.syncRenderLoop(true);
      }, 140);
    };
    document.addEventListener('fullscreenchange', this._handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', this._handleFullscreenChange);
  }

  recheckViewportVisibility() {
    if (!this.container || this.disposed) return this.is3DVisible;
    const targetEl = this.container.closest('.hero-stage') || this.container;
    const rect = targetEl.getBoundingClientRect();
    const vh = window.innerHeight || document.documentElement.clientHeight || 800;
    const vw = window.innerWidth || document.documentElement.clientWidth || 1200;
    const visibleH = Math.max(0, Math.min(rect.bottom, vh + 120) - Math.max(rect.top, -120));
    const visibleW = Math.max(0, Math.min(rect.right, vw) - Math.max(rect.left, 0));
    const visible = rect.height > 0 && visibleH > 0 && visibleW > 0;
    this.is3DVisible = visible;
    this.visibilityRatio = rect.height > 0 ? Math.min(1, visibleH / rect.height) : 0;
    return visible;
  }

  _setupVisibilityObserver() {
    const targetEl = this.container.closest('.hero-stage') || this.container;
    if (typeof IntersectionObserver !== 'undefined' && targetEl) {
      this.visibilityObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          if (!entry) return;
          this.is3DVisible = Boolean(entry.isIntersecting);
          this.visibilityRatio = entry.intersectionRatio || 0;
          if (this.onVisibilityChange) {
            this.onVisibilityChange(this.is3DVisible, this.visibilityRatio);
          }
          this.syncRenderLoop(this.is3DVisible);
        },
        { rootMargin: '40px 0px', threshold: [0, 0.05, 0.15, 0.3, 0.5, 0.75] }
      );
      this.visibilityObserver.observe(targetEl);
    }

    this._handlePageVisibility = () => {
      this.syncRenderLoop(!document.hidden && this.is3DVisible);
    };
    document.addEventListener('visibilitychange', this._handlePageVisibility);
  }

  /**
   * Koordinasi GPU satu pintu untuk mode video fullscreen.
   */
  setFullscreenVideoActive(active) {
    this.isFullscreenVideoActive = Boolean(active);
    if (!this.isFullscreenVideoActive && this.ready && !this.disposed) {
      this.recheckViewportVisibility();
      this.handleResize();
      this.syncRenderLoop(true);
    } else {
      this.syncRenderLoop(false);
    }
  }

  /**
   * Alias kompatibilitas untuk setFullscreenVideoActive.
   */
  setPausedByVideo(paused) {
    this.setFullscreenVideoActive(paused);
  }

  /**
   * Paksa bangun kanvas 3D (dipanggil saat keluar fullscreen atau interaksi langsung).
   */
  wakeUp() {
    if (!this.ready || this.disposed || this.isContextLost) return;
    this.recheckViewportVisibility();
    if (this.controls) this.controls.enabled = true;
    this.handleResize();
    this.syncRenderLoop(true);
  }

  /**
   * Pengendali tunggal status loop render WebGL (Anti-Stuck Guarantee).
   * Memantau: is3DVisible, isFullscreenVideoActive, dan document.hidden.
   */
  syncRenderLoop(forceInstantRender = false) {
    if (!this.ready || this.disposed || this.isContextLost) return;
    const isPageVisible = typeof document === 'undefined' ? true : !document.hidden;
    const shouldRun = this.is3DVisible && !this.isFullscreenVideoActive && isPageVisible;

    if (shouldRun) {
      if (this.controls) {
        this.controls.enabled = true;
      }
      const wasPaused = this.rafId === null;
      if (wasPaused) {
        if (this.clock) this.clock.getDelta(); // Reset delta agar animasi tidak melompat
        this.rafId = window.requestAnimationFrame(this._boundAnimate);
      }
      if ((wasPaused || forceInstantRender) && this.renderer && this.scene && this.camera) {
        if (this.controls) this.controls.update();
        this.renderer.render(this.scene, this.camera);
      }
    } else if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  setTheme(uiTheme) {
    this.uiTheme = uiTheme === 'light' ? 'light' : 'dark';
    if (!this.ready) return;

    const isLdrNight = this.state.connected && this.state.darkActive && this.state.lOn;
    const isLightStudio = this.uiTheme === 'light' && !isLdrNight;
    if (this.renderer) {
      this.renderer.setClearColor(isLightStudio ? 0xf2f3f6 : 0x07080b, 1);
    }

    // Jika baru inisialisasi awal atau panggung sedang di luar layar, langsung selaraskan studio agar tanpa kedipan
    if (!this._hasAnimated || !this.is3DVisible) {
      const lf = isLightStudio ? 1 : 0;
      this.smooth.lightThemeFactor = lf;
      this.studioFloorMat.color.copy(isLightStudio ? FLOOR_COLORS.lightStudio : FLOOR_COLORS.darkStudio);
      this.shadowFloorMat.opacity = isLightStudio ? 0.16 : 0.36;
      this.contactShadowMat.opacity = isLightStudio ? 0.38 : 0.84;
      if (this.cycloramaMat) this.cycloramaMat.uniforms.uLightFactor.value = lf;
      if (this.particlesMat) this.particlesMat.uniforms.uLightFactor.value = lf;
      if (this.radarFloorMat) this.radarFloorMat.uniforms.uLightFactor.value = lf;
    }
  }

  triggerPowerUp() {
    this.powerUpProgress = 0;
  }

  updateState(nextState) {
    const prevConnected = this.state.connected;
    Object.assign(this.state, nextState);

    if (!prevConnected && this.state.connected) {
      this.triggerPowerUp();
    }
  }

  setAutoRotate(enabled) {
    this.userAutoRotate = Boolean(enabled);
    if (this.controls) {
      const isCloseUp = this.activeFocusKey && this.activeFocusKey !== 'full';
      this.controls.autoRotate = !isCloseUp && (this.userAutoRotate || !this.state.connected);
    }
    this.syncRenderLoop(false);
    return this.userAutoRotate;
  }

  toggleAutoRotate() {
    return this.setAutoRotate(!this.userAutoRotate);
  }

  /**
   * Pindahkan kamera secara halus (smooth damped lerp) ke komponen tertentu:
   * 'full' | 'ultrasonic' | 'water' | 'led'
   */
  setFocusPreset(focusKey = 'full') {
    const key = Object.prototype.hasOwnProperty.call(FOCUS_PRESETS, focusKey) ? focusKey : 'full';
    this.activeFocusKey = key;
    if (this.onFocusChange) this.onFocusChange(key);
    if (!this.ready || this.disposed) return key;

    const isFull = key === 'full';
    if (isFull) {
      this.manualCameraLock = false;
      const stateKey = this._getActiveVisualState();
      this._getResponsiveCamPos(stateKey, this._focusGoalPos);
      this._focusGoalTarget.copy((CAMERA_PRESETS[stateKey] || CAMERA_PRESETS.safe).target);
      this._focusRingTargetAlpha = 0;
    } else {
      const preset = FOCUS_PRESETS[key];
      this.manualCameraLock = true;
      this._getResponsiveCamPosFrom(preset, this._focusGoalPos, 1.32);
      this._focusGoalTarget.copy(preset.target);

      if (preset.ring && this.focusRingGroup) {
        this.focusRingGroup.position.copy(preset.ring.pos);
        this.focusRingRadius = preset.ring.radius;
        this.focusRingOuterMat.color.setHex(preset.ring.color);
        this.focusRingInnerMat.color.setHex(preset.ring.color);
        this._focusRingTargetAlpha = 1;
      }
    }

    this.focusLerpActive = true;
    this.is3DVisible = true;
    this.syncRenderLoop(true);
    return key;
  }

  getFocusPreset() {
    return this.activeFocusKey;
  }

  resetCamera() {
    this.setFocusPreset('full');
  }

  _animate() {
    const isPageVisible = typeof document === 'undefined' ? true : !document.hidden;
    if (this.disposed || this.isContextLost || !this.is3DVisible || !isPageVisible || this.isFullscreenVideoActive) {
      this.rafId = null;
      return;
    }
    this.rafId = window.requestAnimationFrame(this._boundAnimate);
    this._hasAnimated = true;

    const dt = Math.min(this.clock.getDelta(), 0.05);
    this._elapsed += dt;
    const elapsed = this._elapsed;
    const s = this.state;
    const activeState = this._getActiveVisualState();
    const lightPreset = LIGHT_PRESETS[activeState] || LIGHT_PRESETS.safe;
    const camPreset = CAMERA_PRESETS[activeState] || CAMERA_PRESETS.safe;

    // 1. Transisi Kamera Fluid (Smooth Damped Lerp untuk Fokus Cepat / Auto-Framing)
    const isCloseUpFocus = Boolean(this.activeFocusKey && this.activeFocusKey !== 'full');
    const shouldAutoRotate = !isCloseUpFocus && !this.focusLerpActive && (!s.connected || this.userAutoRotate);
    this.controls.autoRotate = shouldAutoRotate;
    this.controls.autoRotateSpeed = !s.connected ? 0.56 : 1.05;

    if (this.focusLerpActive && !this.isDragging) {
      const focusDamp = 1 - Math.exp(-dt * 6.4);
      this.camera.position.lerp(this._focusGoalPos, focusDamp);
      this.controls.target.lerp(this._focusGoalTarget, focusDamp);

      if (
        this.camera.position.distanceToSquared(this._focusGoalPos) < 0.00025 &&
        this.controls.target.distanceToSquared(this._focusGoalTarget) < 0.00025
      ) {
        this.camera.position.copy(this._focusGoalPos);
        this.controls.target.copy(this._focusGoalTarget);
        this.focusLerpActive = false;
      }
    } else if (!this.isDragging && !this.manualCameraLock) {
      const camLerp = 1 - Math.exp(-dt * 2.4);
      this._tempTargetGoal.copy(camPreset.target);
      this.controls.target.lerp(this._tempTargetGoal, camLerp);

      if (!shouldAutoRotate) {
        this._getResponsiveCamPos(activeState, this._tempCamGoal);
        this.camera.position.lerp(this._tempCamGoal, camLerp);
      }
    }

    this.controls.update();

    // Update ring highlight tipis pada komponen yang sedang difokuskan
    if (this.focusRingGroup) {
      this._focusRingAlpha = THREE.MathUtils.lerp(
        this._focusRingAlpha,
        this._focusRingTargetAlpha,
        1 - Math.exp(-dt * 7.5)
      );
      this.focusRingGroup.visible = this._focusRingAlpha > 0.015;
      if (this.focusRingGroup.visible) {
        this.focusRingGroup.quaternion.copy(this.camera.quaternion);
        const breath = 1 + Math.sin(elapsed * 3.1) * 0.05;
        const rScale = this.focusRingRadius * breath;
        this.focusRingOuter.scale.set(rScale, rScale, 1);
        const innerScale = this.focusRingRadius * (0.98 - Math.sin(elapsed * 3.1) * 0.03);
        this.focusRingInner.scale.set(innerScale, innerScale, 1);
        const ringBoost = THREE.MathUtils.lerp(0.68, 0.56, this.smooth.lightThemeFactor);
        this.focusRingOuterMat.opacity = this._focusRingAlpha * ringBoost;
        this.focusRingInnerMat.opacity = this._focusRingAlpha * (ringBoost * 0.42);
      }
    }

    // 2. Animasi Power-Up Cincin Energi saat Baru Terhubung
    if (this.powerUpProgress !== null) {
      this.powerUpProgress += dt / 1.45;
      if (this.powerUpProgress >= 1) {
        this.powerUpProgress = null;
        this.powerUpMat.opacity = 0;
        this.powerUpLight.intensity = 0;
      } else {
        const ease = 1 - Math.pow(1 - this.powerUpProgress, 2.4);
        const ySweep = 0.08 + ease * 2.32;
        this.powerUpRing.position.y = ySweep;
        this.powerUpLight.position.y = ySweep;
        const glowEnv = Math.sin(this.powerUpProgress * Math.PI);
        const scaleRing = 0.92 + glowEnv * 0.45;
        this.powerUpRing.scale.set(scaleRing, scaleRing, 1);
        this.powerUpMat.opacity = glowEnv * 0.90;
        this.powerUpLight.intensity = glowEnv * 2.4;
      }
    }

    // 3. Lerping Pencahayaan Studio 3 Titik, Cyclorama & Partikel (Dark / Light / LDR Night)
    const targetOffline = s.connected ? 0 : 1;
    const isLdrNight = s.connected && s.darkActive && s.lOn;
    const targetDark = isLdrNight ? 1 : 0;
    const targetLightTheme = this.uiTheme === 'light' && !isLdrNight ? 1 : 0;

    const lightLerp = 1 - Math.exp(-dt * 3.8);
    this.smooth.offlineFactor = THREE.MathUtils.lerp(this.smooth.offlineFactor, targetOffline, lightLerp);
    this.smooth.darkFactor = THREE.MathUtils.lerp(this.smooth.darkFactor, targetDark, lightLerp);
    this.smooth.lightThemeFactor = THREE.MathUtils.lerp(this.smooth.lightThemeFactor, targetLightTheme, lightLerp);

    const lf = this.smooth.lightThemeFactor;
    const df = this.smooth.darkFactor;
    const offlineMult = THREE.MathUtils.lerp(1.0, 0.90, this.smooth.offlineFactor);

    const activeThreshold = THREE.MathUtils.clamp(
      Number(s.batasJarak) || DEFAULT_THRESHOLDS.jarak,
      SENSOR_LIMITS.jarakMin,
      SENSOR_LIMITS.jarakMax
    );
    const isOutOfRange =
      s.jarak <= 0 ||
      s.jarak >= SENSOR_LIMITS.outOfRangeSentinel ||
      s.jarak > SENSOR_LIMITS.ultrasonicMax;
    const validJarak = isOutOfRange
      ? SENSOR_LIMITS.ultrasonicMax
      : THREE.MathUtils.clamp(s.jarak, SENSOR_LIMITS.ultrasonicMin, SENSOR_LIMITS.ultrasonicMax);

    const isObstacle = s.connected && s.obstacleActive && s.uOn && !isOutOfRange;
    const isCritical = isObstacle && validJarak <= activeThreshold * 0.5;
    const isWater = s.connected && s.waterActive && s.wOn;

    // Sinkronkan Cyclorama & 72 Partikel Mikro
    this._tempAuraColor.copy(isCritical ? this._tempCriticalColor : lightPreset.auraAccent);
    if (this.cycloramaMat) {
      this.cycloramaMat.uniforms.uTime.value = elapsed;
      this.cycloramaMat.uniforms.uLightFactor.value = lf;
      this.cycloramaMat.uniforms.uDarkFactor.value = df;
      this.cycloramaMat.uniforms.uAuraAccent.value.lerp(this._tempAuraColor, lightLerp);
    }
    if (this.particlesMat) {
      this.particlesMat.uniforms.uTime.value = elapsed;
      this.particlesMat.uniforms.uLightFactor.value = lf;
      this.particlesMat.uniforms.uDarkFactor.value = df;
      this.particlesMat.uniforms.uAccentColor.value.lerp(this._tempAuraColor, lightLerp);
    }

    // Lantai & bayangan menyatu mulus dengan tema terang, gelap obsidian, atau mode malam LDR
    this._tempFloorColor.copy(FLOOR_COLORS.darkStudio).lerp(FLOOR_COLORS.lightStudio, lf);
    if (df > 0.005) {
      this._tempFloorColor.lerp(FLOOR_COLORS.nightStudio, df);
    }
    this.studioFloorMat.color.lerp(this._tempFloorColor, lightLerp);
    this.studioFloorMat.roughness = THREE.MathUtils.lerp(
      this.studioFloorMat.roughness,
      THREE.MathUtils.lerp(lightPreset.floorRoughness, 0.56, lf),
      lightLerp
    );
    this.studioFloorMat.metalness = THREE.MathUtils.lerp(
      this.studioFloorMat.metalness,
      THREE.MathUtils.lerp(0.20, 0.03, lf),
      lightLerp
    );
    this.studioFloorMat.clearcoat = THREE.MathUtils.lerp(
      this.studioFloorMat.clearcoat,
      THREE.MathUtils.lerp(0.54, 0.14, lf),
      lightLerp
    );
    this.studioFloorMat.opacity = THREE.MathUtils.lerp(
      this.studioFloorMat.opacity,
      THREE.MathUtils.lerp(0.94, 0.88, lf),
      lightLerp
    );

    this.shadowFloorMat.opacity = THREE.MathUtils.lerp(
      this.shadowFloorMat.opacity,
      THREE.MathUtils.lerp(0.36, 0.16, lf),
      lightLerp
    );
    this.contactShadowMat.opacity = THREE.MathUtils.lerp(
      this.contactShadowMat.opacity,
      THREE.MathUtils.lerp(0.84, 0.36, lf),
      lightLerp
    );

    // Hemisphere sky/ground & key/fill/cool-rim studio lighting
    this._tempHemiSky.copy(HEMI_SKY_COLORS.dark).lerp(HEMI_SKY_COLORS.light, lf);
    this._tempHemiGround.copy(HEMI_GROUND_COLORS.dark).lerp(HEMI_GROUND_COLORS.light, lf);
    this.hemiLight.color.lerp(this._tempHemiSky, lightLerp);
    this.hemiLight.groundColor.lerp(this._tempHemiGround, lightLerp);

    this.keyLight.color.lerp(lightPreset.keyColor, lightLerp);
    this.fillLight.color.lerp(lightPreset.fillColor, lightLerp);
    this.rimLight.color.lerp(lightPreset.rimColor, lightLerp);

    const lightBoostKey = THREE.MathUtils.lerp(1.0, 1.06, lf);
    const lightBoostHemi = THREE.MathUtils.lerp(1.0, 1.38, lf);
    const lightBoostEnv = THREE.MathUtils.lerp(1.0, 1.10, lf);

    this.keyLight.intensity = THREE.MathUtils.lerp(
      this.keyLight.intensity,
      lightPreset.keyInt * offlineMult * lightBoostKey,
      lightLerp
    );
    this.fillLight.intensity = THREE.MathUtils.lerp(
      this.fillLight.intensity,
      lightPreset.fillInt * offlineMult * lightBoostKey,
      lightLerp
    );
    this.rimLight.intensity = THREE.MathUtils.lerp(
      this.rimLight.intensity,
      lightPreset.rimInt * offlineMult * THREE.MathUtils.lerp(1.0, 0.78, lf),
      lightLerp
    );
    this.hemiLight.intensity = THREE.MathUtils.lerp(
      this.hemiLight.intensity,
      lightPreset.hemiInt * offlineMult * lightBoostHemi,
      lightLerp
    );
    this.scene.environmentIntensity = THREE.MathUtils.lerp(
      this.scene.environmentIntensity,
      lightPreset.envInt * THREE.MathUtils.lerp(1.0, 0.90, this.smooth.offlineFactor) * lightBoostEnv,
      lightLerp
    );
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(
      this.renderer.toneMappingExposure,
      THREE.MathUtils.lerp(1.08, 1.03, lf),
      lightLerp
    );

    const targetBounceColor = isCritical ? this._tempCriticalColor : lightPreset.bounceColor;
    const targetBounceInt =
      (s.connected ? lightPreset.bounceInt : 0.22) * THREE.MathUtils.lerp(1.0, 0.45, lf);

    this.accentBounceLight.color.lerp(targetBounceColor, lightLerp);
    this.accentBounceLight.intensity = THREE.MathUtils.lerp(
      this.accentBounceLight.intensity,
      targetBounceInt,
      lightLerp
    );
    this._tempBouncePos.copy(lightPreset.bouncePos);
    if (isObstacle) {
      this._tempBouncePos.z = THREE.MathUtils.clamp(this.smooth.obstacleZ * 0.65, 0.65, 1.72);
    }
    this.accentBounceLight.position.lerp(this._tempBouncePos, lightLerp);

    // 4. LED Heartbeat Gagang & Recessed Status Bar
    if (s.connected) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 3.8);
      this.heartbeatMat.color.setHex(0x10b981);
      this.heartbeatMat.emissive.setHex(0x10b981);
      this.heartbeatMat.emissiveIntensity = 0.65 + pulse * 1.65;
      this.heartbeatLight.intensity = 0.22 + pulse * 0.52;

      const statusBarHex = isWater
        ? 0x38bdf8
        : isCritical
        ? 0xf43f5e
        : isObstacle
        ? 0xf59e0b
        : s.darkActive
        ? 0xfbbf24
        : 0x10b981;
      this.recessedLedMat.emissive.setHex(statusBarHex);
      this.recessedLedMat.emissiveIntensity = 1.25 + pulse * 0.65;
    } else {
      const idleBreath = 0.5 + 0.5 * Math.sin(elapsed * 1.8);
      this.heartbeatMat.color.setHex(0x3f3f46);
      this.heartbeatMat.emissive.setHex(0x10b981);
      this.heartbeatMat.emissiveIntensity = 0.14 + idleBreath * 0.28;
      this.heartbeatLight.intensity = 0.04 + idleBreath * 0.08;
      this.recessedLedMat.emissive.setHex(0x0ea5e9);
      this.recessedLedMat.emissiveIntensity = 0.28 + idleBreath * 0.24;
    }

    if (s.connected && s.buzzOn) {
      const blink = Math.sin(elapsed * (isWater ? 20 : 11)) > 0 ? 1.85 : 0.18;
      this.buzzerMat.emissive.setHex(isWater ? 0xf43f5e : 0xf59e0b);
      this.buzzerMat.emissiveIntensity = blink;
    } else {
      this.buzzerMat.emissiveIntensity = 0;
    }

    // 5. Lampu Kubah Kaca LED D4 + Kerucut Cahaya Volumetrik Ganda
    const targetLed = s.connected && (s.darkActive || s.ledOn) ? (s.darkActive ? 1.0 : 0.48) : 0;
    this.smooth.ledPower = THREE.MathUtils.lerp(
      this.smooth.ledPower,
      targetLed,
      1 - Math.exp(-dt * 5.2)
    );

    const ledActive = this.smooth.ledPower > 0.005;
    this.ledSpotLight.visible = ledActive;
    this.volumetricCone.visible = ledActive;
    this.volumetricInnerCone.visible = ledActive;
    this.floorLightPool.visible = ledActive;
    this.ledCoreMat.emissiveIntensity = this.smooth.ledPower * (s.darkActive ? 5.6 : 3.4);

    if (ledActive) {
      const ledWorldPos = this._tempLedWorldPos;
      this.ledOrigin.getWorldPosition(ledWorldPos);
      this.ledSpotLight.position.copy(ledWorldPos);
      this.ledSpotLight.intensity = this.smooth.ledPower * (s.darkActive ? 16.5 : 3.2);

      const beamDist = ledWorldPos.distanceTo(this.ledSpotTarget.position);
      this.volumetricCone.position.copy(ledWorldPos);
      this.volumetricCone.lookAt(this.ledSpotTarget.position);
      this.volumetricCone.scale.set(1, 1, beamDist / 2.25);
      this.volumetricConeMat.uniforms.uOpacity.value =
        this.smooth.ledPower * (s.darkActive ? 0.56 : 0.14);

      this.volumetricInnerCone.position.copy(ledWorldPos);
      this.volumetricInnerCone.lookAt(this.ledSpotTarget.position);
      this.volumetricInnerCone.scale.set(1, 1, beamDist / 2.25);
      this.volumetricInnerMat.uniforms.uOpacity.value =
        this.smooth.ledPower * (s.darkActive ? 0.34 : 0.08);

      this.floorLightPoolMat.opacity = this.smooth.ledPower * (s.darkActive ? 0.82 : 0.16);
    }

    // 6. Gelombang Radar Ultrasonik & Bidang Halangan Holografik (5–400 cm) + Lantai Radar
    const radarWorldPos = this._tempRadarWorldPos;
    this.radarOrigin.getWorldPosition(radarWorldPos);

    const isLiveScan = s.connected && s.uOn;
    const isAmbientScan = !s.connected; // Denyut halus hidup saat standby

    const thresholdSpanNorm = Math.sqrt(
      (activeThreshold - SENSOR_LIMITS.jarakMin) /
        (SENSOR_LIMITS.jarakMax - SENSOR_LIMITS.jarakMin)
    );
    const nearZ = 0.68;
    const farThresholdZ = THREE.MathUtils.lerp(1.58, 2.48, thresholdSpanNorm);
    const maxHoloZ = 3.25;
    const relSpan = Math.max(1, activeThreshold - SENSOR_LIMITS.ultrasonicMin);
    const relRatio = THREE.MathUtils.clamp(
      (validJarak - SENSOR_LIMITS.ultrasonicMin) / relSpan,
      0,
      1
    );
    const closeness = 1 - relRatio;
    const scanProximity = isOutOfRange ? 0 : 1 - validJarak / SENSOR_LIMITS.ultrasonicMax;

    const radarSpeed = isObstacle
      ? 1.05 + closeness * 2.45
      : isLiveScan
      ? 0.48 + scanProximity * 0.36
      : 0.28;
    this.smooth.radarPhase = (this.smooth.radarPhase + dt * radarSpeed) % 1;

    // Posisi bidang halangan holografik mengikuti jarak aktual 5–400 cm secara halus
    const targetObsZ = isObstacle
      ? THREE.MathUtils.lerp(nearZ, farThresholdZ, Math.pow(relRatio, 0.85))
      : THREE.MathUtils.lerp(
          farThresholdZ + 0.14,
          maxHoloZ,
          THREE.MathUtils.clamp(
            (validJarak - activeThreshold) /
              Math.max(1, SENSOR_LIMITS.ultrasonicMax - activeThreshold),
            0,
            1
          )
        );
    this.smooth.obstacleZ = THREE.MathUtils.lerp(
      this.smooth.obstacleZ,
      targetObsZ,
      1 - Math.exp(-dt * 6.5)
    );

    // Tampilkan hologram kuat saat zona bahaya, dan samar halus sebagai indikator jarak saat tersambung & in-range
    const showSafeHolo = isLiveScan && !isOutOfRange;
    const targetObsAlpha = isObstacle ? 1.0 : showSafeHolo ? 0.24 : 0;
    this.smooth.obstacleAlpha = THREE.MathUtils.lerp(
      this.smooth.obstacleAlpha,
      targetObsAlpha,
      1 - Math.exp(-dt * 5.8)
    );
    this.smooth.obstacleDangerAlpha = THREE.MathUtils.lerp(
      this.smooth.obstacleDangerAlpha,
      isObstacle ? 1 : 0,
      1 - Math.exp(-dt * 6.5)
    );

    // Update shader lantai grid radar & cincin denyut sonar
    const floorSonarSpeed = isCritical
      ? 0.92
      : isObstacle
      ? 0.56 + closeness * 0.28
      : isWater
      ? 0.48
      : isLiveScan
      ? 0.28 + scanProximity * 0.16
      : 0.16;
    this.smooth.floorSonarPhase = (this.smooth.floorSonarPhase + dt * floorSonarSpeed) % 1;
    this.smooth.thresholdRingRadius = THREE.MathUtils.lerp(
      this.smooth.thresholdRingRadius,
      Math.max(0.52, farThresholdZ - 0.16),
      1 - Math.exp(-dt * 5.0)
    );
    if (this.radarFloorMat) {
      const targetSonarHex = isCritical
        ? this._tempCriticalColor
        : isObstacle
        ? this._tempAmberColor
        : isWater
        ? this._tempSkyColor
        : isLiveScan
        ? this._tempSkyColor
        : this._tempEmeraldColor;
      this._tempSonarColor.lerp(targetSonarHex, lightLerp);
      this.radarFloorMat.uniforms.uSonarPhase.value = this.smooth.floorSonarPhase;
      this.radarFloorMat.uniforms.uSonarColor.value.copy(this._tempSonarColor);
      this.radarFloorMat.uniforms.uSonarStrength.value = isObstacle || isWater ? 1.0 : isLiveScan ? 0.68 : 0.46;
      this.radarFloorMat.uniforms.uLightFactor.value = lf;
      this.radarFloorMat.uniforms.uDarkFactor.value = df;
      this.radarFloorMat.uniforms.uThresholdNorm.value = THREE.MathUtils.clamp(
        this.smooth.thresholdRingRadius / 5.4,
        0.10,
        0.55
      );
    }

    const maxTravel = isObstacle
      ? Math.max(0.30, this.smooth.obstacleZ - radarWorldPos.z - 0.08)
      : showSafeHolo
      ? Math.max(0.55, Math.min(this.smooth.obstacleZ - radarWorldPos.z - 0.08, 2.75))
      : 1.55;
    const ringGrow = isObstacle
      ? THREE.MathUtils.lerp(2.75, 1.95, closeness)
      : isLiveScan
      ? THREE.MathUtils.lerp(1.75, 2.45, thresholdSpanNorm)
      : 1.55;
    const peakAlpha = isObstacle
      ? THREE.MathUtils.lerp(0.58, 0.92, closeness)
      : isLiveScan
      ? THREE.MathUtils.lerp(0.28, 0.38, lf) + scanProximity * 0.14
      : THREE.MathUtils.lerp(0.14, 0.18, lf);
    const waveHex = isCritical
      ? 0xf43f5e
      : isObstacle
      ? 0xf59e0b
      : isLiveScan
      ? 0x0ea5e9
      : 0x10b981;

    for (let i = 0; i < this.radarWaves.length; i++) {
      const w = this.radarWaves[i];
      if (!isLiveScan && !isAmbientScan) {
        w.mat.opacity = THREE.MathUtils.lerp(w.mat.opacity, 0, dt * 7);
        w.mesh.visible = w.mat.opacity > 0.006;
        continue;
      }
      w.mesh.visible = true;
      const p = (this.smooth.radarPhase + w.offset) % 1;
      w.mesh.position.set(radarWorldPos.x, radarWorldPos.y, radarWorldPos.z + p * maxTravel);
      const scale = 0.44 + p * ringGrow;
      w.mesh.scale.set(scale, scale, 1);
      w.mat.color.setHex(waveHex);
      w.mat.opacity = Math.sin(p * Math.PI) * peakAlpha;
    }

    this.obstacleGroup.position.z = this.smooth.obstacleZ;
    this.obstacleGroup.visible = this.smooth.obstacleAlpha > 0.012;
    if (this.obstacleGroup.visible) {
      if (this.holoBarrierTex) {
        this.holoBarrierTex.offset.y = (elapsed * (isObstacle ? 0.55 : 0.18)) % 1;
      }
      const obsHex = isCritical ? 0xf43f5e : isObstacle ? 0xf59e0b : 0x0ea5e9;
      const edgeHex = isCritical ? 0xfda4af : isObstacle ? 0xfde68a : 0x7dd3fc;
      this.obstacleMat.color.setHex(obsHex);
      this.obstacleMat.emissive.setHex(obsHex);
      this.obstacleMat.emissiveIntensity = THREE.MathUtils.lerp(0.32, isCritical ? 0.85 : 0.58, this.smooth.obstacleDangerAlpha);
      this.obstacleEdgeMat.color.setHex(edgeHex);
      this.obstacleFootMat.color.setHex(obsHex);

      const holoPulse = 0.88 + 0.12 * Math.sin(elapsed * (isCritical ? 12 : isObstacle ? 6 : 2.5));
      this.obstacleMat.opacity =
        this.smooth.obstacleAlpha * THREE.MathUtils.lerp(0.28, 0.36, lf) * holoPulse;
      this.obstacleEdgeMat.opacity =
        this.smooth.obstacleAlpha * THREE.MathUtils.lerp(0.55, 0.94, this.smooth.obstacleDangerAlpha);
      this.obstacleFootMat.opacity =
        this.smooth.obstacleAlpha * THREE.MathUtils.lerp(0.16, 0.36, this.smooth.obstacleDangerAlpha);
    }

    // 7. Efek Riak Air Biru Berpendar di Bawah Ujung Tongkat & Probe LED
    this.smooth.waterAlpha = THREE.MathUtils.lerp(
      this.smooth.waterAlpha,
      isWater ? 1 : 0,
      1 - Math.exp(-dt * 5.2)
    );

    const waterStrength = Math.min(1, Math.max(0.38, s.air / 800));
    this.smooth.ripplePhase = (this.smooth.ripplePhase + dt * (0.78 + waterStrength * 0.95)) % 1;

    this.waterPuddleGroup.visible = this.smooth.waterAlpha > 0.01;
    if (this.waterPuddleGroup.visible) {
      const puddleScale = 0.62 + this.smooth.waterAlpha * (0.44 + waterStrength * 0.34);
      this.puddleDisc.scale.set(puddleScale, puddleScale, 1);
      this.puddleDiscMat.opacity = this.smooth.waterAlpha * THREE.MathUtils.lerp(0.64, 0.56, lf);
      this.puddleDiscMat.emissiveIntensity =
        0.58 + 0.26 * Math.sin(elapsed * 4.5) * this.smooth.waterAlpha;

      const coreScale = 0.88 + 0.14 * Math.sin(elapsed * 5.2);
      this.puddleCore.scale.set(coreScale, coreScale, 1);
      this.puddleCoreMat.opacity = this.smooth.waterAlpha * THREE.MathUtils.lerp(0.55, 0.25, lf);

      for (let i = 0; i < this.waterRipples.length; i++) {
        const r = this.waterRipples[i];
        const p = (this.smooth.ripplePhase + r.offset) % 1;
        const scale = 0.55 + p * (4.8 + waterStrength * 1.6);
        r.mesh.scale.set(scale, scale, 1);
        r.mat.opacity =
          this.smooth.waterAlpha * Math.pow(1 - p, 1.15) * smoothstep01(0.0, 0.08, p) * THREE.MathUtils.lerp(0.92, 0.68, lf);
        // Gunakan normal blending saat Light Mode agar riak biru tetap terlihat tajam di atas putih
        const desiredBlend = lf > 0.5 ? THREE.NormalBlending : THREE.AdditiveBlending;
        if (r.mat.blending !== desiredBlend) {
          r.mat.blending = desiredBlend;
          r.mat.needsUpdate = true;
        }
      }
    }

    if (isWater) {
      const wBlink = 0.5 + 0.5 * Math.sin(elapsed * 14);
      this.waterLedMat.emissive.setHex(0x38bdf8);
      this.waterLedMat.emissiveIntensity = 1.1 + wBlink * 3.4;
      this.waterPointLight.color.setHex(0x0ea5e9);
      this.waterPointLight.intensity = 1.2 + wBlink * 2.6;
    } else {
      this.waterLedMat.emissiveIntensity = 0;
      this.waterPointLight.intensity = 0;
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    if (this._initRafId !== null) window.cancelAnimationFrame(this._initRafId);
    if (this._initTimerId !== null) window.clearTimeout(this._initTimerId);
    if (this._fsResizeTimerId !== null) window.clearTimeout(this._fsResizeTimerId);
    if (this.rafId !== null) window.cancelAnimationFrame(this.rafId);
    if (this.visibilityObserver) this.visibilityObserver.disconnect();
    if (this._handlePageVisibility) {
      document.removeEventListener('visibilitychange', this._handlePageVisibility);
    }
    if (this._handleFullscreenChange) {
      document.removeEventListener('fullscreenchange', this._handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', this._handleFullscreenChange);
    }
    if (this.resizeObserver) this.resizeObserver.disconnect();
    if (this._handleResize) window.removeEventListener('resize', this._handleResize);
    if (this.renderer?.domElement) {
      const canvas = this.renderer.domElement;
      if (this._handleWheelZoom) canvas.removeEventListener('wheel', this._handleWheelZoom);
      if (this._handlePointerWake) {
        canvas.removeEventListener('pointerdown', this._handlePointerWake);
        canvas.removeEventListener('touchstart', this._handlePointerWake);
      }
      if (this._handleContextLost) canvas.removeEventListener('webglcontextlost', this._handleContextLost);
      if (this._handleContextRestored) {
        canvas.removeEventListener('webglcontextrestored', this._handleContextRestored);
      }
    }

    // Bebaskan seluruh geometri, material, dan tekstur GPU untuk mencegah memory leak
    if (this.scene) {
      const disposedGeos = new Set();
      const disposedMats = new Set();
      const disposedTexs = new Set();
      const texKeys = ['map', 'alphaMap', 'bumpMap', 'normalMap', 'roughnessMap', 'emissiveMap'];

      this.scene.traverse((obj) => {
        if (obj.geometry && !disposedGeos.has(obj.geometry)) {
          disposedGeos.add(obj.geometry);
          obj.geometry.dispose();
        }
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => {
            if (!m || disposedMats.has(m)) return;
            disposedMats.add(m);
            texKeys.forEach((k) => {
              if (m[k] && !disposedTexs.has(m[k])) {
                disposedTexs.add(m[k]);
                m[k].dispose();
              }
            });
            m.dispose();
          });
        }
      });
    }

    if (this.envRenderTarget) this.envRenderTarget.dispose();
    if (this.controls) this.controls.dispose();
    if (this.renderer) this.renderer.dispose();
  }
}

function smoothstep01(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / Math.max(1e-5, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
