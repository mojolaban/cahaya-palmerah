import { backend, demo, configured } from "./backend.js";
import { SEED, PLACE_CATS, KOS_INFO } from "../js/seed.js";
import { adminLoginDomain } from "../js/config.js";
import { seal, open as unseal } from "./crypto.js";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rp = n => "Rp " + Math.round(n || 0).toLocaleString("id-ID");
const STATUS = { tersedia: "Tersedia", dipesan: "Dalam pemesanan", tersewa: "Tersewa" };
const RES_STATUS = { baru: "Baru", dikonfirmasi: "Dikonfirmasi", selesai: "Selesai", batal: "Batal" };
const ASK_STATUS = { baru: "Baru", dibalas: "Dibalas", selesai: "Selesai" };
const floorName = f => (f === 0 ? "Gudang" : "Lantai " + f);
const isWh = r => r.type === "gudang";
const monthly = r => r.rent + r.service + r.electricity;
const byNumber = (a, b) => (a.floor || 99) - (b.floor || 99) || a.number.localeCompare(b.number, "id", { numeric: true });
const when = ms => new Date(ms).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const dateId = iso => (iso ? new Date(iso + "T00:00").toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "");
const wa = (phone, text = "") => `https://wa.me/${String(phone).replace(/\D/g, "").replace(/^0/, "62")}${text ? "?text=" + encodeURIComponent(text) : ""}`;
const opts = (map, cur) => Object.entries(map).map(([k, v]) => `<option value="${k}"${k === cur ? " selected" : ""}>${v}</option>`).join("");

let kos = null;
let be, user, site, rooms = [], tenants = {}, busy = [], log = [], reservations = [], inquiries = [], empty = false, view = "ringkasan";
const ui = { q: "", status: "", floor: "" };

/* ---------- utilitas antarmuka ---------- */
let toastTimer;
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 2600); }
async function guard(fn, okMsg) {
  try { await fn(); if (okMsg) toast(okMsg); return true; }
  catch (err) { console.error(err); toast(err.code === "permission-denied" ? "Akun ini tidak punya izin untuk menyimpan." : "Gagal menyimpan. Periksa koneksi lalu coba lagi."); return false; }
}
function confirmBox(title, text, action = "Hapus") {
  const d = $("#dlg"); d.className = "dlg dlg--sm";
  d.innerHTML = `<form method="dialog"><header><h2>${esc(title)}</h2></header><div class="dlg__body"><p>${esc(text)}</p></div>
    <footer><button class="btn btn--ghost" value="no">Batal</button><button class="btn btn--danger" value="yes">${esc(action)}</button></footer></form>`;
  d.showModal();
  return new Promise(res => d.addEventListener("close", () => res(d.returnValue === "yes"), { once: true }));
}
function promptBox(title, text, { type = "password", action = "Lanjut", optional = false } = {}) {
  const d = $("#dlg"); d.className = "dlg dlg--sm";
  d.innerHTML = `<form method="dialog"><header><h2>${esc(title)}</h2></header><div class="dlg__body"><p>${esc(text)}</p><input name="v" type="${type}" ${optional ? "" : "required"} autocomplete="off"></div>
    <footer><button class="btn btn--ghost" value="no" formnovalidate>Batal</button><button class="btn btn--primary" value="yes">${esc(action)}</button></footer></form>`;
  d.showModal(); $("input", d).focus();
  return new Promise(res => d.addEventListener("close", () => res(d.returnValue === "yes" ? $("input", d).value : null), { once: true }));
}
// catatan aktivitas: siapa mengubah apa
async function note(what) {
  log = [{ t: Date.now(), who: user.email.split("@")[0], what }, ...log].slice(0, 120);
  try { await be.set("private/log", { items: log }); } catch {}
}
// kabar langsung saat konsol terbuka
let chimeCtx;
function alertNew(title, body) {
  try {
    chimeCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    [880, 1175].forEach((f, i) => { const o = chimeCtx.createOscillator(), g = chimeCtx.createGain(); o.frequency.value = f; o.connect(g); g.connect(chimeCtx.destination); const t = chimeCtx.currentTime + i * 0.16; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4); o.start(t); o.stop(t + 0.42); });
  } catch {}
  if (window.Notification?.permission === "granted") new Notification(title, { body, tag: "cpb" });
  toast(title);
}
function download(name, text, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
// Perkecil gambar di peramban supaya muat dalam satu dokumen Firestore.
function shrink(file, max = 1200) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = Object.assign(document.createElement("canvas"), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      let q = 0.76, out = c.toDataURL("image/jpeg", q);
      while (out.length > 620000 && q > 0.4) out = c.toDataURL("image/jpeg", (q -= 0.1));
      URL.revokeObjectURL(img.src); res(out);
    };
    img.onerror = () => rej(new Error("Berkas bukan gambar"));
    img.src = URL.createObjectURL(file);
  });
}
async function previewSrc(value) {
  if (!value) return "";
  if (value.startsWith("fs:")) return (await be.get("photos/" + value.slice(3)))?.data || "";
  return value.startsWith("assets/") ? "../" + value : value;
}
const imgField = (label, key, value) => `<div class="field"><span>${label}</span>
  <div class="imgfield" data-img="${key}"><figure><img alt="" data-prev></figure><div>
    <input data-k="${key}" value="${esc(value || "")}" placeholder="Alamat gambar (URL) atau unggah berkas">
    <div class="bar"><label class="btn btn--ghost btn--sm">Unggah gambar<input type="file" accept="image/*" hidden data-upload="${key}"></label>
    <button type="button" class="btn btn--ghost btn--sm" data-clear="${key}">Kosongkan</button></div></div></div></div>`;
function hydrateImages(root) {
  $$("[data-img]", root).forEach(async box => {
    const src = await previewSrc($("input[data-k]", box).value);
    const im = $("[data-prev]", box); src ? (im.src = src) : im.removeAttribute("src");
  });
}

/* ---------- data ---------- */
async function load() {
  const [s, r, t, m, l] = await Promise.all([be.get("public/site"), be.get("public/rooms"), be.get("private/tenants"), be.get("public/meeting"), be.get("private/log")]);
  log = l?.items || [];
  var mg = await be.get("private/managers");
  kos = { ...structuredClone(KOS_SEED), ...((await be.get("private/kos")) || {}) }; delete kos.updatedAt;
  kos.info = { ...KOS_SEED.info, ...(kos.info || {}) };
  empty = !s && !r;
  site = { ...structuredClone(SEED.site), ...(s || {}) }; delete site.updatedAt;
  site.meeting = { ...SEED.site.meeting, ...(s?.meeting || {}) };
  site.managers = mg?.items || [];
  rooms = (r?.items || structuredClone(SEED.rooms)).map(({ tenant, ...x }) => x);
  tenants = t?.map || {};
  busy = m?.busy || [];
}
// kontak pengelola disimpan terpisah supaya tidak terbaca publik
const saveSite = async () => { const { managers, ...pub } = site; await be.set("public/site", pub); await be.set("private/managers", { items: managers || [] }); };
async function saveRooms() {
  const items = rooms.map(r => (site.showTenantNames && r.status !== "tersedia" && tenants[r.id]?.tenant ? { ...r, tenant: tenants[r.id].tenant } : r));
  await be.set("public/rooms", { items });
  await be.set("private/tenants", { map: tenants });
}
const saveBusy = () => {
  const today = new Date().toISOString().slice(0, 10);
  busy = busy.filter(b => b.date >= today);
  return be.set("public/meeting", { busy });
};

