<?php

namespace App\Support;

use App\Models\ShpDataset;
use App\Models\ShpFeature;
use App\Models\ShpFeaturePembanding;
use App\Models\ShpFeatureValidasi;
use App\Models\ShpPersilCleansing;
use App\Models\ShpTitik;
use App\Models\ShpUpload;
use App\Models\ShpVektor;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use RuntimeException;
use Shapefile\Shapefile;
use Shapefile\ShapefileReader;
use ZipArchive;

/**
 * Menangani satu siklus upload SHP:
 *  1. Menyimpan file .zip ASLI ke storage (agar bisa didownload ulang).
 *  2. Mengekstrak zip ke folder sementara & mencari file .shp/.dbf/.shx/.prj.
 *  3. Membaca setiap fitur dengan pustaka gasparesganga/php-shapefile
 *     (composer require gasparesganga/php-shapefile) lalu memetakan atribut
 *     KKP/BPN (KODEWILAYA, KECAMATAN, LUASTERTUL, LUASPETA, dst) ke kolom
 *     tabel shp_features.
 *  4. Menjalankan deteksi anomali sederhana (selisih luas tertulis vs peta)
 *     dan menyimpan hasilnya per baris.
 *  5. Memperbarui ringkasan pada shp_datasets & shp_uploads.
 *
 * Catatan proyeksi: jika .prj menunjukkan sistem koordinat proyeksi Transverse
 * Mercator (mis. TM-3 zone yang umum dipakai BPN, atau UTM) — bukan EPSG:4326/
 * WGS84 — koordinat otomatis ditransformasi balik ke WGS84 (lon/lat derajat)
 * lewat PrjTransformer sebelum disimpan, agar geometry cocok ditampilkan di
 * Leaflet dan center_lat/center_lng tidak overflow. Proyeksi non-Transverse-
 * Mercator (jarang dipakai untuk data SHP BPN) belum ditangani; koordinatnya
 * akan dibiarkan apa adanya.
 */
class ShpImportService
{
    private const UKURAN_CHUNK = 500;      // jumlah baris per batch insert saat streaming
    private const AMBANG_TINGGI = 10.0;   // selisih% >= ini => tinggi
    private const AMBANG_SEDANG = 5.0;    // selisih% >= ini => sedang
    private const AMBANG_RENDAH = 1.5;    // selisih% >= ini => rendah

    /**
     * `tipe_data` ('checker'|'validator', lihat User::isChecker()/isValidator())
     * -> Model Eloquent yang jadi TUJUAN INSERT baris hasil impor. Ini SATU-
     * SATUNYA titik yang menentukan bidang tanah disimpan ke shp_features
     * ATAU shp_features_validasi — bukan flag/kolom di dalam satu tabel yang
     * sama, supaya data checker & validator untuk project yang sama benar-
     * benar terpisah tabelnya (lihat migrasi create_shp_features_validasi_table).
     */
    private const MODEL_PER_TIPE_DATA = [
        'checker' => ShpFeature::class,
        'validator' => ShpFeatureValidasi::class,
        // Tujuan impor "Data Cleansing" (pilihan di halaman Impor Data) -> shp_persil_cleansing.
        // Hanya bidang (polygon); titik & vektor ditolak di proses().
        'cleansing' => ShpPersilCleansing::class,
    ];

    /**
     * Pemetaan 7 jenis anomali (sesuai tabel Manual/Otomatis) ke kolom atribut
     * SHP-nya. Kolom OVERLAPGAP berisi teks kondisi (bukan true/false) — nilai
     * apa pun selain kosong/"-"/"0"/"tidak ada" dianggap menandakan anomali.
     * Kolom lain (LUAS_SU, LU_TDK_WAJ, NON_BIDANG, BATAS_ADM, LUASSERAGA,
     * BID_TDKTEP) berisi true/false dari hasil pemeriksaan lapangan/QC BPN.
     *
     * "Otomatis" pada tabel berarti: sistem ini SELALU membaca & menandai
     * kategori tsb secara otomatis saat impor, tanpa perlu aksi tambahan.
     * "Manual" (khusus Bidang tidak tepat & Luas tidak sesuai SU) berarti:
     * kategori itu JUGA bisa dipicu oleh perhitungan otomatis sistem sendiri
     * (selisih luas tertulis vs peta), di luar nilai true/false yang sudah
     * dibawa dari SHP — makanya dua kategori itu kolom "Manual"-nya tercentang
     * sedangkan 5 lainnya murni mengikuti nilai atribut SHP apa adanya.
     */
    private const PEMETAAN_JENIS_ANOMALI = [
        'overlap_gap'        => ['kolom' => 'overlap_ga',    'label' => 'Overlap-gap',                         'tipe' => 'teks'],
        'non_bidang'         => ['kolom' => 'non_bidang',    'label' => 'Non Bidang',                          'tipe' => 'boolean'],
        'luar_adm'           => ['kolom' => 'batas_adm',     'label' => 'Di luar ADM',                         'tipe' => 'boolean'],
        'bidang_tdk_tepat'   => ['kolom' => 'bid_tdk_tepat', 'label' => 'Bidang tidak tepat',                  'tipe' => 'boolean'],
        'luas_tdk_sesuai_su' => ['kolom' => 'luas_su',       'label' => 'Luas tidak sesuai SU',                'tipe' => 'boolean'],
        'bentuk_tdk_seragam' => ['kolom' => 'luas_seragam',  'label' => 'Bentuk bidang seragam tidak sesuai',  'tipe' => 'boolean'],
        'luas_tdk_wajar'     => ['kolom' => 'lu_tdk_wajib',  'label' => 'Luas bidang tidak wajar',             'tipe' => 'boolean'],
    ];

    /**
     * Nilai teks yang dianggap "tidak ada kondisi" untuk kolom bertipe teks seperti OVERLAPGAP.
     *
     * PERBAIKAN: sebagian data SHP lapangan ternyata TIDAK mengisi OVERLAPGAP dengan teks
     * kondisi bebas (mis. "gap", "tumpang tindih"), melainkan literal string boolean
     * 'true'/'false' (kadang juga 't'/'f', 'ya'/'tidak', 'no'). Sebelumnya daftar ini
     * cuma menganggap '', '-', '0', dst sebagai "sehat" — akibatnya nilai teks 'false'
     * TIDAK dikenali sebagai "tidak ada anomali" (karena bukan salah satu string di
     * daftar ini) dan ikut dihitung anomali. Untuk file yang SELURUH barisnya memakai
     * representasi 'false' (bukan '-'/kosong), ini membuat SEMUA baris berstatus
     * 'anomali' dan status 'sehat' (non-anomali) sama sekali tidak pernah muncul di
     * hasil validasi. Representasi boolean-negatif ditambahkan di sini supaya kedua
     * gaya pengisian (teks kondisi bebas MAUPUN true/false literal) sama-sama dikenali.
     */
    private const TEKS_KOSONG_DIANGGAP_SEHAT = [
        '', '-', '0', 'tidak ada', 'tidak_ada', 'none', 'nihil', 'null',
        'false', 'f', 'no', 'tidak', 'n',
    ];

    /**
     * Field/kolom atribut (.dbf) yang WAJIB ada di file SHP polygon yang
     * diupload. Format: label_untuk_pesan_error => [daftar nama kolom yang
     * diterima] — cukup salah satu nama dari daftarnya yang ada di file
     * (dicocokkan case-insensitive, sama seperti ambilNilai() di bawah).
     *
     * WAJIB: ID, KODEWILAYAH, KECAMATAN, KELURAHAN, NIB.
     * 7 kolom ANOMALI (OVERLAPGAP, NON_BIDANG, BATAS_ADM, BIDTDKTEPA, LUAS_SU,
     * LUASSERAGA, LU_TDK_WAJ) TIDAK wajib — kalau tidak ada di file, nilainya
     * disimpan kosong (null) dan dianggap "tidak ada anomali" untuk jenis itu.
     * Nama kolom di .dbf dibatasi maksimal 10 karakter oleh formatnya.
     *
     *   ID                | KODEWILAYA | KECAMATAN | KELURAHAN | NIB
     *   ----------------- | ---------- | --------- | --------- | -----------
     *   1ECFA65FE5480...  | 3277011002 | Cimahi    | Baros     | 12.34.5.6..
     *
     *   (ID wajib terisi & unik — dipakai LANGSUNG sebagai primary key baris
     *   di database, lihat ShpFeature::$incrementing & bacaDanSimpan())
     *
     * Kolom anomali (opsional): OVERLAPGAP berisi teks kondisi — "tidak ada"/
     * "-"/"0" dianggap sehat, isian lain dianggap anomali. 6 kolom lainnya
     * berisi boolean T/F, Y/N, 1/0, atau true/false — lihat
     * nilaiBoolMenandakanTrue().
     *
     * Kolom LAIN yang dikenali tapi opsional: TIPEHAK, TIPEPRODUK, TAHUN,
     * LUASTERTUL, LUASPETA, SUMBERGEOM, ALATUKUR, PENGGUNAAN, METODUKUR,
     * KETERANGAN, ACC_FOTO.
     */
    private const FIELD_WAJIB = [
        // ID: dipakai LANGSUNG sebagai primary key baris di database (lihat
        // bacaDanSimpan() & ShpFeature::$incrementing) — bukan cuma disimpan
        // sebagai atribut biasa, makanya wajib ada & wajib unik.
        'ID' => ['ID'],
        'KODEWILAYAH (kode wilayah)' => ['KODEWILAYA', 'KODEWILAYAH'],
        'KECAMATAN' => ['KECAMATAN'],
        'KELURAHAN' => ['KELURAHAN'],
        'NIB' => ['NIB'],
    ];

    /**
     * Field WAJIB untuk file bertipe POINT (data pendukung, mis. titik
     * overlap/gap). Format sama dengan FIELD_WAJIB. Kolom lain yang dikenali
     * tapi opsional: ID_BLOK, ID_PERSIL_, ID_PERSIL_1, LUAS, PERBAIKAN.
     * Kolom di luar itu tetap disimpan apa adanya di kolom JSON atribut_lain.
     *
     * Catatan: format DBF membatasi nama kolom maks. 10 karakter, jadi
     * "ID_PERSIL_1" dan "ID_PERSIL_2" yang panjang otomatis terpotong menjadi
     * "ID_PERSIL_" dan "ID_PERSIL_1" — keduanya dipetakan di bacaDanSimpanTitik().
     */
    private const FIELD_WAJIB_TITIK = [
        'ANOMALI_ID' => ['ANOMALI_ID'],
        'JENIS (overlap/gap)' => ['JENIS'],
    ];

    /** Nama kolom DBF (huruf besar) yang sudah dipetakan ke kolom tabel shp_titik. */
    private const KOLOM_TITIK_DIKENAL = [
        'ANOMALI_ID', 'ID_BLOK', 'ID_PERSIL_', 'ID_PERSIL1', 'ID_PERSI_1', 'ID_PERSIL_1', 'ID_PERSIL2', 'ID_PERSIL_2',
        'JENIS', 'LUAS', 'PERBAIKAN',
    ];

