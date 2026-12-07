/**
 * motion.js — Fluid Motion, Liquid Glass Cursor Sheen, Magnetic Micro-Interactions,
 * Navbar Sliding Pill Scroll-Spy, Scroll-Reveal, Smooth Number Animator & Dynamic Island Morphing
 * Menghormati prefers-reduced-motion secara penuh.
 */

export function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Transisi tema Dark <-> Light yang halus tanpa kedipan kasar.
 */
let themeTransitionTimer = null;
export function triggerThemeTransition(durationMs = 360) {
  if (prefersReducedMotion()) return;
  const root = document.documentElement;
  root.classList.add('theme-transitioning');
  if (themeTransitionTimer) window.clearTimeout(themeTransitionTimer);
  themeTransitionTimer = window.setTimeout(() => {
    root.classList.remove('theme-transitioning');
    themeTransitionTimer = null;
  }, durationMs);
}

/**
 * Lepas will-change pada elemen Hero begitu animasi masuk selesai agar hemat VRAM GPU.
 */
export function initHeroChoreoCleanup() {
  document.querySelectorAll('.hero-choreo').forEach((node) => {
    node.addEventListener(
      'animationend',
      () => node.classList.add('choreo-done'),
      { once: true }
    );
  });
}

/**
 * Helper cache DOMRect per elemen: hanya baca getBoundingClientRect() saat pointerenter
 * (atau sekali jika scroll/resize terjadi ketika kursor sedang berada di atas elemen).
 * Nol listener global saat kursor tidak berada di atas kartu.
 */
function createLazyRectCache(node) {
  let cachedRect = null;
  let dirty = true;
  let listenersActive = false;

  const markDirty = () => {
    dirty = true;
  };

  const attach = () => {
    if (listenersActive) return;
    listenersActive = true;
    window.addEventListener('scroll', markDirty, { passive: true });
    window.addEventListener('resize', markDirty, { passive: true });
  };

  const detach = () => {
    if (!listenersActive) return;
    listenersActive = false;
    window.removeEventListener('scroll', markDirty);
    window.removeEventListener('resize', markDirty);
    cachedRect = null;
    dirty = true;
  };

  return {
    prime() {
      attach();
      cachedRect = node.getBoundingClientRect();
      dirty = false;
      return cachedRect;
    },
    read() {
      if (!cachedRect || dirty) {
        cachedRect = node.getBoundingClientRect();
        dirty = false;
      }
      return cachedRect;
    },
    release() {
      detach();
    },
  };
}

/**
 * Interactive Liquid Glass Sheen: mengikuti posisi kursor (--mx, --my)
 * Dibatasi lock requestAnimationFrame + cache rect saat pointerenter (nol reflow per piksel).
 * Idempotent (aman dipanggil ulang setelah kartu dinamis dirender).
 */
export function initGlassSheen(selector = '[data-glass-sheen]') {
  if (prefersReducedMotion()) return;

  const nodes = document.querySelectorAll(selector);
  nodes.forEach((node) => {
    if (node.dataset.sheenBound === '1') return;
    node.dataset.sheenBound = '1';

    const rectCache = createLazyRectCache(node);
    let rafId = null;
    let nextX = 0;
    let nextY = 0;

    const flush = () => {
      rafId = null;
      node.style.setProperty('--mx', `${nextX.toFixed(1)}px`);
      node.style.setProperty('--my', `${nextY.toFixed(1)}px`);
    };

    node.addEventListener(
      'pointerenter',
      (e) => {
        if (e.pointerType === 'touch') return;
        const rect = rectCache.prime();
        nextX = e.clientX - rect.left;
        nextY = e.clientY - rect.top;
        if (rafId === null) {
          rafId = window.requestAnimationFrame(flush);
        }
      },
      { passive: true }
    );

    node.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType === 'touch') return;
        const rect = rectCache.read();
        nextX = e.clientX - rect.left;
        nextY = e.clientY - rect.top;
        if (rafId === null) {
          rafId = window.requestAnimationFrame(flush);
        }
      },
      { passive: true }
    );

    const onLeave = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      rectCache.release();
    };

    node.addEventListener('pointerleave', onLeave, { passive: true });
    node.addEventListener('pointercancel', onLeave, { passive: true });
  });
}

