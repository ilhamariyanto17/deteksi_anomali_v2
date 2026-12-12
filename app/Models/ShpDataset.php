<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ShpDataset extends Model
{
    use HasFactory;

    protected $fillable = [
        'kode', 'nama', 'wilayah', 'kelurahan', 'kecamatan_id', 'deskripsi', 'kantah_id',
        'total_upload', 'total_fitur', 'total_anomali', 'dibuat_oleh',
    ];

    public function kecamatan(): BelongsTo
    {
        return $this->belongsTo(Kecamatan::class);
    }

    /** Kantah (kantor pertanahan) pemilik project/kategori ini — dipakai untuk isolasi data per kantah. */
    public function kantah(): BelongsTo
    {
        return $this->belongsTo(Kantah::class);
    }

    public function uploads(): HasMany
    {
        return $this->hasMany(ShpUpload::class, 'dataset_id')->latest('diunggah_pada');
    }

    public function features(): HasMany
    {
        return $this->hasMany(ShpFeature::class, 'dataset_id');
    }

    /** Titik pendukung (POINT, mis. overlap/gap) — tabel shp_titik. Kepemilikan kantah mengikuti dataset ini. */
    public function titik(): HasMany
    {
        return $this->hasMany(ShpTitik::class, 'dataset_id');
    }

    /** Vektor pendukung (LINE) — tabel shp_vektor. Kepemilikan kantah mengikuti dataset ini. */
    public function vektor(): HasMany
    {
        return $this->hasMany(ShpVektor::class, 'dataset_id');
    }

    /** Persil hasil impor bertujuan "Data Cleansing" (tabel shp_persil_cleansing), lihat ShpPersilCleansing. */
    public function persilCleansing(): HasMany
    {
        return $this->hasMany(ShpPersilCleansing::class, 'dataset_id');
    }

    /** Bidang tanah hasil impor user ber-type "validator" (tabel shp_features_validasi), lihat ShpFeatureValidasi. */
    public function featuresValidasi(): HasMany
    {
        return $this->hasMany(ShpFeatureValidasi::class, 'dataset_id');
    }

    /**
     * Satu project (dataset) TERTENTU biasanya diisi konsisten oleh satu tipe
     * user (semua upload-nya "checker" ATAU semua "validator") — endpoint
     * yang menampilkan tabel/peta SATU dataset (mis. ImporShpController::show())
     * perlu tahu relasi mana yang harus dipakai tanpa hardcode ke ShpFeature.
     * Diutamakan shp_features (checker) kalau memang ada isinya; baru jatuh
     * ke shp_features_validasi kalau shp_features kosong untuk dataset ini.
     */
    public function fiturAktif(): HasMany
    {
        return $this->features()->exists() ? $this->features() : $this->featuresValidasi();
    }

    /**
     * Menghitung ulang ringkasan (total_fitur, total_anomali, total_upload,
     * wilayah, kelurahan) dari data terkini.
     *
     * `wilayah` (kecamatan) & `kelurahan` SEBELUMNYA murni input manual lewat
     * form upload — tapi frontend tidak pernah mengirim field itu (lihat
     * migrasi add_kelurahan_to_shp_datasets_table), jadi keduanya selalu
     * kosong walau atribut KECAMATAN/KELURAHAN dari file SHP sebenarnya
     * SUDAH tersimpan di setiap baris shp_features/shp_features_validasi
     * (lihat ShpImportService::bacaDanSimpan()). Di sini keduanya diisi
     * OTOMATIS dari nilai fitur yang benar-benar tersimpan, dipanggil ulang
     * tiap kali ada upload baru — supaya project yang isinya bertambah
     * (mis. tambah beberapa kelurahan baru di kecamatan yang sama) ikut
     * ter-refresh tanpa perlu diedit manual.
     */
    public function segarkanRingkasan(): void
    {
        $this->update([
            // Hanya upload bidang tanah (polygon); upload titik pendukung tidak dihitung
            // supaya angka ringkasan project tidak berubah karena data pendukung.
            'total_upload'  => $this->uploads()->where('jenis_geometri', 'polygon')->where('tipe_data', '!=', 'cleansing')->count(),
            // Dijumlahkan dari KEDUA tabel penyimpanan (checker + validator)
            // supaya ringkasan tetap akurat terlepas dari siapa yang meng-impor.
            'total_fitur'   => $this->features()->count() + $this->featuresValidasi()->count(),
            'total_anomali' => $this->features()->where('status_anomali', 'anomali')->count()
                + $this->featuresValidasi()->where('status_anomali', 'anomali')->count(),
            'wilayah'   => $this->kumpulkanNilaiDistinct('kecamatan'),
            'kelurahan' => $this->kumpulkanNilaiDistinct('kelurahan'),
        ]);
    }

    /**
     * Sama seperti kumpulkanNilaiDistinct() di bawah, tapi untuk SATU relasi
     * fitur saja (features() ATAU featuresValidasi() — bukan digabung
     * keduanya). Dipakai ImporShpController::index() supaya nilai
     * wilayah (kecamatan) & kelurahan yang tampil di tabel "Kategori Data
     * Tersimpan" bisa di-scope per jalur (checker/validator) sesuai role
     * user yang login — beda dari kolom shp_datasets.wilayah/kelurahan
     * (selalu gabungan checker+validator, dipakai untuk keperluan lain
     * seperti rekap total per project).
     */
    public function nilaiDistinctUntukRelasi(HasMany $relasi, string $kolom): ?string
    {
        $nilai = $relasi->whereNotNull($kolom)->distinct()->pluck($kolom)
            ->map(fn ($v) => trim((string) $v))
            ->filter(fn ($v) => $v !== '')
            ->unique()
            ->sort()
            ->values();

        return $nilai->isEmpty() ? null : $nilai->implode(', ');
    }

    /**
     * Mengumpulkan nilai DISTINCT suatu kolom teks (mis. 'kecamatan' atau
     * 'kelurahan') dari SELURUH fitur project ini — digabung dari KEDUA
     * tabel penyimpanan (checker + validator), lalu diurutkan & digabung
     * jadi satu string dipisah koma (mis. "Cibabat, Citeureup" kalau
     * project ini memang mencakup lebih dari satu kelurahan).
     * Mengembalikan null kalau tidak ada satu pun fitur yang punya nilai
     * kolom ini terisi (mis. file SHP-nya tidak punya atribut KECAMATAN).
     */
    private function kumpulkanNilaiDistinct(string $kolom): ?string
    {
        $gabungan = $this->features()->whereNotNull($kolom)->distinct()->pluck($kolom)
            ->merge($this->featuresValidasi()->whereNotNull($kolom)->distinct()->pluck($kolom))
            ->map(fn ($nilai) => trim((string) $nilai))
            ->filter(fn ($nilai) => $nilai !== '')
            ->unique()
            ->sort()
            ->values();

        return $gabungan->isEmpty() ? null : $gabungan->implode(', ');
    }
}