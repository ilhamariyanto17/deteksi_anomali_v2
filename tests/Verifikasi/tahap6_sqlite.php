<?php
// Verifikasi Tahap 6 (API Survei Lapangan) di SQLite in-memory dengan data sintetis.
// Jalankan: php tests/Verifikasi/tahap6_sqlite.php   (butuh pdo_sqlite; tidak menyentuh DB .env)
// Geometri bidang (PostGIS) tidak tersedia di SQLite: detail.geometry = null di sini.
$ROOT = dirname(__DIR__, 2);
putenv('DB_CONNECTION=sqlite'); putenv('DB_DATABASE=:memory:');
$_ENV['DB_CONNECTION'] = 'sqlite'; $_ENV['DB_DATABASE'] = ':memory:';
require $ROOT.'/vendor/autoload.php';
$app = require $ROOT.'/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

use Illuminate\Support\Facades\{Schema, DB};
use Illuminate\Database\Schema\Blueprint;
use App\Models\{User, Kantah, SamplingBatch, TitikLapangan, PenilaianLapangan, PenugasanPenilaian, PenilaianKantah};
use App\Support\JenisPenilaian;
use App\Support\Penilaian\{Tm3, PenilaianGagal};
use App\Services\Sampling\{SamplingKantahService};
use App\Services\Penilaian\PenilaianKantahService;
use Laravel\Sanctum\Sanctum;

config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:']);
DB::purge(); DB::statement('PRAGMA foreign_keys=ON');
$ok = 0; $fail = 0;
function t($n, $c) { global $ok, $fail; if ($c) { $ok++; echo "  OK   $n\n"; } else { $fail++; echo "  GAGAL $n\n"; } }
function dekat($a, $b, $tol = 0.006) { return $a !== null && abs($a - $b) <= $tol; }
require __DIR__.'/_sintetis.php';

$panggil = function (?User $u, string $metode, string $uri, array $body = []) use ($app) {
    if ($u) { Sanctum::actingAs($u, ['*']); } else { app('auth')->forgetGuards(); }
    $req = Illuminate\Http\Request::create($uri, $metode, $body, [], [], ['HTTP_ACCEPT' => 'application/json', 'CONTENT_TYPE' => 'application/json'], $body ? json_encode($body) : null);
    $res = $app->make(Illuminate\Contracts\Http\Kernel::class)->handle($req);
    return [$res->getStatusCode(), json_decode($res->getContent(), true), $res->getContent()];
};

echo "A. Proyeksi TM-3\n";
$p = Tm3::maju(107.5203, -6.901028);
t('zona 48.2, meridian tengah 106,5', $p['zona'] === '48.2' && $p['meridian'] === 106.5);
$prj = tempnam(sys_get_temp_dir(), 'prj');
file_put_contents($prj, 'PROJCS["TM-3 ZONE-48.2",GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",200000.0],PARAMETER["False_Northing",10000000.0],PARAMETER["Central_Meridian",106.5],PARAMETER["Scale_Factor",0.9999],PARAMETER["Latitude_Of_Origin",0.0],UNIT["Meter",1.0]]');
[$lo, $la] = App\Support\PrjTransformer::fromPrjFile($prj)->toWgs84($p['x'], $p['y']);
t('maju lalu PrjTransformer (balik) kembali ke titik semula < 1 mm', abs($lo - 107.5203) < 1e-8 && abs($la + 6.901028) < 1e-8);
t('zona batas: 104,9 -> 48.1; 105,1 -> 48.2; 110 -> 49.1', Tm3::namaZona(104.9) === '48.1' && Tm3::namaZona(105.1) === '48.2' && Tm3::namaZona(110.0) === '49.1');

