<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\PenilaianKantah;
use App\Models\SamplingBatch;
use App\Models\TemuanTambahan;
use App\Models\TitikLapangan;
use App\Models\User;
use App\Services\Sampling\PopulasiBidang;
use App\Services\Sampling\SamplingKantahService;
use App\Services\Sampling\SamplingLapanganService;
use App\Support\JenisPenilaian;
use App\Support\Sampling\SamplingGagal;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/**
 * Konfigurasi sampel (langkah 2 kedua modul).
 *
 *  GET  /api/sampling?metode=kantah|lapangan  — validator & admin
 *  POST /api/sampling?metode=kantah|lapangan  — admin saja; ?simulasi=1 / body.simulasi
 *       menghitung alokasi tanpa menyimpan apa pun. Opsional: nama (maks 80) dan draft_id (draf hasil duplikasi seed;
 *       batch itu diisi sampelnya alih-alih membuat batch baru). Seed baru langsung menjadi seed yang dikerjakan pembuatnya;
 *       seed lain tidak berubah.
 */
class SamplingController extends Controller
{
    private const TARGET_DEFAULT_KANTAH = 100;
    private const TARGET_DEFAULT_LAPANGAN = 35;

    private const DIPERIKSA = [
        'shift' => 'Posisi & pergeseran bidang (GNSS)',
        'luar_adm' => 'Letak bidang terhadap batas desa/kel.',
    ];

    public function __construct(
        private PopulasiBidang $populasi,
        private SamplingKantahService $kantah,
        private SamplingLapanganService $lapangan,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $metode = $this->metode($request);

        // Non-admin (termasuk validator) hanya melihat populasi Kantah-nya sendiri; admin melihat semua Kantah.
        $u = $request->user();
        $batas = $u->isAdmin() ? null : (int) ($u->kantah_id ?? -1);

        return response()->json($metode === 'kantah' ? $this->konfigKantah($batas, $u) : $this->konfigLapangan($batas, $u));
    }

    public function store(Request $request): JsonResponse
    {
        $metode = $this->metode($request);
        $simulasi = $request->boolean('simulasi') || $request->boolean('dry_run');

        $aturan = [
            'seed' => ['required', 'integer', 'min:0'],
            'target' => ['required', 'array', 'min:1'],
            'target.*' => ['integer', 'min:0', 'max:100000'],
            'ganti_batch_aktif' => ['sometimes', 'boolean'], // diabaikan: tidak ada lagi seed aktif bersama (klien lama)
            'simulasi' => ['sometimes', 'boolean'],
            'impor_usulan_kantah' => ['sometimes', 'boolean'], // hanya lapangan: usulan Kantah yang disetujui
            'nama' => ['sometimes', 'nullable', 'string', 'max:80'],
            'draft_id' => ['sometimes', 'nullable', 'string', 'max:40'], // draf hasil duplikasi yang dijadikan batch
        ];
        if ($metode === 'kantah') {
            $aturan += [
                'proporsi_kontrol' => ['sometimes', 'numeric', 'between:0,0.5'],
                'proporsi_ganda' => ['sometimes', 'numeric', 'between:0,0.5'],
                'strata' => ['sometimes', 'array'],
                'penilai_ids' => ['sometimes', 'nullable', 'array'],
                'penilai_ids.*' => ['integer'],
                // Project (shp_datasets.id) yang ikut disampel; null/absen = semua project.
                'dataset_ids' => ['sometimes', 'nullable', 'array'],
                'dataset_ids.*' => ['integer', 'min:1'],
            ];
        } else {
            $aturan += [
                'jumlah_kontrol' => ['sometimes', 'integer', 'between:0,200'],
                'impor_ragu_kantah' => ['sometimes', 'boolean'],
                'klaster' => ['sometimes', Rule::in(['desa'])],
                'surveyor_ids' => ['sometimes', 'nullable', 'array'],
                'surveyor_ids.*' => ['integer'],
            ];
        }
        $data = $request->validate($aturan);

        $diizinkan = $metode === 'kantah' ? JenisPenilaian::semua() : JenisPenilaian::JENIS_LAPANGAN;
        $asing = array_diff(array_keys($data['target']), $diizinkan);
        if ($asing !== []) {
            return response()->json([
                'message' => 'Jenis anomali pada target tidak valid untuk metode '.$metode.': '.implode(', ', $asing).'.',
                'errors' => ['target' => ['Jenis tidak valid: '.implode(', ', $asing)]],
            ], 422);
        }

        // Admin menyampel semua Kantah (batch global); validator hanya Kantah-nya sendiri (batch milik Kantah itu).
        $u = $request->user();
        $kantahId = null;
        if (! $u->isAdmin()) {
            if (! $u->kantah_id) {
                return response()->json(['message' => 'Akun Anda belum terhubung ke Kantah, sehingga sampel tidak dapat dibuat. Hubungi admin.'], 422);
            }
            $kantahId = (int) $u->kantah_id;
        }

        try {
            $hasil = $metode === 'kantah'
                ? $this->kantah->jalankan($data, $u, $simulasi, $kantahId)
                : $this->lapangan->jalankan($data, $u, $simulasi, $kantahId);
        } catch (SamplingGagal $e) {
            return response()->json(['message' => $e->getMessage()], $e->status);
        }

        return response()->json(['metode' => $metode] + $hasil, $simulasi ? 200 : 201);
    }

    private function metode(Request $request): string
    {
        return $request->validate(['metode' => ['required', Rule::in(['kantah', 'lapangan'])]])['metode'];
    }

