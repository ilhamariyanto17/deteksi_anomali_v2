<?php

use App\Http\Controllers\Api\Admin\KantahManajemenController;
use App\Http\Controllers\Api\Admin\UserManajemenController;
use App\Http\Controllers\Api\AnalitikController;
use App\Http\Controllers\Api\AnomaliController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\BerandaController;
use App\Http\Controllers\Api\EksporController;
use App\Http\Controllers\Api\ImporShpController;
use App\Http\Controllers\Api\LaporanController;
use App\Http\Controllers\Api\MonitoringController;
use App\Http\Controllers\Api\PemeriksaanController;
use App\Http\Controllers\Api\PerbandinganDataLamaController;
use App\Http\Controllers\Api\PerbaikanController;
use App\Http\Controllers\Api\PengaturanController;
use App\Http\Controllers\Api\ParadigmaCleansingController;
use App\Http\Controllers\Api\ParadigmaProxyController;
use App\Http\Controllers\Api\PetaController;
use App\Http\Controllers\Api\PenilaianKantahController;
use App\Http\Controllers\Api\BatasAdministrasiController;
use App\Http\Controllers\Api\BidangController;
use App\Http\Controllers\Api\TemuanTambahanController;
use App\Http\Controllers\Api\SamplingController;
use App\Http\Controllers\Api\SeedTersimpanController;
use App\Http\Controllers\Api\SurveiLapanganController;
use App\Http\Controllers\Api\PublikController;
use App\Http\Controllers\Api\WilayahAdministratifController;
use App\Http\Controllers\Api\ValidatorController;
use App\Http\Controllers\Api\OrtofotoController;
use App\Http\Controllers\Api\ValidasiArcgisRiwayatController;
use App\Http\Controllers\Api\WilayahController;
use App\Http\Controllers\ValidasiAnomaliController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| API Routes - GeoDashboard Anomali Bidang Tanah (ATR/BPN)
|--------------------------------------------------------------------------
| Semua route mengembalikan JSON dan dikonsumsi oleh frontend React.
*/

// Autentikasi — token Bearer (Sanctum), bukan cookie/session.
/*
| Akses halaman HASIL (rekap, ekspor, lihat konfigurasi sampel) Survei Lapangan &
| Penilaian Ahli Kantah: terbuka untuk SEMUA user type=validator. Admin (role=admin)
| selalu lolos otomatis; user type=validator juga boleh MENYIMPAN konfigurasi sampel
| (membuat batch). Tidak ada lagi peran "penilai" terpisah: setiap validator adalah penilai.
*/
$aksesHasil = ['user.type:validator'];

/*
| Akses PROSES (antrian, buka klaim/titik, simpan penilaian): semua validator adalah
| penilai; tiap validator hanya MENGUBAH baris/titik miliknya sendiri (dicek di service).
| Admin = superuser.
*/
$aksesKerjaKantah = ['user.type:validator'];
$aksesKerjaLapangan = ['user.type:validator'];

Route::post('/login', [AuthController::class, 'login']);
Route::middleware('auth:sanctum')->group(function () {
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::get('/me', [AuthController::class, 'me']);
});

Route::get('/wilayah', [WilayahController::class, 'index']);

// 0b. Referensi wilayah administratif nasional (Provinsi -> Kab/Kota -> Kecamatan -> Desa)
Route::get('/wilayah-nasional/provinsi', [WilayahAdministratifController::class, 'provinsi']);
Route::get('/wilayah-nasional/provinsi/{provinsi}/kabupaten-kota', [WilayahAdministratifController::class, 'kabupatenKota']);
Route::get('/wilayah-nasional/kabupaten-kota/{kabupatenKota}/kecamatan', [WilayahAdministratifController::class, 'kecamatan']);
Route::get('/wilayah-nasional/kecamatan/{kecamatan}/desa', [WilayahAdministratifController::class, 'desa']);

// 0. Halaman Publik / Landing Page (peta sebaran kantor BPN se-Indonesia)
Route::get('/publik/provinsi', [PublikController::class, 'provinsi']);
Route::get('/publik/kantor', [PublikController::class, 'kantor']);
Route::get('/publik/kantor/{id}', [PublikController::class, 'kantorShow']);
Route::get('/publik/ringkasan', [PublikController::class, 'ringkasan']);

