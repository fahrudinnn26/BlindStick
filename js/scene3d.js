/**
 * scene3d.js — Photorealistic 3D Product Digital Twin Smart Blind Stick
 * Menggunakan Three.js PBR + PMREMGenerator (RoomEnvironment), 3-Point Studio Lighting,
 * Soft Contact Shadows, Transisi Power-Up, dan Animasi Sensor Real-Time.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// Framing kamera telephoto 36 deg agar seluruh tongkat (y: 0..2.48) tampil utuh di bawah Dynamic Island
const DEFAULT_CAMERA_POS = new THREE.Vector3(2.85, 2.02, 4.5);
const DEFAULT_TARGET = new THREE.Vector3(0, 1.32, 0.22);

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
 * Tekstur mesh akustik halus pada kedua mata transducer HC-SR04
 */
function createTransducerMeshTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#181C24';
  ctx.fillRect(0, 0, 128, 128);

  // Pola kisi mikro logam transduser ultrasonik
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

  // Cincin konsentris halus di tengah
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

  // Header komponen atas
  ctx.fillStyle = '#6B1414';
  ctx.fillRect(8, 8, 112, 48);

  // Pad pin emas (+, -, S)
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

  // Garis konduktor emas paralel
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
 * Tekstur contact shadow lembut di bawah ujung karet tongkat
 */
function createContactShadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createRadialGradient(128, 128, 6, 128, 128, 120);
  grad.addColorStop(0.0, 'rgba(0, 0, 0, 0.36)');
  grad.addColorStop(0.35, 'rgba(0, 0, 0, 0.14)');
  grad.addColorStop(0.7, 'rgba(0, 0, 0, 0.04)');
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
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.12)');
  grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.34)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.08)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  for (let y = 0; y < 256; y += 8) {
    ctx.fillRect(0, y, 256, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Tekstur gradien alpha untuk kerucut sorotan cahaya volumetrik LED
 */
function createVolumetricBeamTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, 'rgba(255, 251, 224, 0.94)');
  grad.addColorStop(0.22, 'rgba(254, 243, 180, 0.52)');
  grad.addColorStop(0.68, 'rgba(253, 224, 102, 0.15)');
  grad.addColorStop(1.0, 'rgba(253, 224, 102, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 256);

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

  const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 124);
  grad.addColorStop(0.0, 'rgba(255, 251, 224, 0.88)');
  grad.addColorStop(0.45, 'rgba(253, 230, 138, 0.34)');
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
  constructor(containerEl) {
    this.container = containerEl;
    this.ready = false;
    this.disposed = false;

    this.uiTheme = 'light';
    this.userAutoRotate = false;
    this.cameraResetAnim = null;

    // Animasi power-up saat baru terhubung (0..1, null = selesai/idle)
    this.powerUpProgress = null;
    this.wasConnected = false;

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
      offlineFactor: 1,
      obstacleAlpha: 0,
      obstacleZ: 1.75,
      waterAlpha: 0,
      ledPower: 0,
      radarPhase: 0,
      ripplePhase: 0,
    };

    this._init();
  }

  _init() {
    if (!this.container) return;

    try {
      const width = Math.max(this.container.clientWidth || 960, 240);
      const height = Math.max(this.container.clientHeight || 480, 240);

      this.scene = new THREE.Scene();

      // Lensa telephoto 36 deg (perspektif produk flagship tanpa distorsi sudut lebar)
      this.camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 40);
      this.camera.position.copy(DEFAULT_CAMERA_POS);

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
      this.renderer.toneMappingExposure = 1.08;

      this.container.innerHTML = '';
      this.container.appendChild(this.renderer.domElement);

      // PMREM Studio HDR Environment Map untuk refleksi PBR asli pada logam & kaca
      const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
      this.envRenderTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
      this.scene.environment = this.envRenderTarget.texture;
      this.scene.environmentIntensity = 0.85;
      pmremGenerator.dispose();

      // OrbitControls 360 derajat halus (nonaktifkan wheel zoom default agar scroll halaman mulus)
      this.controls = new OrbitControls(this.camera, this.renderer.domElement);
      this.controls.target.copy(DEFAULT_TARGET);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.06;
      this.controls.enablePan = false;
      this.controls.enableZoom = false;
      this.controls.maxPolarAngle = Math.PI / 2 - 0.025;
      this.controls.minPolarAngle = 0.14;
      this.controls.minDistance = 2.4;
      this.controls.maxDistance = 7.2;
      this.controls.autoRotate = true;
      this.controls.autoRotateSpeed = 0.65;

      // Izinkan zoom presisi saat menahan Ctrl/Cmd + Scroll (tanpa mengganggu scroll halaman biasa)
      this._handleWheelZoom = (e) => {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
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
        this.cameraResetAnim = null;
      });

      this._buildStudioLighting();
      this._buildStudioFloor();
      this._buildSmartBlindStick();
      this._buildReactiveEffects();

      this.clock = new THREE.Clock();
      this._setupResizeObserver();

      this.ready = true;
      this._animate();
    } catch (err) {
      this.ready = false;
      this.container.innerHTML = `
        <div class="stage-fallback">
          <div>
            <strong>Pratinjau 3D WebGL tidak tersedia di perangkat ini.</strong><br/>
            <span>${err?.message || 'Konteks grafis 3D tidak dapat diinisialisasi.'}</span>
          </div>
        </div>`;
    }
  }

  _buildStudioLighting() {
    // 3-Point Soft Studio Lighting
    this.hemiLight = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 0.72);
    this.scene.add(this.hemiLight);

    // Key Light (hangat lembut + bayangan halus)
    this.keyLight = new THREE.DirectionalLight(0xfffcf7, 1.85);
    this.keyLight.position.set(3.4, 5.4, 3.6);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 0.5;
    this.keyLight.shadow.camera.far = 14;
    const d = 3.2;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.radius = 4;
    this.scene.add(this.keyLight);

    // Cool Studio Fill Light
    this.fillLight = new THREE.DirectionalLight(0xdbeafe, 0.72);
    this.fillLight.position.set(-3.6, 2.6, 1.8);
    this.scene.add(this.fillLight);

    // Rim / Edge Light untuk siluet titanium tajam
    this.rimLight = new THREE.DirectionalLight(0xffffff, 0.95);
    this.rimLight.position.set(-1.6, 3.8, -3.4);
    this.scene.add(this.rimLight);
  }

  _buildStudioFloor() {
    // Lantai bayangan transparan (menyatu seamless dengan latar studio halaman)
    this.shadowFloorMat = new THREE.ShadowMaterial({ opacity: 0.16 });
    const shadowFloor = new THREE.Mesh(new THREE.CircleGeometry(7, 64), this.shadowFloorMat);
    shadowFloor.rotation.x = -Math.PI / 2;
    shadowFloor.receiveShadow = true;
    this.scene.add(shadowFloor);

    // Lantai matte khusus Mode Malam agar SpotLight LED memantul realistis di permukaan
    this.nightFloorMat = new THREE.MeshStandardMaterial({
      color: 0x0b0d14,
      roughness: 0.76,
      metalness: 0.12,
      transparent: true,
      opacity: 0,
    });
    const nightFloor = new THREE.Mesh(new THREE.CircleGeometry(6.5, 64), this.nightFloorMat);
    nightFloor.rotation.x = -Math.PI / 2;
    nightFloor.position.y = -0.002;
    nightFloor.receiveShadow = true;
    this.scene.add(nightFloor);

    // Soft contact shadow tepat di bawah ujung karet tongkat
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.05), this.contactShadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.set(0, 0.002, 0.02);
    this.scene.add(contactShadow);
  }

  _buildSmartBlindStick() {
    this.stickGroup = new THREE.Group();
    this.scene.add(this.stickGroup);

    // Kemiringan ergonomis halus (~9.5 derajat) dengan ujung menyentuh (0,0,0)
    this.stickPivot = new THREE.Group();
    this.stickPivot.rotation.x = -0.165;
    this.stickGroup.add(this.stickPivot);

    const brushedTex = createBrushedMetalTexture();

    // Material PBR kelas hardware flagship
    const titaniumShaftMat = new THREE.MeshPhysicalMaterial({
      color: 0xe6e8ec,
      metalness: 0.86,
      roughness: 0.25,
      clearcoat: 0.34,
      clearcoatRoughness: 0.18,
      bumpMap: brushedTex,
      bumpScale: 0.0018,
    });

    const crimsonAnodizedMat = new THREE.MeshPhysicalMaterial({
      color: 0xc92a2a,
      metalness: 0.72,
      roughness: 0.24,
      clearcoat: 0.55,
      clearcoatRoughness: 0.15,
    });

    const chromeAccentMat = new THREE.MeshPhysicalMaterial({
      color: 0xf1f5f9,
      metalness: 0.94,
      roughness: 0.14,
      clearcoat: 0.4,
    });

    const siliconeGripMat = new THREE.MeshPhysicalMaterial({
      color: 0x1d1d1f,
      roughness: 0.86,
      metalness: 0.04,
      sheen: 0.28,
      sheenColor: new THREE.Color(0x4a4a4f),
    });

    const polycarbonateMat = new THREE.MeshPhysicalMaterial({
      color: 0x1c1c1f,
      roughness: 0.42,
      metalness: 0.16,
      clearcoat: 0.22,
      clearcoatRoughness: 0.3,
    });

    const pcbBlueMat = new THREE.MeshPhysicalMaterial({
      color: 0x1a3f8f,
      roughness: 0.34,
      metalness: 0.22,
      clearcoat: 0.45,
    });

    // 1. Ujung Karet Anti-Selip Berkontur (LatheGeometry) menyentuh y = 0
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

    // 4. Gagang Ergonomis Matte Silicone (LatheGeometry berkontur lembut)
    const gripCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.035, 0.055, 32),
      chromeAccentMat
    );
    gripCollar.position.y = 1.99;
    gripCollar.castShadow = true;
    this.stickPivot.add(gripCollar);

    // Cincin LED Status Heartbeat Terbenam di Leher Gagang
    this.heartbeatMat = new THREE.MeshStandardMaterial({
      color: 0x3a3a3c,
      emissive: 0x30d158,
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

    this.heartbeatLight = new THREE.PointLight(0x30d158, 0, 1.0);
    this.heartbeatLight.position.set(0, 2.02, 0.09);
    this.stickPivot.add(this.heartbeatLight);

    // Profil gagang ergonomis berkontur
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

    // Alur cincin pegangan lembut
    for (let i = 0; i < 5; i++) {
      const groove = new THREE.Mesh(
        new THREE.TorusGeometry(0.0515, 0.0032, 10, 32),
        chromeAccentMat
      );
      groove.rotation.x = Math.PI / 2;
      groove.position.y = 2.09 + i * 0.068;
      this.stickPivot.add(groove);
    }

    // Tutup pommel aluminum & tali pergelangan (wrist strap)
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
      emissive: 0xff3b30,
      emissiveIntensity: 0,
      roughness: 0.2,
    });
    const waterLed = new THREE.Mesh(new THREE.SphereGeometry(0.013, 14, 14), this.waterLedMat);
    waterLed.position.set(0, 0.072, 0.013);
    waterModule.add(waterLed);

    this.waterPointLight = new THREE.PointLight(0xff3b30, 0, 1.6);
    this.waterPointLight.position.set(0, 0.04, 0.13);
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

    // Kristal osilator krom
    const crystal = new THREE.Mesh(
      createRoundedBoxGeometry(0.062, 0.022, 0.018, 0.008, 0.003),
      chromeAccentMat
    );
    crystal.position.set(0, 0.045, 0.018);
    this.ultrasonicMount.add(crystal);

    // Dua tabung transduser logam bertekstur mesh akustik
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

    // Jendela status terbenam (recessed glossy display strip)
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

    // Indikator garis status di dalam jendela terbenam
    this.recessedLedMat = new THREE.MeshStandardMaterial({
      color: 0x2c2c2e,
      emissive: 0x2997ff,
      emissiveIntensity: 0,
      roughness: 0.2,
    });
    const recessedBar = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.01, 0.006), this.recessedLedMat);
    recessedBar.position.set(0, 0.105, 0.06);
    controlModule.add(recessedBar);

    // Tombol fisik mini di sisi kanan modul kontrol
    const sideBtn = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, 0.022, 20),
      chromeAccentMat
    );
    sideBtn.rotation.z = Math.PI / 2;
    sideBtn.position.set(0.088, 0.045, 0.0);
    controlModule.add(sideBtn);

    // Indikator Buzzer akustik di sisi kiri modul
    this.buzzerMat = new THREE.MeshStandardMaterial({
      color: 0x161618,
      emissive: 0xff9f0a,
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

    // Sensor Cahaya LDR terbenam dengan bezel presisi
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

    // Modul Lampu LED Kubah Kaca Transparan (Glass Dome + Internal Reflector + SMD Emitter)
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

    // Inti SMD LED di dalam kubah kaca
    this.ledCoreMat = new THREE.MeshStandardMaterial({
      color: 0xfffbeb,
      emissive: 0xfef08a,
      emissiveIntensity: 0,
      roughness: 0.15,
    });
    const ledCore = new THREE.Mesh(new THREE.SphereGeometry(0.018, 16, 16), this.ledCoreMat);
    ledCore.position.z = 0.012;
    this.ledHeadGroup.add(ledCore);

    // Lensa kubah kaca transparan PBR (MeshPhysicalMaterial transmission)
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

    // SpotLight & Volumetric Beam Cone untuk sorotan malam hari
    this.ledSpotLight = new THREE.SpotLight(0xfff4cc, 0, 6.8, Math.PI / 5.0, 0.65, 1.25);
    this.ledSpotLight.castShadow = true;
    this.ledSpotLight.shadow.mapSize.set(512, 512);
    this.scene.add(this.ledSpotLight);

    this.ledSpotTarget = new THREE.Object3D();
    this.ledSpotTarget.position.set(0, 0, 1.42);
    this.scene.add(this.ledSpotTarget);
    this.ledSpotLight.target = this.ledSpotTarget;

    this.ledOrigin = new THREE.Object3D();
    this.ledOrigin.position.set(0, 0, 0.044);
    this.ledHeadGroup.add(this.ledOrigin);

    const coneHeight = 2.2;
    const coneGeo = new THREE.ConeGeometry(0.86, coneHeight, 40, 1, true);
    coneGeo.translate(0, -coneHeight / 2, 0);
    coneGeo.rotateX(-Math.PI / 2);

    this.volumetricConeMat = new THREE.MeshBasicMaterial({
      map: createVolumetricBeamTexture(),
      color: 0xfef3c7,
      transparent: true,
      opacity: 0,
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
    this.floorLightPool = new THREE.Mesh(new THREE.CircleGeometry(1.12, 40), this.floorLightPoolMat);
    this.floorLightPool.rotation.x = -Math.PI / 2;
    this.floorLightPool.position.set(0, 0.006, 1.42);
    this.scene.add(this.floorLightPool);

    // 8. Cincin Energi Power-Up (mengalir sepanjang batang saat baru terhubung)
    this.powerUpMat = new THREE.MeshBasicMaterial({
      color: 0x2997ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.powerUpRing = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.011, 14, 36), this.powerUpMat);
    this.powerUpRing.rotation.x = Math.PI / 2;
    this.powerUpRing.position.y = 0.1;
    this.stickPivot.add(this.powerUpRing);

    this.powerUpLight = new THREE.PointLight(0x2997ff, 0, 1.6);
    this.powerUpLight.position.set(0, 0.1, 0.12);
    this.stickPivot.add(this.powerUpLight);
  }

  _buildReactiveEffects() {
    // 1. Gelombang Radar Ultrasonik
    this.radarWaves = [];
    for (let i = 0; i < 4; i++) {
      const geo = new THREE.RingGeometry(0.11, 0.138, 40);
      const mat = new THREE.MeshBasicMaterial({
        color: 0x2997ff,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(geo, mat);
      this.scene.add(ring);
      this.radarWaves.push({ mesh: ring, mat, offset: i / 4 });
    }

    // 2. Bidang Halangan Hologram Halus di Depan Tongkat
    this.obstacleGroup = new THREE.Group();
    this.obstacleGroup.position.set(0, 0, 1.75);
    this.scene.add(this.obstacleGroup);

    const obsGeo = new THREE.BoxGeometry(0.84, 1.12, 0.12);
    this.obstacleMat = new THREE.MeshStandardMaterial({
      map: createHologramBarrierTexture(),
      color: 0xff9500,
      emissive: 0xff9500,
      emissiveIntensity: 0.4,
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
      color: 0xffb340,
      transparent: true,
      opacity: 0,
    });
    const obsEdges = new THREE.LineSegments(edgeGeo, this.obstacleEdgeMat);
    obsEdges.position.y = 0.58;
    this.obstacleGroup.add(obsEdges);

    // Proyeksi garis lantai di bawah hologram halangan
    const footGeo = new THREE.PlaneGeometry(0.92, 0.28);
    this.obstacleFootMat = new THREE.MeshBasicMaterial({
      color: 0xff9500,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const footPlane = new THREE.Mesh(footGeo, this.obstacleFootMat);
    footPlane.rotation.x = -Math.PI / 2;
    footPlane.position.y = 0.009;
    this.obstacleGroup.add(footPlane);

    // 3. Riak Air Berkilau di Lantai Bawah Ujung Tongkat
    this.waterPuddleGroup = new THREE.Group();
    this.waterPuddleGroup.position.set(0, 0.008, 0.04);
    this.scene.add(this.waterPuddleGroup);

    this.puddleDiscMat = new THREE.MeshPhysicalMaterial({
      color: 0x0ea5e9,
      emissive: 0x0284c7,
      emissiveIntensity: 0.28,
      transparent: true,
      opacity: 0,
      roughness: 0.08,
      metalness: 0.25,
      clearcoat: 1.0,
      depthWrite: false,
    });
    this.puddleDisc = new THREE.Mesh(new THREE.CircleGeometry(0.7, 48), this.puddleDiscMat);
    this.puddleDisc.rotation.x = -Math.PI / 2;
    this.waterPuddleGroup.add(this.puddleDisc);

    this.waterRipples = [];
    for (let i = 0; i < 4; i++) {
      const rippleGeo = new THREE.RingGeometry(0.14, 0.168, 52);
      const isAlert = i % 2 === 1;
      const rippleMat = new THREE.MeshBasicMaterial({
        color: isAlert ? 0xff3b30 : 0x38bdf8,
        transparent: true,
        opacity: 0,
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
      this.renderer.setSize(width, height, false);
    };

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this._handleResize());
      this.resizeObserver.observe(this.container);
    }
    window.addEventListener('resize', this._handleResize);
  }

  setTheme(uiTheme) {
    this.uiTheme = uiTheme === 'dark' ? 'dark' : 'light';
    if (!this.ready) return;
    this.shadowFloorMat.opacity = this.uiTheme === 'dark' ? 0.34 : 0.15;
    this.contactShadowMat.opacity = this.uiTheme === 'dark' ? 0.65 : 0.85;
  }

  /**
   * Memicu animasi Power-Up cincin cahaya energi mengalir sepanjang tongkat
   */
  triggerPowerUp() {
    this.powerUpProgress = 0;
  }

  updateState(nextState) {
    const prevConnected = this.state.connected;
    Object.assign(this.state, nextState);

    // Deteksi transisi Offline -> Online untuk memicu animasi power-up elegan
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
    this.cameraResetAnim = {
      startPos: this.camera.position.clone(),
      startTarget: this.controls.target.clone(),
      progress: 0,
    };
  }

  _animate() {
    if (this.disposed) return;
    this.rafId = window.requestAnimationFrame(() => this._animate());

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.getElapsedTime();
    const s = this.state;

    // 1. Animasi Reset Kamera Mulus
    if (this.cameraResetAnim) {
      this.cameraResetAnim.progress = Math.min(1, this.cameraResetAnim.progress + dt * 3.0);
      const ease = 1 - Math.pow(1 - this.cameraResetAnim.progress, 3);
      this.camera.position.lerpVectors(this.cameraResetAnim.startPos, DEFAULT_CAMERA_POS, ease);
      this.controls.target.lerpVectors(this.cameraResetAnim.startTarget, DEFAULT_TARGET, ease);
      if (this.cameraResetAnim.progress >= 1) this.cameraResetAnim = null;
    }

    // 2. OrbitControls Auto-Rotate
    this.controls.autoRotate = !s.connected || this.userAutoRotate;
    this.controls.autoRotateSpeed = !s.connected ? 0.62 : 1.15;
    this.controls.update();

    // 3. Animasi Power-Up Cincin Energi saat Baru Terhubung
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
        this.powerUpMat.opacity = glowEnv * 0.92;
        this.powerUpLight.intensity = glowEnv * 2.6;
      }
    }

    // 4. Pencahayaan Studio PBR (Standby vs Online vs Night Mode Dramatis)
    const targetOffline = s.connected ? 0 : 1;
    const targetDark = s.connected && s.darkActive ? 1 : 0;
    this.smooth.offlineFactor = THREE.MathUtils.lerp(this.smooth.offlineFactor, targetOffline, dt * 4.2);
    this.smooth.darkFactor = THREE.MathUtils.lerp(this.smooth.darkFactor, targetDark, dt * 3.5);

    const isDarkUI = this.uiTheme === 'dark';
    const baseEnv = isDarkUI ? 0.78 : 0.92;
    const offlineDim = THREE.MathUtils.lerp(1.0, 0.58, this.smooth.offlineFactor);
    const nightDim = THREE.MathUtils.lerp(1.0, 0.09, this.smooth.darkFactor);
    const lightingFactor = offlineDim * nightDim;

    this.scene.environmentIntensity = baseEnv * THREE.MathUtils.lerp(1.0, 0.12, this.smooth.darkFactor) * THREE.MathUtils.lerp(1.0, 0.72, this.smooth.offlineFactor);
    this.hemiLight.intensity = 0.72 * lightingFactor;
    this.keyLight.intensity = 1.85 * lightingFactor;
    this.fillLight.intensity = 0.72 * lightingFactor;
    this.rimLight.intensity = 0.95 * THREE.MathUtils.lerp(1.0, 0.25, this.smooth.darkFactor);
    this.nightFloorMat.opacity = this.smooth.darkFactor * 0.92;

    // 5. LED Heartbeat Gagang & Recessed Status Bar
    if (s.connected) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 3.8);
      this.heartbeatMat.color.setHex(0x30d158);
      this.heartbeatMat.emissive.setHex(0x30d158);
      this.heartbeatMat.emissiveIntensity = 0.65 + pulse * 1.7;
      this.heartbeatLight.intensity = 0.2 + pulse * 0.55;

      const statusBarHex = s.waterActive
        ? 0xff453a
        : s.obstacleActive
        ? 0xff9f0a
        : s.darkActive
        ? 0x9e9cff
        : 0x2997ff;
      this.recessedLedMat.emissive.setHex(statusBarHex);
      this.recessedLedMat.emissiveIntensity = 1.2 + pulse * 0.6;
    } else {
      this.heartbeatMat.color.setHex(0x3a3a3c);
      this.heartbeatMat.emissiveIntensity = 0.02;
      this.heartbeatLight.intensity = 0;
      this.recessedLedMat.emissiveIntensity = 0.08;
    }

    if (s.connected && s.buzzOn) {
      const blink = Math.sin(elapsed * (s.waterActive ? 20 : 11)) > 0 ? 1.8 : 0.15;
      this.buzzerMat.emissive.setHex(s.waterActive ? 0xff453a : 0xff9f0a);
      this.buzzerMat.emissiveIntensity = blink;
    } else {
      this.buzzerMat.emissiveIntensity = 0;
    }

    // 6. Lampu Kubah Kaca LED + Volumetric SpotLight Beam
    const targetLed = s.connected && (s.darkActive || s.ledOn) ? (s.darkActive ? 1.0 : 0.45) : 0;
    this.smooth.ledPower = THREE.MathUtils.lerp(this.smooth.ledPower, targetLed, dt * 5.5);

    const ledWorldPos = new THREE.Vector3();
    this.ledOrigin.getWorldPosition(ledWorldPos);
    this.ledSpotLight.position.copy(ledWorldPos);
    this.ledSpotLight.intensity = this.smooth.ledPower * (s.darkActive ? 11.5 : 3.0);
    this.ledCoreMat.emissiveIntensity = this.smooth.ledPower * 4.5;

    this.volumetricCone.position.copy(ledWorldPos);
    this.volumetricCone.lookAt(this.ledSpotTarget.position);
    const beamDist = ledWorldPos.distanceTo(this.ledSpotTarget.position);
    this.volumetricCone.scale.set(1, 1, beamDist / 2.2);
    this.volumetricConeMat.opacity = this.smooth.ledPower * (s.darkActive ? 0.42 : 0.1);
    this.floorLightPoolMat.opacity = this.smooth.ledPower * (s.darkActive ? 0.68 : 0.14);

    // 7. Gelombang Radar Ultrasonik & Bidang Halangan Hologram Proporsional
    const radarWorldPos = new THREE.Vector3();
    this.radarOrigin.getWorldPosition(radarWorldPos);

    const isObstacle = s.connected && s.obstacleActive && s.uOn;
    const isCritical = isObstacle && s.jarak < s.batasJarak * 0.5;
    const isScanning = s.connected && s.uOn;

    let radarSpeed = 0.48;
    if (isObstacle) {
      const closeness = 1 - Math.min(1, Math.max(0, s.jarak / Math.max(s.batasJarak, 10)));
      radarSpeed = 1.2 + closeness * 2.4;
    }
    this.smooth.radarPhase = (this.smooth.radarPhase + dt * radarSpeed) % 1;

    const clampedJarak = Math.max(2, Math.min(s.batasJarak, s.jarak));
    const ratio = (clampedJarak - 2) / Math.max(1, s.batasJarak - 2);
    const targetObsZ = 0.58 + ratio * 1.56;
    this.smooth.obstacleZ = THREE.MathUtils.lerp(this.smooth.obstacleZ, targetObsZ, dt * 6.5);
    this.smooth.obstacleAlpha = THREE.MathUtils.lerp(
      this.smooth.obstacleAlpha,
      isObstacle ? 1 : 0,
      dt * 5.8
    );

    const maxTravel = isObstacle
      ? Math.max(0.35, this.smooth.obstacleZ - radarWorldPos.z - 0.08)
      : 1.5;
    const waveHex = isCritical ? 0xff3b30 : isObstacle ? 0xff9500 : 0x2997ff;

    this.radarWaves.forEach((w) => {
      if (!isScanning) {
        w.mat.opacity = THREE.MathUtils.lerp(w.mat.opacity, 0, dt * 7);
        return;
      }
      const p = (this.smooth.radarPhase + w.offset) % 1;
      w.mesh.position.set(radarWorldPos.x, radarWorldPos.y, radarWorldPos.z + p * maxTravel);
      const scale = 0.5 + p * (isObstacle ? 2.45 : 1.85);
      w.mesh.scale.set(scale, scale, 1);
      w.mat.color.setHex(waveHex);

      const peakAlpha = isObstacle ? 0.78 : 0.24;
      w.mat.opacity = Math.sin(p * Math.PI) * peakAlpha;
    });

    this.obstacleGroup.position.z = this.smooth.obstacleZ;
    this.obstacleGroup.visible = this.smooth.obstacleAlpha > 0.01;
    const obsHex = isCritical ? 0xff3b30 : 0xff9500;
    this.obstacleMat.color.setHex(obsHex);
    this.obstacleMat.emissive.setHex(obsHex);
    this.obstacleEdgeMat.color.setHex(isCritical ? 0xff8a80 : 0xffcc66);
    this.obstacleFootMat.color.setHex(obsHex);

    const holoPulse = 0.86 + 0.14 * Math.sin(elapsed * (isCritical ? 12 : 6));
    this.obstacleMat.opacity = this.smooth.obstacleAlpha * 0.28 * holoPulse;
    this.obstacleEdgeMat.opacity = this.smooth.obstacleAlpha * 0.88;
    this.obstacleFootMat.opacity = this.smooth.obstacleAlpha * 0.26;

    // 8. Efek Riak Genangan Air & Probe Warning LED
    const isWater = s.connected && s.waterActive && s.wOn;
    this.smooth.waterAlpha = THREE.MathUtils.lerp(this.smooth.waterAlpha, isWater ? 1 : 0, dt * 5.2);

    const waterStrength = Math.min(1, Math.max(0.35, s.air / 800));
    this.smooth.ripplePhase = (this.smooth.ripplePhase + dt * (0.85 + waterStrength * 1.05)) % 1;

    this.waterPuddleGroup.visible = this.smooth.waterAlpha > 0.01;
    const puddleScale = 0.55 + this.smooth.waterAlpha * (0.45 + waterStrength * 0.32);
    this.puddleDisc.scale.set(puddleScale, puddleScale, 1);
    this.puddleDiscMat.opacity = this.smooth.waterAlpha * 0.48;

    this.waterRipples.forEach((r) => {
      const p = (this.smooth.ripplePhase + r.offset) % 1;
      const scale = 0.65 + p * (4.3 + waterStrength * 1.3);
      r.mesh.scale.set(scale, scale, 1);
      r.mat.opacity = this.smooth.waterAlpha * (1 - p) * 0.82;
    });

    if (isWater) {
      const wBlink = 0.5 + 0.5 * Math.sin(elapsed * 15);
      this.waterLedMat.emissiveIntensity = 0.9 + wBlink * 3.4;
      this.waterPointLight.intensity = 0.7 + wBlink * 2.3;
    } else {
      this.waterLedMat.emissiveIntensity = 0;
      this.waterPointLight.intensity = 0;
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    if (this.rafId) window.cancelAnimationFrame(this.rafId);
    if (this.resizeObserver) this.resizeObserver.disconnect();
    window.removeEventListener('resize', this._handleResize);
    if (this.renderer?.domElement && this._handleWheelZoom) {
      this.renderer.domElement.removeEventListener('wheel', this._handleWheelZoom);
    }
    if (this.envRenderTarget) this.envRenderTarget.dispose();
    if (this.controls) this.controls.dispose();
    if (this.renderer) this.renderer.dispose();
  }
}