    /**
     * Menemukan atau membuat dataset (kategori) berdasarkan kode, mis. "cimahi_a".
     */
    public function temukanAtauBuatDataset(string $kode, ?string $nama = null, ?string $wilayah = null, ?int $kantahId = null): ShpDataset
    {
        $kode = Str::slug($kode, '_');

        return ShpDataset::firstOrCreate(
            ['kode' => $kode],
            ['nama' => $nama ?: Str::headline($kode), 'wilayah' => $wilayah, 'kantah_id' => $kantahId]
        );
    }

    /**
     * Memproses file zip yang diunggah untuk sebuah dataset.
     * Mengembalikan model ShpUpload yang sudah selesai diproses.
     *
     * @param  string  $tipeData  'checker' (default, -> shp_features),
     *                            'validator' (-> shp_features_validasi) atau
     *                            'cleansing' (-> shp_persil_cleansing untuk polygon; titik/vektor di shp_titik/shp_vektor dengan tipe_data 'cleansing').
     *                            Lihat MODEL_PER_TIPE_DATA & User::isValidator().
     */
    public function proses(ShpDataset $dataset, UploadedFile $zipFile, ?string $diunggahOleh = null, string $tipeData = 'checker'): ShpUpload
    {
        $modelClass = self::MODEL_PER_TIPE_DATA[$tipeData] ?? ShpFeature::class;

        // Jaring pengaman: file 500MB+ butuh waktu & memori lebih dari default PHP.
        // Ini TIDAK menggantikan pengaturan upload_max_filesize/post_max_size di
        // php.ini (itu diperiksa PHP SEBELUM baris ini sempat dieksekusi, jadi tetap
        // wajib dinaikkan di sana) — ini hanya menjaga proses baca+insert setelah
        // file diterima agar tidak terhenti oleh max_execution_time/memory_limit.
        @set_time_limit(0);
        $memoryLimit = (int) ini_get('memory_limit');
        if ($memoryLimit > 0 && $memoryLimit < 1024) {
            @ini_set('memory_limit', '1024M');
        }

        $folderTemp = null;

        // Jaring pengaman TAMBAHAN di luar try/finally biasa: kalau proses mati
        // karena fatal error murni (mis. "Allowed memory size exhausted" saat
        // membaca file SHP/DBF berukuran ratusan MB), PHP MELEWATI blok finally
        // di bawah tapi tetap menjalankan shutdown function terdaftar ini —
        // jadi folder ekstraksi sementara (bisa ratusan MB) tidak tertinggal
        // menumpuk di storage/app/tmp. (Ini tidak menolong kalau prosesnya
        // di-SIGKILL langsung oleh OS/timeout worker; untuk itu jalankan
        // `php artisan shp:bersihkan-temp` terjadwal, lihat routes/console.php.)
        register_shutdown_function(function () use (&$folderTemp) {
            if ($folderTemp && File::isDirectory($folderTemp)) {
                File::deleteDirectory($folderTemp);
            }
        });

        try {
            // PENTING (ketentuan "jangan simpan SHP & jangan tambah data kalau
            // belum berhasil"): diekstrak LANGSUNG dari file upload sementara
            // milik PHP ($zipFile->getRealPath()), BUKAN dari salinan yang
            // sudah dipindah ke storage permanen. Zip ASLI baru disalin ke
            // storage permanen di bawah, SETELAH seluruh validasi & seluruh
            // baris berhasil dibaca+disimpan — jadi kalau proses gagal di
            // titik mana pun, tidak ada file zip maupun baris shp_uploads/
            // shp_features yang tertinggal sama sekali.
            [$shpPath, $folderTemp] = $this->siapkanBerkasKeTemp($zipFile);

            // (2) & (3): tipe geometri dicek dari header .shp SEBELUM baris data
            // apa pun dibaca. Polygon/MultiPolygon 2D = bidang tanah (alur
            // lama, validasi ketat BPN); Point 2D = data pendukung (mis. titik
            // overlap/gap, tabel shp_titik). Tipe lain & semua varian Z/3D
            // ditolak seketika.
            $jenisGeometri = $this->tentukanJenisGeometri($shpPath);

            if ($jenisGeometri === 'polygon') {
                // (Tambahan) field/kolom atribut wajib (lihat FIELD_WAJIB) harus
                // ada di .dbf SEBELUM baris data apa pun dibaca — supaya file
                // dengan nama kolom salah/typo/tidak diekspor ditolak seketika
                // dengan pesan yang jelas, bukan tersimpan dengan nilai kosong
                // (null) secara diam-diam lewat ambilNilai().
                $this->validasiFieldWajib($shpPath);

                // (4): kombinasi kecamatan+kelurahan di file ini belum pernah
                // tersimpan SAMA SEKALI di tabel tujuan (shp_features untuk
                // checker, shp_features_validasi untuk validator) — dicek dari
                // isi atribut SEBELUM baris data apa pun disimpan. Dicek di
                // SELURUH project (termasuk project yang sama ini sendiri),
                // BUKAN cuma project lain — sekali kelurahan itu tersimpan lewat
                // jalur checker/validator ini, tidak bisa dipublish/diupload
                // ulang lewat jalur yang sama, di project mana pun, supaya tidak
                // duplikat. Jalur checker & validator dicek TERPISAH (tabel
                // beda) karena keduanya memang boleh sama-sama punya kelurahan
                // yang sama (dua "salinan" independen untuk keperluan berbeda).
                $this->validasiKecamatanKelurahanBelumAda($shpPath, $modelClass);

                // (Diubah) kolom ID dari SHP TIDAK lagi dipakai langsung sebagai
                // primary key & TIDAK lagi harus unik: persil ber-ID kembar
                // ikut disimpan (dan ditandai anomali di tahap berikutnya).
                // Di sini hanya ID kosong yang ditolak, dan ID internal (PK)
                // setiap baris direncanakan lebih dulu supaya unik.
                $this->siapkanIdFitur($shpPath, $modelClass);
            } elseif ($jenisGeometri === 'point') {
                // Titik pendukung: project harus sudah punya data bidang (polygon)
                // di jalur yang sama, kolom wajibnya lengkap, dan ANOMALI_ID
                // terisi & tidak dobel.
                $this->pastikanBidangSudahAda($dataset, $modelClass);
                $this->validasiFieldWajibTitik($shpPath);
                $this->validasiAnomaliIdTitik($shpPath, $dataset, $tipeData);
            } else {
                // Vektor pendukung (line): sama seperti titik — project harus sudah
                // punya bidang, kolom wajib (VP_ID) ada, dan VP_ID terisi & tidak
                // boleh sama (dalam file maupun terhadap yang sudah tersimpan).
                $this->pastikanBidangSudahAda($dataset, $modelClass);
                $this->validasiFieldWajibVektor($shpPath);
                $this->validasiVipIdVektor($shpPath, $dataset, $tipeData);
            }

            // LOLOS SEMUA VALIDASI. File zip ASLI SENGAJA TIDAK disimpan ke storage
            // (storage server terbatas) — path_zip dibiarkan null. Saat diunduh,
            // shapefile disusun ulang langsung dari GeoServer (lihat
            // ImporShpController::unduhDariGeoServer()).
            $pathZip = null;

            try {
                $upload = DB::transaction(function () use ($dataset, $pathZip, $zipFile, $diunggahOleh, $tipeData, $shpPath, $modelClass, $jenisGeometri) {
                    $upload = ShpUpload::create([
                        'dataset_id' => $dataset->id,
                        'tipe_data' => $tipeData,
                        'jenis_geometri' => $jenisGeometri,
                        'nama_file_asli' => $zipFile->getClientOriginalName(),
                        'path_zip' => $pathZip,
                        'ukuran_bytes' => $zipFile->getSize(),
                        'status' => 'diproses',
                        'diunggah_oleh' => $diunggahOleh,
                        'diunggah_pada' => now(),
                    ]);

                    // (1): bacaDanSimpan() meng-insert per-chunk (bukan satu
                    // insert raksasa), TAPI seluruhnya tetap berada di dalam
                    // SATU transaksi DB di sini — kalau baris ke sekian gagal
                    // (mis. geometry rusak), seluruh chunk yang SUDAH sempat
                    // ter-insert sebelumnya ikut di-rollback otomatis, bukan
                    // tertinggal sebagian saja di database.
                    if ($jenisGeometri === 'point') {
                        // Titik pendukung: jumlah_fitur = jumlah titik, jumlah_anomali = 0
                        // (titik bukan bidang, tidak ikut hitungan anomali bidang).
                        [$jumlahFitur, $jumlahAnomali] = $this->bacaDanSimpanTitik($shpPath, $dataset, $upload, $tipeData);
                    } elseif ($jenisGeometri === 'line') {
                        // Vektor pendukung: jumlah_fitur = jumlah garis, jumlah_anomali = 0.
                        [$jumlahFitur, $jumlahAnomali] = $this->bacaDanSimpanVektor($shpPath, $dataset, $upload, $tipeData);
                    } else {
                        [$jumlahFitur, $jumlahAnomali] = $this->bacaDanSimpan($shpPath, $dataset, $upload, $modelClass);

                        // Tandai persil kembar (per dataset): 'id_duplikat' (ID sama),
                        // 'nib_duplikat' (NIB sama) dan 'geometri_duplikat' (bentuk sama).
                        // PenandaDuplikat menandai KETIGANYA sekaligus (PenandaIdDuplikat
                        // lama hanya ID). Dijalankan SETELAH semua baris masuk karena baris
                        // dari upload sebelumnya di dataset yang sama juga bisa berubah jadi
                        // 'kembar'. Jumlah anomali upload ini dihitung ulang supaya ikut
                        // memuat ketiga jenis duplikat.
                        PenandaDuplikat::tandai((new $modelClass())->getTable(), $dataset->id);
                        $jumlahAnomali = $modelClass::where('upload_id', $upload->id)
                            ->where('status_anomali', 'anomali')
                            ->count();
                    }

                    $upload->update([
                        'status' => 'berhasil',
                        'jumlah_fitur' => $jumlahFitur,
                        'jumlah_anomali' => $jumlahAnomali,
                    ]);

                    return $upload;
                });
            } catch (\Throwable $e) {
                // Transaksi DB di atas otomatis rollback; tidak ada file zip yang perlu dibersihkan
                // karena zip asli memang tidak disimpan.
                throw $e;
            }
        } finally {
            // Folder ekstraksi sementara hanya dipakai untuk dibaca library shapefile;
            // setelah dibaca (berhasil maupun gagal) tidak perlu disimpan lagi.
            if ($folderTemp && File::isDirectory($folderTemp)) {
                File::deleteDirectory($folderTemp);
            }
        }

        // Data cleansing berdiri sendiri (tabel shp_persil_cleansing) dan tidak ikut
        // angka ringkasan project (total_fitur/total_anomali dihitung dari data standar).
        if ($tipeData !== 'cleansing') {
            $dataset->segarkanRingkasan();
        }

        // update() di atas tidak mengubah updated_at bila angka ringkasan sama dengan sebelumnya
        // (mis. data diganti dengan hasil yang jumlahnya sama). Paksa updated_at berubah supaya
        // kolom "Diperbarui" di daftar project selalu mengikuti waktu impor terakhir.
        $dataset->touch();

        // Perbarui tabel ringkasan Beranda untuk dataset ini (hanya bidang/polygon;
        // titik & vektor tidak ikut hitungan Beranda). Kegagalan di sini TIDAK
        // menggagalkan impor — datanya sudah tersimpan; cukup dicatat di log, lalu
        // bisa diperbaiki dengan `php artisan beranda:bangun-ringkasan --dataset=ID`.
        // Data cleansing punya sumber ringkasan sendiri ('cleansing' -> shp_persil_cleansing),
        // dipakai Beranda saat sumber data "Data Cleansing" dipilih.
        if ($upload->jenis_geometri === 'polygon') {
            try {
                RingkasanBeranda::hitungDataset($dataset->id, match ($tipeData) {
                    'validator' => 'validasi',
                    'cleansing' => 'cleansing',
                    default => 'checker',
                });
            } catch (\Throwable $e) {
                \Illuminate\Support\Facades\Log::warning('Ringkasan Beranda gagal diperbarui setelah impor', [
                    'dataset_id' => $dataset->id,
                    'tipe_data' => $tipeData,
                    'error' => $e->getMessage(),
                ]);
            }
        }

        return $upload->fresh();
    }

