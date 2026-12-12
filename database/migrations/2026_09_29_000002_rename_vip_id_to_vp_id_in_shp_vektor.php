<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Migrasi 2026_09_29_000001 (create_shp_vektor_table) sudah TERLANJUR
 * dijalankan dengan nama kolom `vip_id`, padahal nama kolom yang benar di
 * file SHP sumbernya adalah VP_ID. Migrasi lama SENGAJA TIDAK diubah (migrasi
 * yang sudah jalan tidak boleh diedit), jadi perbaikannya lewat migrasi baru
 * ini: cukup rename kolom + unique index-nya, tanpa mengubah data yang sudah
 * ada (kalau ada).
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement('ALTER TABLE shp_vektor RENAME COLUMN vip_id TO vp_id');
        DB::statement('ALTER INDEX IF EXISTS shp_vektor_dataset_id_tipe_data_vip_id_unique RENAME TO shp_vektor_dataset_id_tipe_data_vp_id_unique');
    }

    public function down(): void
    {
        DB::statement('ALTER INDEX IF EXISTS shp_vektor_dataset_id_tipe_data_vp_id_unique RENAME TO shp_vektor_dataset_id_tipe_data_vip_id_unique');
        DB::statement('ALTER TABLE shp_vektor RENAME COLUMN vp_id TO vip_id');
    }
};