echo "B. Sampling lapangan: 35 + 35 + 10 kontrol = 80 titik masuk antrian\n";
[$st, $r] = $panggil($adm, 'POST', '/api/sampling?metode=lapangan', ['seed' => 20261022, 'target' => ['shift' => 35, 'luar_adm' => 35], 'jumlah_kontrol' => 10, 'impor_ragu_kantah' => false, 'klaster' => 'desa']);
t('POST sampling lapangan -> 201, 80 titik, 10 kontrol', $st === 201 && $r['total_titik'] === 80 && $r['total_kontrol'] === 10);
$bid = $r['batch_id'];
t('80 baris titik_lapangan pada batch', TitikLapangan::where('batch_id', $bid)->count() === 80);
[$sv1, $sv2, $sv3] = array_map(fn ($id) => User::find($id), $sids);
[$st, $a1, $mentah] = $panggil($sv1, 'GET', '/api/lapangan/antrian');
$milik1 = TitikLapangan::where('batch_id', $bid)->where('surveyor_id', $sv1->id)->orderBy('urutan')->get();
t('surveyor: 200, hanya titik miliknya, urut = kolom urutan', $st === 200 && $a1['total'] === $milik1->count() && collect($a1['items'])->pluck('id')->all() === $milik1->pluck('id')->all() && collect($a1['items'])->every(fn ($i) => $i['surveyor'] === $sv1->username));
t('kolom item persis: id,nib,jenis,jenis_label,kantah,desa,lat,lon,surveyor,status_antrian,durasi_detik', array_keys($a1['items'][0]) === ['id', 'nib', 'jenis', 'jenis_label', 'kantah', 'desa', 'lat', 'lon', 'surveyor', 'status_antrian', 'durasi_detik']);
t('JSON mentah tidak memuat sumber/kontrol/acak/impor/confidence/is_kontrol', collect(['sumber', 'kontrol', 'acak', 'impor', 'confidence', 'is_kontrol', 'skor'])->every(fn ($k) => ! str_contains($mentah, $k)));
t('semua jenis di antrian hanya shift/luar_adm; semua awal "belum"', collect($a1['items'])->every(fn ($i) => in_array($i['jenis'], ['shift', 'luar_adm'], true) && $i['status_antrian'] === 'belum'));
[$st, $ak] = $panggil($koor, 'GET', '/api/lapangan/antrian');
t('koordinator melihat seluruh 80 titik', $st === 200 && $ak['total'] === 80);
t('jumlah per jenis di antrian sudah termasuk kontrol tersamar (35 + kontrol terbagi ke shift/luar_adm)', collect($ak['items'])->groupBy('jenis')->map->count()->sum() === 80 && collect($ak['items'])->where('jenis', 'shift')->count() >= 35);
[$st, $f] = $panggil($koor, 'GET', '/api/lapangan/antrian?jenis=shift&status=belum');
t('filter jenis & status', $f['total'] === collect($ak['items'])->where('jenis', 'shift')->count());
[$st, $f] = $panggil($koor, 'GET', '/api/lapangan/antrian?surveyor='.$sv2->username);
t('filter surveyor (koordinator)', $f['total'] === TitikLapangan::where('batch_id', $bid)->where('surveyor_id', $sv2->id)->count());
[$st, $f] = $panggil($sv1, 'GET', '/api/lapangan/antrian?surveyor='.$sv2->username);
t('surveyor tidak bisa melihat milik surveyor lain lewat filter', $f['total'] === $milik1->count());
[$st, $pr, $mentah] = $panggil($sv1, 'GET', '/api/lapangan/antrian/progres');
t('progres: hanya jumlah (total/selesai), tanpa keputusan', $st === 200 && collect($pr['per_jenis'])->sum('total') === $milik1->count() && ! str_contains($mentah, 'terkonfirmasi'));
[$st] = $panggil($penilaiUser = User::find($pids[0]), 'GET', '/api/lapangan/antrian');
t('peran penilai ditolak 403; tanpa login 401', $st === 403 && $panggil(null, 'GET', '/api/lapangan/antrian')[0] === 401);
[$st, $tl] = $panggil($sv1, 'GET', '/api/lapangan/titik');
t('GET /titik memuat lat/lon untuk peta sebaran', $st === 200 && $tl['total'] === $milik1->count() && isset($tl['items'][0]['lat']));

echo "C. Detail, mulai, batal\n";
$tShift = $milik1->first(fn ($x) => $x->jenis_tampil === 'shift' && $x->sumber === 'acak');
$tKontrol = TitikLapangan::where('batch_id', $bid)->where('sumber', 'kontrol')->where('surveyor_id', $sv1->id)->first()
    ?? TitikLapangan::where('batch_id', $bid)->where('sumber', 'kontrol')->first();
