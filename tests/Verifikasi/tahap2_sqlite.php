<?php
// Verifikasi Tahap 2 (Sampling) di SQLite in-memory dengan data sintetis.
// Jalankan: php tests/Verifikasi/tahap2_sqlite.php   (butuh pdo_sqlite; tidak menyentuh DB .env)
$ROOT = dirname(__DIR__, 2);
// UJI_PG=1 -> pakai PostgreSQL NYATA dari env DB_* (database harus berakhiran _uji/_test, isinya DIKOSONGKAN).
// Tanpa itu -> SQLite in-memory.
$UJI_PG = getenv('UJI_PG') === '1';
if (! $UJI_PG) {
    putenv('DB_CONNECTION=sqlite'); putenv('DB_DATABASE=:memory:');
    $_ENV['DB_CONNECTION'] = 'sqlite'; $_ENV['DB_DATABASE'] = ':memory:';
}
require $ROOT.'/vendor/autoload.php';
$app = require $ROOT.'/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

use Illuminate\Support\Facades\{Schema, DB};
use Illuminate\Database\Schema\Blueprint;
use App\Models\{User, Kantah, SamplingBatch, SamplingBatchLog, PenugasanPenilaian, PenilaianKantah, TitikLapangan};
use App\Support\JenisPenilaian;
use App\Support\Sampling\{Alokasi, SeededRandom, SamplingGagal};
use App\Services\Sampling\{SamplingKantahService, SamplingLapanganService};

if ($UJI_PG) {
    if (DB::getDriverName() !== 'pgsql' || ! preg_match('/(_uji|_test)$/', DB::connection()->getDatabaseName())) {
        fwrite(STDERR, "DITOLAK: UJI_PG=1 hanya boleh pada database pgsql berakhiran _uji/_test (karena tabel dikosongkan).\n"); exit(2);
    }
} else {
    config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:']);
    DB::purge(); DB::statement('PRAGMA foreign_keys=ON');
}
$ok = 0; $fail = 0;
function t($n, $c) { global $ok, $fail; if ($c) { $ok++; echo "  OK   $n\n"; } else { $fail++; echo "  GAGAL $n\n"; } }
function gagal(callable $f, ?int $status = null) { try { $f(); return false; } catch (SamplingGagal $e) { return $status === null || $e->status === $status; } }

require __DIR__.'/_sintetis.php';

$kolomJenis = fn ($j) => JenisPenilaian::kolom($j);
$flagFitur = fn ($fid) => (array) DB::table('shp_features')->where('id', $fid)->first();
$kantahSvc = app(SamplingKantahService::class);
$lapSvc = app(SamplingLapanganService::class);

echo "A. Alokasi proporsional\n";
$a = Alokasi::proporsional(100, [1 => 900, 2 => 700, 3 => 400], [1 => 900, 2 => 700, 3 => 400]);
t('jumlah = 100', array_sum($a) === 100);
t('proporsional (±1 dari eksak)', abs($a[1] - 45) <= 1 && abs($a[2] - 35) <= 1 && abs($a[3] - 20) <= 1);
t('(10, [1,1,1]) -> 4,3,3 (sisa ke urutan awal)', array_values(Alokasi::proporsional(10, [1, 1, 1])) === [4, 3, 3]);
$b = Alokasi::proporsional(10, ['a' => 50, 'b' => 50], ['a' => 2, 'b' => 100]);
t('batas atas dihormati, sisa dialihkan (a=2,b=8)', $b['a'] === 2 && $b['b'] === 8);
$b2 = Alokasi::proporsional(10, ['a' => 1, 'b' => 100], ['a' => 1, 'b' => 100]);
t('bobot kecil tidak dipaksa naik (a=0,b=10)', $b2['a'] === 0 && $b2['b'] === 10);
t('total > populasi dipotong', array_sum(Alokasi::proporsional(500, [1 => 10, 2 => 20], [1 => 10, 2 => 20])) === 30);
t('bobot nol -> bagi rata', array_sum(Alokasi::proporsional(6, ['x' => 0, 'y' => 0])) === 6);
t('total 0 / kosong aman', array_sum(Alokasi::proporsional(0, [1 => 5])) === 0 && Alokasi::proporsional(5, []) === []);

