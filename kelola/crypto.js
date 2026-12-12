// Enkripsi berkas cadangan: AES-256-GCM, kunci dari kata sandi lewat PBKDF2-SHA256.
const ITER = 310000;
const b64 = buf => { let s = ""; new Uint8Array(buf).forEach(b => (s += String.fromCharCode(b))); return btoa(s); };
const unb64 = str => Uint8Array.from(atob(str), c => c.charCodeAt(0));
async function key(pass, salt, iter) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
export async function seal(obj, pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(pass, salt, ITER), new TextEncoder().encode(JSON.stringify(obj)));
  return { enc: "AES-256-GCM", kdf: "PBKDF2-SHA256", iter: ITER, salt: b64(salt), iv: b64(iv), data: b64(data) };
}
export async function open(box, pass) {
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(box.iv) }, await key(pass, unb64(box.salt), box.iter), unb64(box.data));
  return JSON.parse(new TextDecoder().decode(plain));
}
