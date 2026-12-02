// ============================================================
// pasien.js - logika halaman PASIEN
//
// Alur:
//   1. Pasien mengisi nama, poli, dan keluhan.
//   2. Sistem mengambil nomor berikutnya untuk poli itu (hari ini)
//      memakai "transaksi" Firebase, sehingga tidak ada nomor ganda.
//   3. Data pasien disimpan di database (dibaca oleh admin).
//   4. Pasien melihat tiket: nomor, nama, poli, keluhan, dan status
//      yang berubah otomatis saat admin menekan tombol panggil.
//   5. SUARA: saat admin memanggil (atau panggil ulang), halaman ini
//      mengucapkan "Antrian U 1, Poli Umum" memakai
//      Web Speech API bawaan browser. Tombol suara harus ditekan sekali
//      per kunjungan karena browser melarang suara otomatis.
//
// Struktur data di database:
//   counter/<tanggal>/<kodePoli>        = nomor terakhir yang dibagikan
//   antrian/<tanggal>/<kodePoli>/<id>   = data pasien
//   panggil/<tanggal>/<kodePoli>        = nomor yang sedang dipanggil
// ============================================================

const app = document.getElementById("app");
const boardEl = document.getElementById("board");
const TIKET_KEY = "tiketAntrian"; // tiket disimpan di browser agar tidak hilang saat refresh

let today = null;                 // kunci tanggal hari ini, misalnya "2026-12-02"
let ticket = null;                // {tgl, kode, id}
let ticketRef = null;
let panggilRef = null;
let ticketData;                   // undefined = belum dimuat, null = tidak ada
let calledData = null;            // data panggilan poli tiket ini
let lastStatus = null;
let calledAll = {};               // panggilan semua poli (untuk papan)
let counts = {};                  // jumlah pendaftar tiap poli (untuk papan)
let formBuka = true;              // status jam pendaftaran saat form terakhir ditampilkan
let suaraOn = false;              // true setelah tombol suara ditekan
let panggilDiketahui = {};        // waktu panggilan terakhir yang sudah dilihat, per poli
let panggilAwalDimuat = false;    // false sampai data panggilan pertama diterima
const SUARA_DIDUKUNG = "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;

app.innerHTML = '<p class="muted">Menghubungkan ke server...</p>';

muatOffset().then(() => {
  today = kunciTanggal();
  watchBoard();
  restoreTicket();
  // Ganti hari -> muat ulang halaman supaya antrian baru dimulai
  setInterval(() => { if (kunciTanggal() !== today) location.reload(); }, 60000);
  // Pada pukul 06.00 dan 18.00, form pendaftaran otomatis dibuka atau ditutup
  setInterval(() => {
    if (ticket) return; // sedang menampilkan tiket, jangan diganggu
    if (pendaftaranBuka() !== formBuka) renderForm();
  }, 30000);
});

// ---------- Papan "Antrian hari ini" (publik, tanpa data pasien) ----------
function watchBoard() {
  db.ref("panggil/" + today).on("value", (s) => {
    calledAll = s.val() || {};
    umumkanPanggilan(calledAll);
    renderBoard();
  });
  db.ref("counter/" + today).on("value", (s) => {
    counts = s.val() || {};
    renderBoard();
    if (ticket) renderTicket();
  });
  renderBoard();
}

function renderBoard() {
  boardEl.innerHTML =
    "<h2>📢 Antrian hari ini</h2>" +
    '<p class="muted">' + tanggalPanjang(today) + "</p>" +
    tombolSuaraHTML() +
    '<div class="boardgrid">' +
    POLI.map((p) => {
      const c = calledAll[p.kode];
      const total = counts[p.kode] || 0;
      return '<div class="boarditem">' +
        '<div class="bname">' + escapeHtml(p.nama) + "</div>" +
        '<div class="bcall">' + (c ? formatNomor(p.kode, c.nomor) : "—") + "</div>" +
        '<div class="muted">Sedang dipanggil · ' + total + " terdaftar</div>" +
        "</div>";
    }).join("") +
    "</div>";
}

