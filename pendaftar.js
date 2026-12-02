// ============================================================
// pendaftar.js - logika halaman ADMIN PENDAFTAR
//
// Fungsi halaman ini:
//   1. Login (satu sesi, lihat common.js).
//   2. Mendaftarkan pasien: nama, poli, keluhan. Nomor antrian diambil
//      memakai "transaksi" Firebase sehingga tidak ada nomor ganda.
//   3. Menampilkan semua antrian hari ini, dikelompokkan per poli.
//   4. Mencetak kertas antrian untuk setiap pasien.
//   5. Pendaftaran hanya bisa pukul 06.00 sampai 18.00 WITA.
//
// Struktur data di database:
//   counter/<tanggal>/<kodePoli>        = nomor terakhir yang dibagikan
//   antrian/<tanggal>/<kodePoli>/<id>   = data pasien
// ============================================================

const app = byId("app");

let today = null;        // kunci tanggal yang sedang ditampilkan
let data = {};           // antrian hari ini: { kodePoli: { idPasien: {...} } }
let refAntrian = null;
let errorBanner = "";
let formBuka = null;     // status jam pendaftaran saat form terakhir ditampilkan

// Dijalankan setelah login berhasil
function mulai() {
  app.innerHTML =
    '<div class="ophead"><div><h1>📝 Admin Pendaftar Antrian</h1>' +
    '<div class="muted" id="subJudul"></div></div>' +
    '<div class="userbar"><span class="muted">Login: ' + escapeHtml(AKUN.pendaftar.username) + "</span>" +
    '<button id="logoutBtn" class="btn ghost small">Keluar</button></div></div>' +
    '<div id="areaForm"></div><div id="areaInfo"></div>' +
    '<div id="areaDaftar"><p class="muted">Memuat antrian...</p></div>';

  muatOffset().then(() => {
    renderForm();
    pasangHariIni();
    // Tiap 30 detik: cek ganti hari dan cek jam buka/tutup pendaftaran
    setInterval(() => {
      if (today && kunciTanggal() !== today) pasangHariIni();
      if (pendaftaranBuka() !== formBuka) renderForm();
    }, 30000);
  });
}

// ---------- Membaca antrian hari ini ----------
function pasangHariIni() {
  if (refAntrian) refAntrian.off();
  today = kunciTanggal();
  data = {};
  errorBanner = "";
  refAntrian = db.ref("antrian/" + today);
  refAntrian.on("value", (s) => { data = s.val() || {}; renderDaftar(); }, (err) => {
    errorBanner = pesanDb(err);
    renderDaftar();
  });
  renderDaftar();
}

function poliItems(kode) {
  return Object.entries(data[kode] || {})
    .map(([id, v]) => Object.assign({ id: id }, v))
    .sort((a, b) => a.nomor - b.nomor);
}

// ---------- Form pendaftaran ----------
function renderForm() {
  const el = byId("areaForm");
  formBuka = pendaftaranBuka();
  const buka = String(JAM_BUKA).padStart(2, "0") + ".00";
  const tutup = String(JAM_TUTUP).padStart(2, "0") + ".00";

  if (!formBuka) {
    el.innerHTML =
      '<div class="infobox">⏰ Pendaftaran sedang ditutup. Pendaftaran antrian dibuka setiap hari pukul ' +
      buka + " sampai " + tutup + " WITA.</div>";
    return;
  }

  el.innerHTML =
    '<div class="formbox">' +
    '<div class="peringatan">⚠️ <b>Perhatian:</b> Pendaftaran antrian hanya dibuka pukul ' + buka +
    " sampai " + tutup + " WITA. Di luar jam tersebut nomor antrian tidak dapat diambil.</div>" +
    '<form id="formDaftar" autocomplete="off">' +
    '<label for="nama">Nama lengkap pasien</label>' +
    '<input id="nama" maxlength="50" placeholder="Nama pasien" required>' +
    '<label for="poli">Poli tujuan</label>' +
    '<select id="poli" required><option value="">-- Pilih poli --</option>' +
    POLI.map((p) => '<option value="' + p.kode + '">' + escapeHtml(p.nama) + "</option>").join("") +
    "</select>" +
    '<p id="poliKet" class="muted"></p>' +
    '<label for="keluhan">Keluhan</label>' +
    '<textarea id="keluhan" rows="3" maxlength="300" placeholder="Contoh: demam dan batuk sejak 3 hari" required></textarea>' +
    '<p id="msg" class="error"></p>' +
    '<button id="daftarBtn" class="btn" type="submit">Daftarkan dan ambil nomor antrian</button>' +
    "</form></div>";

  byId("formDaftar").addEventListener("submit", daftar);
  byId("poli").addEventListener("change", (e) => {
    const p = POLI.find((x) => x.kode === e.target.value);
    byId("poliKet").textContent = p ? p.ket : "";
  });
}

