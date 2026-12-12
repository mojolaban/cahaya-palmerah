import { loadPublic, loadPhoto, submit } from "./data.js";
import { PLACE_CATS } from "./seed.js";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rp = n => "Rp " + Math.round(n).toLocaleString("id-ID");
const STATUS = { tersedia: "Tersedia", dipesan: "Dalam pemesanan", tersewa: "Tersewa" };
const isWh = r => r.type === "gudang";
const monthly = r => r.rent + r.service + r.electricity;
const price = r => (isWh(r) ? r.yearly : monthly(r));
const per = r => (isWh(r) ? "/tahun" : "/bulan");
const seats = r => r.capacity || (isWh(r) ? 0 : Math.max(2, Math.round(r.area / 4)));
const byNumber = (a, b) => a.number.localeCompare(b.number, "id", { numeric: true });
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

let site, rooms, busy;
const state = { avail: true, sort: "nomor", q: "", open: null };

// Tanda lantai mengikuti penomoran unit: lantai keempat memakai "3A".
function floorSign(f) {
  if (f === 0) return "G";
  const pre = [...new Set(rooms.filter(r => r.floor === f).map(r => r.number.replace(/\d{2}[A-Z]?$/i, "")))];
  return pre.length === 1 && pre[0] ? pre[0] : String(f);
}
const floorName = f => (f === 0 ? "Gudang" : "Lantai " + floorSign(f));

/* ---------- gambar: berkas di repositori, lalu sumber asalnya ---------- */
const REMOTE = {
  "cpb.jpg": "https://thtower.com/assets/cpb.png", "meet.jpg": "https://thtower.com/assets/meet.png",
  "parkir.jpg": "https://thtower.com/assets/parkir.png", "lobyutama.jpg": "https://thtower.com/assets/lobyutama.png",
  "kantor.jpg": "https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1400&q=75",
  "keamanan.jpg": "https://images.unsplash.com/photo-1557597774-9d273605dfa9?auto=format&fit=crop&w=1400&q=75",
  "jakarta-1.jpg": "https://unsplash.com/photos/ZEjfXBi3G0c/download?w=1600"
};
async function setImg(img, value) {
  if (!img) return;
  const frame = img.closest("figure") || img.parentElement;
  const fail = () => { img.removeAttribute("src"); frame.classList.add("noimg"); };
  if (!value) return fail();
  frame.classList.remove("noimg");
  if (value.startsWith("fs:")) { const data = await loadPhoto(value.slice(3)); return data ? (img.src = data) : fail(); }
  const remote = REMOTE[value.replace("assets/img/", "")];
  let tried = false;
  img.onerror = () => { if (remote && !tried) { tried = true; img.src = remote; } else fail(); };
  img.src = value;
}

/* ---------- WhatsApp ---------- */
const waNumber = () => site.whatsapp.replace(/\D/g, "").replace(/^0/, "62");
const waUrl = text => `https://wa.me/${waNumber()}?text=${encodeURIComponent(text)}`;

/* ---------- kabar ke pengelola: setiap kiriman formulir diteruskan ke email / WhatsApp pengelola ---------- */
function notify(subject, data) {
  const body = { subject, ...data, _site: location.origin };
  try {
    if (site.notifyUrl) fetch(site.notifyUrl, { method: "POST", mode: "no-cors", body: JSON.stringify(body) });
    else if (site.notifyEmail) fetch("https://formsubmit.co/ajax/" + encodeURIComponent(site.notifyEmail), { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ _subject: `[${site.brand}] ${subject}`, _template: "table", ...data }) });
  } catch { /* kabar tambahan saja; kiriman sudah tersimpan */ }
}

