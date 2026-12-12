<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Koneksi GeoServer
    |--------------------------------------------------------------------------
    |
    | Semua nilai ini diekspos ke frontend lewat GET /api/peta/layers, supaya
    | frontend TIDAK perlu meng-hardcode URL/workspace/layer GeoServer sendiri
    | (satu sumber kebenaran di backend). URL publik (base_url) adalah yang
    | dipakai browser; rest_url dipakai server-side saja (artisan command
    | geoserver:publish-layer) untuk membuat datastore & publish layer lewat
    | GeoServer REST API.
    |
    */

    // URL publik GeoServer yang bisa diakses langsung oleh browser (WMS/WFS).
    'base_url' => env('GEOSERVER_URL', '103.233.103.22:8090/geodilans'),

    // Endpoint REST admin GeoServer (dipakai server-side untuk otomasi publish).
    'rest_url' => env('GEOSERVER_REST_URL', env('GEOSERVER_URL', '103.233.103.22:8090/geodilans').'/rest'),

    'username' => env('GEOSERVER_USERNAME', 'admin'),
    'password' => env('GEOSERVER_PASSWORD', 'geoserver'),

    'workspace' => env('GEOSERVER_WORKSPACE', 'bpn_geodashboard'),

    // Nama PostGIS Data Store di dalam workspace di atas.
    'store' => env('GEOSERVER_STORE', 'shp_features_store'),

    // Nama layer yang dipublish dari tabel shp_features.
    'layer' => env('GEOSERVER_LAYER', 'shp_features'),

    /*
    |--------------------------------------------------------------------------
    | Layer kedua: shp_features_validasi
    |--------------------------------------------------------------------------
    |
    | Data KEMBAR hasil impor user ber-type "validator" (lihat migrasi
    | create_shp_features_validasi_table & model ShpFeatureValidasi) — tabel
    | TERPISAH dari shp_features, tapi TETAP di database yang SAMA. Sebuah
    | Data Store GeoServer adalah koneksi ke satu DATABASE (bukan ke satu
    | tabel), jadi layer ini SENGAJA memakai Data Store yang sama dengan
    | shp_features di atas ('store', bukan store baru) — cukup publish
    | feature type kedua yang nativeName-nya menunjuk ke tabel berbeda.
    | Menambah Data Store baru untuk tabel di database yang sama hanya akan
    | membuka connection pool kedua ke DB yang sama tanpa manfaat.
    |
    | BerandaController/PetaController BELUM membaca dari layer ini (lihat
    | catatan di migrasi shp_features_validasi) — publish layer di sini HANYA
    | membuatnya tersedia lewat WMS/WFS di GeoServer; menampilkannya di peta
    | admin adalah langkah terpisah (update PetaController::layers() supaya
    | ikut mengembalikan konfigurasi 'geoserver_validasi' ke frontend, plus
    | <WMSTileLayer> kedua di halaman Peta).
    */
    'layer_validasi' => env('GEOSERVER_LAYER_VALIDASI', 'shp_features_validasi'),

    /*
    |--------------------------------------------------------------------------
    | Layer ketiga: shp_titik (data pendukung bertipe POINT)
    |--------------------------------------------------------------------------
    |
    | Titik overlap/gap hasil impor SHP bertipe Point (tabel shp_titik, satu
    | tabel untuk checker & validator — dibedakan kolom `tipe_data`). Sama
    | seperti layer_validasi: memakai Data Store yang SAMA ('store') karena
    | tabelnya ada di database yang sama, cukup feature type ketiga.
    */
    'layer_titik' => env('GEOSERVER_LAYER_TITIK', 'shp_titik'),

    /*
    |--------------------------------------------------------------------------
    | Layer pembanding: shp_features_pembanding (menu Perbandingan Data Lama)
    |--------------------------------------------------------------------------
    |
    | Bidang dari SHP data lama yang diunggah SEMENTARA untuk dibandingkan dengan
    | data project. Memakai Data Store yang sama ('store'); frontend memfilter
    | baris miliknya dengan CQL_FILTER "token='...'". Publish sekali dengan:
    |   php artisan geoserver:publish-layer pembanding
    */
    'layer_pembanding' => env('GEOSERVER_LAYER_PEMBANDING', 'shp_features_pembanding'),

    /*
    |--------------------------------------------------------------------------
    | Layer persil cleansing: shp_persil_cleansing (tujuan impor "Data Cleansing")
    |--------------------------------------------------------------------------
    |
    | Persil yang diimpor dengan pilihan "Data Cleansing" di halaman Impor Data
    | (tabel shp_persil_cleansing, skema = shp_features). Memakai Data Store yang
    | SAMA ('store') karena tabelnya di database yang sama. Publish sekali dengan:
    |   php artisan geoserver:publish-layer cleansing
    */
    'layer_persil_cleansing' => env('GEOSERVER_LAYER_PERSIL_CLEANSING', 'shp_persil_cleansing'),

    /*
    |--------------------------------------------------------------------------
    | Layer keempat: shp_vektor (data pendukung bertipe LINE / garis)
    |--------------------------------------------------------------------------
    |
    | Vektor garis hasil impor SHP bertipe PolyLine (tabel shp_vektor, satu
    | tabel untuk checker & validator — dibedakan kolom `tipe_data`). Sama
    | seperti layer_titik: memakai Data Store yang SAMA ('store').
    */
    'layer_vektor' => env('GEOSERVER_LAYER_VEKTOR', 'shp_vektor'),

    /*
    |--------------------------------------------------------------------------
    | Layer basemap: Citra UAV
    |--------------------------------------------------------------------------
    |
    | BELUM ADA DATANYA — ini baru menyiapkan SLOT konfigurasinya. Kalau nanti
    | citra hasil UAV/drone sudah dipublish sebagai layer raster (coverage) di
    | GeoServer, cukup isi GEOSERVER_LAYER_UAV di .env dengan nama layer-nya
    | (mis. "citra_uav_2026") — otomatis akan ikut terkirim ke frontend lewat
    | GET /api/peta/layers (field `geoserver_uav`, lihat PetaController) &
    | langsung bisa dipilih dari dropdown Basemap di halaman Peta admin (opsi
    | "Citra UAV" di MapView.jsx). Selama env ini kosong (default), opsi
    | tersebut otomatis jatuh kembali ke citra satelit dengan catatan kecil
    | di peta, BUKAN error atau peta kosong.
    |
    | Beda dengan 'layer'/'layer_validasi' di atas (vektor, dari tabel
    | PostGIS di database yang sama): layer ini RASTER (foto), jadi biasanya
    | dipublish dari GeoServer Coverage Store (mis. file GeoTIFF hasil
    | mosaic UAV) — BUKAN dari Data Store 'store' di atas — jadi sengaja
    | tidak dikaitkan ke 'store' seperti 'layer_validasi'.
    */
    'layer_uav' => env('GEOSERVER_LAYER_UAV'),

    /*
    |--------------------------------------------------------------------------
    | Ortofoto per desa (peta Penilaian Kantah)
    |--------------------------------------------------------------------------
    |
    | Layer ortofoto dipublish di instance GeoServer tersendiri (bukan yang berisi
    | shp_features), workspace "anomali", satu layer per desa dengan nama
    | {NAMA_DESA}_NB (spasi diganti garis bawah), mis. RANCAEKEK_WETAN_NB.
    | Peta Penilaian Kantah memilih layer menurut desa klaim yang sedang dibuka
    | (lihat OrtofotoController); desa tanpa layer memakai citra satelit bawaan.
    |
    | Menambah desa baru: tambahkan nama layer-nya di 'layers' (atau di .env,
    | GEOSERVER_ORTOFOTO_LAYERS dipisah koma), tanpa mengubah kode frontend.
    | Browser memanggil GeoServer langsung lewat WMS, jadi base_url harus bisa
    | dijangkau dari komputer pengguna (di server isi dengan alamat publiknya).
    */
    'ortofoto' => [
        'base_url' => env('GEOSERVER_ORTOFOTO_URL', 'http://103.233.103.22:8090/geodilans'),
        'workspace' => env('GEOSERVER_ORTOFOTO_WORKSPACE', 'anomali'),
        'suffix' => env('GEOSERVER_ORTOFOTO_SUFFIX', '_NB'),
        // Foto udara jauh lebih kecil sebagai JPEG. 'image/vnd.jpeg-png' (bawaan GeoServer) mengirim JPEG untuk tile
        // yang terisi penuh dan PNG hanya untuk tile di tepi cakupan yang butuh transparansi. Isi 'image/png' untuk kembali ke semula.
        'format' => env('GEOSERVER_ORTOFOTO_FORMAT', 'image/vnd.jpeg-png'),
        'layers' => array_values(array_filter(array_map('trim', explode(',', (string) env(
            'GEOSERVER_ORTOFOTO_LAYERS',
            'BANJARAN_NB,CANGKUANG_NB,CIMEKAR_NB,RANCAEKEK_WETAN_NB,'
            // Bekasi
            .'DesaSukasejati_KecCikarangSelatan,Desa_Kertasari,Desa_Sukalaksana,Desa_sukaasih'
        ))))),
    ],

    // Kredensial database yang dipakai GeoServer untuk terhubung ke
    // PostGIS Data Store (biasanya sama dengan koneksi 'pgsql' Laravel).
    'db' => [
        'host' => env('DB_HOST', '127.0.0.1'),
        'port' => env('DB_PORT', '5432'),
        'database' => env('DB_DATABASE', 'bpn_geodashboard'),
        'schema' => env('DB_SCHEMA', 'public'),
        'username' => env('DB_USERNAME', 'postgres'),
        'password' => env('DB_PASSWORD', ''),
    ],
];