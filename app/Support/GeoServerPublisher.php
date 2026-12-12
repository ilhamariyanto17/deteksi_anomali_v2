<?php

namespace App\Support;

use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Menghubungkan tabel bidang tanah (PostgreSQL/PostGIS) ke GeoServer sebagai
 * PostGIS Data Store, lalu mem-publish layer-nya sebagai WMS & WFS — semua
 * lewat GeoServer REST API (dipanggil dari `php artisan geoserver:publish-layer`,
 * lihat App\Console\Commands\PublishGeoServerLayer).
 *
 * Mendukung DUA target/tabel, karena data checker (`shp_features`) & data
 * validator (`shp_features_validasi`) SENGAJA disimpan di tabel terpisah
 * (lihat migrasi create_shp_features_validasi_table) — tapi keduanya di
 * database yang SAMA, jadi cukup DUA layer (feature type) dari SATU Data
 * Store & SATU workspace yang sama:
 *  - 'asli'     -> tabel shp_features            (config: layer)
 *  - 'validasi' -> tabel shp_features_validasi    (config: layer_validasi)
 * Data Store & workspace (config: store, workspace) dipakai bersama.
 *
 * Kenapa lewat REST API (bukan klik manual di GeoServer Web UI): supaya
 * proses publish layer bisa diulang/diotomasi (mis. saat provisioning server
 * baru atau environment CI), konsisten dengan nama workspace/store/layer di
 * config/geoserver.php, dan terdokumentasi sebagai kode alih-alih langkah
 * manual yang mudah lupa/beda antar environment.
 */
class GeoServerPublisher
{
    private string $restUrl;

    private string $username;

    private string $password;

    private string $workspace;

    /**
     * Definisi tiap target yang bisa dipublish: target => [layer/nativeName,
     * title]. Keduanya SENGAJA memakai Data Store yang sama (config('geoserver.store'))
     * — satu Data Store = satu koneksi ke database, dan kedua tabel berada di
     * database yang sama, jadi tidak perlu Data Store terpisah per tabel
     * (lihat catatan di config/geoserver.php).
     */
    private const TARGET = [
        'asli' => [
            'layer_key' => 'layer',
            'table' => 'shp_features',
            'title' => 'Bidang Tanah (shp_features)',
        ],
        'validasi' => [
            'layer_key' => 'layer_validasi',
            'table' => 'shp_features_validasi',
            'title' => 'Bidang Tanah - Validasi (shp_features_validasi)',
        ],
        // Data lama sementara untuk menu Perbandingan Data Lama — tabel shp_features_pembanding.
        // Difilter token lewat CQL_FILTER di sisi frontend; baris dihapus otomatis saat kedaluwarsa.
        'pembanding' => [
            'layer_key' => 'layer_pembanding',
            'table' => 'shp_features_pembanding',
            'title' => 'Bidang Tanah - Pembanding Sementara (shp_features_pembanding)',
        ],
        // Persil tujuan impor "Data Cleansing" — tabel shp_persil_cleansing.
        'cleansing' => [
            'layer_key' => 'layer_persil_cleansing',
            'table' => 'shp_persil_cleansing',
            'title' => 'Persil Data Cleansing (shp_persil_cleansing)',
        ],
        // Data pendukung POINT (titik overlap/gap) — tabel shp_titik.
        'titik' => [
            'layer_key' => 'layer_titik',
            'table' => 'shp_titik',
            'title' => 'Titik Overlap/Gap (shp_titik)',
        ],
        // Data pendukung LINE (vektor garis) — tabel shp_vektor.
        'vektor' => [
            'layer_key' => 'layer_vektor',
            'table' => 'shp_vektor',
            'title' => 'Vektor Garis (shp_vektor)',
        ],
    ];

    public function __construct()
    {
        $this->restUrl = rtrim((string) config('geoserver.rest_url'), '/');
        $this->username = (string) config('geoserver.username');
        $this->password = (string) config('geoserver.password');
        $this->workspace = (string) config('geoserver.workspace');
    }

    private function http()
    {
        return Http::withBasicAuth($this->username, $this->password)
            ->acceptJson()
            ->timeout(30);
    }

    /**
     * Menjalankan seluruh alur untuk SATU target ('asli' atau 'validasi'):
     * pastikan workspace ada -> buat/update PostGIS Data Store -> publish
     * layer (dari tabel terkait) -> aktif sebagai WMS & WFS. Aman dipanggil
     * berulang (idempotent): resource yang sudah ada akan di-update, bukan
     * gagal karena duplikat.
     *
     * @param  string  $target  'asli' (shp_features, default), 'validasi' (shp_features_validasi), 'cleansing' (shp_persil_cleansing), 'titik' (shp_titik), atau 'vektor' (shp_vektor).
     */
    public function publish(string $target = 'asli'): array
    {
        if (! isset(self::TARGET[$target])) {
            throw new RuntimeException("Target publish GeoServer tidak dikenal: '{$target}'. Gunakan 'asli', 'validasi', 'pembanding', 'cleansing', 'titik', atau 'vektor'.");
        }

        $def = self::TARGET[$target];
        $store = (string) config('geoserver.store');
        $layer = (string) config("geoserver.{$def['layer_key']}");

        $langkah = [];

        $langkah[] = $this->pastikanWorkspace();
        $langkah[] = $this->buatAtauPerbaruiDataStore($store, $def['table']);
        $langkah[] = $this->publishLayer($store, $layer, $def['table'], $def['title']);

        return $langkah;
    }

