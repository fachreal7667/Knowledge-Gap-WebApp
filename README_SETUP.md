# Knowledge Gap Demo — Google Apps Script

## Isi project
- `Index.html`, `Styles.html`, `Scripts.html`: frontend hasil adaptasi dari file HTML tim.
- `.gs`: server Apps Script, integrasi Google Sheets, sesi, recovery log, dan tutor AI.

## Setup singkat
1. Buat Google Spreadsheet baru. Salin ID dari URL (bagian di antara `/d/` dan `/edit`).
2. Buka `script.google.com` → New project.
3. Buat file dengan nama persis seperti seluruh file di folder ini; salin isi masing-masing file. Apps Script tidak menerima upload folder langsung melalui editor.
4. Di `Config.gs`, ganti `PASTE_GOOGLE_SHEET_ID_HERE` dengan ID spreadsheet.
5. Jalankan fungsi `setupDatabase` dari editor Apps Script dan berikan izin akses. Fungsi membuat sheet: Subjects, Topics, Prerequisites, Questions, Sessions, Responses, ChatHistory, RecoveryLog.
6. (Opsional untuk AI tutor) Buat Gemini API key dan simpan melalui Project Settings → Script Properties dengan key `GEMINI_API_KEY`. Jangan taruh key di HTML/Sheet. Jika belum disetel, aplikasi utama tetap dapat digunakan tetapi chatbot akan menampilkan error konfigurasi.
7. Jalankan `doGet` bukan dari tombol Run, melainkan Deploy → New deployment → Web app. Execute as: Me. Who has access: pilih pembatasan yang sesuai untuk demo (misalnya akun organisasi/tim).
8. Buka URL deployment. Pertama kali, `bootstrapDemo` akan mengirim katalog kursus, topik, relasi prasyarat, dan soal dari frontend ke Sheets.
9. Uji satu alur: pilih Kalkulus → mulai assessment → selesaikan → lihat hasil → recovery → reassessment → buka Tutor Diagnosis.

## Catatan implementasi dan batasan
- UI/mesin diagnosis awal dipertahankan. Data master disinkronkan ke Sheets saat aplikasi bootstrap; sesi dan snapshot jawaban disimpan dari browser ke Sheets.
- Autosave lokal browser tetap dipertahankan sebagai cache/continuity, bukan database utama.
- `Responses` pada versi ini menyimpan snapshot jawaban per autosave; untuk demo, hindari autosave berulang yang tidak perlu. Satu sesi dapat memiliki beberapa baris untuk question yang sama.
- Diagnosis dihitung oleh rule engine frontend yang sudah ada. `DiagnosisService.gs` hanya menyimpan/mengambil hasil; threshold dan taxonomy tidak diubah.
- Tutor memakai Gemini API melalui `UrlFetchApp`; nama model dapat diganti di `Config.gs` sesuai model yang tersedia pada akun/API key. AI hanya memberi penjelasan belajar dan tidak memutuskan diagnosis baru.
- Untuk deployment publik/produksi, perlu autentikasi, pembatasan akses, rate limiting, retensi data, serta pengamanan prompt dan kuota API. Ini adalah demo terbatas, bukan deployment produksi.


## Catatan perbaikan paket finalisasi

- `Scripts.html` sekarang benar-benar memanggil `kgInitBackend()` saat aplikasi dimuat.
- Tombol Tutor Diagnosis sudah dihubungkan ke `askLearningTutor()` dan menampilkan pesan kegagalan yang dapat ditindaklanjuti.
- `SubjectService.gs` memetakan `subject_id` berdasarkan konsep pada setiap mata kuliah, bukan selalu `calculus`.
- Autosave sesi tidak lagi menambahkan baris `RecoveryLog` pada setiap perubahan; state recovery tetap tersimpan di `Sessions.snapshot_json`.
- Aturan diagnosis dan ambang kelulusan 5A–5D tidak diubah. Jika 5C belum terbuka, periksa indikator L1, L2, dan jawaban penjelasan/dialog; sistem memang mensyaratkan bukti tersebut.
- Setelah mengganti file di Apps Script, simpan lalu deploy sebagai versi baru. Jangan membuat spreadsheet baru.
- Pengujian lokal tidak menggantikan pengujian pada akun Google, izin Spreadsheet, dan API key Gemini milik pemilik deployment.


## Login email/password (student + admin)

Paket ini menambahkan autentikasi email/password untuk dua role: `student` dan `admin`.

1. Jalankan `setupDatabase()` kembali. Ini mempertahankan sheet lama dan membuat `Users` serta `UserSessions`.
2. Di Apps Script > Project Settings > Script Properties, tambahkan:
   - `KG_AUTH_PEPPER`: string acak panjang (minimal 32 karakter), simpan rahasia.
   - `INITIAL_ADMIN_EMAIL`: email admin pertama.
   - `INITIAL_ADMIN_PASSWORD`: password admin pertama (minimal 10 karakter).
   - `INITIAL_ADMIN_NAME`: nama admin.
   - `INITIAL_ADMIN_SETUP_ENABLED`: `true`.
3. Dari dropdown fungsi Apps Script, jalankan `provisionInitialAdmin()` sekali. Setelah berhasil, properti `INITIAL_ADMIN_SETUP_ENABLED` dan `INITIAL_ADMIN_PASSWORD` otomatis dihapus.
4. Deploy sebagai versi baru.
5. Mahasiswa mendaftar dari halaman login. Pendaftaran publik hanya membuat role `student`; tidak ada pilihan role admin di form.
6. Admin masuk menggunakan akun yang diprovisikan. Admin dapat melihat daftar pengguna dari bar admin.

