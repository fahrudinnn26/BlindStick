/**
 * voice.js — Asisten Suara AI (Web Speech API) dengan Histeresis LDR & Anti-Spam Mode Gelap
 *
 * Aturan Anti-Spam Mode Gelap:
 * - Histeresis LDR: masuk Gelap jika cahaya > batasGelap; kembali Terang hanya jika
 *   cahaya < (batasGelap - 60) secara stabil minimal 2 detik.
 * - Batas Maksimal Bicara Mode Gelap: 1–5 kali (default 3x) dengan jeda antar-ucapan
 *   (default 8 detik), kemudian masuk Mode Senyap penuh.
 * - Penghitung darkSpeechCount hanya reset ke 0 jika lingkungan kembali terang melewati
 *   batas histeresis minimal 5 detik, atau saat user menekan tombol "Reset Counter Suara".
 * - Bahaya Air & Halangan tetap memakai cooldown terpisah agar peringatan kritis terdengar.
 */

import { STORAGE_KEYS, VOICE_DEFAULTS, storage } from './config.js';

export class VoiceAssistant {
  constructor(callbacks = {}) {
    this.onVoicesLoaded = callbacks.onVoicesLoaded || (() => {});
    this.onSpeechStatus = callbacks.onSpeechStatus || (() => {});
    this.onDarkGuardUpdate = callbacks.onDarkGuardUpdate || (() => {});

    this.supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
    this.enabled = true;
    this.availableVoices = [];

    // Pengaturan tersimpan
    this.selectedVoiceName = storage.get(STORAGE_KEYS.voiceName, '');
    this.alertCooldownSec = storage.getInt(STORAGE_KEYS.voiceCooldown, VOICE_DEFAULTS.cooldownSec, 3, 30);
    this.darkMaxRepeats = storage.getInt(STORAGE_KEYS.voiceDarkMax, VOICE_DEFAULTS.darkMaxRepeats, 1, 5);
    this.darkIntervalSec = storage.getInt(STORAGE_KEYS.voiceDarkInterval, VOICE_DEFAULTS.darkIntervalSec, 4, 60);

    // Parameter histeresis LDR
    this.hysteresisMargin = VOICE_DEFAULTS.hysteresisMargin; // 60 ADC
    this.brightConfirmMs = VOICE_DEFAULTS.brightConfirmMs; // 2000 ms
    this.brightResetCountMs = VOICE_DEFAULTS.brightResetCountMs; // 5000 ms

    // State runtime suara & histeresis
    this.lastVoiceState = '';
    this.lastAlertVoiceTime = 0;
    this.lastDarkVoiceTime = 0;
    this.darkSpeechCount = 0;
    this.isHysteresisDark = false;
    this.brightStableSince = null;
    this.lastBatasGelap = 600;
    this.lastLdrEnabled = true;

    if (this.supported) {
      this.loadVoices();
      window.speechSynthesis.onvoiceschanged = () => this.loadVoices();
    } else {
      this.onSpeechStatus('Browser tidak mendukung Text-to-Speech. Gunakan Chrome atau Edge.', false);
    }
  }

  getSettings() {
    return {
      enabled: this.enabled,
      selectedVoiceName: this.selectedVoiceName,
      alertCooldownSec: this.alertCooldownSec,
      darkMaxRepeats: this.darkMaxRepeats,
      darkIntervalSec: this.darkIntervalSec,
      darkSpeechCount: this.darkSpeechCount,
      isHysteresisDark: this.isHysteresisDark,
    };
  }

  loadVoices() {
    if (!this.supported) return [];
    this.availableVoices = window.speechSynthesis.getVoices() || [];

    const sorted = [...this.availableVoices].sort((a, b) => {
      const aId = a.lang.toLowerCase().startsWith('id') ? 0 : 1;
      const bId = b.lang.toLowerCase().startsWith('id') ? 0 : 1;
      return aId - bId;
    });

    let preferredName = this.selectedVoiceName;
    if (!preferredName || !sorted.some((v) => v.name === preferredName)) {
      const preferred =
        sorted.find(
          (v) =>
            v.lang.toLowerCase().startsWith('id') &&
            /google|gadis|ardi/i.test(v.name)
        ) ||
        sorted.find((v) => v.lang.toLowerCase().startsWith('id')) ||
        sorted[0];
      preferredName = preferred ? preferred.name : '';
      this.selectedVoiceName = preferredName;
    }

    this.onVoicesLoaded(sorted, this.selectedVoiceName);
    return sorted;
  }

