import { loadPublic, loadPhoto, loadKos, submit, track } from "./data.js";
import { PLACE_CATS, KOS_INFO } from "./seed.js";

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
const key = r => r.number.replace(/[\s.]/g, "");

let site, rooms, busy;
const state = { avail: true, sort: "nomor", q: "", open: null, people: 0, budget: 16 };
let cmp = [];
try { cmp = JSON.parse(sessionStorage.getItem("cpb-cmp") || "[]"); } catch {}

// Tanda lantai mengikuti penomoran unit: lantai keempat memakai "3A".
function floorSign(f) {
  if (f === 0) return "G";
  const pre = [...new Set(rooms.filter(r => r.floor === f).map(r => r.number.replace(/\d{2}[A-Z]?$/i, "")))];
  return pre.length === 1 && pre[0] ? pre[0] : String(f);
}
const floorName = f => (f === 0 ? "Gudang" : "Lantai " + floorSign(f));
const floorsOrder = () => [...new Set(rooms.map(r => r.floor))].sort((a, b) => (b || -1) - (a || -1));

/* ---------- gambar ---------- */
const REMOTE = { "cpb.jpg": "https://thtower.com/assets/cpb-CNUgXOJr.png", "meet.jpg": "https://thtower.com/assets/meet.png" };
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

/* ---------- kabar ke pengelola ---------- */
function notify(subject, data) {
  const body = { subject, ...data, _site: location.origin };
  try {
    if (site.notifyUrl) fetch(site.notifyUrl, { method: "POST", mode: "no-cors", body: JSON.stringify(body) });
    else if (site.notifyEmail) fetch("https://formsubmit.co/ajax/" + encodeURIComponent(site.notifyEmail), { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ _subject: `[${site.brand}] ${subject}`, _template: "table", ...data }) });
  } catch { /* kabar tambahan saja; kiriman sudah tersimpan */ }
}

/* ---------- konten situs ---------- */
const put = (sel, v) => $$(sel).forEach(el => (el.textContent = v));
function bindSite() {
  const values = { ...site, addressShort: site.address.split(",")[0] };
  $$("[data-bind]").forEach(el => { const v = values[el.dataset.bind]; if (v != null) el.textContent = v; });
  $$("[data-wa]").forEach(a => { a.href = waUrl(a.dataset.wa); a.target = "_blank"; a.rel = "noopener"; });
  $$("#telLink").forEach(a => (a.href = "tel:+62" + site.phone.replace(/\D/g, "").replace(/^0/, "")));
  $$("#mailLink").forEach(a => (a.href = "mailto:" + site.email));
  put("#year", new Date().getFullYear());
  $$("#hours").forEach(t => (t.innerHTML = site.hours.map(({ d, h }) => `<tr><th>${esc(d)}</th><td>${esc(h)}</td></tr>`).join("")));
  $$("#map").forEach(m => (m.src = `https://maps.google.com/maps?q=${site.lat},${site.lng}&z=17&output=embed`));
  $$("#dirLink").forEach(a => (a.href = `https://www.google.com/maps/dir/?api=1&destination=${site.lat},${site.lng}`));
  $$("[data-kos]").forEach(a => (a.hidden = !site.kosOn));
  // judul dan deskripsi halaman yang diatur pengelola
  const page = (location.pathname.split("/").pop() || "index.html").replace(".html", "") || "index", seo = site.seo?.[page];
  if (seo?.title) document.title = seo.title;
  if (seo?.desc) $$('meta[name="description"], meta[property="og:description"]').forEach(m => (m.content = seo.desc));
  if (site.gaId && /^G-[A-Z0-9]+$/.test(site.gaId)) {
    const g = document.createElement("script"); g.async = true; g.src = "https://www.googletagmanager.com/gtag/js?id=" + site.gaId; document.head.append(g);
    window.dataLayer = window.dataLayer || []; window.gtag = function () { dataLayer.push(arguments); }; gtag("js", new Date()); gtag("config", site.gaId);
  }
  $$("#promo").forEach(p => (p.hidden = !site.promoCash));
  setImg($("#heroImg"), site.heroImage);
  const m = site.meeting;
  put("#meetName", m.name); put("#meetSpec", `${m.area} m², sampai ${m.capacity} orang, lantai ${m.floor}.`); put("#meetDesc", m.description);
  put("#meetRate", rp(m.rate)); put("#meetRate2", rp(m.rate));
  $$("#meetList").forEach(l => (l.innerHTML = m.includes.map(({ t, d }) => `<li><b>${esc(t)}</b><span>${esc(d)}</span></li>`).join("")));
  setImg($("#meetImg"), m.image);
}

