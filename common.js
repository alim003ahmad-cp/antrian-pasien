// ============================================================
// common.js
// Data poli, jam pendaftaran, login satu sesi, dan fungsi bantu
// yang dipakai oleh ketiga halaman (pendaftar, pemanggil, layar).
// ============================================================

// Nama yang tercetak di kertas antrian dan di layar. Silakan ganti.
const NAMA_PUSKESMAS = "Puskesmas";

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

// Ada dua akun admin. Firebase Authentication memakai email, jadi
// username "pendaftar" dipetakan ke pendaftar@puskesmas-admin.com
// dan username "pemanggil" ke pemanggil@puskesmas-admin.com.
const EMAIL_DOMAIN = "@puskesmas-admin.com";
const AKUN = {
  pendaftar: { username: "pendaftar", email: "pendaftar" + EMAIL_DOMAIN, nama: "Admin Pendaftar" },
  pemanggil: { username: "pemanggil", email: "pemanggil" + EMAIL_DOMAIN, nama: "Admin Pemanggil" }
};

const NAMA_BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

function byId(id) { return document.getElementById(id); }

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
// Antrian hanya bisa didaftarkan dari pukul 06.00 sampai sebelum 18.00 WITA.
// Ubah dua angka ini kalau jamnya ingin diganti.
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

function pesanDb(err) {
  if (err && (err.code === "PERMISSION_DENIED" || /permission/i.test(err.message || ""))) {
    return "Akses ditolak oleh aturan database. Pastikan Rules sudah diperbarui dan kamu login dengan akun yang benar.";
  }
  return "Terjadi kesalahan: " + ((err && err.message) || err);
}

function pesanLogin(e) {
  switch (e.code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
    case "auth/invalid-login-credentials":
      return "Username atau password salah.";
    case "auth/operation-not-allowed":
      return "Login Email/Password belum diaktifkan di Firebase Authentication.";
    case "auth/too-many-requests":
      return "Terlalu banyak percobaan. Coba lagi beberapa menit lagi.";
    case "auth/unauthorized-domain":
      return "Domain ini belum diizinkan. Tambahkan di Authentication > Settings > Authorized domains.";
    case "auth/network-request-failed":
      return "Tidak ada koneksi internet.";
    default:
      return "Gagal masuk: " + (e.code || e.message);
  }
}

// ---------- Login dengan SATU SESI ----------
// Dipakai oleh halaman pendaftar dan pemanggil.
//
// Aturan satu sesi: satu akun hanya boleh aktif di satu perangkat.
// Cara kerjanya:
//   1. Saat login berhasil, dibuat sebuah kode sesi acak. Kode itu
//      disimpan di database (sesi/<peran>) dan di browser ini.
//   2. Setiap halaman terus memantau kode di database.
//   3. Kalau ada login baru di perangkat lain, kode di database
//      berubah. Perangkat lama melihat kodenya tidak cocok lagi,
//      lalu otomatis keluar.
//
// peran  = "pendaftar" atau "pemanggil"
// mulai  = fungsi yang dijalankan setelah login berhasil
function siapkanLogin(peran, mulai) {
  const akun = AKUN[peran];
  const auth = fbApp.auth();
  const gate = byId("gate");
  const app = byId("app");
  const kunciId = "sesiId_" + peran;      // kode sesi perangkat ini
  const sesiRef = db.ref("sesi/" + peran);
  let barusajaLogin = false;
  let sudahMulai = false;

  // Pesan dari proses sebelumnya, misalnya "dikeluarkan dari sesi"
  try {
    const m = sessionStorage.getItem("pesanGate");
    if (m) { byId("loginErr").textContent = m; sessionStorage.removeItem("pesanGate"); }
  } catch (e) { /* abaikan */ }

  byId("loginBtn").onclick = login;
  ["username", "password"].forEach((id) => {
    byId(id).addEventListener("keydown", (e) => { if (e.key === "Enter") login(); });
  });

  function tampilkanGate() {
    gate.style.display = "block";
    app.style.display = "none";
  }

  function keluarkan(pesan) {
    try {
      if (pesan) sessionStorage.setItem("pesanGate", pesan);
      localStorage.removeItem(kunciId);
    } catch (e) { /* abaikan */ }
    auth.signOut().then(() => location.reload(), () => location.reload());
  }

  function login() {
    const u = byId("username").value.trim().toLowerCase();
    const p = byId("password").value;
    const err = byId("loginErr");
    if (!u || !p) { err.textContent = "Isi username dan password."; return; }
    if (u !== akun.username) {
      err.textContent = "Halaman ini hanya untuk username \"" + akun.username + "\".";
      return;
    }
    err.textContent = "Memeriksa...";
    barusajaLogin = true;
    auth.signInWithEmailAndPassword(akun.email, p).catch((e) => {
      barusajaLogin = false;
      err.textContent = pesanLogin(e);
    });
  }

  // Dipanggil otomatis setiap status login berubah
  auth.onAuthStateChanged(async (user) => {
    if (!user) { tampilkanGate(); return; }
    if (user.email !== akun.email) { keluarkan("Akun ini bukan untuk halaman ini."); return; }

    try {
      if (barusajaLogin) {
        // Login baru: buat kode sesi baru (perangkat lain otomatis keluar)
        const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
        await sesiRef.set(id);
        localStorage.setItem(kunciId, id);
      } else {
        // Halaman dibuka ulang: cek apakah sesi ini masih yang aktif
        const tersimpan = localStorage.getItem(kunciId);
        const snap = await sesiRef.once("value");
        if (!tersimpan || snap.val() !== tersimpan) {
          keluarkan("Sesi login berakhir karena akun ini dipakai di perangkat lain. Silakan login lagi.");
          return;
        }
      }
    } catch (e) {
      barusajaLogin = false;
      byId("loginErr").textContent = pesanDb(e);
      tampilkanGate();
      return;
    }

    barusajaLogin = false;
    gate.style.display = "none";
    app.style.display = "block";
    if (sudahMulai) return;
    sudahMulai = true;

    // Pantau terus: kalau kode sesi berubah, berarti ada login baru di tempat lain
    const idSaya = localStorage.getItem(kunciId);
    sesiRef.on("value", (s) => {
      if (s.val() !== idSaya) {
        keluarkan("Akun ini sedang dipakai login di perangkat lain, jadi sesi ini diakhiri.");
      }
    });

    mulai(user);
  });

  return { keluar: () => keluarkan("") };
}