// ---------- Suara panggilan ----------
function tombolSuaraHTML() {
  if (!SUARA_DIDUKUNG) {
    return '<p class="muted">Browser ini tidak mendukung suara panggilan.</p>';
  }
  return suaraOn
    ? '<button id="suaraBtn" class="btn green small">🔊 Suara panggilan AKTIF (ketuk untuk mematikan)</button>' +
      '<p class="muted">Biarkan halaman ini tetap terbuka agar panggilan terdengar.</p>'
    : '<button id="suaraBtn" class="btn ghost small">🔇 Aktifkan suara panggilan</button>';
}

boardEl.addEventListener("click", (e) => {
  if (e.target.closest("#suaraBtn")) toggleSuara();
});

function toggleSuara() {
  if (!SUARA_DIDUKUNG) return;
  suaraOn = !suaraOn;
  if (suaraOn) {
    // Ucapan percobaan sekaligus "membuka kunci" suara di browser
    ucapkan("Suara panggilan antrian aktif.");
  } else {
    window.speechSynthesis.cancel();
  }
  renderBoard();
}

// Mencari suara bahasa Indonesia yang terpasang di perangkat (kalau ada)
function cariSuaraIndonesia() {
  const daftar = window.speechSynthesis.getVoices() || [];
  return daftar.find((v) => v.lang && v.lang.toLowerCase().replace("_", "-").startsWith("id")) || null;
}

function ucapkan(teks) {
  if (!SUARA_DIDUKUNG || !suaraOn) return;
  const u = new SpeechSynthesisUtterance(teks);
  u.lang = "id-ID";
  u.rate = 0.9;
  const suara = cariSuaraIndonesia();
  if (suara) u.voice = suara;
  window.speechSynthesis.speak(u); // beberapa panggilan akan antre otomatis
}

// Membandingkan data panggilan baru dengan yang sudah dilihat.
// Waktu panggilan berubah = ada panggilan baru atau panggil ulang.
// Data pertama saat halaman dibuka hanya dicatat, tidak diucapkan.
function umumkanPanggilan(baru) {
  if (panggilAwalDimuat) {
    POLI.forEach((p) => {
      const c = baru[p.kode];
      if (c && c.waktu !== panggilDiketahui[p.kode]) {
        ucapkan("Antrian " + p.kode + " " + c.nomor + ", " + p.nama + ".");
      }
    });
  }
  POLI.forEach((p) => {
    panggilDiketahui[p.kode] = baru[p.kode] ? baru[p.kode].waktu : null;
  });
  panggilAwalDimuat = true;
}

// ---------- Tiket tersimpan ----------
function restoreTicket() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(TIKET_KEY) || "null"); } catch (e) { saved = null; }
  if (saved && saved.tgl === today) {
    ticket = saved;
    showTicket();
  } else {
    try { localStorage.removeItem(TIKET_KEY); } catch (e) { /* abaikan */ }
    renderForm();
  }
}

// ---------- Form pendaftaran ----------
function renderForm() {
  teardownTicket();
  formBuka = pendaftaranBuka();
  if (!formBuka) {
    // Di luar jam pendaftaran: form tidak ditampilkan
    app.innerHTML =
      "<h1>🏥 Pendaftaran Antrian</h1>" +
      '<div class="infobox">⏰ Pendaftaran sedang ditutup.<br>' +
      "Pendaftaran antrian dibuka setiap hari pukul " + String(JAM_BUKA).padStart(2, "0") + ".00 sampai " +
      String(JAM_TUTUP).padStart(2, "0") + ".00 WITA. Silakan kembali pada jam tersebut.</div>";
    return;
  }
  app.innerHTML =
    "<h1>🏥 Pendaftaran Antrian</h1>" +
    '<p class="muted">Isi data berikut untuk mengambil nomor antrian hari ini.</p>' +
    '<div class="peringatan">⚠️ <b>Perhatian:</b> Pendaftaran antrian hanya dibuka pukul ' +
    String(JAM_BUKA).padStart(2, "0") + ".00 sampai " + String(JAM_TUTUP).padStart(2, "0") +
    '.00 WITA. Di luar jam tersebut nomor antrian tidak dapat diambil.</div>' +
    '<form id="formDaftar" autocomplete="off">' +
    '<label for="nama">Nama lengkap</label>' +
    '<input id="nama" maxlength="50" placeholder="Nama pasien" required>' +
    '<label for="poli">Poli tujuan</label>' +
    '<select id="poli" required><option value="">-- Pilih poli --</option>' +
    POLI.map((p) => '<option value="' + p.kode + '">' + escapeHtml(p.nama) + "</option>").join("") +
    "</select>" +
    '<p id="poliKet" class="muted"></p>' +
    '<label for="keluhan">Keluhan</label>' +
    '<textarea id="keluhan" rows="3" maxlength="300" placeholder="Contoh: demam dan batuk sejak 3 hari" required></textarea>' +
    '<p id="msg" class="error"></p>' +
    '<button id="daftarBtn" class="btn" type="submit">Ambil nomor antrian</button>' +
    "</form>";
  document.getElementById("formDaftar").addEventListener("submit", daftar);
  document.getElementById("poli").addEventListener("change", (e) => {
    const p = POLI.find((x) => x.kode === e.target.value);
    document.getElementById("poliKet").textContent = p ? p.ket : "";
  });
}

