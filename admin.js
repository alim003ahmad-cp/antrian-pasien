// ============================================================
// admin.js - logika halaman ADMIN
//
// Alur:
//   1. Login dengan username dan password (Firebase Authentication).
//   2. Antrian hari ini dibaca dari database dan dikelompokkan per poli.
//   3. Tombol "Panggil berikutnya" memanggil pasien dengan nomor terkecil
//      yang masih menunggu, sehingga sisa antrian berkurang satu.
//      Pasien yang sebelumnya dipanggil otomatis ditandai selesai.
//   4. Saat tanggal berganti, panel otomatis pindah ke data hari baru
//      (nomor mulai dari 1 lagi).
//   5. LEWATI: kalau pasien yang dipanggil tidak ada di tempat, admin
//      menekan "Lewati". Pasien itu masuk ke daftar "Dilewati" dan antrian
//      langsung lanjut ke pasien berikutnya. Setelah semua pasien yang
//      menunggu selesai dipanggil, admin memanggil pasien yang dilewati
//      lewat tombol "Panggil" di daftar tersebut.
//   6. SUARA: setiap kali admin menekan "Panggil berikutnya" atau
//      "Panggil ulang", browser admin mengucapkan, misalnya:
//      "Antrian U 1, Poli Umum." (memakai Web Speech API bawaan browser).
// ============================================================

const app = document.getElementById("app");
const gate = document.getElementById("gate");
const auth = firebase.auth();

let started = false;
let today = null;       // kunci tanggal yang sedang ditampilkan
let data = {};          // antrian hari ini: { kodePoli: { idPasien: {...} } }
let refAntrian = null;
let refPanggil = null;
let panggilNow = {};    // data panggilan hari ini: { kodePoli: { nomor, waktu, maju } }
let userLabel = "";
let errorBanner = "";

// ---------- Login ----------
document.getElementById("loginBtn").onclick = login;
["username", "password"].forEach((id) => {
  document.getElementById(id).addEventListener("keydown", (e) => { if (e.key === "Enter") login(); });
});

function login() {
  const u = document.getElementById("username").value.trim().toLowerCase();
  const p = document.getElementById("password").value;
  const err = document.getElementById("loginErr");
  if (!u || !p) { err.textContent = "Isi username dan password."; return; }
  err.textContent = "Memeriksa...";
  auth.signInWithEmailAndPassword(u + ADMIN_EMAIL_DOMAIN, p).catch((e) => {
    err.textContent = pesanLogin(e);
  });
}