/**
 * Magnetic / Spring Micro-Interaction halus pada tombol pil (max ±3.5px).
 * Menggunakan cache rect pointerenter + lock requestAnimationFrame.
 */
export function initMagneticButtons(selector = '.btn-pill, .btn-nav-connect') {
  if (prefersReducedMotion()) return;

  const nodes = document.querySelectorAll(selector);
  nodes.forEach((node) => {
    if (node.dataset.magneticBound === '1') return;
    node.dataset.magneticBound = '1';

    const maxPull = node.classList.contains('btn-nav-connect') ? 2.5 : 3.5;
    const rectCache = createLazyRectCache(node);
    let rafId = null;
    let magX = 0;
    let magY = 0;

    const flush = () => {
      rafId = null;
      node.style.setProperty('--mag-x', `${magX.toFixed(2)}px`);
      node.style.setProperty('--mag-y', `${magY.toFixed(2)}px`);
    };

    node.addEventListener(
      'pointerenter',
      (e) => {
        if (e.pointerType === 'touch') return;
        rectCache.prime();
      },
      { passive: true }
    );

    node.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType === 'touch') return;
        const rect = rectCache.read();
        if (!rect.width || !rect.height) return;
        const relX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
        const relY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
        magX = relX * maxPull;
        magY = relY * maxPull;
        if (rafId === null) {
          rafId = window.requestAnimationFrame(flush);
        }
      },
      { passive: true }
    );

    const reset = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      rectCache.release();
      node.style.setProperty('--mag-x', '0px');
      node.style.setProperty('--mag-y', '0px');
    };

    node.addEventListener('pointerleave', reset, { passive: true });
    node.addEventListener('pointercancel', reset, { passive: true });
  });
}

/**
 * Smooth Staggered Scroll-Reveal sekali jalan berbasis IntersectionObserver
 * untuk kartu sensor, grafik/hub, dan 6 kartu Tim Kami.
 */
export function initScrollReveal() {
  const targets = document.querySelectorAll('.reveal');
  if (!targets.length) return;

  const settleCards = (node) => {
    node.querySelectorAll('.sensor-bento, .bento-card, .video-showcase-card, .team-card').forEach((card) => {
      card.classList.add('reveal-settled');
    });
  };

  const revealNow = (node) => {
    node.classList.add('is-visible');
    window.setTimeout(() => settleCards(node), 820);
  };

  if (prefersReducedMotion() || !('IntersectionObserver' in window)) {
    targets.forEach((node) => {
      node.classList.add('is-visible');
      settleCards(node);
    });
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          revealNow(entry.target);
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.01, rootMargin: '0px 0px 60px 0px' }
  );

  targets.forEach((node) => observer.observe(node));
}

/**
 * Transisi kedalaman optik Navbar berbasis IntersectionObserver murni (nol event scroll).
 */
export function initNavbarScroll(navEl) {
  if (!navEl) return;

  if (!('IntersectionObserver' in window)) {
    navEl.classList.add('is-scrolled');
    return;
  }

  let sentinel = document.getElementById('navScrollSentinel');
  if (!sentinel) {
    sentinel = document.createElement('div');
    sentinel.id = 'navScrollSentinel';
    sentinel.className = 'nav-scroll-sentinel';
    sentinel.setAttribute('aria-hidden', 'true');
    navEl.parentNode?.insertBefore(sentinel, navEl);
  }

  const observer = new IntersectionObserver(
    (entries) => {
      const entry = entries[entries.length - 1];
      if (!entry) return;
      navEl.classList.toggle('is-scrolled', !entry.isIntersecting);
    },
    { threshold: 0 }
  );

  observer.observe(sentinel);
}

