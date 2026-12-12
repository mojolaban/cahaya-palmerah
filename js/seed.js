// Data bawaan. Dipakai saat Firestore belum terisi, dan sebagai isi awal lewat tombol "Isi data awal" di konsol admin.
const T = "tersedia", S = "tersewa";

// [nomor, luas m², sewa ruang/bln, service charge/bln (= listrik/bln), status]
const OFFICES = {
  1: [["101",32,1440000,1920000,T],["102",31,1417500,1890000,S],["103",63,2205000,3780000,T],["105",31,1395000,1860000,S],["106",30,1350000,1800000,T],["107",22,1107000,1328400,S],["108",30,1395000,1860000,T],["109",31,1395000,1860000,T],["110",28,1400000,1680000,T],["111",19,1170000,1170000,S]],
  2: [["201",36,1620000,2160000,T],["202",42,1764000,2520000,T],["203",47,1974000,2820000,T],["205",35,1575000,2100000,S],["206",39,1755000,2340000,S],["207",65,2275000,3900000,T],["208",100,3500000,6000000,T],["209",45,1785000,2550000,S]],
  3: [["301",29,1450000,1740000,S],["302",23,1150000,1380000,T],["303",31,1397250,1863000,S],["303A",32,1468350,1957800,S],["305",13,780000,780000,S],["305A",48,2016000,2880000,T],["306",46,1932000,2760000,S],["307",27,1350000,1620000,S],["309",42,1766100,2523000,S],["310",41,1722000,2460000,S],["311",20,1200000,1200000,T],["315",19,1190400,1190400,S],["318",42,1770720,2529600,S]],
  4: [["3A01",32,1440000,1920000,T],["3A02",73,2555000,4380000,T],["3A03",73,2555000,4380000,T],["3A05",28,1400000,1680000,T],["3A06",41,1743000,2490000,S],["3A07",27,1350000,1620000,T],["3A08",49,2058000,2940000,T],["3A09",48,2016000,2880000,T],["3A10",29,1450000,1740000,T],["3A11",21,1050000,1260000,T],["3A12",23,1150000,1380000,S]],
  5: [["501",23,1150000,1380000,S],["502",46,1953000,2790000,S],["502A",56,1960000,3360000,S],["503",46,1953000,2790000,S],["503A",23,1150000,1380000,S],["504",48,2016000,2880000,S],["505A",26,1300000,1560000,S],["505B",41,1747200,2496000,S],["505C",27,1384500,1661400,S],["506",26,1325000,1590000,S],["507",28,1400000,1680000,S],["508",20,1200000,1200000,T],["509",28,1400000,1680000,T]],
  6: [["601",56,1960000,3360000,T],["602",56,1960000,3360000,T]]
};
// [nomor, luas m², sewa per tahun, status, kapasitas]
const WAREHOUSES = [["Gd. 01",20,24000000,S,0],["Gd. 02",20,24000000,S,0],["Gd. 03",20,24000000,S,0],["Gd. 04",20,24000000,S,0],["Gd. 05",20,24000000,S,0],["Gd. 06",18,24000000,T,0],["Gd. 07",27,30000000,S,0],["Gd. 08",30,28000000,T,6],["Gd. 09",18,22000000,T,0]];

const slug = n => n.toLowerCase().replace(/[^a-z0-9]/g, "");
const rooms = [];
for (const [floor, list] of Object.entries(OFFICES))
  for (const [number, area, rent, service, status] of list)
    rooms.push({ id: "r" + slug(number), number, type: "kantor", floor: +floor, area, capacity: 0, status, rent, service, electricity: service, yearly: 0, features: ["AC Split", "Line Telpon"], photo: "" });
for (const [number, area, yearly, status, capacity] of WAREHOUSES)
  rooms.push({ id: "g" + slug(number).replace("gd", ""), number, type: "gudang", floor: 0, area, capacity, status, rent: 0, service: 0, electricity: 0, yearly, features: ["AC Split", "Line Telpon"], photo: "" });

