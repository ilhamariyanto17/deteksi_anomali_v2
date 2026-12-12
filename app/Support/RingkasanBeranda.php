<?php

namespace App\Support;

use App\Models\ShpFeature;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use InvalidArgumentException;

/**
 * Menghitung & menyimpan tabel ringkasan Beranda (`ringkasan_beranda`).
 *
 * Dipanggil:
 *  - setelah impor bidang tanah berhasil (ShpImportService::proses()),
 *    hanya untuk dataset + sumber yang baru berubah;
 *  - oleh `php artisan beranda:bangun-ringkasan` untuk membangun ulang semuanya
 *    (pertama kali sesudah migrasi, atau setelah anomali:hitung-ulang).
 *
 * Penghapusan dataset TIDAK perlu kode di sini: foreign key tabel ringkasan
 * memakai cascadeOnDelete, jadi barisnya ikut terhapus oleh database.
 *
 * Definisi hitungannya sengaja SAMA PERSIS dengan perhitungan lama di
 * BerandaController (hitungLangsung) dan ShpFeature::rekapOverlapGapKeterangan()
 * / rekapSifatBidTdkTepat(): hanya baris ber-geometri, kondisi SQL yang sama.
 */
class RingkasanBeranda
{
    public const TABEL = 'ringkasan_beranda';

    /**
     * sumber => tabel fitur. 'cleansing' = hasil impor "Data Cleansing"
     * (shp_persil_cleansing) — dipakai Beranda saat pilihan sumber data
     * "Data Cleansing" aktif. Panjang kode sumber maksimal 10 karakter (kolom string(10)).
     */
    public const TABEL_PER_SUMBER = [
        'checker' => 'shp_features',
        'validasi' => 'shp_features_validasi',
        'cleansing' => 'shp_persil_cleansing',
    ];

    /**
     * SEMUA tabel fitur (bidang) yang boleh diproses penanda duplikat/anomali
     * (PenandaDuplikat, PenandaIdDuplikat, PenandaAnomaliTambahan). Daftar tetap
     * (bukan input pengguna) karena nama tabel disisipkan langsung ke SQL.
     */
    public const TABEL_FITUR = [
        'shp_features',
        'shp_features_validasi',
        'shp_persil_cleansing',
    ];

    /** Penanda "tanpa tanggal" untuk baris yang created_at-nya NULL (tidak masuk grafik tren). */
    public const BULAN_KOSONG = '1900-01-01';

    /** Semua kolom angka di tabel ringkasan (urutan = urutan di SQL). */
    public const KOLOM_ANGKA = [
        'total', 'sehat', 'anomali',
        'j_overlap_gap', 'j_non_bidang', 'j_luar_adm', 'j_bidang_tdk_tepat',
        'j_luas_tdk_sesuai_su', 'j_bentuk_tdk_seragam', 'j_luas_tdk_wajar',
        'tt_sistematik', 'tt_non_sistematik',
        'og_overlap_total', 'og_overlap_manual', 'og_overlap_otomatis',
        'og_gap_total', 'og_gap_manual', 'og_gap_otomatis',
    ];

    /**
     * Kolom kelompok "Overlap-gap" (sliver / polygon with hole / polygon inside hole), ditambah
     * migrasi 2026_10_15_000001. Dipisah dari KOLOM_ANGKA supaya Beranda & impor tidak error
     * sebelum migrasinya dijalankan — pemanggil mengecek Schema::hasColumn() dulu.
     */
    public const KOLOM_OG_LAIN = ['og_lain_total', 'og_lain_manual', 'og_lain_otomatis'];