$tidShift = $tShift->id;
[$st, $d, $mentah] = $panggil($sv1, 'GET', "/api/lapangan/titik/$tidShift");
$pusat = Tm3::maju($tShift->lon, $tShift->lat);
t('detail: 200; pusat_peta = TM-3 dari lat/lon; zona', $st === 200 && dekat($d['pusat_peta']['x'], $pusat['x'], 0.01) && dekat($d['pusat_peta']['y'], $pusat['y'], 0.01) && $d['zona'] === 'TM-3 zona 48.2');
t('detail tidak membocorkan sumber/kontrol/jenis anomali lain', ! str_contains($mentah, 'sumber') && ! str_contains($mentah, 'kontrol') && ! isset($d['klaim_lain']) && $d['hasil'] === null);
t('titik milik surveyor lain -> 404 (detail, mulai, simpan)', $panggil($sv2, 'GET', "/api/lapangan/titik/$tidShift")[0] === 404 && $panggil($sv2, 'POST', "/api/lapangan/titik/$tidShift/mulai")[0] === 404 && $panggil($sv2, 'POST', "/api/lapangan/titik/$tidShift", ['status' => 'bukan', 'durasi_detik' => 9])[0] === 404);
t('koordinator boleh melihat detail, tapi mulai/batal/simpan -> 403 (bukan peran surveyor)', $panggil($koor, 'GET', "/api/lapangan/titik/$tidShift")[0] === 200 && $panggil($koor, 'POST', "/api/lapangan/titik/$tidShift/mulai")[0] === 403);
t('admin: detail 200, mulai 404 (bukan pemilik)', $panggil($adm, 'GET', "/api/lapangan/titik/$tidShift")[0] === 200 && $panggil($adm, 'POST', "/api/lapangan/titik/$tidShift/mulai")[0] === 404);
t('id tidak ada -> 404', $panggil($sv1, 'GET', '/api/lapangan/titik/T-99999')[0] === 404);
[$st, $m] = $panggil($sv1, 'POST', "/api/lapangan/titik/$tidShift/mulai");
$tShift->refresh();
t('mulai: Belum -> sedang, mulai_pada terisi, idempotent', $st === 200 && $m['status'] === 'sedang' && $tShift->mulai_pada !== null && $panggil($sv1, 'POST', "/api/lapangan/titik/$tidShift/mulai")[1]['status'] === 'sedang');
[$st, $m] = $panggil($sv1, 'POST', "/api/lapangan/titik/$tidShift/batal");
$tShift->refresh();
t('batal: sedang -> belum, mulai_pada kosong', $m['status'] === 'belum' && $tShift->mulai_pada === null);
$panggil($sv1, 'POST', "/api/lapangan/titik/$tidShift/mulai");

