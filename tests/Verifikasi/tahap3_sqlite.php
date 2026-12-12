<?php
// Verifikasi Tahap 3 (API Penilaian Kantah) di SQLite in-memory dengan data sintetis.
// Jalankan: php tests/Verifikasi/tahap3_sqlite.php   (butuh pdo_sqlite; tidak menyentuh DB .env)
// Detail geometri/tetangga (PostGIS) diuji terpisah di tahap3_pgsql.php.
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
use App\Models\{User, Kantah, SamplingBatch, PenugasanPenilaian, PenilaianKantah};
use App\Support\JenisPenilaian;
use App\Support\Penilaian\{Statistik, PenilaianGagal};
use App\Services\Sampling\SamplingKantahService;
use App\Services\Penilaian\PenilaianKantahService;
use Laravel\Sanctum\Sanctum;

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
function dekat($a, $b, $tol = 0.002) { return $a !== null && abs($a - $b) <= $tol; }
function gagal(callable $f, int $status) { try { $f(); return false; } catch (PenilaianGagal $e) { return $e->status === $status; } }
require __DIR__.'/_sintetis.php';

$panggil = function (?User $u, string $metode, string $uri, array $body = []) use ($app) {
    if ($u) { Sanctum::actingAs($u, ['*']); } else { app('auth')->forgetGuards(); }
    $req = Illuminate\Http\Request::create($uri, $metode, $body, [], [], ['HTTP_ACCEPT' => 'application/json', 'CONTENT_TYPE' => 'application/json'], $body ? json_encode($body) : null);
    $res = $app->make(Illuminate\Contracts\Http\Kernel::class)->handle($req);
    return [$res->getStatusCode(), json_decode($res->getContent(), true), $res->getContent()];
};
$svc = app(PenilaianKantahService::class);
$sampling = app(SamplingKantahService::class);

echo "A. Statistik (angka rujukan dihitung manual)\n";
$w = Statistik::wilson(50, 100);
t('Wilson 50/100 = 0,4038 – 0,5962', dekat($w['lo'], 0.4038, 0.001) && dekat($w['hi'], 0.5962, 0.001) && $w['p'] === 0.5 && $w['n'] === 100);
$w0 = Statistik::wilson(0, 10);
t('Wilson 0/10: lo 0, hi ≈ 0,2775', $w0['lo'] === 0.0 && dekat($w0['hi'], 0.2775, 0.001));
$w1 = Statistik::wilson(10, 10);
t('Wilson 10/10: lo ≈ 0,7225, hi 1', dekat($w1['lo'], 0.7225, 0.001) && $w1['hi'] === 1.0);
t('Wilson n=0 -> null', Statistik::wilson(0, 0) === null);
$w69 = Statistik::wilson(6, 9);
t('Wilson 6/9 ≈ 0,354 – 0,880', dekat($w69['lo'], 0.354, 0.003) && dekat($w69['hi'], 0.880, 0.003));
$pasangan = array_merge(array_fill(0, 20, ['y', 'y']), array_fill(0, 5, ['y', 'n']), array_fill(0, 10, ['n', 'y']), array_fill(0, 15, ['n', 'n']));
t('kappa contoh buku teks (p_o 0,7, p_e 0,5) = 0,4', dekat(Statistik::kappa($pasangan), 0.4, 1e-9));
t('kappa 4 pasangan (T,T)(T,B)(B,B)(T,T) = 0,5', dekat(Statistik::kappa([['T', 'T'], ['T', 'B'], ['B', 'B'], ['T', 'T']]), 0.5, 1e-9));
t('kappa setuju sempurna dua kategori = 1', dekat(Statistik::kappa([['a', 'a'], ['b', 'b']]), 1.0, 1e-9));
t('kappa p_e = 1 (satu kategori) -> null; kosong -> null', Statistik::kappa([['a', 'a'], ['a', 'a']]) === null && Statistik::kappa([]) === null);
t('kappa tidak setuju sama sekali < 0', Statistik::kappa([['a', 'b'], ['b', 'a']]) < 0);