    /**
     * Impor SEMENTARA untuk menu "Perbandingan Data Lama": membaca SHP bidang
     * (polygon) dengan jalur baca yang SAMA PERSIS dengan proses() — transformasi
     * proyeksi, deteksi 7 jenis anomali, geometri PostGIS — tetapi hasilnya masuk
     * ke shp_features_pembanding (berkode $token), BUKAN ke project.
     *
     * Yang SENGAJA dilewati dibanding proses():
     *  - tidak membuat shp_uploads / tidak menyimpan zip;
     *  - tidak ada cek "kecamatan+kelurahan sudah pernah tersimpan" (data lama
     *    memang akan beririsan dengan data project);
     *  - tidak menandai persil kembar (PenandaDuplikat bekerja per dataset_id
     *    dan akan bentrok antar-token) dan tidak memperbarui ringkasan
     *    dataset/Beranda — data project tidak tersentuh sama sekali.
     *
     * Hanya SHP bidang (Polygon) yang diterima. Seluruh insert berada dalam satu
     * transaksi, jadi file yang gagal di tengah jalan tidak meninggalkan baris.
     *
     * @return array{jumlah_fitur:int, jumlah_anomali:int}
     */
    public function prosesPembanding(
        ShpDataset $dataset,
        UploadedFile $zipFile,
        string $token,
        ?int $kantahId,
        \DateTimeInterface $kedaluwarsaPada
    ): array {
        @set_time_limit(0);
        $memoryLimit = (int) ini_get('memory_limit');
        if ($memoryLimit > 0 && $memoryLimit < 1024) {
            @ini_set('memory_limit', '1024M');
        }

        $folderTemp = null;
        register_shutdown_function(function () use (&$folderTemp) {
            if ($folderTemp && File::isDirectory($folderTemp)) {
                File::deleteDirectory($folderTemp);
            }
        });

        try {
            [$shpPath, $folderTemp] = $this->siapkanBerkasKeTemp($zipFile);

            if ($this->tentukanJenisGeometri($shpPath) !== 'polygon') {
                throw new RuntimeException(
                    'Berkas pembanding harus berupa SHP bidang tanah (Polygon). Titik dan garis tidak bisa dipakai di menu ini.'
                );
            }

            $this->validasiFieldWajib($shpPath);
            $this->siapkanIdFitur($shpPath, ShpFeaturePembanding::class, false);

            return DB::transaction(function () use ($shpPath, $dataset, $token, $kantahId, $kedaluwarsaPada) {
                [$jumlahFitur, $jumlahAnomali] = $this->bacaDanSimpan(
                    $shpPath,
                    $dataset,
                    null,
                    ShpFeaturePembanding::class,
                    [
                        'token' => $token,
                        'kantah_id' => $kantahId,
                        'kedaluwarsa_pada' => $kedaluwarsaPada,
                    ]
                );

                return ['jumlah_fitur' => $jumlahFitur, 'jumlah_anomali' => $jumlahAnomali];
            });
        } finally {
            $this->rencanaIdFitur = [];
            if ($folderTemp && File::isDirectory($folderTemp)) {
                File::deleteDirectory($folderTemp);
            }
        }
    }

    /**
     * (Ketentuan #2 & #3) Menentukan jenis data dari tipe geometri header .shp
     * (getShapeType(), tanpa membaca baris data satu per satu — sangat cepat
     * dan dijalankan sebelum apa pun disimpan):
     *
     *  - Polygon (termasuk MultiPolygon, karena pada spesifikasi Shapefile
     *    MultiPolygon tetap bertipe "Polygon") -> 'polygon' = bidang tanah.
     *  - Point -> 'point' = data pendukung (tabel shp_titik).
     *  - PolyLine (garis, satu bagian maupun banyak bagian) -> 'line' = vektor
     *    pendukung (tabel shp_vektor).
     *
     * Tipe lain (MultiPoint), varian Z/3D (PolygonZ dkk.) dan varian M
     * (measure) DITOLAK — kolom geom di database didesain hanya untuk
     * Polygon 2D (shp_features), Point 2D (shp_titik) dan Line 2D (shp_vektor).
     *
     * @return string 'polygon', 'point' atau 'line'
     */
    private function tentukanJenisGeometri(string $shpPath): string
    {
        $reader = $this->bukaReader($shpPath, [
            Shapefile::OPTION_SUPPRESS_Z => true,
        ]);
        $tipeShape = $reader->getShapeType(Shapefile::FORMAT_INT);
        $labelShape = $reader->getShapeType(Shapefile::FORMAT_STR);
        $reader = null; // ShapefileReader tidak punya method close(); file ditutup otomatis saat instance di-destroy.

        if ($tipeShape === Shapefile::SHAPE_TYPE_POLYGON) {
            return 'polygon';
        }

        if ($tipeShape === Shapefile::SHAPE_TYPE_POINT) {
            return 'point';
        }

        if ($tipeShape === Shapefile::SHAPE_TYPE_POLYLINE) {
            return 'line';
        }

        $variasiZ = [
            Shapefile::SHAPE_TYPE_POINTZ,
            Shapefile::SHAPE_TYPE_POLYLINEZ,
            Shapefile::SHAPE_TYPE_POLYGONZ,
            Shapefile::SHAPE_TYPE_MULTIPOINTZ,
        ];
        if (in_array($tipeShape, $variasiZ, true)) {
            throw new RuntimeException(
                "File SHP ini bertipe {$labelShape} (mengandung nilai Z/koordinat 3D). "
                .'Sistem hanya menerima data 2D — silakan ekspor ulang tanpa nilai Z (2D saja) lalu unggah kembali.'
            );
        }

        throw new RuntimeException(
            "Tipe geometri file SHP ini adalah \"{$labelShape}\", sedangkan sistem hanya menerima "
            .'Polygon/MultiPolygon (bidang tanah), Point (titik pendukung) atau PolyLine (vektor garis).'
        );
    }

    /**
     * Data pendukung (titik) hanya boleh diunggah ke project yang SUDAH punya
     * data bidang tanah (polygon) di jalur yang sama (checker/validator).
     * Alasannya: project yang isinya hanya titik tidak akan muncul di daftar
     * "Kategori Data Tersimpan" (index() hanya menampilkan project yang punya
     * bidang), sehingga titiknya "hilang" dari pandangan user.
     */
    private function pastikanBidangSudahAda(ShpDataset $dataset, string $modelClass): void
    {
        if (! $modelClass::where('dataset_id', $dataset->id)->exists()) {
            throw new RuntimeException(
                'Project ini belum punya data bidang tanah (Polygon). Unggah dulu data bidang ke project ini, '
                .'baru unggah data pendukung (Point/Line).'
            );
        }
    }

    /**
     * Memastikan field wajib titik (lihat FIELD_WAJIB_TITIK) ada di .dbf,
     * dicek dari HEADER definisi field sebelum baris data dibaca.
     */
    private function validasiFieldWajibTitik(string $shpPath): void
    {
        $reader = $this->bukaReader($shpPath, [
            Shapefile::OPTION_SUPPRESS_Z => true,
        ]);
        $namaFieldTersedia = array_map('strtoupper', array_keys($reader->getFields()));
        $reader = null;

        $hilang = [];
        foreach (self::FIELD_WAJIB_TITIK as $label => $kandidatNama) {
            $ada = false;
            foreach ($kandidatNama as $nama) {
                if (in_array(strtoupper($nama), $namaFieldTersedia, true)) {
                    $ada = true;
                    break;
                }
            }
            if (! $ada) {
                $hilang[] = $label;
            }
        }

        if (! empty($hilang)) {
            throw new RuntimeException(
                'File SHP titik ini tidak punya kolom atribut (field) wajib berikut di .dbf: '
                .implode(', ', $hilang).'. Kolom yang dikenali: ANOMALI_ID, JENIS (wajib); '
                .'ID_BLOK, ID_PERSIL_, ID_PERSIL_1, LUAS, PERBAIKAN (opsional). '
                .'Perbaiki nama kolomnya lalu unggah kembali.'
            );
        }
    }

    /**
     * ANOMALI_ID harus terisi, tidak dobel di dalam file, dan belum pernah
     * tersimpan di project + jalur (checker/validator) yang sama.
     */
    private function validasiAnomaliIdTitik(string $shpPath, ShpDataset $dataset, string $tipeData): void
    {
        $reader = $this->bukaReader($shpPath, [
            Shapefile::OPTION_SUPPRESS_Z => true,
        ]);

        $kosong = 0;
        $ada = [];
        $dobel = [];

        while ($record = $reader->fetchRecord()) {
            if ($record->isDeleted()) {
                continue;
            }
            $id = trim((string) $this->ambilNilai($record->getDataArray(), ['ANOMALI_ID']));
            if ($id === '') {
                $kosong++;

                continue;
            }
            if (isset($ada[$id])) {
                $dobel[$id] = true;
            }
            $ada[$id] = true;
        }
        $reader = null;

        if ($kosong > 0) {
            throw new RuntimeException("Ada {$kosong} baris dengan ANOMALI_ID kosong. Setiap titik wajib punya ANOMALI_ID.");
        }
        if (! empty($dobel)) {
            $contoh = implode(', ', array_slice(array_keys($dobel), 0, 5));
            throw new RuntimeException('ANOMALI_ID dobel di dalam file ini (contoh: '.$contoh.'). ANOMALI_ID harus unik.');
        }

        $sudahAda = [];
        foreach (array_chunk(array_keys($ada), 1000) as $bagian) {
            $temu = ShpTitik::where('dataset_id', $dataset->id)
                ->where('tipe_data', $tipeData)
                ->whereIn('anomali_id', $bagian)
                ->pluck('anomali_id')
                ->all();
            $sudahAda = array_merge($sudahAda, $temu);
            if (count($sudahAda) >= 5) {
                break;
            }
        }
        if (! empty($sudahAda)) {
            $contoh = implode(', ', array_slice($sudahAda, 0, 5));
            throw new RuntimeException(
                'ANOMALI_ID berikut sudah tersimpan di project ini (contoh: '.$contoh.'). '
                .'File yang sama tidak bisa diunggah ulang.'
            );
        }
    }