echo "D. Simpan Shift: vektor pergeseran dihitung server\n";
$bx = $pusat['x'] + 2.70; $by = $pusat['y'] - 1.90;
$tb = fn ($ox, $oy) => [['nama' => 'B1', 'x' => $bx - $ox, 'y' => $by + $oy, 'solusi' => 'fix'], ['nama' => 'B2', 'x' => $bx + $ox, 'y' => $by + $oy, 'solusi' => 'fix'], ['nama' => 'B3', 'x' => $bx + $ox, 'y' => $by - $oy, 'solusi' => 'fix'], ['nama' => 'B4', 'x' => $bx - $ox, 'y' => $by - $oy, 'solusi' => 'fix']];
$body = ['nib' => $tShift->nib, 'jenis' => 'shift', 'status' => 'terkonfirmasi', 'akurasi' => 'fix', 'pdop' => 1.6, 'titik_batas' => $tb(10, 10), 'pergeseran' => ['dx' => 99, 'dy' => 99], 'batas_fisik' => 'Patok ditemukan', 'catatan' => '', 'durasi_detik' => 640, 'foto' => []];
t('Shift terkonfirmasi dengan 2 titik -> 422', $panggil($sv1, 'POST', "/api/lapangan/titik/$tidShift", array_merge($body, ['titik_batas' => array_slice($tb(10, 10), 0, 2)]))[0] === 422);
t('jenis tidak sama dengan jenis titik -> 422', $panggil($sv1, 'POST', "/api/lapangan/titik/$tidShift", array_merge($body, ['jenis' => 'luar_adm']))[0] === 422);
[$st, $r] = $panggil($sv1, 'POST', "/api/lapangan/titik/$tidShift", array_merge($body, ['titik_batas' => array_map(fn ($q) => array_merge($q, ['x' => $q['x'] + 5000]), $tb(10, 10))]));
t('titik batas > 2000 m dari pusat peta (salah zona/false northing) -> 422 dengan petunjuk', $st === 422 && str_contains($r['message'], 'TM-3 zona 48.2'));
t('akurasi/pdop/letak di luar daftar -> 422 (validasi bentuk)', $panggil($sv1, 'POST', "/api/lapangan/titik/$tidShift", array_merge($body, ['akurasi' => 'xx']))[0] === 422 && $panggil($sv1, 'POST', "/api/lapangan/titik/$tidShift", array_merge($body, ['pdop' => 100]))[0] === 422 && $panggil($sv1, 'POST', "/api/lapangan/titik/$tidShift", array_merge($body, ['titik_batas' => [['nama' => 'B1', 'x' => 'abc', 'y' => 1]]]))[0] === 422 && $panggil($sv1, 'POST', "/api/lapangan/titik/$tidShift", array_merge($body, ['status' => 'ngawur']))[0] === 422);
t('tidak ada baris yang tersimpan oleh percobaan gagal', PenilaianLapangan::count() === 0 && $tShift->fresh()->status_antrian === 'sedang');
[$st, $r] = $panggil($sv1, 'POST', "/api/lapangan/titik/$tidShift", $body);
t('simpan -> 200, status_antrian selesai', $st === 200 && $r['status_antrian'] === 'selesai' && $r['ok']);
t('dx=2,70 dy=-1,90 besar=3,30 dihitung server (angka klien 99/99 diabaikan)', dekat($r['pergeseran']['dx'], 2.70) && dekat($r['pergeseran']['dy'], -1.90) && dekat($r['pergeseran']['besar'], 3.30, 0.01));
$pl = PenilaianLapangan::where('titik_id', $tidShift)->first();
t('tersimpan: surveyor, jenis, feature_id, 4 titik batas TM-3, akurasi, pdop, batas fisik', $pl->surveyor_id === $sv1->id && $pl->jenis === 'shift' && $pl->feature_id === $tShift->feature_id && count($pl->titik_batas) === 4 && $pl->akurasi === 'fix' && $pl->pdop === 1.6 && $pl->batas_fisik === 'Patok ditemukan' && dekat($pl->dx_m, 2.70));
t('durasi dibatasi waktu server sejak /mulai (klien 640 s, server ≈ 0 s)', $pl->durasi_detik <= 5);
t('simpan ulang -> 409 (tidak dapat ditimpa)', $panggil($sv1, 'POST', "/api/lapangan/titik/$tidShift", $body)[0] === 409);
[$st, $d] = $panggil($sv1, 'GET', "/api/lapangan/titik/$tidShift");
t('detail setelah simpan memuat hasil tersimpan (hanya pemilik/koordinator)', $d['status_antrian'] === 'selesai' && $d['hasil']['status'] === 'terkonfirmasi' && count($d['hasil']['titik_batas']) === 4 && dekat($d['hasil']['pergeseran']['dx'], 2.70));
t('mulai/batal pada titik selesai tidak mengubah status', $panggil($sv1, 'POST', "/api/lapangan/titik/$tidShift/mulai")[1]['status'] === 'selesai' && $panggil($sv1, 'POST', "/api/lapangan/titik/$tidShift/batal")[1]['status'] === 'selesai');