    /**
     * Jumlah GRUP duplikat per jenis (kolom ringkasan => [flag, kolom grup di tabel fitur]).
     * Kolomnya dari migrasi 2026_10_15_000002 — pemanggil mengecek Schema::hasColumn() dulu.
     * Jumlah BARIS duplikat memakai kolom j_id_duplikat / j_nib_duplikat / j_geometri_duplikat.
     */
    public const KOLOM_DUPLIKAT_GRUP = [
        'dup_id_grup' => ['anomali_id_duplikat', 'grup_duplikat'],
        'dup_nib_grup' => ['anomali_nib_duplikat', 'grup_nib'],
        'dup_geometri_grup' => ['anomali_geometri_duplikat', 'grup_geometri'],
    ];

    // Pola regex PostgreSQL — salinan dari ShpFeature::rekapSifatBidTdkTepat().
    private const POLA_NON_SISTEMATIK = '(^|;)[[:space:]]*non[-_[:space:]]*sistematik[[:space:]]*(;|$)';

    private const POLA_SISTEMATIK = '(^|;)[[:space:]]*sistematik[[:space:]]*(;|$)';

    /**
     * Hitung ulang ringkasan SATU dataset. $sumber = 'checker' | 'validasi',
     * atau null untuk keduanya. Hapus + isi ulang dalam satu transaksi, jadi
     * Beranda tidak pernah membaca angka setengah jadi.
     */
    public static function hitungDataset(int $datasetId, ?string $sumber = null): void
    {
        $daftar = $sumber === null ? array_keys(self::TABEL_PER_SUMBER) : [$sumber];

        foreach ($daftar as $s) {
            $sql = self::sqlHitung($datasetId, $s);

            DB::transaction(function () use ($datasetId, $s, $sql) {
                DB::table(self::TABEL)
                    ->where('dataset_id', $datasetId)
                    ->where('sumber', $s)
                    ->delete();

                DB::insert($sql);
            });

            // Ringkasan per wilayah (peta Beranda publik). Sengaja tidak boleh
            // menggagalkan impor/ringkasan utama kalau tabelnya belum dimigrasi
            // atau query-nya bermasalah — cukup dilaporkan ke log.
            try {
                if (Schema::hasTable(RingkasanWilayah::TABEL)) {
                    RingkasanWilayah::hitungDataset($datasetId, $s);
                }
            } catch (\Throwable $e) {
                report($e);
            }
        }
    }

    /**
     * Bangun ulang ringkasan SEMUA dataset (kedua sumber). $setiap dipanggil
     * tiap selesai satu dataset+sumber: fn (int $datasetId, string $sumber, int $ke, int $dari).
     *
     * @return int jumlah dataset yang diproses
     */
    public static function bangunUlangSemua(?callable $setiap = null): int
    {
        $ids = DB::table('shp_datasets')->orderBy('id')->pluck('id');
        $dari = $ids->count() * count(self::TABEL_PER_SUMBER);
        $ke = 0;

        foreach ($ids as $id) {
            foreach (array_keys(self::TABEL_PER_SUMBER) as $sumber) {
                self::hitungDataset((int) $id, $sumber);
                $ke++;
                if ($setiap) {
                    $setiap((int) $id, $sumber, $ke, $dari);
                }
            }
        }

        return $ids->count();
    }