echo "B. Antrian: visibilitas dan aturan buta\n";
$prm = ['seed' => 20261022, 'target' => array_fill_keys(JenisPenilaian::semua(), 40), 'proporsi_kontrol' => 0.10, 'proporsi_ganda' => 0.15];
$samp = $sampling->jalankan($prm, $adm);
$bid = $samp['batch_id'];
$penilai = array_map(fn ($id) => User::find($id), $pids);
[$A, $B] = [$penilai[0], $penilai[1]];
$barisA = PenugasanPenilaian::where('batch_id', $bid)->where('penilai_id', $A->id)->orderBy('urutan')->get();
[$st, $r, $mentah] = $panggil($A, 'GET', '/api/penilaian/antrian');
t('penilai: 200 dan hanya barisnya sendiri', $st === 200 && $r['total'] === $barisA->count() && collect($r['items'])->every(fn ($i) => $i['penilai'] === $A->username));
t('urutan = kolom urutan (acak saat sampling)', collect($r['items'])->pluck('id')->all() === $barisA->map(fn ($x) => 'K-'.$x->id)->all());
t('kolom item: id,nib,jenis,jenis_label,kantah,desa,ada_su,penilai,status_antrian,durasi_detik', array_keys($r['items'][0]) === ['id', 'nib', 'jenis', 'jenis_label', 'kantah', 'desa', 'ada_su', 'penilai', 'status_antrian', 'durasi_detik']);
t('JSON mentah tidak memuat is_kontrol/is_ganda/grup/kontrol/ganda/confidence/keputusan', collect(['is_kontrol', 'is_ganda', 'grup_klaim', 'kontrol', 'ganda', 'confidence', 'keputusan', 'terkonfirmasi'])->every(fn ($k) => ! str_contains($mentah, $k)));
t('semua status awal "belum"', collect($r['items'])->every(fn ($i) => $i['status_antrian'] === 'belum'));
$gandaItem = PenugasanPenilaian::where('batch_id', $bid)->where('is_ganda', true)->first();
$mitra = PenugasanPenilaian::where('batch_id', $bid)->where('grup_klaim', $gandaItem->getRawOriginal('grup_klaim'))->where('id', '!=', $gandaItem->id)->first();
$userMitra = User::find($mitra->penilai_id); $userGanda = User::find($gandaItem->penilai_id);
[, $rg, $mg] = $panggil($userGanda, 'GET', '/api/penilaian/antrian');
t('item ganda: penilai tidak melihat id baris mitra', ! collect($rg['items'])->pluck('id')->contains('K-'.$mitra->id) && collect($rg['items'])->pluck('id')->contains('K-'.$gandaItem->id));
t('id baris ganda berbeda per penilai (tak bisa dicocokkan)', $mitra->id !== $gandaItem->id && $mitra->feature_id === $gandaItem->feature_id);
[$st, $rk] = $panggil($koor, 'GET', '/api/penilaian/antrian');
t('koordinator melihat seluruh batch', $st === 200 && $rk['total'] === $samp['total_penugasan']);
[, $ra] = $panggil($adm, 'GET', '/api/penilaian/antrian');
t('admin melihat seluruh batch', $ra['total'] === $samp['total_penugasan']);
t('koordinator: antrian tetap tanpa penanda kontrol/ganda', ! str_contains($panggil($koor, 'GET', '/api/penilaian/antrian')[2], 'is_kontrol'));
t('surveyor -> 403; tanpa login -> 401', $panggil($surveyor = User::find($sids[0]), 'GET', '/api/penilaian/antrian')[0] === 403 && $panggil(null, 'GET', '/api/penilaian/antrian')[0] === 401);
$jenisUji = $barisA->first()->jenis;
[, $rj] = $panggil($A, 'GET', '/api/penilaian/antrian?jenis='.$jenisUji);
t('filter jenis', $rj['total'] === $barisA->where('jenis', $jenisUji)->count() && collect($rj['items'])->every(fn ($i) => $i['jenis'] === $jenisUji));
t('filter status=sedang -> kosong awalnya', $panggil($A, 'GET', '/api/penilaian/antrian?status=sedang')[1]['total'] === 0);
[, $rp] = $panggil($koor, 'GET', '/api/penilaian/antrian?penilai='.$B->username);
t('koordinator: filter penilai', $rp['total'] === PenugasanPenilaian::where('batch_id', $bid)->where('penilai_id', $B->id)->count() && collect($rp['items'])->every(fn ($i) => $i['penilai'] === $B->username));
t('penilai: filter ?penilai=lain DIABAIKAN (tetap milik sendiri)', $panggil($A, 'GET', '/api/penilaian/antrian?penilai='.$B->username)[1]['total'] === $barisA->count());
$k2 = $barisA->first()->kantah_id; $namaK = Kantah::find($k2)->nama;
$hit = PenugasanPenilaian::where('batch_id', $bid)->where('penilai_id', $A->id)->where('kantah_id', $k2)->count();
t('filter kantah: id, nama, slug nama semua cocok', $panggil($A, 'GET', '/api/penilaian/antrian?kantah='.$k2)[1]['total'] === $hit && $panggil($A, 'GET', '/api/penilaian/antrian?kantah='.urlencode($namaK))[1]['total'] === $hit && $panggil($A, 'GET', '/api/penilaian/antrian?kantah='.Illuminate\Support\Str::slug($namaK))[1]['total'] === $hit);
t('filter kantah tak dikenal diabaikan (bukan mengosongkan)', $panggil($A, 'GET', '/api/penilaian/antrian?kantah=kota-tasikmalaya')[1]['total'] === $barisA->count());
t('ada_su mengikuti luas_su bidang', collect($r['items'])->every(fn ($i) => $i['ada_su'] === (trim((string) DB::table('shp_features')->where('nib', $i['nib'])->value('luas_su')) !== '')));