// 0b. Peta Sebaran Kantor Pertanahan (Perkantah) BPN — data ASLI per kantah
// (jumlah project, bidang tanah, & anomali), dipakai Beranda publik (lihat
// components/public/PetaSebaranKantah.jsx). Beda dari /publik/provinsi &
// /publik/kantor di atas yang masih mock (tabel provinsis/kantor_bpns lama).
Route::get('/publik/sebaran-kantah', [PublikController::class, 'sebaranKantah']);
Route::get('/publik/ringkasan-bidang', [PublikController::class, 'ringkasanBidang']);
// Peta Beranda publik: jumlah bidang tanah per Provinsi / Kab-Kota / Desa mengikuti
// level zoom (lihat components/public/PetaSebaranWilayah.jsx) + kotak pencarian wilayah.
Route::get('/publik/sebaran-wilayah', [PublikController::class, 'sebaranWilayah']);
Route::get('/publik/cari-wilayah', [PublikController::class, 'cariWilayah']);
Route::get('/publik/project-terbaru', [PublikController::class, 'projectTerbaru']);
Route::get('/publik/project-markers', [PublikController::class, 'projectMarkers']);
// Overall Accuracy per kantah (dropdown "Sistematis/Non-Sistematis" & kartu
// akurasi di bawah peta Beranda publik, dimunculkan saat kantah diklik).
Route::get('/publik/akurasi-kantah', [PublikController::class, 'akurasiKantah']);

// 1. Beranda (Dashboard Eksekutif) — WAJIB login: ringkasannya dihitung dari
// data ASLI (shp_features/shp_datasets) dan ikut isolasi per kantah, sama
// seperti /peta/* (lihat BerandaController).
Route::middleware('auth:sanctum')->group(function () {
    Route::get('/beranda', [BerandaController::class, 'index']);
});

