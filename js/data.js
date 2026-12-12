import { firebaseConfig, FIREBASE_SDK } from "./config.js";
import { SEED } from "./seed.js";

export const online = !!firebaseConfig.apiKey;
let fb = null;

async function init() {
  if (fb) return fb;
  const [{ initializeApp }, fs] = await Promise.all([
    import(`${FIREBASE_SDK}/firebase-app.js`),
    import(`${FIREBASE_SDK}/firebase-firestore.js`)
  ]);
  const app = initializeApp(firebaseConfig);
  fb = { app, fs, db: fs.getFirestore(app) };
  return fb;
}
export { init as initFirebase };

async function read(path) {
  const { fs, db } = await init();
  const snap = await fs.getDoc(fs.doc(db, ...path.split("/")));
  return snap.exists() ? snap.data() : null;
}

// Dua pembacaan dokumen per kunjungan: public/site dan public/rooms.
export async function loadPublic() {
  const fallback = { site: SEED.site, rooms: SEED.rooms, busy: [] };
  if (!online) return fallback;
  try {
    const [site, rooms, meeting] = await Promise.all([read("public/site"), read("public/rooms"), read("public/meeting")]);
    return {
      site: site ? { ...SEED.site, ...site, meeting: { ...SEED.site.meeting, ...(site.meeting || {}) } } : SEED.site,
      rooms: rooms?.items?.length ? rooms.items : SEED.rooms,
      busy: meeting?.busy || []
    };
  } catch (err) {
    console.warn("Memakai data bawaan:", err.code || err.message);
    return fallback;
  }
}

export async function loadPhoto(key) {
  if (!online) return "";
  try { return (await read("photos/" + key))?.data || ""; } catch { return ""; }
}

// Simpan kiriman formulir. Mengembalikan true bila tersimpan di Firestore.
export async function submit(collectionName, payload) {
  if (!online) return false;
  const { fs, db } = await init();
  await fs.addDoc(fs.collection(db, collectionName), { ...payload, status: "baru", createdAt: fs.serverTimestamp() });
  return true;
}
