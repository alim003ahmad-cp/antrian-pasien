// ============================================================
// common.js
// Daftar poli dan fungsi bantu yang dipakai halaman pasien
// maupun halaman admin.
// ============================================================

// Poli yang ada di puskesmas. "kode" dipakai sebagai awalan nomor (U-001)
// dan sebagai kunci di database.
const POLI = [
  { kode: "U", nama: "Poli Umum",            ket: "Pemeriksaan dan pengobatan umum" },
  { kode: "G", nama: "Poli Gigi dan Mulut",  ket: "Pemeriksaan dan perawatan gigi dan mulut" },
  { kode: "K", nama: "Poli KIA dan KB",      ket: "Kesehatan ibu dan anak, kehamilan, dan keluarga berencana" },
  { kode: "A", nama: "Poli Anak (MTBS)",     ket: "Pelayanan balita dan anak sakit" },
  { kode: "L", nama: "Poli Lansia",          ket: "Pelayanan kesehatan usia lanjut" },
  { kode: "N", nama: "Poli Gizi",            ket: "Konsultasi gizi dan status gizi" }
];

// Username admin dipetakan ke email (Firebase Authentication memakai email).
// Admin mengetik "admin", sistem memakai admin@puskesmas-admin.com
const ADMIN_EMAIL_DOMAIN = "@puskesmas-admin.com";

const NAMA_BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

// ---------- Waktu ----------
// Memakai jam server Firebase agar sama untuk semua perangkat,
// lalu dikonversi ke WITA (UTC+8). Tanggal inilah yang menjadi kunci
// antrian, sehingga antrian otomatis mulai dari 1 setiap ganti hari.
let waktuOffset = 0;
db.ref(".info/serverTimeOffset").on("value", (s) => { waktuOffset = s.val() || 0; });

function muatOffset() {
  return db.ref(".info/serverTimeOffset").once("value").then((s) => { waktuOffset = s.val() || 0; });
}
function serverSekarang() {
  return Date.now() + waktuOffset;
}
function kunciTanggal() {
  // Hasil: "2026-12-02"
  return new Date(serverSekarang() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}
function tanggalPanjang(kunci) {
  const [y, m, d] = kunci.split("-").map(Number);
  return d + " " + NAMA_BULAN[m - 1] + " " + y;
}
function jamWITA(ts) {
  const d = new Date(ts + 8 * 3600 * 1000);
  const dua = (n) => String(n).padStart(2, "0");
  return dua(d.getUTCHours()) + ":" + dua(d.getUTCMinutes()) + " WITA";
}

// ---------- Jam pendaftaran ----------
// Pasien hanya bisa mengambil nomor antrian dari pukul 06.00 sampai
// sebelum 18.00 WITA. Ubah dua angka ini kalau jamnya ingin diganti.
// (Kalau diganti, ubah juga angka di firebase-rules.json.)
const JAM_BUKA = 6;    // buka pukul 06.00
const JAM_TUTUP = 18;  // tutup pukul 18.00

function pendaftaranBuka() {
  // Jam sekarang di WITA (UTC+8), memakai jam server Firebase
  const jam = new Date(serverSekarang() + 8 * 3600 * 1000).getUTCHours();
  return jam >= JAM_BUKA && jam < JAM_TUTUP;
}

// ---------- Fungsi bantu ----------
function formatNomor(kode, n) {
  return kode + "-" + String(n).padStart(3, "0"); // contoh: U-001
}
function infoPoli(kode) {
  return POLI.find((p) => p.kode === kode) || { kode: kode, nama: kode, ket: "" };
}
// Mencegah teks dari pengguna dibaca sebagai kode HTML
function escapeHtml(t) {
  return String(t).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}