async function daftar(e) {
  e.preventDefault();
  const msg = document.getElementById("msg");
  const btn = document.getElementById("daftarBtn");
  const nama = document.getElementById("nama").value.trim();
  const kode = document.getElementById("poli").value;
  const keluhan = document.getElementById("keluhan").value.trim();

  if (!nama) { msg.textContent = "Nama belum diisi."; return; }
  if (!kode) { msg.textContent = "Pilih poli tujuan."; return; }
  if (!keluhan) { msg.textContent = "Keluhan belum diisi."; return; }

  msg.textContent = "";
  btn.disabled = true;
  btn.textContent = "Memproses...";

  try {
    await muatOffset();
    // Cek jam sekali lagi memakai jam server (bukan jam perangkat pasien)
    if (!pendaftaranBuka()) { renderForm(); return; }
    const tgl = kunciTanggal();

    // Langkah 1: ambil nomor berikutnya (+1) secara aman lewat transaksi
    const hasil = await db.ref("counter/" + tgl + "/" + kode)
      .transaction((nilai) => (nilai || 0) + 1);
    if (!hasil.committed) throw new Error("Gagal mengambil nomor. Coba lagi.");
    const nomor = hasil.snapshot.val();

    // Langkah 2: simpan data pasien (akan muncul di akun admin)
    const ref = db.ref("antrian/" + tgl + "/" + kode).push();
    await ref.set({
      nomor: nomor,
      nama: nama,
      keluhan: keluhan,
      poli: kode,
      status: "menunggu",
      dibuat: firebase.database.ServerValue.TIMESTAMP
    });

    ticket = { tgl: tgl, kode: kode, id: ref.key };
    try { localStorage.setItem(TIKET_KEY, JSON.stringify(ticket)); } catch (err) { /* abaikan */ }
    showTicket();
  } catch (err) {
    btn.disabled = false;
    btn.textContent = "Ambil nomor antrian";
    msg.textContent = (err && err.code === "PERMISSION_DENIED")
      ? "Pendaftaran ditolak oleh server. Hubungi petugas."
      : (err && err.message) || "Terjadi kesalahan. Coba lagi.";
  }
}

// ---------- Tiket antrian ----------
function teardownTicket() {
  if (ticketRef) ticketRef.off();
  if (panggilRef) panggilRef.off();
  ticketRef = null;
  panggilRef = null;
  ticketData = undefined;
  calledData = null;
  lastStatus = null;
}

function showTicket() {
  teardownTicket();
  ticketRef = db.ref("antrian/" + ticket.tgl + "/" + ticket.kode + "/" + ticket.id);
  panggilRef = db.ref("panggil/" + ticket.tgl + "/" + ticket.kode);
  ticketRef.on("value", (s) => { ticketData = s.val(); renderTicket(); });
  panggilRef.on("value", (s) => { calledData = s.val(); renderTicket(); });
  renderTicket();
}