  setVoiceName(name) {
    this.selectedVoiceName = name || '';
    storage.set(STORAGE_KEYS.voiceName, this.selectedVoiceName);
  }

  setAlertCooldown(seconds) {
    const val = Math.min(30, Math.max(3, parseInt(seconds, 10) || VOICE_DEFAULTS.cooldownSec));
    this.alertCooldownSec = val;
    storage.set(STORAGE_KEYS.voiceCooldown, val);
    return val;
  }

  setDarkMaxRepeats(maxCount) {
    const val = Math.min(5, Math.max(1, parseInt(maxCount, 10) || VOICE_DEFAULTS.darkMaxRepeats));
    this.darkMaxRepeats = val;
    storage.set(STORAGE_KEYS.voiceDarkMax, val);
    this._emitDarkGuard(Date.now());
    return val;
  }

  setDarkInterval(seconds) {
    const val = Math.min(60, Math.max(4, parseInt(seconds, 10) || VOICE_DEFAULTS.darkIntervalSec));
    this.darkIntervalSec = val;
    storage.set(STORAGE_KEYS.voiceDarkInterval, val);
    this._emitDarkGuard(Date.now());
    return val;
  }

  setEnabled(enabled, announce = false) {
    this.enabled = Boolean(enabled);
    if (!this.enabled) {
      if (this.supported) window.speechSynthesis.cancel();
      this.onSpeechStatus('Asisten Suara AI dinonaktifkan.', false);
    } else if (announce) {
      this.speak('Asisten suara aktif.', true);
    }
    return this.enabled;
  }

  toggleEnabled() {
    return this.setEnabled(!this.enabled, true);
  }

  resetSessionState() {
    this.lastVoiceState = '';
  }

  /**
   * Reset manual counter suara mode gelap oleh pengguna
   */
  resetDarkCounter() {
    this.darkSpeechCount = 0;
    this.lastDarkVoiceTime = 0;
    this.brightStableSince = null;
    if (this.lastVoiceState === 'dark') {
      this.lastVoiceState = '';
    }
    this._emitDarkGuard(Date.now(), 'Counter suara mode gelap di-reset manual (0/' + this.darkMaxRepeats + ').');
  }

  isSpeaking() {
    return this.supported && window.speechSynthesis.speaking;
  }

