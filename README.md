# Cahaya Palmerah Building — website

Static site for GitHub Pages with Firestore as the database. No build step: push the folder and it runs.

```
index.html            home: availability at a glance, featured units, facilities
unit.html             unit directory with finder, cost detail and comparison
meeting.html          meeting room and booking form
lokasi.html           map and nearby places
kontak.html           contact, rental request, survey scheduling
kos.html              boarding rooms (Cahaya Palmerah Residence); shown only when switched on in the console
sitemap.xml           page list for search engines
kelola/               management console (not linked from the public site)
css/site.css          styles
js/config.js          Firebase config (edit this)
js/seed.js            built-in data (66 units, content, facilities, nearby places)
js/data.js, app.js    data layer and page logic
data/penyewa.enc.json tenant names, encrypted (AES-256-GCM, password kept offline)
tools/notifikasi.gs   Google Apps Script that forwards form submissions to email / WhatsApp / Telegram
assets/fonts/         Bodoni Moda and Jost (SIL Open Font License)
assets/img/           building photos and stock photos
assets/video/         background clips (Mixkit free licence)
firestore.rules       security rules
```

Until `js/config.js` is filled in, the site runs on the built-in data and the forms hand off to WhatsApp.

## 1. Media

`.github/workflows/media.yml` downloads the building photo from the previous site and the stock photos into `assets/img/`. Run it again from the Actions tab after changing its list. Photos for individual units, the lobby and the parking area are uploaded from the console.

## 2. Firebase (Spark plan, free)

1. Create a project at console.firebase.google.com and add a **Web app**. Paste its config into `js/config.js`.
2. **Firestore Database** → Create database (production mode, region `asia-southeast2`).
3. **Firestore → Rules** → paste the contents of `firestore.rules` → Publish.
4. **Authentication → Sign-in method** → enable Email/Password.
5. **Authentication → Users → Add user**: `admin@thtower.com` with a strong password. Copy the user's UID.
6. **Firestore → Data** → create collection `admins`, document ID = that UID, any field (for example `role: "owner"`). Only accounts listed here can use the console.
7. **Authentication → Settings → Authorized domains** → add `thtower.com` and `<username>.github.io`.

The console username is the part before `@`: `admin` signs in as `admin@thtower.com`. To use another domain, change `adminLoginDomain` in `js/config.js`.

## 3. GitHub Pages

1. Push this folder to a repository.
2. Settings → Pages → Deploy from branch → `main`, `/ (root)`.
3. For the custom domain, enter `thtower.com` under Pages → Custom domain and point DNS at GitHub Pages.

All paths are relative, so the site also works at `https://<username>.github.io/<repo>/`.

## 4. First sign-in

The console lives at `/kelola/` (for example `https://<username>.github.io/cahaya-palmerah/kelola/`). It is not linked from any public page.

On the first visit the page asks for the manager's email and a password and creates the owner account. This works once; afterwards the page is a normal sign-in with a "Lupa kata sandi" link that emails a reset link. The password can also be changed under **Akun dan cadangan**. Further managers are added in the Firebase console (Authentication user plus a document in `admins`).

After signing in, choose one:

- **Muat data penyewa terenkripsi** — reads `data/penyewa.enc.json`, asks for its password, and loads all units with tenant names.
- **Isi data awal** — loads the built-in units and content without tenant names.

## 5. Notifying the manager

Every inquiry and meeting booking is stored in Firestore and can also be pushed to the manager. Set this under **Kabar dan laporan** in the console.

- **Email only, no setup:** enter an address in *Email tujuan*. The first message triggers a one-time confirmation email from FormSubmit; after confirming, submissions arrive by email.
- **Email + WhatsApp + Telegram:** deploy `tools/notifikasi.gs` as a Google Apps Script web app (instructions at the top of the file) and paste its `/exec` URL into *Alamat penerus*. WhatsApp delivery uses CallMeBot, a free third-party gateway that needs a one-time activation per phone number.
- **While the console is open:** new submissions raise a browser notification and a chime.

The console also composes a manager report, a list of available units, an offer letter per unit, and monthly billing and renewal messages per tenant. Each opens in WhatsApp or email ready to send.

## Data model

| Path | Read | Write | Holds |
|---|---|---|---|
| `public/site` | anyone | admin | content, contact, meeting room, facilities, nearby places |
| `public/rooms` | anyone | admin | all units in one document |
| `public/meeting` | anyone | admin | confirmed meeting slots (date and time only) |
| `photos/{key}` | anyone | admin | uploaded images, compressed in the browser |
| `private/tenants` | admin | admin | tenant names, phone numbers, lease end dates, internal notes |
| `private/managers`, `private/log` | admin | admin | report recipients, activity log |
| `private/kos` | admin | admin | boarding rooms with occupants, lease dates, notes, nearby comparables |
| `public/kos` | anyone | admin | boarding rooms without occupant data; exists only while the Kos menu is switched on |
| `stats/{yyyy-mm-dd}` | admin | visitors increment | daily counters: page views, visitors, sources, devices, unit views, WhatsApp clicks |
| `meta/owner` | anyone | once | marks that the owner account exists |
| `reservations/{id}` | admin | visitors create, admin manages | meeting-room bookings |
| `inquiries/{id}` | admin | visitors create, admin manages | contact form messages |
| `admins/{uid}` | that user | Firebase console only | who may use the console |

A visit costs two or three document reads, so the free quota (50,000 reads a day) covers well over 15,000 visits a day.

## Local preview

```
python3 -m http.server 8000
```

- Public site: http://localhost:8000/
- Console with sample data, nothing saved: http://localhost:8000/kelola/?demo (works on localhost only)