/* ---------- konten situs ---------- */
function bindSite() {
  const values = { ...site, addressShort: site.address.split(",")[0] };
  $$("[data-bind]").forEach(el => { const v = values[el.dataset.bind]; if (v != null) el.textContent = v; });
  $$("[data-wa]").forEach(a => { a.href = waUrl(a.dataset.wa); a.target = "_blank"; a.rel = "noopener"; });
  $("#telLink").href = "tel:+62" + site.phone.replace(/\D/g, "").replace(/^0/, "");
  $("#mailLink").href = "mailto:" + site.email;
  $("#year").textContent = new Date().getFullYear();
  $("#hours").innerHTML = site.hours.map(({ d, h }) => `<tr><th>${esc(d)}</th><td>${esc(h)}</td></tr>`).join("");
  $("#map").src = `https://www.google.com/maps?q=${site.lat},${site.lng}&z=16&output=embed`;
  $("#dirLink").href = `https://www.google.com/maps/dir/?api=1&destination=${site.lat},${site.lng}`;
  $("#promo").hidden = !site.promoCash;
  setImg($("#heroImg"), site.heroImage);
  setImg($("#cityImg"), site.cityImage);
  const m = site.meeting;
  $("#meetName").textContent = m.name;
  $("#meetSpec").textContent = `${m.area} m², sampai ${m.capacity} orang, lantai ${m.floor}.`;
  $("#meetDesc").textContent = m.description;
  $("#meetRate").textContent = $("#meetRate2").textContent = rp(m.rate);
  $("#meetList").innerHTML = m.includes.map(({ t, d }) => `<li><b>${esc(t)}</b><span>${esc(d)}</span></li>`).join("");
  setImg($("#meetImg"), m.image);
}

/* ---------- papan angka (split-flap) ---------- */
function flap(el, text) {
  el.setAttribute("aria-label", text);
  el.innerHTML = [...text].map(c => `<i aria-hidden="true">${esc(c)}</i>`).join("");
  if (calm) return;
  const pool = "0123456789";
  $$("i", el).forEach((cell, i) => {
    const final = cell.textContent;
    if (!/\d/.test(final)) return;
    let n = 0; const spins = 8 + i * 4;
    const t = setInterval(() => {
      cell.textContent = n++ < spins ? pool[(Math.random() * 10) | 0] : final;
      cell.classList.remove("tick"); void cell.offsetWidth; cell.classList.add("tick");
      if (n > spins) clearInterval(t);
    }, 55);
  });
}
function bindFacts() {
  const avail = rooms.filter(r => r.status === "tersedia"), offices = avail.filter(r => !isWh(r)), areas = rooms.map(r => r.area);
  $("#factTotal").textContent = rooms.length;
  const run = () => {
    flap($("#factAvail"), String(avail.length));
    flap($("#factFrom"), offices.length ? (Math.min(...offices.map(monthly)) / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 2 }) : "–");
    flap($("#factArea"), `${Math.min(...areas)}–${Math.max(...areas)}`);
  };
  setTimeout(run, calm ? 0 : 700);
}

/* ---------- direktori ---------- */
function floorsOrder() { return [...new Set(rooms.map(r => r.floor))].sort((a, b) => (b || -1) - (a || -1)); }

function renderLift() {
  $("#lift").innerHTML = floorsOrder().map(f => {
    const free = rooms.filter(r => r.floor === f && r.status === "tersedia").length;
    return `<a href="#lantai-${f}" data-floor="${f}" class="${free ? "has" : ""}" aria-label="${floorName(f)}, ${free} unit tersedia"><b>${floorSign(f)}</b><small>${free}</small></a>`;
  }).join("");
}

function renderFloors() {
  const q = state.q.trim().toLowerCase().replace(/[\s.]/g, "");
  const sorters = { nomor: byNumber, murah: (a, b) => price(a) - price(b), mahal: (a, b) => price(b) - price(a), luas: (a, b) => b.area - a.area, kecil: (a, b) => a.area - b.area };
  let shown = 0;
  const html = floorsOrder().map(f => {
    const all = rooms.filter(r => r.floor === f), free = all.filter(r => r.status === "tersedia").length;
    const list = all.filter(r => (q ? r.number.toLowerCase().replace(/[\s.]/g, "").includes(q) : !state.avail || r.status === "tersedia")).sort(sorters[state.sort]);
    if (q && !list.length) return "";
    shown += list.length;
    return `<section class="floor" id="lantai-${f}" data-floor="${f}">
      <header class="floor__head"><span class="floor__sign">${floorSign(f)}</span><div><h3>${floorName(f)}</h3><p>${free ? `${free} dari ${all.length} unit tersedia` : `Semua ${all.length} unit sedang tersewa`}</p></div></header>
      <div class="rows">${list.length ? list.map(row).join("") : `<p class="rows__none">Belum ada unit kosong di lantai ini. <button class="link" data-showall>Tampilkan semua unit</button></p>`}</div>
    </section>`;
  }).join("");
  $("#floors").innerHTML = shown || !q ? html : `<div class="empty"><b>Tidak ada unit bernomor “${esc(state.q)}”.</b><p>Periksa nomornya, atau hapus pencarian untuk melihat semua lantai.</p><button class="btn btn--ghost" data-clear>Hapus pencarian</button></div>`;
  watchFloors();
}