echo "B. SeededRandom\n";
$r1 = (new SeededRandom(42))->shuffle(range(1, 50)); $r2 = (new SeededRandom(42))->shuffle(range(1, 50)); $r3 = (new SeededRandom(43))->shuffle(range(1, 50));
t('seed sama -> urutan sama', $r1 === $r2);
t('seed beda -> urutan beda', $r1 !== $r3);
$s = $r1; sort($s); t('hasil acak adalah permutasi', $s === range(1, 50));
$p = new SeededRandom(9); $p->next32(); $p->next32();
t('fork tidak bergantung konsumsi induk', (new SeededRandom(9))->fork('x')->next32() === $p->fork('x')->next32());
t('label fork beda -> aliran beda', (new SeededRandom(9))->fork('x')->next32() !== (new SeededRandom(9))->fork('y')->next32());

echo "C. Kantah: simulasi (tidak menulis)\n";
$target = array_fill_keys(JenisPenilaian::semua(), 100);
$prm = ['seed' => 20261022, 'target' => $target, 'proporsi_kontrol' => 0.10, 'proporsi_ganda' => 0.15];
$sim = $kantahSvc->jalankan($prm, $adm, true);
t('simulasi: batch_id null & tidak ada batch/penugasan tertulis', $sim['batch_id'] === null && SamplingBatch::count() === 0 && PenugasanPenilaian::count() === 0);
$totalPopShift = 0; foreach ($sim['per_jenis'] as $pj) { if ($pj['jenis'] === 'shift') $totalPopShift = $pj['populasi']; }
t('7 jenis, tiap jenis terpilih = min(100, populasi)', count($sim['per_jenis']) === 7 && collect($sim['per_jenis'])->every(fn ($j) => $j['terpilih'] === min(100, $j['populasi'])));
t('Σ per_kantah.terpilih = terpilih (tiap jenis)', collect($sim['per_jenis'])->every(fn ($j) => array_sum(array_column($j['per_kantah'], 'terpilih')) === $j['terpilih']));
$shift = collect($sim['per_jenis'])->firstWhere('jenis', 'shift');
$okProp = true; foreach ($shift['per_kantah'] as $k) { $eksak = $shift['terpilih'] * $k['populasi'] / $shift['populasi']; if (abs($k['terpilih'] - $eksak) > 1) $okProp = false; }
t('alokasi shift proporsional populasi kantah (±1)', $okProp);
t('kontrol = round(10% × klaim)', $sim['total_kontrol'] === (int) round($sim['total_klaim'] * 0.10));
t('item ganda = round(15% × klaim)', $sim['total_item_ganda'] === (int) round($sim['total_klaim'] * 0.15));
t('penugasan = klaim + kontrol + ganda', $sim['total_penugasan'] === $sim['total_klaim'] + $sim['total_kontrol'] + $sim['total_item_ganda']);
t('hanya 4 penilai aktif (nonaktif dikecualikan)', count($sim['per_penilai']) === 4 && collect($sim['per_penilai'])->pluck('penilai_id')->sort()->values()->all() === $pids);