/* ---------- angka yang menghitung naik ---------- */
function countUp(el, to, fmt = n => String(Math.round(n))) {
  if (calm) return (el.textContent = fmt(to));
  const t0 = performance.now(), dur = 1400;
  const step = t => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 4); el.textContent = fmt(to * e); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function bindFacts() {
  const avail = rooms.filter(r => r.status === "tersedia"), offices = avail.filter(r => !isWh(r)), areas = rooms.map(r => r.area);
  put("#factTotal", rooms.length);
  countUp($("#factAvail"), avail.length);
  if (offices.length) countUp($("#factFrom"), Math.min(...offices.map(monthly)) / 1e6, n => n.toLocaleString("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  put("#factArea", `${Math.min(...areas)}–${Math.max(...areas)}`);
}

/* ---------- fasad ketersediaan (beranda) ---------- */
function renderFacade() {
  const box = $("#facade"), tip = $("#tip");
  box.innerHTML = floorsOrder().map((f, i, all) => {
    const list = rooms.filter(r => r.floor === f).sort(byNumber);
    return `<div class="facade__row" style="--i:${all.length - i}"><b>${floorSign(f)}</b><div>${list.map(r => `<a href="unit.html#unit-${encodeURIComponent(key(r))}" class="win win--${r.status}" style="flex-grow:${r.area}" data-id="${r.id}" aria-label="Unit ${esc(r.number)}, ${r.area} meter persegi, ${STATUS[r.status]}"></a>`).join("")}</div></div>`;
  }).join("");
  requestAnimationFrame(() => box.classList.add("is-lit"));
  const show = w => {
    const r = rooms.find(x => x.id === w.dataset.id);
    tip.innerHTML = `<b>${esc(r.number)}</b> ${r.area} m²<br>${r.status === "tersedia" ? rp(price(r)) + " " + per(r) : STATUS[r.status]}`;
    tip.hidden = false;
    const b = w.getBoundingClientRect(), t = tip.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(innerWidth - t.width - 8, b.left + b.width / 2 - t.width / 2)) + "px";
    tip.style.top = b.top - t.height - 10 + scrollY + "px";
  };
  box.addEventListener("pointerover", e => { const w = e.target.closest(".win"); if (w && e.pointerType === "mouse") show(w); });
  box.addEventListener("pointerout", () => (tip.hidden = true));
  box.addEventListener("focusin", e => { const w = e.target.closest(".win"); if (w) show(w); });
  box.addEventListener("focusout", () => (tip.hidden = true));
}

function renderPicks() {
  const list = rooms.filter(r => r.status === "tersedia" && !isWh(r)).sort((a, b) => monthly(a) - monthly(b)).slice(0, 6);
  $("#picks").innerHTML = list.map(r => `<a class="pick glass rv" href="unit.html#unit-${encodeURIComponent(key(r))}">
    <span class="pick__floor">${floorName(r.floor)}</span><span class="pick__no">${esc(r.number)}</span>
    <span class="pick__meta">${r.area} m², ± ${seats(r)} orang</span>
    <span class="pick__price"><b>${rp(monthly(r))}</b> /bulan</span><span class="link">Lihat rincian</span></a>`).join("");
}

/* ---------- direktori ---------- */
function renderLift() {
  $("#lift").innerHTML = floorsOrder().map(f => {
    const free = rooms.filter(r => r.floor === f && r.status === "tersedia").length;
    return `<a href="#lantai-${f}" data-floor="${f}" class="${free ? "has" : ""}" aria-label="${floorName(f)}, ${free} unit tersedia"><b>${floorSign(f)}</b><small>${free}</small></a>`;
  }).join("");
}
const fits = r => (!state.people || (!isWh(r) && r.area >= state.people * 3.2)) && (state.budget >= 16 || (!isWh(r) && monthly(r) <= state.budget * 1e6));
function renderFloors() {
  const q = state.q.trim().toLowerCase().replace(/[\s.]/g, "");
  const sorters = { nomor: byNumber, murah: (a, b) => price(a) - price(b), mahal: (a, b) => price(b) - price(a), luas: (a, b) => b.area - a.area, kecil: (a, b) => a.area - b.area };
  const narrowed = state.people > 0 || state.budget < 16;
  let shown = 0;
  const html = floorsOrder().map(f => {
    const all = rooms.filter(r => r.floor === f), free = all.filter(r => r.status === "tersedia").length;
    const list = all.filter(r => (q ? key(r).toLowerCase().includes(q) : (!state.avail || r.status === "tersedia") && fits(r))).sort(sorters[state.sort]);
    if ((q || narrowed) && !list.length) return "";
    shown += list.length;
    return `<section class="floor" id="lantai-${f}" data-floor="${f}">
      <header class="floor__head"><span class="floor__sign">${floorSign(f)}</span><div><h2>${floorName(f)}</h2><p>${free ? `${free} dari ${all.length} unit tersedia` : `Semua ${all.length} unit sedang tersewa`}</p></div></header>
      <div class="rows">${list.length ? list.map(row).join("") : `<p class="rows__none">Belum ada unit kosong di lantai ini. <button class="link" data-showall>Tampilkan semua unit</button></p>`}</div>
    </section>`;
  }).join("");
  $("#floors").innerHTML = shown ? html : `<div class="empty glass"><b>${q ? `Tidak ada unit bernomor “${esc(state.q)}”.` : "Belum ada unit yang cocok dengan kebutuhan itu."}</b><p>${q ? "Periksa nomornya, atau hapus pencarian." : "Longgarkan jumlah orang atau anggaran untuk melihat pilihan lain."}</p><button class="btn btn--ghost" data-clear>Atur ulang</button></div>`;
  $("#match").textContent = narrowed && !q ? `${shown} unit cocok${state.people ? ` untuk ${state.people} orang` : ""}${state.budget < 16 ? ` dengan anggaran sampai Rp ${String(state.budget).replace(".", ",")} juta per bulan` : ""}.` : "";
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
        ${free ? `<a class="btn btn--ink" href="kontak.html?unit=${r.id}&topik=Ajukan%20sewa">Ajukan sewa</a><a class="btn btn--ghost" href="kontak.html?unit=${r.id}&topik=Jadwal%20survei">Jadwalkan survei</a>` : ""}
        <button class="btn btn--ghost" data-cmp="${r.id}" aria-pressed="${cmp.includes(r.id)}">${cmp.includes(r.id) ? "Dibandingkan" : "Bandingkan"}</button>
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
  history.replaceState(null, "", "#unit-" + encodeURIComponent(key(r)));
  track(["unit_" + r.id]);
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
  const k = decodeURIComponent(m[1]).toLowerCase(), r = rooms.find(x => key(x).toLowerCase() === k);
  if (!r) return;
  if (r.status !== "tersedia") { state.avail = false; $("#fAvail").checked = false; renderFloors(); }
  toggleRow(r.id, true);
}

/* ---------- bandingkan unit ---------- */
function drawTray() {
  const tray = $("#tray"); if (!tray) return;
  try { sessionStorage.setItem("cpb-cmp", JSON.stringify(cmp)); } catch {}
  const list = cmp.map(id => rooms.find(r => r.id === id)).filter(Boolean);
  tray.hidden = !list.length;
  tray.innerHTML = `<span>Bandingkan</span>${list.map(r => `<button data-drop="${r.id}" aria-label="Keluarkan ${esc(r.number)} dari perbandingan">${esc(r.number)}<svg><use href="#i-x"/></svg></button>`).join("")}<button class="btn btn--ink btn--sm" data-open ${list.length < 2 ? "disabled" : ""}>${list.length < 2 ? "Pilih satu lagi" : "Lihat perbandingan"}</button>`;
}
function openCompare() {
  const list = cmp.map(id => rooms.find(r => r.id === id)).filter(Boolean), d = $("#cmp");
  const rowOf = (label, fn) => `<tr><th>${label}</th>${list.map(r => `<td>${fn(r)}</td>`).join("")}</tr>`;
  const low = Math.min(...list.map(price));
  d.innerHTML = `<form method="dialog"><header><h2>Perbandingan unit</h2><button class="iconbtn" aria-label="Tutup"><svg><use href="#i-x"/></svg></button></header>
    <div class="cmp__scroll"><table><thead><tr><th></th>${list.map(r => `<th><b>${esc(r.number)}</b><small>${floorName(r.floor)}</small></th>`).join("")}</tr></thead><tbody>
    ${rowOf("Luas", r => r.area + " m²")}${rowOf("Kapasitas", r => (seats(r) ? "± " + seats(r) + " orang" : "–"))}
    ${rowOf("Sewa ruang", r => (isWh(r) ? "–" : rp(r.rent)))}${rowOf("Service charge", r => (isWh(r) ? "–" : rp(r.service)))}${rowOf("Listrik", r => (isWh(r) ? "–" : rp(r.electricity)))}
    ${rowOf("Total", r => `<b class="${price(r) === low ? "best" : ""}">${rp(price(r))}</b> ${per(r)}`)}${rowOf("Per m²", r => rp(price(r) / r.area))}
    ${rowOf("Tunai setahun", r => (isWh(r) ? rp(r.yearly) : rp(r.rent * (site.promoCash ? 11 : 12) + (r.service + r.electricity) * 12)))}
    ${rowOf("Status", r => `<span class="lamp lamp--${r.status}">${STATUS[r.status]}</span>`)}
    ${rowOf("", r => (r.status === "tersedia" ? `<a class="btn btn--ink btn--sm" href="kontak.html?unit=${r.id}&topik=Ajukan%20sewa">Ajukan sewa</a>` : ""))}</tbody></table></div></form>`;
  d.showModal();
}

/* ---------- fasilitas ---------- */
function renderFacilities() {
  const strip = $("#strip");
  strip.innerHTML = site.facilities.map(f => `<article class="slide rv"><figure data-letter="${esc(f.title[0])}"><img alt="" loading="lazy" data-src="${esc(f.image)}"></figure><h3>${esc(f.title)}</h3><p>${esc(f.description)}</p><ul>${f.highlights.map(h => `<li>${esc(h)}</li>`).join("")}</ul></article>`).join("");
  $$("img", strip).forEach(im => setImg(im, im.dataset.src));
  const step = d => strip.scrollBy({ left: d * ($(".slide", strip)?.offsetWidth + 28 || 320), behavior: calm ? "auto" : "smooth" });
  $("#facPrev").onclick = () => step(-1); $("#facNext").onclick = () => step(1);
  let down = false, x0 = 0, s0 = 0;
  strip.addEventListener("pointerdown", e => { if (e.pointerType !== "mouse") return; down = true; x0 = e.clientX; s0 = strip.scrollLeft; });
  addEventListener("pointermove", e => { if (!down) return; if (Math.abs(e.clientX - x0) > 4) strip.classList.add("is-drag"); strip.scrollLeft = s0 - (e.clientX - x0); });
  addEventListener("pointerup", () => { down = false; strip.classList.remove("is-drag"); });
}

/* ---------- lokasi ---------- */
function renderPlaces() {
  $("#places").innerHTML = Object.entries(PLACE_CATS).map(([cat, name]) => {
    const list = site.places.filter(p => p.cat === cat).sort((a, b) => a.minutes - b.minutes);
    return list.length ? `<section class="glass rv"><h2>${name}</h2><ol>${list.map(p => `<li><b>${p.minutes}<small>mnt</small></b><span>${esc(p.name)}<small>${esc(p.distance)}</small></span></li>`).join("")}</ol></section>` : "";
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
  $("button", box).addEventListener("click", () => { box.remove(); form.classList.remove("is-sent"); form.reset(); form.dispatchEvent(new Event("input")); form.dispatchEvent(new Event("change")); });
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
    const saved = await send(f, "reservations", p); track(["form_book"]);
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
  const today = new Date(); today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
  f.sdate.min = today.toISOString().slice(0, 10);
  const syncTopic = () => ($("#surveyWhen").hidden = f.topic.value !== "Jadwal survei");
  f.addEventListener("change", syncTopic);
  const qs = new URLSearchParams(location.search);
  if (qs.get("unit")) f.room.value = qs.get("unit");
  if (qs.get("topik")) f.topic.value = qs.get("topik");
  syncTopic();
  f.addEventListener("submit", async e => {
    e.preventDefault();
    if (f.website.value || !validate(f)) return;
    const r = rooms.find(x => x.id === f.room.value);
    const roomLabel = r ? r.number : f.room.value === "meeting" ? site.meeting.name : "";
    const p = { name: f.name.value.trim(), phone: f.phone.value.trim(), email: f.email.value.trim(), company: f.company.value.trim(), room: roomLabel, topic: f.topic.value, message: (f.topic.value === "Jadwal survei" && f.sdate.value ? `Survei ${longDate(f.sdate.value)} pukul ${f.stime.value.replace(":", ".")}. ` : "") + f.message.value.trim() };
    const saved = await send(f, "inquiries", p); track(["form_ask"]);
    notify(p.topic + (roomLabel ? " — unit " + roomLabel : ""), p);
    const wa = `Halo ${site.contactPerson}, saya ${p.name}${p.company ? " dari " + p.company : ""}.\nKeperluan: ${p.topic}${roomLabel ? "\nUnit: " + roomLabel : ""}\n${p.message}`;
    done(f, saved ? "Pertanyaan terkirim" : "Satu langkah lagi",
      saved ? `${site.contactPerson} akan menghubungi Anda di ${p.phone} pada jam layanan.` : "Kirim pertanyaan ini lewat WhatsApp supaya segera dibalas.", wa);
  });
}

/* ---------- lain-lain ---------- */
let toastTimer;
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 2600); }

function directoryEvents() {
  const redraw = () => { state.open = null; renderFloors(); reveal(); };
  $("#fAvail").addEventListener("change", e => { state.avail = e.target.checked; redraw(); });
  $("#fSort").addEventListener("change", e => { state.sort = e.target.value; redraw(); });
  $("#fSearch").addEventListener("input", e => { state.q = e.target.value; redraw(); });
  $("#fPeople").addEventListener("input", e => { state.people = +e.target.value; $("#vPeople").textContent = state.people ? state.people + " orang" : "berapa saja"; redraw(); });
  $("#fBudget").addEventListener("input", e => { state.budget = +e.target.value; $("#vBudget").textContent = state.budget >= 16 ? "tanpa batas" : "sampai Rp " + String(state.budget).replace(".", ",") + " juta"; redraw(); });
  $("#floors").addEventListener("click", e => {
    const t = e.target;
    const head = t.closest(".row__head"); if (head) return toggleRow(head.dataset.id);
    if (t.closest("[data-showall]")) { state.avail = false; $("#fAvail").checked = false; return redraw(); }
    if (t.closest("[data-clear]")) { Object.assign(state, { q: "", people: 0, budget: 16 }); $("#fSearch").value = ""; $("#fPeople").value = 0; $("#fBudget").value = 16; $("#vPeople").textContent = "berapa saja"; $("#vBudget").textContent = "tanpa batas"; return redraw(); }
    const plan = t.closest("[data-plan]");
    if (plan) { const box = plan.closest(".detail"); $$("[data-plan]", box).forEach(b => b.setAttribute("aria-pressed", b === plan)); $$("[data-view]", box).forEach(v => (v.hidden = v.dataset.view !== plan.dataset.plan)); }
    const c = t.closest("[data-cmp]");
    if (c) { const id = c.dataset.cmp; if (cmp.includes(id)) cmp = cmp.filter(x => x !== id); else if (cmp.length >= 3) return toast("Paling banyak tiga unit sekaligus"); else cmp.push(id); c.setAttribute("aria-pressed", cmp.includes(id)); c.textContent = cmp.includes(id) ? "Dibandingkan" : "Bandingkan"; drawTray(); }
    const copy = t.closest("[data-copy]");
    if (copy) navigator.clipboard?.writeText(location.origin + location.pathname + "#unit-" + copy.dataset.copy).then(() => toast("Tautan unit disalin"), () => toast("Salin tautan dari bilah alamat"));
  });
  $("#tray").addEventListener("click", e => {
    const d = e.target.closest("[data-drop]"); if (d) { cmp = cmp.filter(x => x !== d.dataset.drop); drawTray(); $$(`[data-cmp="${d.dataset.drop}"]`).forEach(b => { b.setAttribute("aria-pressed", false); b.textContent = "Bandingkan"; }); }
    if (e.target.closest("[data-open]")) openCompare();
  });
}

// elemen muncul saat masuk layar
let rvIO;
function reveal() {
  if (calm) return $$(".rv").forEach(el => el.classList.add("in"));
  rvIO ||= new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); rvIO.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px" });
  $$(".rv:not(.in)").forEach((el, i) => { el.style.transitionDelay = Math.min(i % 6, 5) * 70 + "ms"; rvIO.observe(el); });
}

