<?php

namespace Database\Seeders;

use App\Models\Anomali;
use App\Models\BidangTanah;
use App\Models\JenisAnomali;
use App\Models\Kecamatan;
use App\Models\Pemeriksaan;
use App\Models\Petugas;
use App\Models\RiwayatPerbaikan;
use App\Models\TrendAnomaliBulanan;
use Illuminate\Database\Seeder;

class BpnDemoSeeder extends Seeder
{
    public function run(): void
    {
        $kecamatans = $this->seedKecamatan();
        $jenisAnomalis = $this->seedJenisAnomali();
        $this->seedTrend();
        $this->seedPetugas();
        $this->seedBidangTanah($kecamatans, $jenisAnomalis);
    }

    private function seedKecamatan(): array
    {
        // Angka total_anomali & skor_prioritas persis mengikuti data pada
        // referensi dashboard (Top 10 Kecamatan & Ranking Prioritas Wilayah).
        $rows = [
            ['nama' => 'Ngaglik',  'total_anomali' => 18932, 'skor_prioritas' => 98.7, 'trend' => 'up', 'progres' => 92.1, 'lat' => -7.6802, 'lng' => 110.3919],
            ['nama' => 'Depok',    'total_anomali' => 15732, 'skor_prioritas' => 92.4, 'trend' => 'up', 'progres' => 89.3, 'lat' => -7.7702, 'lng' => 110.4067],
            ['nama' => 'Godean',   'total_anomali' => 14281, 'skor_prioritas' => 88.1, 'trend' => 'up', 'progres' => 67.6, 'lat' => -7.7788, 'lng' => 110.2892],
            ['nama' => 'Mlati',    'total_anomali' => 13214, 'skor_prioritas' => 82.3, 'trend' => 'up', 'progres' => 90.2, 'lat' => -7.7484, 'lng' => 110.3378],
            ['nama' => 'Kalasan',  'total_anomali' => 12104, 'skor_prioritas' => 78.6, 'trend' => 'up', 'progres' => 91.7, 'lat' => -7.7639, 'lng' => 110.4586],
            ['nama' => 'Sleman',   'total_anomali' => 11008, 'skor_prioritas' => 74.2, 'trend' => 'flat', 'progres' => 85.4, 'lat' => -7.7018, 'lng' => 110.3572],
            ['nama' => 'Minggir',  'total_anomali' => 8563,  'skor_prioritas' => 65.8, 'trend' => 'down', 'progres' => 71.9, 'lat' => -7.7515, 'lng' => 110.2417],
            ['nama' => 'Seyegan',  'total_anomali' => 7965,  'skor_prioritas' => 61.2, 'trend' => 'flat', 'progres' => 74.5, 'lat' => -7.7395, 'lng' => 110.2978],
            ['nama' => 'Tempel',   'total_anomali' => 6232,  'skor_prioritas' => 54.0, 'trend' => 'down', 'progres' => 80.3, 'lat' => -7.6489, 'lng' => 110.2839],
            ['nama' => 'Berbah',   'total_anomali' => 5177,  'skor_prioritas' => 48.5, 'trend' => 'down', 'progres' => 83.6, 'lat' => -7.7877, 'lng' => 110.4436],
            ['nama' => 'Gamping',  'total_anomali' => 4890,  'skor_prioritas' => 46.1, 'trend' => 'flat', 'progres' => 78.8, 'lat' => -7.7906, 'lng' => 110.3287],
        ];

        $models = [];
        foreach ($rows as $r) {
            $models[$r['nama']] = Kecamatan::create([
                'nama' => $r['nama'],
                'kabupaten' => 'Kab. Sleman',
                'total_bidang' => (int) round($r['total_anomali'] * fake()->randomFloat(2, 9.5, 11.5)),
                'total_anomali' => $r['total_anomali'],
                'skor_prioritas' => $r['skor_prioritas'],
                'trend' => $r['trend'],
                'progres_persen' => $r['progres'],
                'center_lat' => $r['lat'],
                'center_lng' => $r['lng'],
            ]);
        }

        return $models;
    }

