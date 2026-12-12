// Konfigurasi Firebase. Isi dari Firebase Console → Project settings → Your apps → Web app.
// Selama apiKey kosong, situs berjalan dengan data bawaan (js/seed.js) dan formulir diteruskan ke WhatsApp.
export const firebaseConfig = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};

// Nama pengguna di halaman admin diubah menjadi email: "admin" → "admin@thtower.com".
export const adminLoginDomain = "thtower.com";

export const FIREBASE_SDK = "https://www.gstatic.com/firebasejs/10.14.1";