    /** Bentuk respons mengikuti mock `sampling.kantah` pada paket integrasi. */
    private function konfigKantah(?int $batas = null, ?User $u = null): array
    {
        $nama = $this->populasi->namaKantah();
        $jenis = [];
        $semuaKantah = [];
        foreach (JenisPenilaian::semua() as $kode) {
            $perKantah = $this->populasi->jumlahPerKantah($kode);
            if ($batas !== null) {
                $perKantah = array_intersect_key($perKantah, [$batas => true]);
            }
            $semuaKantah += array_fill_keys(array_keys($perKantah), true);
            $jenis[] = [
                'jenis' => $kode,
                'jenis_label' => JenisPenilaian::label($kode),
                'populasi' => array_sum($perKantah),
                '_per_kantah' => $perKantah,
            ];
        }
        $kids = array_keys($semuaKantah);
        sort($kids);
        foreach ($jenis as &$j) {
            $j['per_kantah'] = array_map(fn ($kid) => [
                'kantah_id' => $kid ?: null,
                'kantah' => $nama[$kid] ?? "Kantah {$kid}",
                'populasi' => $j['_per_kantah'][$kid] ?? 0,
            ], $kids);
            unset($j['_per_kantah']);
        }
        unset($j);

        return [
            'metode' => 'kantah',
            'seed' => (int) now()->format('Ymd'),
            'target_default' => self::TARGET_DEFAULT_KANTAH,
            'proporsi_kontrol' => 0.10,
            'proporsi_ganda' => 0.15,
            'kantah' => array_map(fn ($kid) => $nama[$kid] ?? "Kantah {$kid}", $kids),
            'jenis' => $jenis,
            'project' => $this->populasi->ringkasanProject($batas), // untuk memilih project yang ikut disampel
            'batch_terpilih' => $this->batchTerpilih('kantah', $u),
        ];
    }

    /** Bentuk respons mengikuti mock `sampling.lapangan` pada paket integrasi. */
    private function konfigLapangan(?int $batas = null, ?User $u = null): array
    {
        $jenis = [];
        foreach (JenisPenilaian::JENIS_LAPANGAN as $kode) {
            $perKantah = $this->populasi->jumlahPerKantah($kode, true);
            if ($batas !== null) {
                $perKantah = array_intersect_key($perKantah, [$batas => true]);
            }
            $pop = array_sum($perKantah);
            $jenis[] = [
                'jenis' => $kode,
                'jenis_label' => JenisPenilaian::label($kode),
                'diperiksa' => self::DIPERIKSA[$kode],
                'populasi' => $pop,
                'target' => min(self::TARGET_DEFAULT_LAPANGAN, $pop),
            ];
        }

        $tersedia = array_sum(array_map('count', $this->populasi->raguLapangan(JenisPenilaian::JENIS_LAPANGAN, $batas)));

        return [
            'metode' => 'lapangan',
            'seed' => (int) now()->format('Ymd'),
            'jumlah_kontrol' => 10,
            'impor_kantah_tersedia' => $tersedia,
            // usulan titik lapangan berstatus "disetujui" yang belum diimpor ke batch mana pun (A.5)
            'impor_usulan_tersedia' => TemuanTambahan::query()->where('status_usulan', 'disetujui')->whereNull('titik_lapangan_id')
                ->whereIn('jenis_anomali', JenisPenilaian::JENIS_LAPANGAN)
                ->when(! $u->isAdmin(), fn ($q) => $q->where('kantah_id', (int) ($u->kantah_id ?? -1)))->count(),
            'jenis' => $jenis,
            'klaster' => $this->klasterAktif($u),
            'batch_terpilih' => $this->batchTerpilih('lapangan', $u),
        ];
    }

    /** Seed yang sedang dikerjakan pengguna ini (pilihannya sendiri); null bila belum memilih. */
    private function batchTerpilih(string $metode, ?User $u = null): ?array
    {
        $b = SamplingBatch::terpilihUntuk($metode, $u);

        return $b ? [
            'id' => $b->id,
            'nama' => $b->nama,
            'impor_usulan_kantah' => (bool) $b->impor_usulan_kantah,
            'seed' => $b->seed,
            'target' => $b->target,
            'proporsi_kontrol' => $b->proporsi_kontrol,
            'proporsi_ganda' => $b->proporsi_ganda,
            'jumlah_kontrol' => $b->jumlah_kontrol,
            'impor_ragu_kantah' => $b->impor_ragu_kantah,
            'dibuat_pada' => $b->created_at?->toIso8601String(),
        ] : null;
    }

    /** Sebaran titik per desa pada seed lapangan yang dipilih pengguna (hanya validator/admin yang sampai ke sini). */
    private function klasterAktif(?User $u = null): array
    {
        $b = SamplingBatch::terpilihUntuk('lapangan', $u);
        if (! $b) {
            return [];
        }
        $peta = [];
        $titikQ = TitikLapangan::query()->where('batch_id', $b->id)
            ->when($u && ! $u->isAdmin(), fn ($q) => $q->where('kantah_id', (int) ($u->kantah_id ?? -1)));
        foreach ($titikQ->get(['desa', 'jenis_tampil', 'sumber']) as $t) {
            $desa = ($t->desa === null || $t->desa === '') ? '(tanpa desa)' : $t->desa;
            $peta[$desa] ??= ['desa' => $desa, 'shift' => 0, 'luar_adm' => 0, 'kontrol' => 0];
            $peta[$desa][$t->jenis_tampil]++;
            if ($t->getRawOriginal('sumber') === 'kontrol') {
                $peta[$desa]['kontrol']++;
            }
        }
        ksort($peta);

        return array_values($peta);
    }
}