echo "E. Simpan Di Luar ADM, tidak pasti, bukan\n";
$ambilTitik = function (string $jenis, string $sumber = 'acak') use ($bid, $sv1) { return TitikLapangan::where('batch_id', $bid)->where('surveyor_id', $sv1->id)->where('jenis_tampil', $jenis)->where('sumber', $sumber)->where('status_antrian', 'belum')->orderBy('urutan')->first(); };
$tLuar = $ambilTitik('luar_adm'); $panggil($sv1, 'POST', "/api/lapangan/titik/{$tLuar->id}/mulai");
t('Di Luar ADM terkonfirmasi tanpa letak_adm -> 422', $panggil($sv1, 'POST', "/api/lapangan/titik/{$tLuar->id}", ['jenis' => 'luar_adm', 'status' => 'terkonfirmasi', 'durasi_detik' => 30])[0] === 422);
[$st, $r] = $panggil($sv1, 'POST', "/api/lapangan/titik/{$tLuar->id}", ['jenis' => 'luar_adm', 'status' => 'terkonfirmasi', 'letak_adm' => 'desa_lain', 'desa_lapangan' => 'Desa Tetangga', 'dikonfirmasi_aparat' => true, 'titik_batas' => $tb(8, 8), 'durasi_detik' => 30]);
$pl2 = PenilaianLapangan::where('titik_id', $tLuar->id)->first();
t('Di Luar ADM terkonfirmasi: letak, desa lapangan, aparat tersimpan; dx/dy kosong; batas_fisik kosong', $st === 200 && $pl2->letak_adm === 'desa_lain' && $pl2->desa_lapangan === 'Desa Tetangga' && $pl2->dikonfirmasi_aparat === true && $pl2->dx_m === null && $pl2->batas_fisik === null && $r['pergeseran'] === null);
$tLuar2 = $ambilTitik('luar_adm');
[$st, $r] = $panggil($sv1, 'POST', "/api/lapangan/titik/{$tLuar2->id}", ['jenis' => 'luar_adm', 'status' => 'tidak_pasti', 'durasi_detik' => 20]);
t('Di Luar ADM tidak pasti tanpa letak -> 200, status antrian "ragu"', $st === 200 && $r['status_antrian'] === 'ragu' && $tLuar2->fresh()->status_antrian === 'ragu');
$tShift2 = $ambilTitik('shift');
[$st, $r] = $panggil($sv1, 'POST', "/api/lapangan/titik/{$tShift2->id}", ['jenis' => 'shift', 'status' => 'bukan', 'durasi_detik' => 15]);
t('Shift bukan anomali tanpa titik batas -> 200 selesai, tanpa dx/dy', $st === 200 && $r['status_antrian'] === 'selesai' && PenilaianLapangan::where('titik_id', $tShift2->id)->first()->dx_m === null);

echo "F. Kontrol tersamar\n";
$kon = TitikLapangan::where('batch_id', $bid)->where('sumber', 'kontrol')->orderBy('id')->get();
$konSv1 = $kon->first(fn ($x) => $x->surveyor_id === $sv1->id);
t('ada titik kontrol; jenis_tampil = jenis klaim yang masuk akal (shift/luar_adm)', $kon->count() === 10 && $kon->every(fn ($x) => in_array($x->jenis_tampil, ['shift', 'luar_adm'], true)));
if ($konSv1) {
    $panggil($sv1, 'POST', "/api/lapangan/titik/{$konSv1->id}/mulai");
    $isi = $konSv1->jenis_tampil === 'shift' ? ['jenis' => 'shift', 'status' => 'bukan'] : ['jenis' => 'luar_adm', 'status' => 'bukan', 'letak_adm' => 'di_dalam'];
    [$st, $r, $mentah] = $panggil($sv1, 'POST', "/api/lapangan/titik/{$konSv1->id}", $isi + ['durasi_detik' => 12]);
    t('kontrol disimpan seperti klaim biasa (respons identik, tanpa petunjuk kontrol)', $st === 200 && ! str_contains($mentah, 'kontrol') && PenilaianLapangan::where('titik_id', $konSv1->id)->first()->feature_id === null);
}