function ambience() {
  // kilau mengikuti kursor pada panel kaca
  if (!calm) addEventListener("pointermove", e => { const g = e.target.closest?.(".glass"); if (!g) return; const b = g.getBoundingClientRect(); g.style.setProperty("--mx", e.clientX - b.left + "px"); g.style.setProperty("--my", e.clientY - b.top + "px"); }, { passive: true });
  const nav = $("#nav"), onScroll = () => nav.classList.toggle("is-stuck", scrollY > 24);
  addEventListener("scroll", onScroll, { passive: true }); onScroll();
  // video latar hanya dimuat pada layar lebar dan koneksi yang tidak dihemat
  // video latar: dimuat setelah halaman selesai, hanya di layar lebar, lalu muncul perlahan
  const v = $("#bgv");
  if (v && !calm && innerWidth > 900 && !navigator.connection?.saveData && !/2g/.test(navigator.connection?.effectiveType || "")) {
    const go = () => { v.addEventListener("playing", () => v.classList.add("is-on"), { once: true }); v.src = v.dataset.src; v.play().catch(() => {}); };
    const idle = () => (window.requestIdleCallback ? requestIdleCallback(go, { timeout: 2500 }) : setTimeout(go, 1200));
    document.readyState === "complete" ? idle() : addEventListener("load", idle, { once: true });
    document.addEventListener("visibilitychange", () => (document.hidden ? v.pause() : v.play().catch(() => {})));
  }
  addEventListener("click", e => { if (e.target.closest("[data-wa], .btn--wa")) track(["wa"]); });
}

