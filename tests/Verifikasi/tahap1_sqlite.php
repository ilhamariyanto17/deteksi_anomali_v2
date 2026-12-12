<?php
$ROOT = dirname(__DIR__, 2);
// Verifikasi Tahap 1 di SQLite in-memory (migrasi lama proyek khusus PostgreSQL, jadi hanya
// migrasi 2026_10_22_* yang dijalankan di sini). Jalankan: php tests/Verifikasi/tahap1_sqlite.php
// Butuh ekstensi pdo_sqlite. Tidak menyentuh database .env.
putenv('DB_CONNECTION=sqlite'); putenv('DB_DATABASE=:memory:'); $_ENV['DB_CONNECTION']='sqlite'; $_ENV['DB_DATABASE']=':memory:';
require $ROOT.'/vendor/autoload.php';
$app = require $ROOT.'/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
use Illuminate\Support\Facades\{Schema,DB};
use Illuminate\Database\Schema\Blueprint;
config(['database.default'=>'sqlite','database.connections.sqlite.database'=>':memory:']);
DB::purge(); DB::statement('PRAGMA foreign_keys=ON');
$ok=0;$fail=0; function t($n,$c){global $ok,$fail; if($c){$ok++;echo "  OK   $n\n";}else{$fail++;echo "  GAGAL $n\n";}}
Schema::create('kantah',function(Blueprint $t){$t->id();$t->string('kode')->unique();$t->string('nama');$t->string('wilayah')->nullable();$t->unsignedBigInteger('provinsi_id')->nullable();$t->unsignedBigInteger('kabupaten_kota_id')->nullable();$t->timestamps();});
Schema::create('users',function(Blueprint $t){$t->id();$t->string('name');$t->string('username',60)->unique();$t->string('email')->nullable();$t->string('password');$t->string('role')->default('kantah');$t->foreignId('kantah_id')->nullable();$t->string('type')->nullable();$t->boolean('is_active')->default(true);$t->rememberToken();$t->timestamps();});
foreach (glob($ROOT.'/database/migrations/2026_10_22_*.php') as $f) { (include $f)->up(); }
echo "Migrasi up:\n";
foreach(['users.peran'=>Schema::hasColumn('users','peran'),'sampling_batch'=>Schema::hasTable('sampling_batch'),'sampling_batch_log'=>Schema::hasTable('sampling_batch_log'),'penugasan_penilaian'=>Schema::hasTable('penugasan_penilaian'),'penilaian_kantah'=>Schema::hasTable('penilaian_kantah'),'titik_lapangan'=>Schema::hasTable('titik_lapangan'),'penilaian_lapangan'=>Schema::hasTable('penilaian_lapangan')] as $k=>$v) t($k,$v);

use App\Models\{User,Kantah,SamplingBatch,PenugasanPenilaian,PenilaianKantah,TitikLapangan,PenilaianLapangan};
use App\Support\{JenisPenilaian,PeranPenilaian};
echo "Pemetaan jenis:\n";
t('7 jenis', count(JenisPenilaian::semua())===7);
t('shift -> anomali_bidang_tdk_tepat', JenisPenilaian::kolom('shift')==='anomali_bidang_tdk_tepat');
t('kebalikan bentuk_tdk_seragam -> potong_tahu', JenisPenilaian::dariKodeAplikasi('bentuk_tdk_seragam')==='potong_tahu');
t('semua kolom ada di ShpFeature fillable', empty(array_diff(JenisPenilaian::semuaKolom(), (new App\Models\ShpFeature)->getFillable())));
t('kodeAplikasi ada di LABEL_JENIS_ANOMALI', collect(JenisPenilaian::semua())->every(fn($k)=>isset(App\Models\ShpFeature::LABEL_JENIS_ANOMALI[JenisPenilaian::kodeAplikasi($k)])));
t('ragu_lapangan -> ragu', JenisPenilaian::statusAntrianDariKeputusan('ragu_lapangan')==='ragu');
t('bukan -> selesai', JenisPenilaian::statusAntrianDariKeputusan('bukan')==='selesai');
t('tidak_pasti -> ragu', JenisPenilaian::statusAntrianDariLapangan('tidak_pasti')==='ragu');
t('4 detik cepat, 5 tidak', JenisPenilaian::terlaluCepat(4) && !JenisPenilaian::terlaluCepat(5) && !JenisPenilaian::terlaluCepat(null));
t('jenis tak dikenal -> exception', (function(){try{JenisPenilaian::kolom('xx');return false;}catch(\InvalidArgumentException $e){return true;}})());