    /**
     * (Tambahan) Memastikan seluruh field/kolom atribut WAJIB (lihat
     * FIELD_WAJIB) benar-benar ada di .dbf file ini — dicek dari HEADER
     * definisi field DBF (getFields(), tanpa perlu membaca satu baris data
     * pun), sama seperti tentukanJenisGeometri() dicek dari header .shp.
     *
     * Kenapa perlu: ambilNilai() hanya mencocokkan nama kolom yang ADA di
     * file lalu mengembalikan null kalau tidak ketemu — tanpa pengecekan
     * ini, file dengan kolom salah tulis (mis. "KELURHAN" bukan "KELURAHAN")
     * atau kolom yang memang tidak diekspor akan tetap LOLOS diproses dan
     * tersimpan dengan kecamatan/kelurahan/NIB/luas kosong tanpa peringatan
     * apa pun — baru ketahuan belakangan saat data sudah di tabel.
     */
    private function validasiFieldWajib(string $shpPath): void
    {
        $reader = $this->bukaReader($shpPath, [
            Shapefile::OPTION_SUPPRESS_Z => true,
        ]);
        $namaFieldTersedia = array_map('strtoupper', array_keys($reader->getFields()));
        $reader = null; // ShapefileReader tidak punya method close(); file ditutup otomatis saat instance di-destroy.

        $hilang = [];
        foreach (self::FIELD_WAJIB as $label => $kandidatNama) {
            $ada = false;
            foreach ($kandidatNama as $nama) {
                if (in_array(strtoupper($nama), $namaFieldTersedia, true)) {
                    $ada = true;
                    break;
                }
            }
            if (! $ada) {
                $hilang[] = $label;
            }
        }

        if (! empty($hilang)) {
            throw new RuntimeException(
                'File SHP ini tidak punya kolom atribut (field) wajib berikut di .dbf: '
                .implode(', ', $hilang).'. '
                .'Kolom yang wajib: ID, KODEWILAYAH, KECAMATAN, KELURAHAN, dan NIB (kolom anomali '
                .'tidak wajib) — pastikan nama kolomnya persis seperti itu, lalu ekspor ulang '
                .'berkasnya dan unggah kembali.'
            );
        }
    }

    /**
     * ID internal (PK `id`) per baris yang SUDAH direncanakan oleh
     * siapkanIdFitur(): shp_id => [id_internal_ke_1, id_internal_ke_2, ...],
     * urut sesuai urutan kemunculan di file. Dikonsumsi bacaDanSimpan().
     *
     * @var array<string, list<string>>
     */
    private array $rencanaIdFitur = [];

    /** Pemisah antara ID asli SHP dan nomor urut untuk ID kembar: "123" -> "123~2". */
    private const PEMISAH_ID_KEMBAR = '~';

    /** Panjang maksimum kolom `id` & `shp_id` (lihat migrasi ubah_id_shp_features_jadi_string). */
    private const PANJANG_MAKS_ID = 80;

    /**
     * (Diubah) Menyiapkan ID setiap baris SEBELUM data disimpan.
     *
     * DULU (validasiIdBelumAda): ID kosong, ID kembar di dalam file, atau ID
     * yang sudah ada di tabel => seluruh file DITOLAK. Sekarang persil ber-ID
     * kembar harus ikut masuk ke dashboard sebagai anomali, jadi:
     *
     *  - ID kosong          : tetap ditolak (tanpa ID, baris tidak bisa dilacak).
     *  - ID kembar          : DITERIMA. Kolom `shp_id` menyimpan ID asli dari
     *                         SHP (boleh kembar); kolom `id` (PK, harus unik)
     *                         diisi ID asli untuk kemunculan pertama, lalu
     *                         "ID~2", "ID~3", ... untuk berikutnya, dengan
     *                         melewati nomor yang sudah terpakai di database.
     *                         Penandaan anomalinya dikerjakan di tahap 4.
     *
     * Hasil perencanaan disimpan di $this->rencanaIdFitur dan dipakai
     * bacaDanSimpan() — keduanya membaca baris dengan aturan yang sama
     * (hanya melewati record "deleted"), jadi urutan kemunculannya konsisten.
     */
    private function siapkanIdFitur(string $shpPath, string $modelClass, bool $cekTabel = true): void
    {
        $this->rencanaIdFitur = [];

        // Opsi ring-terbuka SAMA dengan bacaDanSimpan(): tanpa ini library
        // menolak polygon yang ringnya tidak persis tertutup, padahal file
        // seperti itu justru yang akan diterima di tahap penyimpanan.
        $reader = $this->bukaReader($shpPath, [
            Shapefile::OPTION_SUPPRESS_Z => true,
            Shapefile::OPTION_POLYGON_CLOSED_RINGS_ACTION => Shapefile::ACTION_FORCE,
        ]);

        $idKosong = 0;
        $jumlahDiFile = []; // shp_id => berapa kali muncul di file ini

        while ($record = $reader->fetchRecord()) {
            if ($record->isDeleted()) {
                continue;
            }
            $id = $this->ambilNilai($record->getDataArray(), ['ID']);
            $id = $id !== null ? trim($id) : '';

            if ($id === '') {
                $idKosong++;

                continue;
            }

            if (strlen($id) > self::PANJANG_MAKS_ID - 8) {
                // Sisakan ruang untuk akhiran "~99999" agar PK tidak melebihi VARCHAR(80).
                throw new RuntimeException(
                    'Ada ID yang terlalu panjang (> '.(self::PANJANG_MAKS_ID - 8)." karakter): \"{$id}\"."
                );
            }

            $jumlahDiFile[$id] = ($jumlahDiFile[$id] ?? 0) + 1;
        }
        $reader = null;

        if ($idKosong > 0) {
            throw new RuntimeException(
                "Ada {$idKosong} baris di file SHP ini yang kolom ID-nya kosong. "
                .'Kolom ID wajib terisi untuk setiap baris agar setiap persil bisa dilacak.'
            );
        }

        $tabelFitur = (new $modelClass())->getTable();

        // $cekTabel = false (jalur pembanding sementara): ID internal hanya perlu
        // unik DI DALAM file ini, jadi tidak ada yang dicek ke tabel (tabel
        // pembanding memang boleh memuat ID sama untuk token yang berbeda).
        // Rencanakan ID internal per batch 1000 shp_id (query IN tidak berisi
        // ratusan ribu placeholder sekaligus).
        // array_keys() mengubah ID berupa angka ("123") menjadi integer — dipaksa
        // kembali jadi string supaya cocok dengan kolom VARCHAR saat di-bind ke query.
        foreach (array_chunk(array_map('strval', array_keys($jumlahDiFile)), 1000) as $batchShpId) {
            // ID yang SUDAH terpakai di tabel untuk shp_id ini (dari upload/
            // dataset mana pun). `id` ikut dicek untuk baris lama yang shp_id-nya
            // belum terisi.
            $terpakai = $cekTabel
                ? array_flip(
                    DB::table($tabelFitur)
                        ->whereIn('shp_id', $batchShpId)
                        ->orWhereIn('id', $batchShpId)
                        ->pluck('id')
                        ->all()
                )
                : [];

            foreach ($batchShpId as $shpId) {
                $perlu = $jumlahDiFile[$shpId];
                $daftar = [];
                for ($n = 1; count($daftar) < $perlu; $n++) {
                    $kandidat = $n === 1 ? $shpId : $shpId.self::PEMISAH_ID_KEMBAR.$n;
                    if (! isset($terpakai[$kandidat])) {
                        $daftar[] = $kandidat;
                    }
                }
                $this->rencanaIdFitur[$shpId] = $daftar;
            }
        }

        // Jaring pengaman: pastikan tidak ada ID internal hasil rencana yang
        // kebetulan sudah dipakai baris LAIN (mis. persil lain yang ID aslinya
        // memang "123~2"). Sangat jarang, tapi lebih baik gagal di sini dengan
        // pesan jelas daripada bentrok primary key di tengah insert.
        $semuaId = [];
        foreach ($this->rencanaIdFitur as $daftar) {
            foreach ($daftar as $idInternal) {
                $semuaId[] = (string) $idInternal;
            }
        }
        foreach (array_chunk($cekTabel ? $semuaId : [], 1000) as $batchId) {
            $bentrok = DB::table($tabelFitur)->whereIn('id', $batchId)->value('id');
            if ($bentrok !== null) {
                $this->rencanaIdFitur = [];
                throw new RuntimeException(
                    "ID internal \"{$bentrok}\" sudah dipakai baris lain di database, sehingga tidak bisa "
                    .'dipakai untuk menyimpan persil ber-ID kembar. Periksa kembali kolom ID pada file SHP.'
                );
            }
        }
    }

    /**
     * (Ketentuan #4 — versi baru) Memastikan kombinasi KECAMATAN+KELURAHAN
     * yang ada di dalam file ini belum pernah tersimpan SAMA SEKALI di tabel
     * tujuan upload ini ($modelClass — shp_features untuk checker,
     * shp_features_validasi untuk validator).
     *
     * BERBEDA dari versi lama:
     *  - Dicek di SELURUH dataset/project (TERMASUK project yang sama ini
     *    sendiri) — bukan cuma project lain. Jadi kalau kecamatan+kelurahan
     *    "Baros" sudah pernah tersimpan lewat jalur checker (di project mana
     *    pun), upload berikutnya yang mengandung "Baros" lewat jalur checker
     *    akan DITOLAK, mau itu ke project yang sama ataupun project baru,
     *    dan mau kapan pun waktunya — supaya datanya tidak dobel/duplikat.
     *  - Cocokkan KECAMATAN + KELURAHAN sekaligus (bukan kelurahan saja),
     *    dibaca langsung dari atribut baris SHP & kolom `kecamatan`/
     *    `kelurahan` yang sudah tersimpan di tabel fitur — bukan lagi dari
     *    kolom `wilayah` di shp_datasets (yang levelnya per-project, bukan
     *    per-baris).
     *  - TIDAK lagi dibatasi harus `wilayah` project terisi dulu — cek ini
     *    selalu aktif selama file yang diupload punya kolom KELURAHAN berisi.
     *  - Jalur checker & validator dicek TERPISAH (tabel berbeda): kelurahan
     *    yang sama BOLEH ada di kedua tabel sekaligus (mis. checker sudah
     *    punya "Baros", validator tetap boleh mengimpor "Baros" miliknya
     *    sendiri) — yang tidak boleh dobel hanya DALAM tabel yang sama.
     *
     * Dicek dari ATRIBUT SAJA lewat pembacaan file .shp/.dbf yang TERPISAH
     * dari pembacaan utama di bacaDanSimpan(), dilakukan SEBELUM data apa
     * pun disimpan — supaya file yang bentrok ditolak tanpa perlu memproses
     * (dan menyimpan) ratusan ribu baris dulu baru gagal di akhir.
     *
     * Catatan: kalau memang perlu mengganti/memperbaiki data kecamatan+
     * kelurahan yang sudah ada, baris lama di jalur tsb harus dihapus dulu
     * (mis. hapus project lamanya) sebelum bisa upload ulang — upload ulang
     * tanpa hapus dulu tidak lagi diizinkan lewat jalur yang sama.
     */
    private function validasiKecamatanKelurahanBelumAda(string $shpPath, string $modelClass): void
    {
        $reader = $this->bukaReader($shpPath, [
            Shapefile::OPTION_SUPPRESS_Z => true,
            Shapefile::OPTION_POLYGON_CLOSED_RINGS_ACTION => Shapefile::ACTION_FORCE,
        ]);

        // key = "kecamatan|kelurahan" versi lowercase+trim (untuk pencocokan
        // case-insensitive), value = [kecamatan asli, kelurahan asli] untuk
        // pesan error yang enak dibaca.
        $pasanganDiFile = [];

        while ($record = $reader->fetchRecord()) {
            if ($record->isDeleted()) {
                continue;
            }
            $data = $record->getDataArray();
            $kec = $this->ambilNilai($data, ['KECAMATAN']);
            $kel = $this->ambilNilai($data, ['KELURAHAN']);

            if ($kel !== null && trim($kel) !== '') {
                $kecBersih = $kec !== null ? mb_strtolower(trim($kec)) : '';
                $kelBersih = mb_strtolower(trim($kel));
                $pasanganDiFile["{$kecBersih}|{$kelBersih}"] = [trim((string) $kec), trim($kel)];
            }
        }
        $reader = null;

        if (empty($pasanganDiFile)) {
            return; // Tidak ada kolom KELURAHAN berisi di file ini — tidak ada yang bisa dicek.
        }

        $tabelFitur = (new $modelClass())->getTable();

        $placeholder = implode(',', array_fill(0, count($pasanganDiFile), '?'));
        $bentrok = DB::table($tabelFitur)
            ->whereNotNull('kelurahan')
            // Digabung jadi satu string "kecamatan|kelurahan" di level SQL
            // supaya pencocokan pasangannya presisi (bukan cuma kelurahan
            // sendirian) dan tetap satu query saja walau pasangannya banyak.
            ->whereRaw(
                "LOWER(TRIM(COALESCE(kecamatan, ''))) || '|' || LOWER(TRIM(kelurahan)) IN ({$placeholder})",
                array_keys($pasanganDiFile)
            )
            ->select('kecamatan', 'kelurahan')
            ->first();

        if ($bentrok !== null) {
            $labelJalur = match ($modelClass) {
                ShpFeatureValidasi::class => 'validator',
                ShpPersilCleansing::class => 'cleansing',
                default => 'checker',
            };
            throw new RuntimeException(
                "Kecamatan \"{$bentrok->kecamatan}\" - Kelurahan/Desa \"{$bentrok->kelurahan}\" sudah pernah "
                ."tersimpan sebelumnya di jalur {$labelJalur} (baik di project ini sendiri maupun project "
                .'lain) — data yang sama tidak boleh diupload/dipublish ulang lewat jalur yang sama untuk '
                .'mencegah duplikat. Hapus data lama terlebih dahulu kalau memang ingin menggantinya.'
            );
        }
    }

