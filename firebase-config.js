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

firebase.initializeApp(firebaseConfig);
const db = firebase.database();