echo "D. Kantah: simpan & invarian data\n";
$res = $kantahSvc->jalankan($prm, $adm, false);
$bid = $res['batch_id'];
t('batch_id format KTH-YYYYMMDD-001', (bool) preg_match('/^KTH-\d{8}-001$/', $bid));
t('batch aktif + log "dibuat"', SamplingBatch::find($bid)->status === 'aktif' && SamplingBatchLog::where('batch_id', $bid)->where('aksi', 'dibuat')->count() === 1);
t('seed & target tersimpan', SamplingBatch::find($bid)->seed === 20261022 && SamplingBatch::find($bid)->target['shift'] === 100);
$rows = PenugasanPenilaian::where('batch_id', $bid)->get();
t('jumlah penugasan = total_penugasan', $rows->count() === $res['total_penugasan']);
$ganda = $rows->groupBy(fn ($r) => $r->getRawOriginal('grup_klaim'))->filter(fn ($g, $k) => $k !== '' && $k !== null);
t('jumlah grup ganda = total_item_ganda', $ganda->count() === $res['total_item_ganda']);
t('tiap grup ganda: 2 baris, penilai berbeda, bidang+jenis sama', $ganda->every(fn ($g) => $g->count() === 2 && $g->pluck('penilai_id')->unique()->count() === 2 && $g->pluck('feature_id')->unique()->count() === 1 && $g->pluck('jenis')->unique()->count() === 1));
$beban = $rows->groupBy('penilai_id')->map->count();
t('beban penilai seimbang (selisih ≤ 1)', $beban->max() - $beban->min() <= 1);
t('semua penugasan terisi penilai aktif', $rows->every(fn ($r) => in_array($r->penilai_id, $pids, true)));
$kontrolRows = $rows->filter(fn ($r) => $r->getRawOriginal('is_kontrol'));
$kontrolFitur = $kontrolRows->pluck('feature_id')->unique();
t('fitur kontrol = total_kontrol & tanpa satu pun flag anomali', $kontrolFitur->count() === $res['total_kontrol'] && $kontrolFitur->every(function ($fid) { $f = DB::table('shp_features')->where('id', $fid)->first(); foreach (JenisPenilaian::semuaKolom() as $k) if ($f->$k) return false; return true; }));
$klaimRows = $rows->reject(fn ($r) => $r->getRawOriginal('is_kontrol'));
t('klaim anomali: bidang benar-benar berflag jenisnya', $klaimRows->every(fn ($r) => (bool) DB::table('shp_features')->where('id', $r->feature_id)->value($kolomJenis($r->jenis))));
t('kontrol berjenis luas_su hanya dari bidang yang punya data SU', $kontrolRows->where('jenis', 'luas_su')->count() > 0 && $kontrolRows->where('jenis', 'luas_su')->every(fn ($r) => trim((string) DB::table('shp_features')->where('id', $r->feature_id)->value('luas_su')) !== ''));
t('kontrol per jenis cocok ringkasan', collect($res['per_jenis'])->every(fn ($j) => $kontrolRows->where('jenis', $j['jenis'])->pluck('feature_id')->unique()->count() === $j['kontrol']));
t('urutan tiap penilai = permutasi 1..n', $rows->groupBy('penilai_id')->every(fn ($g) => $g->pluck('urutan')->sort()->values()->all() === range(1, $g->count())));
t('antrian awal semua "belum"', $rows->every(fn ($r) => $r->status_antrian === 'belum'));
t('kantah_id/nib/desa tersalin', $rows->every(fn ($r) => $r->kantah_id !== null && $r->nib !== null && $r->desa !== null));
t('kontrol tidak dapat dibedakan lewat toArray()', collect($rows->first()->toArray())->keys()->intersect(['is_kontrol', 'is_ganda', 'grup_klaim'])->isEmpty());

echo "E. Kantah: reproduksi, seed, konflik batch\n";
t('batch aktif ada -> ditolak 409 tanpa ganti_batch_aktif', gagal(fn () => $kantahSvc->jalankan($prm, $adm), 409));
t('penolakan 409 tidak menambah data', SamplingBatch::count() === 1 && PenugasanPenilaian::where('batch_id', '!=', $bid)->count() === 0);
$res2 = $kantahSvc->jalankan($prm + ['ganti_batch_aktif' => true], $adm);
$bid2 = $res2['batch_id'];
t('batch kedua = -002; batch pertama diarsipkan + log', str_ends_with($bid2, '-002') && SamplingBatch::find($bid)->status === 'arsip' && SamplingBatchLog::where('batch_id', $bid)->where('aksi', 'diarsipkan')->count() === 1);
$ringkas = fn ($id) => PenugasanPenilaian::where('batch_id', $id)->orderBy('feature_id')->orderBy('jenis')->orderBy('penilai_id')->get()->map(fn ($r) => implode('|', [$r->feature_id, $r->jenis, (int) $r->getRawOriginal('is_kontrol'), (int) $r->getRawOriginal('is_ganda'), $r->penilai_id, $r->urutan]))->all();
t('seed sama -> sampel, kontrol, ganda, penilai, urutan IDENTIK', $ringkas($bid) === $ringkas($bid2));
$res3 = $kantahSvc->jalankan(['seed' => 777] + $prm + ['ganti_batch_aktif' => true], $adm);
$pilih = fn ($id) => PenugasanPenilaian::where('batch_id', $id)->get()->map(fn ($r) => $r->feature_id.'|'.$r->jenis)->unique()->sort()->values()->all();
t('seed beda -> pilihan bidang berbeda', $pilih($bid2) !== $pilih($res3['batch_id']));
t('hanya satu batch aktif per metode', SamplingBatch::where('metode', 'kantah')->where('status', 'aktif')->count() === 1);

