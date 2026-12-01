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
export function triggerThemeTransition(durationMs = 400) {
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
 * Interactive Liquid Glass Sheen: mengikuti posisi kursor (--mx, --my)
 * Idempotent (aman dipanggil ulang setelah kartu dinamis dirender).
 */
export function initGlassSheen(selector = '[data-glass-sheen]') {
  if (prefersReducedMotion()) return;

  const nodes = document.querySelectorAll(selector);
  nodes.forEach((node) => {
    if (node.dataset.sheenBound === '1') return;
    node.dataset.sheenBound = '1';

    let rafId = null;
    let nextX = 0;
    let nextY = 0;

    const flush = () => {
      rafId = null;
      node.style.setProperty('--mx', `${nextX.toFixed(1)}px`);
      node.style.setProperty('--my', `${nextY.toFixed(1)}px`);
    };

    node.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType === 'touch') return;
        const rect = node.getBoundingClientRect();
        nextX = e.clientX - rect.left;
        nextY = e.clientY - rect.top;
        if (rafId === null) {
          rafId = window.requestAnimationFrame(flush);
        }
      },
      { passive: true }
    );
  });
}

/**
 * Magnetic / Spring Micro-Interaction halus pada tombol pil (max ±3.5px).
 */
export function initMagneticButtons(selector = '.btn-pill, .btn-nav-connect') {
  if (prefersReducedMotion()) return;

  const nodes = document.querySelectorAll(selector);
  nodes.forEach((node) => {
    if (node.dataset.magneticBound === '1') return;
    node.dataset.magneticBound = '1';

    const maxPull = node.classList.contains('btn-nav-connect') ? 2.5 : 3.5;

    node.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType === 'touch') return;
        const rect = node.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const relX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
        const relY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
        node.style.setProperty('--mag-x', `${(relX * maxPull).toFixed(2)}px`);
        node.style.setProperty('--mag-y', `${(relY * maxPull).toFixed(2)}px`);
      },
      { passive: true }
    );

    const reset = () => {
      node.style.setProperty('--mag-x', '0px');
      node.style.setProperty('--mag-y', '0px');
    };

    node.addEventListener('pointerleave', reset, { passive: true });
    node.addEventListener('pointercancel', reset, { passive: true });
  });
}

/**
 * Smooth Scroll-Reveal berbasis IntersectionObserver untuk kartu sensor, grafik, dan tim.
 */
export function initScrollReveal() {
  const targets = document.querySelectorAll('.reveal');
  if (!targets.length) return;

  const settleCards = (node) => {
    node.querySelectorAll('.sensor-bento, .team-card').forEach((card) => {
      card.classList.add('reveal-settled');
    });
  };

  const revealNow = (node) => {
    node.classList.add('is-visible');
    window.setTimeout(() => settleCards(node), 900);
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
    { threshold: 0.01, rootMargin: '0px 0px 80px 0px' }
  );

  targets.forEach((node) => observer.observe(node));
}

/**
 * Transisi kedalaman optik Navbar saat halaman di-scroll.
 */
export function initNavbarScroll(navEl) {
  if (!navEl) return;
  let ticking = false;

  const update = () => {
    ticking = false;
    navEl.classList.toggle('is-scrolled', window.scrollY > 12);
  };

  update();
  window.addEventListener(
    'scroll',
    () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(update);
      }
    },
    { passive: true }
  );
}

/**
 * Sliding Active Pill Indicator pada Navbar + Scroll-Spy otomatis.
 * Bergerak mulus mengikuti section yang sedang dilihat atau tab hub yang aktif.
 */
