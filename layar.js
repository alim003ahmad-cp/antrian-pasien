// ============================================================
// layar.js - logika halaman LAYAR ANTRIAN (terbuka untuk umum)
//
// Fungsi halaman ini:
//   1. Menampilkan nomor yang sedang dipanggil di setiap poli.
//   2. Membunyikan suara saat ada panggilan baru (bisa di-mute).
//   3. Menampilkan "Semua antrian telah selesai" kalau semua pasien
//      yang terdaftar hari ini sudah selesai dilayani.
//
// Data yang dibaca (tanpa nama pasien, jadi aman untuk umum):
//   counter/<tanggal>/<kodePoli>  = jumlah pasien terdaftar
//   panggil/<tanggal>/<kodePoli>  = nomor, waktu, selesai, aktif
//
// Catatan: browser melarang suara otomatis sebelum halaman diklik.
// Karena itu ada tombol "Aktifkan suara" yang diklik sekali.
// ============================================================

const app = byId("app");

let today = null;
let panggilData = {};            // panggilan tiap poli
let counts = {};                 // jumlah pendaftar tiap poli
const muat = { panggil: false, counter: false };   // sudah menerima data pertama?
const terakhir = {};             // waktu panggilan terakhir yang sudah diproses, per poli
let selesaiSebelumnya = null;    // status "semua selesai" pada pengecekan sebelumnya
let sorot = null;                // poli yang baru dipanggil (kotaknya berkedip)
let suaraSiap = false;           // suara sudah pernah diaktifkan lewat klik
let suaraAktif = false;          // true = suara menyala, false = mute
let audioCtx = null;

app.innerHTML = '<p class="muted">Menghubungkan ke server...</p>';

muatOffset().then(() => {
  today = kunciTanggal();

  db.ref("panggil/" + today).on("value", (s) => {
    panggilData = s.val() || {};
    if (!muat.panggil) {
      // Data pertama hanya dicatat, tidak dibunyikan (supaya tidak ada
      // suara panggilan lama saat halaman baru dibuka)
      muat.panggil = true;
      POLI.forEach((p) => { terakhir[p.kode] = (panggilData[p.kode] || {}).waktu || 0; });
    } else {
      cekPanggilan();
    }
    cekSelesai();
    render();
  });

  db.ref("counter/" + today).on("value", (s) => {
    counts = s.val() || {};
    muat.counter = true;
    cekSelesai();
    render();
  });

  // Ganti hari -> muat ulang halaman supaya antrian baru dimulai
  setInterval(() => { if (kunciTanggal() !== today) location.reload(); }, 60000);
});

// ---------- Menghitung status ----------
function totalDaftar() {
  return POLI.reduce((n, p) => n + (counts[p.kode] || 0), 0);
}
function jumlahSelesai(kode) {
  const c = panggilData[kode];
  return Math.min(counts[kode] || 0, (c && c.selesai) || 0);
}
function semuaSelesai() {
  const total = totalDaftar();
  const selesai = POLI.reduce((n, p) => n + jumlahSelesai(p.kode), 0);
  return total > 0 && selesai >= total;
}

// ---------- Mendeteksi panggilan baru ----------
// Panggilan baru = waktu panggilan berubah dan masih aktif.
// "Panggil ulang" juga mengubah waktu, jadi ikut dibunyikan lagi.
function cekPanggilan() {
  POLI.forEach((p) => {
    const c = panggilData[p.kode];
    if (!c) return;
    if (c.aktif && c.waktu > (terakhir[p.kode] || 0)) {
      umumkan("Nomor antrian " + p.kode + " " + c.nomor + ", silakan menuju " + p.nama);
      sorot = p.kode;
      setTimeout(() => { if (sorot === p.kode) { sorot = null; render(); } }, 12000);
    }
    terakhir[p.kode] = c.waktu;
  });
}

// Mengumumkan sekali saat semua antrian berubah dari "belum" menjadi "selesai"
function cekSelesai() {
  if (!muat.panggil || !muat.counter) return;
  const sekarang = semuaSelesai();
  if (selesaiSebelumnya !== null && sekarang && !selesaiSebelumnya) {
    umumkan("Seluruh antrian hari ini telah selesai. Terima kasih.");
  }
  selesaiSebelumnya = sekarang;
}