    /**
     * Membuka pembaca fitur untuk berkas hasil siapkanBerkasKeTemp(): GeoPackage (.gpkg)
     * dibaca GeoPackageReader, selain itu ShapefileReader. Keduanya punya antarmuka yang
     * sama, jadi seluruh validasi & penyimpanan di bawah tidak peduli format sumbernya.
     */
    private function bukaReader(string $path, array $opsi = []): ShapefileReader|GeoPackageReader
    {
        return $this->adalahGpkg($path) ? new GeoPackageReader($path, $opsi) : new ShapefileReader($path, $opsi);
    }

    private function adalahGpkg(string $path): bool
    {
        return (bool) preg_match('/\.gpkg$/i', $path);
    }

    /**
     * Path berkas .prj untuk sumber data. Shapefile: .prj di sebelah .shp. GeoPackage tidak
     * punya .prj — sistem koordinatnya diambil dari gpkg_spatial_ref_sys lalu ditulis sebagai
     * .prj pendamping (sekali) agar PrjTransformer (TM-3/UTM -> WGS84) bekerja sama persis.
     * Mengembalikan path yang mungkin belum ada (PrjTransformer menangani itu = dianggap lon/lat).
     */
    private function pathPrj(string $path): string
    {
        if (! $this->adalahGpkg($path)) {
            return preg_replace('/\.shp$/i', '.prj', $path);
        }

        $prj = $path.'.prj';
        if (! is_file($prj)) {
            $wkt = GeoPackageReader::wktCrs($path);
            if ($wkt !== null) {
                file_put_contents($prj, $wkt);
            }
        }

        return $prj;
    }

    /**
     * Menyiapkan berkas unggahan ke folder sementara. Menerima:
     *  - .zip berisi shapefile (.shp/.dbf/.shx/.prj) -> diekstrak, atau
     *  - .zip berisi satu .gpkg                       -> diekstrak, atau
     *  - .gpkg langsung                               -> disalin ke folder sementara.
     * Jenis berkas dikenali dari isinya (header SQLite), bukan dari ekstensi.
     *
     * @return array{0:string,1:string} [path berkas sumber (.shp/.gpkg), folder sementara]
     */
    private function siapkanBerkasKeTemp(UploadedFile $berkas): array
    {
        $path = $berkas->getRealPath();

        if (! GeoPackageReader::adalahGeoPackage($path)) {
            return $this->ekstrakZipKeTemp($path);
        }

        $tujuan = storage_path('app/tmp/shp-'.Str::uuid());
        mkdir($tujuan, 0755, true);
        $gpkg = $tujuan.'/layer.gpkg';
        if (! copy($path, $gpkg)) {
            File::deleteDirectory($tujuan);
            throw new RuntimeException('Gagal menyiapkan berkas GeoPackage untuk dibaca.');
        }

        return [$gpkg, $tujuan];
    }

    /**
     * Mengekstrak zip ke folder sementara, mengembalikan [path file .shp, path folder sementara].
     * Folder sementara ini murni perantara agar library shapefile bisa membaca file fisik
     * (bukan langsung dari dalam zip) — dihapus lagi oleh pemanggil (proses()) setelah selesai dibaca.
     */
    private function ekstrakZipKeTemp(string $absoluteZipPath): array
    {
        $tujuan = storage_path('app/tmp/shp-'.Str::uuid());
        mkdir($tujuan, 0755, true);

        $zip = new ZipArchive();
        if ($zip->open($absoluteZipPath) !== true) {
            throw new RuntimeException('Berkas zip tidak valid atau rusak.');
        }
        $zip->extractTo($tujuan);
        $zip->close();

        $shpFiles = glob($tujuan.'/*.shp') ?: glob($tujuan.'/**/*.shp');
        if (empty($shpFiles)) {
            // Zip berisi GeoPackage (bukan shapefile)? Dicari juga satu tingkat subfolder.
            $gpkgFiles = glob($tujuan.'/*.gpkg') ?: glob($tujuan.'/*/*.gpkg');
            if (! empty($gpkgFiles)) {
                if (count($gpkgFiles) > 1) {
                    throw new RuntimeException('Zip berisi lebih dari satu file .gpkg. Satu zip hanya boleh berisi satu GeoPackage.');
                }

                return [$gpkgFiles[0], $tujuan];
            }

            throw new RuntimeException('File .shp atau .gpkg tidak ditemukan di dalam zip. Pastikan zip berisi shapefile (.shp, .dbf, .shx, .prj) atau satu GeoPackage (.gpkg).');
        }

        $shpPath = $shpFiles[0];

        // (Tambahan) .shp saja tidak cukup untuk dibaca: .dbf menyimpan
        // SELURUH atribut (KECAMATAN, KELURAHAN, NIB, dst — lihat
        // FIELD_WAJIB) dan .shx dipakai library sebagai index record.
        // Dicek keberadaan keduanya di sini — dengan nama file yang PERSIS
        // sama dengan .shp-nya (hanya beda ekstensi, case-insensitive) —
        // supaya berkas yang kurang lengkap ditolak dengan pesan yang jelas
        // menyebutkan berkas apa yang hilang, alih-alih menunggu
        // ShapefileReader gagal belakangan dengan pesan error library yang
        // kurang jelas bagi user.
        $namaDasar = preg_replace('/\.shp$/i', '', $shpPath);
        $berkasHilang = [];
        foreach (['dbf', 'shx'] as $ekstensi) {
            $ditemukan = is_file("{$namaDasar}.{$ekstensi}")
                || is_file("{$namaDasar}.".strtoupper($ekstensi));
            if (! $ditemukan) {
                $berkasHilang[] = '.'.$ekstensi;
            }
        }
        if (! empty($berkasHilang)) {
            throw new RuntimeException(
                'Berkas '.implode(' dan ', $berkasHilang).' tidak ditemukan di dalam zip (nama file harus '
                .'persis sama dengan .shp-nya, mis. "'.basename($namaDasar).'.dbf"). Satu set SHP wajib '
                .'berisi minimal .shp, .dbf, dan .shx — pastikan ketiganya ada (disarankan sertakan juga '
                .'.prj agar sistem koordinat/proyeksi ikut terbaca dengan benar).'
            );
        }

        return [$shpPath, $tujuan];
    }