/* ---------- tampilan ---------- */
const views = {
  ringkasan() {
    const n = s => rooms.filter(r => r.status === s).length;
    const rented = rooms.filter(r => r.status === "tersewa"), free = rooms.filter(r => r.status === "tersedia");
    const income = rented.reduce((a, r) => a + (isWh(r) ? r.yearly / 12 : monthly(r)), 0);
    const potential = free.reduce((a, r) => a + (isWh(r) ? r.yearly / 12 : monthly(r)), 0);
    const floors = [...new Set(rooms.map(r => r.floor))].sort((a, b) => (a || 99) - (b || 99));
    const soon = Object.entries(tenants).map(([id, t]) => ({ r: rooms.find(x => x.id === id), ...t }))
      .filter(x => x.r && x.leaseEnd && (new Date(x.leaseEnd) - Date.now()) / 864e5 < 90).sort((a, b) => a.leaseEnd.localeCompare(b.leaseEnd));
    const fresh = [...reservations.filter(x => x.status === "baru").map(x => ({ ...x, kind: "Reservasi meeting", v: "reservasi", line: `${dateId(x.date)}, ${x.start}–${x.end}` })),
      ...inquiries.filter(x => x.status === "baru").map(x => ({ ...x, kind: x.topic || "Pertanyaan", v: "pertanyaan", line: x.message }))].sort((a, b) => b.createdAt - a.createdAt).slice(0, 6);
    return `<header><div><h1>Ringkasan</h1><p>${new Date().toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p></div></header>
    ${empty ? `<div class="panel" style="margin-bottom:16px;border-left:4px solid var(--red)"><h2>Database masih kosong</h2><p class="muted">Situs publik sedang memakai data bawaan. Isi database dengan data itu supaya bisa disunting dari sini.</p><div class="bar" style="margin-top:12px"><button class="btn btn--primary" data-act="seed">Isi data awal</button><button class="btn btn--ghost" data-act="restore-repo">Muat data penyewa terenkripsi</button></div></div>` : ""}
    <div class="tiles">
      <div class="tile"><span>Unit tersedia</span><b>${n("tersedia")}</b><small>dari ${rooms.length} unit</small></div>
      <div class="tile"><span>Tersewa</span><b>${n("tersewa")}</b><small>${Math.round((n("tersewa") / (rooms.length || 1)) * 100)}% terisi</small></div>
      <div class="tile"><span>Dalam pemesanan</span><b>${n("dipesan")}</b><small>menunggu kepastian</small></div>
      <div class="tile tile--money"><span>Tagihan bulanan berjalan</span><b>${rp(income)}</b><small>sewa, service charge, listrik</small></div>
      <div class="tile tile--money"><span>Potensi unit kosong</span><b>${rp(potential)}</b><small>per bulan bila semua terisi</small></div>
    </div>
    <div class="cols">
      <div class="panel"><h2>Keterisian per lantai</h2>${floors.map(f => { const l = rooms.filter(r => r.floor === f), a = l.filter(r => r.status === "tersewa").length, b = l.filter(r => r.status === "dipesan").length;
        return `<div class="occ"><b>${floorName(f)}</b><span class="occ__bar"><i style="flex:${a}"></i><i style="flex:${b}"></i><i style="flex:${l.length - a - b}"></i></span><small>${a + b} / ${l.length}</small></div>`; }).join("")}</div>
      <div class="panel"><h2>Perlu ditindaklanjuti</h2>${fresh.length ? `<ul class="feed">${fresh.map(x => `<li><b>${esc(x.name)}${x.company ? ", " + esc(x.company) : ""}</b><span>${esc(x.kind)}: ${esc(String(x.line).slice(0, 110))}</span><small>${when(x.createdAt)} <a href="#" data-go="${x.v}">Buka</a></small></li>`).join("")}</ul>` : `<p class="muted">Tidak ada kiriman baru.</p>`}</div>
      <div class="panel"><h2>Sewa berakhir dalam 90 hari</h2>${soon.length ? `<ul class="feed">${soon.map(x => `<li><b>${esc(x.r.number)}</b><span>${esc(x.tenant || "Tanpa nama")}</span><small>Berakhir ${dateId(x.leaseEnd)}</small></li>`).join("")}</ul>` : `<p class="muted">Belum ada tanggal akhir sewa yang dekat. Isi tanggal akhir sewa di data unit untuk memantau di sini.</p>`}</div>
      <div class="panel"><h2>Aktivitas terakhir</h2>${log.length ? `<ul class="feed">${log.slice(0, 8).map(x => `<li><span>${esc(x.what)}</span><small>${when(x.t)}, ${esc(x.who)}</small></li>`).join("")}</ul>` : `<p class="muted">Setiap perubahan data akan tercatat di sini.</p>`}</div>
    </div>`;
  },

  unit() {
    const q = ui.q.toLowerCase();
    const list = rooms.filter(r => (!ui.status || r.status === ui.status) && (ui.floor === "" || String(r.floor) === ui.floor) &&
      (!q || r.number.toLowerCase().includes(q) || (tenants[r.id]?.tenant || "").toLowerCase().includes(q))).sort(byNumber);
    const floors = [...new Set(rooms.map(r => r.floor))].sort((a, b) => (a || 99) - (b || 99));
    return `<header><div><h1>Unit</h1><p>${rooms.length} unit, ${rooms.filter(r => r.status === "tersedia").length} tersedia</p></div>
      <div class="bar"><button class="btn btn--ghost btn--sm" data-act="csv">Unduh CSV</button><button class="btn btn--primary btn--sm" data-act="add-room">Tambah unit</button></div></header>
    <div class="bar" style="margin-bottom:12px">
      <input type="search" id="uq" placeholder="Cari nomor atau penyewa" value="${esc(ui.q)}" aria-label="Cari unit">
      <select id="us" aria-label="Status"><option value="">Semua status</option>${opts(STATUS, ui.status)}</select>
      <select id="uf" aria-label="Lantai"><option value="">Semua lantai</option>${floors.map(f => `<option value="${f}"${String(f) === ui.floor ? " selected" : ""}>${floorName(f)}</option>`).join("")}</select>
    </div>
    <div class="tablewrap"><table class="t"><thead><tr><th>Unit</th><th>Lantai</th><th class="num">Luas</th><th class="num">Sewa ruang</th><th class="num">Service</th><th class="num">Listrik</th><th class="num">Total</th><th>Status</th><th>Penyewa</th><th>Akhir sewa</th><th></th></tr></thead>
    <tbody>${list.map(r => { const t = tenants[r.id] || {}; return `<tr data-id="${r.id}"><td><b>${esc(r.number)}</b></td><td>${floorName(r.floor)}</td><td class="num">${r.area} m²</td>
      ${isWh(r) ? `<td class="num muted" colspan="3">Sewa tahunan</td><td class="num"><b>${rp(r.yearly)}</b> /thn</td>` : `<td class="num">${rp(r.rent)}</td><td class="num">${rp(r.service)}</td><td class="num">${rp(r.electricity)}</td><td class="num"><b>${rp(monthly(r))}</b></td>`}
      <td><select data-quick class="st-${r.status}" aria-label="Status unit ${esc(r.number)}">${opts(STATUS, r.status)}</select></td>
      <td>${esc(t.tenant || "")}</td><td>${t.leaseEnd ? dateId(t.leaseEnd) : ""}</td><td><div class="bar"><button class="btn btn--ghost btn--sm" data-act="edit-room">Sunting</button>${r.status === "tersedia" ? `<button class="btn btn--ghost btn--sm" data-act="offer">Penawaran</button>` : ""}</div></td></tr>`; }).join("")}</tbody></table>
    ${list.length ? "" : `<p class="none">Tidak ada unit yang cocok dengan saringan.</p>`}</div>`;
  },

  reservasi() {
    return `<header><div><h1>Reservasi meeting</h1><p>Reservasi yang dikonfirmasi otomatis menutup jam itu di formulir publik.</p></div></header>
    <div class="tablewrap">${reservations.length ? `<table class="t"><thead><tr><th>Jadwal</th><th>Pemesan</th><th>Kontak</th><th class="num">Biaya</th><th>Catatan</th><th>Status</th><th></th></tr></thead><tbody>
    ${reservations.map(x => `<tr data-id="${x.id}"><td><b>${dateId(x.date)}</b><br>${esc(x.start)}–${esc(x.end)} (${x.hours} jam)</td><td>${esc(x.name)}<br><span class="muted">${esc(x.company)}</span></td>
      <td><a href="${wa(x.phone, `Halo ${x.name}, terima kasih atas reservasi ${site.meeting.name} pada ${dateId(x.date)} pukul ${x.start}–${x.end}.`)}" target="_blank" rel="noopener">${esc(x.phone)}</a>${x.email ? `<br><a href="mailto:${esc(x.email)}">${esc(x.email)}</a>` : ""}</td>
      <td class="num">${rp(x.total)}</td><td class="wrapcell">${esc(x.note)}<br><small class="muted">Masuk ${when(x.createdAt)}</small></td>
      <td><select data-res aria-label="Status reservasi">${opts(RES_STATUS, x.status)}</select></td><td><button class="btn btn--danger btn--sm" data-act="del-res">Hapus</button></td></tr>`).join("")}</tbody></table>` : `<p class="none">Belum ada reservasi. Kiriman dari formulir ruang meeting akan muncul di sini.</p>`}</div>`;
  },

  pertanyaan() {
    return `<header><div><h1>Pertanyaan</h1><p>Kiriman dari formulir kontak dan pengajuan sewa.</p></div></header>
    <div class="tablewrap">${inquiries.length ? `<table class="t"><thead><tr><th>Masuk</th><th>Pengirim</th><th>Kontak</th><th>Keperluan</th><th>Pesan</th><th>Status</th><th></th></tr></thead><tbody>
    ${inquiries.map(x => `<tr data-id="${x.id}"><td>${when(x.createdAt)}</td><td>${esc(x.name)}<br><span class="muted">${esc(x.company)}</span></td>
      <td><a href="${wa(x.phone, `Halo ${x.name}, terima kasih sudah menghubungi ${site.brand}.`)}" target="_blank" rel="noopener">${esc(x.phone)}</a>${x.email ? `<br><a href="mailto:${esc(x.email)}">${esc(x.email)}</a>` : ""}</td>
      <td>${esc(x.topic)}${x.room ? `<br><b>${esc(x.room)}</b>` : ""}</td><td class="wrapcell">${esc(x.message)}</td>
      <td><select data-ask aria-label="Status pertanyaan">${opts(ASK_STATUS, x.status)}</select></td><td><button class="btn btn--danger btn--sm" data-act="del-ask">Hapus</button></td></tr>`).join("")}</tbody></table>` : `<p class="none">Belum ada pertanyaan. Kiriman dari formulir kontak akan muncul di sini.</p>`}</div>`;
  },

  konten() {
    const f = (label, key, val, attrs = "") => `<label class="field"><span>${label}</span><input data-k="${key}" value="${esc(val ?? "")}" ${attrs}></label>`;
    const m = site.meeting;
    return `<header><div><h1>Konten situs</h1><p>Teks, kontak, dan pengaturan yang tampil di situs publik.</p></div></header>
    <form class="formpanel" id="siteForm">
      <div class="panel"><h2>Halaman depan</h2><div class="formpanel">
        ${f("Judul utama", "heroTitle", site.heroTitle, 'maxlength="90"')}
        <label class="field"><span>Kalimat pengantar</span><textarea data-k="heroSubtitle" rows="3" maxlength="260">${esc(site.heroSubtitle)}</textarea></label>
        ${f("Moto", "motto", site.motto)}
        ${imgField("Foto gedung", "heroImage", site.heroImage)}
      </div></div>
      <div class="panel"><h2>Kontak</h2><div class="formpanel">
        <div class="grid2">${f("Nama perusahaan", "companyName", site.companyName)}${f("Nama singkat", "brand", site.brand)}</div>
        ${f("Alamat", "address", site.address)}
        <div class="grid3">${f("Telepon", "phone", site.phone)}${f("Faks", "fax", site.fax)}${f("WhatsApp", "whatsapp", site.whatsapp, 'inputmode="tel"')}</div>
        <div class="grid2">${f("Email", "email", site.email, 'type="email"')}${f("Narahubung", "contactPerson", site.contactPerson)}</div>
        <div class="grid2">${f("Lintang peta", "lat", site.lat, 'inputmode="decimal"')}${f("Bujur peta", "lng", site.lng, 'inputmode="decimal"')}</div>
        <div class="field"><span>Jam layanan</span>${site.hours.map(({ d, h }, i) => `<div class="grid2" style="margin-bottom:8px"><input data-hours="${i}:d" value="${esc(d)}" aria-label="Hari"><input data-hours="${i}:h" value="${esc(h)}" aria-label="Jam"></div>`).join("")}</div>
      </div></div>
      <div class="panel"><h2>Ruang meeting</h2><div class="formpanel">
        <div class="grid2">${f("Nama ruang", "meeting.name", m.name)}${f("Tarif per jam (Rp)", "meeting.rate", m.rate, 'type="number" min="0" step="1000"')}</div>
        <div class="grid3">${f("Luas (m²)", "meeting.area", m.area, 'type="number" min="1"')}${f("Kapasitas (orang)", "meeting.capacity", m.capacity, 'type="number" min="1"')}${f("Lantai", "meeting.floor", m.floor, 'type="number" min="1"')}</div>
        <label class="field"><span>Keterangan</span><textarea data-k="meeting.description" rows="2">${esc(m.description)}</textarea></label>
        ${imgField("Foto ruang meeting", "meeting.image", m.image)}
      </div></div>
      <div class="panel"><h2>Pengaturan tampilan</h2><div class="formpanel">
        <label class="switch"><input type="checkbox" data-k="promoCash" ${site.promoCash ? "checked" : ""}><span>Promo bayar tunai setahun<small>Sewa ruang dihitung 11 bulan pada skema tunai setahun.</small></span></label>
        <label class="switch"><input type="checkbox" data-k="showTenantNames" ${site.showTenantNames ? "checked" : ""}><span>Tampilkan nama penyewa di situs publik<small>Bila dimatikan, nama penyewa hanya terlihat di konsol ini.</small></span></label>
      </div></div>
      <div class="savebar"><button class="btn btn--primary">Simpan konten</button></div>
    </form>`;
  },

  fasilitas() {
    return `<header><div><h1>Fasilitas</h1><p>Urutan di sini sama dengan urutan di situs.</p></div><div class="bar"><button class="btn btn--primary btn--sm" data-act="add-fac">Tambah fasilitas</button></div></header>
    <form class="formpanel" id="facForm">${site.facilities.map((x, i) => `<div class="item" data-i="${i}">
      <div class="item__head"><b>Fasilitas ${i + 1}</b><div class="bar"><button type="button" class="btn btn--ghost btn--sm" data-act="fac-up" ${i ? "" : "disabled"}>Naik</button><button type="button" class="btn btn--ghost btn--sm" data-act="fac-down" ${i < site.facilities.length - 1 ? "" : "disabled"}>Turun</button><button type="button" class="btn btn--danger btn--sm" data-act="fac-del">Hapus</button></div></div>
      <label class="field"><span>Judul</span><input data-k="title" value="${esc(x.title)}" required></label>
      <label class="field"><span>Keterangan</span><textarea data-k="description" rows="2">${esc(x.description)}</textarea></label>
      <label class="field"><span>Poin unggulan <em>satu per baris</em></span><textarea data-k="highlights" rows="4">${esc(x.highlights.join("\n"))}</textarea></label>
      ${imgField("Foto", "image", x.image)}</div>`).join("") || `<p class="none">Belum ada fasilitas. Tambahkan yang pertama.</p>`}
      <div class="savebar"><button class="btn btn--primary">Simpan fasilitas</button></div></form>`;
  },

  lokasi() {
    return `<header><div><h1>Tempat terdekat</h1><p>Daftar di bagian lokasi situs, diurutkan otomatis menurut waktu tempuh.</p></div><div class="bar"><button class="btn btn--primary btn--sm" data-act="add-place">Tambah tempat</button></div></header>
    <form class="panel" id="placeForm">${site.places.map((p, i) => `<div class="rowedit" data-i="${i}">
      <select data-k="cat" aria-label="Kategori">${opts(PLACE_CATS, p.cat)}</select><input data-k="name" value="${esc(p.name)}" aria-label="Nama tempat" required>
      <input data-k="distance" value="${esc(p.distance)}" aria-label="Jarak" placeholder="1,2 km"><input data-k="minutes" type="number" min="1" value="${p.minutes}" aria-label="Menit">
      <button type="button" class="iconbtn" data-act="place-del" aria-label="Hapus ${esc(p.name)}">✕</button></div>`).join("")}
      <div class="savebar"><button class="btn btn--primary">Simpan tempat</button></div></form>`;
  },

  akun() {
    return `<header><div><h1>Akun dan cadangan</h1><p>${esc(user.email)}</p></div></header>
    <div class="cols">
      <form class="panel formpanel" id="passForm"><h2>Ganti kata sandi</h2>
        <label class="field"><span>Kata sandi sekarang</span><input name="old" type="password" required autocomplete="current-password"></label>
        <label class="field"><span>Kata sandi baru <em>minimal 8 karakter</em></span><input name="new" type="password" required minlength="8" autocomplete="new-password"></label>
        <button class="btn btn--primary">Ganti kata sandi</button></form>
      <div class="panel formpanel"><h2>Cadangan data</h2><p class="muted">Berkas cadangan memuat konten situs, semua unit, data penyewa, dan jadwal meeting. Simpan di tempat yang aman.</p>
        <div class="bar"><button class="btn btn--ghost" data-act="backup">Unduh cadangan</button><label class="btn btn--ghost">Pulihkan dari berkas<input type="file" accept="application/json,.json" hidden id="restore"></label><button class="btn btn--ghost" data-act="restore-repo">Muat data penyewa terenkripsi</button></div></div>
    </div>`;
  }
};

