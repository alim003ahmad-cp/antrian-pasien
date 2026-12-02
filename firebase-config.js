// ============================================================
// firebase-config.js
// Konfigurasi Firebase + inisialisasi untuk project
// "antrian-puskesmas" (antrian-puskesmas-e0b15).
// ============================================================

const firebaseConfig = {
  apiKey: "AIzaSyDVlkkbqqOHiRROEqoY2gxOyLaSn92Fzo8",
  authDomain: "antrian-puskesmas-e0b15.firebaseapp.com",
  databaseURL: "https://antrian-puskesmas-e0b15-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "antrian-puskesmas-e0b15",
  storageBucket: "antrian-puskesmas-e0b15.firebasestorage.app",
  messagingSenderId: "322543261648",
  appId: "1:322543261648:web:d49c0e3b20f2b9db7d0bd5"
};

// Halaman yang memakai login (pendaftar dan pemanggil) memberi nama
// sendiri lewat window.NAMA_APP. Dengan begitu, dua akun admin bisa
// login bersamaan di satu browser tanpa saling mengeluarkan.
// Halaman layar (tanpa login) memakai app biasa.
const fbApp = window.NAMA_APP
  ? firebase.initializeApp(firebaseConfig, window.NAMA_APP)
  : firebase.initializeApp(firebaseConfig);
const db = fbApp.database();