Security notes:
- Password tidak disimpan sebagai teks biasa; disimpan sebagai salted iterative SHA-256 dengan pepper di Script Properties. Ini merupakan mitigasi MVP pada Apps Script, bukan pengganti Argon2id/bcrypt pada backend produksi.
- Token sesi disimpan di `sessionStorage`, berlaku 12 jam, dan dapat dicabut saat logout.
- Data ini tetap memerlukan HTTPS (disediakan oleh Apps Script), validasi server-side, dan pengujian akses. Jangan gunakan data sensitif nyata pada demo.
- Akun tidak memiliki verifikasi email atau reset password otomatis pada versi ini.
- Untuk produksi, pindahkan autentikasi ke backend dengan password hashing Argon2id/bcrypt, rate limiting, verifikasi email, reset password, CSRF/XSS controls, dan audit log.


## Perbaikan login, layar putih, dan sesi (v-fix)

Akar masalah yang diperbaiki:
- `kgAuthBoot()` didefinisikan tetapi tidak pernah dipanggil -> sesi tidak pernah dipulihkan setelah refresh. Sekarang dipanggil di akhir `Scripts.html`.
- Token disimpan di `sessionStorage` tanpa try/catch; di iframe sandbox Apps Script storage bisa memblokir. Sekarang memakai `kgStore` (localStorage -> sessionStorage -> memori).
- Validasi HTML5 (`required`, `minlength`) memblokir submit secara diam-diam. Form kini `novalidate` dengan pesan error di layar.
- `kgServerCall` diam-diam mengembalikan `null` jika `google.script.run` tidak ada; sekarang menolak dengan pesan jelas + timeout 90 detik.
- `listUsersForAdmin` mengembalikan objek `Date` dari Sheets (tidak bisa diserialisasi `google.script.run`); sekarang diubah ke string. Kolom `Users`/`UserSessions` diformat teks lewat `setupDatabase()`.
- `appsscript.json` kini menetapkan `webapp.executeAs = USER_DEPLOYING` dan `access = ANYONE_ANONYMOUS`. Tanpa ini default-nya "User accessing" yang memaksa dialog OAuth per pengguna sehingga `loginUser` tidak pernah tereksekusi.
- `doGet` menampilkan halaman error (bukan layar putih) bila template gagal; `Index.html` kini menutup `</body>` dan menampilkan error JS langsung di layar login.
- Fungsi baru `diagnoseSetup()` untuk memeriksa konfigurasi dari editor.

Langkah setelah mengganti file: (1) jalankan `setupDatabase()` dan `diagnoseSetup()`, (2) Deploy -> Manage deployments -> Edit -> **New version**, (3) buka URL `/exec`.


## Perbaikan AI Tutor (Gemini)

- Akar masalah: `gemini-2.0-flash` sudah dimatikan Google (1 Jun 2026) -> HTTP 404 pada setiap pertanyaan.
- `ChatService.gs` kini memilih model yang tersedia untuk API key lewat ListModels (cache 6 jam), prioritas `KG_CONFIG.AI_MODEL`, lalu Flash versi tertinggi. Bisa dipaksa lewat Script Property `GEMINI_MODEL`.
- Batas tegas: maks. 3 request per pertanyaan; retry hanya untuk 429/503 (jeda 1,5 dtk); satu permintaan aktif per pengguna; timeout klien 55 dtk.
- API key dikirim lewat header `x-goog-api-key` (tidak muncul di URL/log). Riwayat chat dipisah per pengguna dan hanya disimpan jika jawaban sukses.
- Pesan error asli kini tampil di jendela chat.
- Uji dari editor: jalankan `testGemini()` dan baca Execution log.


## Ekspansi mata kuliah Fisika Dasar dan Rangkaian Listrik Dasar

Pembaruan pada paket ini memodifikasi aplikasi yang sama (`Index.html`, `Scripts.html`, dan alur bootstrap Apps Script), bukan membuat aplikasi terpisah.

- Fisika Dasar: Mekanika dan Rangkaian Listrik Dasar diubah dari pratinjau menjadi tersedia penuh pada menu.
- Setiap mata kuliah memiliki empat konsep berurutan dan tiga soal diagnostik per konsep (12 soal per mata kuliah).
- Soal memakai kontrak yang sama dengan mesin diagnosis existing: pilihan jawaban, pilihan alasan, bobot SP/SC, concept ID, error tag, serta kata kunci penjelasan.
- `getActiveQuestions()` kini membaca urutan konsep dari mata kuliah terpilih; cakupan assessment bertambah mengikuti target learning yang dipilih.
- Peta prasyarat dan label hasil diagnosis menggunakan mata kuliah terpilih, bukan selalu Kalkulus.
- `bootstrapDemo()` tetap menjadi jalur sinkronisasi; saat aplikasi dibuka oleh admin, katalog dan seluruh soal dikirim ke Google Sheets melalui fungsi yang sama.
- Recovery 5A–5D dan reassessment paralel khusus Fisika/Rangkaian belum tersedia. Untuk mencegah materi Kalkulus tampil pada mata kuliah lain, layar recovery/reassessment menampilkan status belum tersedia dan tidak menyatakan mahasiswa telah pulih.
- Soal disusun sebagai draft internal. Kunci numerik dan konsistensi dasar telah diperiksa secara statis, tetapi belum divalidasi dosen/ahli atau diuji dengan mahasiswa.

Setelah mengganti file pada project Apps Script yang sama, jalankan `setupDatabase()` bila perlu untuk memastikan sheet ada, lalu deploy versi baru. Jangan membuat project Apps Script atau spreadsheet baru.