/*
|--------------------------------------------------------------------------
| Rute admin yang WAJIB login (auth:sanctum) — di sinilah isolasi data per
| kantah diterapkan: user role "kantah" hanya melihat/mengelola project
| (shp_datasets) milik kantah_id miliknya sendiri; role "admin" melihat semua
| (lihat scoping di ImporShpController & PetaController).
|--------------------------------------------------------------------------
*/
Route::middleware('auth:sanctum')->group(function () {
    // 2. Peta (WebGIS) — rendering massal bidang tanah dilakukan GeoServer (WMS),
    // endpoint di bawah ini hanya melayani atribut/tabel, extent, & fallback fitur satuan.
    Route::get('/peta/bidang', [PetaController::class, 'bidang']);
    Route::get('/peta/bidang-extent', [PetaController::class, 'extent']);
    Route::get('/peta/bidang-satuan', [PetaController::class, 'fiturSatuan']);
    Route::get('/peta/bidang-tingkat', [PetaController::class, 'tingkatBidang']);
    Route::get('/peta/ringkasan-project', [PetaController::class, 'ringkasanProject']);
    Route::get('/peta/layers', [PetaController::class, 'layers']);
    Route::get('/peta/bidang/{nib}', [PetaController::class, 'show']);

    // 2b. Impor SHP (kategori/dataset = "project", mis. cimahi_a, padasuka_a)
    Route::get('/impor/dataset', [ImporShpController::class, 'index']);
    Route::post('/impor/dataset/upload', [ImporShpController::class, 'store']);
    Route::get('/impor/dataset/{kode}', [ImporShpController::class, 'show']);
    Route::get('/impor/dataset/{kode}/titik', [ImporShpController::class, 'titik']);
    Route::get('/impor/dataset/{kode}/titik/{titik}/persil', [ImporShpController::class, 'persilTitik'])->whereNumber('titik');
    Route::get('/impor/persil', [ImporShpController::class, 'persilByIds']);
    Route::get('/impor/titik/{titik}/persil', [ImporShpController::class, 'persilTitikLangsung'])->whereNumber('titik');
    Route::get('/impor/dataset/{kode}/vektor', [ImporShpController::class, 'vektor']);
    Route::delete('/impor/dataset', [ImporShpController::class, 'destroyBanyak']);
    Route::delete('/impor/dataset/{kode}/titik', [ImporShpController::class, 'hapusTitik']);
    Route::delete('/impor/dataset/{kode}/vektor', [ImporShpController::class, 'hapusVektor']);
    Route::delete('/impor/dataset/{kode}', [ImporShpController::class, 'destroy']);
    // Unduh SHP satu jenis data (bidang|titik) satu project, langsung dari GeoServer.
    Route::get('/impor/dataset/{kode}/unduh/{jenis}', [ImporShpController::class, 'unduhDataset'])->whereIn('jenis', ['bidang', 'titik']);
    Route::get('/impor/upload/{upload}/download', [ImporShpController::class, 'download']);
    Route::post('/impor/bersihkan-temp', [ImporShpController::class, 'bersihkanTemp']);

    // 2b-2. Perbandingan Sebelum vs Sesudah Cleansing — pilih project; data sebelum cleansing diambil dari SHP project
    // (shp_features) atau SHP unggahan bila belum ada, lalu dibandingkan dengan data cleansing (shp_persil_cleansing).
    // Kedua tabel tidak diubah (lihat PerbandinganDataLamaController). Isolasi per kantah.
    Route::prefix('pembanding')->group(function () {
        Route::get('/project', [PerbandinganDataLamaController::class, 'project']);
        Route::get('/riwayat', [PerbandinganDataLamaController::class, 'riwayat']); // harus SEBELUM /{token}
        Route::post('/dari-project', [PerbandinganDataLamaController::class, 'dariProject']); // data sebelum cleansing = SHP project (tanpa unggah)
        Route::post('/upload', [PerbandinganDataLamaController::class, 'upload']);
        Route::get('/{token}', [PerbandinganDataLamaController::class, 'show']);
        Route::post('/{token}/bandingkan', [PerbandinganDataLamaController::class, 'bandingkan']);
        Route::get('/{token}/bidang', [PerbandinganDataLamaController::class, 'bidang']);
        Route::get('/{token}/peta', [PerbandinganDataLamaController::class, 'peta']);
        Route::get('/{token}/id-peta', [PerbandinganDataLamaController::class, 'idPeta']);
        Route::delete('/{token}', [PerbandinganDataLamaController::class, 'destroy']);
    });

    // 2c. Validator — cocokkan & validasi anomali bidang antar dua project (checker vs validator)
    // Hanya boleh diakses user dengan type=validator atau role=admin (lihat
    // EnsureUserType::handle — admin selalu diloloskan otomatis).
    Route::middleware('user.type:validator')->group(function () {
        Route::get('/validator/dataset', [ValidatorController::class, 'index']);
        Route::get('/validator/bandingkan', [ValidatorController::class, 'bandingkan']);
        // Validasi dengan hasil ArcGIS: daftar project & tabel persil project sebagai berkas (1) (dicocokkan di browser).
        Route::get('/validator/arcgis/dataset', [ValidatorController::class, 'arcgisDataset']);
        Route::get('/validator/arcgis/sistem', [ValidatorController::class, 'arcgisSistem']);
        // Baca atribut GeoPackage (.gpkg) yang diunggah (berkas sebelum cleansing / hasil ArcGIS); tidak disimpan.
        Route::post('/validator/arcgis/baca-gpkg', [ValidatorController::class, 'arcgisBacaGpkg']);
        // Riwayat Validasi ArcGIS: simpan hasil perbandingan (snapshot), daftar, buka lagi, hapus.
        Route::get('/validator/arcgis/riwayat', [ValidasiArcgisRiwayatController::class, 'index']);
        Route::post('/validator/arcgis/riwayat', [ValidasiArcgisRiwayatController::class, 'store']);
        Route::get('/validator/arcgis/riwayat/{riwayat}', [ValidasiArcgisRiwayatController::class, 'show']);
        Route::get('/validator/arcgis/riwayat/{riwayat}/data', [ValidasiArcgisRiwayatController::class, 'data']);
        Route::delete('/validator/arcgis/riwayat/{riwayat}', [ValidasiArcgisRiwayatController::class, 'destroy']);
        // Confusion matrix "4. Hasil Analitik Validasi" — WAJIB dihitung oleh
        // layanan Python paradigma-api (lihat ValidatorController::analitik() &
        // ValidasiAnomaliService::hitungAnalitikValidator()), bukan lagi di
        // browser. Kalau paradigma-api tidak menyala, endpoint ini gagal (503).
        // Setiap kali berhasil dihitung, hasilnya juga direkap otomatis ke
        // tabel validasi_riwayats (lihat ValidatorController::simpanRiwayat()).
        Route::get('/validator/analitik', [ValidatorController::class, 'analitik']);
        // "Riwayat Validasi" — daftar & detail hasil validasi yang sudah
        // pernah dijalankan, diisolasi per kantah sama seperti dataset di atas.
        Route::get('/validator/riwayat', [ValidatorController::class, 'riwayat']);
        Route::get('/validator/riwayat/{riwayat}', [ValidatorController::class, 'riwayatShow']);
        // Hapus satu baris riwayat validasi (tombol hapus di modal "Riwayat
        // Validasi") — lihat ValidatorController::riwayatDestroy().
        // Route::delete('/validator/riwayat/{riwayat}', [ValidatorController::class, 'riwayatDestroy']);
        Route::delete('/validator/riwayat/{riwayat}', [ValidatorController::class, 'riwayatDestroy']);
    });
});