    private function seedJenisAnomali(): array
    {
        $rows = [
            ['nama' => 'Overlap - Gap', 'kode' => 'OVL_GAP', 'warna' => '#E53935', 'bobot' => 5, 'jumlah' => 31234, 'persentase' => 24.97,
                'deskripsi' => 'Terdapat tumpang tindih antar bidang atau terdapat celah (gap) di antara bidang.'],
            ['nama' => 'Tidak pada Posisi Sebenarnya', 'kode' => 'POS_SHIFT', 'warna' => '#FB8C00', 'bobot' => 4, 'jumlah' => 22325, 'persentase' => 17.82,
                'deskripsi' => 'Geometri bidang bergeser dari posisi sebenarnya di lapangan berdasarkan citra terkini.'],
            ['nama' => 'Area Non-Bidang (Tutupan Lahan)', 'kode' => 'NON_BIDANG', 'warna' => '#FDD835', 'bobot' => 3, 'jumlah' => 17642, 'persentase' => 14.09,
                'deskripsi' => 'Bidang terindikasi berada pada area yang bukan merupakan objek bidang tanah (badan air, jalan, dsb).'],
            ['nama' => 'Perbedaan Luas SU & Geometri', 'kode' => 'LUAS_DIFF', 'warna' => '#8E24AA', 'bobot' => 4, 'jumlah' => 15236, 'persentase' => 12.17,
                'deskripsi' => 'Luas pada Surat Ukur berbeda signifikan dengan luas hasil pengukuran geometri terkini.'],
            ['nama' => 'Anomali Luas', 'kode' => 'LUAS_ANOM', 'warna' => '#FB8C00', 'bobot' => 3, 'jumlah' => 12986, 'persentase' => 10.37,
                'deskripsi' => 'Luas bidang berada di luar rentang wajar dibanding bidang sekitarnya.'],
            ['nama' => 'Bidang Seragam', 'kode' => 'SERAGAM', 'warna' => '#43A047', 'bobot' => 2, 'jumlah' => 11045, 'persentase' => 8.83,
                'deskripsi' => 'Pola bentuk dan ukuran bidang yang seragam mengindikasikan kemungkinan hasil digitasi otomatis yang keliru.'],
            ['nama' => 'Duplikasi Geometri', 'kode' => 'DUP_GEOM', 'warna' => '#00ACC1', 'bobot' => 3, 'jumlah' => 6742, 'persentase' => 5.37,
                'deskripsi' => 'Ditemukan lebih dari satu geometri untuk bidang yang sama pada basis data.'],
        ];

        $models = [];
        foreach ($rows as $r) {
            $models[$r['kode']] = JenisAnomali::create($r + ['aktif' => true]);
        }

        return $models;
    }

    private function seedTrend(): void
    {
        $rows = [
            ['bulan' => 'Jan', 'jumlah' => 167542],
            ['bulan' => 'Feb', 'jumlah' => 152308],
            ['bulan' => 'Mar', 'jumlah' => 145237],
            ['bulan' => 'Apr', 'jumlah' => 136221],
            ['bulan' => 'Mei', 'jumlah' => 128443],
            ['bulan' => 'Jun', 'jumlah' => 125210],
        ];

        foreach ($rows as $i => $r) {
            TrendAnomaliBulanan::create([
                'bulan' => $r['bulan'],
                'tahun' => 2024,
                'jumlah' => $r['jumlah'],
                'urutan' => $i + 1,
            ]);
        }
    }

    private function seedPetugas(): void
    {
        $rows = [
            ['nama' => 'Operator 1', 'tugas' => 2340, 'selesai' => 2120, 'dalam_proses' => 110, 'belum' => 110, 'produktivitas' => 90.6],
            ['nama' => 'Operator 2', 'tugas' => 2150, 'selesai' => 1956, 'dalam_proses' => 97,  'belum' => 97,  'produktivitas' => 91.0],
            ['nama' => 'Operator 3', 'tugas' => 1980, 'selesai' => 1745, 'dalam_proses' => 120, 'belum' => 115, 'produktivitas' => 88.1],
            ['nama' => 'Operator 4', 'tugas' => 1890, 'selesai' => 1610, 'dalam_proses' => 105, 'belum' => 175, 'produktivitas' => 85.2],
        ];

        foreach ($rows as $r) {
            Petugas::create([
                'nama' => $r['nama'],
                'jabatan' => 'Operator Validasi',
                'kantor' => 'Kantor Pertanahan Kab. Sleman',
                'tugas' => $r['tugas'],
                'selesai' => $r['selesai'],
                'dalam_proses' => $r['dalam_proses'],
                'belum_dikerjakan' => $r['belum'],
                'produktivitas' => $r['produktivitas'],
            ]);
        }
    }