echo "F. Kantah: kasus tepi\n";
$kosong = fn () => SamplingBatch::query()->update(['status' => 'arsip']);
$kosong();
$lagi = fn (array $x) => $kantahSvc->jalankan($x + $prm, $adm, true);
t('target kosong -> 422', gagal(fn () => $lagi(['target' => []]), 422) && gagal(fn () => $lagi(['target' => ['shift' => 0]]), 422));
t('jenis tak dikenal -> 422', gagal(fn () => $lagi(['target' => ['xx' => 5]]), 422));
$besar = $kantahSvc->jalankan(['target' => ['non_bidang' => 5000]] + $prm, $adm, true);
t('target > populasi: ambil seluruh populasi + peringatan', $besar['per_jenis'][0]['terpilih'] === $besar['per_jenis'][0]['populasi'] && count($besar['peringatan']) >= 1);
$satu = $kantahSvc->jalankan(['penilai_ids' => [$pids[0]]] + $prm, $adm, true);
t('1 penilai: ganda dilewati + peringatan', $satu['total_item_ganda'] === 0 && collect($satu['peringatan'])->contains(fn ($m) => str_contains($m, 'kurang dari 2')));
t('penilai_ids bukan penilai aktif -> 422', gagal(fn () => $lagi(['penilai_ids' => [$sids[0]]]), 422));
DB::table('users')->where('peran', 'penilai')->update(['is_active' => false]);
$nol = $kantahSvc->jalankan($prm, $adm, true);
t('tanpa penilai aktif: tetap terbentuk, belum ditugaskan + peringatan', $nol['total_penugasan'] === $nol['total_klaim'] + $nol['total_kontrol'] && $nol['total_item_ganda'] === 0 && $nol['per_penilai'] === [] && count($nol['peringatan']) >= 1);
DB::table('users')->whereIn('id', $pids)->update(['is_active' => true]);

