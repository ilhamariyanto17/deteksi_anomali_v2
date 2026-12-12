<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\DB;

class ShpFeature extends Model
{
    use HasFactory;

    /**
     * `id` (PK) BUKAN angka auto-increment dan BUKAN lagi sama persis dengan
     * kolom ID di file SHP: untuk ID kembar, `id` diberi akhiran ("123",
     * "123~2", "123~3", ...) supaya tetap unik (lihat siapkanIdFitur() di
     * ShpImportService). ID ASLI dari SHP disimpan di kolom `shp_id` (boleh
     * kembar) — pakai `shp_id` untuk menampilkan/mencari ID Persil, dan `id`
     * hanya sebagai penunjuk baris.
     */
    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = [
        'id', 'shp_id',
        'dataset_id', 'upload_id',
        'kode_wilayah', 'kecamatan', 'kelurahan', 'tipe_hak', 'tipe_produk', 'tahun', 'nib',
        'luas_tertulis', 'luas_peta', 'sumber_geom', 'alat_ukur', 'penggunaan', 'metode_ukur',
        'overlap_ga', 'overlap', 'gap', 'other', 'batas_adm', 'luas_su', 'lu_tdk_wajib', 'non_bidang', 'bid_tdk_tepat',
        'luas_seragam', 'keterangan', 'acc_foto',
        'center_lat', 'center_lng', 'jumlah_vertex',
        'selisih_luas', 'selisih_persen', 'status_anomali', 'tingkat_keparahan', 'jenis_anomali',
        // Kolom boolean per jenis anomali (lihat KOLOM_JENIS_ANOMALI) — dipakai
        // GeoServer/CQL_FILTER untuk memfilter peta, karena kolom `jenis_anomali`
        // (JSON) di atas tidak bisa difilter langsung lewat CQL.
        'anomali_overlap_gap', 'anomali_non_bidang', 'anomali_luar_adm', 'anomali_bidang_tdk_tepat',
        'anomali_luas_tdk_sesuai_su', 'anomali_bentuk_tdk_seragam', 'anomali_luas_tdk_wajar',
        // ID Persil kembar (lihat migrasi add_duplikat_id_columns): flag + penanda grup.
        'anomali_id_duplikat', 'grup_duplikat',
        'anomali_nib_duplikat', 'grup_nib',
        'anomali_geometri_duplikat', 'grup_geometri', 'geom_hash',
    ];

    protected $casts = [
        'overlap' => 'boolean', 'gap' => 'boolean',
        'jenis_anomali' => 'array',
        'anomali_id_duplikat' => 'boolean',
        'anomali_nib_duplikat' => 'boolean',
        'anomali_geometri_duplikat' => 'boolean',
    ];

    /**
     * Scope: sertakan geometry (kolom PostGIS `geom`) dalam bentuk GeoJSON
     * text pada select, lewat ST_AsGeoJSON(). Geometry TIDAK di-select secara
     * default (query list/tabel besar tidak perlu geometry sama sekali —
     * rendering massal dilakukan GeoServer lewat WMS), jadi scope ini hanya
     * dipakai saat memang perlu mengembalikan satu/beberapa fitur lengkap
     * dengan bentuknya (mis. endpoint fallback tanpa GeoServer, atau ekspor).
     */
    public function scopeDenganGeometri(Builder $query): Builder
    {
        return $query->addSelect([
            'shp_features.*',
            DB::raw('ST_AsGeoJSON(geom) as geom_geojson'),
        ]);
    }

    /** Scope: batasi ke fitur yang memang punya geometry (geom IS NOT NULL). */
    public function scopePunyaGeometri(Builder $query): Builder
    {
        return $query->whereNotNull('geom');
    }

    /**
     * Accessor: decode kolom `geom_geojson` (hasil ST_AsGeoJSON via
     * scopeDenganGeometri) menjadi array GeoJSON, kompatibel dengan pemakaian
     * lama `$feature->geometry`. Bernilai null jika query tidak memakai
     * scopeDenganGeometri() / fitur tidak punya geometry.
     */
    public function getGeometryAttribute(): ?array
    {
        $raw = $this->attributes['geom_geojson'] ?? null;

        return $raw ? json_decode($raw, true) : null;
    }

