/**
 * team.js — Data & Controller Section "Tim Kami" (6 Anggota Kelompok 3)
 * Smart Blind Stick — Pendidikan Teknologi Informasi, FKIP Universitas Lampung
 *
 * Cara mengganti profil anggota:
 * 1. Ubah properti `name`, `npm`, `role`, `shortContribution`, `bio`, `tasks`, dan `links` di array TEAM_MEMBERS.
 * 2. Simpan foto anggota di folder `assets/team/` dengan nama `anggota-1.jpg` s/d `anggota-6.jpg`.
 *    Foto akan otomatis tampil menggantikan avatar inisial fallback.
 */

export const TEAM_MEMBERS = [
  {
    id: 'anggota-1',
    name: 'M.Fahrudin',
    npm: '2413025036',
    role: 'IoT & Web Developer',
    accent: 'violet',
    photo: './assets/team/anggota-1.jpeg',
    avatarGradient: 'linear-gradient(135deg, #5B21B6 0%, #8B5CF6 52%, #A78BFA 100%)',
    shortContribution:
      'Merancang arsitektur web dashboard, integrasi Web Serial & MQTT, serta visualisasi 3D interaktif.',
    bio: 'Bertanggung jawab membangun sistem pemantauan berbasis web untuk Smart Blind Stick, mulai dari komunikasi serial USB dua arah, jembatan data MQTT HiveMQ, hingga pemandu suara dan model 3D langsung di browser.',
    tasks: [
      'Membangun antarmuka dashboard Liquid Glass (Dark & Light Mode).',
      'Mengintegrasikan koneksi Web Serial API, broker MQTT, dan Mode Simulasi.',
      'Mengembangkan visualisasi 3D Digital Twin serta sistem pemandu suara.',
    ],
    links: {
      github: 'https://github.com/',
      instagram: 'https://instagram.com/',
      email: 'mailto:kelompok3.pti@students.unila.ac.id',
    },
  },
  {
    id: 'anggota-2',
    name: 'Fida Enjellia Anggoroning Ayu',
    npm: '2413025034',
    role: 'Hardware & Rangkaian',
    accent: 'sky',
    photo: './assets/team/anggota-2.jpeg',
    avatarGradient: 'linear-gradient(135deg, #075985 0%, #0EA5E9 52%, #38BDF8 100%)',
    shortContribution:
      'Menyusun rangkaian sensor ultrasonik, sensor air, LDR, buzzer, dan penempatan komponen pada tongkat.',
    bio: 'Fokus pada perancangan skematik elektronika, jalur daya yang stabil, serta perakitan fisik sensor HC-SR04, Water Level, dan LDR agar kokoh dan nyaman digenggam pengguna.',
    tasks: [
      'Merancang skematik pengkabelan Arduino, sensor, LED indikator, dan buzzer.',
      'Merakit dudukan sensor pada bodi tongkat agar sudut deteksi optimal.',
      'Memastikan jalur catu daya dan proteksi kabel rapi serta tahan pakai.',
    ],
    links: {
      github: '',
      instagram: '',
      email: '',
    },
  },
  {
    id: 'anggota-3',
    name: 'Tiara Dwi Priliantika',
    npm: '2413025060',
    role: 'Firmware Arduino',
    accent: 'amber',
    photo: './assets/team/anggota-3.jpeg',
    avatarGradient: 'linear-gradient(135deg, #92400E 0%, #F59E0B 52%, #FBBF24 100%)',
    shortContribution:
      'Mengembangkan program mikrokontroler Arduino untuk pembacaan sensor cepat dan kontrol alarm dua arah.',
    bio: 'Menulis kode firmware pada papan Arduino untuk membaca data jarak, ketinggian air, dan intensitas cahaya secara stabil, sekaligus menangani perintah serial dari dashboard web.',
    tasks: [
      'Mengimplementasikan pembacaan HC-SR04, pin analog A0/A1, serta filter derau.',
      'Mengatur logika prioritas alarm buzzer dan penyalaan lampu LED otomatis.',
      'Menyusun format output data serial JSON agar ringan diproses bridge & web.',
    ],
    links: {
      github: '',
      instagram: '',
      email: '',
    },
  },
  {
    id: 'anggota-4',
    name: 'siti nur aida',
    npm: '2413025016',
    role: 'UI/UX & Dokumentasi',
    accent: 'coral',
    photo: './assets/team/anggota-4.jpeg',
    avatarGradient: 'linear-gradient(135deg, #9F1239 0%, #F43F5E 52%, #FB7185 100%)',
    shortContribution:
      'Menyusun desain tampilan antarmuka, keterbacaan informasi, serta dokumentasi laporan proyek.',
    bio: 'Menjaga konsistensi visual, tata letak responsif di layar komputer maupun ponsel, serta mendokumentasikan seluruh alur kerja sistem untuk keperluan presentasi akademik.',
    tasks: [
      'Menyusun struktur navigasi, hierarki warna semantik, dan kenyamanan baca.',
      'Menyiapkan laporan akhir, panduan penggunaan alat, dan materi presentasi.',
      'Mengevaluasi kemudahan penggunaan antarmuka bagi pendamping pengguna.',
    ],
    links: {
      github: '',
      instagram: '',
      email: '',
    },
  },
  {
    id: 'anggota-5',
    name: 'Fatih Fairuz Naadhir',
    npm: '2413025070',
    role: 'Pengujian & Kalibrasi',
    accent: 'emerald',
    photo: './assets/team/anggota-5.jpeg',
    avatarGradient: 'linear-gradient(135deg, #065F46 0%, #10B981 52%, #34D399 100%)',
    shortContribution:
      'Menguji akurasi jarak ultrasonik, sensitivitas genangan air, serta ambang gelap sensor LDR.',
    bio: 'Melakukan serangkaian uji coba di kondisi terang, gelap, kering, dan berair untuk menentukan nilai ambang batas paling akurat serta menguji keandalan peringatan suara.',
    tasks: [
      'Mengkalibrasi ambang deteksi jarak halangan (cm) di berbagai permukaan.',
      'Menguji respon sensor air dan histeresis LDR agar tidak memicu alarm palsu.',
      'Merekam hasil pengujian dan mengekspor log data untuk analisis akurasi.',
    ],
    links: {
      github: '',
      instagram: '',
      email: '',
    },
  },
  {
    id: 'anggota-6',
    name: 'Naufal Yudhistira',
    npm: '2413025010',
    role: 'Integrasi Sistem',
    accent: 'teal',
    photo: './assets/team/anggota-6.jpeg',
    avatarGradient: 'linear-gradient(135deg, #115E59 0%, #14B8A6 52%, #2DD4BF 100%)',
    shortContribution:
      'Menghubungkan Python Bridge, broker MQTT, serta pengiriman peringatan otomatis ke WhatsApp & Telegram.',
    bio: 'Memastikan seluruh rantai komunikasi dari perangkat keras Arduino, skrip jembatan Python, server MQTT, hingga notifikasi darurat ke ponsel pendamping berjalan sinkron.',
    tasks: [
      'Menyiapkan skrip bridge.py untuk meneruskan data USB Arduino ke MQTT.',
      'Menguji pengiriman pesan otomatis via Fonnte WhatsApp dan Telegram Bot.',
      'Memastikan pemulihan koneksi otomatis saat jaringan sempat terputus.',
    ],
    links: {
      github: '',
      instagram: '',
      email: '',
    },
  },
];