    /**
     * Menyinkronkan ULANG layer GeoServer dengan struktur tabel database saat ini.
     *
     * Dipakai saat skema tabel berubah SETELAH layer dipublish (contoh nyata:
     * kolom shp_vektor.vip_id di-rename jadi vp_id lewat migrasi, tapi GeoServer
     * masih menyimpan daftar kolom lama sehingga unduhan SHAPE-ZIP ditolak
     * dengan "Requested property: vp_id is not available").
     *
     * Kenapa layer dihapus lalu dibuat ulang (bukan sekadar PUT): daftar atribut
     * feature type di GeoServer tersimpan di katalog dan TIDAK ikut ter-refresh
     * oleh PUT biasa. Layer di aplikasi ini dirender dengan SLD_BODY dari
     * request (bukan style tersimpan), jadi menghapus & membuat ulang layer
     * tidak menghilangkan konfigurasi apa pun; datanya sendiri (tabel PostGIS)
     * tidak tersentuh sama sekali.
     *
     * HANYA dipanggil manual lewat `php artisan geoserver:publish-layer <target> --sinkron`,
     * jangan dari alur unduhan/request pengguna (reset GeoServer sesaat mengganggu semua layer).
     *
     * @param  string  $target  'asli', 'validasi', 'pembanding', 'cleansing', 'titik', atau 'vektor'.
     */
    public function sinkronkan(string $target): array
    {
        if (! isset(self::TARGET[$target])) {
            throw new RuntimeException("Target GeoServer tidak dikenal: '{$target}'.");
        }

        $def = self::TARGET[$target];
        $store = (string) config('geoserver.store');
        $layer = (string) config("geoserver.{$def['layer_key']}");

        $langkah = [];

        $hapus = $this->http()->delete(
            "{$this->restUrl}/workspaces/{$this->workspace}/datastores/{$store}/featuretypes/{$layer}?recurse=true"
        );
        // 404 = layer memang belum ada, tidak masalah — langsung dibuat di bawah.
        if (! $hapus->successful() && $hapus->status() !== 404) {
            throw new RuntimeException("Gagal menghapus layer lama '{$layer}': ".$hapus->body());
        }
        $langkah[] = "Layer lama '{$layer}' dibersihkan dari katalog GeoServer.";

        // SENGAJA hanya membuat ulang layer ini. Data Store dipakai BERSAMA oleh layer
        // bidang, titik & vektor — menimpanya (PUT) atau mereset seluruh GeoServer
        // akan ikut merusak layer lain.
        $langkah[] = $this->publishLayer($store, $layer, $def['table'], $def['title']);

        // Kosongkan cache koneksi GeoServer supaya kolom baru langsung terbaca.
        $this->http()->post("{$this->restUrl}/reset");
        $langkah[] = 'Cache GeoServer di-reset.';

        return $langkah;
    }

    private function pastikanWorkspace(): string
    {
        $cek = $this->http()->get("{$this->restUrl}/workspaces/{$this->workspace}.json");
        if ($cek->successful()) {
            return "Workspace '{$this->workspace}' sudah ada.";
        }

        $resp = $this->http()->withHeaders(['Content-Type' => 'application/json'])
            ->post("{$this->restUrl}/workspaces", [
                'workspace' => ['name' => $this->workspace],
            ]);

        if (! $resp->successful()) {
            throw new RuntimeException("Gagal membuat workspace '{$this->workspace}': ".$resp->body());
        }

        return "Workspace '{$this->workspace}' berhasil dibuat.";
    }