    /** Label manusiawi untuk tiap kode jenis anomali (dipakai di frontend & ekspor CSV). */
    public const LABEL_JENIS_ANOMALI = [
        'overlap_gap' => 'Overlap-gap',
        'non_bidang' => 'Non Bidang',
        'luar_adm' => 'Di luar ADM',
        'bidang_tdk_tepat' => 'Bidang tidak tepat',
        'luas_tdk_sesuai_su' => 'Luas tidak sesuai SU',
        'bentuk_tdk_seragam' => 'Bentuk bidang tidak seragam',
        'luas_tdk_wajar' => 'Luas bidang tidak wajar',
        // Berbeda dari 7 jenis di atas (dari atribut SHP): jenis ini muncul dari
        // membandingkan ANTAR-BARIS (shp_id sama) — lihat PenandaDuplikat.
        'id_duplikat' => 'ID Persil duplikat',
        'nib_duplikat' => 'NIB duplikat',
        'geometri_duplikat' => 'Geometri duplikat',
    ];

    /**
     * Kode jenis anomali -> nama kolom boolean scalar-nya (lihat migrasi
     * add_jenis_anomali_flags_to_shp_features). Satu sumber kebenaran dipakai
     * baik oleh ShpImportService (mengisi kolomnya saat impor) maupun
     * PetaController (merakit CQL_FILTER WMS & filter tabel Eloquent) —
     * supaya kalau kode/kolom berubah, cukup diubah di satu tempat ini.
     */
    /**
     * Daftar kolom eksplisit yang SAMA-SAMA ada (dan dipakai aplikasi) di
     * `shp_features` maupun `shp_features_validasi` — dipakai BerandaController
     * saat menggabungkan kedua tabel lewat UNION ALL (lihat
     * BerandaController::queryGabungan()).
     *
     * PENTING: UNION (ALL) di PostgreSQL mencocokkan kolom berdasarkan URUTAN
     * POSISI, bukan nama — dan urutan kolom FISIK kedua tabel ini TIDAK SAMA,
     * karena `shp_features` terbentuk dari 5 migrasi ALTER TABLE bertahap
     * (kolom jenis_anomali/status_anomali/tingkat_keparahan, kolom geom
     * PostGIS, dan 7 kolom boolean anomali_* semuanya ditambahkan belakangan
     * di ujung tabel), sedangkan `shp_features_validasi` dibuat sekali jadi
     * dalam satu migrasi dengan urutan kolom yang berbeda. Karena itu KEDUA
     * sisi query UNION harus SELALU pakai ->select(self::KOLOM_UNTUK_UNION)
     * eksplisit ini (BUKAN `select('*')`), supaya posisi kolom kedua sisi
     * union selalu cocok. Kolom lama `geometry` (JSON, peninggalan sebelum
     * migrasi ke PostGIS) sengaja TIDAK diikutkan karena sudah tidak dipakai
     * ($fillable) dan tidak ada di shp_features_validasi.
     */
    public const KOLOM_UNTUK_UNION = [
        'id', 'dataset_id', 'upload_id',
        'kode_wilayah', 'kecamatan', 'kelurahan', 'tipe_hak', 'tipe_produk', 'tahun', 'nib',
        'luas_tertulis', 'luas_peta', 'luas_su', 'sumber_geom', 'alat_ukur', 'penggunaan', 'metode_ukur',
        'overlap_ga', 'overlap', 'gap', 'other', 'batas_adm', 'lu_tdk_wajib', 'non_bidang', 'bid_tdk_tepat', 'luas_seragam', 'keterangan', 'acc_foto',
        'center_lat', 'center_lng', 'jumlah_vertex',
        'selisih_luas', 'selisih_persen', 'status_anomali', 'tingkat_keparahan', 'jenis_anomali',
        'anomali_overlap_gap', 'anomali_non_bidang', 'anomali_luar_adm', 'anomali_bidang_tdk_tepat',
        'anomali_luas_tdk_sesuai_su', 'anomali_bentuk_tdk_seragam', 'anomali_luas_tdk_wajar',
        'shp_id', 'grup_duplikat', 'anomali_id_duplikat',
        'anomali_nib_duplikat', 'grup_nib', 'anomali_geometri_duplikat', 'grup_geometri',
        'created_at', 'updated_at',
    ];

    public const KOLOM_JENIS_ANOMALI = [
        'overlap_gap' => 'anomali_overlap_gap',
        'non_bidang' => 'anomali_non_bidang',
        'luar_adm' => 'anomali_luar_adm',
        'bidang_tdk_tepat' => 'anomali_bidang_tdk_tepat',
        'luas_tdk_sesuai_su' => 'anomali_luas_tdk_sesuai_su',
        'bentuk_tdk_seragam' => 'anomali_bentuk_tdk_seragam',
        'luas_tdk_wajar' => 'anomali_luas_tdk_wajar',
        'id_duplikat' => 'anomali_id_duplikat',
        'nib_duplikat' => 'anomali_nib_duplikat',
        'geometri_duplikat' => 'anomali_geometri_duplikat',
    ];

