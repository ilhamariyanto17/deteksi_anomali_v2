<?php
// Data sintetis bersama untuk uji Tahap 2 & 3 (SQLite in-memory). Di-require dari skrip uji; berbagi scope global.
use Illuminate\Support\Facades\{Schema, DB};
use Illuminate\Database\Schema\Blueprint;
use App\Models\{User, Kantah};
use App\Support\JenisPenilaian;

// ---- Skema minimal tabel proyek yang dipakai sampling + migrasi baru ----
$PG = DB::getDriverName() === 'pgsql';
if ($PG) {
    // Skema NYATA hasil `php artisan migrate`. Dikosongkan dulu — aman karena guard nama DB (_uji/_test) ada di skrip uji.
    DB::statement('TRUNCATE TABLE users, kantah, shp_datasets, shp_uploads, sampling_batch RESTART IDENTITY CASCADE');
} else {
Schema::create('kantah', function (Blueprint $t) { $t->id(); $t->string('kode')->unique(); $t->string('nama'); $t->string('wilayah')->nullable(); $t->unsignedBigInteger('provinsi_id')->nullable(); $t->unsignedBigInteger('kabupaten_kota_id')->nullable(); $t->timestamps(); });
Schema::create('users', function (Blueprint $t) { $t->id(); $t->string('name'); $t->string('username', 60)->unique(); $t->string('email')->nullable(); $t->string('password'); $t->string('role')->default('kantah'); $t->foreignId('kantah_id')->nullable(); $t->string('type')->nullable(); $t->boolean('is_active')->default(true); $t->rememberToken(); $t->timestamps(); });
Schema::create('shp_datasets', function (Blueprint $t) { $t->id(); $t->string('kode'); $t->string('nama')->nullable(); $t->unsignedBigInteger('kantah_id')->nullable(); $t->timestamps(); });
Schema::create('shp_features', function (Blueprint $t) {
    $t->string('id', 120)->primary(); $t->unsignedBigInteger('dataset_id'); $t->string('nib')->nullable(); $t->string('kecamatan')->nullable(); $t->string('kelurahan')->nullable();
    $t->decimal('center_lat', 10, 7)->nullable(); $t->decimal('center_lng', 10, 7)->nullable();
    $t->decimal('luas_tertulis', 15, 2)->nullable(); $t->decimal('luas_peta', 15, 2)->nullable(); $t->string('luas_su', 50)->nullable();
    $t->decimal('selisih_luas', 15, 2)->nullable(); $t->decimal('selisih_persen', 8, 2)->nullable(); $t->integer('jumlah_vertex')->nullable();
    foreach (JenisPenilaian::semuaKolom() as $k) { $t->boolean($k)->default(false); }
    foreach (['anomali_id_duplikat', 'anomali_nib_duplikat', 'anomali_geometri_duplikat'] as $k) { $t->boolean($k)->default(false); }
});
foreach (glob($ROOT.'/database/migrations/2026_10_22_*.php') as $f) { (include $f)->up(); }
}
// ---- Data sintetis deterministik: 3 kantah (900/700/400 bidang) ----
mt_srand(7);
$namaKantah = [1 => 'Kantah Alfa', 2 => 'Kantah Beta', 3 => 'Kantah Gamma'];
$ukuran = [1 => 900, 2 => 700, 3 => 400];
$peluang = ['anomali_bidang_tdk_tepat' => .45, 'anomali_luas_tdk_sesuai_su' => .30, 'anomali_overlap_gap' => .20, 'anomali_luar_adm' => .12, 'anomali_bentuk_tdk_seragam' => .10, 'anomali_non_bidang' => .08, 'anomali_luas_tdk_wajar' => .06];
foreach ($namaKantah as $id => $nama) {
    Kantah::create(['kode' => "k$id", 'nama' => $nama]);
    DB::table('shp_datasets')->insert(['id' => $id, 'kode' => "ds$id", 'nama' => "Dataset $id", 'kantah_id' => $id]);
    $uploadId = $PG ? DB::table('shp_uploads')->insertGetId(['dataset_id' => $id, 'nama_file_asli' => "sintetis$id.zip"]) : null;
    $rows = [];
    for ($i = 1; $i <= $ukuran[$id]; $i++) {
        $r = ['id' => "F$id-$i", 'dataset_id' => $id,  'nib' => sprintf('%02d.%05d', $id, $i), 'kecamatan' => "Kec $id", 'kelurahan' => 'Desa '.$id.'-'.chr(65 + $i % 5)];
        if ($PG) { $r['upload_id'] = $uploadId; }
        $ada = mt_rand(1, 100) > 5;
        $r['center_lat'] = $ada ? -6.9 + mt_rand(0, 9999) / 100000 : null;
        $r['center_lng'] = $ada ? 107.5 + mt_rand(0, 9999) / 100000 : null;
        foreach ($peluang as $k => $p) { $r[$k] = mt_rand(1, 1000) <= $p * 1000; }
        $lt = mt_rand(100, 900); $lp = $lt + mt_rand(-30, 30);
        $r['luas_tertulis'] = $lt; $r['luas_peta'] = $lp; $r['selisih_luas'] = $lp - $lt; $r['selisih_persen'] = round(($lp - $lt) / $lt * 100, 2); $r['jumlah_vertex'] = mt_rand(4, 12);
        $r['luas_su'] = ($r['anomali_luas_tdk_sesuai_su'] || mt_rand(1, 100) <= 35) ? (string) $lt : null;
        $rows[] = $r;
    }
    foreach (array_chunk($rows, 200) as $c) { DB::table('shp_features')->insert($c); }
}
if ($PG) {
    DB::statement('UPDATE shp_features SET geom = ST_Multi(ST_Expand(ST_SetSRID(ST_MakePoint(center_lng::float8, center_lat::float8), 4326), 0.00015)) WHERE center_lat IS NOT NULL AND center_lng IS NOT NULL');
}
$adm = User::create(['name' => 'Admin', 'username' => 'adm', 'password' => 'x', 'role' => 'admin']);
$koor = User::create(['name' => 'Koor', 'username' => 'koor', 'password' => 'x', 'role' => 'kantah', 'kantah_id' => 1, 'peran' => 'koordinator']);
$pids = []; foreach (range(1, 4) as $i) { $pids[] = User::create(['name' => "Penilai $i", 'username' => "pn$i", 'password' => 'x', 'role' => 'kantah', 'kantah_id' => 1, 'peran' => 'penilai'])->id; }
User::create(['name' => 'Penilai Off', 'username' => 'pnoff', 'password' => 'x', 'role' => 'kantah', 'peran' => 'penilai', 'is_active' => false]);
$sids = []; foreach (range(1, 3) as $i) { $sids[] = User::create(['name' => "Surveyor $i", 'username' => "sv$i", 'password' => 'x', 'role' => 'kantah', 'kantah_id' => 1, 'peran' => 'surveyor'])->id; }
$adm = $adm->fresh(); $koor = $koor->fresh();