echo "C. Progres (hanya jumlah)\n";
[, $pg] = $panggil($A, 'GET', '/api/penilaian/antrian/progres');
t('penilai: per_jenis Σ total = jumlah barisnya; per_penilai hanya dirinya', array_sum(array_column($pg['per_jenis'], 'total')) === $barisA->count() && count($pg['per_penilai']) === 1 && $pg['per_penilai'][0]['penilai'] === $A->username);
t('kunci progres hanya jenis/jenis_label/total/selesai & penilai/total/selesai', array_keys($pg['per_jenis'][0]) === ['jenis', 'jenis_label', 'total', 'selesai'] && array_keys($pg['per_penilai'][0]) === ['penilai', 'total', 'selesai']);
[, $pk] = $panggil($koor, 'GET', '/api/penilaian/antrian/progres');
t('koordinator: per_penilai = 4 penilai, Σ total = seluruh penugasan', count($pk['per_penilai']) === 4 && array_sum(array_column($pk['per_penilai'], 'total')) === $samp['total_penugasan']);
t('progres awal: selesai = 0', array_sum(array_column($pk['per_jenis'], 'selesai')) === 0);

echo "D. Detail klaim\n";
$klA = $barisA->first();
[$st, $d, $dm] = $panggil($A, 'GET', '/api/penilaian/klaim/K-'.$klA->id);
t('pemilik: 200 dengan kontrak (id,nib,jenis,lokasi,geometry,tetangga,indikasi_ai,evidence,su_url,klaim_lain)', $st === 200 && $d['id'] === 'K-'.$klA->id && isset($d['lokasi']['desa'], $d['lokasi']['kecamatan'], $d['lokasi']['kabkota']) && array_key_exists('geometry', $d) && $d['tetangga']['type'] === 'FeatureCollection' && array_key_exists('indikasi_ai', $d) && array_key_exists('su_url', $d) && is_array($d['klaim_lain']));
t('detail tanpa is_kontrol/is_ganda/confidence/keputusan', collect(['is_kontrol', 'is_ganda', 'grup_klaim', 'confidence', 'keputusan'])->every(fn ($k) => ! str_contains($dm, $k)));
t('evidence berisi luas tertulis/peta/selisih (kunci UI)', isset($d['evidence']['luastertul_m2'], $d['evidence']['luaspeta_m2'], $d['evidence']['selisih_m2']));
$f = DB::table('shp_features')->where('id', $klA->feature_id)->first();
t('klaim_lain = label jenis lain yang berflag pada bidang', collect($d['klaim_lain'])->sort()->values()->all() === collect(JenisPenilaian::PETA)->filter(fn ($p, $k) => $k !== $klA->jenis && $f->{$p[0]})->map(fn ($p) => $p[2])->sort()->values()->all());
if ($UJI_PG) {
    $punyaKoord = DB::table('shp_features')->where('id', $klA->feature_id)->whereNotNull('center_lat')->exists();
    t('PostGIS: geometri = GeoJSON MultiPolygon bila bidang berkoordinat (null bila tidak)', $punyaKoord ? (($d['geometry']['type'] ?? null) === 'MultiPolygon' && ! empty($d['geometry']['coordinates'])) : $d['geometry'] === null);
    t('PostGIS: tetangga = FeatureCollection yang tidak memuat bidang itu sendiri & hanya properti nib', collect($d['tetangga']['features'])->every(fn ($x) => array_keys($x['properties']) === ['nib'] && $x['properties']['nib'] !== $d['nib']));
} else {
    t('non-PostGIS: geometri null & tetangga kosong (tidak error)', $d['geometry'] === null && $d['tetangga']['features'] === []);
}
t('penilai lain -> 404 (bukan 403, tidak membocorkan)', $panggil($B, 'GET', '/api/penilaian/klaim/K-'.$klA->id)[0] === 404);
t('koordinator & admin boleh melihat detail', $panggil($koor, 'GET', '/api/penilaian/klaim/K-'.$klA->id)[0] === 200 && $panggil($adm, 'GET', '/api/penilaian/klaim/K-'.$klA->id)[0] === 200);
t('kode salah / tak ada -> 404', $panggil($A, 'GET', '/api/penilaian/klaim/XYZ')[0] === 404 && $panggil($A, 'GET', '/api/penilaian/klaim/K-99999999')[0] === 404);

