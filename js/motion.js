/**
 * motion.js — Fluid Motion, Liquid Glass Cursor Sheen, Scroll-Reveal,
 * Smooth Numeric Interpolation, Dynamic Island Morphing & Sliding Segmented Pill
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
 * Interactive Liquid Glass Sheen: mengikuti posisi kursor (--mx, --my)
 * secara ringan tanpa layout thrashing.
 */
export function initGlassSheen(selector = '[data-glass-sheen]') {
  if (prefersReducedMotion()) return;

  const nodes = document.querySelectorAll(selector);
  nodes.forEach((node) => {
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
 * Smooth Scroll-Reveal berbasis IntersectionObserver untuk kartu Bento & grafik.
 */
export function initScrollReveal() {
  const targets = document.querySelectorAll('.reveal');
  if (!targets.length) return;

  const revealNow = (node) => {
    node.classList.add('is-visible');
    window.setTimeout(() => {
      node.querySelectorAll('.sensor-bento').forEach((card) => {
        card.classList.add('reveal-settled');
      });
    }, 820);
  };

  if (prefersReducedMotion() || !('IntersectionObserver' in window)) {
    targets.forEach((node) => {
      node.classList.add('is-visible');
      node.querySelectorAll('.sensor-bento').forEach((card) => card.classList.add('reveal-settled'));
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
    { threshold: 0.08, rootMargin: '0px 0px -24px 0px' }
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
 * Interpolasi halus angka telemetri sensor (ease-out cubic) agar tidak patah-patah.
 */
export class SmoothNumberAnimator {
  constructor(durationMs = 280) {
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

  // Sinkronkan nuansa refraksi ambient latar belakang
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
    // Force reflow agar micro-bounce terpicu bersih saat ganti state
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
 * Sliding Liquid Glass Pill Indicator untuk macOS Segmented Control.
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
    this.indicator.style.transform = `translateX(${offsetLeft - 5}px)`;
  }
}
