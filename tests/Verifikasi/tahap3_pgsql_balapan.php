<?php
// Uji balapan (race condition) pada PostgreSQL: beberapa proses PHP terpisah menyimpan penilaian untuk
// KLAIM YANG SAMA secara bersamaan. Harus tepat satu berhasil, sisanya 409, dan hanya satu baris tersimpan.
// Hanya database pgsql berakhiran _uji/_test (tabel DIKOSONGKAN). Jalankan seperti tahap3_pgsql_geom.php.
$ROOT = dirname(__DIR__, 2);
require $ROOT.'/vendor/autoload.php';
$app = require $ROOT.'/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

use Illuminate\Support\Facades\DB;
use App\Models\{User, Kantah, SamplingBatch, PenugasanPenilaian, PenilaianKantah};
use App\Services\Penilaian\PenilaianKantahService;
use App\Support\Penilaian\PenilaianGagal;

if (DB::getDriverName() !== 'pgsql' || ! preg_match('/(_uji|_test)$/', DB::connection()->getDatabaseName())) {
    fwrite(STDERR, "DITOLAK: hanya untuk database pgsql berakhiran _uji/_test.\n"); exit(2);
}

if (($argv[1] ?? '') === 'anak') {            // ---- proses anak: tunggu aba-aba lalu simpan ----
    [, , $kode, $userId, $gerbang] = $argv;
    $u = User::find((int) $userId);
    $svc = app(PenilaianKantahService::class);
    while (! file_exists($gerbang)) { usleep(1000); }
    try {
        $r = $svc->nilai($u, $kode, ['keputusan' => 'terkonfirmasi', 'keyakinan' => 2, 'durasi_detik' => 30]);
        echo json_encode(['hasil' => 'ok', 'id' => $r['penilaian_id']]);
    } catch (PenilaianGagal $e) {
        echo json_encode(['hasil' => 'gagal', 'status' => $e->status]);
    } catch (\Throwable $e) {
        echo json_encode(['hasil' => 'ERROR', 'kelas' => get_class($e), 'pesan' => mb_substr($e->getMessage(), 0, 120)]);
    }
    exit(0);
}

$ok = 0; $fail = 0;
function t($n, $c) { global $ok, $fail; if ($c) { $ok++; echo "  OK   $n\n"; } else { $fail++; echo "  GAGAL $n\n"; } }

DB::statement('TRUNCATE TABLE users, kantah, shp_datasets, shp_uploads, sampling_batch RESTART IDENTITY CASCADE');
$k = Kantah::create(['kode' => 'k1', 'nama' => 'Kantah Uji']);
$u = User::create(['name' => 'P', 'username' => 'p', 'password' => 'x', 'role' => 'kantah', 'kantah_id' => $k->id, 'peran' => 'penilai']);
SamplingBatch::create(['id' => 'KTH-RACE-001', 'metode' => 'kantah', 'seed' => 1, 'target' => ['shift' => 1], 'status' => 'aktif']);
$ULANG = 12; $anak = 6;
$klaim = [];
for ($i = 0; $i < $ULANG; $i++) {
    $klaim[] = PenugasanPenilaian::create(['batch_id' => 'KTH-RACE-001', 'feature_id' => "F$i", 'jenis' => 'shift', 'penilai_id' => $u->id, 'urutan' => $i + 1, 'kantah_id' => $k->id]);
}

echo "A. $anak proses paralel menyimpan klaim yang sama, diulang pada $ULANG klaim\n";
$semuaBenar = true; $ringkas = [];
foreach ($klaim as $p) {
    $gerbang = sys_get_temp_dir().'/gerbang_'.$p->id.'_'.getmypid();
    @unlink($gerbang);
    $proses = [];
    for ($j = 0; $j < $anak; $j++) {
        $proses[] = proc_open([PHP_BINARY, __FILE__, 'anak', $p->kode, (string) $u->id, $gerbang], [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipa[$j], null, null);
    }
    usleep(900000);                       // beri waktu semua anak siap (bootstrap Laravel)
    touch($gerbang);                      // aba-aba serentak
    $hasil = [];
    foreach ($proses as $j => $pr) {
        $out = stream_get_contents($pipa[$j][1]); fclose($pipa[$j][1]); fclose($pipa[$j][2]); proc_close($pr);
        $hasil[] = json_decode(trim($out), true) ?? ['hasil' => 'ERROR', 'pesan' => 'keluaran kosong/rusak: '.mb_substr($out, 0, 80)];
    }
    @unlink($gerbang);
    $sukses = count(array_filter($hasil, fn ($h) => $h['hasil'] === 'ok'));
    $konflik = count(array_filter($hasil, fn ($h) => $h['hasil'] === 'gagal' && $h['status'] === 409));
    $error = array_filter($hasil, fn ($h) => $h['hasil'] === 'ERROR');
    $baris = PenilaianKantah::where('penugasan_id', $p->id)->count();
    $benar = $sukses === 1 && $konflik === $anak - 1 && $baris === 1 && ! $error;
    $semuaBenar = $semuaBenar && $benar;
    $ringkas[] = "ok=$sukses 409=$konflik error=".count($error)." baris=$baris";
    if ($error) { echo '       contoh error: ', json_encode(array_values($error)[0]), "\n"; }
}
echo '       ', implode(' | ', array_unique($ringkas)), "\n";
t("setiap klaim: tepat 1 berhasil, ".($anak - 1)." mendapat 409, 1 baris tersimpan, tanpa error 500", $semuaBenar);
t('tidak ada penilaian ganda untuk klaim mana pun', PenilaianKantah::query()->select('penugasan_id')->groupBy('penugasan_id')->havingRaw('count(*) > 1')->get()->isEmpty());
t('semua klaim berstatus selesai', PenugasanPenilaian::where('status_antrian', 'selesai')->count() === $ULANG);

echo "\nB. Mulai berulang (berurutan, bukan paralel) pada klaim — idempoten, mulai_pada tidak bergeser\n";
$p2 = PenugasanPenilaian::create(['batch_id' => 'KTH-RACE-001', 'feature_id' => 'FX', 'jenis' => 'shift', 'penilai_id' => $u->id, 'urutan' => 99, 'kantah_id' => $k->id]);
$svc = app(PenilaianKantahService::class);
$svc->mulai($u, $p2->kode); $m1 = PenugasanPenilaian::find($p2->id)->getRawOriginal('mulai_pada');
$svc->mulai($u, $p2->kode);
t('mulai berulang tidak menggeser mulai_pada', PenugasanPenilaian::find($p2->id)->getRawOriginal('mulai_pada') === $m1);

echo "\nHasil: $ok lulus, $fail gagal\n"; exit($fail ? 1 : 0);