echo "E. Mulai / batal\n";
$id1 = $barisA[0]->id; $id2 = $barisA[1]->id; $id3 = $barisA[2]->id; $id4 = $barisA[3]->id; $id5 = $barisA[4]->id;
[$st, $m] = $panggil($A, 'POST', "/api/penilaian/klaim/K-$id1/mulai");
t('mulai: 200 status sedang + mulai_pada terisi', $st === 200 && $m === ['ok' => true, 'status' => 'sedang'] && PenugasanPenilaian::find($id1)->mulai_pada !== null);
t('antrian menampilkan "sedang"', collect($panggil($A, 'GET', '/api/penilaian/antrian?status=sedang')[1]['items'])->pluck('id')->all() === ['K-'.$id1]);
$mp = PenugasanPenilaian::find($id1)->getRawOriginal('mulai_pada');
$panggil($A, 'POST', "/api/penilaian/klaim/K-$id1/mulai");
t('mulai dua kali: idempoten (mulai_pada tidak berubah)', PenugasanPenilaian::find($id1)->getRawOriginal('mulai_pada') === $mp);
t('mulai milik penilai lain -> 404 dan tidak mengubah apa pun', $panggil($B, 'POST', "/api/penilaian/klaim/K-$id1/mulai")[0] === 404 && PenugasanPenilaian::find($id1)->penilai_id === $A->id);
t('koordinator mulai -> 403; admin mulai -> 404 (bukan pemilik)', $panggil($koor, 'POST', "/api/penilaian/klaim/K-$id2/mulai")[0] === 403 && $panggil($adm, 'POST', "/api/penilaian/klaim/K-$id2/mulai")[0] === 404 && PenugasanPenilaian::find($id2)->status_antrian === 'belum');
[$st, $b1] = $panggil($A, 'POST', "/api/penilaian/klaim/K-$id1/batal");
t('batal: kembali "belum", mulai_pada kosong', $st === 200 && $b1['status'] === 'belum' && PenugasanPenilaian::find($id1)->mulai_pada === null);
t('batal milik orang lain -> 404', $panggil($B, 'POST', "/api/penilaian/klaim/K-$id1/batal")[0] === 404);