// 3. Anomali (Explorer)
Route::get('/anomali', [AnomaliController::class, 'index']);
Route::get('/anomali/stats', [AnomaliController::class, 'stats']);
Route::get('/anomali/{nib}', [AnomaliController::class, 'show']);

// 4. Pemeriksaan (Validasi)
Route::get('/pemeriksaan', [PemeriksaanController::class, 'queue']);
Route::get('/pemeriksaan/{nib}', [PemeriksaanController::class, 'show']);
Route::post('/pemeriksaan/{nib}', [PemeriksaanController::class, 'store']);

// 5. Perbaikan (Editor Geometri)
Route::get('/perbaikan/{nib}', [PerbaikanController::class, 'show']);
Route::post('/perbaikan/{nib}', [PerbaikanController::class, 'store']);
Route::get('/perbaikan/{nib}/riwayat', [PerbaikanController::class, 'riwayat']);

// 6. Monitoring (Progres Pekerjaan)
Route::get('/monitoring', [MonitoringController::class, 'index']);

// 7. Laporan
Route::get('/laporan/jenis', [LaporanController::class, 'jenis']);
Route::post('/laporan/generate', [LaporanController::class, 'generate']);

// 8. Analitik
Route::get('/analitik/heatmap', [AnalitikController::class, 'heatmap']);
Route::get('/analitik/korelasi', [AnalitikController::class, 'korelasi']);
Route::get('/analitik/klaster', [AnalitikController::class, 'klaster']);
Route::get('/analitik/prediksi', [AnalitikController::class, 'prediksi']);
Route::get('/analitik/temporal', [AnalitikController::class, 'temporal']);

/*
|--------------------------------------------------------------------------
| 9b. Manajemen Kantah & Manajemen Pengguna — menu BARU khusus admin.
| Dibatasi middleware `admin.only` (role harus admin, lihat EnsureAdmin),
| terpisah dari `user.type` yang mengatur menu berdasarkan `type` biasa,
| karena dua modul ini mengelola data GLOBAL (siapa boleh login & kantah
| mana yang terdaftar), bukan sekadar alur kerja per `type`.
|--------------------------------------------------------------------------
*/
Route::middleware(['auth:sanctum', 'admin.only'])->prefix('admin')->group(function () {
    Route::get('/kantah', [KantahManajemenController::class, 'index']);
    Route::post('/kantah', [KantahManajemenController::class, 'store']);
    Route::get('/kantah/{kantah}', [KantahManajemenController::class, 'show']);
    Route::put('/kantah/{kantah}', [KantahManajemenController::class, 'update']);
    Route::delete('/kantah/{kantah}', [KantahManajemenController::class, 'destroy']);

    Route::get('/users', [UserManajemenController::class, 'index']);
    Route::post('/users', [UserManajemenController::class, 'store']);
    Route::get('/users/{user}', [UserManajemenController::class, 'show']);
    Route::put('/users/{user}', [UserManajemenController::class, 'update']);
    Route::delete('/users/{user}', [UserManajemenController::class, 'destroy']);
});

// 9. Pengaturan (Admin)
Route::get('/pengaturan/jenis-anomali', [PengaturanController::class, 'index']);
Route::put('/pengaturan/jenis-anomali/{id}', [PengaturanController::class, 'update']);
Route::post('/pengaturan/jenis-anomali', [PengaturanController::class, 'store']);
Route::get('/pengaturan/threshold', [PengaturanController::class, 'threshold']);
Route::put('/pengaturan/threshold', [PengaturanController::class, 'updateThreshold']);
Route::get('/pengaturan/pengguna', [PengaturanController::class, 'pengguna']);
Route::get('/pengaturan/hak-akses', [PengaturanController::class, 'hakAkses']);
Route::get('/pengaturan/basemap', [PengaturanController::class, 'basemap']);
Route::get('/pengaturan/integrasi', [PengaturanController::class, 'integrasi']);