const NAV_PILL_BASE_WIDTH = 80; // Sesuai width: 80px pada .nav-active-pill di css/glass.css
const SECTION_ORDER = ['beranda', 'pengenalan', 'pantau', 'detail-hub', 'tim-kami'];
const HUB_TAB_NAV_MAP = {
  telemetry: 'grafik',
  logs: 'grafik',
  notifications: 'notifikasi',
  control: 'pengaturan',
};

/**
 * Sliding Active Pill Indicator pada Navbar + Scroll-Spy IntersectionObserver murni.
 * Menganimasikan pil 100% di GPU via transform: translate3d(x, 0, 0) scaleX(...) tanpa reflow.
 */
export class NavbarScrollSpy {
  constructor(navLinksContainer, options = {}) {
    this.container = navLinksContainer;
    this.pill = navLinksContainer ? navLinksContainer.querySelector('.nav-active-pill') : null;
    this.links = navLinksContainer ? Array.from(navLinksContainer.querySelectorAll('.nav-link')) : [];
    this.getActiveHubTab = options.getActiveHubTab || (() => 'telemetry');
    this.activeLink = null;
    this.activeKey = '';
    this.currentSection = 'beranda';
    this.visibleSections = new Set(['beranda']);
    this.footerVisible = false;
    this.manualLockUntil = 0;
    this._metrics = new Map();
    this._measureRafId = null;

    if (!this.container || !this.pill || !this.links.length) return;

    this._setupObservers();

    this._onResize = () => this._scheduleMeasure();
    window.addEventListener('resize', this._onResize, { passive: true });

    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => this._scheduleMeasure());
      this.ro.observe(this.container);
    }

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => this._scheduleMeasure());
    }

    // Set active link tanpa membaca offsetLeft/offsetWidth secara sinkron saat bootstrap
    this.activeLink = this._findLinkByKey('beranda');
    this.activeKey = 'beranda';
    this._scheduleMeasure();
  }

  _scheduleMeasure() {
    if (this._measureRafId !== null) return;
    this._measureRafId = window.requestAnimationFrame(() => {
      this._measureRafId = null;
      this.measureLinks();
      this.syncPill(false);
    });
  }

  measureLinks() {
    if (!this.links.length) return;
    this._metrics.clear();
    for (const link of this.links) {
      this._metrics.set(link, {
        left: link.offsetLeft,
        width: link.offsetWidth,
      });
    }
  }

  _setupObservers() {
    if (!('IntersectionObserver' in window)) return;

    // Pita horizontal tipis ~28%–38% dari atas viewport untuk deteksi section akurat tanpa getBoundingClientRect
    this.sectionObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const id = entry.target.id;
          if (!id) return;
          if (entry.isIntersecting) {
            this.visibleSections.add(id);
          } else {
            this.visibleSections.delete(id);
          }
        });
        this._resolveActiveSection();
      },
      { rootMargin: '-28% 0px -62% 0px', threshold: 0 }
    );

    SECTION_ORDER.forEach((id) => {
      const sec = document.getElementById(id);
      if (sec) this.sectionObserver.observe(sec);
    });

    // Sorot "Tim Kami" otomatis saat footer terlihat di bagian bawah halaman
    const footer = document.querySelector('.apple-footer');
    if (footer) {
      this.footerObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          if (!entry) return;
          this.footerVisible = Boolean(entry.isIntersecting);
          this._resolveActiveSection();
        },
        { threshold: 0.25 }
      );
      this.footerObserver.observe(footer);
    }
  }

  _resolveActiveSection() {
    if (this.footerVisible) {
      this.currentSection = 'tim-kami';
    } else {
      let picked = null;
      for (const id of SECTION_ORDER) {
        if (this.visibleSections.has(id)) {
          picked = id;
        }
      }
      if (picked) {
        this.currentSection = picked;
      }
    }

    if (performance.now() < this.manualLockUntil) return;

    if (this.currentSection === 'detail-hub') {
      const hubTab = this.getActiveHubTab();
      this.setActiveByKey(HUB_TAB_NAV_MAP[hubTab] || 'grafik');
    } else {
      this.setActiveByKey(this.currentSection);
    }
  }

  _findLinkByKey(key) {
    return (
      this.links.find((l) => l.dataset.navKey === key) ||
      this.links[0] ||
      null
    );
  }

  setActiveByKey(key, lockMs = 0) {
    if (lockMs > 0) {
      this.manualLockUntil = performance.now() + lockMs;
      if (key === 'grafik' || key === 'notifikasi' || key === 'pengaturan') {
        this.currentSection = 'detail-hub';
      } else if (SECTION_ORDER.includes(key)) {
        this.currentSection = key;
      }
    }

    const targetLink = this._findLinkByKey(key);
    if (!targetLink) return;
    if (this.activeLink === targetLink && this.activeKey === key) return;

    this.activeLink = targetLink;
    this.activeKey = key;
    this.links.forEach((l) => {
      const isAct = l === targetLink;
      l.classList.toggle('active', isAct);
      if (isAct) l.setAttribute('aria-current', 'page');
      else l.removeAttribute('aria-current');
    });

    this.syncPill();
  }

  syncHubTab(hubTab) {
    const key = HUB_TAB_NAV_MAP[hubTab] || 'grafik';
    if (this.currentSection === 'detail-hub' || this.visibleSections.has('detail-hub')) {
      this.setActiveByKey(key);
    }
  }

  syncPill(allowMeasure = true) {
    if (!this.container || !this.pill || !this.activeLink) return;
    let metric = this._metrics.get(this.activeLink);
    if ((!metric || metric.width <= 0) && allowMeasure) {
      this._scheduleMeasure();
      return;
    }
    if (!metric || metric.width <= 0) {
      this.pill.style.opacity = '0';
      return;
    }
    const scaleX = metric.width / NAV_PILL_BASE_WIDTH;
    this.pill.style.opacity = '1';
    this.pill.style.transform = `translate3d(${metric.left.toFixed(2)}px, 0, 0) scaleX(${scaleX.toFixed(4)})`;
  }
}

