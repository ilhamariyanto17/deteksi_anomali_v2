<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Isi ulang id_persil_2 pada shp_titik yang sudah terlanjur diimpor.
 *
 * Penyebab: kolom DBF kedua bernama ID_PERSI_1 (hasil pemotongan 10 karakter dari
 * ID_PERSIL_1), tetapi impor lama hanya mencari ID_PERSIL_1 / ID_PERSIL2 / ID_PERSIL_2,
 * sehingga id_persil_2 kosong. Nilai aslinya tidak hilang: karena nama kolomnya tidak
 * dikenal, ia tersimpan di kolom JSON `atribut_lain`. Di sini nilainya dipindahkan
 * ke id_persil_2 — tanpa perlu mengunggah ulang file titik.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement(<<<'SQL'
            UPDATE shp_titik
            SET id_persil_2 = NULLIF(TRIM(COALESCE(atribut_lain->>'ID_PERSI_1', atribut_lain->>'id_persi_1')), '')
            WHERE (id_persil_2 IS NULL OR id_persil_2 = '')
              AND atribut_lain IS NOT NULL
              AND NULLIF(TRIM(COALESCE(atribut_lain->>'ID_PERSI_1', atribut_lain->>'id_persi_1')), '') IS NOT NULL
        SQL);
    }

    public function down(): void
    {
        // Tidak ada yang perlu dikembalikan: nilai asli tetap ada di atribut_lain.
    }
};