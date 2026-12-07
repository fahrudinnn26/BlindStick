/**
 * charts.js — Grafik Telemetri Real-Time Bergaya Apple Health / Stocks
 * Kurva mulus (smooth cubic Bezier), area gradient tipis, grid samar, dan tooltip hover bersih.
 */

import { DEFAULT_THRESHOLDS, SENSOR_LIMITS } from './config.js';

const CHART_PAD = { top: 20, right: 16, bottom: 28, left: 40 };
const MAX_JARAK_CM = SENSOR_LIMITS.ultrasonicMax;
const MAX_ADC = SENSOR_LIMITS.adcMax;

export class TelemetryChart {
  constructor(canvasEl, options = {}) {
    this.canvas = canvasEl;
    this.ctx = canvasEl ? canvasEl.getContext('2d') : null;
    this.maxPoints = options.maxPoints || 48;
    this.points = [];
    this.visibility = { jarak: true, air: true, cahaya: true };
    this.thresholds = { jarak: 40, air: 300, cahaya: 600 };
    this.hoverIndex = -1;
    // Mulai tidak terlihat bila IntersectionObserver tersedia agar refresh tidak merender grafik di bawah lipatan layar
    this.isVisible = typeof IntersectionObserver === 'undefined';
    this._dirty = true;
    this._drawRafId = null;
    this._hoverRafId = null;
    this._cachedRect = null;
    this._cachedTokens = null;
    this._lastCssW = 0;
    this._lastCssH = 0;
    this._pendingClientX = 0;

    if (this.canvas) {
      this._bindEvents();
      this._setupResizeObserver();
      this._setupVisibilityObserver();
      if (this.isVisible) {
        this.draw();
      }
    }
  }

