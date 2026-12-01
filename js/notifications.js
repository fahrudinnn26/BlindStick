/**
 * notifications.js — Gateway Notifikasi Internet (WhatsApp Fonnte API & Telegram Bot)
 * Lengkap dengan penyimpanan localStorage, tes kirim manual, dan cooldown anti-spam.
 */

import { PRESENTATION_THEMES, STORAGE_KEYS, storage } from './config.js';

export class NotificationGateway {
  constructor(callbacks = {}) {
    this.onStatus = callbacks.onStatus || (() => {});
    this.lastNotifSent = 0;

    this.config = {
      fonnteToken: storage.get(STORAGE_KEYS.fonnteToken, ''),
      fonnteTarget: storage.get(STORAGE_KEYS.fonnteTarget, ''),
      tgToken: storage.get(STORAGE_KEYS.tgToken, ''),
      tgChatId: storage.get(STORAGE_KEYS.tgChatId, ''),
      channel: storage.get(STORAGE_KEYS.notifChannel, 'wa'),
      cooldownSec: storage.getInt(STORAGE_KEYS.notifCooldown, 25, 10, 300),
      autoEnabled: true,
    };
  }

  getConfig() {
    return { ...this.config };
  }

  hasAnySavedCredentials() {
    return Boolean(
      (this.config.fonnteToken && this.config.fonnteTarget) ||
      (this.config.tgToken && this.config.tgChatId)
    );
  }

  saveWhatsAppConfig(token, target) {
    const cleanToken = (token || '').trim();
    const cleanTarget = (target || '').trim().replace(/\s+/g, '');
    this.config.fonnteToken = cleanToken;
    this.config.fonnteTarget = cleanTarget;
    storage.set(STORAGE_KEYS.fonnteToken, cleanToken);
    storage.set(STORAGE_KEYS.fonnteTarget, cleanTarget);
    this.onStatus(`Konfigurasi Fonnte untuk tujuan (${cleanTarget || '-'}) telah disimpan.`, 'ok');
    return { token: cleanToken, target: cleanTarget };
  }

  saveTelegramConfig(token, chatId) {
    const cleanToken = (token || '').trim();
    const cleanChatId = (chatId || '').trim();
    this.config.tgToken = cleanToken;
    this.config.tgChatId = cleanChatId;
    storage.set(STORAGE_KEYS.tgToken, cleanToken);
    storage.set(STORAGE_KEYS.tgChatId, cleanChatId);
    this.onStatus('Konfigurasi Telegram Bot telah disimpan.', 'ok');
    return { token: cleanToken, chatId: cleanChatId };
  }

  setChannel(channel) {
    this.config.channel = channel || 'wa';
    storage.set(STORAGE_KEYS.notifChannel, this.config.channel);
  }

  setCooldown(seconds) {
    const clamped = Math.min(300, Math.max(10, parseInt(seconds, 10) || 25));
    this.config.cooldownSec = clamped;
    storage.set(STORAGE_KEYS.notifCooldown, clamped);
    return clamped;
  }

  setAutoEnabled(enabled) {
    this.config.autoEnabled = Boolean(enabled);
  }

  async sendWhatsAppFonnte(message, { tokenOverride, targetOverride, isManualTest = false } = {}) {
    const token = (tokenOverride ?? this.config.fonnteToken).trim();
    const target = (targetOverride ?? this.config.fonnteTarget).trim().replace(/\s+/g, '');

    if (!token || !target) {
      if (isManualTest) {
        this.onStatus('Lengkapi Token Device Fonnte dan Nomor WA tujuan terlebih dahulu.', 'warn');
      }
      return false;
    }

    this.onStatus('Mengirim pesan WhatsApp melalui Fonnte...', 'muted');
    try {
      const formData = new FormData();
      formData.append('target', target);
      formData.append('message', message);
      formData.append('countryCode', '62');

      const res = await fetch('https://api.fonnte.com/send', {
        method: 'POST',
        headers: { Authorization: token },
        body: formData,
      });

      const data = await res.json();
      const nowStr = new Date().toLocaleTimeString('id-ID', { hour12: false });

      if (data.status) {
        this.onStatus(`Pesan WhatsApp berhasil terkirim via Fonnte (${nowStr} WIB).`, 'ok');
        return true;
      }

      this.onStatus(
        `Fonnte menolak permintaan: ${data.reason || 'Periksa Token dan status Connected'}`,
        'err'
      );
      return false;
    } catch (err) {
      this.onStatus(`Gagal mengirim WhatsApp: ${err.message}`, 'err');
      return false;
    }
  }