async function daftar(e) {
  e.preventDefault();
  const msg = byId("msg");
  const btn = byId("daftarBtn");
  const nama = byId("nama").value.trim();
  const kode = byId("poli").value;
  const keluhan = byId("keluhan").value.trim();

  if (!nama) { msg.textContent = "Nama belum diisi."; return; }
  if (!kode) { msg.textContent = "Pilih poli tujuan."; return; }
  if (!keluhan) { msg.textContent = "Keluhan belum diisi."; return; }

  msg.textContent = "";
  btn.disabled = true;
  btn.textContent = "Memproses...";

  try {
    await muatOffset();
    // Cek jam sekali lagi memakai jam server
    if (!pendaftaranBuka()) { renderForm(); return; }
    const tgl = kunciTanggal();

    // Langkah 1: ambil nomor berikutnya (+1) secara aman lewat transaksi
    const hasil = await db.ref("counter/" + tgl + "/" + kode)
      .transaction((nilai) => (nilai || 0) + 1);
    if (!hasil.committed) throw new Error("Gagal mengambil nomor. Coba lagi.");
    const nomor = hasil.snapshot.val();

    // Langkah 2: simpan data pasien
    const ref = db.ref("antrian/" + tgl + "/" + kode).push();
    await ref.set({
      nomor: nomor,
      nama: nama,
      keluhan: keluhan,
      poli: kode,
      status: "menunggu",
      dibuat: firebase.database.ServerValue.TIMESTAMP
    });

    // Tampilkan hasil + tombol cetak, lalu kosongkan form untuk pasien berikutnya
    byId("areaInfo").innerHTML =
      '<div class="callbanner">✅ Terdaftar: <b>' + formatNomor(kode, nomor) + "</b> a.n. " +
      escapeHtml(nama) + " (" + escapeHtml(infoPoli(kode).nama) + ") " +
      '<button class="btn small" data-cetak="' + kode + "|" + ref.key + '">🖨 Cetak kertas antrian</button></div>';
    byId("formDaftar").reset();
    byId("poliKet").textContent = "";
    byId("nama").focus();
    btn.disabled = false;
    btn.textContent = "Daftarkan dan ambil nomor antrian";
  } catch (err) {
    btn.disabled = false;
    btn.textContent = "Daftarkan dan ambil nomor antrian";
    msg.textContent = (err && err.code === "PERMISSION_DENIED")
      ? "Pendaftaran ditolak oleh server. Pastikan Rules sudah diperbarui dan masih dalam jam pendaftaran."
      : (err && err.message) || "Terjadi kesalahan. Coba lagi.";
  }
}