  _bindEvents() {
    let scrollBound = false;
    const invalidateRect = () => {
      this._cachedRect = null;
    };
    const attachScroll = () => {
      if (scrollBound) return;
      scrollBound = true;
      window.addEventListener('scroll', invalidateRect, { passive: true });
    };
    const detachScroll = () => {
      if (!scrollBound) return;
      scrollBound = false;
      window.removeEventListener('scroll', invalidateRect);
    };

    this.canvas.addEventListener(
      'pointerenter',
      (e) => {
        if (e.pointerType === 'touch') return;
        attachScroll();
        this._cachedRect = this.canvas.getBoundingClientRect();
      },
      { passive: true }
    );

    const flushHover = () => {
      this._hoverRafId = null;
      if (this.points.length < 2) return;
      if (!this._cachedRect) {
        this._cachedRect = this.canvas.getBoundingClientRect();
      }
      const rect = this._cachedRect;
      if (!rect || rect.width <= 0) return;
      const plotW = Math.max(1, rect.width - CHART_PAD.left - CHART_PAD.right);
      const relX = this._pendingClientX - rect.left - CHART_PAD.left;
      const ratio = Math.min(1, Math.max(0, relX / plotW));
      const idx = Math.round(ratio * (this.points.length - 1));
      if (idx !== this.hoverIndex) {
        this.hoverIndex = idx;
        this.draw();
      }
    };

    this.canvas.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType === 'touch' || this.points.length < 2) return;
        this._pendingClientX = e.clientX;
        if (this._hoverRafId === null) {
          this._hoverRafId = window.requestAnimationFrame(flushHover);
        }
      },
      { passive: true }
    );

    const clearHover = () => {
      if (this._hoverRafId !== null) {
        window.cancelAnimationFrame(this._hoverRafId);
        this._hoverRafId = null;
      }
      detachScroll();
      this._cachedRect = null;
      if (this.hoverIndex !== -1) {
        this.hoverIndex = -1;
        this.draw();
      }
    };

    this.canvas.addEventListener('pointerleave', clearHover, { passive: true });
    this.canvas.addEventListener('pointercancel', clearHover, { passive: true });
  }

  _setupResizeObserver() {
    const redraw = (entries) => {
      this._cachedRect = null;
      if (Array.isArray(entries) && entries.length > 0) {
        const box = entries[entries.length - 1].contentRect;
        const w = Math.round(box.width);
        const h = Math.round(box.height);
        if (w <= 0 || h <= 0) return;
        if (w === this._lastCssW && h === this._lastCssH && !this._dirty) return;
      }
      this.draw();
    };
    if (typeof ResizeObserver !== 'undefined' && this.canvas.parentElement) {
      this.resizeObserver = new ResizeObserver(redraw);
      this.resizeObserver.observe(this.canvas.parentElement);
    } else {
      window.addEventListener('resize', redraw, { passive: true });
    }
  }

  _setupVisibilityObserver() {
    if (typeof IntersectionObserver === 'undefined') return;
    const target = this.canvas.parentElement || this.canvas;
    this.visibilityObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (!entry) return;
        const wasVisible = this.isVisible;
        this.isVisible = Boolean(entry.isIntersecting);
        if (this.isVisible && (!wasVisible || this._dirty)) {
          this.draw();
        }
      },
      { rootMargin: '180px 0px', threshold: 0.01 }
    );
    this.visibilityObserver.observe(target);
  }

  invalidateTheme() {
    this._cachedTokens = null;
    this.draw();
  }

  pushPoint({ jarak, air, cahaya, timeLabel }) {
    const rawJarak = Number(jarak) || 0;
    const rawAir = Number(air) || 0;
    const rawCahaya = Number(cahaya) || 0;
    const isOutOfRange =
      rawJarak >= SENSOR_LIMITS.outOfRangeSentinel || rawJarak > MAX_JARAK_CM;

    this.points.push({
      jarakNorm: isOutOfRange ? 1 : Math.min(1, Math.max(0, rawJarak / MAX_JARAK_CM)),
      airNorm: Math.min(1, Math.max(0, rawAir / MAX_ADC)),
      cahayaNorm: Math.min(1, Math.max(0, rawCahaya / MAX_ADC)),
      rawJarak,
      rawAir,
      rawCahaya,
      isOutOfRange,
      timeLabel: timeLabel || '',
    });

    if (this.points.length > this.maxPoints) {
      this.points.shift();
    }
    this.draw();
  }

  setVisibility({ jarak, air, cahaya }) {
    const nextJ = Boolean(jarak);
    const nextA = Boolean(air);
    const nextC = Boolean(cahaya);
    if (
      this.visibility.jarak === nextJ &&
      this.visibility.air === nextA &&
      this.visibility.cahaya === nextC
    ) {
      return;
    }
    this.visibility = { jarak: nextJ, air: nextA, cahaya: nextC };
    this.draw();
  }

  setThresholds({ jarak, air, gelap }) {
    const numJarak = Number(jarak);
    const numAir = Number(air);
    const numGelap = Number(gelap);
    const nextJ = Math.min(
      MAX_JARAK_CM,
      Math.max(SENSOR_LIMITS.jarakMin, Number.isFinite(numJarak) ? numJarak : DEFAULT_THRESHOLDS.jarak)
    );
    const nextA = Math.min(
      MAX_ADC,
      Math.max(SENSOR_LIMITS.airMin, Number.isFinite(numAir) ? numAir : DEFAULT_THRESHOLDS.air)
    );
    const nextC = Math.min(
      MAX_ADC,
      Math.max(SENSOR_LIMITS.gelapMin, Number.isFinite(numGelap) ? numGelap : DEFAULT_THRESHOLDS.gelap)
    );
    if (
      this.thresholds.jarak === nextJ &&
      this.thresholds.air === nextA &&
      this.thresholds.cahaya === nextC
    ) {
      return;
    }
    this.thresholds = { jarak: nextJ, air: nextA, cahaya: nextC };
    this.draw();
  }

  clear() {
    this.points.length = 0;
    this.hoverIndex = -1;
    this.draw();
  }

  _readTokens() {
    if (this._cachedTokens) return this._cachedTokens;
    const styles = window.getComputedStyle(document.documentElement);
    this._cachedTokens = {
      grid: styles.getPropertyValue('--chart-grid').trim() || 'rgba(0, 0, 0, 0.06)',
      axis: styles.getPropertyValue('--chart-axis').trim() || '#71717A',
      jarak: styles.getPropertyValue('--chart-jarak').trim() || '#0EA5E9',
      air: styles.getPropertyValue('--chart-air').trim() || '#F43F5E',
      cahaya: styles.getPropertyValue('--chart-cahaya').trim() || '#F59E0B',
      surface: styles.getPropertyValue('--chart-tooltip-bg').trim() || styles.getPropertyValue('--bg-elevated').trim() || '#141417',
      border: styles.getPropertyValue('--border-hairline').trim() || 'rgba(0,0,0,0.08)',
      text: styles.getPropertyValue('--text-primary').trim() || '#141416',
    };
    return this._cachedTokens;
  }

  /**
   * Gambar kurva halus Catmull-Rom -> Cubic Bezier ala Apple Health
   */
  _traceSmoothPath(ctx, coords, minY = -Infinity, maxY = Infinity) {
    if (coords.length < 2) return;
    ctx.moveTo(coords[0].x, coords[0].y);
    if (coords.length === 2) {
      ctx.lineTo(coords[1].x, coords[1].y);
      return;
    }

    const clampY = (y) => Math.min(maxY, Math.max(minY, y));

    for (let i = 0; i < coords.length - 1; i++) {
      const p0 = coords[Math.max(0, i - 1)];
      const p1 = coords[i];
      const p2 = coords[i + 1];
      const p3 = coords[Math.min(coords.length - 1, i + 2)];

      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = clampY(p1.y + (p2.y - p0.y) / 6);
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = clampY(p2.y - (p3.y - p1.y) / 6);

      ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
    }
  }

  /**
   * Jadwalkan gambar ulang hanya bila ada perubahan data/tema dan kanvas terlihat di viewport.
   */
  draw() {
    if (!this.canvas || !this.ctx) return;
    this._dirty = true;
    if (!this.isVisible) return;
    if (this._drawRafId !== null) return;
    this._drawRafId = window.requestAnimationFrame(() => {
      this._drawRafId = null;
      if (!this._dirty || !this.isVisible) return;
      this._renderNow();
    });
  }

  _renderNow() {
    if (!this.canvas || !this.ctx) return;
    const parent = this.canvas.parentElement;
    if (parent && (parent.clientWidth === 0 || parent.clientHeight === 0)) {
      return; // Tab tersembunyi — tunda hingga aktif kembali
    }
    this._dirty = false;
    const cssW = Math.max(parent ? parent.clientWidth : 600, 220);
    const cssH = Math.max(parent ? parent.clientHeight : 260, 160);
    this._lastCssW = Math.round(cssW);
    this._lastCssH = Math.round(cssH);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (
      this.canvas.width !== Math.round(cssW * dpr) ||
      this.canvas.height !== Math.round(cssH * dpr)
    ) {
      this.canvas.width = Math.round(cssW * dpr);
      this.canvas.height = Math.round(cssH * dpr);
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssW, cssH);

    const tokens = this._readTokens();
    const pad = CHART_PAD;
    const plotW = Math.max(10, cssW - pad.left - pad.right);
    const plotH = Math.max(10, cssH - pad.top - pad.bottom);

    // 1. Garis Grid Horizontal Sangat Samar (Skala penuh 0–400 cm)
    ctx.font = '500 10.5px -apple-system, BlinkMacSystemFont, "Inter", sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    const ySteps = 4;
    for (let i = 0; i <= ySteps; i++) {
      const ratio = i / ySteps;
      const y = pad.top + plotH - ratio * plotH;

      ctx.strokeStyle = tokens.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.left, Math.round(y) + 0.5);
      ctx.lineTo(pad.left + plotW, Math.round(y) + 0.5);
      ctx.stroke();

      ctx.fillStyle = tokens.axis;
      ctx.fillText(String(Math.round(ratio * MAX_JARAK_CM)), pad.left - 8, y);
    }

    if (this.points.length < 2) {
      ctx.fillStyle = tokens.axis;
      ctx.textAlign = 'center';
      ctx.font = '500 13px -apple-system, BlinkMacSystemFont, "Inter", sans-serif';
      ctx.fillText(
        'Sambungkan alat atau jalankan Mode Simulasi untuk mulai melihat grafik.',
        pad.left + plotW / 2,
        pad.top + plotH / 2
      );
      ctx.restore();
      return;
    }

    const totalSlots = Math.max(this.points.length - 1, 1);
    const getX = (idx) => pad.left + (idx / totalSlots) * plotW;
    const getY = (normVal) => {
      const norm = Math.min(1, Math.max(0, normVal));
      return pad.top + plotH - norm * plotH;
    };

    // Garis referensi halus untuk ambang batas jarak aktif (0–400 cm)
    if (this.visibility.jarak) {
      const thY = Math.round(getY(this.thresholds.jarak / MAX_JARAK_CM)) + 0.5;
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = this._hexToRgba(tokens.jarak, 0.34);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.left, thY);
      ctx.lineTo(pad.left + plotW, thY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = this._hexToRgba(tokens.jarak, 0.8);
      ctx.font = '600 9.5px -apple-system, BlinkMacSystemFont, "Inter", sans-serif';
      ctx.textAlign = 'right';
      const labelBelow = thY - pad.top < 14;
      ctx.textBaseline = labelBelow ? 'top' : 'bottom';
      ctx.fillText(
        `Batas ≤ ${this.thresholds.jarak} cm`,
        pad.left + plotW - 4,
        labelBelow ? thY + 3 : thY - 3
      );
      ctx.restore();
    }

    // 2. Gambar Kurva Halus + Area Gradient Tipis (ternormalisasi 0..1)
    const drawSeries = (key, color, fillAlpha) => {
      const coords = this.points.map((pt, idx) => ({
        x: getX(idx),
        y: getY(pt[key]),
      }));

      // Area gradient halus
      const grad = ctx.createLinearGradient(0, pad.top, 0, pad.top + plotH);
      grad.addColorStop(0, this._hexToRgba(color, fillAlpha));
      grad.addColorStop(1, this._hexToRgba(color, 0.0));

      ctx.beginPath();
      ctx.moveTo(coords[0].x, pad.top + plotH);
      ctx.lineTo(coords[0].x, coords[0].y);
      this._traceSmoothPath(ctx, coords, pad.top, pad.top + plotH);
      ctx.lineTo(coords[coords.length - 1].x, pad.top + plotH);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      // Garis kurva utama
      ctx.beginPath();
      this._traceSmoothPath(ctx, coords, pad.top, pad.top + plotH);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.25;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();

      // Titik live di ujung kanan dengan halo lembut
      const last = coords[coords.length - 1];
      ctx.beginPath();
      ctx.fillStyle = this._hexToRgba(color, 0.22);
      ctx.arc(last.x, last.y, 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.fillStyle = color;
      ctx.arc(last.x, last.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    };

    if (this.visibility.cahaya) drawSeries('cahayaNorm', tokens.cahaya, 0.14);
    if (this.visibility.air) drawSeries('airNorm', tokens.air, 0.15);
    if (this.visibility.jarak) drawSeries('jarakNorm', tokens.jarak, 0.18);

    // 3. Label Waktu Minimalis di Sumbu X
    ctx.fillStyle = tokens.axis;
    ctx.font = '500 10.5px -apple-system, BlinkMacSystemFont, "Inter", sans-serif';
    ctx.textBaseline = 'top';
    const lastIdx = this.points.length - 1;
    const midIdx = Math.floor(lastIdx / 2);

    ctx.textAlign = 'left';
    ctx.fillText(this.points[0].timeLabel || '', pad.left, pad.top + plotH + 9);
    ctx.textAlign = 'center';
    ctx.fillText(this.points[midIdx].timeLabel || '', getX(midIdx), pad.top + plotH + 9);
    ctx.textAlign = 'right';
    ctx.fillText(this.points[lastIdx].timeLabel || '', pad.left + plotW, pad.top + plotH + 9);

    // 4. Hover Crosshair & Frosted Tooltip Card
    if (this.hoverIndex >= 0 && this.hoverIndex < this.points.length) {
      const pt = this.points[this.hoverIndex];
      const hx = getX(this.hoverIndex);

      ctx.save();
      ctx.strokeStyle = tokens.border;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.round(hx) + 0.5, pad.top);
      ctx.lineTo(Math.round(hx) + 0.5, pad.top + plotH);
      ctx.stroke();
      ctx.restore();

      const jarakLabel = this.visibility.jarak
        ? pt.isOutOfRange
          ? '> 400 cm'
          : `${pt.rawJarak} cm`
        : 'Off';
      const lines = [
        pt.timeLabel || '--:--:--',
        `Jarak: ${jarakLabel}`,
        `Air: ${this.visibility.air ? pt.rawAir + ' ADC' : 'Off'}`,
        `Cahaya: ${this.visibility.cahaya ? pt.rawCahaya + ' ADC' : 'Off'}`,
      ];

      const boxW = 144;
      const boxH = 80;
      const boxX = hx + 12 + boxW > pad.left + plotW ? hx - boxW - 12 : hx + 12;
      const boxY = pad.top + 8;

      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.14)';
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 4;
      ctx.fillStyle = tokens.surface;
      this._roundRect(ctx, boxX, boxY, boxW, boxH, 12);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = tokens.border;
      ctx.lineWidth = 1;
      this._roundRect(ctx, boxX, boxY, boxW, boxH, 12);
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      lines.forEach((line, i) => {
        ctx.fillStyle = i === 0 ? tokens.axis : tokens.text;
        ctx.font =
          i === 0
            ? '600 10.5px -apple-system, BlinkMacSystemFont, "Inter", sans-serif'
            : '500 11px -apple-system, BlinkMacSystemFont, "Inter", sans-serif';
        ctx.fillText(line, boxX + 11, boxY + 9 + i * 16);
      });
    }

    ctx.restore();
  }

  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  _hexToRgba(color, alpha) {
    if (!color.startsWith('#')) return `rgba(14, 165, 233, ${alpha})`;
    let hex = color.slice(1);
    if (hex.length === 3) {
      hex = hex
        .split('')
        .map((c) => c + c)
        .join('');
    }
    const int = parseInt(hex, 16);
    const r = (int >> 16) & 255;
    const g = (int >> 8) & 255;
    const b = int & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
}