  async sendTelegram(message, { tokenOverride, chatIdOverride, isManualTest = false } = {}) {
    const token = (tokenOverride ?? this.config.tgToken).trim();
    const chatId = (chatIdOverride ?? this.config.tgChatId).trim();

    if (!token || !chatId) {
      if (isManualTest) {
        this.onStatus('Lengkapi Bot Token dan Chat ID Telegram terlebih dahulu.', 'warn');
      }
      return false;
    }

    this.onStatus('Mengirim pesan ke Telegram...', 'muted');
    try {
      const url = `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: message,
          parse_mode: 'HTML',
        }),
      });

      const data = await res.json();
      const nowStr = new Date().toLocaleTimeString('id-ID', { hour12: false });

      if (data.ok) {
        this.onStatus(`Pesan berhasil terkirim ke Telegram (${nowStr} WIB).`, 'ok');
        return true;
      }

      this.onStatus(
        `Telegram gagal: ${data.description || 'Periksa Token dan Chat ID'}`,
        'err'
      );
      return false;
    } catch (err) {
      this.onStatus(`Gagal terhubung ke Telegram: ${err.message}`, 'err');
      return false;
    }
  }

  async testWhatsApp(themeMode, tokenOverride, targetOverride) {
    const modeLabel = (PRESENTATION_THEMES[themeMode] || PRESENTATION_THEMES.stick).modeLabel;
    const msg =
      `[TES KONEKSI IoT BERHASIL]\n` +
      `Perangkat: ${modeLabel}\n` +
      `Gateway: Fonnte WhatsApp API\n` +
      `Kelompok 3 - PTI Universitas Lampung`;

    return this.sendWhatsAppFonnte(msg, {
      tokenOverride,
      targetOverride,
      isManualTest: true,
    });
  }

  async testTelegram(themeMode, tokenOverride, chatIdOverride) {
    const modeLabel = (PRESENTATION_THEMES[themeMode] || PRESENTATION_THEMES.stick).modeLabel;
    const msg =
      `<b>[TES KONEKSI IoT BERHASIL]</b>\n` +
      `Perangkat: <b>${modeLabel}</b>\n` +
      `Kelompok 3 - PTI Universitas Lampung`;

    return this.sendTelegram(msg, {
      tokenOverride,
      chatIdOverride,
      isManualTest: true,
    });
  }

  /**
   * Kirim notifikasi otomatis dengan proteksi cooldown anti-spam
   */
  maybeSendAutoAlert({ stateKey, labelStatus, jarak, air, cahaya, timeStr, themeMode, nowMs = Date.now() }) {
    if (!this.config.autoEnabled) return false;
    if (stateKey !== 'danger' && stateKey !== 'warn') return false;

    const cooldownMs = this.config.cooldownSec * 1000;
    if (nowMs - this.lastNotifSent < cooldownMs) return false;

    this.lastNotifSent = nowMs;

    const modeLabel = (PRESENTATION_THEMES[themeMode] || PRESENTATION_THEMES.stick).modeLabel;
    const channel = this.config.channel;

    if (channel === 'wa' || channel === 'both') {
      const waMsg =
        `[PERINGATAN IoT — ${modeLabel}]\n` +
        `Status: ${labelStatus}\n` +
        `- Jarak Ultrasonik: ${jarak} cm\n` +
        `- Sensor Air: ${air}\n` +
        `- Cahaya LDR: ${cahaya}\n` +
        `Waktu: ${timeStr} WIB`;
      this.sendWhatsAppFonnte(waMsg, { isManualTest: false });
    }

    if (channel === 'tg' || channel === 'both') {
      const tgMsg =
        `<b>[PERINGATAN IoT — ${modeLabel}]</b>\n` +
        `Status: <b>${labelStatus}</b>\n` +
        `Jarak Ultrasonik: <b>${jarak} cm</b>\n` +
        `Sensor Air: <b>${air}</b>\n` +
        `Cahaya LDR: <b>${cahaya}</b>\n` +
        `Waktu: ${timeStr} WIB`;
      this.sendTelegram(tgMsg, { isManualTest: false });
    }

    return true;
  }
}