echo "G. Lapangan: Shift & Di Luar ADM\n";
$kosong();
$lprm = ['seed' => 20261022, 'target' => ['shift' => 35, 'luar_adm' => 35], 'jumlah_kontrol' => 10, 'impor_ragu_kantah' => false];
t('jenis selain shift/luar_adm ditolak 422', gagal(fn () => $lapSvc->jalankan(['target' => ['overlap_gap' => 10]] + $lprm, $adm, true), 422));
$ls = $lapSvc->jalankan($lprm, $adm, true);
t('simulasi lapangan tidak menulis', TitikLapangan::count() === 0 && SamplingBatch::where('metode', 'lapangan')->count() === 0);
$lr = $lapSvc->jalankan($lprm, $adm);
$lb = $lr['batch_id'];
t('batch LAP-YYYYMMDD-001, 80 titik (35+35+10)', (bool) preg_match('/^LAP-\d{8}-001$/', $lb) && $lr['total_titik'] === 80 && TitikLapangan::where('batch_id', $lb)->count() === 80);
$tt = TitikLapangan::where('batch_id', $lb)->get();
$raw = fn ($t) => $t->getRawOriginal('sumber');
t('kontrol = 10 (5 shift + 5 luar_adm), disamarkan sbg jenis klaim', $tt->filter(fn ($t) => $raw($t) === 'kontrol')->count() === 10 && $tt->filter(fn ($t) => $raw($t) === 'kontrol')->groupBy('jenis_tampil')->map->count()->all() === ['luar_adm' => 5, 'shift' => 5]);
t('per jenis total titik tampil = 40 / 40 (termasuk kontrol)', $tt->where('jenis_tampil', 'shift')->count() === 40 && $tt->where('jenis_tampil', 'luar_adm')->count() === 40);
t('titik klaim: bidang berflag jenisnya & punya koordinat', $tt->filter(fn ($t) => $raw($t) !== 'kontrol')->every(fn ($t) => (bool) DB::table('shp_features')->where('id', $t->feature_id)->value($kolomJenis($t->jenis_tampil)) && $t->lat !== null && $t->lon !== null));
t('titik kontrol: tanpa flag anomali', $tt->filter(fn ($t) => $raw($t) === 'kontrol')->every(function ($t) { $f = DB::table('shp_features')->where('id', $t->feature_id)->first(); foreach (JenisPenilaian::semuaKolom() as $k) if ($f->$k) return false; return true; }));
t('tidak ada bidang dipakai dua kali pada klaim', $tt->filter(fn ($t) => $raw($t) !== 'kontrol')->groupBy(fn ($t) => $t->feature_id.'|'.$t->jenis_tampil)->every(fn ($g) => $g->count() === 1));
t('ID titik T-00001..T-00080 unik berurutan', $tt->pluck('id')->sort()->values()->all() === array_map(fn ($i) => 'T-'.str_pad((string) $i, 5, '0', STR_PAD_LEFT), range(1, 80)));
t('klaster desa utuh: tiap desa dipegang tepat satu surveyor', $tt->groupBy('desa')->every(fn ($g) => $g->pluck('surveyor_id')->unique()->count() === 1));
t('semua titik ditugaskan ke surveyor aktif', $tt->every(fn ($t) => in_array($t->surveyor_id, $sids, true)));
$bs = $tt->groupBy('surveyor_id')->map->count();
t('beban surveyor wajar (selisih ≤ ukuran klaster terbesar)', $bs->max() - $bs->min() <= $tt->groupBy('desa')->map->count()->max());
t('urutan tiap surveyor = permutasi 1..n & desa berkelompok berurutan', $tt->groupBy('surveyor_id')->every(function ($g) { $u = $g->sortBy('urutan'); if ($u->pluck('urutan')->values()->all() !== range(1, $g->count())) return false; $desa = $u->pluck('desa')->values()->all(); $ganti = 0; for ($i = 1; $i < count($desa); $i++) if ($desa[$i] !== $desa[$i - 1]) $ganti++; return $ganti === $u->pluck('desa')->unique()->count() - 1; }));
t('sumber disembunyikan dari toArray() titik', ! array_key_exists('sumber', $tt->first()->toArray()));
t('ringkasan klaster: Σ per desa = 80', array_sum(array_map(fn ($k) => $k['shift'] + $k['luar_adm'], $lr['klaster'])) === 80);
t('tanpa impor: tidak ada sumber impor_kantah', $tt->filter(fn ($t) => $raw($t) === 'impor_kantah')->count() === 0);
$lr2 = $lapSvc->jalankan($lprm + ['ganti_batch_aktif' => true], $adm);
$sig = fn ($id) => TitikLapangan::where('batch_id', $id)->orderBy('feature_id')->orderBy('jenis_tampil')->get()->map(fn ($t) => implode('|', [$t->feature_id, $t->jenis_tampil, $t->getRawOriginal('sumber'), $t->surveyor_id, $t->urutan]))->all();
t('seed sama -> titik, kontrol, surveyor, urutan identik', $sig($lb) === $sig($lr2['batch_id']));
t('ID titik batch kedua melanjutkan T-00081…', TitikLapangan::where('batch_id', $lr2['batch_id'])->min('id') === 'T-00081');
t('409 bila batch lapangan aktif & tanpa ganti', gagal(fn () => $lapSvc->jalankan($lprm, $adm), 409));

