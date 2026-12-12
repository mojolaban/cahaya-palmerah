import { firebaseConfig, adminLoginDomain, FIREBASE_SDK } from "../js/config.js";
import { SEED } from "../js/seed.js";

const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
export const demo = isLocal && new URLSearchParams(location.search).has("demo");
export const configured = !!firebaseConfig.apiKey;

/* Pratinjau lokal (http://localhost/kelola/?demo): data di memori, tidak ada yang tersimpan. */
function memoryBackend() {
  const now = Date.now();
  const docs = {
    "public/site": structuredClone(SEED.site),
    "public/rooms": { items: structuredClone(SEED.rooms) },
    "public/meeting": { busy: [] },
    "private/tenants": { map: { r102: { tenant: "Contoh Penyewa, PT", leaseEnd: new Date(now + 40 * 864e5).toISOString().slice(0, 10), notes: "" } } }
  };
  const cols = {
    reservations: [{ id: "a1", name: "Budi Santoso", company: "PT Contoh Abadi", phone: "081200000001", email: "", date: new Date(now + 3 * 864e5).toISOString().slice(0, 10), start: "09:00", end: "11:00", hours: 2, total: 500000, note: "Butuh sound system", status: "baru", createdAt: now - 36e5 }],
    inquiries: [{ id: "b1", name: "Sari Dewi", phone: "081200000002", email: "sari@contoh.id", company: "CV Contoh", room: "3A05", topic: "Jadwal survei", message: "Bisa survei hari Kamis pukul 10?", status: "baru", createdAt: now - 72e5 }]
  };
  const subs = {};
  const emit = c => (subs[c] || []).forEach(cb => cb(structuredClone(cols[c])));
  let authCb = () => {};
  return {
    onAuth(cb) { authCb = cb; cb(null); },
    async signIn(user) { authCb({ uid: "demo", email: user + "@" + adminLoginDomain }); },
    async signOut() { authCb(null); },
    async ownerExists() { return true; },
    async setup() {}, async reset() {},
    async stats(days) { return Array.from({ length: days }, (_, i) => { const d = new Date(now - (days - 1 - i) * 864e5).toISOString().slice(0, 10), v = 20 + ((i * 37) % 45); return { id: d, v, u: Math.round(v * 0.6), p_index: Math.round(v * 0.45), p_unit: Math.round(v * 0.35), p_kontak: Math.round(v * 0.1), p_meeting: Math.round(v * 0.1), d_m: Math.round(v * 0.7), d_d: Math.round(v * 0.3), r_google: Math.round(v * 0.3), r_langsung: Math.round(v * 0.2), r_whatsapp: Math.round(v * 0.1), wa: i % 4, form_ask: i % 7 === 0 ? 1 : 0, unit_r3a05: i % 5, unit_r101: i % 3 }; }); },
    async isAdmin() { return true; },
    async changePassword() {},
    async get(path) { return docs[path] ? structuredClone(docs[path]) : null; },
    async set(path, data) { docs[path] = structuredClone(data); },
    async del(path) { delete docs[path]; },
    watch(c, cb) { (subs[c] ||= []).push(cb); emit(c); },
    async update(c, id, patch) { Object.assign(cols[c].find(x => x.id === id), patch); emit(c); },
    async remove(c, id) { cols[c] = cols[c].filter(x => x.id !== id); emit(c); }
  };
}

async function firebaseBackend() {
  const [{ initializeApp }, au, fs] = await Promise.all([
    import(`${FIREBASE_SDK}/firebase-app.js`),
    import(`${FIREBASE_SDK}/firebase-auth.js`),
    import(`${FIREBASE_SDK}/firebase-firestore.js`)
  ]);
  const app = initializeApp(firebaseConfig), auth = au.getAuth(app), db = fs.getFirestore(app);
  const ref = path => fs.doc(db, ...path.split("/"));
  return {
    onAuth: cb => au.onAuthStateChanged(auth, cb),
    signIn: (user, pass) => au.signInWithEmailAndPassword(auth, user.includes("@") ? user : `${user}@${adminLoginDomain}`, pass),
    signOut: () => au.signOut(auth),
    async ownerExists() { try { return (await fs.getDoc(ref("meta/owner"))).exists(); } catch { return true; } },
    async setup(email, pass) {
      const c = await au.createUserWithEmailAndPassword(auth, email, pass);
      await fs.setDoc(ref("meta/owner"), { uid: c.user.uid });
      await fs.setDoc(ref("admins/" + c.user.uid), { role: "owner", email });
    },
    reset: email => au.sendPasswordResetEmail(auth, email),
    async stats(days) {
      const from = new Date(Date.now() + 7 * 36e5 - (days - 1) * 864e5).toISOString().slice(0, 10);
      const snap = await fs.getDocs(fs.query(fs.collection(db, "stats"), fs.where(fs.documentId(), ">=", from)));
      return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    },
    async isAdmin(uid) { try { return (await fs.getDoc(ref("admins/" + uid))).exists(); } catch { return false; } },
    async changePassword(oldPass, newPass) {
      await au.reauthenticateWithCredential(auth.currentUser, au.EmailAuthProvider.credential(auth.currentUser.email, oldPass));
      await au.updatePassword(auth.currentUser, newPass);
    },
    async get(path) { const s = await fs.getDoc(ref(path)); return s.exists() ? s.data() : null; },
    set: (path, data) => fs.setDoc(ref(path), { ...data, updatedAt: fs.serverTimestamp() }),
    del: path => fs.deleteDoc(ref(path)),
    watch(c, cb) {
      return fs.onSnapshot(fs.query(fs.collection(db, c), fs.orderBy("createdAt", "desc"), fs.limit(300)),
        snap => cb(snap.docs.map(d => ({ id: d.id, ...d.data(), createdAt: d.data().createdAt?.toMillis?.() || Date.now() }))),
        err => console.warn(c, err.code));
    },
    update: (c, id, patch) => fs.updateDoc(fs.doc(db, c, id), patch),
    remove: (c, id) => fs.deleteDoc(fs.doc(db, c, id))
  };
}

export const backend = () => (demo ? Promise.resolve(memoryBackend()) : firebaseBackend());