    /**
     * Membuat (atau memperbarui, kalau sudah ada) PostGIS Data Store yang
     * menunjuk ke database tempat tabel `$table` berada — parameter koneksi
     * diambil dari config/geoserver.php (db.*), yang secara default sama
     * dengan koneksi 'pgsql' Laravel sendiri (lihat .env DB_*). Data Store
     * ini DIPAKAI BERSAMA oleh layer 'asli' & 'validasi' (satu Data Store =
     * satu koneksi database, kedua tabel di database yang sama) — parameter
     * `$table` di sini hanya untuk pesan log, bukan bagian dari payload.
     */
    private function buatAtauPerbaruiDataStore(string $store, string $table): string
    {
        $db = config('geoserver.db');

        $payload = [
            'dataStore' => [
                'name' => $store,
                'connectionParameters' => [
                    'entry' => [
                        ['@key' => 'dbtype', '$' => 'postgis'],
                        ['@key' => 'host', '$' => $db['host']],
                        ['@key' => 'port', '$' => (string) $db['port']],
                        ['@key' => 'database', '$' => $db['database']],
                        ['@key' => 'schema', '$' => $db['schema']],
                        ['@key' => 'user', '$' => $db['username']],
                        ['@key' => 'passwd', '$' => $db['password']],
                        // Penting untuk performa: GeoServer memakai connection
                        // pool sendiri (bukan lewat Laravel), jadi validasi
                        // koneksi & pooling diatur di sini, bukan .env Laravel.
                        ['@key' => 'validate connections', '$' => 'true'],
                        ['@key' => 'Expose primary keys', '$' => 'true'],
                    ],
                ],
            ],
        ];

        $cek = $this->http()->get("{$this->restUrl}/workspaces/{$this->workspace}/datastores/{$store}.json");
        $existing = $cek->successful();

        $resp = $existing
            ? $this->http()->withHeaders(['Content-Type' => 'application/json'])
                ->put("{$this->restUrl}/workspaces/{$this->workspace}/datastores/{$store}", $payload)
            : $this->http()->withHeaders(['Content-Type' => 'application/json'])
                ->post("{$this->restUrl}/workspaces/{$this->workspace}/datastores", $payload);

        if (! $resp->successful()) {
            throw new RuntimeException("Gagal membuat/memperbarui data store '{$store}' (tabel {$table}): ".$resp->body());
        }

        return $existing
            ? "Data store '{$store}' (tabel {$table}) berhasil diperbarui."
            : "Data store '{$store}' (tabel {$table}) berhasil dibuat.";
    }

    /**
     * Publish tabel `$table` dari data store di atas sebagai layer
     * (feature type) GeoServer bernama `$layer` — ini yang membuatnya otomatis
     * tersedia lewat WMS (GetMap/GetFeatureInfo) & WFS (GetFeature) sekaligus,
     * tanpa konfigurasi tambahan (GeoServer menyediakan keduanya untuk setiap
     * feature type vector secara default).
     */
    private function publishLayer(string $store, string $layer, string $table, string $title): string
    {
        $payload = [
            'featureType' => [
                'name' => $layer,
                'nativeName' => $table,
                'title' => $title,
                'srs' => 'EPSG:4326',
                // PENTING: 'attributes' SENGAJA TIDAK diisi di sini. Kalau key
                // 'attributes' dikirim ke GeoServer REST API, GeoServer
                // menganggapnya sebagai daftar kolom yang OTORITATIF — artinya
                // HANYA kolom yang disebutkan yang akan dipublish, kolom lain
                // (nib, kecamatan, id, luas_tertulis, dst) akan disembunyikan
                // dari layer walau ada di tabel. Dengan membiarkannya kosong,
                // GeoServer meng-introspeksi SEMUA kolom tabel secara otomatis
                // (termasuk kolom baru yang ditambahkan di migrasi berikutnya,
                // tanpa perlu update kode ini lagi).
            ],
        ];

        $cek = $this->http()->get(
            "{$this->restUrl}/workspaces/{$this->workspace}/datastores/{$store}/featuretypes/{$layer}.json"
        );
        $existing = $cek->successful();

        // 'recalculate=nativebbox,attributes' memaksa GeoServer membaca ULANG
        // struktur kolom & bounding box dari tabel sumber saat ini — perlu
        // dipanggil ulang tiap kali skema tabel berubah (mis. kolom baru) atau
        // untuk MEMPERBAIKI layer yang sebelumnya kadung dipublish dengan
        // attribute list yang salah/terbatas (lihat catatan di atas).
        $endpoint = "{$this->restUrl}/workspaces/{$this->workspace}/datastores/{$store}/featuretypes"
            .($existing ? "/{$layer}" : '')
            .'?recalculate=nativebbox,attributes';

        $resp = $existing
            ? $this->http()->withHeaders(['Content-Type' => 'application/json'])->put($endpoint, $payload)
            : $this->http()->withHeaders(['Content-Type' => 'application/json'])->post($endpoint, $payload);

        if (! $resp->successful()) {
            throw new RuntimeException("Gagal publish layer '{$layer}' (tabel {$table}): ".$resp->body());
        }

        return $existing
            ? "Layer '{$this->workspace}:{$layer}' berhasil diperbarui & atributnya disinkronkan ulang dari tabel {$table} (WMS & WFS aktif)."
            : "Layer '{$this->workspace}:{$layer}' berhasil dipublish dari tabel {$table} dengan seluruh kolomnya (WMS & WFS aktif).";
    }
}