echo "Peran & User:\n";
$k=Kantah::create(['kode'=>'cimahi','nama'=>'Kantah Cimahi']);
$adm=User::create(['name'=>'A','username'=>'a','password'=>'x','role'=>'admin']);
$pen=User::create(['name'=>'P','username'=>'p','password'=>'x','role'=>'kantah','kantah_id'=>$k->id,'peran'=>'penilai']);
$non=User::create(['name'=>'N','username'=>'n','password'=>'x','role'=>'kantah','kantah_id'=>$k->id]);
t('admin: peranEfektif admin', $adm->peranEfektif()==='admin');
t('admin lolos peran penilai', $adm->punyaPeran('penilai'));
t('penilai lolos peran penilai', $pen->punyaPeran('penilai','koordinator'));
t('penilai ditolak peran surveyor', !$pen->punyaPeran('surveyor'));
t('tanpa peran ditolak', !$non->punyaPeran('penilai','surveyor','koordinator'));
t('profil memuat peran', ($pen->toProfilArray()['peran']??null)==='penilai');

echo "Middleware EnsurePeran:\n";
$mw=new App\Http\Middleware\EnsurePeran; $adm=$adm->fresh(); $pen=$pen->fresh();
$run=function($u,...$p) use($mw){$r=Illuminate\Http\Request::create('/x');$r->setUserResolver(fn()=>$u);return $mw->handle($r,fn()=>response('ok'),...$p)->getStatusCode();};
t('penilai -> 200', $run($pen,'penilai')===200);
t('penilai ke surveyor -> 403', $run($pen,'surveyor')===403);
t('admin -> 200', $run($adm,'koordinator')===200);
t('tanpa user -> 401', $run(null,'penilai')===401);
$off=User::create(['name'=>'O','username'=>'o','password'=>'x','role'=>'kantah','peran'=>'penilai','is_active'=>false]);
t('akun nonaktif -> 403', $run($off,'penilai')===403);
t('peran salah ketik -> exception', (function() use($run,$pen){try{$run($pen,'penilaii');return false;}catch(\InvalidArgumentException $e){return true;}})());

