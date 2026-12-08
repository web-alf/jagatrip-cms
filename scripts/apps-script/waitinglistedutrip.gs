/**
 * JAGATRIP — Endpoint Apps Script untuk form LP /waitinglistedutrip (Waiting List Edutrip).
 * Spreadsheet: ISI ID di JGT_WLE_SPREADSHEET_ID (kosong = pakai spreadsheet tempat script ini di-bind).
 * Sheet: "waitinglistedutrip"
 *
 * Alur:
 *  1. Terima POST JSON dari waitinglistedutrip.astro:
 *     { nama, email, institusi, jabatan, jumlah_peserta, paspor, program, budget, consent,
 *       timestamp, source, source_channel, utm_*, gclid, fbclid }
 *     `program` boleh array (dari checkbox) atau string; disimpan dipisah ", ".
 *  2. Validasi wajib + aturan program/budget (sama dengan aturan di form, dicek ulang di server).
 *  3. Tulis 1 baris ke sheet "waitinglistedutrip" sesuai JGT_WLE_HEADER_MAP
 *     (header yang belum ada otomatis ditambahkan di ujung kanan, urutan existing tidak diubah).
 *
 * Setup (dari akun web@alfatihah.com, lihat docs/appscript/rule.md):
 *  1. Spreadsheet waiting list → Extensions > Apps Script → project baru "JAGATRIP - Waiting List Edutrip".
 *  2. Tempel kode ini. (Opsional) isi JGT_WLE_SPREADSHEET_ID.
 *  3. Run testConnection() → cek akses sheet.
 *  4. Run testDoPost() → tulis 1 baris dummy (source="TEST"), hapus manual setelah cek.
 *  5. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
 *  6. Salin URL deployment ke APPS_SCRIPT_URL di src/pages/waitinglistedutrip.astro.
 *
 * ponytail: tanpa dedup email. Tambah cek kolom Email sebelum append kalau pendaftar ganda mulai sering.
 */

const JGT_WLE_SPREADSHEET_ID = ''; // kosong = SpreadsheetApp.getActiveSpreadsheet() (script bound ke sheet)
const JGT_WLE_SHEET_NAME = 'waitinglistedutrip';

// Opsi form — harus sama persis dengan value di waitinglistedutrip.astro.
const JGT_WLE_PROGRAM_BENCHMARK = 'Edutrip benchmarking Sekolah dan Universitas di Malaysia-Thailand';
const JGT_WLE_PROGRAM_KAMPUS = 'Kunjungan kampus dan sesi penjajakan kerjasama dengan kampus Malaysia';
const JGT_WLE_PROGRAM_SISWA = 'Edutrip untuk siswa SMP/SMA (kunjungan institusi dan wisata)';
const JGT_WLE_PROGRAMS = [JGT_WLE_PROGRAM_BENCHMARK, JGT_WLE_PROGRAM_KAMPUS, JGT_WLE_PROGRAM_SISWA];

const JGT_WLE_BUDGET_KAMPUS = 'Rp12,8–14,2 juta';
const JGT_WLE_BUDGETS = ['Rp5,5–8 juta', JGT_WLE_BUDGET_KAMPUS, 'Fleksibel, menyesuaikan program'];

const JGT_WLE_PASPORS = [
  'Ya, masih berlaku',
  'Ya, sudah mendekati masa berlaku berakhir',
  'Belum memiliki paspor',
];

// Header kolom sheet → field key payload. 'No' dan 'Status' diisi otomatis oleh script.
const JGT_WLE_HEADER_MAP = [
  ['No', '__row__'],
  ['Timestamp', 'timestamp'],
  ['Nama Lengkap', 'nama'],
  ['Email', 'email'],
  ['Institusi', 'institusi'],
  ['Jabatan', 'jabatan'],
  ['Jumlah Peserta', 'jumlah_peserta'],
  ['Paspor', 'paspor'],
  ['Program', 'program'],
  ['Budget per Orang', 'budget'],
  ['Persetujuan Dihubungi', 'consent'],
  ['Sumber Trafik', 'source_channel'],
  ['Status', '__status__'],
  ['Source', 'source'],
  ['UTM Source', 'utm_source'],
  ['UTM Medium', 'utm_medium'],
  ['UTM Campaign', 'utm_campaign'],
  ['UTM Term', 'utm_term'],
  ['UTM Content', 'utm_content'],
  ['GCLID', 'gclid'],
  ['FBCLID', 'fbclid'],
];