function row(r) {
  const t = monthly(r) || 1, open = state.open === r.id;
  const mix = isWh(r) ? `<span class="mix mix--flat" aria-hidden="true"><i style="flex:1"></i></span>` : `<span class="mix" aria-hidden="true"><i style="flex:${r.rent / t}"></i><i style="flex:${r.service / t}"></i><i style="flex:${r.electricity / t}"></i></span>`;
  return `<article class="row row--${r.status}${open ? " is-open" : ""}" id="u-${r.id}">
    <button class="row__head" aria-expanded="${open}" aria-controls="d-${r.id}" data-id="${r.id}">
      <span class="row__no">${esc(r.number)}</span>
      <span class="row__size">${r.area} m²${seats(r) ? `<small>± ${seats(r)} orang</small>` : ""}</span>
      ${mix}
      <span class="row__price"><b>${rp(price(r))}</b><small>${per(r)}</small></span>
      <span class="lamp lamp--${r.status}">${STATUS[r.status]}</span>
      <svg class="row__chev"><use href="#i-down"/></svg>
    </button>
    <div class="row__detail" id="d-${r.id}"><div>${open ? detail(r) : ""}</div></div>
  </article>`;
}

function detail(r) {
  const free = r.status === "tersedia", label = isWh(r) ? "Gudang " + r.number.replace("Gd. ", "") : "Unit " + r.number;
  const months = site.promoCash ? 11 : 12, year = r.rent * months + (r.service + r.electricity) * 12;
  const waText = free ? `Halo, saya tertarik dengan ${label} (${r.area} m², ${rp(price(r))} ${per(r)}) di ${site.brand}. Apakah masih tersedia?` : `Halo, mohon kabari saya bila ${label} (${r.area} m²) di ${site.brand} kembali tersedia.`;
  const bill = isWh(r)
    ? `<table class="bill"><tbody><tr><th>Sewa gudang, 12 bulan</th><td>${rp(r.yearly)}</td></tr></tbody><tfoot><tr><th>Total per tahun</th><td>${rp(r.yearly)}</td></tr></tfoot></table>
       <p class="hint">Gudang disewakan per tahun. Service charge dan listrik dibicarakan saat pemesanan.</p>`
    : `<div class="seg" role="group" aria-label="Skema pembayaran"><button data-plan="bulan" aria-pressed="true">Bulanan</button><button data-plan="tahun" aria-pressed="false">Tunai setahun${site.promoCash ? `<b>hemat ${rp(r.rent)}</b>` : ""}</button></div>
       <table class="bill" data-view="bulan"><tbody>
        <tr><th><i class="dot dot--1"></i>Sewa ruang</th><td>${rp(r.rent)}</td></tr><tr><th><i class="dot dot--2"></i>Service charge</th><td>${rp(r.service)}</td></tr><tr><th><i class="dot dot--3"></i>Listrik</th><td>${rp(r.electricity)}</td></tr></tbody>
        <tfoot><tr><th>Total per bulan</th><td>${rp(monthly(r))}</td></tr></tfoot></table>
       <table class="bill" data-view="tahun" hidden><tbody>
        <tr><th><i class="dot dot--1"></i>Sewa ruang, ${site.promoCash ? "11 bulan <em>gratis 1 bulan</em>" : "12 bulan"}</th><td>${rp(r.rent * months)}</td></tr><tr><th><i class="dot dot--2"></i>Service charge, 12 bulan</th><td>${rp(r.service * 12)}</td></tr><tr><th><i class="dot dot--3"></i>Listrik, 12 bulan</th><td>${rp(r.electricity * 12)}</td></tr></tbody>
        <tfoot><tr><th>Total setahun</th><td>${rp(year)}</td></tr><tr class="bill__avg"><th>Setara per bulan</th><td>${rp(year / 12)}</td></tr></tfoot></table>`;
  return `<div class="detail">
    <div class="detail__bill">${bill}</div>
    <div class="detail__side">
      ${r.photo ? `<figure class="detail__photo"><img alt="Foto ${esc(label)}" data-photo="${esc(r.photo === true ? "fs:" + r.id : r.photo)}"></figure>` : ""}
      <dl class="specs"><div><dt>Luas</dt><dd>${r.area} m²</dd></div>${seats(r) ? `<div><dt>Kapasitas</dt><dd>± ${seats(r)} orang</dd></div>` : ""}<div><dt>Per m²</dt><dd>${rp(price(r) / r.area)}</dd></div></dl>
      <ul class="tags">${(r.features || []).map(f => `<li>${esc(f)}</li>`).join("")}</ul>
      <p class="hint">Sudah termasuk akses parkir, keamanan 24 jam, lobby lantai, koridor luas, dan layanan administrasi.${r.tenant ? ` Penyewa saat ini: <b>${esc(r.tenant)}</b>.` : ""}</p>
      <div class="detail__cta">
        <a class="btn btn--wa" href="${waUrl(waText)}" target="_blank" rel="noopener"><svg><use href="#i-wa"/></svg>${free ? "Tanya via WhatsApp" : "Kabari bila tersedia"}</a>
        ${free ? `<button class="btn btn--ink" data-ask="Ajukan sewa" data-id="${r.id}">Ajukan sewa</button><button class="btn btn--ghost" data-ask="Jadwal survei" data-id="${r.id}">Jadwalkan survei</button>` : ""}
        <button class="btn btn--ghost btn--icon" data-copy="${esc(r.number.replace(/[\s.]/g, ""))}" aria-label="Salin tautan unit ini"><svg><use href="#i-link"/></svg></button>
      </div>
    </div>
  </div>`;
}