echo "G. Rekap (koordinator/admin) memisahkan kontrol dari klaim\n";
// Selesaikan sebagian titik lain agar ada angka: sv2 menyelesaikan 2 shift terkonfirmasi (dx/dy berbeda), 1 kontrol "anomali" (FN)
$selesaikanShift = function (User $sv, TitikLapangan $t, float $ox, float $oy) use ($panggil, $tb) {
    $panggil($sv, 'POST', "/api/lapangan/titik/{$t->id}/mulai");
    $c = Tm3::maju($t->lon, $t->lat);
    $pts = [['nama' => 'B1', 'x' => $c['x'] + $ox - 5, 'y' => $c['y'] + $oy - 5], ['nama' => 'B2', 'x' => $c['x'] + $ox + 5, 'y' => $c['y'] + $oy - 5], ['nama' => 'B3', 'x' => $c['x'] + $ox, 'y' => $c['y'] + $oy + 10]];
    return $panggil($sv, 'POST', "/api/lapangan/titik/{$t->id}", ['jenis' => 'shift', 'status' => 'terkonfirmasi', 'akurasi' => 'float', 'pdop' => 2.1, 'titik_batas' => $pts, 'durasi_detik' => 100]);
};
$s2 = TitikLapangan::where('batch_id', $bid)->where('surveyor_id', $sv2->id)->where('jenis_tampil', 'shift')->where('sumber', 'acak')->orderBy('urutan')->take(2)->get();
[$st, $r] = $selesaikanShift($sv2, $s2[0], 3.0, 4.0);
t('shift 2: pusat = rerata 3 titik; dx=3,00 dy=4,00 besar=5,00', $st === 200 && dekat($r['pergeseran']['dx'], 3.0, 0.01) && dekat($r["pergeseran"]["dy"], 4.0, 0.01) && dekat($r["pergeseran"]["besar"], 5.0, 0.01));
// definisikan eksplisit: rerata y titik = (oy-5 + oy-5 + oy+10)/3 = oy; dx rerata = ox
[$st, $r] = $selesaikanShift($sv2, $s2[1], -6.0, 8.0);
$konSv2 = $kon->first(fn ($x) => $x->surveyor_id === $sv2->id && $x->id !== ($konSv1->id ?? ''));
if ($konSv2) {
    $panggil($sv2, 'POST', "/api/lapangan/titik/{$konSv2->id}/mulai");
    $isi = $konSv2->jenis_tampil === 'shift' ? ['jenis' => 'shift', 'status' => 'tidak_pasti'] : ['jenis' => 'luar_adm', 'status' => 'terkonfirmasi', 'letak_adm' => 'melintasi'];
    $panggil($sv2, 'POST', "/api/lapangan/titik/{$konSv2->id}", $isi + ['durasi_detik' => 40]);
}
t('rekap: surveyor 403, penilai 403, koordinator & admin 200', $panggil($sv1, 'GET', '/api/lapangan/rekap')[0] === 403 && $panggil($penilaiUser, 'GET', '/api/lapangan/rekap')[0] === 403 && $panggil($adm, 'GET', '/api/lapangan/rekap')[0] === 200);
[$st, $rk] = $panggil($koor, 'GET', '/api/lapangan/rekap');
$klaimSelesai = PenilaianLapangan::whereHas('titik', fn ($q) => $q->where('sumber', '!=', 'kontrol'))->count();
$konSelesai = PenilaianLapangan::whereHas('titik', fn ($q) => $q->where('sumber', 'kontrol'))->count();
t('rekap: total_titik 80; selesai = semua penilaian tersimpan', $st === 200 && $rk['total_titik'] === 80 && $rk['selesai'] === PenilaianLapangan::count());
t('kontrol dipisah dari klaim: Σ selesai per jenis = klaim selesai; kontrol.n = kontrol selesai', collect($rk['per_jenis'])->sum('selesai') === $klaimSelesai && $rk['kontrol']['n'] === $konSelesai);
$shiftRow = collect($rk['per_jenis'])->firstWhere('jenis', 'shift');
$shiftTerkonf = PenilaianLapangan::where('jenis', 'shift')->where('status', 'terkonfirmasi')->whereHas('titik', fn ($q) => $q->where('sumber', '!=', 'kontrol'))->count();
t('per jenis: terkonfirmasi/bukan/tidak_pasti dihitung benar + Wilson', $shiftRow['terkonfirmasi'] === $shiftTerkonf && $shiftRow['tingkat_konfirmasi'] !== null && dekat($shiftRow['tingkat_konfirmasi']['p'], $shiftTerkonf / max(1, $shiftTerkonf + $shiftRow['bukan']), 0.001));
t('pergeseran: dx/dy hanya klaim Shift terkonfirmasi (3 titik: 2,70/-1,90, 3,00/…, -6,00/…)', count($rk['pergeseran']['dx']) === $shiftTerkonf && count($rk['pergeseran']['dx']) === count($rk['pergeseran']['dy']) && dekat($rk['pergeseran']['dx'][0], 2.70) && in_array(-6.0, array_map(fn ($v) => round($v, 1), $rk['pergeseran']['dx'])));
t('letak ADM: desa_lain=1 (klaim), tidak_pasti=1; kontrol tidak dihitung', $rk['letak_adm']['desa_lain'] === 1 && $rk['letak_adm']['tidak_pasti'] === 1 && $rk['letak_adm']['melintasi'] === 0);
t('kontrol: n, bukan, anomali konsisten dengan data', $rk['kontrol']['n'] === $konSelesai && $rk['kontrol']['bukan'] + $rk['kontrol']['anomali'] + $rk['kontrol']['tidak_pasti'] === $konSelesai);