/*
|--------------------------------------------------------------------------
| 10. Validasi Anomali (Opsi A: Shapefile vs Shapefile, Opsi B: Survei
| Lapangan) — Laravel di sini hanya mengurus upload, autentikasi, & simpan
| hasil ke DB; seluruh spatial join/statistik (confusion matrix, stratified
| sampling, Wilson CI) dikerjakan oleh paradigma-api (FastAPI) lewat
| App\Services\ValidasiAnomaliService (lihat config/services.php ->
| 'paradigma'). WAJIB login, sama seperti modul Impor SHP &
| Validator lain di atas.
|--------------------------------------------------------------------------
*/
Route::prefix('validasi')->middleware('auth:sanctum')->group(function () {
    Route::post('/inspect', [ValidasiAnomaliController::class, 'inspect']);
    Route::post('/shapefile', [ValidasiAnomaliController::class, 'analyzeShapefile']);
    Route::post('/lapangan', [ValidasiAnomaliController::class, 'analyzeLapangan']);
    Route::get('/', [ValidasiAnomaliController::class, 'index']);
    Route::get('/{session}', [ValidasiAnomaliController::class, 'show']);
});

/*
|--------------------------------------------------------------------------
| 11. Konfigurasi Sampel — Penilaian Ahli Kantah & Survei Lapangan
| (langkah 2 kedua modul). Lihat SamplingController. Semua validator hanya boleh
| MELIHAT dan MEMBUAT/menyimpan batch (admin & user type=validator).
|--------------------------------------------------------------------------
*/
Route::prefix('sampling')->middleware('auth:sanctum')->group(function () use ($aksesHasil) {
    Route::get('/', [SamplingController::class, 'index'])->middleware($aksesHasil);
    // Admin (selalu lolos) dan semua user type=validator boleh membuat/menyimpan batch.
    Route::post('/', [SamplingController::class, 'store'])->middleware($aksesHasil);
});

// Layer Batas Administrasi di peta Kantah & Lapangan (A.6): data wilayah, terbuka bagi validator/admin.
Route::get('batas-administrasi', [BatasAdministrasiController::class, 'index'])->middleware(array_merge(['auth:sanctum'], $aksesKerjaKantah));

// Daftar layer ortofoto per desa (GeoServer) untuk peta Penilaian Kantah: hanya konfigurasi, tanpa data penilaian.
Route::get('ortofoto', [OrtofotoController::class, 'index'])->middleware(array_merge(['auth:sanctum'], $aksesKerjaKantah));

// Atribut bidang + anomali terdeteksi per NIB untuk kartu "Bidang tetangga" (A.5): hanya-baca.
Route::get('bidang/{nib}', [BidangController::class, 'show'])->middleware(array_merge(['auth:sanctum'], $aksesKerjaKantah));

// Seed/Job tersimpan (spesifikasi v0.5, A.7): daftar, pratinjau, muat, duplikasi. Validator & admin saja.
Route::prefix('sampel/seed')->middleware('auth:sanctum')->group(function () use ($aksesHasil) {
    Route::get('/', [SeedTersimpanController::class, 'index'])->middleware($aksesHasil);
    Route::get('{id}', [SeedTersimpanController::class, 'show'])->middleware($aksesHasil);
    Route::get('{id}/data', [SeedTersimpanController::class, 'data'])->middleware($aksesHasil);
    Route::post('{id}/muat', [SeedTersimpanController::class, 'muat'])->middleware($aksesHasil);
    Route::post('{id}/duplikasi', [SeedTersimpanController::class, 'duplikasi'])->middleware($aksesHasil);
    Route::delete('{id}', [SeedTersimpanController::class, 'destroy'])->middleware($aksesHasil);
});