function toggleRow(id, scroll) {
  const prev = state.open && $("#u-" + state.open);
  if (prev) { prev.classList.remove("is-open"); $(".row__head", prev).setAttribute("aria-expanded", false); }
  if (state.open === id) { state.open = null; history.replaceState(null, "", location.pathname + location.search); return; }
  state.open = id;
  const r = rooms.find(x => x.id === id), el = $("#u-" + id);
  if (!el) return;
  $(".row__detail > div", el).innerHTML = detail(r);
  const ph = $("[data-photo]", el); if (ph) setImg(ph, ph.dataset.photo);
  el.classList.add("is-open"); $(".row__head", el).setAttribute("aria-expanded", true);
  history.replaceState(null, "", "#unit-" + encodeURIComponent(r.number.replace(/[\s.]/g, "")));
  if (scroll) el.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" });
}

let floorIO;
function watchFloors() {
  floorIO?.disconnect();
  floorIO = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) $$("#lift a").forEach(a => a.classList.toggle("is-here", a.dataset.floor === e.target.dataset.floor));
  }), { rootMargin: "-45% 0px -50% 0px" });
  $$(".floor").forEach(f => floorIO.observe(f));
}

function openFromHash() {
  const m = location.hash.match(/^#unit-(.+)$/); if (!m) return;
  const key = decodeURIComponent(m[1]).toLowerCase(), r = rooms.find(x => x.number.replace(/[\s.]/g, "").toLowerCase() === key);
  if (!r) return;
  if (r.status !== "tersedia") { state.avail = false; $("#fAvail").checked = false; renderFloors(); }
  toggleRow(r.id, true);
}

/* ---------- fasilitas ---------- */
function renderFacilities() {
  const strip = $("#strip");
  strip.innerHTML = site.facilities.map(f => `<article class="slide"><figure><img alt="" loading="lazy" data-src="${esc(f.image)}"></figure><h3>${esc(f.title)}</h3><p>${esc(f.description)}</p><ul>${f.highlights.map(h => `<li>${esc(h)}</li>`).join("")}</ul></article>`).join("");
  $$("img", strip).forEach(im => setImg(im, im.dataset.src));
  const step = d => strip.scrollBy({ left: d * ($(".slide", strip)?.offsetWidth + 24 || 320), behavior: calm ? "auto" : "smooth" });
  $("#facPrev").onclick = () => step(-1); $("#facNext").onclick = () => step(1);
  // geser dengan tetikus
  let down = false, x0 = 0, s0 = 0, moved = false;
  strip.addEventListener("pointerdown", e => { if (e.pointerType !== "mouse") return; down = true; moved = false; x0 = e.clientX; s0 = strip.scrollLeft; });
  addEventListener("pointermove", e => { if (!down) return; if (Math.abs(e.clientX - x0) > 4) { moved = true; strip.classList.add("is-drag"); } strip.scrollLeft = s0 - (e.clientX - x0); });
  addEventListener("pointerup", () => { down = false; strip.classList.remove("is-drag"); });
}

/* ---------- lokasi ---------- */
function renderPlaces() {
  $("#places").innerHTML = Object.entries(PLACE_CATS).map(([cat, name]) => {
    const list = site.places.filter(p => p.cat === cat).sort((a, b) => a.minutes - b.minutes);
    return list.length ? `<section><h3>${name}</h3><ol>${list.map(p => `<li><b>${p.minutes}<small>mnt</small></b><span>${esc(p.name)}<small>${esc(p.distance)}</small></span></li>`).join("")}</ol></section>` : "";
  }).join("");
}

/* ---------- garis waktu ruang meeting ---------- */
function drawDay(taken, pick) {
  const track = $(".day__track"), pct = m => ((Math.min(Math.max(m, 480), 1020) - 480) / 540) * 100;
  $$(".day__busy", track).forEach(n => n.remove());
  taken.forEach(b => { const i = document.createElement("i"); i.className = "day__busy"; i.style.left = pct(toMin(b.start)) + "%"; i.style.width = pct(toMin(b.end)) - pct(toMin(b.start)) + "%"; track.append(i); });
  const p = $("#dayPick"); p.style.left = pct(pick.s) + "%"; p.style.width = Math.max(pct(pick.e) - pct(pick.s), 0) + "%";
  p.classList.toggle("is-over", pick.e > 1020 || pick.s < 480);
}

/* ---------- formulir ---------- */
const toMin = t => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const toTime = m => String(Math.floor(m / 60)).padStart(2, "0") + "." + String(m % 60).padStart(2, "0");
const longDate = iso => new Date(iso + "T00:00").toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

function fail(form, msg, field) {
  const p = $(".form__err", form);
  p.textContent = msg; p.hidden = !msg;
  if (field) field.focus();
  return false;
}
function validate(form) {
  for (const el of form.elements) {
    if (!el.name || el.name === "website") continue;
    el.setAttribute("aria-invalid", !el.checkValidity());
    if (!el.checkValidity()) {
      const label = el.closest(".field")?.querySelector("span")?.firstChild.textContent.trim() || "Isian";
      return fail(form, el.validity.valueMissing ? `${label} belum diisi.` : `${label} belum benar.`, el);
    }
  }
  const digits = form.phone.value.replace(/\D/g, "");
  if (digits.length < 9) { form.phone.setAttribute("aria-invalid", true); return fail(form, "Nomor WhatsApp minimal 9 angka.", form.phone); }
  return fail(form, "") || true;
}

function done(form, title, text, waText) {
  const box = document.createElement("div");
  box.className = "sent";
  box.innerHTML = `<span class="sent__ok"><svg><use href="#i-check"/></svg></span><h3>${esc(title)}</h3><p>${esc(text)}</p>
    <a class="btn btn--wa" href="${waUrl(waText)}" target="_blank" rel="noopener"><svg><use href="#i-wa"/></svg>Lanjutkan di WhatsApp</a>
    <button class="btn btn--ghost" type="button">Isi formulir lagi</button>`;
  form.classList.add("is-sent"); form.append(box);
  $("button", box).addEventListener("click", () => { box.remove(); form.classList.remove("is-sent"); form.reset(); form.dispatchEvent(new Event("input")); });
  box.querySelector("a").focus();
}

async function send(form, collectionName, payload) {
  const btn = $("[type=submit]", form), label = btn.textContent;
  btn.disabled = true; btn.textContent = "Mengirim…";
  try { return await submit(collectionName, payload); }
  catch (err) { console.warn(err); return false; }
  finally { btn.disabled = false; btn.textContent = label; }
}

function bookingForm() {
  const f = $("#bookForm"), m = site.meeting;
  const today = new Date(); today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
  f.date.min = today.toISOString().slice(0, 10);
  const slot = () => ({ s: toMin(f.start.value || "09:00"), e: toMin(f.start.value || "09:00") + +f.hours.value * 60 });
  const taken = () => busy.filter(b => b.date === f.date.value).sort((a, b) => toMin(a.start) - toMin(b.start));
  const clash = () => { const { s, e } = slot(); return taken().some(b => s < toMin(b.end) && e > toMin(b.start)); };
  const refresh = () => {
    $("#est").textContent = rp(m.rate * +f.hours.value);
    const t = taken(), el = $("#busy");
    el.hidden = !t.length;
    el.classList.toggle("is-clash", clash());
    drawDay(t, slot());
    el.textContent = t.length ? `Sudah terisi pada tanggal ini: ${t.map(b => b.start.replace(":", ".") + "–" + b.end.replace(":", ".")).join(", ")}.` : "";
  };
  f.addEventListener("input", refresh); refresh();

  f.addEventListener("submit", async e => {
    e.preventDefault();
    if (f.website.value || !validate(f)) return;
    const day = new Date(f.date.value + "T00:00").getDay(), { s, e: end } = slot(), close = day === 6 ? 13 * 60 : 17 * 60;
    if (day === 0) return fail(f, "Ruang meeting tidak dibuka pada hari Minggu. Pilih tanggal lain.", f.date);
    if (s < 8 * 60 || end > close) return fail(f, `Pada hari itu ruang meeting dipakai pukul 08.00–${toTime(close)}. Geser jam mulai atau pendekkan durasi.`, f.start);
    if (clash()) return fail(f, "Jam itu sudah terisi. Pilih jam lain.", f.start);
    const p = { name: f.name.value.trim(), company: f.company.value.trim(), phone: f.phone.value.trim(), email: f.email.value.trim(), date: f.date.value, start: f.start.value, end: toTime(end).replace(".", ":"), hours: +f.hours.value, total: m.rate * +f.hours.value, note: f.note.value.trim() };
    const saved = await send(f, "reservations", p);
    notify("Reservasi ruang meeting", p);
    const wa = `Halo ${site.contactPerson}, saya ${p.name} dari ${p.company} ingin memesan ${m.name}.\nTanggal: ${longDate(p.date)}\nJam: ${p.start.replace(":", ".")}–${p.end.replace(":", ".")} (${p.hours} jam)\nPerkiraan biaya: ${rp(p.total)}${p.note ? "\nCatatan: " + p.note : ""}`;
    done(f, saved ? "Pesanan terkirim" : "Satu langkah lagi",
      saved ? `${site.contactPerson} akan mengonfirmasi jadwal ${longDate(p.date)}, ${p.start.replace(":", ".")}–${p.end.replace(":", ".")}. Ingin lebih cepat? Kirim juga lewat WhatsApp.`
            : "Kirim rincian pesanan ini lewat WhatsApp supaya jadwal Anda bisa dikonfirmasi.", wa);
  });
}

function askForm() {
  const f = $("#askForm");
  $("#askRoom").innerHTML = `<option value="">Belum menentukan</option>` +
    [0, 1].map(wh => { const list = rooms.filter(r => r.status === "tersedia" && +isWh(r) === wh).sort(byNumber);
      return list.length ? `<optgroup label="${wh ? "Gudang" : "Ruang kantor"}">${list.map(r => `<option value="${r.id}">${esc(r.number)}, ${r.area} m², ${rp(price(r))} ${per(r)}</option>`).join("")}</optgroup>` : ""; }).join("") +
    `<option value="meeting">${esc(site.meeting.name)}</option>`;
  f.addEventListener("submit", async e => {
    e.preventDefault();
    if (f.website.value || !validate(f)) return;
    const r = rooms.find(x => x.id === f.room.value);
    const roomLabel = r ? r.number : f.room.value === "meeting" ? site.meeting.name : "";
    const p = { name: f.name.value.trim(), phone: f.phone.value.trim(), email: f.email.value.trim(), company: f.company.value.trim(), room: roomLabel, topic: f.topic.value, message: f.message.value.trim() };
    const saved = await send(f, "inquiries", p);
    notify(p.topic + (roomLabel ? " — unit " + roomLabel : ""), p);
    const wa = `Halo ${site.contactPerson}, saya ${p.name}${p.company ? " dari " + p.company : ""}.\nKeperluan: ${p.topic}${roomLabel ? "\nUnit: " + roomLabel : ""}\n${p.message}`;
    done(f, saved ? "Pertanyaan terkirim" : "Satu langkah lagi",
      saved ? `${site.contactPerson} akan menghubungi Anda di ${p.phone} pada jam layanan.` : "Kirim pertanyaan ini lewat WhatsApp supaya segera dibalas.", wa);
  });
}

/* ---------- lain-lain ---------- */
let toastTimer;
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 2600); }

