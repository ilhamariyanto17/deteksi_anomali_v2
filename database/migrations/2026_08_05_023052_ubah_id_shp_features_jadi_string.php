<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Mengubah kolom `id` pada shp_features & shp_features_validasi dari bigint
 * auto-increment (bigserial) menjadi VARCHAR biasa — supaya diisi LANGSUNG
 * dari kolom atribut `ID` yang ada di file SHP yang diupload (lihat
 * ShpImportService::bacaDanSimpan() & ShpFeature::$incrementing), bukan lagi
 * nomor urut buatan database.
 *
 * Baris LAMA yang sudah terlanjur punya id angka (mis. 1, 2, 3, ...) tetap
 * dipertahankan apa adanya — cuma tipe kolomnya yang berubah jadi teks
 * (USING id::varchar), supaya tidak ada data yang hilang. ID lama itu memang
 * tidak akan cocok dengan ID dari SHP mana pun, tapi baris itu sendiri tetap
 * utuh dan tetap bisa diakses lewat NIB atau kolom lain seperti biasa.
 */
return new class extends Migration
{
    public function up(): void
    {
        foreach (['shp_features', 'shp_features_validasi'] as $tabel) {
            if (! Schema::hasTable($tabel)) {
                continue;
            }

            // 1) Lepas default nextval() bawaan bigserial & putuskan
            //    kepemilikan sequence-nya (kalau tidak, sequence lama
            //    tertinggal "menempel" ke kolom yang sudah bukan integer).
            DB::statement("ALTER TABLE {$tabel} ALTER COLUMN id DROP DEFAULT");

            // 2) Ubah tipe kolom id: bigint -> varchar(80). Nilai lama
            //    (angka) otomatis dikonversi jadi teks lewat USING.
            //    80 karakter cukup longgar untuk hash/UUID/kode ID SHP.
            DB::statement("ALTER TABLE {$tabel} ALTER COLUMN id TYPE VARCHAR(80) USING id::varchar");

            // 3) Bersihkan sequence lama (mis. shp_features_id_seq) yang
            //    sudah tidak dipakai lagi setelah default di-drop di atas.
            $sequence = $tabel.'_id_seq';
            DB::statement("DROP SEQUENCE IF EXISTS {$sequence}");
        }
    }

    public function down(): void
    {
        // TIDAK bisa dikembalikan otomatis ke bigserial: ID dari SHP berupa
        // teks (bukan angka berurutan), jadi konversi balik akan gagal atau
        // kehilangan makna aslinya. Kalau memang perlu rollback, tabelnya
        // harus dikosongkan/dibuat ulang secara manual dari migrasi asal.
    }
};