function pesanLogin(e) {
  switch (e.code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
    case "auth/invalid-login-credentials":
      return "Username atau password salah.";
    case "auth/invalid-email":
      return "Username tidak valid. Pakai huruf atau angka tanpa spasi.";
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

// Dipanggil otomatis setiap status login berubah
auth.onAuthStateChanged((user) => {
  if (user) {
    startAdmin(user);
  } else {
    gate.style.display = "block";
    app.style.display = "none";
  }
});

function startAdmin(user) {
  gate.style.display = "none";
  app.style.display = "block";
  if (started) return;
  started = true;
  userLabel = "Login: " + (user.email || "").replace(ADMIN_EMAIL_DOMAIN, "");
  app.innerHTML = '<p class="muted">Memuat antrian...</p>';

  muatOffset().then(() => {
    attachToday();
    // Cek ganti hari tiap 30 detik
    setInterval(() => { if (today && kunciTanggal() !== today) attachToday(); }, 30000);
  });
}

// Mulai membaca antrian untuk tanggal hari ini
function attachToday() {
  if (refAntrian) refAntrian.off();
  if (refPanggil) refPanggil.off();
  today = kunciTanggal();
  data = {};
  panggilNow = {};
  errorBanner = "";
  refPanggil = db.ref("panggil/" + today);
  refPanggil.on("value", (s) => { panggilNow = s.val() || {}; });
  refAntrian = db.ref("antrian/" + today);
  refAntrian.on("value", (s) => { data = s.val() || {}; render(); }, (err) => {
    errorBanner = pesanDb(err);
    render();
  });
  render();
}

function pesanDb(err) {
  if (err && (err.code === "PERMISSION_DENIED" || /permission/i.test(err.message || ""))) {
    return "Akses ditolak oleh aturan database. Pastikan Rules sudah diperbarui dan kamu login sebagai admin.";
  }
  return "Terjadi kesalahan: " + ((err && err.message) || err);
}

// ---------- Suara panggilan ----------
const SUARA_DIDUKUNG = "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;

// Mencari suara bahasa Indonesia yang terpasang di perangkat (kalau ada)
function cariSuaraIndonesia() {
  const daftar = window.speechSynthesis.getVoices() || [];
  return daftar.find((v) => v.lang && v.lang.toLowerCase().replace("_", "-").startsWith("id")) || null;
}

function ucapkan(teks) {
  if (!SUARA_DIDUKUNG) return;
  window.speechSynthesis.cancel(); // hentikan ucapan sebelumnya supaya tidak menumpuk
  const u = new SpeechSynthesisUtterance(teks);
  u.lang = "id-ID";
  u.rate = 0.9;
  const suara = cariSuaraIndonesia();
  if (suara) u.voice = suara;
  window.speechSynthesis.speak(u);
}

// Contoh hasil: "Antrian U 1, Poli Umum."
function ucapkanPanggilan(kode, nomor) {
  ucapkan("Antrian " + kode + " " + nomor + ", " + infoPoli(kode).nama + ".");
}

// ---------- Mengolah data ----------
function poliItems(kode) {
  return Object.entries(data[kode] || {})
    .map(([id, v]) => Object.assign({ id: id }, v))
    .sort((a, b) => a.nomor - b.nomor);
}

// Nomor tertinggi yang sudah dipanggil lewat alur biasa (bukan panggilan ulang
// pasien yang dilewati). Dipakai halaman pasien untuk menghitung "antrian di depan".
function majuTerakhir(kode, items) {
  const p = panggilNow[kode];
  if (p && p.maju !== undefined) return p.maju;
  return items.reduce((m, i) => (i.status === "menunggu" || i.status === "dilewati") ? m : Math.max(m, i.nomor), 0);
}

// ---------- Tampilan ----------
function render() {
  if (!started || !today) return;
  const total = POLI.reduce((n, p) => n + poliItems(p.kode).length, 0);

  let html =
    '<div class="ophead"><div><h1>🏥 Panel Admin Antrian</h1>' +
    '<div class="muted">' + tanggalPanjang(today) + " · Total pasien hari ini: <b>" + total + "</b></div></div>" +
    '<div class="userbar"><span class="muted">' + escapeHtml(userLabel) + "</span>" +
    '<button id="logoutBtn" class="btn ghost small">Keluar</button></div></div>';

  if (errorBanner) html += '<div class="callbanner err">' + escapeHtml(errorBanner) + "</div>";

  html += '<div class="grid">' + POLI.map(cardHTML).join("") + "</div>";
  app.innerHTML = html;
}

function cardHTML(p) {
  const items = poliItems(p.kode);
  const waiting = items.filter((i) => i.status === "menunggu");
  const current = items.find((i) => i.status === "dipanggil");
  const done = items.filter((i) => i.status === "selesai").length;
  const skipped = items.filter((i) => i.status === "dilewati");
  // Pasien yang dilewati baru boleh dipanggil setelah semua pasien menunggu selesai
  const bisaPanggilUlang = waiting.length === 0;

  const skippedHtml = skipped.length
    ? '<div class="queue"><div class="qtitle">Dilewati (belum hadir)</div>' +
      (bisaPanggilUlang ? "" : '<div class="muted">Bisa dipanggil setelah semua antrian menunggu selesai.</div>') +
      skipped.map((i) =>
        '<div class="qrow"><span class="qno">' + formatNomor(p.kode, i.nomor) + "</span>" +
        "<div><b>" + escapeHtml(i.nama) + "</b>" +
        '<div class="muted">' + escapeHtml(i.keluhan) + "</div></div>" +
        '<button class="btn ghost small" style="margin-left:auto" data-act="recall" data-kode="' + p.kode +
        '" data-id="' + escapeHtml(i.id) + '"' + (bisaPanggilUlang ? "" : " disabled") + ">📣 Panggil</button></div>"
      ).join("") + "</div>"
    : "";

  const nowHtml = current
    ? '<div class="now"><div class="muted">Sedang dipanggil</div>' +
      '<div class="nownum">' + formatNomor(p.kode, current.nomor) + "</div>" +
      "<div><b>" + escapeHtml(current.nama) + "</b></div>" +
      '<div class="muted">' + escapeHtml(current.keluhan) + "</div></div>"
    : '<div class="now empty">Belum ada yang dipanggil</div>';

  const queueHtml = waiting.length
    ? waiting.map((i) =>
        '<div class="qrow"><span class="qno">' + formatNomor(p.kode, i.nomor) + "</span>" +
        "<div><b>" + escapeHtml(i.nama) + "</b>" +
        '<div class="muted">' + escapeHtml(i.keluhan) + "</div></div></div>"
      ).join("")
    : '<div class="muted qempty">Tidak ada antrian yang menunggu</div>';

  return '<section class="poli">' +
    '<div class="poli-head"><h3>' + escapeHtml(p.nama) + '</h3><span class="kode">' + p.kode + "</span></div>" +
    nowHtml +
    '<div class="stats">' +
    "<span>Sisa antrian <b>" + waiting.length + "</b></span>" +
    "<span>Selesai <b>" + done + "</b></span>" +
    "<span>Dilewati <b>" + skipped.length + "</b></span>" +
    "<span>Total <b>" + items.length + "</b></span></div>" +
    '<div class="acts">' +
    '<button class="btn green" data-act="next" data-kode="' + p.kode + '"' + (waiting.length ? "" : " disabled") + ">📣 Panggil berikutnya</button>" +
    '<button class="btn ghost small" data-act="again" data-kode="' + p.kode + '"' + (current ? "" : " disabled") + ">🔁 Panggil ulang</button>" +
    '<button class="btn ghost small" data-act="done" data-kode="' + p.kode + '"' + (current ? "" : " disabled") + ">✔ Selesai</button>" +
    '<button class="btn ghost small" data-act="skip" data-kode="' + p.kode + '"' + (current ? "" : " disabled") + ">⏭ Lewati</button>" +
    "</div>" +
    '<div class="queue"><div class="qtitle">Daftar menunggu</div>' + queueHtml + "</div>" +
    skippedHtml +
    "</section>";
}

// ---------- Aksi tombol ----------
app.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b || b.disabled) return;
  if (b.id === "logoutBtn") {
    auth.signOut().then(() => location.reload());
  } else if (b.dataset.act) {
    aksi(b.dataset.act, b.dataset.kode, b.dataset.id);
  }
});