  /**
   * Evaluasi histeresis LDR dan timer reset counter 5 detik saat terang stabil
   */
  evaluateLdrHysteresis(cahaya, batasGelap, ldrEnabled, nowMs = Date.now()) {
    this.lastBatasGelap = batasGelap;
    this.lastLdrEnabled = ldrEnabled;

    const exitThreshold = Math.max(0, batasGelap - this.hysteresisMargin);

    if (!ldrEnabled) {
      this.isHysteresisDark = false;
      this.brightStableSince = null;
      this._emitDarkGuard(nowMs);
      return {
        isDark: false,
        exitThreshold,
        brightStableMs: 0,
        hysteresisLabel: 'Sensor LDR Nonaktif',
      };
    }

    if (cahaya > batasGelap) {
      // Masuk / bertahan di kondisi gelap
      this.isHysteresisDark = true;
      this.brightStableSince = null;
    } else if (cahaya < exitThreshold) {
      // Di bawah ambang keluar histeresis (misal < 540)
      if (this.brightStableSince === null) {
        this.brightStableSince = nowMs;
      }
      const stableMs = nowMs - this.brightStableSince;

      // Baru dianggap kembali terang setelah stabil >= 2 detik
      if (this.isHysteresisDark && stableMs >= this.brightConfirmMs) {
        this.isHysteresisDark = false;
      }

      // Reset darkSpeechCount hanya setelah terang stabil >= 5 detik
      if (this.darkSpeechCount > 0 && stableMs >= this.brightResetCountMs) {
        this.darkSpeechCount = 0;
        this.lastDarkVoiceTime = 0;
      }
    } else {
      // Berada di zona deadband [batasGelap - 60 .. batasGelap]: pertahankan status terakhir
      this.brightStableSince = null;
    }

    const brightStableMs = this.brightStableSince !== null ? nowMs - this.brightStableSince : 0;

    let hysteresisLabel = 'Terang Stabil';
    if (this.isHysteresisDark && brightStableMs > 0 && brightStableMs < this.brightConfirmMs) {
      const rem = ((this.brightConfirmMs - brightStableMs) / 1000).toFixed(1);
      hysteresisLabel = `Verifikasi Terang (${rem}d)`;
    } else if (this.isHysteresisDark) {
      hysteresisLabel = `Gelap Terkunci (Keluar < ${exitThreshold})`;
    } else if (this.darkSpeechCount > 0 && brightStableMs > 0 && brightStableMs < this.brightResetCountMs) {
      const rem = ((this.brightResetCountMs - brightStableMs) / 1000).toFixed(1);
      hysteresisLabel = `Reset Counter dlm ${rem}d`;
    }

    this._emitDarkGuard(nowMs, null, hysteresisLabel);

    return {
      isDark: this.isHysteresisDark,
      exitThreshold,
      brightStableMs,
      hysteresisLabel,
    };
  }

  _emitDarkGuard(nowMs = Date.now(), customMessage = null, hysteresisLabel = null) {
    const max = this.darkMaxRepeats;
    const count = this.darkSpeechCount;
    const silenced = count >= max;
    const exitThreshold = Math.max(0, this.lastBatasGelap - this.hysteresisMargin);

    let statusText;
    if (customMessage) {
      statusText = customMessage;
    } else if (silenced) {
      statusText = `Batas suara mode gelap tercapai (${count}/${max}) — Mode Senyap`;
    } else if (this.isHysteresisDark) {
      statusText = `Mode Gelap Aktif: Ucapan ${count}/${max} (Jeda ${this.darkIntervalSec}d)`;
    } else if (count > 0 && this.brightStableSince !== null) {
      const elapsedSec = Math.min(5, (nowMs - this.brightStableSince) / 1000).toFixed(1);
      statusText = `Terang terdeteksi — Menunggu stabilitas reset counter (${elapsedSec}/5.0d)`;
    } else {
      statusText = `Siaga Mode Gelap: ${count}/${max} ucapan (Jeda ${this.darkIntervalSec}d)`;
    }

    this.onDarkGuardUpdate({
      count,
      max,
      silenced,
      isDark: this.isHysteresisDark,
      exitThreshold,
      enterThreshold: this.lastBatasGelap,
      statusText,
      hysteresisLabel:
        hysteresisLabel ||
        (!this.lastLdrEnabled
          ? 'Sensor LDR Nonaktif'
          : this.isHysteresisDark
          ? `Gelap Terkunci (< ${exitThreshold} u/ Terang)`
          : `Terang (> ${this.lastBatasGelap} u/ Gelap)`),
    });
  }

  getScript(stateKey, jarak, themeMode = 'stick') {
    if (themeMode === 'flood') {
      if (stateKey === 'danger') {
        return 'Peringatan bahaya. Terdeteksi luapan atau genangan air tinggi.';
      }
      if (stateKey === 'warn') {
        return `Perhatian. Permukaan air meningkat, berjarak ${jarak} sentimeter dari sensor.`;
      }
      if (stateKey === 'dark') {
        return 'Suasana gelap terdeteksi. Mengaktifkan lampu LED indikator.';
      }
      return 'Kondisi pemantauan kembali aman.';
    }

    if (stateKey === 'danger') {
      return 'Peringatan. Ada genangan air di depan.';
    }
    if (stateKey === 'warn') {
      return `Perhatian. Sensor terdeteksi suatu halangan atau benda di depan, berjarak ${jarak} sentimeter.`;
    }
    if (stateKey === 'dark') {
      return 'Suasana gelap terdeteksi. Mengaktifkan lampu LED karena suasana gelap.';
    }
    return 'Jalur kembali aman.';
  }

