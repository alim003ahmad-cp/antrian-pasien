// ============================================================
// pemanggil.js - logika halaman ADMIN PEMANGGIL
//
// Fungsi halaman ini:
//   1. Login (satu sesi, lihat common.js).
//   2. Antrian hari ini dibaca dari database, dikelompokkan per poli.
//   3. "Panggil berikutnya": memanggil pasien dengan nomor terkecil
//      yang masih menunggu. Pasien yang sebelumnya dipanggil otomatis
//      ditandai selesai.
//   4. "Panggil ulang": mengulang panggilan nomor yang sedang dipanggil.
//   5. "Selesai": menandai pasien yang sedang dipanggil sudah selesai.
//
// Setiap panggilan ditulis ke panggil/<tanggal>/<kodePoli>:
//   nomor   = nomor yang dipanggil
//   waktu   = waktu panggilan (berubah tiap panggil, dipakai layar untuk suara)
//   selesai = jumlah pasien poli itu yang sudah selesai
//   aktif   = true selama ada pasien yang sedang dipanggil
// Halaman layar membaca data ini, tanpa melihat nama pasien.
// ============================================================

const app = byId("app");

let today = null;
let data = {};          // antrian hari ini: { kodePoli: { idPasien: {...} } }
let refAntrian = null;
let errorBanner = "";

// Dijalankan setelah login berhasil
function mulai() {
  app.innerHTML = '<p class="muted">Memuat antrian...</p>';
  muatOffset().then(() => {
    pasangHariIni();
    setInterval(() => { if (today && kunciTanggal() !== today) pasangHariIni(); }, 30000);
  });
}

function pasangHariIni() {
  if (refAntrian) refAntrian.off();
  today = kunciTanggal();
  data = {};
  errorBanner = "";
  refAntrian = db.ref("antrian/" + today);
  refAntrian.on("value", (s) => { data = s.val() || {}; render(); }, (err) => {
    errorBanner = pesanDb(err);
    render();
  });
  render();
}

function poliItems(kode) {
  return Object.entries(data[kode] || {})
    .map(([id, v]) => Object.assign({ id: id }, v))
    .sort((a, b) => a.nomor - b.nomor);
}

// ---------- Tampilan ----------
function render() {
  if (!today) return;
  const total = POLI.reduce((n, p) => n + poliItems(p.kode).length, 0);

  let html =
    '<div class="ophead"><div><h1>📣 Admin Pemanggil Antrian</h1>' +
    '<div class="muted">' + tanggalPanjang(today) + " · Total pasien hari ini: <b>" + total + "</b></div></div>" +
    '<div class="userbar"><a class="btn ghost small linkbtn" href="layar.html" target="_blank">📢 Buka layar antrian</a>' +
    '<span class="muted">Login: ' + escapeHtml(AKUN.pemanggil.username) + "</span>" +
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

  const nowHtml = current
    ? '<div class="now"><div class="muted">Sedang dipanggil</div>' +
      '<div class="nownum">' + formatNomor(p.kode, current.nomor) + "</div>" +
      "<div><b>" + escapeHtml(current.nama) + "</b></div>" +
      '<div class="muted">' + escapeHtml(current.keluhan) + "</div></div>"
    : '<div class="now empty">Belum ada yang dipanggil</div>';

  const queueHtml = waiting.length
    ? waiting.map((i) =>
        '<div class="qrow"><span class="qno">' + formatNomor(p.kode, i.nomor) + "</span>" +
        '<div class="qinfo"><b>' + escapeHtml(i.nama) + "</b>" +
        '<div class="muted">' + escapeHtml(i.keluhan) + "</div></div></div>"
      ).join("")
    : '<div class="muted qempty">Tidak ada antrian yang menunggu</div>';

  return '<section class="poli">' +
    '<div class="poli-head"><h3>' + escapeHtml(p.nama) + '</h3><span class="kode">' + p.kode + "</span></div>" +
    nowHtml +
    '<div class="stats">' +
    "<span>Sisa antrian <b>" + waiting.length + "</b></span>" +
    "<span>Selesai <b>" + done + "</b></span>" +
    "<span>Total <b>" + items.length + "</b></span></div>" +
    '<div class="acts">' +
    '<button class="btn green" data-act="next" data-kode="' + p.kode + '"' + (waiting.length ? "" : " disabled") + ">📣 Panggil berikutnya</button>" +
    '<button class="btn ghost small" data-act="again" data-kode="' + p.kode + '"' + (current ? "" : " disabled") + ">🔁 Panggil ulang</button>" +
    '<button class="btn ghost small" data-act="done" data-kode="' + p.kode + '"' + (current ? "" : " disabled") + ">✔ Selesai</button>" +
    "</div>" +
    '<div class="queue"><div class="qtitle">Daftar menunggu</div>' + queueHtml + "</div>" +
    "</section>";
}

// ---------- Aksi tombol ----------
app.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b || b.disabled) return;
  if (b.id === "logoutBtn") {
    sesi.keluar();
  } else if (b.dataset.act) {
    aksi(b.dataset.act, b.dataset.kode);
  }
});

function aksi(act, kode) {
  const items = poliItems(kode);
  const waiting = items.filter((i) => i.status === "menunggu");
  const current = items.find((i) => i.status === "dipanggil");
  const sudahSelesai = items.filter((i) => i.status === "selesai").length;
  const base = "antrian/" + today + "/" + kode + "/";
  const panggilPath = "panggil/" + today + "/" + kode;
  const TS = firebase.database.ServerValue.TIMESTAMP;
  const up = {};

  if (act === "next") {
    if (!waiting.length) return;
    const next = waiting[0]; // nomor terkecil yang masih menunggu
    if (current) up[base + current.id + "/status"] = "selesai";
    up[base + next.id + "/status"] = "dipanggil";
    up[panggilPath] = {
      nomor: next.nomor,
      waktu: TS,
      selesai: sudahSelesai + (current ? 1 : 0),
      aktif: true
    };
  } else if (act === "again") {
    if (!current) return;
    up[panggilPath] = { nomor: current.nomor, waktu: TS, selesai: sudahSelesai, aktif: true };
  } else if (act === "done") {
    if (!current) return;
    up[base + current.id + "/status"] = "selesai";
    up[panggilPath + "/selesai"] = sudahSelesai + 1;
    up[panggilPath + "/aktif"] = false;
  }

  db.ref().update(up).catch((err) => alert(pesanDb(err)));
}

// Mulai: tampilkan login, lalu jalankan mulai() setelah berhasil masuk
const sesi = siapkanLogin("pemanggil", mulai);