echo "F. Simpan penilaian\n";
$url = fn ($id) => "/api/penilaian/klaim/K-$id/nilai";
$ok1 = ['keputusan' => 'terkonfirmasi', 'penyebab' => 'Data PTSL', 'keyakinan' => 2, 'komentar' => 'ok', 'durasi_detik' => 95];
t('validasi: tanpa keputusan / keputusan salah -> 422', $panggil($A, 'POST', $url($id2), array_diff_key($ok1, ['keputusan' => 1]))[0] === 422 && $panggil($A, 'POST', $url($id2), ['keputusan' => 'mungkin'] + $ok1)[0] === 422);
t('validasi: keyakinan 0 / 4 / hilang -> 422', $panggil($A, 'POST', $url($id2), ['keyakinan' => 0] + $ok1)[0] === 422 && $panggil($A, 'POST', $url($id2), ['keyakinan' => 4] + $ok1)[0] === 422 && $panggil($A, 'POST', $url($id2), array_diff_key($ok1, ['keyakinan' => 1]))[0] === 422);
t('validasi: penyebab di luar daftar -> 422', $panggil($A, 'POST', $url($id2), ['penyebab' => 'Karangan'] + $ok1)[0] === 422);
t('validasi: tanpa durasi & belum dibuka -> 422', $panggil($A, 'POST', $url($id2), array_diff_key($ok1, ['durasi_detik' => 1]))[0] === 422);
t('validasi gagal tidak menyimpan apa pun', PenilaianKantah::count() === 0 && PenugasanPenilaian::find($id2)->status_antrian === 'belum');
// buka klaim, mundurkan jam mulai 120 dtk, simpan dengan durasi klien 95
$panggil($A, 'POST', "/api/penilaian/klaim/K-$id1/mulai"); DB::table('penugasan_penilaian')->where('id', $id1)->update(['mulai_pada' => now()->subSeconds(120)]);
[$st, $n1] = $panggil($A, 'POST', $url($id1), $ok1);
$pn1 = PenilaianKantah::where('penugasan_id', $id1)->first();
t('simpan: 200 + penilaian_id + status selesai', $st === 200 && $n1['ok'] === true && $n1['penilaian_id'] === $pn1->id && $n1['status_antrian'] === 'selesai');
t('tersimpan: keputusan, penyebab, keyakinan, komentar, penilai', $pn1->keputusan === 'terkonfirmasi' && $pn1->penyebab === 'Data PTSL' && $pn1->keyakinan === 2 && $pn1->komentar === 'ok' && $pn1->penilai_id === $A->id);
t('durasi klien (95) dipakai karena ≤ waktu server (120); tidak ditandai cepat', $pn1->durasi_detik === 95 && $pn1->ditandai_cepat === false && PenugasanPenilaian::find($id1)->durasi_detik === 95);
t('penugasan: status selesai + selesai_pada', PenugasanPenilaian::find($id1)->status_antrian === 'selesai' && PenugasanPenilaian::find($id1)->selesai_pada !== null);
t('simpan ulang klaim yang sama -> 409, tidak menambah baris', $panggil($A, 'POST', $url($id1), ['keputusan' => 'bukan'] + $ok1)[0] === 409 && PenilaianKantah::where('penugasan_id', $id1)->count() === 1 && PenilaianKantah::find($pn1->id)->keputusan === 'terkonfirmasi');
t('simpan klaim milik penilai lain -> 404', $panggil($B, 'POST', $url($id2), $ok1)[0] === 404 && PenilaianKantah::count() === 1);
t('koordinator/surveyor tidak boleh menilai -> 403', $panggil($koor, 'POST', $url($id2), $ok1)[0] === 403 && $panggil($surveyor, 'POST', $url($id2), $ok1)[0] === 403);
$panggil($A, 'POST', "/api/penilaian/klaim/K-$id2/mulai"); DB::table('penugasan_penilaian')->where('id', $id2)->update(['mulai_pada' => now()->subSeconds(10)]);
$panggil($A, 'POST', $url($id2), ['durasi_detik' => 500] + $ok1);
$pn2 = PenilaianKantah::where('penugasan_id', $id2)->first();
t('klien melapor durasi 500 dtk, server hanya 10 dtk -> dibatasi ≈ 10', $pn2->durasi_detik >= 10 && $pn2->durasi_detik <= 12);
$panggil($A, 'POST', "/api/penilaian/klaim/K-$id3/mulai");
$panggil($A, 'POST', $url($id3), ['keputusan' => 'bukan', 'durasi_detik' => 2] + $ok1);
$pn3 = PenilaianKantah::where('penugasan_id', $id3)->first();
t('durasi < 5 dtk -> ditandai_cepat', $pn3->durasi_detik < 5 && $pn3->ditandai_cepat === true);
$panggil($A, 'POST', $url($id4), ['keputusan' => 'ragu_lapangan', 'durasi_detik' => 48, 'dimulai_pada' => '2026-10-22T05:40:00Z', 'penyebab' => null] + $ok1);
$pn4 = PenilaianKantah::where('penugasan_id', $id4)->first();
t('tanpa /mulai tetapi durasi klien ada: tersimpan; ragu_lapangan -> status "ragu"; penyebab boleh null', $pn4 && $pn4->durasi_detik === 48 && $pn4->penyebab === null && PenugasanPenilaian::find($id4)->status_antrian === 'ragu' && $pn4->dimulai_pada !== null);
$panggil($A, 'POST', $url($id5), ['keputusan' => 'ragu_dokumen', 'durasi_detik' => 60] + $ok1);
t('ragu_dokumen -> status "ragu"', PenugasanPenilaian::find($id5)->status_antrian === 'ragu');
t('"batal" pada klaim yang sudah dinilai tidak membatalkan penilaian', $panggil($A, 'POST', "/api/penilaian/klaim/K-$id1/batal")[1]['status'] === 'selesai' && PenugasanPenilaian::find($id1)->status_antrian === 'selesai');
[, $pg2] = $panggil($A, 'GET', '/api/penilaian/antrian/progres');
t('progres: selesai = 5 (selesai + ragu) dari klaim A', array_sum(array_column($pg2['per_jenis'], 'selesai')) === 5);
t('filter status=ragu -> 2 (id4, id5); status=selesai -> 3', $panggil($A, 'GET', '/api/penilaian/antrian?status=ragu')[1]['total'] === 2 && $panggil($A, 'GET', '/api/penilaian/antrian?status=selesai')[1]['total'] === 3);
t('antrian menampilkan durasi klaim yang selesai', collect($panggil($A, 'GET', '/api/penilaian/antrian?status=selesai')[1]['items'])->firstWhere('id', 'K-'.$id1)['durasi_detik'] === 95);