    /**
     * Jenis anomali hasil MEMBANDINGKAN ANTAR-BARIS (persil kembar). Ketiganya
     * sengaja TIDAK ditampilkan di dashboard (Beranda admin, Beranda user,
     * landing publik, kartu akurasi) — hanya muncul di halaman Impor Data
     * (dropdown filter "Daftar Bidang" & kartu "Rincian Anomali per Jenis").
     * Lihat labelJenisAnomaliDashboard().
     */
    public const JENIS_DUPLIKAT = ['id_duplikat', 'nib_duplikat', 'geometri_duplikat'];

    /**
     * LABEL_JENIS_ANOMALI tanpa jenis duplikat — dipakai semua perhitungan yang
     * ditampilkan di dashboard. Peta, Impor Data, dan Validator tetap memakai
     * LABEL_JENIS_ANOMALI penuh.
     *
     * @return array<string,string>
     */
    public static function labelJenisAnomaliDashboard(): array
    {
        return array_diff_key(self::LABEL_JENIS_ANOMALI, array_flip(self::JENIS_DUPLIKAT));
    }

    /**
     * Rekap bidang tidak tepat menurut sifatnya (sistematik / non-sistematik),
     * dihitung LANGSUNG dari kolom `keterangan` (teks berisi token dipisah ";",
     * mis. "overlap:otomatis; non-sistematik") — tanpa kolom tambahan.
     *
     * Pencocokan per TOKEN UTUH (regex PostgreSQL), karena kata "sistematik" juga
     * ada di dalam "non-sistematik". Bila dua-duanya ada, dihitung non-sistematik.
     * HANYA bidang yang punya keterangan itu yang dihitung — bidang tidak tepat
     * tanpa keterangan tidak ikut.
     *
     * $query boleh query Eloquent (mis. relasi features()->getQuery()) atau query
     * builder biasa (mis. gabungan di BerandaController); pembatasan akses
     * (dataset/kantah) sudah dipasang oleh pemanggil. Saringan
     * anomali_bidang_tdk_tepat dipasang dulu, jadi regex hanya jalan di baris itu.
     *
     * @return array{total:int, sistematik:int, non_sistematik:int}
     */
    public static function rekapSifatBidTdkTepat($query): array
    {
        $dasar = $query instanceof \Illuminate\Database\Eloquent\Builder ? $query->toBase() : clone $query;

        $nonSistematik = "keterangan ~* '(^|;)[[:space:]]*non[-_[:space:]]*sistematik[[:space:]]*(;|$)'";
        $sistematik = "keterangan ~* '(^|;)[[:space:]]*sistematik[[:space:]]*(;|$)'";

        $baris = $dasar->reorder()
            ->where('anomali_bidang_tdk_tepat', true)
            ->whereNotNull('keterangan')
            ->selectRaw(
                "COUNT(*) FILTER (WHERE {$nonSistematik}) AS non_sistematik, "
                ."COUNT(*) FILTER (WHERE {$sistematik} AND NOT ({$nonSistematik})) AS sistematik"
            )
            ->first();

        $jumlahSistematik = (int) ($baris->sistematik ?? 0);
        $jumlahNon = (int) ($baris->non_sistematik ?? 0);

        return [
            'total' => $jumlahSistematik + $jumlahNon,
            'sistematik' => $jumlahSistematik,
            'non_sistematik' => $jumlahNon,
        ];
    }

    /**
     * Kelompok Overlap-gap dibaca dari kolom `overlap_ga` (OVERLAPGAP di SHP), nilainya dipisah
     * koma bila lebih dari satu jenis, mis. "overlap", "gap", "sliver", "polygon with hole",
     * "overlap,gap". Tiga kelompok yang SALING LEPAS (satu bidang hanya masuk satu):
     *  - overlap     : memuat "overlap" tanpa "gap" (boleh disertai OTHER, mis. hole/sliver)
     *  - gap         : memuat "gap" tanpa "overlap" (boleh disertai OTHER)
     *  - overlap_gap : sisanya — memuat keduanya, atau tidak memuat keduanya (mis. hanya OTHER)
     * Jumlah ketiganya = jumlah bidang berflag anomali_overlap_gap.
     */
    private const POLA_ADA_OVERLAP = '(^|,)[[:space:]]*overlap[[:space:]]*(,|$)';

    private const POLA_ADA_GAP = '(^|,)[[:space:]]*gap[[:space:]]*(,|$)';

