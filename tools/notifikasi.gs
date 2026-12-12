/**
 * Penerus kabar untuk formulir situs (Google Apps Script, gratis).
 * Setiap pertanyaan atau reservasi dari situs diteruskan ke email, WhatsApp, dan Telegram pengelola.
 *
 * Pasang: script.google.com → New project → tempel berkas ini → Project Settings → Script properties:
 *   EMAILS    = nia@contoh.com, manajer@contoh.com
 *   WHATSAPP  = 6281234567890:APIKEY, 6289876543210:APIKEY      (opsional, lewat CallMeBot)
 *   TELEGRAM  = BOT_TOKEN:CHAT_ID                               (opsional)
 * Deploy → New deployment → Web app → Execute as: Me, Who has access: Anyone.
 * Salin URL "/exec" ke konsol pengelola: Kabar dan laporan → Alamat penerus.
 */
function doPost(e) {
  var d = {};
  try { d = JSON.parse(e.postData.contents); } catch (err) { return ContentService.createTextOutput("bad request"); }
  var p = PropertiesService.getScriptProperties();
  var subject = String(d.subject || "Kiriman baru").slice(0, 120);
  var skip = { subject: 1, _site: 1 };
  var label = { name: "Nama", company: "Perusahaan", phone: "WhatsApp", email: "Email", room: "Unit", topic: "Keperluan", message: "Pesan", date: "Tanggal", start: "Mulai", end: "Selesai", hours: "Durasi (jam)", total: "Perkiraan biaya", note: "Catatan" };
  var lines = Object.keys(d).filter(function (k) { return !skip[k] && d[k] !== ""; }).map(function (k) { return (label[k] || k) + ": " + String(d[k]).slice(0, 1200); });
  var text = subject + "\n" + lines.join("\n");

  var emails = (p.getProperty("EMAILS") || "").trim();
  if (emails) MailApp.sendEmail({ to: emails, subject: "[Cahaya Palmerah] " + subject, body: text, replyTo: d.email || undefined });

  (p.getProperty("WHATSAPP") || "").split(",").forEach(function (pair) {
    var a = pair.trim().split(":");
    if (a.length === 2) UrlFetchApp.fetch("https://api.callmebot.com/whatsapp.php?phone=" + encodeURIComponent(a[0]) + "&apikey=" + encodeURIComponent(a[1]) + "&text=" + encodeURIComponent(text), { muteHttpExceptions: true });
  });

  var tg = (p.getProperty("TELEGRAM") || "").trim();
  if (tg) {
    var i = tg.lastIndexOf(":");
    UrlFetchApp.fetch("https://api.telegram.org/bot" + tg.slice(0, i) + "/sendMessage", { method: "post", payload: { chat_id: tg.slice(i + 1), text: text }, muteHttpExceptions: true });
  }
  return ContentService.createTextOutput("ok");
}