/*
|--------------------------------------------------------------------------
| 12. Penilaian Ahli Kantah (Bagian A spesifikasi). Aturan buta ada di
| PenilaianKantahService.
| Mengubah data (mulai/batal/nilai) hanya untuk validator PEMILIK klaim dan admin
| (superuser); validator hanya melihat bila bukan pemilik (ditolak 404 oleh pengecekan kepemilikan).
|--------------------------------------------------------------------------
*/
Route::prefix('penilaian')->middleware('auth:sanctum')->group(function () use ($aksesHasil, $aksesKerjaKantah) {
    Route::middleware($aksesKerjaKantah)->group(function () {
        Route::get('antrian', [PenilaianKantahController::class, 'antrian']);
        Route::get('antrian/progres', [PenilaianKantahController::class, 'progres']);
        Route::get('antrian/berikutnya', [PenilaianKantahController::class, 'berikutnya']);
        Route::get('klaim/{kode}', [PenilaianKantahController::class, 'show']);
        Route::get('temuan-tambahan', [TemuanTambahanController::class, 'index']);
        Route::post('temuan-tambahan', [TemuanTambahanController::class, 'store']);
        Route::post('temuan-tambahan/{id}/usulkan-lapangan', [TemuanTambahanController::class, 'usulkan']);
    });
    Route::middleware($aksesKerjaKantah)->group(function () {
        Route::post('klaim/{kode}/mulai', [PenilaianKantahController::class, 'mulai']);
        Route::post('klaim/{kode}/batal', [PenilaianKantahController::class, 'batal']);
        Route::post('klaim/{kode}/nilai', [PenilaianKantahController::class, 'nilai']);
    });
    Route::get('rekap', [PenilaianKantahController::class, 'rekap'])->middleware($aksesHasil);
    // Persetujuan usulan titik lapangan (A.5): hanya validator & admin.
    Route::post('temuan-tambahan/{id}/keputusan-usulan', [TemuanTambahanController::class, 'keputusanUsulan'])->middleware($aksesHasil);
});

/*
|--------------------------------------------------------------------------
| 13. Survei Lapangan (Bagian B spesifikasi, modifikasi). Aturan buta ada di
| SurveiLapanganService; `sumber`
| (kontrol) tidak pernah dikirim ke antrian/detail. Mengubah data hanya untuk
| validator PEMILIK titik dan admin (superuser); validator hanya melihat.
|--------------------------------------------------------------------------
*/
Route::prefix('lapangan')->middleware('auth:sanctum')->group(function () use ($aksesHasil, $aksesKerjaLapangan) {
    Route::middleware($aksesKerjaLapangan)->group(function () {
        Route::get('antrian', [SurveiLapanganController::class, 'antrian']);
        Route::get('antrian/progres', [SurveiLapanganController::class, 'progres']);
        Route::get('titik', [SurveiLapanganController::class, 'titik']);
        Route::get('titik/{id}', [SurveiLapanganController::class, 'show']);
    });
    Route::middleware($aksesKerjaLapangan)->group(function () {
        Route::post('titik/{id}/mulai', [SurveiLapanganController::class, 'mulai']);
        Route::post('titik/{id}/batal', [SurveiLapanganController::class, 'batal']);
        Route::post('titik/{id}', [SurveiLapanganController::class, 'simpan']);
    });
    Route::get('rekap', [SurveiLapanganController::class, 'rekap'])->middleware($aksesHasil);
});

/*
|--------------------------------------------------------------------------
| 14. Ekspor hasil penilaian (CSV / GeoPackage). Memuat penanda kontrol, ganda,
| dan sumber sampel, sehingga hanya validator dan admin.
|--------------------------------------------------------------------------
*/
Route::get('ekspor', [EksporController::class, 'index'])->middleware(array_merge(['auth:sanctum'], $aksesHasil));

/*
|--------------------------------------------------------------------------
| 15. PARADIGM-A — Gate 0, deteksi anomali, grid akurasi foto (layanan FastAPI + QGIS)
|--------------------------------------------------------------------------
| Hanya untuk user type=operator (admin selalu lolos lewat user.type). Semua permintaan
| diteruskan apa adanya ke FastAPI oleh ParadigmaProxyController; browser tidak pernah
| menghubungi FastAPI langsung. Pembatasan per kantah diatur di App\Support\ParadigmaAkses.
*/
Route::middleware(['auth:sanctum', 'user.type:operator'])->group(function () {
    // Pilihan kantah untuk form project (data milik Laravel, bukan FastAPI).
    Route::get('paradigma-kantah', [ParadigmaProxyController::class, 'daftarKantah']);

    // Data Cleansing: simpan hasil job PARADIGM-A ke project (jalur checker / shp_features saja).
    // Project tujuan ditentukan otomatis dari kecamatan/kelurahan di layer persil.
    Route::post('paradigma-cleansing/periksa', [ParadigmaCleansingController::class, 'periksa']);
    Route::post('paradigma-cleansing/simpan', [ParadigmaCleansingController::class, 'simpan']);
    Route::post('paradigma-cleansing/batal', [ParadigmaCleansingController::class, 'batal']);

    Route::match(['get', 'post', 'put', 'patch', 'delete'], 'paradigma/{path}', [ParadigmaProxyController::class, 'teruskan'])
        ->where('path', '.*');
});