function aksi(act, kode, id) {
  const items = poliItems(kode);
  const waiting = items.filter((i) => i.status === "menunggu");
  const current = items.find((i) => i.status === "dipanggil");
  const base = "antrian/" + today + "/" + kode + "/";
  const panggilPath = "panggil/" + today + "/" + kode;
  const TS = firebase.database.ServerValue.TIMESTAMP;
  const up = {};

  if (act === "next") {
    if (!waiting.length) return;
    const next = waiting[0]; // nomor terkecil yang masih menunggu
    if (current) up[base + current.id + "/status"] = "selesai";
    up[base + next.id + "/status"] = "dipanggil";
    up[panggilPath] = { nomor: next.nomor, waktu: TS, maju: next.nomor };
    ucapkanPanggilan(kode, next.nomor);
  } else if (act === "again") {
    if (!current) return;
    up[panggilPath] = { nomor: current.nomor, waktu: TS, maju: majuTerakhir(kode, items) };
    ucapkanPanggilan(kode, current.nomor);
  } else if (act === "done") {
    if (!current) return;
    up[base + current.id + "/status"] = "selesai";
  } else if (act === "skip") {
    // Pasien tidak ada di tempat: masukkan ke daftar "Dilewati", lalu lanjut
    // memanggil pasien berikutnya (kalau masih ada yang menunggu).
    if (!current) return;
    up[base + current.id + "/status"] = "dilewati";
    if (waiting.length) {
      const next = waiting[0];
      up[base + next.id + "/status"] = "dipanggil";
      up[panggilPath] = { nomor: next.nomor, waktu: TS, maju: next.nomor };
      ucapkanPanggilan(kode, next.nomor);
    }
  } else if (act === "recall") {
    // Panggil pasien yang dilewati. Hanya boleh setelah semua pasien menunggu selesai.
    if (waiting.length) return;
    const target = items.find((i) => i.id === id && i.status === "dilewati");
    if (!target) return;
    if (current) up[base + current.id + "/status"] = "selesai";
    up[base + target.id + "/status"] = "dipanggil";
    up[panggilPath] = { nomor: target.nomor, waktu: TS, maju: majuTerakhir(kode, items) };
    ucapkanPanggilan(kode, target.nomor);
  }

  db.ref().update(up).catch((err) => alert(pesanDb(err)));
}
