# Apps Script — Waiting List Edutrip (`scripts/apps-script/waitinglistedutrip.gs`)

Backend endpoint untuk form LP `/waitinglistedutrip` (Waiting List Edutrip JAGATRIP).
Menerima submit form, validasi ulang aturan program/budget, simpan 1 baris ke Google Sheet. Tanpa upload file.

- **Spreadsheet**: spreadsheet waiting list (isi `JGT_WLE_SPREADSHEET_ID`, atau kosongkan kalau script di-bind ke spreadsheet tsb)
- **Sheet**: `waitinglistedutrip` (dibuat otomatis kalau belum ada)
- **Halaman**: `src/pages/waitinglistedutrip.astro` (URL `/waitinglistedutrip`)
- **Source**: `scripts/apps-script/waitinglistedutrip.gs` (copy-paste manual ke Apps Script editor, lihat [../files/repo-gs-rule.md](../files/repo-gs-rule.md))
- **Project Apps Script**: `JAGATRIP - Waiting List Edutrip` (terpisah dari LP lain, lihat [rule.md](rule.md) §2)
- **Prefix**: `JGT_WLE_` / `jgtWle…`

## Kontrak payload (POST JSON)

| Key | Wajib | Nilai |
|---|---|---|
| `nama`, `email`, `institusi`, `jabatan` | ya | string; email dicek format |
| `jumlah_peserta` | ya | angka bulat ≥ 1 (termasuk pengisi) |
| `paspor` | ya | `Ya, masih berlaku` / `Ya, sudah mendekati masa berlaku berakhir` / `Belum memiliki paspor` |
| `program` | ya, ≥1 | array (atau string dipisah koma) dari 3 opsi program |
| `budget` | ya | `Rp5,5–8 juta` / `Rp12,8–14,2 juta` / `Fleksibel, menyesuaikan program` |
| `consent` | ya | `true` |
| `timestamp`, `source`, `source_channel`, `utm_*`, `gclid`, `fbclid` | tidak | tracking |

Teks opsi harus **sama persis** (termasuk en dash `–`) dengan konstanta di `.gs`, kalau tidak submit ditolak.

## Aturan validasi (cermin aturan form, dicek ulang di server)

1. **Program "Kunjungan kampus dan sesi penjajakan kerjasama dengan kampus Malaysia"** eksklusif — tidak boleh digabung dengan program lain.
2. Program "Edutrip benchmarking" dan/atau "Edutrip untuk siswa SMP/SMA" boleh digabung, semua opsi budget boleh.
3. Kalau pilih "Kunjungan kampus" → budget **wajib** `Rp12,8–14,2 juta`.
4. Persetujuan dihubungi wajib dicentang.

Gagal validasi → response `{ ok: false, error: "..." }`, tidak ada baris ditulis.

## Alur

1. Client kirim POST JSON (fire-and-forget, `mode: 'no-cors'`, pola sama dengan [batch2.md](batch2.md)).
2. Script validasi → `LockService` → tulis baris ke sheet sesuai `JGT_WLE_HEADER_MAP`. Header yang belum ada otomatis ditambah di ujung kanan; urutan existing tidak diubah. `No` dan `Status` (`Baru`) diisi otomatis.
3. Pop-up sukses tampil, lalu 5 detik kemudian otomatis redirect (tab yang sama) ke WA Admin 081128506576 dengan pesan berisi nama & institusi; ada tombol untuk langsung ke WA. Ini di sisi LP, bukan di `.gs`.

## Setup

1. Buka spreadsheet waiting list → **Extensions > Apps Script** → project `JAGATRIP - Waiting List Edutrip` (dari akun `web@alfatihah.com`).
2. Tempel isi `waitinglistedutrip.gs`. Opsional: isi `JGT_WLE_SPREADSHEET_ID`.
3. Run `testConnection()` → cek akses sheet.
4. Run `testValidationRules()` → semua baris log harus `✓` (tidak menulis ke sheet).
5. Run `testDoPost()` → tulis 1 baris dummy (`source="TEST"`), hapus manual.
6. **Deploy > New deployment > Web app**. Execute as: *Me*. Who has access: *Anyone*.
7. Salin URL deployment ke `APPS_SCRIPT_URL` di `src/pages/waitinglistedutrip.astro`.

Update kode: edit `.gs` di repo → paste ulang → **Deploy > Manage deployments > Edit > New version** (URL tetap).

## Keamanan data

Sheet berisi data pribadi (nama, email, institusi). Jangan share sheet "anyone with link"; jangan screenshot isi sheet ke grup terbuka — anonimkan kalau perlu diteruskan.

> ponytail: tanpa dedup email. Tambah cek kolom `Email` sebelum append kalau pendaftar ganda mulai sering.