echo "G. Buta pada penilaian ganda\n";
$kk = $userGanda;
$panggil($kk, 'POST', $url($gandaItem->id), ['keputusan' => 'terkonfirmasi', 'durasi_detik' => 70] + $ok1);
[, $rm, $mm] = $panggil($userMitra, 'GET', '/api/penilaian/antrian');
$barisMitra = collect($rm['items'])->firstWhere('id', 'K-'.$mitra->id);
t('setelah penilai 1 menyimpan: baris penilai 2 tetap "belum", tanpa keputusan', $barisMitra['status_antrian'] === 'belum' && $barisMitra['durasi_detik'] === null && ! str_contains($mm, 'terkonfirmasi'));
t('detail untuk penilai 2 tidak memuat keputusan penilai 1', ! str_contains($panggil($userMitra, 'GET', '/api/penilaian/klaim/K-'.$mitra->id)[2], 'terkonfirmasi'));
$panggil($userMitra, 'POST', $url($mitra->id), ['keputusan' => 'bukan', 'durasi_detik' => 80] + $ok1);
t('penilai 2 dapat menyimpan penilaiannya sendiri (tidak terblokir penilai 1)', PenilaianKantah::where('penugasan_id', $mitra->id)->value('keputusan') === 'bukan' && PenilaianKantah::where('penugasan_id', $gandaItem->id)->value('keputusan') === 'terkonfirmasi');