/**
 * Interpolasi halus angka sensor (ease-out cubic) agar tidak patah-patah.
 */
export class SmoothNumberAnimator {
  constructor(durationMs = 300) {
    this.durationMs = durationMs;
    this.tracks = new WeakMap();
  }

  setText(el, text) {
    if (!el) return;
    const prev = this.tracks.get(el);
    if (prev && prev.rafId) {
      window.cancelAnimationFrame(prev.rafId);
    }
    this.tracks.delete(el);
    el.textContent = text;
  }

  setNumber(el, targetValue) {
    if (!el) return;
    const target = Math.round(Number(targetValue));
    if (Number.isNaN(target)) {
      this.setText(el, '--');
      return;
    }

    const existing = this.tracks.get(el);
    if (prefersReducedMotion() || !existing) {
      if (existing && existing.rafId) window.cancelAnimationFrame(existing.rafId);
      this.tracks.set(el, { current: target, target, rafId: null });
      el.textContent = String(target);
      return;
    }

    if (existing.target === target && existing.current === target) {
      return;
    }

    if (existing.rafId) {
      window.cancelAnimationFrame(existing.rafId);
    }

    const startValue = existing.current;
    const delta = target - startValue;
    if (delta === 0) {
      el.textContent = String(target);
      return;
    }

    const startTime = performance.now();
    const duration = this.durationMs;

    const state = { current: startValue, target, rafId: null };
    this.tracks.set(el, state);

    const step = (now) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const val = Math.round(startValue + delta * eased);

      state.current = val;
      el.textContent = String(val);

      if (progress < 1) {
        state.rafId = window.requestAnimationFrame(step);
      } else {
        state.current = target;
        state.rafId = null;
        el.textContent = String(target);
      }
    };