echo "Model & relasi:\n";
$b=SamplingBatch::create(['id'=>'KTH-20261022-001','metode'=>'kantah','seed'=>20261022,'target'=>['shift'=>100],'proporsi_kontrol'=>0.1,'proporsi_ganda'=>0.15,'strata'=>['kantah','jenis'],'dibuat_oleh'=>$adm->id]);
$b=SamplingBatch::find('KTH-20261022-001');
t('batch: target array & seed int', $b->target['shift']===100 && $b->seed===20261022);
$p1=PenugasanPenilaian::create(['batch_id'=>$b->id,'feature_id'=>'123','jenis'=>'shift','penilai_id'=>$pen->id,'is_kontrol'=>true,'is_ganda'=>true,'grup_klaim'=>'G1','nib'=>'01026']);
t('kode klaim K-{id}', $p1->kode==='K-'.$p1->id && PenugasanPenilaian::idDariKode($p1->kode)===$p1->id && PenugasanPenilaian::idDariKode('X-1')===null);
$arr=$p1->fresh()->toArray();
t('toArray TIDAK memuat is_kontrol/is_ganda/grup_klaim', !array_key_exists('is_kontrol',$arr)&&!array_key_exists('is_ganda',$arr)&&!array_key_exists('grup_klaim',$arr));
t('status_antrian default belum', $p1->fresh()->status_antrian==='belum');
t('duplikat penilai+klaim ditolak (unique)', (function() use($b,$pen){try{PenugasanPenilaian::create(['batch_id'=>$b->id,'feature_id'=>'123','jenis'=>'shift','penilai_id'=>$pen->id]);return false;}catch(\Throwable $e){return true;}})());
$pen2=User::create(['name'=>'P2','username'=>'p2','password'=>'x','role'=>'kantah','peran'=>'penilai']);
t('klaim sama ke penilai lain diizinkan (ganda)', (bool)PenugasanPenilaian::create(['batch_id'=>$b->id,'feature_id'=>'123','jenis'=>'shift','penilai_id'=>$pen2->id,'is_ganda'=>true,'grup_klaim'=>'G1']));
$n=PenilaianKantah::create(['penugasan_id'=>$p1->id,'batch_id'=>$b->id,'feature_id'=>'123','jenis'=>'shift','penilai_id'=>$pen->id,'keputusan'=>'ragu_lapangan','keyakinan'=>2,'durasi_detik'=>3,'ditandai_cepat'=>true]);
t('relasi penugasan->penilaian', $p1->penilaian->keputusan==='ragu_lapangan');
t('penilaian ganda per penugasan ditolak (unique)', (function() use($p1,$b,$pen){try{PenilaianKantah::create(['penugasan_id'=>$p1->id,'batch_id'=>$b->id,'feature_id'=>'123','jenis'=>'shift','keputusan'=>'bukan']);return false;}catch(\Throwable $e){return true;}})());
$tt=TitikLapangan::create(['id'=>'T-001','batch_id'=>$b->id,'nib'=>'01026','lat'=>-6.901028,'lon'=>107.5203,'sumber'=>'kontrol','jenis_tampil'=>'shift']);
$tt=TitikLapangan::find('T-001');
t('titik: is_kontrol dari sumber', $tt->is_kontrol===true);
t('titik: sumber tersembunyi di toArray', !array_key_exists('sumber',$tt->toArray()));
$pl=PenilaianLapangan::create(['titik_id'=>'T-001','batch_id'=>$b->id,'jenis'=>'shift','status'=>'terkonfirmasi','titik_batas'=>[['nama'=>'B1','x'=>1,'y'=>2,'solusi'=>'fix']],'dx_m'=>2.7,'dy_m'=>-1.9,'pdop'=>1.6]);
$pl=PenilaianLapangan::find($pl->id);
t('lapangan: titik_batas array, dx float', $pl->titik_batas[0]['nama']==='B1' && $pl->dx_m===2.7);
t('relasi titik->penilaian', TitikLapangan::find('T-001')->penilaian->status==='terkonfirmasi');
$sebelum=[PenugasanPenilaian::count(),PenilaianKantah::count(),TitikLapangan::count(),PenilaianLapangan::count()];
t('sebelum hapus: ada data di 4 tabel', min($sebelum)>0);
$b->delete();
t('hapus batch -> cascade menghapus penugasan, penilaian, titik, penilaian lapangan', PenugasanPenilaian::count()===0 && PenilaianKantah::count()===0 && TitikLapangan::count()===0 && PenilaianLapangan::count()===0);

echo "Migrasi down:\n";
foreach (array_reverse(glob($ROOT.'/database/migrations/2026_10_22_*.php')) as $f) { (include $f)->down(); }
t('semua tabel baru terhapus', !Schema::hasTable('sampling_batch') && !Schema::hasTable('titik_lapangan') && !Schema::hasTable('penilaian_lapangan') && !Schema::hasTable('penugasan_penilaian') && !Schema::hasTable('penilaian_kantah') && !Schema::hasTable('sampling_batch_log'));
t('users.peran terhapus', !Schema::hasColumn('users','peran'));
echo "\nHasil: $ok lulus, $fail gagal\n"; exit($fail?1:0);