    /** Nama jenis per bidang: "Overlap", "Gap", atau "Overlap-gap", diikuti isi OTHER bila ada. */
    public static function labelOverlapGap(?string $overlapGa): string
    {
        $token = array_values(array_filter(array_map('trim', explode(',', (string) $overlapGa))));
        $kecil = array_map('strtolower', $token);
        $o = in_array('overlap', $kecil, true);
        $g = in_array('gap', $kecil, true);
        $label = $o && ! $g ? 'Overlap' : ($g && ! $o ? 'Gap' : 'Overlap-gap');
        // Penanda boolean dari data lama ("true", "ya", dst) tidak ikut ditampilkan.
        $lain = array_filter($token, fn ($t) => ! in_array(strtolower($t), ['overlap', 'gap', 'true', 't', 'ya', 'y', '1'], true));

        return $lain ? $label.' ('.implode(', ', $lain).')' : $label;
    }

    /** Cara perbaikan dibaca dari kata "manual" / "otomatis" di kolom `keterangan`. */
    private const POLA_CARA_MANUAL = '(^|[^a-z])manual([^a-z]|$)';

    private const POLA_CARA_OTOMATIS = '(^|[^a-z])otomatis([^a-z]|$)';

    /**
     * Kondisi SQL (PostgreSQL, kolom tanpa alias tabel) tiap kelompok overlap-gap.
     * Dipakai juga oleh RingkasanBeranda supaya angkanya sama persis.
     *
     * @return array{overlap_gap:string, overlap:string, gap:string, manual:string, otomatis:string}
     */
    public static function kondisiOverlapGap(): array
    {
        $teks = "COALESCE(overlap_ga, '')";
        $adaOverlap = "{$teks} ~* '".self::POLA_ADA_OVERLAP."'";
        $adaGap = "{$teks} ~* '".self::POLA_ADA_GAP."'";
        $overlap = "{$adaOverlap} AND NOT ({$adaGap})";
        $gap = "{$adaGap} AND NOT ({$adaOverlap})";
        $manual = "COALESCE(keterangan, '') ~* '".self::POLA_CARA_MANUAL."'";
        $otomatis = "COALESCE(keterangan, '') ~* '".self::POLA_CARA_OTOMATIS."'";

        return [
            'overlap' => "(anomali_overlap_gap = true AND {$overlap})",
            'gap' => "(anomali_overlap_gap = true AND {$gap})",
            'overlap_gap' => "(anomali_overlap_gap = true AND NOT ({$overlap}) AND NOT ({$gap}))",
            'manual' => "({$manual})",
            'otomatis' => "({$otomatis} AND NOT ({$manual}))",
        ];
    }

    /**
     * Rekap Overlap-gap / Overlap / Gap menurut cara perbaikannya (manual / otomatis), dihitung dari
     * BIDANG TANAH. Kelompok dari kolom `overlap_ga` (lihat kondisiOverlapGap()), cara perbaikan
     * dari kolom `keterangan`. Dalam satu kelompok, bidang hanya masuk SATU kolom:
     *  - manual   : keterangan memuat "manual"
     *  - otomatis : keterangan memuat "otomatis" dan TIDAK memuat "manual"
     *  - lainnya  : keterangan tidak memuat keduanya
     *
     * $query = query Eloquent (relasi features()->getQuery()) atau query builder
     * gabungan (BerandaController::queryGabungan) yang SUDAH dibatasi akses
     * (dataset / kantah) oleh pemanggil.
     *
     * @return array{total:int, overlap_gap:array, overlap:array, gap:array}
     */
    public static function rekapOverlapGapKeterangan($query): array
    {
        $dasar = $query instanceof \Illuminate\Database\Eloquent\Builder ? $query->toBase() : clone $query;

        $kondisi = self::kondisiOverlapGap();
        $kelompok = ['overlap_gap' => 'Overlap-gap', 'overlap' => 'Overlap', 'gap' => 'Gap'];

        $select = [];
        foreach (array_keys($kelompok) as $kode) {
            $select[] = "COUNT(*) FILTER (WHERE {$kondisi[$kode]}) AS {$kode}_total";
            $select[] = "COUNT(*) FILTER (WHERE {$kondisi[$kode]} AND {$kondisi['manual']}) AS {$kode}_manual";
            $select[] = "COUNT(*) FILTER (WHERE {$kondisi[$kode]} AND {$kondisi['otomatis']}) AS {$kode}_otomatis";
        }

        $baris = $dasar->reorder()->selectRaw(implode(', ', $select))->first();

        $hasil = [];
        foreach ($kelompok as $kode => $label) {
            $total = (int) ($baris->{$kode.'_total'} ?? 0);
            $manual = (int) ($baris->{$kode.'_manual'} ?? 0);
            $otomatis = (int) ($baris->{$kode.'_otomatis'} ?? 0);

            $hasil[$kode] = [
                'label' => $label,
                'total' => $total,
                'manual' => $manual,
                'otomatis' => $otomatis,
                'lainnya' => max(0, $total - $manual - $otomatis),
            ];
        }

        return ['total' => $hasil['overlap_gap']['total'] + $hasil['overlap']['total'] + $hasil['gap']['total']] + $hasil;
    }