    /**
     * Membaca file .shp + .dbf lalu meng-insert ke shp_features per-chunk SAMBIL
     * membaca (streaming). Dipakai untuk menggantikan pendekatan lama yang
     * menumpuk seluruh fitur ke satu array PHP dulu baru insert di akhir —
     * untuk file besar (ratusan ribu fitur) itu bisa membengkakkan memory_limit
     * jauh lebih tinggi dari yang seharusnya perlu.
     *
     * @return array{0:int,1:int} [jumlah_fitur, jumlah_anomali]
     */
    private function bacaDanSimpan(string $shpPath, ShpDataset $dataset, ?ShpUpload $upload, string $modelClass, array $kolomTambahan = []): array
    {
        // Beberapa file SHP lapangan (termasuk data BPN) punya polygon dengan ring
        // yang tidak persis tertutup (titik awal != titik akhir, biasanya cuma beda
        // sedikit karena pembulatan saat digitasi/export). Default library ini
        // (ACTION_CHECK) akan MENOLAK file semacam itu dengan error "Polygons cannot
        // contain open rings". Karena ini soal kualitas data yang lumrah, bukan file
        // yang benar-benar korup, kita minta library MENUTUP otomatis ring yang
        // terbuka (ACTION_FORCE) alih-alih menggagalkan seluruh proses impor.
        $reader = $this->bukaReader($shpPath, [
            Shapefile::OPTION_SUPPRESS_Z => true,
            Shapefile::OPTION_POLYGON_CLOSED_RINGS_ACTION => Shapefile::ACTION_FORCE,
        ]);

        // Banyak data SHP BPN memakai proyeksi lokal (mis. TM-3 Zone 48.2), bukan
        // WGS84 lon/lat. Jika .prj menandakan proyeksi Transverse Mercator, seluruh
        // koordinat ditransformasi balik ke WGS84 di sini sebelum disimpan — tanpa
        // ini, center_lat/center_lng akan berisi nilai dalam meter (bisa ratusan
        // ribu) dan geometry tidak akan cocok ditampilkan di Leaflet.
        $prjPath = $this->pathPrj($shpPath);
        $transformer = PrjTransformer::fromPrjFile(is_file($prjPath) ? $prjPath : null);

        $chunk = [];
        $jumlahFitur = 0;
        $jumlahAnomali = 0;
        $penunjukId = []; // shp_id => indeks kemunculan berikutnya di $this->rencanaIdFitur

        $simpanChunk = function () use (&$chunk, $modelClass) {
            if (empty($chunk)) {
                return;
            }
            // Insert per-chunk di luar satu transaksi raksasa: kalau baris ke
            // 300.000 gagal, 299.500 baris sebelumnya yang sudah masuk tidak
            // ikut hilang lewat rollback masif, dan memory tidak menumpuk
            // menunggu commit di akhir.
            //
            // $modelClass: ShpFeature (checker) ATAU ShpFeatureValidasi
            // (validator) — lihat MODEL_PER_TIPE_DATA di proses(). Ini SATU
            // baris kode yang menentukan tabel tujuan penyimpanan.
            $modelClass::insert($chunk);
            $chunk = [];
        };

        while ($record = $reader->fetchRecord()) {
            if ($record->isDeleted()) {
                continue;
            }

            $data = $record->getDataArray();
            $ambil = fn (string ...$kunci) => $this->ambilNilai($data, $kunci);
            $ambilNumerik = fn (string ...$kunci) => $this->ambilNilaiNumerik($data, $kunci);

            $luasTertulis = (float) $ambil('LUASTERTUL', 'LUAS_TERTULIS');
            $luasPeta = (float) $ambil('LUASPETA', 'LUAS_PETA');
            [$selisih, $selisihPersen, $statusLuas, $tingkatLuas] = $this->deteksiAnomaliLuas($luasTertulis, $luasPeta);

            // Nilai mentah 7 kolom atribut anomali BPN, dibaca sekali agar bisa
            // dipakai baik untuk klasifikasi jenis anomali maupun disimpan apa
            // adanya ke kolomnya masing-masing di bawah.
            // OVERLAPGAP = nama kolom SHP terbaru (OVERLAP_GA = nama lama, tetap
            // diterima supaya file lama tidak rusak). Nilainya disimpan ke kolom
            // tabel `overlap_ga` — nama kolom database sengaja tidak diubah.
            $overlapGa = $ambil('OVERLAPGAP', 'OVERLAP_GA');
            // Format baru: OVERLAP, GAP, OTHER terpisah.
            [$overlap, $gap, $other, $gabungan] = $this->bacaOverlapGapOther(
                $ambil('OVERLAP'), $ambil('GAP'), $ambil('OTHER')
            );
            // overlap_ga tetap diisi (gabungan) karena dipakai rekap, filter peta, dan popup.
            $overlapGa ??= $gabungan;
            $batasAdm = $ambil('BATAS_ADM');
            $luasSu = $ambil('LUAS_SU');
            $luTdkWajib = $ambil('LU_TDK_WAJ');
            $nonBidang = $ambil('NON_BIDANG');
            $bidTdkTepat = $ambil('BIDTDKTEPA');
            // LUASSERAGA = nama kolom SHP terbaru (menggantikan POTONGTAHU, nama
            // lama tetap diterima sebagai cadangan untuk file SHP yang lama).
            $luasSeragam = $ambil('LUASSERAGA', 'POTONGTAHU');

            [$jenisAnomali, $status, $tingkat] = $this->deteksiJenisAnomali(
                [
                    'overlap_ga' => $overlapGa,
                    'batas_adm' => $batasAdm,
                    'luas_su' => $luasSu,
                    'lu_tdk_wajib' => $luTdkWajib,
                    'non_bidang' => $nonBidang,
                    'bid_tdk_tepat' => $bidTdkTepat,
                    'luas_seragam' => $luasSeragam,
                ],
                $statusLuas,
                $tingkatLuas
            );

            $geojson = json_decode($record->getGeoJSON(), true);

            // Baris SHP boleh punya geometri kosong ("null shape" — record dengan
            // atribut tapi tanpa bentuk sama sekali; ini sah menurut spesifikasi
            // Shapefile). Dalam kasus itu getGeoJSON() mengembalikan null, dan
            // baris ini tetap disimpan (atributnya tetap berguna) hanya saja tanpa
            // geometry/centroid/vertex.
            if (! is_array($geojson)) {
                $geojson = null;
            }

            if ($geojson && $transformer->isProjected() && isset($geojson['coordinates'])) {
                $geojson['coordinates'] = $this->transformKoordinat(
                    $geojson['coordinates'],
                    fn (float $x, float $y) => $transformer->toWgs84($x, $y)
                );
                unset($geojson['bbox']); // bbox lama dalam satuan meter proyeksi, sudah tidak relevan
            }

            $centroid = $geojson ? $this->hitungCentroid($geojson) : [];

            if ($status === 'anomali') {
                $jumlahAnomali++;
            }
            $jumlahFitur++;

            $shpId = trim((string) $ambil('ID'));
            $urutan = $penunjukId[$shpId] = ($penunjukId[$shpId] ?? -1) + 1;
            $idInternal = $this->rencanaIdFitur[$shpId][$urutan] ?? null;
            if ($idInternal === null) {
                throw new RuntimeException(
                    "ID \"{$shpId}\" tidak punya rencana ID internal (urutan ke-".($urutan + 1).'). '
                    .'File SHP berubah di antara dua kali pembacaan, atau siapkanIdFitur() belum dijalankan.'
                );
            }

            $chunk[] = [
                // `id` (PK) = ID internal yang sudah direncanakan siapkanIdFitur()
                // — unik; sama dengan ID SHP untuk kemunculan pertama, "ID~2",
                // "ID~3", ... untuk ID kembar. `shp_id` = ID ASLI dari SHP
                // (boleh kembar), dipakai untuk mendeteksi & menampilkan ID kembar.
                'id' => $idInternal,
                'shp_id' => $shpId,
                'dataset_id' => $dataset->id,
                'upload_id' => $upload?->id,
                'kode_wilayah' => $ambil('KODEWILAYA', 'KODEWILAYAH'),
                'kecamatan' => $ambil('KECAMATAN'),
                'kelurahan' => $ambil('KELURAHAN'),
                'tipe_hak' => $ambil('TIPEHAK'),
                'tipe_produk' => $ambil('TIPEPRODUK'),
                'tahun' => $ambilNumerik('TAHUN'),
                'nib' => $ambil('NIB'),
                'luas_tertulis' => $luasTertulis ?: null,
                'luas_peta' => $luasPeta ?: null,
                'sumber_geom' => $ambilNumerik('SUMBERGEOM'),
                'alat_ukur' => $ambil('ALATUKUR'),
                'penggunaan' => $ambil('PENGGUNAAN'),
                'metode_ukur' => $ambil('METODUKUR'),
                'overlap_ga' => $overlapGa,
                'overlap' => $overlap,
                'gap' => $gap,
                'other' => $other,
                'batas_adm' => $batasAdm,
                'luas_su' => $luasSu,
                'lu_tdk_wajib' => $luTdkWajib,
                'non_bidang' => $nonBidang,
                'bid_tdk_tepat' => $bidTdkTepat,
                'luas_seragam' => $luasSeragam,
                'keterangan' => $ambil('KETERANGAN'),
                'acc_foto' => $ambil('ACC_FOTO'),
                // Kolom PostGIS `geom` (geometry(MultiPolygon,4326)) TIDAK bisa
                // di-bind sebagai parameter string biasa lewat PDO — makanya di
                // sini nilainya berupa ekspresi SQL mentah (DB::raw), bukan
                // json_encode() seperti versi lama (kolom `geometry` json).
                // - ST_GeomFromGeoJSON membaca bentuk GeoJSON hasil pembacaan SHP.
                // - ST_SetSRID menandai proyeksinya WGS84 (4326), konsisten
                //   dengan koordinat yang sudah ditransformasi PrjTransformer.
                // - ST_Multi memaksa Polygon tunggal menjadi MultiPolygon agar
                //   sesuai tipe kolom (kebanyakan SHP BPN per-baris = 1 polygon,
                //   tapi kolomnya didesain menampung MultiPolygon juga).
                'geom' => $geojson ? $this->geomExpression($geojson) : null,
                'center_lat' => $centroid[1] ?? null,
                'center_lng' => $centroid[0] ?? null,
                'jumlah_vertex' => $geojson ? $this->hitungVertex($geojson) : 0,
                'selisih_luas' => $selisih,
                'selisih_persen' => $selisihPersen,
                'status_anomali' => $status,
                'tingkat_keparahan' => $tingkat,
                'jenis_anomali' => $jenisAnomali ? json_encode($jenisAnomali) : null,
                // Kolom boolean per jenis anomali (dipakai CQL_FILTER WMS di
                // peta — lihat komentar ShpFeature::KOLOM_JENIS_ANOMALI).
                ...$this->kolomBendaJenisAnomali($jenisAnomali),
                'created_at' => now(),
                'updated_at' => now(),
                // Kolom ekstra khusus jalur tertentu (mis. token/kantah_id/kedaluwarsa_pada
                // untuk tabel pembanding sementara). Kosong untuk impor biasa.
                ...$kolomTambahan,
            ];

            if (count($chunk) >= self::UKURAN_CHUNK) {
                $simpanChunk();
            }
        }
        $simpanChunk(); // sisa baris terakhir yang belum genap 500
        $this->rencanaIdFitur = []; // lepaskan memori; rencana hanya berlaku untuk satu file
        $reader = null; // ShapefileReader tidak punya method close(); file ditutup otomatis saat instance di-destroy.

        if ($jumlahFitur === 0) {
            throw new RuntimeException('Tidak ada fitur (baris) yang berhasil dibaca dari file SHP ini.');
        }

        return [$jumlahFitur, $jumlahAnomali];
    }