echo "H. Lapangan: impor 'ragu – perlu lapangan'\n";
$kosong();
// Data setup: batch Kantah arsip tersendiri berisi penilaian "ragu_lapangan" (tidak bentrok dgn batch hasil sampling).
$bk = ['batch_id' => 'KTH-SETUP-001'];
SamplingBatch::create(['id' => 'KTH-SETUP-001', 'metode' => 'kantah', 'seed' => 1, 'target' => ['shift' => 1], 'status' => 'arsip']);
$cand = DB::table('shp_features')->where('anomali_bidang_tdk_tepat', true)->whereNotNull('center_lat')->orderBy('id')->limit(12)->pluck('id')->all();
$dibuat = 0;
foreach ($cand as $fid) {
    $pg = PenugasanPenilaian::create(['batch_id' => $bk['batch_id'], 'feature_id' => $fid, 'jenis' => 'shift', 'penilai_id' => $pids[0], 'urutan' => 900 + $dibuat]);
    PenilaianKantah::create(['penugasan_id' => $pg->id, 'batch_id' => $bk['batch_id'], 'feature_id' => $fid, 'jenis' => 'shift', 'penilai_id' => $pids[0], 'keputusan' => 'ragu_lapangan']);
    $dibuat++;
}
PenilaianKantah::create(['penugasan_id' => PenugasanPenilaian::create(['batch_id' => $bk['batch_id'], 'feature_id' => $cand[0], 'jenis' => 'shift', 'penilai_id' => $pids[1], 'urutan' => 999])->id, 'batch_id' => $bk['batch_id'], 'feature_id' => $cand[0], 'jenis' => 'shift', 'penilai_id' => $pids[1], 'keputusan' => 'ragu_lapangan']); // dinilai ragu dua kali -> tetap dihitung sekali
$imp = $lapSvc->jalankan(['impor_ragu_kantah' => true] + $lprm, $adm, true);
$ij = collect($imp['per_jenis'])->keyBy('jenis');
t('impor: 12 bidang ragu_lapangan masuk (dihitung sekali walau 2 penilai)', $ij['shift']['impor_kantah'] === 12 && $ij['shift']['acak'] === 23 && $ij['shift']['terpilih'] === 35);
t('impor: luar_adm tak punya kandidat -> semua acak', $ij['luar_adm']['impor_kantah'] === 0 && $ij['luar_adm']['acak'] === 35);
$kecil = collect($lapSvc->jalankan(['impor_ragu_kantah' => true, 'target' => ['shift' => 8, 'luar_adm' => 5]] + $lprm, $adm, true)['per_jenis'])->keyBy('jenis');
t('impor dibatasi target (8 < 12 -> impor 8, acak 0)', $kecil['shift']['impor_kantah'] === 8 && $kecil['shift']['acak'] === 0);
$kosong();
$implan = $lapSvc->jalankan(['impor_ragu_kantah' => true] + $lprm, $adm);
$tim = TitikLapangan::where('batch_id', $implan['batch_id'])->get();
t('tersimpan: 12 titik bersumber impor_kantah = bidang ragu', $tim->filter(fn ($t) => $t->getRawOriginal('sumber') === 'impor_kantah')->pluck('feature_id')->sort()->values()->all() === collect($cand)->sort()->values()->all());
t('batch tercatat impor_ragu_kantah = true', SamplingBatch::find($implan['batch_id'])->impor_ragu_kantah === true);