function renderTicket() {
  if (!ticket) return;
  if (ticketData === undefined) {
    app.innerHTML = '<p class="muted">Memuat tiket...</p>';
    return;
  }
  if (ticketData === null) {
    app.innerHTML =
      "<h1>Tiket tidak ditemukan</h1>" +
      '<p class="muted">Data antrian ini sudah tidak ada. Silakan mendaftar kembali.</p>' +
      '<button id="baruBtn" class="btn">Daftar baru</button>';
    document.getElementById("baruBtn").onclick = daftarBaru;
    return;
  }

  const t = ticketData;
  const poli = infoPoli(t.poli);
  const calledNo = calledData ? calledData.nomor : 0;
  // "maju" = nomor tertinggi yang sudah dipanggil lewat alur biasa (ditulis admin).
  // Kalau belum ada, pakai nomor yang sedang dipanggil.
  const maju = (calledData && calledData.maju !== undefined) ? calledData.maju : calledNo;
  const ahead = Math.max(0, t.nomor - maju - 1);                 // antrian di depan pasien
  const sisaMenunggu = Math.max(0, (counts[t.poli] || 0) - maju); // pasien menunggu yang belum dipanggil

  let badge, banner = "";
  if (t.status === "dipanggil") {
    badge = '<span class="badge ok">Dipanggil</span>';
    banner = '<div class="callbanner">🔔 Giliran Anda! Silakan menuju ' + escapeHtml(poli.nama) + ".</div>";
    if (lastStatus !== "dipanggil" && navigator.vibrate) navigator.vibrate([250, 120, 250]);
  } else if (t.status === "selesai") {
    badge = '<span class="badge done">Selesai</span>';
    banner = '<div class="infobox">Pelayanan selesai. Terima kasih dan semoga lekas sehat.</div>';
  } else if (t.status === "dilewati") {
    badge = '<span class="badge wait">Dilewati</span>';
    banner = '<div class="infobox">⚠️ Nomor Anda dilewati karena belum hadir saat dipanggil. ' +
      "Anda akan dipanggil kembali setelah semua antrian yang menunggu selesai. " +
      "Mohon tetap berada di sekitar " + escapeHtml(poli.nama) + " dan lapor ke petugas bila sudah hadir.</div>";
  } else {
    badge = '<span class="badge wait">Menunggu</span>';
  }
  lastStatus = t.status;

  app.innerHTML =
    "<h1>🎫 Tiket Antrian</h1>" +
    '<div class="ticket">' +
    '<div class="muted">Nomor antrian Anda</div>' +
    '<div class="bignum">' + formatNomor(t.poli, t.nomor) + "</div>" +
    badge +
    "</div>" +
    banner +
    '<dl class="detail">' +
    "<dt>Nama</dt><dd>" + escapeHtml(t.nama) + "</dd>" +
    "<dt>Poli</dt><dd>" + escapeHtml(poli.nama) + "</dd>" +
    "<dt>Keluhan</dt><dd>" + escapeHtml(t.keluhan) + "</dd>" +
    "<dt>Waktu daftar</dt><dd>" + tanggalPanjang(ticket.tgl) + ", " + (t.dibuat ? jamWITA(t.dibuat) : "-") + "</dd>" +
    "</dl>" +
    (t.status === "menunggu"
      ? '<div class="infobox">Sedang dipanggil: <b>' + (calledData ? formatNomor(t.poli, calledNo) : "belum ada") +
        "</b><br>Antrian di depan Anda: <b>" + ahead + "</b></div>"
      : "") +
    (t.status === "dilewati" && calledData && calledData.maju !== undefined
      ? '<div class="infobox">Antrian menunggu yang harus selesai dulu: <b>' + sisaMenunggu + "</b></div>"
      : "") +
    '<p class="muted">Simpan atau tangkap layar nomor ini. Halaman akan berubah otomatis saat nomor Anda dipanggil.</p>' +
    '<button id="baruBtn" class="btn ghost">Daftarkan pasien lain</button>';
  document.getElementById("baruBtn").onclick = daftarBaru;
}

function daftarBaru() {
  try { localStorage.removeItem(TIKET_KEY); } catch (e) { /* abaikan */ }
  ticket = null;
  renderForm();
}
