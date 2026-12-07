/**
 * scene3d.js — Model 3D Interaktif Smart Blind Stick (Three.js PBR)
 * Studio Adaptif Tema Gelap (Carbon) & Terang (Minimalist Ceramic),
 * Lantai Reflektif Lembut + Bayangan Natural, Framing Utuh Gagang-ke-Ujung,
 * serta Pencahayaan Dinamis untuk kondisi Aman, Halangan, Genangan Air, & Gelap.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DEFAULT_THRESHOLDS, SENSOR_LIMITS } from './config.js';

// Framing lensa telephoto 34 deg agar seluruh tongkat (y: 0.00..2.47) selalu utuh,
// proporsional, dan terpusat sempurna dengan jarak aman dari Dynamic Island & kontrol bawah
const CAMERA_PRESETS = {
  safe: {
    pos: new THREE.Vector3(3.45, 1.96, 6.35),
    target: new THREE.Vector3(0, 1.24, 0.04),
  },
  obstacle: {
    pos: new THREE.Vector3(3.85, 1.92, 6.18),
    target: new THREE.Vector3(0, 1.24, 0.34),
  },
  water: {
    pos: new THREE.Vector3(3.30, 1.88, 6.18),
    target: new THREE.Vector3(0, 1.18, 0.12),
  },
  dark: {
    pos: new THREE.Vector3(3.65, 2.02, 6.26),
    target: new THREE.Vector3(0, 1.22, 0.36),
  },
};

const LIGHT_PRESETS = {
  safe: {
    keyColor: new THREE.Color(0xfffdf9),
    keyInt: 2.1,
    fillColor: new THREE.Color(0xf4f4f5),
    fillInt: 0.86,
    rimColor: new THREE.Color(0xfafafa),
    rimInt: 1.22,
    hemiInt: 0.78,
    envInt: 0.92,
    bounceColor: new THREE.Color(0x0ea5e9),
    bounceInt: 0.20,
    bouncePos: new THREE.Vector3(0, 0.55, 0.55),
    floorRoughness: 0.28,
  },
  obstacle: {
    keyColor: new THREE.Color(0xfff7ed),
    keyInt: 1.78,
    fillColor: new THREE.Color(0xfde68a),
    fillInt: 0.68,
    rimColor: new THREE.Color(0xfbbf24),
    rimInt: 1.44,
    hemiInt: 0.60,
    envInt: 0.78,
    bounceColor: new THREE.Color(0xf59e0b),
    bounceInt: 0.90,
    bouncePos: new THREE.Vector3(0, 0.58, 1.15),
    floorRoughness: 0.24,
  },
  water: {
    keyColor: new THREE.Color(0xf8fafc),
    keyInt: 1.72,
    fillColor: new THREE.Color(0xbae6fd),
    fillInt: 0.78,
    rimColor: new THREE.Color(0xfb7185),
    rimInt: 1.38,
    hemiInt: 0.58,
    envInt: 0.80,
    bounceColor: new THREE.Color(0xf43f5e),
    bounceInt: 0.92,
    bouncePos: new THREE.Vector3(0, 0.32, 0.24),
    floorRoughness: 0.18,
  },
  dark: {
    keyColor: new THREE.Color(0xd4d4d8),
    keyInt: 0.16,
    fillColor: new THREE.Color(0xa1a1aa),
    fillInt: 0.20,
    rimColor: new THREE.Color(0xfde68a),
    rimInt: 0.54,
    hemiInt: 0.09,
    envInt: 0.16,
    bounceColor: new THREE.Color(0xf59e0b),
    bounceInt: 0.86,
    bouncePos: new THREE.Vector3(0, 0.30, 1.48),
    floorRoughness: 0.19,
  },
};

const FLOOR_COLORS = {
  darkStudio: new THREE.Color(0x111114),
  lightStudio: new THREE.Color(0xefeff4),
  nightStudio: new THREE.Color(0x0b0b0e),
};

const HEMI_SKY_COLORS = {
  dark: new THREE.Color(0xfafafa),
  light: new THREE.Color(0xffffff),
};

const HEMI_GROUND_COLORS = {
  dark: new THREE.Color(0x1c1c20),
  light: new THREE.Color(0xe4e4e7),
};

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
 * Tekstur hologram scanline halus untuk bidang halangan 3D
 */
function createHologramBarrierTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.10)');
  grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.32)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.06)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
  for (let y = 0; y < 256; y += 8) {
    ctx.fillRect(0, y, 256, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Tekstur lingkaran cahaya lembut di lantai untuk sorotan LED
 */
function createFloorLightPoolTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 124);
  grad.addColorStop(0.0, 'rgba(255, 251, 224, 0.92)');
  grad.addColorStop(0.42, 'rgba(253, 230, 138, 0.38)');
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
    this.ready = false;
    this.disposed = false;

    this.uiTheme = options.initialTheme === 'light' ? 'light' : 'dark';
    this.userAutoRotate = Boolean(options.initialAutoRotate);
    this.manualCameraLock = false;
    this.isDragging = false;
    this.cameraResetAnim = null;

    this.powerUpProgress = null;
    this.isInViewport = true;
    this.isPageVisible = typeof document !== 'undefined' ? !document.hidden : true;
    this.isPausedByVideo = Boolean(options.initialPausedByVideo);
    this.rafId = null;
    this._initRafId = null;
    this._initTimerId = null;
    this._hasAnimated = false;
    this._boundAnimate = () => this._animate();

    this._tempCamGoal = new THREE.Vector3();
    this._tempTargetGoal = new THREE.Vector3();
    this._tempCamOffset = new THREE.Vector3();
    this._tempLedWorldPos = new THREE.Vector3();
    this._tempRadarWorldPos = new THREE.Vector3();
    this._tempBouncePos = new THREE.Vector3();
    this._tempCriticalColor = new THREE.Color(0xf43f5e);
    this._tempFloorColor = new THREE.Color();
    this._tempHemiSky = new THREE.Color();
    this._tempHemiGround = new THREE.Color();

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
      lightThemeFactor: 0,
      offlineFactor: 1,
      obstacleAlpha: 0,
      obstacleZ: 1.9,
      waterAlpha: 0,
      ledPower: 0,
      radarPhase: 0,
      ripplePhase: 0,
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

  _getResponsiveCamPos(presetKey, out = new THREE.Vector3()) {
    const preset = CAMERA_PRESETS[presetKey] || CAMERA_PRESETS.safe;
    const width = Math.max(this.container?.clientWidth || 960, 240);
    const height = Math.max(this.container?.clientHeight || 480, 240);
    const aspect = width / height;

    // Sedikit mundurkan kamera pada viewport sempit agar ujung sampai gagang selalu utuh
    const pullFactor = aspect < 1.25 ? THREE.MathUtils.clamp(1.25 / aspect, 1.0, 1.22) : 1.0;
    this._tempCamOffset.copy(preset.pos).sub(preset.target).multiplyScalar(pullFactor);
    return out.copy(preset.target).add(this._tempCamOffset);
  }

  _getActiveVisualState() {
    const s = this.state;
    if (!s.connected) return 'safe';
    if (s.waterActive && s.wOn) return 'water';
    if (s.obstacleActive && s.uOn) return 'obstacle';
    if (s.darkActive && s.lOn) return 'dark';
    return 'safe';
  }

  _init() {
    if (!this.container) return;

    try {
      const width = Math.max(this.container.clientWidth || 960, 240);
      const height = Math.max(this.container.clientHeight || 480, 240);

      this.scene = new THREE.Scene();

      // Lensa telephoto 34 deg (perspektif produk flagship tanpa distorsi sudut lebar)
      this.camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 45);
      this.camera.position.copy(this._getResponsiveCamPos('safe'));

      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(width, height);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.1;

      this.renderer.domElement.style.opacity = '0';
      this.renderer.domElement.style.transition = 'opacity 480ms cubic-bezier(0.22, 1, 0.36, 1)';
      this.container.innerHTML = '';
      this.container.appendChild(this.renderer.domElement);

      // PMREM Studio HDR Environment Map untuk refleksi PBR autentik pada logam, kaca & lantai
      const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
      const roomEnv = new RoomEnvironment();
      this.envRenderTarget = pmremGenerator.fromScene(roomEnv, 0.04);
      this.scene.environment = this.envRenderTarget.texture;
      this.scene.environmentIntensity = 0.88;
      roomEnv.dispose();
      pmremGenerator.dispose();

      // OrbitControls 360 derajat halus (nonaktifkan wheel zoom default agar scroll halaman mulus)
      this.controls = new OrbitControls(this.camera, this.renderer.domElement);
      this.controls.target.copy(CAMERA_PRESETS.safe.target);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.06;
      this.controls.enablePan = false;
      this.controls.enableZoom = false;
      this.controls.maxPolarAngle = Math.PI / 2 - 0.03;
      this.controls.minPolarAngle = 0.16;
      this.controls.minDistance = 3.2;
      this.controls.maxDistance = 9.5;
      this.controls.autoRotate = true;
      this.controls.autoRotateSpeed = 0.56;

      // Zoom presisi saat menahan Ctrl/Cmd + Scroll
      this._handleWheelZoom = (e) => {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        this.manualCameraLock = true;
        const offset = this.camera.position.clone().sub(this.controls.target);
        const factor = e.deltaY > 0 ? 1.08 : 0.92;
        const nextLen = THREE.MathUtils.clamp(
          offset.length() * factor,
          this.controls.minDistance,
          this.controls.maxDistance
        );
        offset.setLength(nextLen);
        this.camera.position.copy(this.controls.target).add(offset);
      };
      this.renderer.domElement.addEventListener('wheel', this._handleWheelZoom, { passive: false });

      this.controls.addEventListener('start', () => {
        this.isDragging = true;
        this.manualCameraLock = true;
        this.cameraResetAnim = null;
      });
      this.controls.addEventListener('end', () => {
        this.isDragging = false;
      });

      // Pecah pembangunan geometri & shader compile ke frame berikutnya agar nol micro-freeze saat refresh
      this._initRafId = window.requestAnimationFrame(() => {
        this._initRafId = null;
        if (this.disposed) return;
        try {
          this._buildStudioLighting();
          this._buildStudioFloor();
          this._buildSmartBlindStick();
          this._buildReactiveEffects();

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
            this.renderer.render(this.scene, this.camera);
            if (this.onReady) this.onReady();
            window.requestAnimationFrame(() => {
              if (!this.disposed && this.renderer?.domElement) {
                this.renderer.domElement.style.opacity = '1';
              }
            });
            this._syncLoopState();
          });
        } catch (stageErr) {
          this._renderFallback(stageErr);
        }
      });
    } catch (err) {
      this._renderFallback(err);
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

  _buildStudioLighting() {
    // 3-Point Soft Studio Lighting Netral + State-Reactive Accent Bounce Light
    this.hemiLight = new THREE.HemisphereLight(0xfafafa, 0x1c1c20, 0.78);
    this.scene.add(this.hemiLight);

    // Key Light (hangat netral + soft shadow)
    this.keyLight = new THREE.DirectionalLight(0xfffdf9, 2.1);
    this.keyLight.position.set(3.4, 5.6, 3.8);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 0.5;
    this.keyLight.shadow.camera.far = 15;
    const d = 3.4;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.radius = 4;
    this.scene.add(this.keyLight);

    // Neutral Soft Studio Fill Light
    this.fillLight = new THREE.DirectionalLight(0xf4f4f5, 0.86);
    this.fillLight.position.set(-3.8, 2.7, 2.0);
    this.scene.add(this.fillLight);

    // Rim / Edge Light untuk siluet titanium tajam
    this.rimLight = new THREE.DirectionalLight(0xfafafa, 1.22);
    this.rimLight.position.set(-1.8, 3.9, -3.5);
    this.scene.add(this.rimLight);

    // State-Reactive Studio Floor Bounce Light
    this.accentBounceLight = new THREE.PointLight(0x0ea5e9, 0.20, 4.6, 1.6);
    this.accentBounceLight.position.set(0, 0.55, 0.55);
    this.scene.add(this.accentBounceLight);
  }

  _buildStudioFloor() {
    // Permukaan Lantai Studio Adaptif (Carbon Reflektif di Dark / Minimalist Ceramic di Light)
    const floorAlpha = createStudioFloorAlphaTexture();
    const floorBump = createStudioFloorBumpTexture();

    this.studioFloorMat = new THREE.MeshPhysicalMaterial({
      color: FLOOR_COLORS.darkStudio.clone(),
      roughness: 0.28,
      metalness: 0.18,
      clearcoat: 0.50,
      clearcoatRoughness: 0.26,
      envMapIntensity: 0.34,
      bumpMap: floorBump,
      bumpScale: 0.0024,
      alphaMap: floorAlpha,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    });

    const studioFloor = new THREE.Mesh(new THREE.CircleGeometry(8.2, 72), this.studioFloorMat);
    studioFloor.rotation.x = -Math.PI / 2;
    studioFloor.position.y = -0.001;
    studioFloor.receiveShadow = true;
    this.scene.add(studioFloor);

    // Layer bayangan lembut agar jatuhan bayangan tongkat tajam namun natural di Dark & Light
    this.shadowFloorMat = new THREE.ShadowMaterial({ opacity: 0.34 });
    const shadowFloor = new THREE.Mesh(new THREE.CircleGeometry(6.2, 64), this.shadowFloorMat);
    shadowFloor.rotation.x = -Math.PI / 2;
    shadowFloor.position.y = 0.0005;
    shadowFloor.receiveShadow = true;
    this.scene.add(shadowFloor);

    // Soft contact shadow berlapis tepat di bawah ujung karet tongkat (z = 0.16)
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 1.18), this.contactShadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.set(0, 0.003, 0.16);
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

    const glassDomeMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transmission: 0.86,
      opacity: 1,
      transparent: true,
      roughness: 0.06,
      ior: 1.5,
      thickness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    });
    const ledDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.036, 28, 20, 0, Math.PI * 2, 0, Math.PI / 2),
      glassDomeMat
    );
    ledDome.rotation.x = Math.PI / 2;
    ledDome.position.z = 0.016;
    this.ledHeadGroup.add(ledDome);

    // SpotLight & Volumetric Beam Cone untuk sorotan malam hari (memantul di lantai reflektif)
    this.ledSpotLight = new THREE.SpotLight(0xfff4cc, 0, 7.2, Math.PI / 4.8, 0.68, 1.2);
    this.ledSpotLight.castShadow = true;
    this.ledSpotLight.shadow.mapSize.set(512, 512);
    this.scene.add(this.ledSpotLight);

    this.ledSpotTarget = new THREE.Object3D();
    this.ledSpotTarget.position.set(0, 0, 1.56);
    this.scene.add(this.ledSpotTarget);
    this.ledSpotLight.target = this.ledSpotTarget;

    this.ledOrigin = new THREE.Object3D();
    this.ledOrigin.position.set(0, 0, 0.044);
    this.ledHeadGroup.add(this.ledOrigin);

    const coneHeight = 2.25;
    const coneGeo = new THREE.ConeGeometry(0.92, coneHeight, 48, 1, true);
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
          float fresnel = pow(abs(dot(n, v)), 1.75);
          float axial = smoothstep(0.0, 0.18, vUv.y) * pow(vUv.y, 1.45);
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
    this.scene.add(this.volumetricCone);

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
    // 1. Gelombang Radar Ultrasonik (Aksen Sky #0EA5E9)
    this.radarWaves = [];
    for (let i = 0; i < 4; i++) {
      const geo = new THREE.RingGeometry(0.11, 0.138, 40);
      const mat = new THREE.MeshBasicMaterial({
        color: 0x0ea5e9,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(geo, mat);
      this.scene.add(ring);
      this.radarWaves.push({ mesh: ring, mat, offset: i / 4 });
    }

    // 2. Bidang Halangan Hologram Halus di Depan Tongkat (Aksen Warm Amber #F59E0B)
    this.obstacleGroup = new THREE.Group();
    this.obstacleGroup.position.set(0, 0, 1.9);
    this.scene.add(this.obstacleGroup);

    const obsGeo = new THREE.BoxGeometry(0.86, 1.12, 0.12);
    this.obstacleMat = new THREE.MeshStandardMaterial({
      map: createHologramBarrierTexture(),
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.42,
      transparent: true,
      opacity: 0,
      roughness: 0.18,
      metalness: 0.1,
      depthWrite: false,
    });
    const obsMesh = new THREE.Mesh(obsGeo, this.obstacleMat);
    obsMesh.position.y = 0.58;
    this.obstacleGroup.add(obsMesh);

    const edgeGeo = new THREE.EdgesGeometry(obsGeo);
    this.obstacleEdgeMat = new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0,
    });
    const obsEdges = new THREE.LineSegments(edgeGeo, this.obstacleEdgeMat);
    obsEdges.position.y = 0.58;
    this.obstacleGroup.add(obsEdges);

    // Pantulan garis lantai di bawah hologram halangan
    const footGeo = new THREE.PlaneGeometry(0.96, 0.32);
    this.obstacleFootMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const footPlane = new THREE.Mesh(footGeo, this.obstacleFootMat);
    footPlane.rotation.x = -Math.PI / 2;
    footPlane.position.y = 0.008;
    this.obstacleGroup.add(footPlane);

    // 3. Riak Air Berkilau di Lantai Bawah Ujung Tongkat (z = 0.18)
    this.waterPuddleGroup = new THREE.Group();
    this.waterPuddleGroup.position.set(0, 0.008, 0.18);
    this.scene.add(this.waterPuddleGroup);

    this.puddleDiscMat = new THREE.MeshPhysicalMaterial({
      color: 0x0ea5e9,
      emissive: 0x0284c7,
      emissiveIntensity: 0.30,
      transparent: true,
      opacity: 0,
      roughness: 0.06,
      metalness: 0.28,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      depthWrite: false,
    });
    this.puddleDisc = new THREE.Mesh(new THREE.CircleGeometry(0.76, 52), this.puddleDiscMat);
    this.puddleDisc.rotation.x = -Math.PI / 2;
    this.waterPuddleGroup.add(this.puddleDisc);

    this.waterRipples = [];
    for (let i = 0; i < 4; i++) {
      const rippleGeo = new THREE.RingGeometry(0.14, 0.168, 52);
      const isAlert = i % 2 === 1;
      const rippleMat = new THREE.MeshBasicMaterial({
        color: isAlert ? 0xf43f5e : 0x0ea5e9,
        transparent: true,
        opacity: 0,
        blending: THREE.NormalBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ripple = new THREE.Mesh(rippleGeo, rippleMat);
      ripple.rotation.x = -Math.PI / 2;
      ripple.position.y = 0.004 + i * 0.001;
      this.waterPuddleGroup.add(ripple);
      this.waterRipples.push({ mesh: ripple, mat: rippleMat, offset: i / 4 });
    }
  }

  _setupResizeObserver() {
    this._handleResize = () => {
      if (!this.ready || this.disposed) return;
      const width = this.container.clientWidth;
      const height = this.container.clientHeight;
      if (!width || !height) return;
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(width, height, false);
      if (this.isInViewport && this.isPageVisible && !this.isPausedByVideo) {
        this.renderer.render(this.scene, this.camera);
      }
    };

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this._handleResize());
      this.resizeObserver.observe(this.container);
    }
    window.addEventListener('resize', this._handleResize, { passive: true });
  }

  _setupVisibilityObserver() {
    const targetEl = this.container.closest('.hero-stage') || this.container;
    if (typeof IntersectionObserver !== 'undefined' && targetEl) {
      this.visibilityObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          if (!entry) return;
          this.isInViewport = Boolean(entry.isIntersecting);
          this._syncLoopState();
        },
        { rootMargin: '120px 0px', threshold: 0.01 }
      );
      this.visibilityObserver.observe(targetEl);
    }

    this._handlePageVisibility = () => {
      this.isPageVisible = !document.hidden;
      this._syncLoopState();
    };
    document.addEventListener('visibilitychange', this._handlePageVisibility);
  }

  /**
   * Koordinasi GPU cerdas: jeda otomatis loop render WebGL saat video pengenalan 60fps diputar.
   */
  setPausedByVideo(paused) {
    this.isPausedByVideo = Boolean(paused);
    this._syncLoopState();
  }

  _syncLoopState() {
    if (!this.ready || this.disposed) return;
    const shouldRun = this.isInViewport && this.isPageVisible && !this.isPausedByVideo;
    if (shouldRun && this.rafId === null) {
      if (this.clock) this.clock.getDelta(); // cegah lonjakan dt saat resume dari scroll/tab/video
      this.rafId = window.requestAnimationFrame(this._boundAnimate);
    } else if (!shouldRun && this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  setTheme(uiTheme) {
    this.uiTheme = uiTheme === 'light' ? 'light' : 'dark';
    if (!this.ready) return;

    // Jika baru inisialisasi awal atau panggung sedang di luar layar, langsung selaraskan studio agar tanpa kedipan
    if (!this._hasAnimated || !this.isInViewport) {
      const isLightStudio = this.uiTheme === 'light' && !(this.state.connected && this.state.darkActive);
      this.smooth.lightThemeFactor = isLightStudio ? 1 : 0;
      this.studioFloorMat.color.copy(isLightStudio ? FLOOR_COLORS.lightStudio : FLOOR_COLORS.darkStudio);
      this.shadowFloorMat.opacity = isLightStudio ? 0.15 : 0.36;
      this.contactShadowMat.opacity = isLightStudio ? 0.42 : 0.86;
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
      this.controls.autoRotate = this.userAutoRotate || !this.state.connected;
    }
    return this.userAutoRotate;
  }

  toggleAutoRotate() {
    return this.setAutoRotate(!this.userAutoRotate);
  }

  resetCamera() {
    if (!this.ready) return;
    this.manualCameraLock = false;
    const stateKey = this._getActiveVisualState();
    const goalPos = this._getResponsiveCamPos(stateKey);
    const goalTarget = (CAMERA_PRESETS[stateKey] || CAMERA_PRESETS.safe).target;

    this.cameraResetAnim = {
      startPos: this.camera.position.clone(),
      startTarget: this.controls.target.clone(),
      goalPos,
      goalTarget: goalTarget.clone(),
      progress: 0,
    };
  }

  _animate() {
    if (this.disposed || !this.isInViewport || !this.isPageVisible || this.isPausedByVideo) {
      this.rafId = null;
      return;
    }
    this.rafId = window.requestAnimationFrame(this._boundAnimate);
    this._hasAnimated = true;

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.getElapsedTime();
    const s = this.state;
    const activeState = this._getActiveVisualState();
    const lightPreset = LIGHT_PRESETS[activeState] || LIGHT_PRESETS.safe;
    const camPreset = CAMERA_PRESETS[activeState] || CAMERA_PRESETS.safe;

    // 1. Transisi Kamera Fluid (Reset eksplisit atau Lerping Halus antar kondisi sensor)
    const shouldAutoRotate = !s.connected || this.userAutoRotate;
    this.controls.autoRotate = shouldAutoRotate;
    this.controls.autoRotateSpeed = !s.connected ? 0.56 : 1.05;

    if (this.cameraResetAnim) {
      this.cameraResetAnim.progress = Math.min(1, this.cameraResetAnim.progress + dt * 2.8);
      const ease = 1 - Math.pow(1 - this.cameraResetAnim.progress, 3);
      this.camera.position.lerpVectors(this.cameraResetAnim.startPos, this.cameraResetAnim.goalPos, ease);
      this.controls.target.lerpVectors(this.cameraResetAnim.startTarget, this.cameraResetAnim.goalTarget, ease);
      if (this.cameraResetAnim.progress >= 1) this.cameraResetAnim = null;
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

    // 3. Lerping Pencahayaan Studio Adaptif (Dark Carbon / Light Ceramic / LDR Night)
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
    const offlineMult = THREE.MathUtils.lerp(1.0, 0.86, this.smooth.offlineFactor);

    // Lantai & bayangan menyatu mulus dengan tema terang, gelap karbon, atau mode malam LDR
    this._tempFloorColor.copy(FLOOR_COLORS.darkStudio).lerp(FLOOR_COLORS.lightStudio, lf);
    if (df > 0.005) {
      this._tempFloorColor.lerp(FLOOR_COLORS.nightStudio, df);
    }
    this.studioFloorMat.color.lerp(this._tempFloorColor, lightLerp);
    this.studioFloorMat.roughness = THREE.MathUtils.lerp(
      this.studioFloorMat.roughness,
      THREE.MathUtils.lerp(lightPreset.floorRoughness, 0.62, lf),
      lightLerp
    );
    this.studioFloorMat.metalness = THREE.MathUtils.lerp(
      this.studioFloorMat.metalness,
      THREE.MathUtils.lerp(0.18, 0.02, lf),
      lightLerp
    );
    this.studioFloorMat.clearcoat = THREE.MathUtils.lerp(
      this.studioFloorMat.clearcoat,
      THREE.MathUtils.lerp(0.52, 0.10, lf),
      lightLerp
    );
    this.studioFloorMat.opacity = THREE.MathUtils.lerp(
      this.studioFloorMat.opacity,
      THREE.MathUtils.lerp(0.94, 0.86, lf),
      lightLerp
    );

    this.shadowFloorMat.opacity = THREE.MathUtils.lerp(
      this.shadowFloorMat.opacity,
      THREE.MathUtils.lerp(0.36, 0.14, lf),
      lightLerp
    );
    this.contactShadowMat.opacity = THREE.MathUtils.lerp(
      this.contactShadowMat.opacity,
      THREE.MathUtils.lerp(0.84, 0.38, lf),
      lightLerp
    );

    // Hemisphere sky/ground & key/fill/rim studio lighting
    this._tempHemiSky.copy(HEMI_SKY_COLORS.dark).lerp(HEMI_SKY_COLORS.light, lf);
    this._tempHemiGround.copy(HEMI_GROUND_COLORS.dark).lerp(HEMI_GROUND_COLORS.light, lf);
    this.hemiLight.color.lerp(this._tempHemiSky, lightLerp);
    this.hemiLight.groundColor.lerp(this._tempHemiGround, lightLerp);

    this.keyLight.color.lerp(lightPreset.keyColor, lightLerp);
    this.fillLight.color.lerp(lightPreset.fillColor, lightLerp);
    this.rimLight.color.lerp(lightPreset.rimColor, lightLerp);

    const lightBoostKey = THREE.MathUtils.lerp(1.0, 1.08, lf);
    const lightBoostHemi = THREE.MathUtils.lerp(1.0, 1.42, lf);
    const lightBoostEnv = THREE.MathUtils.lerp(1.0, 1.12, lf);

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
      lightPreset.rimInt * offlineMult,
      lightLerp
    );
    this.hemiLight.intensity = THREE.MathUtils.lerp(
      this.hemiLight.intensity,
      lightPreset.hemiInt * offlineMult * lightBoostHemi,
      lightLerp
    );
    this.scene.environmentIntensity = THREE.MathUtils.lerp(
      this.scene.environmentIntensity,
      lightPreset.envInt * THREE.MathUtils.lerp(1.0, 0.88, this.smooth.offlineFactor) * lightBoostEnv,
      lightLerp
    );
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(
      this.renderer.toneMappingExposure,
      THREE.MathUtils.lerp(1.10, 1.04, lf),
      lightLerp
    );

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
    const targetBounceColor = isCritical ? this._tempCriticalColor : lightPreset.bounceColor;
    const targetBounceInt = (s.connected ? lightPreset.bounceInt : 0.03) * THREE.MathUtils.lerp(1.0, 0.55, lf);

    this.accentBounceLight.color.lerp(targetBounceColor, lightLerp);
    this.accentBounceLight.intensity = THREE.MathUtils.lerp(this.accentBounceLight.intensity, targetBounceInt, lightLerp);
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

      const statusBarHex = s.waterActive
        ? 0xf43f5e
        : s.obstacleActive
        ? 0xf59e0b
        : s.darkActive
        ? 0xfbbf24
        : 0x0ea5e9;
      this.recessedLedMat.emissive.setHex(statusBarHex);
      this.recessedLedMat.emissiveIntensity = 1.25 + pulse * 0.65;
    } else {
      this.heartbeatMat.color.setHex(0x3f3f46);
      this.heartbeatMat.emissiveIntensity = 0.04;
      this.heartbeatLight.intensity = 0;
      this.recessedLedMat.emissiveIntensity = 0.12;
    }

    if (s.connected && s.buzzOn) {
      const blink = Math.sin(elapsed * (s.waterActive ? 20 : 11)) > 0 ? 1.85 : 0.18;
      this.buzzerMat.emissive.setHex(s.waterActive ? 0xf43f5e : 0xf59e0b);
      this.buzzerMat.emissiveIntensity = blink;
    } else {
      this.buzzerMat.emissiveIntensity = 0;
    }

    // 5. Lampu Kubah Kaca LED + Volumetric SpotLight Beam
    const targetLed = s.connected && (s.darkActive || s.ledOn) ? (s.darkActive ? 1.0 : 0.45) : 0;
    this.smooth.ledPower = THREE.MathUtils.lerp(this.smooth.ledPower, targetLed, dt * 5.2);

    const ledWorldPos = this._tempLedWorldPos;
    this.ledOrigin.getWorldPosition(ledWorldPos);
    this.ledSpotLight.position.copy(ledWorldPos);
    this.ledSpotLight.intensity = this.smooth.ledPower * (s.darkActive ? 14.5 : 3.0);
    this.ledCoreMat.emissiveIntensity = this.smooth.ledPower * 4.8;

    this.volumetricCone.position.copy(ledWorldPos);
    this.volumetricCone.lookAt(this.ledSpotTarget.position);
    const beamDist = ledWorldPos.distanceTo(this.ledSpotTarget.position);
    this.volumetricCone.scale.set(1, 1, beamDist / 2.25);
    this.volumetricConeMat.uniforms.uOpacity.value = this.smooth.ledPower * (s.darkActive ? 0.66 : 0.16);
    this.floorLightPoolMat.opacity = this.smooth.ledPower * (s.darkActive ? 0.76 : 0.16);

    // 6. Gelombang Radar Ultrasonik & Bidang Halangan Hologram Dinamis (5–400 cm)
    const radarWorldPos = this._tempRadarWorldPos;
    this.radarOrigin.getWorldPosition(radarWorldPos);

    const isScanning = s.connected && s.uOn;

    // Skala jangkauan visual mengikuti batasJarak aktif (5..400 cm) secara non-linear
    // agar zona dekat tetap presisi dan rentang hingga 4 meter tetap proporsional di frame.
    const thresholdSpanNorm = Math.sqrt(
      (activeThreshold - SENSOR_LIMITS.jarakMin) /
        (SENSOR_LIMITS.jarakMax - SENSOR_LIMITS.jarakMin)
    );
    const nearZ = 0.70;
    const farZ = THREE.MathUtils.lerp(1.65, 2.55, thresholdSpanNorm);
    const relSpan = Math.max(1, activeThreshold - SENSOR_LIMITS.ultrasonicMin);
    const relRatio = THREE.MathUtils.clamp(
      (validJarak - SENSOR_LIMITS.ultrasonicMin) / relSpan,
      0,
      1
    );
    const closeness = 1 - relRatio;
    const scanProximity = isOutOfRange ? 0 : 1 - validJarak / SENSOR_LIMITS.ultrasonicMax;

    const radarSpeed = isObstacle
      ? 1.05 + closeness * 2.55
      : 0.46 + scanProximity * 0.34;
    this.smooth.radarPhase = (this.smooth.radarPhase + dt * radarSpeed) % 1;

    const targetObsZ = isObstacle
      ? THREE.MathUtils.lerp(nearZ, farZ, Math.pow(relRatio, 0.85))
      : THREE.MathUtils.lerp(
          farZ,
          2.85,
          THREE.MathUtils.clamp(
            (validJarak - activeThreshold) / Math.max(1, SENSOR_LIMITS.ultrasonicMax - activeThreshold),
            0,
            1
          )
        );
    this.smooth.obstacleZ = THREE.MathUtils.lerp(this.smooth.obstacleZ, targetObsZ, dt * 6.2);
    this.smooth.obstacleAlpha = THREE.MathUtils.lerp(
      this.smooth.obstacleAlpha,
      isObstacle ? 1 : 0,
      dt * 5.5
    );

    const maxTravel = isObstacle
      ? Math.max(0.32, this.smooth.obstacleZ - radarWorldPos.z - 0.08)
      : THREE.MathUtils.lerp(1.25, 2.38, thresholdSpanNorm);
    const ringGrow = isObstacle
      ? THREE.MathUtils.lerp(2.70, 1.95, closeness)
      : THREE.MathUtils.lerp(1.65, 2.40, thresholdSpanNorm);
    const peakAlpha = isObstacle
      ? THREE.MathUtils.lerp(0.56, 0.90, closeness)
      : THREE.MathUtils.lerp(0.24, 0.34, lf) + scanProximity * 0.14;
    const waveHex = isCritical ? 0xf43f5e : isObstacle ? 0xf59e0b : 0x0ea5e9;

    this.radarWaves.forEach((w) => {
      if (!isScanning) {
        w.mat.opacity = THREE.MathUtils.lerp(w.mat.opacity, 0, dt * 7);
        return;
      }
      const p = (this.smooth.radarPhase + w.offset) % 1;
      w.mesh.position.set(radarWorldPos.x, radarWorldPos.y, radarWorldPos.z + p * maxTravel);
      const scale = 0.48 + p * ringGrow;
      w.mesh.scale.set(scale, scale, 1);
      w.mat.color.setHex(waveHex);
      w.mat.opacity = Math.sin(p * Math.PI) * peakAlpha;
    });

    this.obstacleGroup.position.z = this.smooth.obstacleZ;
    this.obstacleGroup.visible = this.smooth.obstacleAlpha > 0.01;
    const obsHex = isCritical ? 0xf43f5e : 0xf59e0b;
    this.obstacleMat.color.setHex(obsHex);
    this.obstacleMat.emissive.setHex(obsHex);
    this.obstacleEdgeMat.color.setHex(isCritical ? 0xfda4af : 0xfde68a);
    this.obstacleFootMat.color.setHex(obsHex);

    const holoPulse = 0.86 + 0.14 * Math.sin(elapsed * (isCritical ? 12 : 6));
    this.obstacleMat.opacity = this.smooth.obstacleAlpha * THREE.MathUtils.lerp(0.28, 0.36, lf) * holoPulse;
    this.obstacleEdgeMat.opacity = this.smooth.obstacleAlpha * 0.90;
    this.obstacleFootMat.opacity = this.smooth.obstacleAlpha * 0.32;

    // 7. Efek Riak Genangan Air & Probe Warning LED
    const isWater = s.connected && s.waterActive && s.wOn;
    this.smooth.waterAlpha = THREE.MathUtils.lerp(this.smooth.waterAlpha, isWater ? 1 : 0, dt * 5.2);

    const waterStrength = Math.min(1, Math.max(0.35, s.air / 800));
    this.smooth.ripplePhase = (this.smooth.ripplePhase + dt * (0.85 + waterStrength * 1.05)) % 1;

    this.waterPuddleGroup.visible = this.smooth.waterAlpha > 0.01;
    const puddleScale = 0.56 + this.smooth.waterAlpha * (0.46 + waterStrength * 0.34);
    this.puddleDisc.scale.set(puddleScale, puddleScale, 1);
    this.puddleDiscMat.opacity = this.smooth.waterAlpha * THREE.MathUtils.lerp(0.54, 0.62, lf);

    this.waterRipples.forEach((r) => {
      const p = (this.smooth.ripplePhase + r.offset) % 1;
      const scale = 0.65 + p * (4.4 + waterStrength * 1.35);
      r.mesh.scale.set(scale, scale, 1);
      r.mat.opacity = this.smooth.waterAlpha * (1 - p) * 0.84;
    });

    if (isWater) {
      const wBlink = 0.5 + 0.5 * Math.sin(elapsed * 15);
      this.waterLedMat.emissiveIntensity = 0.9 + wBlink * 3.4;
      this.waterPointLight.intensity = 0.8 + wBlink * 2.5;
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
    if (this.rafId !== null) window.cancelAnimationFrame(this.rafId);
    if (this.visibilityObserver) this.visibilityObserver.disconnect();
    if (this._handlePageVisibility) {
      document.removeEventListener('visibilitychange', this._handlePageVisibility);
    }
    if (this.resizeObserver) this.resizeObserver.disconnect();
    if (this._handleResize) window.removeEventListener('resize', this._handleResize);
    if (this.renderer?.domElement && this._handleWheelZoom) {
      this.renderer.domElement.removeEventListener('wheel', this._handleWheelZoom);
    }
    if (this.envRenderTarget) this.envRenderTarget.dispose();
    if (this.controls) this.controls.dispose();
    if (this.renderer) this.renderer.dispose();
  }
}