function jgtWleGetSheet_() {
  const ss = JGT_WLE_SPREADSHEET_ID
    ? SpreadsheetApp.openById(JGT_WLE_SPREADSHEET_ID)
    : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Spreadsheet tidak ditemukan: isi JGT_WLE_SPREADSHEET_ID atau bind script ke spreadsheet.');
  return ss.getSheetByName(JGT_WLE_SHEET_NAME) || ss.insertSheet(JGT_WLE_SHEET_NAME);
}

// Pastikan semua header ada di baris 1; tambah yang kurang di ujung kanan. Return header sesuai urutan fisik kolom.
function jgtWleEnsureHeaders_(sheet) {
  const lastCol = sheet.getLastColumn();
  const headers = lastCol > 0 ? sheet.getRange(1, 1, 1, lastCol).getValues()[0] : [];

  JGT_WLE_HEADER_MAP.forEach(([header]) => {
    if (headers.indexOf(header) === -1) {
      sheet.getRange(1, headers.length + 1).setValue(header);
      headers.push(header);
    }
  });
  return headers;
}

function jgtWleToList_(value) {
  if (Array.isArray(value)) return value.map(String).map((s) => s.trim()).filter(Boolean);
  if (!value) return [];
  return String(value).split(',').map((s) => s.trim()).filter(Boolean);
}

// Validasi + normalisasi payload. Throw Error dengan pesan jelas kalau tidak valid.
function jgtWleValidate_(body) {
  ['nama', 'email', 'institusi', 'jabatan', 'jumlah_peserta', 'paspor', 'budget'].forEach((key) => {
    if (!body[key] || !String(body[key]).trim()) throw new Error(key + ' wajib diisi');
  });

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(body.email).trim())) throw new Error('format email tidak valid');

  const jumlah = Number(body.jumlah_peserta);
  if (!Number.isInteger(jumlah) || jumlah < 1) throw new Error('jumlah_peserta harus angka bulat ≥ 1');

  if (JGT_WLE_PASPORS.indexOf(body.paspor) === -1) throw new Error('opsi paspor tidak dikenal');

  const programs = jgtWleToList_(body.program);
  if (programs.length === 0) throw new Error('pilih minimal 1 program');
  programs.forEach((p) => {
    if (JGT_WLE_PROGRAMS.indexOf(p) === -1) throw new Error('program tidak dikenal: ' + p);
  });

  // Aturan no. 7: "Kunjungan kampus" tidak boleh digabung dengan program lain.
  const hasKampus = programs.indexOf(JGT_WLE_PROGRAM_KAMPUS) !== -1;
  if (hasKampus && programs.length > 1) {
    throw new Error('program "Kunjungan kampus" tidak bisa digabung dengan program lain');
  }

  // Aturan no. 8: "Kunjungan kampus" hanya boleh budget Rp12,8–14,2 juta; lainnya bebas.
  if (JGT_WLE_BUDGETS.indexOf(body.budget) === -1) throw new Error('opsi budget tidak dikenal');
  if (hasKampus && body.budget !== JGT_WLE_BUDGET_KAMPUS) {
    throw new Error('program "Kunjungan kampus" hanya untuk budget ' + JGT_WLE_BUDGET_KAMPUS);
  }

  if (body.consent !== true && body.consent !== 'true' && body.consent !== 'Ya') {
    throw new Error('persetujuan dihubungi wajib dicentang');
  }

  return Object.assign({}, body, {
    nama: String(body.nama).trim(),
    email: String(body.email).trim().toLowerCase(),
    jumlah_peserta: jumlah,
    program: programs.join(', '),
    consent: 'Ya',
    timestamp: body.timestamp || new Date().toISOString(),
  });
}