    public function dataset(): BelongsTo
    {
        return $this->belongsTo(ShpDataset::class, 'dataset_id');
    }

    public function upload(): BelongsTo
    {
        return $this->belongsTo(ShpUpload::class, 'upload_id');
    }

    /**
     * Representasi GeoJSON Feature, siap dipakai Leaflet (L.geoJSON).
     * Hanya berisi geometry kalau query sebelumnya memakai scopeDenganGeometri()
     * — kalau tidak, 'geometry' akan bernilai null (dipakai untuk kasus di
     * mana geometry sengaja tidak diambil, mis. pratinjau ringan).
     */
    public function toGeoJsonFeature(): array
    {
        return [
            'type' => 'Feature',
            'geometry' => $this->geometry,
            'properties' => $this->toAtributArray(),
        ];
    }

    /**
     * Atribut BPN (NIB, kecamatan, kelurahan, tipe hak, luas, status anomali,
     * dst) TANPA geometry — dipakai untuk endpoint tabel/daftar bidang yang
     * bisa berisi ratusan ribu baris. Rendering peta untuk kasus ini
     * dilakukan GeoServer (WMS); geometry per-baris hanya diambil terpisah
     * lewat WFS saat pengguna benar-benar memilih satu baris (lihat
     * PetaController::fiturSatuan / frontend src/api/geoserver.js).
     */
    public function toAtributArray(): array
    {
        return [
            'id' => $this->id,
            // ID Persil ASLI dari SHP (boleh kembar). Untuk baris lama yang belum
            // terisi, jatuh balik ke `id` yang dulunya memang sama.
            'shp_id' => $this->shp_id ?? $this->id,
            'anomali_id_duplikat' => (bool) $this->anomali_id_duplikat,
            'grup_duplikat' => $this->grup_duplikat,
            'anomali_nib_duplikat' => (bool) $this->anomali_nib_duplikat,
            'anomali_geometri_duplikat' => (bool) $this->anomali_geometri_duplikat,
            'dataset_id' => $this->dataset_id,
            'nib' => $this->nib,
            'kode_wilayah' => $this->kode_wilayah,
            'kecamatan' => $this->kecamatan,
            'kelurahan' => $this->kelurahan,
            'tipe_hak' => $this->tipe_hak,
            'tipe_produk' => $this->tipe_produk,
            'tahun' => $this->tahun,
            'luas_tertulis' => $this->luas_tertulis,
            'luas_peta' => $this->luas_peta,
            'luas_su' => $this->luas_su,
            'selisih_luas' => $this->selisih_luas,
            'selisih_persen' => $this->selisih_persen,
            'status_anomali' => $this->status_anomali,
            'tingkat_keparahan' => $this->tingkat_keparahan,
            'jenis_anomali' => $this->jenis_anomali ?? [],
            'jenis_anomali_label' => array_map(
                fn ($kode) => $kode === 'overlap_gap'
                    ? self::labelOverlapGap($this->overlap_ga)
                    : (self::LABEL_JENIS_ANOMALI[$kode] ?? $kode),
                $this->jenis_anomali ?? []
            ),
            // Nilai TEKS ASLI dari kolom OVERLAP_GA di file SHP (mis. "overlap",
            // "duplicate", "gap", "sliver", "polygon with hole", dst) — dikirim
            // apa adanya (bukan cuma flag true/false) supaya frontend bisa
            // menampilkan JENIS overlap-gap yang sebenarnya terjadi saat
            // anomali_overlap_gap = true, bukan cuma label generik "Overlap-gap".
            'overlap_ga' => $this->overlap_ga,
            'overlap' => $this->overlap,
            'gap' => $this->gap,
            'other' => $this->other,
            'luas_seragam' => $this->luas_seragam,
            'acc_foto' => $this->acc_foto,
            'center_lat' => $this->center_lat,
            'center_lng' => $this->center_lng,
            'jumlah_vertex' => $this->jumlah_vertex,
        ];
    }
}