    /**
     * Membaca file .shp bertipe POINT lalu meng-insert ke shp_titik per-chunk
     * (streaming, sama seperti bacaDanSimpan()). Koordinat proyeksi lokal
     * (mis. TM-3) ditransformasi ke WGS84 lewat PrjTransformer.
     *
     * @return array{0:int,1:int} [jumlah_titik, 0]
     */
    private function bacaDanSimpanTitik(string $shpPath, ShpDataset $dataset, ShpUpload $upload, string $tipeData): array
    {
        $reader = $this->bukaReader($shpPath, [
            Shapefile::OPTION_SUPPRESS_Z => true,
        ]);

        $prjPath = $this->pathPrj($shpPath);
        $transformer = PrjTransformer::fromPrjFile(is_file($prjPath) ? $prjPath : null);

        $chunk = [];
        $jumlah = 0;

        $simpanChunk = function () use (&$chunk) {
            if (empty($chunk)) {
                return;
            }
            ShpTitik::insert($chunk);
            $chunk = [];
        };

        while ($record = $reader->fetchRecord()) {
            if ($record->isDeleted()) {
                continue;
            }

            $data = $record->getDataArray();
            $ambil = fn (string ...$kunci) => $this->ambilNilai($data, $kunci);

            $geojson = json_decode($record->getGeoJSON(), true);
            if (! is_array($geojson) || ($geojson['type'] ?? null) !== 'Point' || ! isset($geojson['coordinates'])) {
                $geojson = null; // "null shape": atribut tetap disimpan tanpa geometri
            }

            if ($geojson && $transformer->isProjected()) {
                $geojson['coordinates'] = $this->transformKoordinat(
                    $geojson['coordinates'],
                    fn (float $x, float $y) => $transformer->toWgs84($x, $y)
                );
                unset($geojson['bbox']);
            }

            // Kolom DBF di luar yang sudah dipetakan disimpan apa adanya (JSON).
            $lain = [];
            foreach ($data as $nama => $nilai) {
                if (! in_array(strtoupper((string) $nama), self::KOLOM_TITIK_DIKENAL, true) && $nilai !== null && $nilai !== '') {
                    $lain[$nama] = $nilai;
                }
            }

            $chunk[] = [
                'dataset_id' => $dataset->id,
                'upload_id' => $upload->id,
                'tipe_data' => $tipeData,
                'anomali_id' => trim((string) $ambil('ANOMALI_ID')),
                'id_blok' => $ambil('ID_BLOK'),
                'id_persil_1' => $ambil('ID_PERSIL_', 'ID_PERSIL1'),
                // ID_PERSI_1 = nama yang dihasilkan QGIS/ArcGIS saat ID_PERSIL_1 dipotong 10 karakter
                // (DBF) dan bentrok dengan ID_PERSIL_ — inilah penyebab id_persil_2 sebelumnya kosong.
                'id_persil_2' => $ambil('ID_PERSI_1', 'ID_PERSIL_1', 'ID_PERSIL2', 'ID_PERSIL_2'),
                'jenis' => $this->normalisasiJenisTitik($ambil('JENIS')),
                'luas' => $this->ambilNilaiNumerik($data, ['LUAS']),
                'perbaikan' => $ambil('PERBAIKAN'),
                'lat' => $geojson ? $geojson['coordinates'][1] : null,
                'lng' => $geojson ? $geojson['coordinates'][0] : null,
                'atribut_lain' => empty($lain) ? null : json_encode($lain, JSON_UNESCAPED_UNICODE),
                // Point disimpan apa adanya (tanpa ST_Multi) — kolom geom bertipe geometry(Point,4326).
                'geom' => $geojson ? $this->geomExpressionTitik($geojson) : null,
                'created_at' => now(),
                'updated_at' => now(),
            ];
            $jumlah++;

            if (count($chunk) >= self::UKURAN_CHUNK) {
                $simpanChunk();
            }
        }
        $simpanChunk();
        $reader = null;

        if ($jumlah === 0) {
            throw new RuntimeException('Tidak ada titik (baris) yang berhasil dibaca dari file SHP ini.');
        }

        return [$jumlah, 0];
    }

    /** Menyeragamkan nilai JENIS menjadi "overlap" / "gap"; nilai lain disimpan huruf kecil apa adanya. */
    private function normalisasiJenisTitik(?string $nilai): ?string
    {
        if ($nilai === null) {
            return null;
        }
        $n = mb_strtolower(trim($nilai));
        if ($n === '') {
            return null;
        }
        if (str_contains($n, 'overlap') || str_contains($n, 'tumpang')) {
            return 'overlap';
        }
        if (str_contains($n, 'gap') || str_contains($n, 'celah')) {
            return 'gap';
        }

        return mb_substr($n, 0, 30);
    }

    /** Ekspresi SQL PostGIS untuk Point (tanpa ST_Multi, bedakan dengan geomExpression() untuk bidang). */
    private function geomExpressionTitik(array $geojson): \Illuminate\Database\Query\Expression
    {
        $json = str_replace("'", "''", json_encode($geojson));

        return DB::raw("ST_SetSRID(ST_GeomFromGeoJSON('{$json}'), 4326)");
    }

    /**
     * Field WAJIB untuk file bertipe LINE (vektor garis). Format sama dengan
     * FIELD_WAJIB. Yang wajib hanya VP_ID (yang TIDAK BOLEH SAMA); ID_BLOK dan
     * ID opsional. Kolom lain tetap disimpan apa adanya di kolom JSON atribut_lain.
     */
    private const FIELD_WAJIB_VEKTOR = [
        'VP_ID' => ['VP_ID'],
    ];

    /** Nama kolom DBF (huruf besar) yang sudah dipetakan ke kolom tabel shp_vektor. */
    private const KOLOM_VEKTOR_DIKENAL = ['VP_ID', 'ID_BLOK', 'ID'];

    /**
     * Memastikan field wajib vektor (lihat FIELD_WAJIB_VEKTOR) ada di .dbf,
     * dicek dari HEADER definisi field sebelum baris data dibaca.
     */
    private function validasiFieldWajibVektor(string $shpPath): void
    {
        $reader = $this->bukaReader($shpPath, [
            Shapefile::OPTION_SUPPRESS_Z => true,
        ]);
        $namaFieldTersedia = array_map('strtoupper', array_keys($reader->getFields()));
        $reader = null;

        $hilang = [];
        foreach (self::FIELD_WAJIB_VEKTOR as $label => $kandidatNama) {
            $ada = false;
            foreach ($kandidatNama as $nama) {
                if (in_array(strtoupper($nama), $namaFieldTersedia, true)) {
                    $ada = true;
                    break;
                }
            }
            if (! $ada) {
                $hilang[] = $label;
            }
        }

        if (! empty($hilang)) {
            throw new RuntimeException(
                'File SHP vektor (garis) ini tidak punya kolom atribut (field) wajib berikut di .dbf: '
                .implode(', ', $hilang).'. Kolom yang dikenali: VP_ID (wajib); ID_BLOK, ID (opsional). '
                .'Perbaiki nama kolomnya lalu unggah kembali.'
            );
        }
    }

    /**
     * VP_ID harus terisi, TIDAK BOLEH SAMA antar baris di dalam file, dan
     * belum pernah tersimpan di project + jalur (checker/validator) yang sama.
     */
    private function validasiVipIdVektor(string $shpPath, ShpDataset $dataset, string $tipeData): void
    {
        $reader = $this->bukaReader($shpPath, [
            Shapefile::OPTION_SUPPRESS_Z => true,
        ]);

        $kosong = 0;
        $ada = [];
        $dobel = [];

        while ($record = $reader->fetchRecord()) {
            if ($record->isDeleted()) {
                continue;
            }
            $id = trim((string) $this->ambilNilai($record->getDataArray(), ['VP_ID']));
            if ($id === '') {
                $kosong++;

                continue;
            }
            if (isset($ada[$id])) {
                $dobel[$id] = true;
            }
            $ada[$id] = true;
        }
        $reader = null;

        if ($kosong > 0) {
            throw new RuntimeException("Ada {$kosong} baris dengan VP_ID kosong. Setiap vektor wajib punya VP_ID.");
        }
        if (! empty($dobel)) {
            $contoh = implode(', ', array_slice(array_keys($dobel), 0, 5));
            throw new RuntimeException('VP_ID sama (dobel) di dalam file ini (contoh: '.$contoh.'). VP_ID tidak boleh sama.');
        }

        $sudahAda = [];
        foreach (array_chunk(array_keys($ada), 1000) as $bagian) {
            $temu = ShpVektor::where('dataset_id', $dataset->id)
                ->where('tipe_data', $tipeData)
                ->whereIn('vp_id', $bagian)
                ->pluck('vp_id')
                ->all();
            $sudahAda = array_merge($sudahAda, $temu);
            if (count($sudahAda) >= 5) {
                break;
            }
        }
        if (! empty($sudahAda)) {
            $contoh = implode(', ', array_slice($sudahAda, 0, 5));
            throw new RuntimeException(
                'VP_ID berikut sudah tersimpan di project ini (contoh: '.$contoh.'). '
                .'File yang sama tidak bisa diunggah ulang.'
            );
        }
    }

    /**
     * Membaca file .shp bertipe LINE (PolyLine) lalu meng-insert ke shp_vektor
     * per-chunk (streaming, sama seperti bacaDanSimpan()). Koordinat proyeksi
     * lokal (mis. TM-3) ditransformasi ke WGS84 lewat PrjTransformer; geometri
     * selalu disimpan sebagai MultiLineString (ST_Multi) supaya satu kolom
     * geom bisa menampung PolyLine satu bagian maupun banyak bagian.
     *
     * @return array{0:int,1:int} [jumlah_vektor, 0]
     */
    private function bacaDanSimpanVektor(string $shpPath, ShpDataset $dataset, ShpUpload $upload, string $tipeData): array
    {
        $reader = $this->bukaReader($shpPath, [
            Shapefile::OPTION_SUPPRESS_Z => true,
        ]);

        $prjPath = $this->pathPrj($shpPath);
        $transformer = PrjTransformer::fromPrjFile(is_file($prjPath) ? $prjPath : null);

        $chunk = [];
        $jumlah = 0;

        $simpanChunk = function () use (&$chunk) {
            if (empty($chunk)) {
                return;
            }
            ShpVektor::insert($chunk);
            $chunk = [];
        };

        while ($record = $reader->fetchRecord()) {
            if ($record->isDeleted()) {
                continue;
            }

            $data = $record->getDataArray();
            $ambil = fn (string ...$kunci) => $this->ambilNilai($data, $kunci);

            $geojson = json_decode($record->getGeoJSON(), true);
            if (! is_array($geojson)
                || ! in_array($geojson['type'] ?? null, ['LineString', 'MultiLineString'], true)
                || ! isset($geojson['coordinates'])) {
                $geojson = null; // "null shape": atribut tetap disimpan tanpa geometri
            }

            if ($geojson && $transformer->isProjected()) {
                $geojson['coordinates'] = $this->transformKoordinat(
                    $geojson['coordinates'],
                    fn (float $x, float $y) => $transformer->toWgs84($x, $y)
                );
                unset($geojson['bbox']);
            }

            // Kolom DBF di luar yang sudah dipetakan disimpan apa adanya (JSON).
            $lain = [];
            foreach ($data as $nama => $nilai) {
                if (! in_array(strtoupper((string) $nama), self::KOLOM_VEKTOR_DIKENAL, true) && $nilai !== null && $nilai !== '') {
                    $lain[$nama] = $nilai;
                }
            }

            $chunk[] = [
                'dataset_id' => $dataset->id,
                'upload_id' => $upload->id,
                'tipe_data' => $tipeData,
                'vp_id' => trim((string) $ambil('VP_ID')),
                'id_blok' => $ambil('ID_BLOK'),
                'id_fitur' => $ambil('ID'),
                'atribut_lain' => empty($lain) ? null : json_encode($lain, JSON_UNESCAPED_UNICODE),
                // ST_Multi: kolom geom bertipe geometry(MultiLineString,4326).
                'geom' => $geojson ? $this->geomExpression($geojson) : null,
                'created_at' => now(),
                'updated_at' => now(),
            ];
            $jumlah++;

            if (count($chunk) >= self::UKURAN_CHUNK) {
                $simpanChunk();
            }
        }
        $simpanChunk();
        $reader = null;

        if ($jumlah === 0) {
            throw new RuntimeException('Tidak ada vektor (baris) yang berhasil dibaca dari file SHP ini.');
        }

        return [$jumlah, 0];
    }

    /**
     * Membangun ekspresi SQL PostGIS (DB::raw) dari array GeoJSON geometry,
     * dipakai sebagai nilai kolom `geom` saat insert (lihat bacaDanSimpan()).
     * String GeoJSON di-escape manual dengan menggandakan tanda kutip tunggal
     * (standar escaping literal string PostgreSQL) karena nilai ini ditulis
     * langsung sebagai teks SQL, bukan dibind lewat parameter PDO.
     */
    private function geomExpression(array $geojson): \Illuminate\Database\Query\Expression
    {
        $json = str_replace("'", "''", json_encode($geojson));

        return DB::raw("ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON('{$json}'), 4326))");
    }