export class NavbarScrollSpy {
  constructor(navLinksContainer, options = {}) {
    this.container = navLinksContainer;
    this.pill = navLinksContainer ? navLinksContainer.querySelector('.nav-active-pill') : null;
    this.links = navLinksContainer ? Array.from(navLinksContainer.querySelectorAll('.nav-link')) : [];
    this.getActiveHubTab = options.getActiveHubTab || (() => 'telemetry');
    this.activeLink = null;
    this.manualLockUntil = 0;

    if (!this.container || !this.pill || !this.links.length) return;

    this._onScroll = this._handleScroll.bind(this);
    this._onResize = () => this.syncPill();

    let scrollTicking = false;
    window.addEventListener(
      'scroll',
      () => {
        if (!scrollTicking) {
          scrollTicking = true;
          window.requestAnimationFrame(() => {
            scrollTicking = false;
            this._onScroll();
          });
        }
      },
      { passive: true }
    );

    window.addEventListener('resize', this._onResize, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => this.syncPill());
      this.ro.observe(this.container);
    }

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => this.syncPill());
    }

    // Set initial active item
    this.setActiveByKey('beranda');
    window.requestAnimationFrame(() => this.syncPill());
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
    }
    const targetLink = this._findLinkByKey(key);
    if (!targetLink) return;

    this.activeLink = targetLink;
    this.links.forEach((l) => {
      const isAct = l === targetLink;
      l.classList.toggle('active', isAct);
      if (isAct) l.setAttribute('aria-current', 'page');
      else l.removeAttribute('aria-current');
    });

    this.syncPill();
  }

  syncHubTab(hubTab) {
    const map = {
      telemetry: 'grafik',
      logs: 'grafik',
      notifications: 'notifikasi',
      control: 'pengaturan',
    };
    const key = map[hubTab] || 'grafik';
    // Only snap if user is currently viewing detail-hub or triggered directly
    if (this._isDetailHubInView()) {
      this.setActiveByKey(key);
    }
  }

  _isDetailHubInView() {
    const hub = document.getElementById('detail-hub');
    if (!hub) return false;
    const rect = hub.getBoundingClientRect();
    const anchor = window.innerHeight * 0.36;
    return rect.top <= anchor && rect.bottom >= anchor;
  }

  _handleScroll() {
    if (performance.now() < this.manualLockUntil) return;

    const scrollY = window.scrollY;
    const docHeight = document.documentElement.scrollHeight;
    const winHeight = window.innerHeight;

    // Jika mendekati dasar halaman, sorot Tim Kami
    if (scrollY + winHeight >= docHeight - 60) {
      this.setActiveByKey('tim-kami');
      return;
    }

    const anchorY = Math.min(260, winHeight * 0.34);
    const sectionOrder = ['beranda', 'pantau', 'detail-hub', 'tim-kami'];
    let currentSection = 'beranda';

    for (const id of sectionOrder) {
      const sec = document.getElementById(id);
      if (!sec) continue;
      const rect = sec.getBoundingClientRect();
      if (rect.top <= anchorY) {
        currentSection = id;
      }
    }

    if (currentSection === 'detail-hub') {
      const hubTab = this.getActiveHubTab();
      const map = {
        telemetry: 'grafik',
        logs: 'grafik',
        notifications: 'notifikasi',
        control: 'pengaturan',
      };
      this.setActiveByKey(map[hubTab] || 'grafik');
    } else {
      this.setActiveByKey(currentSection);
    }
  }

  syncPill() {
    if (!this.container || !this.pill || !this.activeLink) return;
    const width = this.activeLink.offsetWidth;
    const left = this.activeLink.offsetLeft;
    if (width <= 0) {
      this.pill.style.opacity = '0';
      return;
    }
    this.pill.style.opacity = '1';
    this.pill.style.width = `${width}px`;
    this.pill.style.transform = `translate3d(${left}px, 0, 0)`;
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
let lastIslandState = '';

export function morphDynamicIsland(islandEl, stateKey) {
  const validMood = ['safe', 'warn', 'danger', 'dark'].includes(stateKey) ? stateKey : 'idle';

  if (document.body) {
    AMBIENT_MOODS.forEach((cls) => document.body.classList.remove(cls));
    document.body.classList.add(`mood-${validMood}`);
  }

  if (!islandEl || prefersReducedMotion()) {
    lastIslandState = validMood;
    return;
  }

  if (validMood !== lastIslandState) {
    lastIslandState = validMood;
    islandEl.classList.remove('is-morphing');
    void islandEl.offsetWidth;
    islandEl.classList.add('is-morphing');
    islandEl.addEventListener(
      'animationend',
      () => islandEl.classList.remove('is-morphing'),
      { once: true }
    );
  }
}

/**
 * Sliding Liquid Glass Pill Indicator untuk Segmented Control.
 */
export class SegmentedIndicator {
  constructor(containerEl) {
    this.container = containerEl;
    this.indicator = containerEl ? containerEl.querySelector('.seg-indicator') : null;
    if (!this.container || !this.indicator) return;

    this.container.classList.add('has-indicator');

    this._onResize = () => this.sync();
    window.addEventListener('resize', this._onResize, { passive: true });

    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => this.sync());
      this.ro.observe(this.container);
    }

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => this.sync());
    }

    window.requestAnimationFrame(() => this.sync());
  }

  sync() {
    if (!this.container || !this.indicator) return;
    const activeBtn = this.container.querySelector('.seg-btn.active');
    if (!activeBtn) {
      this.indicator.style.opacity = '0';
      return;
    }

    const offsetLeft = activeBtn.offsetLeft;
    const width = activeBtn.offsetWidth;

    if (width <= 0) return;

    this.indicator.style.opacity = '1';
    this.indicator.style.width = `${width}px`;
    this.indicator.style.transform = `translate3d(${offsetLeft - 5}px, 0, 0)`;
  }
}