// kunjungan: halaman, pengunjung baru hari ini, asal, perangkat
function visit() {
  const page = (location.pathname.split("/").pop() || "index.html").replace(".html", "") || "index";
  const keys = ["v", "p_" + page, innerWidth < 760 ? "d_m" : "d_d"];
  const today = new Date().toISOString().slice(0, 10);
  try {
    if (localStorage.getItem("cpb-day") !== today) { localStorage.setItem("cpb-day", today); keys.push("u"); }
    if (!sessionStorage.getItem("cpb-src")) {
      sessionStorage.setItem("cpb-src", "1");
      const utm = new URLSearchParams(location.search).get("utm_source"), ref = document.referrer ? new URL(document.referrer).hostname : "";
      const src = utm ? "utm_" + utm : !ref || ref === location.hostname ? "langsung" : /google\./.test(ref) ? "google" : /facebook|fb\.|instagram/.test(ref) ? "medsos" : /wa\.me|whatsapp/.test(ref) ? "whatsapp" : /bing|yahoo|duckduckgo/.test(ref) ? "mesin_cari_lain" : "situs_lain";
      keys.push("r_" + src);
    }
  } catch {}
  track(keys);
}

/* ---------- halaman kos ---------- */
async function renderKos() {
  const box = $("#kos"), k = site.kosOn ? await loadKos() : null;
  if (!k) { box.innerHTML = `<section class="phead"><div class="wrap"><h1>Halaman ini belum tersedia</h1><p>Informasi kos sedang disiapkan. Untuk ruang kantor dan gudang, buka direktori unit.</p><p style="margin-top:24px"><a class="btn btn--ink" href="unit.html">Buka direktori unit</a></p></div></section>`; return; }
  const info = { ...KOS_INFO, ...(k.info || {}) }, rooms = k.rooms || [], free = rooms.filter(r => r.status === "tersedia"), prices = free.map(r => r.price).filter(Boolean);
  const wa = waUrl(`Halo, saya ingin menanyakan kamar kos di ${info.name}.`);
  document.title = `${info.name} | Kos Karyawan Palmerah, Jakarta Barat`;
  box.innerHTML = `<section class="phead"><div class="wrap kos__head"><div><h1>${esc(info.name)}</h1><p><b>${esc(info.tagline)}.</b> ${esc(info.description)}</p>
      <div class="hero__cta"><a class="btn btn--ink btn--lg" href="#kamar">Lihat kamar tersedia</a><a class="btn btn--wa btn--lg" href="${wa}" target="_blank" rel="noopener"><svg><use href="#i-wa"/></svg>Tanya via WhatsApp</a></div></div>
      <figure class="kos__cover"><img src="${esc(info.photos[0])}" alt="Gedung ${esc(info.name)} dan halaman parkirnya"></figure></div></section>
    <section class="sec sec--top"><div class="wrap"><dl class="stats glass rv"><div><dt>Kamar tersedia</dt><dd><span>${free.length}</span><small>dari ${rooms.length}</small></dd></div>
      <div><dt>Sewa bulanan mulai</dt><dd><span>${prices.length ? (Math.min(...prices) / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 2 }) : "–"}</span><small>juta rupiah</small></dd></div>
      <div><dt>Gedung</dt><dd><span>${info.buildings.length}</span><small>masing-masing ${info.buildings[0]?.floors || 5} lantai</small></dd></div>
      <div><dt>Lift</dt><dd><span>${esc(info.buildings.filter(b => b.lift).map(b => b.id).join(", ") || "–")}</span><small>gedung berlift</small></dd></div></dl></div></section>
    <section class="sec sec--top"><div class="wrap"><div class="kos__gal">${info.photos.slice(1).map(p => `<figure class="rv"><img src="${esc(p)}" alt="" loading="lazy"></figure>`).join("")}</div></div></section>
    <section class="sec sec--top"><div class="wrap near">${[["Di dalam kamar", info.roomFacilities], ["Fasilitas bersama", info.sharedFacilities], ["Di sekitar", info.around]].map(([t, l]) => `<section class="glass rv"><h2>${t}</h2><ul class="ticks">${l.map(x => `<li>${esc(x)}</li>`).join("")}</ul></section>`).join("")}</div></section>
    <section class="sec sec--top" id="kamar"><div class="wrap"><div class="sec__head rv"><h2>Kamar per gedung dan lantai</h2><p>Kotak hijau masih kosong. Pilih kamar untuk menanyakannya.${info.minStay ? " Sewa minimal " + esc(info.minStay) + "." : ""}${info.deposit ? " Deposit " + esc(info.deposit) + "." : ""}</p></div>
      <div class="kos__blds">${info.buildings.map(b => { const mine = rooms.filter(r => r.b === b.id); return `<article class="glass rv"><header><h3>${esc(b.name)}</h3><span>${b.lift ? "Dengan lift" : "Tangga"}, ${mine.filter(r => r.status === "tersedia").length} kamar kosong</span></header>
        ${Array.from({ length: b.floors }, (_, i) => b.floors - i).map(f => `<div class="kos__floor"><b>${f}</b><div>${mine.filter(r => r.f === f).sort((x, y) => String(x.no).localeCompare(String(y.no), "id", { numeric: true })).map(r => r.status === "tersedia" ? `<a class="room room--tersedia" target="_blank" rel="noopener" href="${waUrl(`Halo, saya tertarik dengan kamar ${r.no} ${b.name} di ${info.name}${r.price ? " (" + rp(r.price) + "/bulan)" : ""}. Apakah masih tersedia?`)}" title="${esc(r.no)}${r.size ? ", " + esc(r.size) : ""}${r.price ? ", " + rp(r.price) + " /bulan" : ""}">${esc(r.no)}</a>` : `<span class="room room--${r.status}" title="${esc(r.no)}, ${STATUS[r.status]}">${esc(r.no)}</span>`).join("") || `<small>Belum didata</small>`}</div></div>`).join("")}</article>`; }).join("")}</div>
      ${free.length && free.length <= 12 ? `<div class="kos__list rv">${free.slice().sort((a, b) => (a.price || 0) - (b.price || 0)).map(r => `<div class="glass"><b>${esc(r.no)}</b><span>${esc(info.buildings.find(b => b.id === r.b)?.name || "")}, lantai ${r.f}${r.size ? ", " + esc(r.size) : ""}</span><strong>${r.price ? rp(r.price) + "<small> /bulan</small>" : "Tanya harga"}</strong></div>`).join("")}</div>` : ""}</div></section>
    <section class="sec sec--top"><div class="wrap near">${info.near.map(n => `<section class="glass rv"><h2>${esc(n.t)}</h2><p>${esc(n.d)}</p></section>`).join("")}</div></section>
    ${info.rules ? `<section class="sec sec--top"><div class="wrap"><div class="glass cta rv"><div><h2>Ketentuan</h2><p style="white-space:pre-line;max-width:70ch">${esc(info.rules)}</p></div></div></div></section>` : ""}
    <section class="sec sec--top"><div class="wrap"><div class="cta glass rv"><div><h2>Lihat kamarnya langsung</h2><p>Atur jadwal kunjungan pada jam layanan, Senin sampai Sabtu.</p></div><div class="cta__btns"><a class="btn btn--ink btn--lg" href="kontak.html?topik=Jadwal%20survei">Jadwalkan kunjungan</a><a class="btn btn--wa btn--lg" href="${wa}" target="_blank" rel="noopener"><svg><use href="#i-wa"/></svg>Chat WhatsApp</a></div></div></div></section>`;
}

async function start() {
  ({ site, rooms, busy } = await loadPublic());
  bindSite();
  if ($("#board")) bindFacts();
  if ($("#facade")) renderFacade();
  if ($("#picks")) renderPicks();
  if ($("#lift")) { renderLift(); renderFloors(); directoryEvents(); drawTray(); }
  if ($("#strip")) renderFacilities();
  if ($("#places")) renderPlaces();
  if ($("#bookForm")) bookingForm();
  if ($("#askForm")) askForm();
  if ($("#kos")) await renderKos();
  visit();
  ambience(); reveal();
  document.documentElement.classList.add("ready");
  if ($("#lift")) openFromHash();
}
start();