function jgtWleAppendRow_(sheet, body) {
  const headers = jgtWleEnsureHeaders_(sheet);
  const rowNumber = sheet.getLastRow() + 1;
  const seq = rowNumber - 1;

  const row = headers.map((header) => {
    const mapped = JGT_WLE_HEADER_MAP.find(([h]) => h === header);
    if (!mapped) return '';
    const field = mapped[1];
    if (field === '__row__') return seq;
    if (field === '__status__') return 'Baru';
    return body[field] !== undefined ? body[field] : '';
  });

  sheet.getRange(rowNumber, 1, 1, row.length).setValues([row]);
}

function jgtWleDoPost(e) {
  if (!e || !e.postData) throw new Error('doPost hanya dipanggil via HTTP POST. Untuk tes dari editor, Run → testDoPost.');
  const body = jgtWleValidate_(JSON.parse(e.postData.contents));

  // Lock supaya 2 submit bersamaan tidak menulis ke baris yang sama.
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    jgtWleAppendRow_(jgtWleGetSheet_(), body);
  } finally {
    lock.releaseLock();
  }

  return ContentService
    .createTextOutput(JSON.stringify({ ok: true }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    return jgtWleDoPost(e);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// GET untuk cek endpoint hidup — buka URL deployment di browser, harus muncul {"ok":true,...}
function doGet() {
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, message: 'JAGATRIP waitinglistedutrip endpoint aktif', time: new Date().toISOString() }))
    .setMimeType(ContentService.MimeType.JSON);
}

/** TEST 1 — cek akses spreadsheet + sheet, tanpa menulis apa pun. Lihat View > Logs. */
function testConnection() {
  const sheet = jgtWleGetSheet_();
  Logger.log('✓ Spreadsheet: ' + sheet.getParent().getName());
  Logger.log('✓ Sheet: ' + sheet.getName() + ' (lastRow=' + sheet.getLastRow() + ', lastCol=' + sheet.getLastColumn() + ')');
  Logger.log('KONEKSI OK ✓');
}

/** TEST 2 — simulasi submit; MENULIS 1 baris nyata (source="TEST"). Hapus manual setelah cek. */
function testDoPost() {
  const payload = {
    nama: 'Test Peserta',
    email: 'test@example.com',
    institusi: 'SMA Test',
    jabatan: 'Kepala Sekolah',
    jumlah_peserta: 3,
    paspor: 'Ya, masih berlaku',
    program: [JGT_WLE_PROGRAM_BENCHMARK, JGT_WLE_PROGRAM_SISWA],
    budget: 'Fleksibel, menyesuaikan program',
    consent: true,
    timestamp: new Date().toISOString(),
    source: 'TEST',
    source_channel: 'direct',
    utm_source: '', utm_medium: '', utm_campaign: '', utm_term: '', utm_content: '', gclid: '', fbclid: '',
  };
  const res = doPost({ postData: { contents: JSON.stringify(payload) } });
  Logger.log(res.getContent());
}

/** TEST 3 — cek aturan program/budget ditolak, TANPA menulis ke sheet. */
function testValidationRules() {
  const base = {
    nama: 'X', email: 'x@example.com', institusi: 'X', jabatan: 'X', jumlah_peserta: 1,
    paspor: 'Belum memiliki paspor', consent: true,
  };
  const cases = [
    ['kampus + benchmark → tolak', { program: [JGT_WLE_PROGRAM_KAMPUS, JGT_WLE_PROGRAM_BENCHMARK], budget: JGT_WLE_BUDGET_KAMPUS }, false],
    ['kampus + budget 5,5–8 → tolak', { program: [JGT_WLE_PROGRAM_KAMPUS], budget: 'Rp5,5–8 juta' }, false],
    ['kampus + budget 12,8–14,2 → lolos', { program: [JGT_WLE_PROGRAM_KAMPUS], budget: JGT_WLE_BUDGET_KAMPUS }, true],
    ['benchmark + siswa + fleksibel → lolos', { program: [JGT_WLE_PROGRAM_BENCHMARK, JGT_WLE_PROGRAM_SISWA], budget: 'Fleksibel, menyesuaikan program' }, true],
  ];
  cases.forEach(([label, extra, expectOk]) => {
    let ok = true;
    try { jgtWleValidate_(Object.assign({}, base, extra)); } catch (err) { ok = false; }
    Logger.log((ok === expectOk ? '✓ ' : '✗ ') + label);
  });
}