// ---------- Suara ----------
function chime() {
  if (!audioCtx) return;
  const t0 = audioCtx.currentTime;
  [660, 880].forEach((frekuensi, i) => {
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    const mulaiNada = t0 + i * 0.3;
    o.type = "sine";
    o.frequency.value = frekuensi;
    g.gain.setValueAtTime(0.0001, mulaiNada);
    g.gain.exponentialRampToValueAtTime(0.3, mulaiNada + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, mulaiNada + 0.5);
    o.connect(g);
    g.connect(audioCtx.destination);
    o.start(mulaiNada);
    o.stop(mulaiNada + 0.55);
  });
}

function ucapkan(teks) {
  if (!suaraAktif || !window.speechSynthesis) return;
  const u = new SpeechSynthesisUtterance(teks);
  u.lang = "id-ID";
  u.rate = 0.9;
  const suaraId = speechSynthesis.getVoices().find((v) => v.lang && v.lang.toLowerCase().startsWith("id"));
  if (suaraId) u.voice = suaraId;
  speechSynthesis.speak(u);
}

function umumkan(teks) {
  if (!suaraAktif) return;
  chime();
  setTimeout(() => ucapkan(teks), 800); // beri jeda setelah nada
}

function tombolSuara() {
  if (!suaraSiap) return '<button id="suaraBtn" class="btn small">🔊 Klik untuk mengaktifkan suara</button>';
  return suaraAktif
    ? '<button id="suaraBtn" class="btn ghost small">🔇 Matikan suara (mute)</button>'
    : '<button id="suaraBtn" class="btn small">🔊 Nyalakan suara</button>';
}

app.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b || b.id !== "suaraBtn") return;
  if (!suaraSiap) {
    // Klik pertama: izin suara dari browser, jadi buat audio di sini
    suaraSiap = true;
    suaraAktif = true;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
    chime();
    setTimeout(() => ucapkan("Suara pemanggilan antrian diaktifkan"), 800);
  } else {
    suaraAktif = !suaraAktif;
    if (!suaraAktif && window.speechSynthesis) speechSynthesis.cancel();
    if (suaraAktif && audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  }
  render();
});

// ---------- Tampilan ----------
function render() {
  if (!today || !muat.panggil || !muat.counter) return;
  const selesaiSemua = semuaSelesai();

  let html =
    '<div class="ophead"><div><h1>📢 Layar Antrian ' + escapeHtml(NAMA_PUSKESMAS) + "</h1>" +
    '<div class="muted">' + tanggalPanjang(today) + "</div></div>" +
    '<div class="suarabar">' + tombolSuara() + "</div></div>";

  if (!suaraSiap) {
    html += '<p class="muted">Klik tombol di atas satu kali agar suara pemanggilan bisa terdengar.</p>';
  }

  if (selesaiSemua) {
    html += '<div class="donebanner">✅ Semua antrian hari ini telah selesai. Terima kasih.</div>';
  } else if (totalDaftar() === 0) {
    html += '<div class="infobox">Belum ada antrian hari ini.</div>';
  }

  html += '<div class="boardgrid tv">' + POLI.map(boardHTML).join("") + "</div>";
  app.innerHTML = html;
}

function boardHTML(p) {
  const c = panggilData[p.kode];
  const total = counts[p.kode] || 0;
  const selesai = jumlahSelesai(p.kode);
  const aktif = !!(c && c.aktif);
  const sisa = Math.max(0, total - selesai - (aktif ? 1 : 0));

  let keterangan = "Belum ada yang dipanggil";
  if (aktif) keterangan = "Sedang dipanggil";
  else if (total > 0 && selesai >= total) keterangan = "Semua selesai";
  else if (c) keterangan = "Menunggu panggilan berikutnya";

  return '<div class="boarditem' + (sorot === p.kode ? " flash" : "") + '">' +
    '<div class="bname">' + escapeHtml(p.nama) + "</div>" +
    '<div class="bcall">' + (aktif ? formatNomor(p.kode, c.nomor) : "—") + "</div>" +
    '<div class="muted">' + keterangan + "</div>" +
    '<div class="bfoot">Menunggu <b>' + sisa + "</b> · Selesai <b>" + selesai + "</b> · Total <b>" + total + "</b></div>" +
    "</div>";
}
