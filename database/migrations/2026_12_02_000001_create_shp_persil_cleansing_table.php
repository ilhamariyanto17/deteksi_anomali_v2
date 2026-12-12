<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Tabel TUJUAN impor "Data Cleansing": shp_persil_cleansing.
 *
 * Pada halaman Impor Data, pilihan "Kirim data sebagai":
 *  - Impor Standar -> shp_features            (tidak berubah)
 *  - Data Cleansing -> shp_persil_cleansing   (tabel ini)
 *
 * Tabel ini berada di database yang SAMA dengan shp_features (bukan database
 * PostgreSQL terpisah) supaya:
 *  - satu Data Store GeoServer cukup melayani semua layer (lihat config/geoserver.php);
 *  - dataset_id/upload_id tetap menunjuk ke shp_datasets/shp_uploads yang sama,
 *    jadi project & kepemilikan kantah tidak digandakan.
 *
 * Skema kolom disalin LANGSUNG dari shp_features (CREATE TABLE ... LIKE ...
 * INCLUDING ALL), bukan ditulis ulang, supaya selalu sama persis dengan versi
 * terkini (id varchar, shp_id, flag anomali_*, kolom duplikat, geom PostGIS,
 * index GIST) dan jalur baca+insert ShpImportService bisa dipakai apa adanya.
 * LIKE tidak menyalin foreign key, jadi FK ditambahkan manual di bawah.
 *
 * Juga menambahkan nilai 'cleansing' ke shp_uploads.tipe_data (sebelumnya
 * checker | validator) supaya riwayat upload cleansing terpisah dari upload
 * standar — semua query lama yang memfilter tipe_data = checker/validator
 * otomatis TIDAK ikut menghitung upload cleansing.
 */
return new class extends Migration
{
    private const TIPE_LAMA = ['checker', 'validator'];
    private const TIPE_BARU = ['checker', 'validator', 'cleansing'];

    public function up(): void
    {
        $this->setDaftarTipeData(self::TIPE_BARU);

        if (! Schema::hasTable('shp_persil_cleansing')) {
            DB::statement('CREATE EXTENSION IF NOT EXISTS postgis');
            DB::statement('CREATE TABLE shp_persil_cleansing (LIKE shp_features INCLUDING ALL)');

            DB::statement('ALTER TABLE shp_persil_cleansing ADD CONSTRAINT shp_persil_cleansing_dataset_id_foreign '
                .'FOREIGN KEY (dataset_id) REFERENCES shp_datasets (id) ON DELETE CASCADE');
            DB::statement('ALTER TABLE shp_persil_cleansing ADD CONSTRAINT shp_persil_cleansing_upload_id_foreign '
                .'FOREIGN KEY (upload_id) REFERENCES shp_uploads (id) ON DELETE CASCADE');
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('shp_persil_cleansing');

        // Upload cleansing ikut hilang bersama datanya sebelum constraint diperketat.
        DB::table('shp_uploads')->where('tipe_data', 'cleansing')->delete();

        $this->setDaftarTipeData(self::TIPE_LAMA);
    }

    private function setDaftarTipeData(array $nilai): void
    {
        $driver = DB::connection()->getDriverName();
        $daftar = implode(', ', array_map(fn (string $v) => "'".$v."'", $nilai));

        if ($driver === 'pgsql') {
            // Nama constraint dicari dari katalog (bukan ditebak), sama seperti migrasi operator.
            $constraint = DB::select(
                "SELECT conname FROM pg_constraint
                 WHERE conrelid = 'shp_uploads'::regclass
                   AND contype = 'c'
                   AND pg_get_constraintdef(oid) ~ '\\mtipe_data\\M'"
            );
            foreach ($constraint as $row) {
                DB::statement('ALTER TABLE shp_uploads DROP CONSTRAINT "'.$row->conname.'"');
            }

            DB::statement(
                'ALTER TABLE shp_uploads ADD CONSTRAINT shp_uploads_tipe_data_check CHECK ("tipe_data" IN ('.$daftar.'))'
            );
        }
    }
};