function show(v = view) {
  view = v;
  $$("#sideNav button").forEach(b => (b.dataset.view === v ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
  $("#view").innerHTML = views[v]();
  hydrateImages($("#view"));
}
function badges() {
  const set = (el, n) => { el.textContent = n; el.hidden = !n; };
  set($("#nRes"), reservations.filter(x => x.status === "baru").length);
  set($("#nAsk"), inquiries.filter(x => x.status === "baru").length);
}

/* ---------- dialog unit ---------- */
function roomDialog(r) {
  const isNew = !r;
  r ||= { id: "", number: "", type: "kantor", floor: 1, area: 20, capacity: 0, status: "tersedia", rent: 0, service: 0, electricity: 0, yearly: 0, features: ["AC Split", "Line Telpon"], photo: "" };
  const t = tenants[r.id] || {};
  const d = $("#dlg"); d.className = "dlg";
  const n = (label, name, val, extra = "") => `<label class="field"><span>${label}</span><input name="${name}" type="number" min="0" value="${val}" ${extra}></label>`;
  d.innerHTML = `<form method="dialog" id="roomForm"><header><h2>${isNew ? "Tambah unit" : "Sunting " + esc(r.number)}</h2><button class="iconbtn" value="no" formnovalidate aria-label="Tutup">✕</button></header>
  <div class="dlg__body">
    <div class="grid3"><label class="field"><span>Nomor unit</span><input name="number" value="${esc(r.number)}" required maxlength="12"></label>
      <label class="field"><span>Jenis</span><select name="type">${opts({ kantor: "Ruang kantor", gudang: "Gudang" }, r.type)}</select></label>
      <label class="field"><span>Status</span><select name="status">${opts(STATUS, r.status)}</select></label></div>
    <div class="grid3">${n("Lantai", "floor", r.floor, 'max="99" data-office')}${n("Luas (m²)", "area", r.area, 'min="1" required')}${n("Kapasitas (orang)", "capacity", r.capacity)}</div>
    <div class="grid3" data-office>${n("Sewa ruang / bulan", "rent", r.rent, 'step="50"')}${n("Service charge / bulan", "service", r.service, 'step="50"')}${n("Listrik / bulan", "electricity", r.electricity, 'step="50"')}</div>
    <div data-warehouse>${n("Sewa gudang / tahun", "yearly", r.yearly, 'step="1000"')}</div>
    <p class="sum" id="roomSum"></p>
    <label class="field"><span>Fasilitas ruangan <em>pisahkan dengan koma</em></span><input name="features" value="${esc((r.features || []).join(", "))}"></label>
    <div class="grid2"><label class="field"><span>Penyewa</span><input name="tenant" value="${esc(t.tenant || "")}" maxlength="120"></label>
      <label class="field"><span>WhatsApp penyewa</span><input name="tphone" value="${esc(t.phone || "")}" inputmode="tel" maxlength="20"></label></div><div class="grid2">
      <label class="field"><span>Akhir masa sewa</span><input name="leaseEnd" type="date" value="${esc(t.leaseEnd || "")}"></label></div>
    <label class="field"><span>Catatan internal</span><textarea name="notes" rows="2">${esc(t.notes || "")}</textarea></label>
    ${imgField("Foto unit", "photo", r.photo === true ? "fs:" + r.id : r.photo)}
  </div>
  <footer>${isNew ? "" : `<button type="button" class="btn btn--danger" data-del>Hapus unit</button>`}<button class="btn btn--ghost" value="no" formnovalidate>Batal</button><button class="btn btn--primary" value="save">Simpan</button></footer></form>`;
  const f = $("#roomForm");
  const sync = () => {
    const wh = f.type.value === "gudang";
    $$("[data-office]", f).forEach(el => ((el.closest("label.field") || el).hidden = wh));
    const dup = rooms.some(x => x.id !== r.id && x.number.toLowerCase() === f.number.value.trim().toLowerCase());
    f.number.setCustomValidity(dup ? "Nomor ini sudah dipakai unit lain." : "");
    $("[data-warehouse]", f).hidden = !wh;
    const total = +f.rent.value + +f.service.value + +f.electricity.value;
    $("#roomSum").innerHTML = wh ? `Sewa tahunan <b>${rp(+f.yearly.value)}</b>, setara ${rp(+f.yearly.value / 12)} per bulan.`
      : `Total per bulan <b>${rp(total)}</b>. Tunai setahun <b>${rp(+f.rent.value * (site.promoCash ? 11 : 12) + (+f.service.value + +f.electricity.value) * 12)}</b>. ${+f.area.value ? rp(total / +f.area.value) + " per m²." : ""}`;
  };
  f.addEventListener("input", sync); sync(); hydrateImages(f);
  wireImages(f, () => "room-" + (r.id || "baru-" + Date.now()));
  $("[data-del]", f)?.addEventListener("click", async () => {
    d.close("no");
    if (!(await confirmBox("Hapus unit " + r.number + "?", "Unit dan data penyewanya hilang dari situs dan konsol. Tindakan ini tidak bisa dibatalkan."))) return;
    rooms = rooms.filter(x => x.id !== r.id); delete tenants[r.id];
    if (await guard(saveRooms, "Unit dihapus")) { note("Menghapus unit " + r.number); show(); }
  });
  d.showModal();
  d.addEventListener("close", async () => {
    if (d.returnValue !== "save") return;
    const number = f.number.value.trim(), wh = f.type.value === "gudang";
    const id = r.id || (wh ? "g" : "r") + number.toLowerCase().replace(/[^a-z0-9]/g, "") + (isNew ? "-" + Date.now().toString(36).slice(-4) : "");
    const next = { id, number, type: f.type.value, floor: wh ? 0 : +f.floor.value, area: +f.area.value, capacity: +f.capacity.value, status: f.status.value,
      rent: wh ? 0 : +f.rent.value, service: wh ? 0 : +f.service.value, electricity: wh ? 0 : +f.electricity.value, yearly: wh ? +f.yearly.value : 0,
      features: f.features.value.split(",").map(s => s.trim()).filter(Boolean), photo: $("[data-k=photo]", f).value.trim() };
    const i = rooms.findIndex(x => x.id === id); i < 0 ? rooms.push(next) : (rooms[i] = next);
    const tn = { tenant: f.tenant.value.trim(), phone: f.tphone.value.trim(), leaseEnd: f.leaseEnd.value, notes: f.notes.value.trim() };
    tn.tenant || tn.leaseEnd || tn.notes || tn.phone ? (tenants[id] = tn) : delete tenants[id];
    if (await guard(saveRooms, "Unit disimpan")) { note(`${isNew ? "Menambah" : "Menyunting"} unit ${number}`); show(); }
  }, { once: true });
}

// unggah / kosongkan gambar pada semua .imgfield di dalam root
function wireImages(root, keyFor) {
  root.addEventListener("change", async e => {
    const up = e.target.closest("[data-upload]"); if (!up || !up.files[0]) return;
    const box = up.closest("[data-img]"), input = $("input[data-k]", box);
    try {
      const data = await shrink(up.files[0]);
      const key = (input.value.startsWith("fs:") ? input.value.slice(3) : keyFor(box)).replace(/[^\w-]/g, "-");
      if (await guard(() => be.set("photos/" + key, { data }), "Gambar diunggah. Simpan untuk menerapkan.")) { input.value = "fs:" + key; $("[data-prev]", box).src = data; }
    } catch { toast("Berkas itu bukan gambar yang bisa dibaca."); }
    up.value = "";
  });
  root.addEventListener("click", e => {
    const c = e.target.closest("[data-clear]"); if (!c) return;
    const box = c.closest("[data-img]"); $("input[data-k]", box).value = ""; $("[data-prev]", box).removeAttribute("src");
  });
  root.addEventListener("change", e => { if (e.target.matches("[data-img] input[data-k]")) hydrateImages(root); });
}

/* ---------- aksi ---------- */
const readFac = () => $$("#facForm .item").map((el, i) => ({ id: site.facilities[i]?.id || "fac-" + Date.now() + i, title: $("[data-k=title]", el).value.trim(), description: $("[data-k=description]", el).value.trim(), highlights: $("[data-k=highlights]", el).value.split("\n").map(s => s.trim()).filter(Boolean), image: $("[data-k=image]", el).value.trim() }));
const readPlaces = () => $$("#placeForm .rowedit").map((el, i) => ({ id: site.places[i]?.id || "p" + Date.now() + i, cat: $("[data-k=cat]", el).value, name: $("[data-k=name]", el).value.trim(), distance: $("[data-k=distance]", el).value.trim(), minutes: +$("[data-k=minutes]", el).value || 1 }));

const actions = {
  async seed() {
    site = structuredClone(SEED.site); rooms = structuredClone(SEED.rooms);
    if (await guard(async () => { await saveSite(); await saveRooms(); await saveBusy(); }, "Data awal tersimpan")) { empty = false; show(); }
  },
  csv() {
    const head = ["Nomor", "Jenis", "Lantai", "Luas m2", "Status", "Sewa ruang", "Service charge", "Listrik", "Total per bulan", "Sewa per tahun", "Penyewa", "Akhir sewa", "Catatan"];
    const rows = [...rooms].sort(byNumber).map(r => { const t = tenants[r.id] || {}; return [r.number, r.type, r.floor, r.area, STATUS[r.status], r.rent, r.service, r.electricity, isWh(r) ? "" : monthly(r), r.yearly || "", t.tenant || "", t.leaseEnd || "", t.notes || ""]; });
    download("unit-cahaya-palmerah.csv", "﻿" + [head, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\r\n"), "text/csv");
  },
  "add-room": () => roomDialog(),
  "edit-room": el => roomDialog(rooms.find(r => r.id === el.closest("tr").dataset.id)),
  async "del-res"(el) {
    const id = el.closest("tr").dataset.id;
    if (!(await confirmBox("Hapus reservasi ini?", "Reservasi hilang dari daftar dan jamnya dibuka lagi di formulir publik."))) return;
    busy = busy.filter(b => b.id !== id);
    await guard(async () => { await be.remove("reservations", id); await saveBusy(); }, "Reservasi dihapus");
  },
  async "del-ask"(el) {
    if (await confirmBox("Hapus pertanyaan ini?", "Pesan ini hilang dari daftar dan tidak bisa dikembalikan.")) await guard(() => be.remove("inquiries", el.closest("tr").dataset.id), "Pertanyaan dihapus");
  },
  "add-fac"() { site.facilities = [...readFac(), { id: "fac-" + Date.now(), title: "", description: "", highlights: [], image: "" }]; show(); $$("#facForm [data-k=title]").at(-1).focus(); },
  "fac-del"(el) { const a = readFac(); a.splice(+el.closest(".item").dataset.i, 1); site.facilities = a; show(); toast("Dihapus dari daftar. Simpan untuk menerapkan."); },
  "fac-up"(el) { const a = readFac(), i = +el.closest(".item").dataset.i; [a[i - 1], a[i]] = [a[i], a[i - 1]]; site.facilities = a; show(); },
  "fac-down"(el) { const a = readFac(), i = +el.closest(".item").dataset.i; [a[i + 1], a[i]] = [a[i], a[i + 1]]; site.facilities = a; show(); },
  "add-place"() { site.places = [...readPlaces(), { id: "p" + Date.now(), cat: "biz", name: "", distance: "", minutes: 5 }]; show(); $$("#placeForm [data-k=name]").at(-1).focus(); },
  "place-del"(el) { const a = readPlaces(); a.splice(+el.closest(".rowedit").dataset.i, 1); site.places = a; show(); toast("Dihapus dari daftar. Simpan untuk menerapkan."); },
  async backup() {
    const pass = await promptBox("Kunci berkas cadangan", "Berkas memuat data penyewa. Beri kata sandi supaya isinya terenkripsi. Kosongkan bila tidak perlu.", { optional: true, action: "Unduh" });
    if (pass === null) return;
    const data = { version: 1, site, rooms, tenants, busy };
    download(`cadangan-cahaya-palmerah-${new Date().toISOString().slice(0, 10)}${pass ? ".enc" : ""}.json`, JSON.stringify(pass ? await seal(data, pass) : data, null, 2), "application/json");
  },
  async "restore-repo"() {
    try { const r = await fetch("../data/penyewa.enc.json", { cache: "no-store" }); if (!r.ok) throw 0; restore(await r.json()); }
    catch { toast("Berkas data terenkripsi tidak ditemukan di repositori."); }
  },
  offer: el => offerLetter(rooms.find(r => r.id === el.closest("tr").dataset.id)),
  notif: () => Notification.requestPermission().then(p => { toast(p === "granted" ? "Notifikasi peramban aktif" : "Notifikasi ditolak oleh peramban"); show(); }),
  "add-mgr"() { site.managers = [...readManagers(), { name: "", wa: "", email: "" }]; show(); $$("#mgrForm [data-k=name]").at(-1).focus(); },
  "mgr-del"(el) { const a = readManagers(); a.splice(+el.closest(".rowedit").dataset.i, 1); site.managers = a; show(); },
  "test-notify"() {
    if (!site.notifyUrl && !site.notifyEmail) return toast("Isi alamat penerus atau email terlebih dahulu, lalu simpan.");
    const body = { subject: "Uji kabar dari konsol", name: user.email, message: "Bila pesan ini sampai, penerus kabar sudah bekerja." };
    if (site.notifyUrl) fetch(site.notifyUrl, { method: "POST", mode: "no-cors", body: JSON.stringify(body) });
    else fetch("https://formsubmit.co/ajax/" + encodeURIComponent(site.notifyEmail), { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ _subject: `[${site.brand}] ${body.subject}`, ...body }) });
    toast("Kabar uji dikirim. Periksa kotak masuk atau WhatsApp Anda.");
  },
  "rep-copy": () => navigator.clipboard.writeText($("#repText").value).then(() => toast("Laporan disalin")),
  "rep-print"() { const w = window.open("", "_blank"); w.document.write(`<pre style="font:15px/1.6 system-ui;white-space:pre-wrap;max-width:720px;margin:40px auto">${esc($("#repText").value)}</pre>`); w.document.close(); w.print(); },
  "rep-kind"(el) { ui.rep = el.dataset.kind; show(); },
  "kos-gen"() {
    readKosForm();
    const b = $("#gB").value, f = +$("#gF").value || 1, n = Math.min(40, +$("#gN").value || 0), size = $("#gS").value.trim(), price = +$("#gP").value || 0;
    const have = new Set(kos.rooms.map(x => x.no)); let made = 0;
    for (let i = 1; made < n && i < 100; i++) { const no = `${b}-${f}${String(i).padStart(2, "0")}`; if (have.has(no)) continue; kos.rooms.push({ id: kosId(), b, f, no, size, price, status: "tersedia", tenant: "", phone: "", start: "", end: "", notes: "" }); made++; }
    show(); toast(`${made} kamar dibuat. Simpan untuk menerapkan.`);
  },
  "kos-room"(el) { readKosForm(); kosRoomDialog(kos.rooms.find(x => x.id === el.dataset.id)); },
  "kos-new"(el) { readKosForm(); kosRoomDialog({ id: kosId(), b: el.dataset.b, f: +el.dataset.f, no: "", size: "", price: 0, status: "tersedia", tenant: "", phone: "", start: "", end: "", notes: "" }); },
  "kos-add-market"() { readKosForm(); kos.market.push({ name: "", addr: "", price: 0, detail: "", source: "" }); show(); },
  "kos-del-market"(el) { readKosForm(); kos.market.splice(+el.closest(".rowedit").dataset.i, 1); show(); },
  "stat-reload"() { statRows = null; show(); },
  "utm-copy": () => navigator.clipboard.writeText($("#utmOut").value).then(() => toast("Tautan kampanye disalin"))
};

async function restore(data) {
  if (data.enc) {
    const pass = await promptBox("Berkas terenkripsi", "Masukkan kata sandi berkas ini.", { action: "Buka" });
    if (pass === null) return;
    try { data = await unseal(data, pass); } catch { return toast("Kata sandi salah."); }
  }
  if (!Array.isArray(data.rooms)) return toast("Berkas itu bukan cadangan yang sah.");
  const partial = !data.site;
  if (!(await confirmBox("Pulihkan data?", partial ? `${data.rooms.length} unit dan data penyewa di database akan diganti dengan isi berkas ini.` : `Konten situs dan ${data.rooms.length} unit di database akan diganti dengan isi berkas ini.`, "Pulihkan"))) return;
  if (!partial) site = { ...structuredClone(SEED.site), ...data.site };
  rooms = data.rooms.map(({ tenant, ...r }) => r); tenants = data.tenants || {}; busy = data.busy || busy;
  if (await guard(async () => { await saveSite(); await saveRooms(); await saveBusy(); }, "Data dipulihkan")) { empty = false; note("Memulihkan data dari cadangan"); show("ringkasan"); }
}

/* ---------- kos-kosan: dikelola di konsol, tampil di situs hanya bila dinyalakan ---------- */
const KOS_SEED = {
  info: (({ photos, roomFacilities, sharedFacilities, around, near, ...i }) => i)(structuredClone(KOS_INFO)),
  rooms: [],
  notes: "Data awal dari brosur Cahaya Palmerah Residence: dua gedung lima lantai (B tanpa lift, C dengan lift). Nomor kamar, harga, dan penghuni belum ada.",
  market: [{ name: "Pal Residence", addr: "Jl. Palmerah Utara III No. 1D", price: 2500000, detail: "Kos campur, kamar 4 x 4,5 m, AC, kamar mandi dalam, Wi-Fi, water heater, spring bed", source: "rumahqu.com, sewakost.com" }]
};
const kosId = () => "k" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
function readKosForm() {
  const f = $("#kosForm"); if (!f) return;
  $$("[data-ki]", f).forEach(el => (kos.info[el.dataset.ki] = el.value.trim()));
  kos.info.buildings = $$(".rowedit--bld", f).map((el, i) => ({ id: $("[data-k=id]", el).value.trim().toUpperCase() || String.fromCharCode(65 + i), name: $("[data-k=name]", el).value.trim(), floors: +$("[data-k=floors]", el).value || 1, lift: $("[data-k=lift]", el).checked }));
  kos.notes = $("#kosNotes").value.trim();
  kos.market = $$("#kosMarket .rowedit").map(el => ({ name: $("[data-k=name]", el).value.trim(), addr: $("[data-k=addr]", el).value.trim(), price: +$("[data-k=price]", el).value || 0, detail: $("[data-k=detail]", el).value.trim(), source: $("[data-k=source]", el).value.trim() }));
  site.kosOn = $("#kosOn").checked;
}
async function saveKos() {
  await be.set("private/kos", kos);
  if (site.kosOn) await be.set("public/kos", { info: kos.info, rooms: kos.rooms.map(({ tenant, phone, start, end, notes, ...r }) => r) });
  else await be.del("public/kos");
  await saveSite();
}
function kosRoomDialog(r) {
  const d = $("#dlg"); d.className = "dlg";
  const b = kos.info.buildings;
  d.innerHTML = `<form method="dialog" id="krForm"><header><h2>Kamar ${esc(r.no || "baru")}</h2><button class="iconbtn" value="no" formnovalidate aria-label="Tutup">✕</button></header><div class="dlg__body">
    <div class="grid3"><label class="field"><span>Nomor kamar</span><input name="no" value="${esc(r.no)}" required maxlength="12"></label>
      <label class="field"><span>Gedung</span><select name="b">${b.map(x => `<option value="${esc(x.id)}"${x.id === r.b ? " selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>
      <label class="field"><span>Lantai</span><input name="f" type="number" min="1" max="20" value="${r.f}" required></label></div>
    <div class="grid3"><label class="field"><span>Ukuran</span><input name="size" value="${esc(r.size)}" placeholder="3 x 4 m"></label>
      <label class="field"><span>Sewa per bulan (Rp)</span><input name="price" type="number" min="0" step="50000" value="${r.price || ""}"></label>
      <label class="field"><span>Status</span><select name="status">${opts(STATUS, r.status)}</select></label></div>
    <div class="grid2"><label class="field"><span>Penghuni</span><input name="tenant" value="${esc(r.tenant)}"></label><label class="field"><span>WhatsApp penghuni</span><input name="phone" value="${esc(r.phone)}" inputmode="tel"></label></div>
    <div class="grid2"><label class="field"><span>Mulai sewa</span><input name="start" type="date" value="${esc(r.start)}"></label><label class="field"><span>Akhir sewa</span><input name="end" type="date" value="${esc(r.end)}"></label></div>
    <label class="field"><span>Catatan internal</span><textarea name="notes" rows="2">${esc(r.notes)}</textarea></label></div>
    <footer><button type="button" class="btn btn--danger" data-del>Hapus kamar</button><button class="btn btn--ghost" value="no" formnovalidate>Batal</button><button class="btn btn--primary" value="save">Simpan</button></footer></form>`;
  const f = $("#krForm");
  $("[data-del]", f).onclick = async () => { d.close("no"); kos.rooms = kos.rooms.filter(x => x.id !== r.id); if (await guard(saveKos, "Kamar dihapus")) show(); };
  d.showModal();
  d.addEventListener("close", async () => {
    if (d.returnValue !== "save") return;
    Object.assign(r, { no: f.no.value.trim(), b: f.b.value, f: +f.f.value, size: f.size.value.trim(), price: +f.price.value || 0, status: f.status.value, tenant: f.tenant.value.trim(), phone: f.phone.value.trim(), start: f.start.value, end: f.end.value, notes: f.notes.value.trim() });
    if (!kos.rooms.includes(r)) kos.rooms.push(r);
    if (await guard(saveKos, "Kamar disimpan")) { note("Menyunting kamar kos " + r.no); show(); }
  }, { once: true });
}
views.kos = () => {
  const i = kos.info, r = kos.rooms, free = r.filter(x => x.status === "tersedia"), priced = r.filter(x => x.price), filled = r.filter(x => x.status === "tersewa");
  const ready = r.length > 0 && priced.length === r.length;
  const fi = (label, key, attrs = "") => `<label class="field"><span>${label}</span><input data-ki="${key}" value="${esc(i[key] || "")}" ${attrs}></label>`;
  return `<header><div><h1>Kos-kosan</h1><p>${esc(i.name)}. Menu ini tersembunyi dari situs publik sampai Anda menyalakannya.</p></div></header>
  <form class="formpanel" id="kosForm" style="max-width:none">
  <div class="panel" style="border-left:4px solid ${site.kosOn ? "var(--leaf)" : "var(--sun)"}"><label class="switch"><input type="checkbox" id="kosOn" ${site.kosOn ? "checked" : ""}><span><b>Tampilkan menu Kos di situs publik</b>
    <small>${ready ? "Semua kamar sudah berharga. Halaman kos siap ditayangkan." : r.length ? `${priced.length} dari ${r.length} kamar sudah berharga. Lengkapi harga sebelum menayangkan.` : "Belum ada kamar terdata. Buat kamar dan isi harganya sebelum menayangkan."} Perubahan berlaku setelah disimpan.</small></span></label></div>
  <div class="tiles"><div class="tile"><span>Kamar terdata</span><b>${r.length}</b><small>${free.length} tersedia, ${filled.length} terisi</small></div>
    <div class="tile tile--money"><span>Tagihan berjalan</span><b>${rp(filled.reduce((a, x) => a + x.price, 0))}</b><small>per bulan dari kamar terisi</small></div>
    <div class="tile tile--money"><span>Potensi kamar kosong</span><b>${rp(free.reduce((a, x) => a + x.price, 0))}</b><small>per bulan</small></div>
    <div class="tile tile--money"><span>Pembanding terdekat</span><b>${kos.market.length ? rp(kos.market.reduce((a, m) => a + m.price, 0) / kos.market.length) : "–"}</b><small>rata-rata per bulan</small></div></div>
  <div class="panel formpanel" style="max-width:none"><h2>Informasi untuk calon penghuni</h2>
    <div class="grid2">${fi("Nama", "name")}${fi("Kalimat singkat", "tagline")}</div>
    <label class="field"><span>Keterangan</span><textarea data-ki="description" rows="2">${esc(i.description)}</textarea></label>
    <div class="grid2">${fi("Sewa minimal", "minStay", 'placeholder="3 bulan"')}${fi("Deposit", "deposit", 'placeholder="satu bulan sewa"')}</div>
    <label class="field"><span>Ketentuan penghuni</span><textarea data-ki="rules" rows="3" placeholder="Jam tamu, aturan parkir, pembayaran">${esc(i.rules)}</textarea></label>
    <div class="field"><span>Gedung</span>${i.buildings.map(b => `<div class="rowedit rowedit--bld"><input data-k="id" value="${esc(b.id)}" aria-label="Kode gedung" maxlength="3"><input data-k="name" value="${esc(b.name)}" aria-label="Nama gedung"><input data-k="floors" type="number" min="1" max="20" value="${b.floors}" aria-label="Jumlah lantai"><label class="switch"><input type="checkbox" data-k="lift" ${b.lift ? "checked" : ""}><span>Ada lift</span></label></div>`).join("")}</div></div>
  <div class="panel"><h2>Buat kamar sekaligus</h2><div class="rowedit rowedit--gen">
      <select id="gB" aria-label="Gedung">${i.buildings.map(b => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join("")}</select>
      <input id="gF" type="number" min="1" max="20" value="1" aria-label="Lantai" title="Lantai"><input id="gN" type="number" min="1" max="40" value="8" aria-label="Jumlah kamar" title="Jumlah kamar">
      <input id="gS" placeholder="Ukuran, mis. 3 x 4 m" aria-label="Ukuran"><input id="gP" type="number" min="0" step="50000" placeholder="Sewa / bulan" aria-label="Sewa per bulan">
      <button type="button" class="btn btn--primary btn--sm" data-act="kos-gen">Buat kamar</button></div>
    <p class="muted" style="margin-top:8px">Nomor dibuat otomatis, misalnya B-101 sampai B-108. Setiap kamar bisa disunting dari denah di bawah.</p></div>
  <div class="cols">${i.buildings.map(b => { const mine = r.filter(x => x.b === b.id); return `<div class="panel"><div class="item__head" style="margin-bottom:10px"><h2 style="margin:0">${esc(b.name)}</h2><span class="muted">${b.lift ? "Dengan lift" : "Tanpa lift"}, ${mine.length} kamar</span></div>
    ${Array.from({ length: b.floors }, (_, n) => b.floors - n).map(f => `<div class="kfloor"><b>${f}</b><div>${mine.filter(x => x.f === f).sort((x, y) => x.no.localeCompare(y.no, "id", { numeric: true })).map(x => `<button type="button" class="kroom kroom--${x.status}${x.price ? "" : " kroom--todo"}" data-act="kos-room" data-id="${x.id}" title="${esc(x.tenant || STATUS[x.status])}${x.price ? ", " + rp(x.price) : ", harga belum diisi"}">${esc(x.no)}</button>`).join("")}<button type="button" class="kroom kroom--add" data-act="kos-new" data-b="${esc(b.id)}" data-f="${f}" aria-label="Tambah kamar di lantai ${f}">+</button></div></div>`).join("")}</div>`; }).join("")}</div>
  <div class="panel" id="kosMarket"><div class="item__head" style="margin-bottom:12px"><h2 style="margin:0">Pembanding di sekitar</h2><button type="button" class="btn btn--ghost btn--sm" data-act="kos-add-market">Tambah pembanding</button></div>
    ${kos.market.map((m, n) => `<div class="rowedit rowedit--market" data-i="${n}"><input data-k="name" value="${esc(m.name)}" placeholder="Nama kos" aria-label="Nama kos"><input data-k="addr" value="${esc(m.addr)}" placeholder="Alamat" aria-label="Alamat"><input data-k="price" type="number" min="0" step="50000" value="${m.price || ""}" placeholder="Harga / bulan" aria-label="Harga per bulan"><input data-k="source" value="${esc(m.source)}" placeholder="Sumber" aria-label="Sumber"><button type="button" class="iconbtn" data-act="kos-del-market" aria-label="Hapus pembanding">✕</button><input data-k="detail" class="wide" value="${esc(m.detail)}" placeholder="Keterangan" aria-label="Keterangan"></div>`).join("")}</div>
  <div class="panel formpanel" style="max-width:none"><h2>Catatan internal</h2><textarea id="kosNotes" rows="3">${esc(kos.notes)}</textarea></div>
  <div class="savebar"><button class="btn btn--primary">Simpan data kos</button>${site.kosOn ? `<a class="btn btn--ghost" href="../kos.html" target="_blank" rel="noopener">Lihat halaman kos</a>` : ""}</div></form>`;
};

/* ---------- pengunjung ---------- */
let statRows = null;
const PAGES = { index: "Beranda", unit: "Direktori unit", meeting: "Ruang meeting", kos: "Kos", lokasi: "Lokasi", kontak: "Kontak" };
const SRC = { google: "Google", langsung: "Langsung / ketik alamat", whatsapp: "WhatsApp", medsos: "Media sosial", mesin_cari_lain: "Mesin pencari lain", situs_lain: "Situs lain" };
views.pengunjung = () => {
  if (!statRows) { be.stats(30).then(rows => { statRows = rows; if (view === "pengunjung") show(); }).catch(() => { statRows = []; if (view === "pengunjung") show(); }); return `<header><div><h1>Pengunjung</h1><p>Memuat statistik 30 hari terakhir…</p></div></header>`; }
  const days = Array.from({ length: 30 }, (_, i) => new Date(Date.now() + 7 * 36e5 - (29 - i) * 864e5).toISOString().slice(0, 10));
  const by = Object.fromEntries(statRows.map(r => [r.id, r])), sum = k => statRows.reduce((a, r) => a + (r[k] || 0), 0);
  const group = pre => { const o = {}; statRows.forEach(r => Object.keys(r).forEach(k => { if (k.startsWith(pre)) o[k.slice(pre.length)] = (o[k.slice(pre.length)] || 0) + r[k]; })); return Object.entries(o).sort((a, b) => b[1] - a[1]); };
  const max = Math.max(1, ...days.map(d => by[d]?.v || 0)), v = sum("v"), u = sum("u"), leads = sum("wa") + sum("form_ask") + sum("form_book");
  const list = (rows, label) => rows.length ? `<table class="t"><tbody>${rows.slice(0, 8).map(([k, n]) => `<tr><td>${esc(label(k))}</td><td class="num"><b>${n}</b></td><td style="width:40%"><span class="bar1"><i style="width:${(n / rows[0][1]) * 100}%"></i></span></td></tr>`).join("")}</tbody></table>` : `<p class="muted">Belum ada data.</p>`;
  return `<header><div><h1>Pengunjung</h1><p>30 hari terakhir. Hanya penghitung harian yang disimpan, tanpa data pribadi pengunjung.</p></div><div class="bar"><button class="btn btn--ghost btn--sm" data-act="stat-reload">Muat ulang</button></div></header>
  <div class="tiles"><div class="tile"><span>Halaman dibuka</span><b>${v}</b><small>${by[days[29]]?.v || 0} hari ini</small></div><div class="tile"><span>Pengunjung</span><b>${u}</b><small>dihitung sekali per hari</small></div>
    <div class="tile"><span>Klik WhatsApp</span><b>${sum("wa")}</b><small>dari semua tombol</small></div><div class="tile"><span>Formulir terkirim</span><b>${sum("form_ask") + sum("form_book")}</b><small>${sum("form_ask")} pertanyaan, ${sum("form_book")} reservasi</small></div>
    <div class="tile"><span>Menjadi kontak</span><b>${u ? ((leads / u) * 100).toFixed(1).replace(".", ",") : "0"}%</b><small>klik WhatsApp dan formulir per pengunjung</small></div></div>
  <div class="panel"><h2>Kunjungan per hari</h2><div class="chart" role="img" aria-label="Grafik kunjungan harian">${days.map(d => `<div title="${dateId(d)}: ${by[d]?.v || 0} halaman, ${by[d]?.u || 0} pengunjung"><i style="height:${((by[d]?.v || 0) / max) * 100}%"></i><small>${+d.slice(8) === 1 || d === days[0] || d === days[29] ? +d.slice(8) + "/" + +d.slice(5, 7) : ""}</small></div>`).join("")}</div></div>
  <div class="cols" style="margin-top:16px"><div class="panel"><h2>Halaman</h2>${list(group("p_"), k => PAGES[k] || k)}</div><div class="panel"><h2>Asal pengunjung</h2>${list(group("r_"), k => SRC[k] || (k.startsWith("utm_") ? "Kampanye: " + k.slice(4) : k))}</div>
    <div class="panel"><h2>Unit paling sering dibuka</h2>${list(group("unit_"), k => "Unit " + (rooms.find(r => r.id === k)?.number || k))}</div><div class="panel"><h2>Perangkat</h2>${list(group("d_"), k => (k === "m" ? "Ponsel" : "Komputer / tablet"))}</div></div>`;
};

/* ---------- SEO ---------- */
const SEO_PAGES = [["index", "Beranda", ""], ["unit", "Direktori unit", "unit.html"], ["meeting", "Ruang meeting", "meeting.html"], ["lokasi", "Lokasi", "lokasi.html"], ["kontak", "Kontak", "kontak.html"]];
const SEO_DEF = { index: ["Sewa Ruang Kantor Jakarta Barat | Cahaya Palmerah Building, Palmerah Slipi", "Sewa ruang kantor, gudang, dan ruang meeting di Palmerah, Jakarta Barat. Rincian sewa, service charge, dan listrik ditampilkan terbuka."], unit: ["Direktori Unit Kantor dan Gudang | Cahaya Palmerah Building", "Daftar lengkap unit kantor dan gudang di Cahaya Palmerah Building, Palmerah."], meeting: ["Sewa Ruang Meeting Palmerah per Jam | Cahaya Palmerah Building", "Ruang meeting 50 m² untuk sampai 20 orang di Palmerah, Jakarta Barat. Pesan per jam atau seharian."], lokasi: ["Lokasi dan Akses | Cahaya Palmerah Building, Jl. Palmerah Utara III", "Lima menit dari Stasiun Palmerah, dekat Gerbang Tol Slipi, Senayan, dan Sudirman."], kontak: ["Kontak dan Jadwal Survei | Cahaya Palmerah Building", "Tanya harga sewa, ajukan sewa, atau jadwalkan survei lokasi di Cahaya Palmerah Building."] };
const siteUrl = () => (site.siteUrl || location.origin + location.pathname.replace(/kelola\/.*$/, "")).replace(/\/?$/, "/");
views.seo = () => {
  const base = siteUrl(), seo = site.seo || {};
  return `<header><div><h1>SEO dan promosi</h1><p>Atur tampilan situs di hasil pencarian Google dan buat tautan kampanye yang bisa dilacak.</p></div></header>
  <form class="formpanel" id="seoForm" style="max-width:none"><div class="cols">${SEO_PAGES.map(([k, name, path]) => { const t = seo[k]?.title || SEO_DEF[k][0], d = seo[k]?.desc || SEO_DEF[k][1]; return `<div class="panel formpanel" data-seo="${k}"><h2>${name}</h2>
      <label class="field"><span>Judul <em data-len="t">${t.length} / 60</em></span><input data-k="title" value="${esc(t)}" maxlength="90"></label>
      <label class="field"><span>Deskripsi <em data-len="d">${d.length} / 155</em></span><textarea data-k="desc" rows="3" maxlength="220">${esc(d)}</textarea></label>
      <div class="serp"><small>${esc(base + path)}</small><b>${esc(t)}</b><span>${esc(d)}</span></div>
      <div class="bar"><a class="btn btn--ghost btn--sm" target="_blank" rel="noopener" href="https://pagespeed.web.dev/analysis?url=${encodeURIComponent(base + path)}">Uji kecepatan</a><a class="btn btn--ghost btn--sm" target="_blank" rel="noopener" href="https://www.google.com/search?q=${encodeURIComponent("site:" + (base + path).replace(/^https?:\/\//, ""))}">Cek di Google</a></div></div>`; }).join("")}
    <div class="panel formpanel"><h2>Alat Google</h2>
      <label class="field"><span>Alamat situs utama</span><input data-site="siteUrl" type="url" value="${esc(site.siteUrl || base)}"></label>
      <label class="field"><span>ID Google Analytics <em>opsional, format G-XXXXXXX</em></span><input data-site="gaId" value="${esc(site.gaId || "")}" placeholder="G-XXXXXXXXXX"></label>
      <div class="bar"><a class="btn btn--ghost btn--sm" target="_blank" rel="noopener" href="https://search.google.com/search-console/welcome">Daftarkan ke Search Console</a><a class="btn btn--ghost btn--sm" target="_blank" rel="noopener" href="${esc(base)}sitemap.xml">Lihat sitemap</a><a class="btn btn--ghost btn--sm" target="_blank" rel="noopener" href="https://search.google.com/test/rich-results?url=${encodeURIComponent(base)}">Uji data terstruktur</a><a class="btn btn--ghost btn--sm" target="_blank" rel="noopener" href="https://business.google.com/">Profil Bisnis Google</a></div>
      <p class="muted">Kirim alamat sitemap di Search Console supaya semua halaman cepat terindeks. Profil Bisnis Google menampilkan gedung di Google Maps dan pencarian lokal.</p></div>
    <div class="panel formpanel"><h2>Tautan kampanye</h2><p class="muted">Pakai tautan ini di iklan, Instagram, atau brosur. Kunjungannya muncul terpisah di menu Pengunjung.</p>
      <div class="grid2"><label class="field"><span>Nama kampanye</span><input id="utmS" placeholder="instagram, brosur, olx" autocapitalize="none"></label><label class="field"><span>Halaman tujuan</span><select id="utmP">${SEO_PAGES.map(([k, name, path]) => `<option value="${path}">${name}</option>`).join("")}</select></label></div>
      <input id="utmOut" readonly value="${esc(base)}?utm_source=" aria-label="Tautan kampanye"><div class="bar"><button type="button" class="btn btn--ghost btn--sm" data-act="utm-copy">Salin tautan</button></div></div></div>
    <div class="savebar"><button class="btn btn--primary">Simpan SEO</button></div></form>`;
};

/* ---------- penawaran, tagihan, laporan ---------- */
const mgrWa = () => (site.managers || []).filter(m => m.wa);
function offerText(r) {
  const yr = r.rent * (site.promoCash ? 11 : 12) + (r.service + r.electricity) * 12;
  return isWh(r) ? `Penawaran sewa ${site.brand}\nGudang ${r.number}, ${r.area} m²\nSewa per tahun: ${rp(r.yearly)}\n\n${site.address}\n${site.contactPerson}, ${site.phone}`
    : `Penawaran sewa ${site.brand}\nUnit ${r.number}, ${floorName(r.floor)}, ${r.area} m²\n\nSewa ruang: ${rp(r.rent)}/bulan\nService charge: ${rp(r.service)}/bulan\nListrik: ${rp(r.electricity)}/bulan\nTotal: ${rp(monthly(r))}/bulan\n\nBayar tunai setahun: ${rp(yr)}${site.promoCash ? " (gratis 1 bulan sewa ruang)" : ""}\nSudah termasuk parkir, keamanan 24 jam, dan layanan administrasi.\n\n${site.address}\n${site.contactPerson}, ${site.phone}`;
}
function offerLetter(r) {
  const d = $("#dlg"); d.className = "dlg";
  const today = new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
  d.innerHTML = `<form method="dialog"><header><h2>Penawaran unit ${esc(r.number)}</h2><button class="iconbtn" value="no" aria-label="Tutup">✕</button></header>
  <div class="dlg__body"><div class="grid2"><label class="field"><span>Kepada</span><input id="ofTo" placeholder="Nama calon penyewa"></label><label class="field"><span>WhatsApp calon penyewa</span><input id="ofWa" inputmode="tel" placeholder="0812…"></label></div>
  <label class="field"><span>Isi penawaran</span><textarea id="ofText" rows="13">${esc(offerText(r))}</textarea></label></div>
  <footer><button type="button" class="btn btn--ghost" id="ofPrint">Cetak surat</button><button type="button" class="btn btn--wa" id="ofSend">Kirim lewat WhatsApp</button></footer></form>`;
  d.showModal();
  $("#ofSend").onclick = () => { const to = $("#ofTo").value.trim(), text = (to ? `Yth. ${to},\n\n` : "") + $("#ofText").value; window.open($("#ofWa").value.trim() ? wa($("#ofWa").value, text) : "https://wa.me/?text=" + encodeURIComponent(text), "_blank", "noopener"); note(`Mengirim penawaran unit ${r.number}${to ? " ke " + to : ""}`); };
  $("#ofPrint").onclick = () => { const w = window.open("", "_blank"); w.document.write(`<title>Penawaran ${esc(r.number)}</title><div style="font:15px/1.65 Georgia,serif;max-width:680px;margin:48px auto;color:#222"><h2 style="margin:0">${esc(site.companyName)}</h2><p style="margin:2px 0 28px;color:#555">${esc(site.address)}<br>${esc(site.phone)}, ${esc(site.email)}</p><p>Jakarta, ${today}</p><p>Kepada Yth.<br><b>${esc($("#ofTo").value || "Bapak/Ibu calon penyewa")}</b></p><pre style="font:inherit;white-space:pre-wrap">${esc($("#ofText").value)}</pre><p style="margin-top:48px">Hormat kami,<br><br><br>${esc(site.contactPerson)}<br>${esc(site.companyName)}</p></div>`); w.document.close(); w.print(); };
}
function tenantBook() {
  const map = {};
  for (const r of rooms) { const t = tenants[r.id]; if (!t?.tenant || r.status === "tersedia") continue;
    const k = t.tenant.toLowerCase(); (map[k] ||= { name: t.tenant, phone: "", units: [], monthly: 0, yearly: 0, ends: [] });
    map[k].units.push(r); map[k].phone ||= t.phone || ""; isWh(r) ? (map[k].yearly += r.yearly) : (map[k].monthly += monthly(r)); if (t.leaseEnd) map[k].ends.push(t.leaseEnd); }
  return Object.values(map).sort((a, b) => b.monthly - a.monthly);
}
const monthName = () => new Date().toLocaleDateString("id-ID", { month: "long", year: "numeric" });
function billText(t) {
  return `Yth. ${t.name},\n\nBerikut tagihan ${site.brand} untuk ${monthName()}:\n${t.units.filter(r => !isWh(r)).map(r => `Unit ${r.number}: sewa ${rp(r.rent)}, service charge ${rp(r.service)}, listrik ${rp(r.electricity)} = ${rp(monthly(r))}`).join("\n")}${t.monthly ? `\nTotal bulan ini: ${rp(t.monthly)}` : ""}${t.yearly ? `\nSewa gudang (${t.units.filter(isWh).map(r => r.number).join(", ")}): ${rp(t.yearly)} per tahun` : ""}\n\nMohon konfirmasi setelah pembayaran. Terima kasih.\n${site.contactPerson}, ${site.brand}`;
}
function report(kind) {
  const n = s => rooms.filter(r => r.status === s).length, today = new Date().toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const free = rooms.filter(r => r.status === "tersedia").sort(byNumber);
  if (kind === "promo") return `Unit tersedia di ${site.brand}\n${site.address}\n\n${free.filter(r => !isWh(r)).map(r => `• ${r.number}, ${r.area} m², ${rp(monthly(r))}/bulan`).join("\n")}${free.some(isWh) ? "\n\nGudang:\n" + free.filter(isWh).map(r => `• ${r.number}, ${r.area} m², ${rp(r.yearly)}/tahun`).join("\n") : ""}${site.promoCash ? "\n\nBayar tunai setahun, gratis 1 bulan sewa ruang." : ""}\n\nInfo dan survei: ${site.contactPerson}, WhatsApp ${site.whatsapp}`;
  const todayIso = new Date().toISOString().slice(0, 10);
  const up = reservations.filter(x => x.date >= todayIso && x.status !== "batal").sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)).slice(0, 8);
  const newAsk = inquiries.filter(x => x.status === "baru"), newRes = reservations.filter(x => x.status === "baru");
  const rented = rooms.filter(r => r.status === "tersewa"), income = rented.reduce((a, r) => a + (isWh(r) ? r.yearly / 12 : monthly(r)), 0);
  const soon = Object.entries(tenants).map(([id, t]) => ({ r: rooms.find(x => x.id === id), ...t })).filter(x => x.r && x.leaseEnd && (new Date(x.leaseEnd) - Date.now()) / 864e5 < 90).sort((a, b) => a.leaseEnd.localeCompare(b.leaseEnd));
  return `Laporan ${site.brand}\n${today}\n\nKETERISIAN\nTersewa ${n("tersewa")} dari ${rooms.length} unit (${Math.round(n("tersewa") / rooms.length * 100)}%)\nTersedia ${n("tersedia")}, dalam pemesanan ${n("dipesan")}\nTagihan bulanan berjalan ${rp(income)}\n\nPERLU DITINDAKLANJUTI\n${newAsk.length} pertanyaan baru, ${newRes.length} reservasi baru${newAsk.slice(0, 6).map(x => `\n• ${x.name} (${x.phone}): ${x.topic}${x.room ? " " + x.room : ""}`).join("")}\n\nJADWAL RUANG MEETING\n${up.length ? up.map(x => `• ${dateId(x.date)} ${x.start}–${x.end}, ${x.name}${x.company ? " / " + x.company : ""} (${RES_STATUS[x.status]})`).join("\n") : "Belum ada jadwal mendatang"}\n\nSEWA BERAKHIR < 90 HARI\n${soon.length ? soon.map(x => `• ${x.r.number} ${x.tenant || ""}, ${dateId(x.leaseEnd)}`).join("\n") : "Tidak ada"}`;
}
const readManagers = () => $$("#mgrForm .rowedit").map(el => ({ name: $("[data-k=name]", el).value.trim(), wa: $("[data-k=wa]", el).value.trim(), email: $("[data-k=email]", el).value.trim() }));

views.tagihan = () => {
  const book = tenantBook();
  return `<header><div><h1>Penyewa dan tagihan</h1><p>${book.length} penyewa, tagihan ${monthName()}. Pesan dibuat otomatis dan terbuka di WhatsApp untuk Anda periksa sebelum dikirim.</p></div></header>
  <div class="tablewrap">${book.length ? `<table class="t"><thead><tr><th>Penyewa</th><th>Unit</th><th class="num">Tagihan bulanan</th><th>Akhir sewa terdekat</th><th>WhatsApp</th><th></th></tr></thead><tbody>${book.map((t, i) => `<tr data-i="${i}"><td><b>${esc(t.name)}</b></td><td class="wrapcell">${t.units.map(r => esc(r.number)).join(", ")}</td><td class="num">${t.monthly ? rp(t.monthly) : ""}${t.yearly ? `<br><small class="muted">${rp(t.yearly)} /thn gudang</small>` : ""}</td><td>${t.ends.length ? dateId(t.ends.sort()[0]) : `<span class="muted">Belum diisi</span>`}</td><td>${esc(t.phone) || `<span class="muted">Belum diisi</span>`}</td>
    <td><div class="bar"><a class="btn btn--wa btn--sm" target="_blank" rel="noopener" href="${t.phone ? wa(t.phone, billText(t)) : "https://wa.me/?text=" + encodeURIComponent(billText(t))}">Kirim tagihan</a><a class="btn btn--ghost btn--sm" target="_blank" rel="noopener" href="${(t.phone ? wa(t.phone, "") + "?text=" : "https://wa.me/?text=") + encodeURIComponent(`Yth. ${t.name},\n\nMasa sewa unit ${t.units.map(r => r.number).join(", ")} di ${site.brand}${t.ends.length ? " berakhir pada " + dateId(t.ends.sort()[0]) : " akan segera berakhir"}. Apakah Bapak/Ibu berkenan memperpanjang? Kami siap membantu prosesnya.\n\n${site.contactPerson}`)}">Ingatkan perpanjangan</a></div></td></tr>`).join("")}</tbody></table>` : `<p class="none">Belum ada data penyewa. Isi nama penyewa di data unit, atau pulihkan dari cadangan.</p>`}</div>`;
};
views.laporan = () => {
  const kind = ui.rep || "harian", text = report(kind), m = site.managers || [];
  return `<header><div><h1>Kabar dan laporan</h1><p>Kirim ringkasan ke pengelola, bagikan daftar unit kosong, dan atur siapa yang dikabari saat ada kiriman baru.</p></div></header>
  <div class="cols"><div class="panel formpanel"><h2>Susun laporan</h2>
    <div class="bar"><button class="btn btn--sm ${kind === "harian" ? "btn--primary" : "btn--ghost"}" data-act="rep-kind" data-kind="harian">Ringkasan pengelola</button><button class="btn btn--sm ${kind === "promo" ? "btn--primary" : "btn--ghost"}" data-act="rep-kind" data-kind="promo">Daftar unit tersedia</button></div>
    <textarea id="repText" rows="16">${esc(text)}</textarea>
    <div class="bar">${m.filter(x => x.wa).map(x => `<a class="btn btn--wa btn--sm" data-send="wa" data-to="${esc(x.wa)}" href="#" target="_blank" rel="noopener">WhatsApp ke ${esc(x.name || x.wa)}</a>`).join("")}
      <a class="btn btn--wa btn--sm" data-send="wa" data-to="" href="#" target="_blank" rel="noopener">WhatsApp, pilih kontak</a>
      <a class="btn btn--ghost btn--sm" data-send="mail" href="#">Email${m.some(x => x.email) ? " ke pengelola" : ""}</a>
      <button class="btn btn--ghost btn--sm" data-act="rep-copy">Salin</button><button class="btn btn--ghost btn--sm" data-act="rep-print">Cetak</button></div></div>
  <div><form class="panel formpanel" id="mgrForm"><h2>Penerima kabar</h2><p class="muted">Pengelola yang menerima laporan dan kabar kiriman baru.</p>
    ${m.map((x, i) => `<div class="rowedit rowedit--mgr" data-i="${i}"><input data-k="name" value="${esc(x.name)}" placeholder="Nama" aria-label="Nama"><input data-k="wa" value="${esc(x.wa)}" placeholder="WhatsApp" inputmode="tel" aria-label="WhatsApp"><input data-k="email" value="${esc(x.email)}" type="email" placeholder="Email" aria-label="Email"><button type="button" class="iconbtn" data-act="mgr-del" aria-label="Hapus penerima">✕</button></div>`).join("")}
    <div class="bar"><button type="button" class="btn btn--ghost btn--sm" data-act="add-mgr">Tambah penerima</button></div>
    <h2 style="margin-top:8px">Kabar otomatis saat ada kiriman</h2>
    <label class="field"><span>Email tujuan <em>cara cepat</em></span><input data-k="notifyEmail" type="email" value="${esc(site.notifyEmail || "")}" placeholder="pengelola@contoh.com"></label>
    <label class="field"><span>Alamat penerus <em>email, WhatsApp, dan Telegram sekaligus</em></span><input data-k="notifyUrl" type="url" value="${esc(site.notifyUrl || "")}" placeholder="https://script.google.com/macros/s/…/exec"></label>
    <div class="bar"><button class="btn btn--primary">Simpan</button><button type="button" class="btn btn--ghost" data-act="test-notify">Kirim kabar uji</button></div></form>
  <div class="panel formpanel"><h2>Kabar di peramban ini</h2><p class="muted">Selama konsol terbuka, kiriman baru memunculkan notifikasi dan bunyi.</p>
    <div class="bar">${window.Notification?.permission === "granted" ? `<span class="pill">Notifikasi aktif</span>` : `<button class="btn btn--ghost" data-act="notif">Aktifkan notifikasi</button>`}</div></div></div></div>`;
};

function wire() {
  const main = $("#view");
  $("#sideNav").addEventListener("click", e => { const b = e.target.closest("[data-view]"); if (b) { show(b.dataset.view); main.focus(); } });
  $("#logout").addEventListener("click", () => be.signOut());
  wireImages(main, box => (view === "fasilitas" ? "fac-" + Date.now() : "site-" + box.dataset.img));

  main.addEventListener("click", e => {
    const go = e.target.closest("[data-go]"); if (go) { e.preventDefault(); return show(go.dataset.go); }
    const send = e.target.closest("[data-send]");
    if (send) { const text = $("#repText").value;
      send.href = send.dataset.send === "wa" ? (send.dataset.to ? wa(send.dataset.to, text) : "https://wa.me/?text=" + encodeURIComponent(text))
        : `mailto:${(site.managers || []).map(m => m.email).filter(Boolean).join(",")}?subject=${encodeURIComponent("Laporan " + site.brand)}&body=${encodeURIComponent(text)}`;
      note("Mengirim laporan lewat " + (send.dataset.send === "wa" ? "WhatsApp" : "email")); return; }
    const a = e.target.closest("[data-act]"); if (a) actions[a.dataset.act]?.(a);
  });
  main.addEventListener("input", e => {
    const box = e.target.closest("[data-seo]");
    if (box) { const t = $("[data-k=title]", box).value, d = $("[data-k=desc]", box).value; $(".serp b", box).textContent = t; $(".serp span", box).textContent = d; const lt = $("[data-len=t]", box), ld = $("[data-len=d]", box); lt.textContent = t.length + " / 60"; lt.classList.toggle("over", t.length > 60); ld.textContent = d.length + " / 155"; ld.classList.toggle("over", d.length > 155); }
    if (["utmS", "utmP"].includes(e.target.id)) $("#utmOut").value = siteUrl() + $("#utmP").value + "?utm_source=" + encodeURIComponent($("#utmS").value.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_"));
    if (e.target.id === "uq") { ui.q = e.target.value; const pos = e.target.selectionStart; show(); const el = $("#uq"); el.focus(); el.setSelectionRange(pos, pos); }
  });
  main.addEventListener("change", async e => {
    const el = e.target, id = el.closest("tr")?.dataset.id;
    if (el.id === "us") { ui.status = el.value; show(); }
    if (el.id === "uf") { ui.floor = el.value; show(); }
    if (el.matches("[data-quick]")) { const r = rooms.find(r => r.id === id); r.status = el.value; if (await guard(saveRooms, "Status diperbarui")) { note(`Unit ${r.number} menjadi ${STATUS[el.value].toLowerCase()}`); show(); } }
    if (el.matches("[data-res]")) {
      const x = reservations.find(r => r.id === id);
      busy = busy.filter(b => b.id !== id);
      if (el.value === "dikonfirmasi") busy.push({ id, date: x.date, start: x.start, end: x.end });
      if (await guard(async () => { await be.update("reservations", id, { status: el.value }); await saveBusy(); }, "Status reservasi diperbarui")) note(`Reservasi ${x.name} (${x.date}) ${RES_STATUS[el.value].toLowerCase()}`);
    }
    if (el.matches("[data-ask]")) await guard(() => be.update("inquiries", id, { status: el.value }), "Status diperbarui");
    if (el.id === "restore" && el.files[0]) { try { restore(JSON.parse(await el.files[0].text())); } catch { toast("Berkas itu bukan cadangan yang sah."); } el.value = ""; }
  });
  main.addEventListener("submit", async e => {
    e.preventDefault();
    const f = e.target;
    if (f.id === "siteForm") {
      $$("[data-k]", f).forEach(el => {
        const path = el.dataset.k.split("."), obj = path.length > 1 ? site[path[0]] : site, k = path.at(-1);
        obj[k] = el.type === "checkbox" ? el.checked : el.type === "number" || k === "lat" || k === "lng" ? +String(el.value).replace(",", ".") : el.value.trim();
      });
      $$("[data-hours]", f).forEach(el => { const [i, j] = el.dataset.hours.split(":"); site.hours[i][j] = el.value.trim(); });
      if (await guard(async () => { await saveSite(); await saveRooms(); }, "Konten disimpan")) note("Menyunting konten situs");
    }
    if (f.id === "mgrForm") { site.managers = readManagers().filter(m => m.name || m.wa || m.email); site.notifyEmail = $("[data-k=notifyEmail]", f).value.trim(); site.notifyUrl = $("[data-k=notifyUrl]", f).value.trim(); if (await guard(saveSite, "Penerima kabar disimpan")) { note("Mengubah penerima kabar"); show(); } }
    if (f.id === "kosForm") { const was = site.kosOn; readKosForm(); kos.market = kos.market.filter(x => x.name); if (await guard(saveKos, site.kosOn ? "Data kos disimpan dan tayang di situs" : "Data kos disimpan")) { note(site.kosOn !== was ? (site.kosOn ? "Menayangkan menu Kos di situs" : "Menyembunyikan menu Kos dari situs") : "Menyunting data kos-kosan"); show(); } }
    if (f.id === "seoForm") {
      site.seo = Object.fromEntries($$("[data-seo]", f).map(el => [el.dataset.seo, { title: $("[data-k=title]", el).value.trim(), desc: $("[data-k=desc]", el).value.trim() }]));
      $$("[data-site]", f).forEach(el => (site[el.dataset.site] = el.value.trim()));
      if (await guard(saveSite, "SEO disimpan")) note("Menyunting SEO");
    }
    if (f.id === "facForm") { site.facilities = readFac().filter(x => x.title); if (await guard(saveSite, "Fasilitas disimpan")) show(); }
    if (f.id === "placeForm") { site.places = readPlaces().filter(x => x.name); if (await guard(saveSite, "Tempat disimpan")) show(); }
    if (f.id === "passForm") {
      try { await be.changePassword(f.old.value, f.new.value); f.reset(); toast("Kata sandi diganti"); }
      catch (err) { toast(/wrong-password|invalid-credential/.test(err.code) ? "Kata sandi sekarang tidak cocok." : "Kata sandi gagal diganti. Coba lagi."); }
    }
  });
}

/* ---------- masuk ---------- */
async function boot() {
  const login = $("#login"), shell = $("#shell"), form = $("#loginForm"), err = $(".form__err", form);
  const say = m => { err.textContent = m; err.hidden = !m; };
  if (!demo && !configured) { $("#boot").hidden = true; login.hidden = false; say("Konsol belum terhubung ke database."); form.querySelector("button").disabled = true; return; }
  try { be = await backend(); } catch { $("#boot").textContent = "Tidak dapat terhubung. Periksa koneksi internet lalu muat ulang."; return; }
  let wired = false, settingUp = false;
  const fresh = !demo && !(await be.ownerExists());
  if (fresh) { form.classList.add("is-setup"); $("h1", form).textContent = "Buat akun pengelola"; $(".form__note", form).textContent = "Akun pertama menjadi pemilik konsol ini."; $("[name=user]", form).previousElementSibling.textContent = "Email pengelola"; form.user.type = "email"; form.pass.autocomplete = "new-password"; $("button[type=submit]", form).textContent = "Buat akun dan masuk"; $("#forgot").hidden = true; }
  $("#forgot").addEventListener("click", async () => {
    const u = form.user.value.trim().toLowerCase(); if (!u) return say("Isi nama pengguna atau email terlebih dahulu.");
    try { await be.reset(u.includes("@") ? u : `${u}@${adminLoginDomain}`); say(""); toast("Tautan atur ulang kata sandi dikirim ke email pengelola"); } catch { say("Email atur ulang tidak dapat dikirim. Periksa alamatnya."); }
  });
  form.addEventListener("submit", async e => {
    e.preventDefault(); say("");
    if (fresh) {
      if (form.pass.value.length < 8) return say("Kata sandi minimal 8 karakter.");
      settingUp = true; const b2 = $("button[type=submit]", form); b2.disabled = true; b2.textContent = "Menyiapkan…";
      try { await be.setup(form.user.value.trim().toLowerCase(), form.pass.value); location.reload(); }
      catch (er) { settingUp = false; b2.disabled = false; b2.textContent = "Buat akun dan masuk"; say(er.code === "auth/email-already-in-use" ? "Email itu sudah terdaftar. Muat ulang halaman lalu masuk." : er.code === "auth/invalid-email" ? "Alamat email belum benar." : "Akun tidak dapat dibuat. Coba lagi."); }
      return;
    }
    if (!form.user.value.trim() || !form.pass.value) return say("Isi nama pengguna dan kata sandi.");
    const btn = $("button[type=submit]", form); btn.disabled = true; btn.textContent = "Memeriksa…";
    try { await be.signIn(form.user.value.trim().toLowerCase(), form.pass.value); }
    catch (er) { say(er.code === "auth/too-many-requests" ? "Terlalu banyak percobaan. Tunggu beberapa menit." : er.code === "auth/network-request-failed" ? "Tidak ada koneksi internet." : "Nama pengguna atau kata sandi salah."); }
    btn.disabled = false; btn.textContent = "Masuk";
  });
  be.onAuth(async u => {
    $("#boot").hidden = true;
    if (settingUp) return;
    if (!u) { shell.hidden = true; login.hidden = false; form.pass.value = ""; return; }
    if (!(await be.isAdmin(u.uid))) { await be.signOut(); return say("Akun ini belum diberi akses pengelola."); }
    user = u; login.hidden = true; $("#who").textContent = u.email;
    try { await load(); } catch (er) { console.error(er); shell.hidden = true; login.hidden = false; return say("Data gagal dimuat. Muat ulang halaman."); }
    shell.hidden = false;
    if (!wired) {
      wired = true; wire();
      const seen = { reservations: null, inquiries: null };
      const fresh = (k, list) => { const ids = new Set(list.map(x => x.id)), add = seen[k] ? list.filter(x => !seen[k].has(x.id)) : []; seen[k] = ids; return add; };
      be.watch("reservations", list => { reservations = list; fresh("reservations", list).forEach(x => alertNew("Reservasi meeting baru", `${x.name}, ${dateId(x.date)} ${x.start}–${x.end}`)); badges(); if (["reservasi", "ringkasan"].includes(view)) show(); });
      be.watch("inquiries", list => { inquiries = list; fresh("inquiries", list).forEach(x => alertNew("Pertanyaan baru", `${x.name}: ${x.topic || ""} ${x.room || ""}`)); badges(); if (["pertanyaan", "ringkasan"].includes(view)) show(); });
    }
    show("ringkasan");
  });
}
boot();