    state.rafId = window.requestAnimationFrame(step);
  }
}

/**
 * Dynamic Island Fluid Morphing + Ambient Mood Sync.
 */
const AMBIENT_MOODS = ['mood-idle', 'mood-safe', 'mood-warn', 'mood-danger', 'mood-dark'];
let lastIslandState = 'idle';
let islandMorphRaf = null;

export function morphDynamicIsland(islandEl, stateKey, silent = false) {
  const validMood = ['safe', 'warn', 'danger', 'dark'].includes(stateKey) ? stateKey : 'idle';
  const moodCls = `mood-${validMood}`;

  if (document.body && !document.body.classList.contains(moodCls)) {
    AMBIENT_MOODS.forEach((cls) => document.body.classList.remove(cls));
    document.body.classList.add(moodCls);
  }

  if (silent || !islandEl || prefersReducedMotion()) {
    lastIslandState = validMood;
    return;
  }

  if (validMood !== lastIslandState) {
    lastIslandState = validMood;
    if (islandMorphRaf !== null) {
      window.cancelAnimationFrame(islandMorphRaf);
      islandMorphRaf = null;
    }
    islandEl.classList.remove('is-morphing');
    // Hindari forced layout reflow (offsetWidth) — jadwalkan di frame berikutnya
    islandMorphRaf = window.requestAnimationFrame(() => {
      islandMorphRaf = window.requestAnimationFrame(() => {
        islandMorphRaf = null;
        islandEl.classList.add('is-morphing');
      });
    });
    if (islandEl.dataset.animBound !== '1') {
      islandEl.dataset.animBound = '1';
      islandEl.addEventListener('animationend', () => islandEl.classList.remove('is-morphing'));
    }
  }
}

const SEG_PILL_BASE_WIDTH = 150; // Sesuai width: 150px pada .seg-indicator di css/glass.css

/**
 * Sliding Liquid Glass Pill Indicator untuk Segmented Control (100% GPU translate3d + scaleX).
 */
export class SegmentedIndicator {
  constructor(containerEl) {
    this.container = containerEl;
    this.indicator = containerEl ? containerEl.querySelector('.seg-indicator') : null;
    this._metrics = new Map();
    this._syncRafId = null;
    this._pendingForce = false;
    if (!this.container || !this.indicator) return;

    this.container.classList.add('has-indicator');

    this._onResize = () => this.scheduleSync(true);
    window.addEventListener('resize', this._onResize, { passive: true });

    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => this.scheduleSync(true));
      this.ro.observe(this.container);
    }

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => this.scheduleSync(true));
    }

    this.scheduleSync(true);
  }

  scheduleSync(forceMeasure = false) {
    if (forceMeasure) this._pendingForce = true;
    if (this._syncRafId !== null) return;
    this._syncRafId = window.requestAnimationFrame(() => {
      this._syncRafId = null;
      const force = this._pendingForce;
      this._pendingForce = false;
      this.sync(force);
    });
  }

  measureButtons() {
    if (!this.container) return;
    this._metrics.clear();
    this.container.querySelectorAll('.seg-btn').forEach((btn) => {
      this._metrics.set(btn, {
        left: btn.offsetLeft,
        width: btn.offsetWidth,
      });
    });
  }

  sync(forceMeasure = false) {
    if (!this.container || !this.indicator) return;
    const activeBtn = this.container.querySelector('.seg-btn.active');
    if (!activeBtn) {
      this.indicator.style.opacity = '0';
      return;
    }

    if (forceMeasure || !this._metrics.has(activeBtn)) {
      this.measureButtons();
    }

    const metric = this._metrics.get(activeBtn);
    if (!metric || metric.width <= 0) return;

    const scaleX = metric.width / SEG_PILL_BASE_WIDTH;
    this.indicator.style.opacity = '1';
    this.indicator.style.transform = `translate3d(${(metric.left - 5).toFixed(2)}px, 0, 0) scaleX(${scaleX.toFixed(4)})`;
  }
}