// ---------- Daftar antrian per poli ----------
function renderDaftar() {
  const el = byId("areaDaftar");
  if (!el || !today) return;
  byId("subJudul").textContent = tanggalPanjang(today);
  const total = POLI.reduce((n, p) => n + poliItems(p.kode).length, 0);

  let html =
    '<div class="ophead"><h2>Daftar antrian hari ini</h2>' +
    '<div class="muted">Total pasien: <b>' + total + "</b></div></div>";
  if (errorBanner) html += '<div class="callbanner err">' + escapeHtml(errorBanner) + "</div>";
  html += '<div class="grid">' + POLI.map(poliHTML).join("") + "</div>";
  el.innerHTML = html;
}

const LABEL_STATUS = {
  menunggu: '<span class="badge wait">Menunggu</span>',
  dipanggil: '<span class="badge ok">Dipanggil</span>',
  selesai: '<span class="badge done">Selesai</span>'
};

function poliHTML(p) {
  const items = poliItems(p.kode);
  const rows = items.length
    ? items.map((i) =>
        '<div class="qrow"><span class="qno">' + formatNomor(p.kode, i.nomor) + "</span>" +
        '<div class="qinfo"><b>' + escapeHtml(i.nama) + "</b>" +
        '<div class="muted">' + escapeHtml(i.keluhan) + "</div>" +
        '<div class="muted">Daftar ' + (i.dibuat ? jamWITA(i.dibuat) : "-") + "</div></div>" +
        '<div class="qside">' + (LABEL_STATUS[i.status] || "") +
        '<button class="btn ghost small" data-cetak="' + p.kode + "|" + i.id + '">🖨 Cetak</button></div></div>'
      ).join("")
    : '<div class="muted qempty">Belum ada antrian</div>';

  return '<section class="poli">' +
    '<div class="poli-head"><h3>' + escapeHtml(p.nama) + '</h3><span class="kode">' + p.kode + "</span></div>" +
    '<div class="muted">' + items.length + " pasien terdaftar</div>" +
    '<div class="queue">' + rows + "</div></section>";
}

// ---------- Cetak kertas antrian ----------
// Isi kertas dimasukkan ke #cetak, lalu jendela cetak browser dibuka.
// Gaya khusus cetak ada di style.css (@media print): hanya #cetak yang tampil.
function cetakTiket(kode, id) {
  const item = (data[kode] || {})[id];
  if (!item) return;
  const poli = infoPoli(kode);
  const didepan = poliItems(kode).filter((i) => i.status === "menunggu" && i.nomor < item.nomor).length;

  byId("cetak").innerHTML =
    '<div class="kertas">' +
    '<div class="k-judul">' + escapeHtml(NAMA_PUSKESMAS.toUpperCase()) + "</div>" +
    '<div class="k-sub">Kertas Antrian</div>' +
    '<div class="k-garis"></div>' +
    '<div class="k-poli">' + escapeHtml(poli.nama) + "</div>" +
    '<div class="k-nomor">' + formatNomor(kode, item.nomor) + "</div>" +
    '<div class="k-garis"></div>' +
    '<div class="k-baris"><span>Nama</span><b>' + escapeHtml(item.nama) + "</b></div>" +
    '<div class="k-baris"><span>Tanggal</span><b>' + tanggalPanjang(today) + "</b></div>" +
    '<div class="k-baris"><span>Jam daftar</span><b>' + (item.dibuat ? jamWITA(item.dibuat) : "-") + "</b></div>" +
    '<div class="k-baris"><span>Antrian di depan</span><b>' + didepan + "</b></div>" +
    '<div class="k-garis"></div>' +
    '<div class="k-catatan">Mohon menunggu sampai nomor Anda dipanggil dan tampil di layar antrian. Terima kasih.</div>' +
    "</div>";
  window.print();
}

// ---------- Tombol-tombol ----------
app.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b || b.disabled) return;
  if (b.id === "logoutBtn") {
    sesi.keluar();
  } else if (b.dataset.cetak) {
    const [kode, id] = b.dataset.cetak.split("|");
    cetakTiket(kode, id);
  }
});

// Mulai: tampilkan login, lalu jalankan mulai() setelah berhasil masuk
const sesi = siapkanLogin("pendaftar", mulai);