export const SEED = {
  rooms,
  site: {
    companyName: "PT. Cahaya Palmerah Building",
    brand: "Cahaya Palmerah Building",
    motto: "Proud to serve your business",
    address: "Jl. Palmerah Utara III No. 9, Palmerah, Jakarta Barat 11480",
    phone: "021 – 530 7068",
    fax: "021 – 530 7063",
    email: "info@thtower.com",
    contactPerson: "Mrs. Nia",
    whatsapp: "081398883748",
    hours: [{ d: "Senin – Jumat", h: "08.00 – 17.00 WIB" }, { d: "Sabtu", h: "08.00 – 13.00 WIB" }, { d: "Keamanan gedung", h: "24 jam, setiap hari" }],
    lat: -6.2041602, lng: 106.7948131,
    kosOn: false,
    gaId: "",
    seo: {},
    heroTitle: "Ruang kantor siap huni di jantung Palmerah",
    heroSubtitle: "Gedung perkantoran 6 lantai dengan ruang kantor siap pakai, gudang, dan ruang meeting. Lokasinya menghubungkan Jakarta Pusat, Barat, dan Selatan.",
    heroImage: "assets/img/cpb.jpg",
    notifyUrl: "",
    notifyEmail: "",
    totalFloors: 6,
    promoCash: true,
    showTenantNames: false,
    meeting: {
      name: "Ruang Meeting M-200", floor: 2, area: 50, capacity: 20, rate: 250000, image: "assets/img/meet.jpg",
      description: "Papan tulis, proyektor LCD, AC, dan Wi-Fi cepat untuk presentasi, rapat direksi, dan pelatihan.",
      includes: [
        { t: "Proyektor LCD dan layar", d: "Koneksi HDMI/VGA untuk presentasi dari laptop" },
        { t: "Papan tulis dan spidol", d: "Papan besar dengan penghapus dan spidol warna" },
        { t: "Wi-Fi cepat", d: "Lancar untuk konferensi video dan streaming" },
        { t: "Sampai 20 orang", d: "Tata letak U-shape, kelas, atau boardroom" }
      ]
    },
    facilities: [
      { id: "fac-1", title: "Lokasi strategis", description: "Gedung berdiri di Palmerah Utara III, dekat Stasiun Palmerah, Gerbang Tol Slipi, Mall Taman Anggrek, Senayan, dan pusat bisnis Sudirman (SCBD).", image: "assets/img/cpb.jpg", highlights: ["1 menit dari jalan utama Palmerah", "5 menit ke Stasiun KRL Palmerah", "Dekat kompleks DPR/MPR dan Senayan", "Bebas banjir dan bebas ganjil-genap"] },
      { id: "fac-2", title: "Ruang meeting M-200", description: "Ruang rapat di lantai 2 untuk sampai 20 orang, dilengkapi proyektor LCD, sound system, layar proyeksi, AC, papan tulis, dan Wi-Fi.", image: "assets/img/meet.jpg", highlights: ["Kapasitas 20 orang", "Proyektor LCD HD dan layar", "Wi-Fi cepat", "Sewa per jam atau per hari"] },
      { id: "fac-3", title: "Keamanan 24 jam dan CCTV", description: "Pengawasan tanpa henti oleh petugas keamanan, didukung CCTV di seluruh koridor, lobby, dan area parkir.", image: "assets/img/keamanan.jpg", highlights: ["Satpam 24 jam, 7 hari", "CCTV Full HD di area umum", "Kartu akses tamu", "Buku register pengunjung"] },
      { id: "fac-4", title: "Parkir mobil dan motor", description: "Area parkir roda empat dan roda dua yang tertata, aman, dan memadai untuk penyewa serta tamu gedung.", image: "assets/img/kos-gedung.jpg", highlights: ["Puluhan mobil dan motor", "Penataan parkir teratur", "Petugas parkir siap membantu"] },
      { id: "fac-5", title: "Lobby utama dan resepsionis", description: "Lobby depan yang bersih dengan staf customer service yang melayani tamu, menerima dokumen, dan mengarahkan kunjungan.", image: "assets/img/interior-1.jpg", highlights: ["Staf CS ramah dan profesional", "Penerimaan surat dan paket tenant", "Sofa ruang tunggu tamu"] }
    ],
    places: [
      ["rs", "RS Pelni Jakarta", "1,2 km", 4], ["rs", "RS Kanker Dharmais", "2,1 km", 7], ["rs", "RS Harapan Kita (Anak & Bunda / Jantung)", "2,3 km", 8],
      ["gov", "Gedung MPR/DPR RI", "1,5 km", 5], ["gov", "Gelora Bung Karno (GBK) Senayan", "2,8 km", 9], ["gov", "Gedung Manggala Wanabakti (Kementerian LHK)", "1,1 km", 3],
      ["biz", "Pasar Induk Palmerah", "600 m", 2], ["biz", "Jakarta Design Center (JDC)", "1,0 km", 3], ["biz", "Plaza Semanggi & Sudirman", "3,5 km", 10], ["biz", "Mall Taman Anggrek & Central Park", "3,8 km", 12], ["biz", "SCBD & BRI Center (Sudirman)", "4,2 km", 12], ["biz", "Jakarta Convention Center (JCC)", "2,5 km", 8], ["biz", "Mega Kuningan Business District", "5,0 km", 15],
      ["edu", "BINUS (Kampus Syahdan & Anggrek)", "1,8 km", 6], ["edu", "Universitas Trisakti (Grogol)", "4,0 km", 12], ["edu", "Universitas Tarumanagara (UNTAR)", "4,2 km", 13], ["edu", "Universitas Krida Wacana (UKRIDA)", "3,6 km", 11], ["edu", "Unika Atma Jaya (Semanggi)", "3,8 km", 12],
      ["hotel", "Hotel Ibis Slipi / Palmerah", "1,4 km", 4], ["hotel", "The Sultan Hotel & Residence", "2,9 km", 9], ["hotel", "Hotel Mulia Senayan", "2,6 km", 8]
    ].map(([cat, name, distance, minutes], i) => ({ id: "p" + (i + 1), cat, name, distance, minutes }))
  }
};