function chrome() {
  $("#fAvail").addEventListener("change", e => { state.avail = e.target.checked; state.open = null; renderFloors(); });
  $("#fSort").addEventListener("change", e => { state.sort = e.target.value; renderFloors(); });
  $("#fSearch").addEventListener("input", e => { state.q = e.target.value; state.open = null; renderFloors(); });
  $("#floors").addEventListener("click", e => {
    const t = e.target;
    const head = t.closest(".row__head"); if (head) return toggleRow(head.dataset.id);
    if (t.closest("[data-showall]")) { state.avail = false; $("#fAvail").checked = false; return renderFloors(); }
    if (t.closest("[data-clear]")) { state.q = ""; $("#fSearch").value = ""; return renderFloors(); }
    const plan = t.closest("[data-plan]");
    if (plan) { const box = plan.closest(".detail"); $$("[data-plan]", box).forEach(b => b.setAttribute("aria-pressed", b === plan)); $$("[data-view]", box).forEach(v => (v.hidden = v.dataset.view !== plan.dataset.plan)); }
    const ask = t.closest("[data-ask]");
    if (ask) { const f = $("#askForm"); f.room.value = ask.dataset.id; f.topic.value = ask.dataset.ask; $("#kontak").scrollIntoView({ behavior: calm ? "auto" : "smooth" }); setTimeout(() => f.name.focus({ preventScroll: true }), 700); }
    const copy = t.closest("[data-copy]");
    if (copy) navigator.clipboard?.writeText(location.origin + location.pathname + "#unit-" + copy.dataset.copy).then(() => toast("Tautan unit disalin"), () => toast("Salin tautan dari bilah alamat"));
  });
  const dock = $("#dock"), hero = $("#top");
  new IntersectionObserver(([e]) => dock.classList.toggle("is-on", !e.isIntersecting), { rootMargin: "-40% 0px 0px 0px" }).observe(hero);
  const links = $$("a[href^='#']", dock);
  const spy = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) links.forEach(a => a.classList.toggle("is-here", a.getAttribute("href") === "#" + e.target.id)); }), { rootMargin: "-50% 0px -49% 0px" });
  $$("main > section").forEach(s => spy.observe(s));
}

function openDoors() {
  const d = $("#doors");
  if (calm || sessionStorage.getItem("cpb-in")) return d.remove();
  try { sessionStorage.setItem("cpb-in", "1"); } catch {}
  requestAnimationFrame(() => d.classList.add("is-open"));
  setTimeout(() => d.remove(), 1400);
}

async function start() {
  ({ site, rooms, busy } = await loadPublic());
  bindSite(); bindFacts();
  renderLift(); renderFloors(); renderFacilities(); renderPlaces();
  bookingForm(); askForm(); chrome();
  document.documentElement.classList.add("ready");
  openDoors(); openFromHash();
}
start();