echo "H. Batch tidak aktif\n";
$idBelum = PenugasanPenilaian::where('batch_id', $bid)->where('penilai_id', $A->id)->where('status_antrian', 'belum')->value('id');
$kloter = SamplingBatch::find($bid); $kloter->update(['status' => 'arsip']);
t('antrian kosong bila tak ada batch aktif', $panggil($A, 'GET', '/api/penilaian/antrian')[1]['total'] === 0 && $panggil($A, 'GET', '/api/penilaian/antrian/progres')[1] === ['per_jenis' => [], 'per_penilai' => []]);
t('mulai & nilai pada batch arsip -> 409, status tetap "belum"', $idBelum && $panggil($A, 'POST', "/api/penilaian/klaim/K-$idBelum/mulai")[0] === 409 && $panggil($A, 'POST', $url($idBelum), $ok1)[0] === 409 && PenugasanPenilaian::find($idBelum)->status_antrian === 'belum' && PenilaianKantah::where('penugasan_id', $idBelum)->count() === 0);
$kloter->update(['status' => 'aktif']);

echo "I. Rekap (skenario terukur dengan hasil hitung manual)\n";
SamplingBatch::query()->update(['status' => 'arsip']);
SamplingBatch::create(['id' => 'KTH-REKAP-001', 'metode' => 'kantah', 'seed' => 1, 'target' => ['shift' => 12, 'luas_su' => 4], 'proporsi_kontrol' => 0.1, 'proporsi_ganda' => 0.15, 'status' => 'aktif']);
$p1 = $penilai[0]; $p2 = $penilai[1];
$buat = function (array $a) { return PenugasanPenilaian::create($a + ['batch_id' => 'KTH-REKAP-001', 'status_antrian' => 'belum', 'urutan' => 1]); };
$fid = fn ($i) => 'F1-'.(100 + $i);
$shift = []; foreach (range(1, 12) as $i) { $shift[] = $buat(['feature_id' => $fid($i), 'nib' => "N$i", 'jenis' => 'shift', 'penilai_id' => $p1->id, 'urutan' => $i]); }
$kontrol = [$buat(['feature_id' => $fid(20), 'jenis' => 'shift', 'is_kontrol' => true, 'penilai_id' => $p1->id]), $buat(['feature_id' => $fid(21), 'jenis' => 'shift', 'is_kontrol' => true, 'penilai_id' => $p1->id])];
$pairs = []; foreach (range(1, 4) as $i) { $g = 'G000'.$i; $pairs[] = [$buat(['feature_id' => $fid(30 + $i), 'nib' => "S$i", 'jenis' => 'luas_su', 'is_ganda' => true, 'grup_klaim' => $g, 'penilai_id' => $p1->id]), $buat(['feature_id' => $fid(30 + $i), 'nib' => "S$i", 'jenis' => 'luas_su', 'is_ganda' => true, 'grup_klaim' => $g, 'penilai_id' => $p2->id])]; }
$nilai = fn (User $u, $p, $k, $dur = 60) => $svc->nilai($u, 'K-'.$p->id, ['keputusan' => $k, 'keyakinan' => 2, 'durasi_detik' => $dur]);
foreach (array_slice($shift, 0, 6) as $p) { $nilai($p1, $p, 'terkonfirmasi'); }
foreach (array_slice($shift, 6, 3) as $p) { $nilai($p1, $p, 'bukan'); }
$nilai($p1, $shift[9], 'ragu_dokumen'); // shift[10], shift[11] belum dinilai
$nilai($p1, $kontrol[0], 'terkonfirmasi'); $nilai($p1, $kontrol[1], 'bukan');
$dec = [['terkonfirmasi', 'terkonfirmasi'], ['terkonfirmasi', 'bukan'], ['bukan', 'bukan'], ['terkonfirmasi', 'terkonfirmasi']];
foreach ($pairs as $i => [$x, $y]) { $nilai($p1, $x, $dec[$i][0]); $nilai($p2, $y, $dec[$i][1], $i === 3 ? 3 : 60); }
t('rekap: penilai 403, surveyor 403, tanpa login 401', $panggil($p1, 'GET', '/api/penilaian/rekap')[0] === 403 && $panggil($surveyor, 'GET', '/api/penilaian/rekap')[0] === 403 && $panggil(null, 'GET', '/api/penilaian/rekap')[0] === 401);
[$st, $rk] = $panggil($koor, 'GET', '/api/penilaian/rekap');
t('rekap: koordinator 200, batch KTH-REKAP-001', $st === 200 && $rk['batch_id'] === 'KTH-REKAP-001' && $panggil($adm, 'GET', '/api/penilaian/rekap')[0] === 200);
$J = collect($rk['per_jenis'])->keyBy('jenis');
t('hanya jenis yang ada di batch (shift, luas_su)', $J->keys()->all() === ['shift', 'luas_su']);
$s = $J['shift'];
t('shift: sampel 12, dinilai 10 (kontrol TIDAK dihitung), 6 T / 3 B / 1 ragu dok / 0 ragu lap', $s['sampel'] === 12 && $s['dinilai'] === 10 && $s['terkonfirmasi'] === 6 && $s['bukan'] === 3 && $s['ragu_dokumen'] === 1 && $s['ragu_lapangan'] === 0);
t('shift: kontrol_n 2, kontrol_anomali 1 (1 bidang kontrol dinilai anomali)', $s['kontrol_n'] === 2 && $s['kontrol_anomali'] === 1);
t('shift: tingkat konfirmasi = 6/(6+3) — ragu keluar dari penyebut', dekat($s['tingkat_konfirmasi']['p'], 6 / 9, 1e-9) && $s['tingkat_konfirmasi']['n'] === 9 && dekat($s['tingkat_konfirmasi']['lo'], 0.354, 0.003));
t('shift: FN kontrol 1/2', dekat($s['fn_kontrol']['p'], 0.5, 1e-9) && $s['fn_kontrol']['n'] === 2);
t('shift: tanpa pasangan ganda -> kappa null, n_ganda 0', $s['kappa'] === null && $s['n_ganda'] === 0);
$g = $J['luas_su'];
t('luas_su: 4 klaim ganda dihitung SEKALI (keputusan resmi = penilai pertama): 3 T / 1 B', $g['sampel'] === 4 && $g['dinilai'] === 4 && $g['terkonfirmasi'] === 3 && $g['bukan'] === 1);
t('luas_su: n_ganda 4, kappa = 0,5 (hitung manual)', $g['n_ganda'] === 4 && dekat($g['kappa'], 0.5, 1e-9));
t('ringkasan: 14 klaim, 2 kontrol, 1 kontrol anomali, 4 pasangan ganda', $rk['ringkasan']['klaim_dinilai'] === 14 && $rk['ringkasan']['kontrol_dinilai'] === 2 && $rk['ringkasan']['kontrol_anomali'] === 1 && $rk['ringkasan']['pasangan_ganda'] === 4);
$P = collect($rk['per_penilai'])->keyBy('penilai');
t('per penilai: p1 = 16 keputusan, p2 = 4 keputusan', $P[$p1->username]['dinilai'] === 16 && $P[$p2->username]['dinilai'] === 4);
t('per penilai p1: 8 T (6+1 kontrol+... ) hitung manual', $P[$p1->username]['terkonfirmasi'] === 6 + 1 + 3 && $P[$p1->username]['bukan'] === 3 + 1 + 1 && $P[$p1->username]['ragu'] === 1);
t('durasi < 5 dtk (1 penilaian p2) muncul di daftar ditandai_cepat koordinator', count($rk['ditandai_cepat']) === 1 && $rk['ditandai_cepat'][0]['penilai'] === $p2->username && $rk['ditandai_cepat'][0]['durasi_detik'] === 3 && $P[$p2->username]['ditandai_cepat'] === 1);
t('rata-rata durasi p2 = (60+60+60+3)/4 ≈ 46', $P[$p2->username]['rata_durasi_detik'] === 46);
[, $rarsip] = $panggil($koor, 'GET', '/api/penilaian/rekap?batch='.$bid);
t('rekap batch lama (arsip) bisa dipanggil lewat ?batch=', $rarsip['batch_id'] === $bid && $rarsip['ringkasan']['klaim_dinilai'] + $rarsip['ringkasan']['kontrol_dinilai'] >= 1);
SamplingBatch::query()->delete();
t('tanpa batch sama sekali -> rekap kosong, tidak error', $panggil($koor, 'GET', '/api/penilaian/rekap')[1]['batch_id'] === null);

echo "\nHasil: $ok lulus, $fail gagal\n"; exit($fail ? 1 : 0);