  speak(text, forceInterrupt = false) {
    if (!this.enabled || !this.supported) return false;

    if (forceInterrupt) {
      window.speechSynthesis.cancel();
    } else if (window.speechSynthesis.speaking) {
      return false;
    }

    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'id-ID';
    utter.rate = 1.02;
    utter.pitch = 1.0;
    utter.volume = 1.0;

    const chosenVoice =
      this.availableVoices.find((v) => v.name === this.selectedVoiceName) ||
      this.availableVoices.find((v) => v.lang.toLowerCase().startsWith('id'));
    if (chosenVoice) utter.voice = chosenVoice;

    utter.onstart = () => {
      this.onSpeechStatus(`Sedang berbicara: "${text}"`, true);
    };
    utter.onend = () => {
      this.onSpeechStatus('Siap memantau kondisi sensor.', false);
    };
    utter.onerror = () => {
      this.onSpeechStatus('Siap memantau kondisi sensor.', false);
    };

    window.speechSynthesis.speak(utter);
    return true;
  }

  /**
   * Tangani pembacaan status prioritas sensor dengan anti-spam ketat untuk mode gelap
   */
  handleState({ stateKey, jarak, themeMode = 'stick', nowMs = Date.now() }) {
    if (!this.enabled) {
      this._emitDarkGuard(nowMs);
      return;
    }

    const stateChanged = stateKey !== this.lastVoiceState;

    if (stateKey === 'danger' || stateKey === 'warn') {
      const cooldownMs = this.alertCooldownSec * 1000;
      if (stateChanged || (nowMs - this.lastAlertVoiceTime >= cooldownMs && !this.isSpeaking())) {
        this.lastAlertVoiceTime = nowMs;
        this.lastVoiceState = stateKey;
        this.speak(this.getScript(stateKey, jarak, themeMode), stateChanged);
      }
      this._emitDarkGuard(nowMs);
      return;
    }

    if (stateKey === 'dark') {
      // Cek apakah batas pengulangan suara mode gelap sudah tercapai (Mode Senyap)
      if (this.darkSpeechCount >= this.darkMaxRepeats) {
        this.lastVoiceState = 'dark';
        this._emitDarkGuard(nowMs);
        return;
      }

      const darkIntervalMs = this.darkIntervalSec * 1000;
      const intervalElapsed = this.lastDarkVoiceTime === 0 || nowMs - this.lastDarkVoiceTime >= darkIntervalMs;
      const shouldSpeak =
        (this.darkSpeechCount === 0 && (stateChanged || this.lastDarkVoiceTime === 0)) ||
        (intervalElapsed && !this.isSpeaking());

      if (shouldSpeak) {
        this.darkSpeechCount += 1;
        this.lastDarkVoiceTime = nowMs;
        this.lastVoiceState = 'dark';
        const interrupt = stateChanged && this.darkSpeechCount === 1;
        this.speak(this.getScript('dark', jarak, themeMode), interrupt);
      } else {
        this.lastVoiceState = 'dark';
      }

      this._emitDarkGuard(nowMs);
      return;
    }

    if (stateKey === 'safe') {
      if (stateChanged && this.lastVoiceState !== '') {
        this.lastVoiceState = 'safe';
        this.speak(this.getScript('safe', jarak, themeMode), false);
      } else {
        this.lastVoiceState = 'safe';
      }
      this._emitDarkGuard(nowMs);
    }
  }

  testSpeech(stateKey, themeMode = 'stick') {
    this.enabled = true;
    const sampleDist = stateKey === 'warn' ? 25 : stateKey === 'danger' ? 50 : 80;
    this.speak(this.getScript(stateKey, sampleDist, themeMode), true);
  }
}