    /**
     * SQL INSERT ... SELECT yang menghitung ringkasan satu dataset dari tabel
     * fitur. Public supaya mudah diuji. Tidak ada input pengguna di SQL ini:
     * $datasetId di-cast ke int, $sumber divalidasi terhadap daftar tetap.
     */
    public static function sqlHitung(int $datasetId, string $sumber): string
    {
        if (! isset(self::TABEL_PER_SUMBER[$sumber])) {
            throw new InvalidArgumentException("Sumber ringkasan tidak dikenal: {$sumber}");
        }
        $tabel = self::TABEL_PER_SUMBER[$sumber];

        $agg = [
            'total' => 'COUNT(*)',
            'sehat' => "COUNT(*) FILTER (WHERE status_anomali = 'sehat')",
            'anomali' => "COUNT(*) FILTER (WHERE status_anomali = 'anomali')",
        ];

        foreach (ShpFeature::KOLOM_JENIS_ANOMALI as $kode => $kolomFlag) {
            $agg['j_'.$kode] = "COUNT(*) FILTER (WHERE {$kolomFlag})";
        }

        // Bidang anomali yang punya >=1 dari 7 jenis yang tampil di dashboard (tanpa jenis duplikat).
        // Hanya diisi kalau kolomnya sudah ada (migrasi add_anomali_tampil) supaya impor tidak gagal sebelum migrasi.
        if (Schema::hasColumn(self::TABEL, 'anomali_tampil')) {
            $flagTampil = array_values(array_diff_key(ShpFeature::KOLOM_JENIS_ANOMALI, array_flip(ShpFeature::JENIS_DUPLIKAT)));
            $agg['anomali_tampil'] = "COUNT(*) FILTER (WHERE status_anomali = 'anomali' AND (".implode(' OR ', $flagTampil).'))';
        }

        $nonSistematik = "keterangan ~* '".self::POLA_NON_SISTEMATIK."'";
        $sistematik = "keterangan ~* '".self::POLA_SISTEMATIK."'";
        $agg['tt_sistematik'] = "COUNT(*) FILTER (WHERE anomali_bidang_tdk_tepat AND keterangan IS NOT NULL AND {$sistematik} AND NOT ({$nonSistematik}))";
        $agg['tt_non_sistematik'] = "COUNT(*) FILTER (WHERE anomali_bidang_tdk_tepat AND keterangan IS NOT NULL AND {$nonSistematik})";

        // Overlap / Gap / Overlap-gap (kelompok dari kolom overlap_ga, cara dari keterangan) —
        // definisi di ShpFeature::kondisiOverlapGap(). Kolom og_lain_* baru ada setelah migrasi
        // 2026_10_15_000001, jadi hanya diisi kalau kolomnya sudah ada.
        $kondisi = ShpFeature::kondisiOverlapGap();
        $kelompokOg = ['overlap' => 'og_overlap', 'gap' => 'og_gap'];
        if (Schema::hasColumn(self::TABEL, 'og_lain_total')) {
            $kelompokOg['overlap_gap'] = 'og_lain';
        }
        foreach ($kelompokOg as $kode => $prefiks) {
            $agg["{$prefiks}_total"] = "COUNT(*) FILTER (WHERE {$kondisi[$kode]})";
            $agg["{$prefiks}_manual"] = "COUNT(*) FILTER (WHERE {$kondisi[$kode]} AND {$kondisi['manual']})";
            $agg["{$prefiks}_otomatis"] = "COUNT(*) FILTER (WHERE {$kondisi[$kode]} AND {$kondisi['otomatis']})";
        }

        // Jumlah grup duplikat (ID / NIB / geometri kembar) — hanya kalau kolomnya sudah ada.
        foreach (self::KOLOM_DUPLIKAT_GRUP as $kolom => [$flag, $grup]) {
            if (Schema::hasColumn(self::TABEL, $kolom)) {
                $agg[$kolom] = "COUNT(DISTINCT {$grup}) FILTER (WHERE {$flag})";
            }
        }

        // Urutan kolom di INSERT harus sama dengan di SELECT.
        $kolom = array_keys($agg);

        return 'INSERT INTO '.self::TABEL
            .' (dataset_id, sumber, bulan, '.implode(', ', $kolom).', terakhir_update, dihitung_pada, created_at, updated_at) '
            ."SELECT dataset_id, '{$sumber}', "
            ."COALESCE(CAST(date_trunc('month', created_at) AS date), DATE '".self::BULAN_KOSONG."'), "
            .implode(', ', array_values($agg)).', '
            .'MAX(updated_at), NOW(), NOW(), NOW() '
            ."FROM {$tabel} WHERE dataset_id = ".(int) $datasetId.' AND geom IS NOT NULL '
            .'GROUP BY dataset_id, 3';
    }
}