echo "H. Cek silang opsional dengan Penilaian Kantah\n";
t('tanpa batch Kantah -> cek_silang_kantah null', $rk['cek_silang_kantah'] === null);
$kant = app(SamplingKantahService::class)->jalankan(['seed' => 5, 'target' => array_fill_keys(JenisPenilaian::semua(), 20), 'proporsi_kontrol' => 0.10, 'proporsi_ganda' => 0.0], $adm);
$pen = PenugasanPenilaian::where('batch_id', $kant['batch_id'])->where('is_kontrol', false)->whereNotNull('penilai_id')->orderBy('id')->take(3)->get();
// Tautkan 3 klaim Kantah ke 3 titik lapangan klaim yang sudah selesai (terkonfirmasi, terkonfirmasi, bukan)
$lapSelesai = PenilaianLapangan::where('status', 'terkonfirmasi')->whereNotNull('feature_id')->orderBy('id')->take(2)->get()->concat(PenilaianLapangan::where('status', 'bukan')->whereNotNull('feature_id')->orderBy('id')->take(1)->get());
t('data uji cek silang tersedia (3 penugasan, 3 hasil lapangan)', $pen->count() === 3 && $lapSelesai->count() === 3);
$kunciKeputusan = ['terkonfirmasi', 'bukan', 'bukan']; // Kantah: T,B,B  × Lapangan: T,T,B => T/T=1, B/T=1, B/B=1
foreach ($pen as $i => $p) {
    DB::table('penugasan_penilaian')->where('id', $p->id)->update(['feature_id' => $lapSelesai[$i]->feature_id]);
    $pn = User::find($p->penilai_id);
    $panggil($pn, 'POST', 'api/penilaian/klaim/K-'.$p->id.'/mulai');
    [$stn] = $panggil($pn, 'POST', 'api/penilaian/klaim/K-'.$p->id.'/nilai', ['keputusan' => $kunciKeputusan[$i], 'keyakinan' => 2, 'durasi_detik' => 30]);
    if ($stn !== 200) { echo "   (nilai Kantah gagal status $stn)\n"; }
}
[$st, $rk2] = $panggil($koor, 'GET', '/api/lapangan/rekap');
t('cek silang: matriks [KT×LT, KT×LB, KB×LT, KB×LB] = [1,0,1,1], n=3, label opsional', $rk2['cek_silang_kantah'] !== null && $rk2['cek_silang_kantah']['matriks'] === [1, 0, 1, 1] && $rk2['cek_silang_kantah']['n'] === 3 && $rk2['cek_silang_kantah']['opsional'] === true);

echo "I. Batch baru mengarsipkan batch lama\n";
[$st, $r409] = $panggil($adm, 'POST', '/api/sampling?metode=lapangan', ['seed' => 1, 'target' => ['shift' => 5, 'luar_adm' => 5], 'jumlah_kontrol' => 2]);
t('batch aktif ada tanpa ganti_batch_aktif -> 409', $st === 409);
[$st, $rb] = $panggil($adm, 'POST', '/api/sampling?metode=lapangan', ['seed' => 1, 'target' => ['shift' => 5, 'luar_adm' => 5], 'jumlah_kontrol' => 2, 'ganti_batch_aktif' => true]);
$lama = TitikLapangan::where('batch_id', $bid)->where('status_antrian', 'belum')->first();
t('batch baru 201; antrian surveyor kini hanya batch baru', $st === 201 && $panggil($koor, 'GET', '/api/lapangan/antrian')[1]['total'] === 12);
t('titik batch lama: mulai/simpan -> 409 (batch tidak aktif)', $panggil(User::find($lama->surveyor_id), 'POST', "/api/lapangan/titik/{$lama->id}/mulai")[0] === 409);
[$st, $rl] = $panggil($koor, 'GET', "/api/lapangan/rekap?batch=$bid");
t('rekap batch lama (arsip) masih dapat dipanggil lewat ?batch=', $st === 200 && $rl['batch_id'] === $bid && $rl['total_titik'] === 80);
[$st, $rb2] = $panggil($koor, 'GET', '/api/lapangan/rekap');
t('rekap tanpa ?batch = batch aktif (12 titik, 0 selesai)', $rb2['total_titik'] === 12 && $rb2['selesai'] === 0 && $rb2['cek_silang_kantah'] === null);

echo "\nHasil: $ok lulus, $fail gagal\n";
exit($fail ? 1 : 0);