function getInitials(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'K3';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  const last = parts[parts.length - 1];
  // Jika placeholder "Nama Anggota 2", tampilkan "A2" agar rapi & informatif
  if (/^\d+$/.test(last) && parts.length >= 2) {
    return `${parts[parts.length - 2][0].toUpperCase()}${last}`;
  }
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function createSocialIconsMarkup(links = {}) {
  const items = [
    {
      key: 'github',
      label: 'GitHub',
      url: links.github || '',
      svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4"/><path d="M9 18c-4.51 2-5-2-7-2"/></svg>`,
    },
    {
      key: 'instagram',
      label: 'Instagram',
      url: links.instagram || '',
      svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="20" x="2" y="2" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" x2="17.51" y1="6.5" y2="6.5"/></svg>`,
    },
    {
      key: 'email',
      label: 'Email',
      url: links.email || '',
      svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>`,
    },
  ];

  return items
    .map((item) => {
      const hasUrl = Boolean(item.url);
      const attrs = hasUrl
        ? `href="${item.url}" target="${item.key === 'email' ? '_self' : '_blank'}" rel="noopener noreferrer"`
        : `href="#tim-kami" data-placeholder-link="true" aria-disabled="true"`;
      const title = hasUrl ? item.label : `${item.label} (belum diisi)`;
      const style = hasUrl ? '' : ' style="opacity: 0.45;"';
      return `<a class="team-social-btn" ${attrs} title="${title}" aria-label="${title}"${style}>${item.svg}</a>`;
    })
    .join('');
}

function bindImageFallback(frameEl, imgEl) {
  if (!frameEl || !imgEl) return;

  const showFallback = (isError = false) => {
    frameEl.classList.add('is-fallback');
    frameEl.classList.toggle('is-error', isError);
    imgEl.style.opacity = '0';
  };

  const showPhoto = () => {
    if (imgEl.naturalWidth > 0) {
      frameEl.classList.remove('is-fallback', 'is-error');
      imgEl.style.opacity = '1';
    } else {
      showFallback(true);
    }
  };

  imgEl.addEventListener('load', showPhoto);
  imgEl.addEventListener('error', () => showFallback(true));

  if (imgEl.complete && imgEl.naturalWidth > 0) {
    showPhoto();
  }
}

export class TeamSection {
  constructor({ gridEl, modalEl, modalBodyEl, modalCloseBtn, onAfterRender }) {
    this.gridEl = gridEl;
    this.modalEl = modalEl;
    this.modalBodyEl = modalBodyEl;
    this.modalCloseBtn = modalCloseBtn;
    this.onAfterRender = onAfterRender || (() => {});

    this._renderGrid();
    this._bindModalEvents();
  }

  _renderGrid() {
    if (!this.gridEl) return;
    this.gridEl.innerHTML = '';

    const frag = document.createDocumentFragment();

    TEAM_MEMBERS.forEach((member) => {
      const initials = getInitials(member.name);
      const card = document.createElement('article');
      card.className = 'team-card';
      card.setAttribute('data-glass-sheen', '');
      card.setAttribute('data-accent', member.accent);
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');
      card.setAttribute('aria-label', `Lihat detail profil ${member.name}, ${member.role}`);

      card.innerHTML = `
        <div class="team-photo-frame is-fallback">
          <div class="team-photo-fallback" style="--avatar-grad: ${member.avatarGradient};" aria-hidden="true">
            <span class="team-initials">${initials}</span>
          </div>
          <img
            class="team-photo-img"
            src="${member.photo}"
            alt="Foto ${member.name}"
            loading="lazy"
            decoding="async"
            style="opacity: 0;"
          />
          <span class="team-photo-badge">Foto belum dipasang</span>
        </div>

        <div class="team-card-body">
          <div class="team-meta-row">
            <span class="team-role-badge role-${member.accent}">${member.role}</span>
            <span class="team-npm-chip">NPM ${member.npm}</span>
          </div>

          <h3 class="team-name">${member.name}</h3>
          <p class="team-desc">${member.shortContribution}</p>

          <div class="team-card-foot">
            <div class="team-socials">${createSocialIconsMarkup(member.links)}</div>
            <span class="team-detail-hint">
              <span>Detail</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M5 12h14" />
                <path d="m12 5 7 7-7 7" />
              </svg>
            </span>
          </div>
        </div>
      `;

      const frameEl = card.querySelector('.team-photo-frame');
      const imgEl = card.querySelector('.team-photo-img');
      bindImageFallback(frameEl, imgEl);

      // Jangan buka modal saat klik tautan sosial
      card.querySelectorAll('.team-social-btn').forEach((linkEl) => {
        linkEl.addEventListener('click', (e) => {
          e.stopPropagation();
          if (linkEl.dataset.placeholderLink === 'true') {
            e.preventDefault();
          }
        });
      });

      card.addEventListener('click', () => this.openModal(member));
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.openModal(member);
        }
      });

      frag.appendChild(card);
    });

    this.gridEl.appendChild(frag);
    this.onAfterRender();
  }

  _bindModalEvents() {
    this.modalCloseBtn?.addEventListener('click', () => this.closeModal());
    this.modalEl?.addEventListener('click', (e) => {
      if (e.target === this.modalEl) this.closeModal();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.modalEl?.classList.contains('open')) {
        this.closeModal();
      }
    });
  }

  openModal(member) {
    if (!this.modalEl || !this.modalBodyEl || !member) return;
    const initials = getInitials(member.name);

    const tasksMarkup = (member.tasks || [])
      .map((t) => `<li><span class="team-task-dot" aria-hidden="true"></span><span>${t}</span></li>`)
      .join('');

    this.modalBodyEl.innerHTML = `
      <div class="team-modal-hero">
        <div class="team-photo-frame team-modal-avatar is-fallback">
          <div class="team-photo-fallback" style="--avatar-grad: ${member.avatarGradient};" aria-hidden="true">
            <span class="team-initials">${initials}</span>
          </div>
          <img
            class="team-photo-img"
            src="${member.photo}"
            alt="Foto ${member.name}"
            loading="lazy"
            decoding="async"
            style="opacity: 0;"
          />
        </div>
        <div class="team-modal-info">
          <h3 id="teamModalTitle" class="team-modal-name">${member.name}</h3>
          <div class="team-modal-chips">
            <span class="team-role-badge role-${member.accent}">${member.role}</span>
            <span class="team-npm-chip">NPM ${member.npm}</span>
          </div>
        </div>
      </div>

      <div class="team-modal-section">
        <span class="team-modal-label">Ringkasan Peran</span>
        <p class="team-modal-bio">${member.bio}</p>
      </div>

      <div class="team-modal-section">
        <span class="team-modal-label">Kontribusi pada Smart Blind Stick</span>
        <ul class="team-task-list">${tasksMarkup}</ul>
      </div>

      <div class="team-modal-foot">
        <div class="team-socials">${createSocialIconsMarkup(member.links)}</div>
        <span class="team-modal-hint">Kelompok 3 &middot; PTI Universitas Lampung</span>
      </div>
    `;

    const frameEl = this.modalBodyEl.querySelector('.team-photo-frame');
    const imgEl = this.modalBodyEl.querySelector('.team-photo-img');
    bindImageFallback(frameEl, imgEl);

    this.modalBodyEl.querySelectorAll('.team-social-btn[data-placeholder-link="true"]').forEach((linkEl) => {
      linkEl.addEventListener('click', (e) => e.preventDefault());
    });

    this.modalEl.classList.add('open');
    this.modalEl.setAttribute('aria-hidden', 'false');
  }

  closeModal() {
    if (!this.modalEl) return;
    this.modalEl.classList.remove('open');
    this.modalEl.setAttribute('aria-hidden', 'true');
  }
}