    /** Ambil nilai atribut DBF dengan beberapa kemungkinan nama kolom (case-insensitive). */
    private function ambilNilai(array $data, array $kandidatNama): ?string
    {
        $dataUpper = array_change_key_case($data, CASE_UPPER);
        foreach ($kandidatNama as $nama) {
            $key = strtoupper($nama);
            if (array_key_exists($key, $dataUpper) && $dataUpper[$key] !== null && $dataUpper[$key] !== '') {
                return (string) $dataUpper[$key];
            }
        }

        return null;
    }

    /**
     * Sama seperti ambilNilai(), tapi khusus untuk kolom decimal (mis. tahun, sumber_geom).
     * Beberapa file SHP/DBF dari lapangan menyimpan nilai overflow sebagai deretan
     * karakter bintang (konvensi standar DBF ketika nilai melebihi lebar field) atau
     * teks lain yang bukan angka. Alih-alih membuat seluruh proses impor gagal karena
     * PostgreSQL menolak nilai non-numerik, nilai semacam itu dianggap kosong (null).
     */
    private function ambilNilaiNumerik(array $data, array $kandidatNama): ?float
    {
        $nilai = $this->ambilNilai($data, $kandidatNama);
        if ($nilai === null) {
            return null;
        }

        $nilai = trim($nilai);
        if ($nilai === '' || ! is_numeric($nilai)) {
            return null;
        }

        return (float) $nilai;
    }

    /**
     * Deteksi anomali berbasis selisih luas tertulis (SU) vs luas peta (geometri) saja.
     * Dipakai sebagai salah satu sinyal (bukan satu-satunya) oleh deteksiJenisAnomali().
     * Ambang batas bisa disesuaikan / dipindah ke tabel pengaturan threshold yang sudah ada.
     */
    public function deteksiAnomaliLuas(float $luasTertulis, float $luasPeta): array
    {
        if ($luasTertulis <= 0 || $luasPeta <= 0) {
            return [null, null, 'sehat', 'tidak_ada'];
        }

        $selisih = round($luasPeta - $luasTertulis, 2);
        $persen = round(abs($selisih) / $luasTertulis * 100, 2);

        $tingkat = match (true) {
            $persen >= self::AMBANG_TINGGI => 'tinggi',
            $persen >= self::AMBANG_SEDANG => 'sedang',
            $persen >= self::AMBANG_RENDAH => 'rendah',
            default => 'tidak_ada',
        };

        $status = $tingkat === 'tidak_ada' ? 'sehat' : 'anomali';

        return [$selisih, $persen, $status, $tingkat];
    }

    /**
     * Menggabungkan ketujuh atribut anomali BPN (lihat PEMETAAN_JENIS_ANOMALI)
     * dengan sinyal selisih luas (deteksiAnomaliLuas) menjadi:
     *  - daftar kode jenis anomali yang terdeteksi pada baris ini (bisa lebih dari satu)
     *  - status_anomali keseluruhan ('sehat' bila tidak ada satu pun yang terdeteksi)
     *  - tingkat_keparahan keseluruhan (level TERTINGGI di antara semua yang terdeteksi)
     *
     * @param array{overlap_ga:?string,batas_adm:?string,luas_su:?string,lu_tdk_wajib:?string,non_bidang:?string,bid_tdk_tepat:?string,luas_seragam:?string} $atribut
     */
    public function deteksiJenisAnomali(array $atribut, string $statusLuas, string $tingkatLuas): array
    {
        $terdeteksi = [];
        $urutanTingkat = ['tidak_ada' => 0, 'rendah' => 1, 'sedang' => 2, 'tinggi' => 3];
        $tingkatTertinggi = 'tidak_ada';

        $naikkanTingkat = function (string $tingkat) use (&$tingkatTertinggi, $urutanTingkat) {
            if (($urutanTingkat[$tingkat] ?? 0) > ($urutanTingkat[$tingkatTertinggi] ?? 0)) {
                $tingkatTertinggi = $tingkat;
            }
        };

        foreach (self::PEMETAAN_JENIS_ANOMALI as $kode => $info) {
            $nilai = $atribut[$info['kolom']] ?? null;
            $aktif = $info['tipe'] === 'teks'
                ? $this->teksMenandakanAnomali($nilai)
                : $this->nilaiBoolMenandakanTrue($nilai);

            if ($aktif) {
                $terdeteksi[] = $kode;
                // Atribut boolean/teks murni tidak membawa info persentase, jadi
                // level default-nya 'sedang' — kecuali dua kategori yang juga
                // dipengaruhi selisih luas otomatis (lihat di bawah).
                $naikkanTingkat('sedang');
            }
        }

        // ATURAN HASIL CLEANSING PARADIGM-A: persil Non-Bidang JUGA dihitung sebagai Overlap-gap
        // (satu persil boleh masuk beberapa jenis sekaligus). Kolom OVERLAPGAP persil Non-Bidang
        // di shapefile kosong (NULL), jadi tanpa aturan ini angkanya kurang dari ringkasan
        // PARADIGM-A (mis. 2.125 vs 2.295).
        if (in_array('non_bidang', $terdeteksi, true) && ! in_array('overlap_gap', $terdeteksi, true)) {
            $terdeteksi[] = 'overlap_gap';
        }

        // CATATAN PERUBAHAN: sebelumnya di sini ada tambahan deteksi OTOMATIS
        // untuk 'luas_tdk_sesuai_su' & 'bidang_tdk_tepat' berdasarkan selisih
        // LUASTERTUL vs LUASPETA (kalau melewati ambang batas persen, dsb).
        // Atas permintaan (LUASTERTUL/LUASPETA TIDAK dipakai lagi sebagai basis
        // deteksi), bagian tersebut dihapus. Kedua jenis anomali itu SEKARANG
        // MURNI mengikuti kolom atribut SHP masing-masing (LUAS_SU dan
        // BIDTDKTEPA) lewat loop PEMETAAN_JENIS_ANOMALI di atas — sama seperti
        // 5 jenis anomali lainnya, tidak ada lagi sinyal tambahan dari
        // perhitungan luas. $statusLuas/$tingkatLuas tetap diterima sebagai
        // parameter (dipakai HitungUlangJenisAnomali & tetap disimpan sebagai
        // info selisih_luas/selisih_persen di database untuk keperluan
        // tampilan), tapi tidak lagi memengaruhi $terdeteksi atau status akhir.

        $status = empty($terdeteksi) ? 'sehat' : 'anomali';

        return [array_values(array_unique($terdeteksi)), $status, $tingkatTertinggi];
    }

    /**
     * Mengubah daftar kode jenis anomali yang terdeteksi (mis.
     * ['overlap_gap','luar_adm']) menjadi map kolom_boolean => true/false
     * untuk SEMUA kolom di ShpFeature::KOLOM_JENIS_ANOMALI (bukan cuma yang
     * true) — supaya baris hasil impor ulang/replace tetap konsisten
     * (kolom yang sebelumnya true tapi sekarang tidak terdeteksi lagi ikut
     * di-reset ke false, bukan dibiarkan basi).
     */
    public function kolomBendaJenisAnomali(array $terdeteksi): array
    {
        $map = [];
        foreach (ShpFeature::KOLOM_JENIS_ANOMALI as $kode => $kolom) {
            $map[$kolom] = in_array($kode, $terdeteksi, true);
        }

        return $map;
    }

    /**
     * Membaca kolom OVERLAP, GAP, OTHER.
     *
     * @return array{0:?bool,1:?bool,2:?string,3:?string} overlap, gap, other, gabungan gaya OVERLAPGAP
     */
    public function bacaOverlapGapOther(?string $overlap, ?string $gap, ?string $other): array
    {
        $bool = fn (?string $v) => $v === null || trim($v) === '' ? null : $this->nilaiBoolMenandakanTrue($v);
        $o = $bool($overlap);
        $g = $bool($gap);
        // Kolom DB `other` & `overlap_ga` sama-sama varchar(254): OTHER dipotong, dan gabungan
        // ("overlap,gap," + OTHER) dipotong juga supaya INSERT tidak gagal "value too long".
        $lain = $this->teksMenandakanAnomali($other) ? mb_substr(trim($other), 0, 254) : null;
        $gabungan = mb_substr(implode(',', array_filter([$o ? 'overlap' : null, $g ? 'gap' : null, $lain])), 0, 254);

        return [$o, $g, $lain, $gabungan === '' ? null : $gabungan];
    }

    /** OVERLAPGAP berisi teks kondisi, bukan true/false — dianggap anomali bila ada isian bermakna. */
    private function teksMenandakanAnomali(?string $nilai): bool
    {
        if ($nilai === null) {
            return false;
        }
        $bersih = mb_strtolower(trim($nilai));

        return ! in_array($bersih, self::TEKS_KOSONG_DIANGGAP_SEHAT, true);
    }

    /**
     * Kolom true/false dari SHP/DBF bisa datang dalam berbagai representasi
     * ('T'/'F', 'Y'/'N', '1'/'0', 'true'/'false', 'Ya'/'Tidak') tergantung
     * software yang dipakai mengekspor. Semua kemungkinan itu dinormalisasi
     * di sini alih-alih hanya mencocokkan satu bentuk saja.
     */
    private function nilaiBoolMenandakanTrue(?string $nilai): bool
    {
        if ($nilai === null) {
            return false;
        }
        $bersih = mb_strtolower(trim($nilai));

        return in_array($bersih, ['t', 'true', 'y', 'yes', 'ya', '1', 'benar'], true);
    }

    /**
     * Menelusuri array 'coordinates' GeoJSON secara rekursif (mendukung Point,
     * LineString, Polygon, maupun MultiPolygon/dengan lubang) dan menerapkan
     * $fn(x, y) ke setiap titik koordinat.
     */
    private function transformKoordinat(array $coords, callable $fn): array
    {
        if ($this->adalahTitikKoordinat($coords)) {
            return $fn((float) $coords[0], (float) $coords[1]);
        }

        return array_map(fn ($c) => $this->transformKoordinat($c, $fn), $coords);
    }

    /** Mengumpulkan semua titik [lng, lat] dari struktur 'coordinates' GeoJSON, seberapa pun dalam nestingnya. */
    private function ratakanKoordinat(array $coords): array
    {
        if ($this->adalahTitikKoordinat($coords)) {
            return [$coords];
        }

        $hasil = [];
        foreach ($coords as $c) {
            if (is_array($c)) {
                $hasil = array_merge($hasil, $this->ratakanKoordinat($c));
            }
        }

        return $hasil;
    }

    private function adalahTitikKoordinat(array $coords): bool
    {
        return isset($coords[0], $coords[1]) && is_numeric($coords[0]) && is_numeric($coords[1]);
    }

    private function hitungCentroid(array $geojson): array
    {
        $titik = $this->ratakanKoordinat($geojson['coordinates'] ?? []);
        if (empty($titik)) {
            return [];
        }

        $lng = array_sum(array_column($titik, 0)) / count($titik);
        $lat = array_sum(array_column($titik, 1)) / count($titik);

        return [$lng, $lat];
    }

    private function hitungVertex(array $geojson): int
    {
        return count($this->ratakanKoordinat($geojson['coordinates'] ?? []));
    }
}