// Kos-kosan di alamat yang sama. Tampil di situs hanya bila pengelola menyalakannya.
export const KOS_INFO = {
  name: "Cahaya Palmerah Residence",
  tagline: "Kos khusus karyawan, karyawati, dan eksekutif",
  description: "Dua gedung lima lantai di halaman yang sama dengan gedung kantor. Bersih, aman, dan nyaman, dekat fasilitas umum dan sentra bisnis.",
  minStay: "", deposit: "", rules: "",
  buildings: [{ id: "B", name: "Gedung B", floors: 5, lift: false }, { id: "C", name: "Gedung C", floors: 5, lift: true }],
  roomFacilities: ["AC", "Kasur", "Meja, kursi, dan lemari", "Kamar mandi dalam, air panas dan dingin", "TV parabola", "Internet / Wi-Fi"],
  sharedFacilities: ["Lift (Gedung C)", "Dapur", "Ruang makan", "Kulkas dan air minum", "Laundry dan dry cleaning", "Parkir mobil dan motor luas (ketentuan berlaku)"],
  around: ["ATM", "Indomaret", "Alfamart", "Apotek", "Masjid", "Rumah makan"],
  near: [["Rumah sakit", "RS Ika Patria, RS Pelni, RS Dharmais, RS Harapan Kita"], ["Mal dan pasar swalayan", "Mall Slipi Jaya, Mall Taman Anggrek, Central Park & Neo Soho, Plaza Senayan"], ["Universitas", "Binus, Ukrida, Tarumanagara, Trisakti"]].map(([t, d]) => ({ t, d })),
  photos: ["gedung", "kamar-1", "kamar-3", "kamar-2", "mandi-1", "mandi-2", "lift", "koridor", "dapur"].map(n => `assets/img/kos-${n}.jpg`)
};

export const PLACE_CATS = { rs: "Rumah sakit", gov: "Pemerintahan & GBK", biz: "Bisnis & mal", edu: "Universitas", hotel: "Hotel" };