    /**
     * Seed sampel bidang tanah (bukan populasi penuh 1,25 juta bidang,
     * melainkan representasi data untuk peta, explorer, dan editor geometri).
     */
    private function seedBidangTanah(array $kecamatans, array $jenisAnomalis): void
    {
        $desaPerKecamatan = [
            'Ngaglik' => ['Sardonoharjo', 'Sinduharjo', 'Minomartani', 'Sukoharjo'],
            'Depok' => ['Caturtunggal', 'Maguwoharjo', 'Condongcatur'],
            'Godean' => ['Sidoagung', 'Sidoarum', 'Sidokarto'],
            'Mlati' => ['Sinduadi', 'Tirtoadi', 'Sendangadi'],
            'Kalasan' => ['Tamanmartani', 'Purwomartani', 'Selomartani'],
            'Sleman' => ['Triharjo', 'Caturharjo', 'Tridadi'],
            'Minggir' => ['Sendangmulyo', 'Sendangrejo'],
            'Seyegan' => ['Margoagung', 'Margodadi'],
            'Tempel' => ['Margorejo', 'Banyurejo'],
            'Berbah' => ['Tegaltirto', 'Sendangtirto'],
            'Gamping' => ['Trihanggo', 'Ambarketawang', 'Balecatur'],
        ];

        $jenisHak = ['Hak Milik', 'Hak Guna Bangunan', 'Hak Pakai'];
        $jenisAnomaliKeys = array_keys($jenisAnomalis);

        // ==== Bidang khusus: contoh "Detail Bidang Terpilih" pada referensi ====
        $khusus = BidangTanah::create([
            'nib' => '32.15.0201.00456.00123',
            'desa_kelurahan' => 'Trihanggo',
            'kecamatan_id' => $kecamatans['Gamping']->id,
            'luas_su' => 245,
            'luas_geometri' => 271,
            'selisih_luas' => 26,
            'selisih_persen' => 10.61,
            'jenis_hak' => 'Hak Milik',
            'no_hak' => '02345',
            'pemilik' => 'Budi Santoso',
            'status_anomali' => 'anomali',
            'tingkat_keparahan' => 'tinggi',
            'status_pemeriksaan' => 'sudah_diperiksa',
            'status_progres' => 'corrected',
            'center_lat' => -7.744512,
            'center_lng' => 110.372190,
            'geometry' => $this->buildPolygon(-7.744512, 110.372190, 0.00045),
            'geometry_su' => $this->buildPolygon(-7.744512, 110.372190, 0.00040),
            'jumlah_vertex' => 8,
            'diperiksa_oleh' => 'Siti Rahmawati',
            'tgl_update' => '2024-05-12',
        ]);

        foreach (['OVL_GAP', 'POS_SHIFT', 'LUAS_DIFF'] as $kode) {
            Anomali::create([
                'bidang_tanah_id' => $khusus->id,
                'jenis_anomali_id' => $jenisAnomalis[$kode]->id,
                'tingkat_keparahan' => 'tinggi',
                'luas_overlap' => 42,
                'catatan_deteksi_ai' => 'Terdapat tumpang tindih dengan 1 bidang tetangga dan selisih luas 10,61% terhadap Surat Ukur.',
                'rekomendasi' => 'Lakukan penyesuaian batas bidang mengacu pada hasil pengukuran terkini.',
                'status' => 'corrected',
            ]);
        }

        Pemeriksaan::create([
            'bidang_tanah_id' => $khusus->id,
            'keputusan_operator' => 'anomali',
            'catatan' => 'Terdapat tumpang tindih dengan 1 bidang tetangga dan selisih luas sebesar 10%.',
            'diperiksa_oleh' => 'Siti Rahmawati',
            'tanggal_pemeriksaan' => '2024-05-12 10:00:00',
        ]);

        RiwayatPerbaikan::create([
            'bidang_tanah_id' => $khusus->id,
            'versi' => 'v2',
            'luas_awal' => 271,
            'luas_baru' => 253,
            'selisih' => -18,
            'selisih_persen' => -6.64,
            'jumlah_vertex' => 8,
            'geometry' => $this->buildPolygon(-7.744512, 110.372190, 0.00042),
            'dibuat_oleh' => 'operator1',
            'keterangan' => 'Penyesuaian batas sesuai hasil validasi.',
        ]);

        // ==== Sampel bidang tambahan (data representatif untuk peta & explorer) ====
        foreach ($kecamatans as $namaKec => $kec) {
            $desaList = $desaPerKecamatan[$namaKec] ?? [$namaKec];
            $jumlahSampel = 35; // per kecamatan -> ~385 bidang total sampel

            for ($i = 0; $i < $jumlahSampel; $i++) {
                $isAnomali = fake()->boolean(30);
                $lat = $kec->center_lat + fake()->randomFloat(6, -0.02, 0.02);
                $lng = $kec->center_lng + fake()->randomFloat(6, -0.02, 0.02);
                $luasSu = fake()->numberBetween(80, 900);
                $selisihPersen = $isAnomali ? fake()->randomFloat(2, 3, 22) : fake()->randomFloat(2, 0, 1.5);
                $luasGeometri = round($luasSu * (1 + ($selisihPersen / 100) * (fake()->boolean() ? 1 : -1)), 2);
                $tingkat = $isAnomali ? fake()->randomElement(['tinggi', 'tinggi', 'sedang', 'sedang', 'rendah']) : 'tidak_ada';
                $sudahDiperiksa = fake()->boolean(95);

                $bidang = BidangTanah::create([
                    'nib' => '32.15.'.str_pad((string) ($kec->id), 4, '0', STR_PAD_LEFT).'.'.str_pad((string) fake()->unique()->numberBetween(1, 99999), 5, '0', STR_PAD_LEFT).'.'.str_pad((string) fake()->numberBetween(1, 999), 5, '0', STR_PAD_LEFT),
                    'desa_kelurahan' => fake()->randomElement($desaList),
                    'kecamatan_id' => $kec->id,
                    'luas_su' => $luasSu,
                    'luas_geometri' => $luasGeometri,
                    'selisih_luas' => round($luasGeometri - $luasSu, 2),
                    'selisih_persen' => $selisihPersen,
                    'jenis_hak' => fake()->randomElement($jenisHak),
                    'no_hak' => (string) fake()->numberBetween(1000, 99999),
                    'pemilik' => fake()->name(),
                    'status_anomali' => $isAnomali ? 'anomali' : 'sehat',
                    'tingkat_keparahan' => $tingkat,
                    'status_pemeriksaan' => $sudahDiperiksa ? 'sudah_diperiksa' : 'belum_diperiksa',
                    'status_progres' => $isAnomali ? fake()->randomElement(['detected', 'verified', 'assigned', 'corrected', 'approved']) : null,
                    'center_lat' => $lat,
                    'center_lng' => $lng,
                    'geometry' => $this->buildPolygon($lat, $lng, fake()->randomFloat(6, 0.0002, 0.0006)),
                    'geometry_su' => $this->buildPolygon($lat, $lng, fake()->randomFloat(6, 0.00018, 0.00055)),
                    'jumlah_vertex' => fake()->numberBetween(4, 10),
                    'diperiksa_oleh' => $sudahDiperiksa ? fake()->randomElement(['Siti Rahmawati', 'Operator 1', 'Operator 2', 'Operator 3']) : null,
                    'tgl_update' => fake()->dateTimeBetween('-6 months', 'now')->format('Y-m-d'),
                ]);

                if ($isAnomali) {
                    $jumlahJenis = fake()->numberBetween(1, 2);
                    foreach (fake()->randomElements($jenisAnomaliKeys, $jumlahJenis) as $kode) {
                        Anomali::create([
                            'bidang_tanah_id' => $bidang->id,
                            'jenis_anomali_id' => $jenisAnomalis[$kode]->id,
                            'tingkat_keparahan' => $tingkat === 'tidak_ada' ? 'rendah' : $tingkat,
                            'luas_overlap' => fake()->numberBetween(5, 120),
                            'catatan_deteksi_ai' => 'Terdeteksi otomatis oleh model AI berdasarkan citra ortho dan data geometri terkini.',
                            'rekomendasi' => 'Lakukan penyesuaian batas bidang sesuai hasil survey/pengukuran ulang.',
                            'status' => $bidang->status_progres ?? 'detected',
                        ]);
                    }

                    if ($sudahDiperiksa) {
                        Pemeriksaan::create([
                            'bidang_tanah_id' => $bidang->id,
                            'keputusan_operator' => fake()->randomElement(['anomali', 'valid_tidak_anomali', 'perlu_survey_lapangan']),
                            'catatan' => 'Hasil pemeriksaan lapangan/desktop terhadap indikasi anomali.',
                            'diperiksa_oleh' => $bidang->diperiksa_oleh,
                            'tanggal_pemeriksaan' => $bidang->tgl_update,
                        ]);
                    }
                }
            }
        }
    }

    /** Membuat GeoJSON polygon (persegi tidak beraturan) di sekitar titik pusat. */
    private function buildPolygon(float $lat, float $lng, float $size): array
    {
        $jitter = fn () => fake()->randomFloat(6, -$size * 0.25, $size * 0.25);

        $points = [
            [$lng - $size + $jitter(), $lat - $size + $jitter()],
            [$lng + $size + $jitter(), $lat - $size + $jitter()],
            [$lng + $size + $jitter(), $lat + $size + $jitter()],
            [$lng - $size + $jitter(), $lat + $size + $jitter()],
        ];
        $points[] = $points[0];

        return [
            'type' => 'Polygon',
            'coordinates' => [$points],
        ];
    }
}