echo "I. HTTP: hak akses dan kontrak API\n";
$kosong();
use Laravel\Sanctum\Sanctum;
$panggil = function (?User $u, string $metode, string $uri, array $body = []) use ($app) {
    if ($u) { Sanctum::actingAs($u, ['*']); } else { app('auth')->forgetGuards(); }
    $req = Illuminate\Http\Request::create($uri, $metode, $body, [], [], ['HTTP_ACCEPT' => 'application/json', 'CONTENT_TYPE' => 'application/json'], $body ? json_encode($body) : null);
    $res = $app->make(Illuminate\Contracts\Http\Kernel::class)->handle($req);
    return [$res->getStatusCode(), json_decode($res->getContent(), true)];
};
$penilai = User::find($pids[0]); $surveyor = User::find($sids[0]);
t('GET tanpa login -> 401', $panggil(null, 'GET', '/api/sampling?metode=kantah')[0] === 401);
t('GET sebagai penilai -> 403', $panggil($penilai, 'GET', '/api/sampling?metode=kantah')[0] === 403);
t('GET sebagai surveyor -> 403', $panggil($surveyor, 'GET', '/api/sampling?metode=lapangan')[0] === 403);
[$st, $cfg] = $panggil($koor, 'GET', '/api/sampling?metode=kantah');
t('GET koordinator kantah -> 200 dgn kontrak (seed, target_default, kantah[], jenis[7])', $st === 200 && $cfg['target_default'] === 100 && count($cfg['kantah']) === 3 && count($cfg['jenis']) === 7 && isset($cfg['jenis'][0]['per_kantah']));
$sh = collect($cfg['jenis'])->firstWhere('jenis', 'shift');
t('populasi di GET = hitungan langsung DB', $sh['populasi'] === DB::table('shp_features')->where('anomali_bidang_tdk_tepat', true)->count() && array_sum(array_column($sh['per_kantah'], 'populasi')) === $sh['populasi']);
[$st, $cfgL] = $panggil($koor, 'GET', '/api/sampling?metode=lapangan');
t('GET lapangan -> hanya 2 jenis + jumlah_kontrol 10', $st === 200 && count($cfgL['jenis']) === 2 && $cfgL['jumlah_kontrol'] === 10 && collect($cfgL['jenis'])->pluck('jenis')->all() === ['shift', 'luar_adm']);
t('GET metode salah -> 422', $panggil($koor, 'GET', '/api/sampling?metode=xx')[0] === 422);
t('POST sebagai koordinator -> 403', $panggil($koor, 'POST', '/api/sampling?metode=kantah', ['seed' => 1, 'target' => ['shift' => 10]])[0] === 403);
t('POST sebagai penilai -> 403', $panggil($penilai, 'POST', '/api/sampling?metode=kantah', ['seed' => 1, 'target' => ['shift' => 10]])[0] === 403);
t('POST lapangan target overlap_gap -> 422', $panggil($adm, 'POST', '/api/sampling?metode=lapangan', ['seed' => 1, 'target' => ['overlap_gap' => 10]])[0] === 422);
t('POST target jenis asing -> 422', $panggil($adm, 'POST', '/api/sampling?metode=kantah', ['seed' => 1, 'target' => ['zzz' => 10]])[0] === 422);
t('POST tanpa seed -> 422', $panggil($adm, 'POST', '/api/sampling?metode=kantah', ['target' => ['shift' => 10]])[0] === 422);
t('POST proporsi_kontrol > 0,5 -> 422', $panggil($adm, 'POST', '/api/sampling?metode=kantah', ['seed' => 1, 'target' => ['shift' => 10], 'proporsi_kontrol' => 0.9])[0] === 422);
$nBatch = SamplingBatch::count(); $nTugas = PenugasanPenilaian::count();
[$st, $sm] = $panggil($adm, 'POST', '/api/sampling?metode=kantah&simulasi=1', ['seed' => 5, 'target' => ['shift' => 40, 'luar_adm' => 20]]);
t('POST simulasi -> 200, tanpa batch_id', $st === 200 && $sm['batch_id'] === null && $sm['simulasi'] === true);
t('POST simulasi tidak menambah batch/penugasan', SamplingBatch::count() === $nBatch && PenugasanPenilaian::count() === $nTugas);
[$st, $po] = $panggil($adm, 'POST', '/api/sampling?metode=kantah', ['seed' => 5, 'target' => ['shift' => 40, 'luar_adm' => 20]]);
t('POST admin -> 201 + batch_id + metode', $st === 201 && str_starts_with($po['batch_id'], 'KTH-') && $po['metode'] === 'kantah');
[$st, $po2] = $panggil($adm, 'POST', '/api/sampling?metode=kantah', ['seed' => 5, 'target' => ['shift' => 40]]);
t('POST kedua tanpa ganti -> 409 dgn pesan', $st === 409 && str_contains($po2['message'], 'ganti_batch_aktif'));
[$st, ] = $panggil($adm, 'POST', '/api/sampling?metode=kantah', ['seed' => 5, 'target' => ['shift' => 40], 'ganti_batch_aktif' => true]);
t('POST dengan ganti_batch_aktif -> 201', $st === 201);
[$st, $cfg2] = $panggil($koor, 'GET', '/api/sampling?metode=kantah');
t('GET menampilkan batch_aktif terbaru', $cfg2['batch_aktif']['id'] === SamplingBatch::aktif('kantah')->value('id') && $cfg2['batch_aktif']['seed'] === 5);
[$st, $pl] = $panggil($adm, 'POST', '/api/sampling?metode=lapangan', ['seed' => 5, 'target' => ['shift' => 10, 'luar_adm' => 10], 'jumlah_kontrol' => 4]);
t('POST lapangan -> 201, 24 titik', $st === 201 && $pl['total_titik'] === 24);
[, $cfgL2] = $panggil($koor, 'GET', '/api/sampling?metode=lapangan');
t('GET lapangan memuat klaster dari batch aktif (Σ = 24)', array_sum(array_map(fn ($k) => $k['shift'] + $k['luar_adm'], $cfgL2['klaster'])) === 24);

echo "\nHasil: $ok lulus, $fail gagal\n"; exit($fail ? 1 : 0);
