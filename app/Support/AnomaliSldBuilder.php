<?php

namespace App\Support;

use App\Models\ShpFeature;

/**
 * Membangun SLD (Styled Layer Descriptor) XML secara DINAMIS di kode PHP ini,
 * lalu dikirim ke GeoServer lewat parameter WMS `sld_body` pada request
 * GetMap (bukan disimpan sebagai style tersimpan di GeoServer) — supaya rule
 * warnanya cukup diubah di SATU tempat ini (kode Laravel), tanpa perlu buka
 * dashboard/admin GeoServer sama sekali. GeoServer tetap yang me-render
 * (raster tile), jadi tetap ringan untuk dataset puluhan ribu bidang —
 * hanya definisi warnanya saja yang datang dari sini, bukan dari style
 * tersimpan di GeoServer.
 *
 * Satu bidang tanah bisa punya LEBIH DARI SATU jenis anomali sekaligus
 * (lihat ShpImportService::deteksiJenisAnomali()), padahal satu polygon
 * cuma bisa digambar SATU warna solid. Urutan array PRIORITAS_WARNA di
 * bawah menentukan warna mana yang "menang": SLD menggambar <Rule> yang
 * cocok SESUAI URUTAN penulisannya, dan rule yang ditulis PALING BAWAH
 * digambar PALING ATAS (menimpa rule sebelumnya untuk fitur yang sama).
 * Urutan ini murni pilihan tampilan — ubah saja urutan array di bawah
 * kalau prioritas visualnya mau diganti (mis. supaya "Non Bidang" yang
 * menang kalau bentrok dengan "Overlap-gap").
 *
 * CATATAN UKURAN URL: karena sld_body dikirim sebagai query parameter (GET),
 * XML-nya sengaja ditulis seringkas mungkin (tanpa <Name>/<Title> per rule)
 * supaya request WMS tidak melebihi batas panjang URL/header di reverse
 * proxy (mis. Nginx `large_client_header_buffers`, default sering 8k) atau
 * di GeoServer/Jetty sendiri. Kalau nanti jenis anomali bertambah banyak dan
 * mulai mepet batas ini, pertimbangkan menaikkan limit tsb di server, atau
 * pindah ke pendekatan POST/SLD tersimpan.
 */
class AnomaliSldBuilder
{
    /**
     * kode jenis anomali -> warna HEX untuk fill & stroke polygon-nya.
     * Kode diambil dari ShpFeature::KOLOM_JENIS_ANOMALI — kalau ada jenis
     * anomali baru ditambahkan di sana tapi belum punya warnanya di sini,
     * kode itu otomatis DILEWATI (tidak dapat rule/warna sendiri sama
     * sekali, sama seperti bidang sehat: tidak digambar apa pun) — jadi
     * PENTING: kalau menambah jenis anomali baru, WAJIB tambahkan juga
     * warnanya di array ini.
     */
    private const PRIORITAS_WARNA = [
        // Warna di bawah diambil dengan sampling pixel langsung dari
        // legend "Distribusi 7 Kategori Anomali" di dashboard, supaya
        // warna polygon di peta match dengan warna di panel statistik.
        'luas_tdk_wajar' => '#a0aec0',      // abu-abu netral — kategori ini 0,0% (tidak ada bidang) di screenshot,
                                             // jadi TIDAK ADA chip warna yang bisa disample; ganti kalau tahu warna aslinya
        'bentuk_tdk_seragam' => '#b9aba7',  // taupe/mauve
        'luas_tdk_sesuai_su' => '#fdcb8c',  // oranye muda/peach
        'bidang_tdk_tepat' => '#00897b',    // teal
        'luar_adm' => '#a2aad7',            // periwinkle/biru keunguan
        'non_bidang' => '#d3afdf',          // ungu muda/mauve pink
        'overlap_gap' => '#f3a6a4',         // salmon — ditulis PALING BAWAH -> menang kalau bentrok dgn jenis lain
    ];

    /**
     * Warna jenis DUPLIKAT (ID / NIB / geometri kembar) — sama dengan titik warna di dropdown
     * "Data Duplikat" dashboard. Sengaja TERPISAH dari PRIORITAS_WARNA: dipakai HANYA saat user
     * memilih salah satu jenis duplikat (build() dengan $kodeTerpilih), tidak ikut rule gabungan
     * "Anomali" merah di mode default, karena duplikat bukan bagian dari 7 kategori anomali.
     */
    private const WARNA_DUPLIKAT = [
        'id_duplikat' => '#F59E0B',       // amber
        'nib_duplikat' => '#EC4899',      // pink
        'geometri_duplikat' => '#0EA5E9', // biru langit
    ];

    private const OPASITAS_ANOMALI = '0.55';

    // Warna TUNGGAL untuk mode default/gabungan (lihat build(): dipakai saat
    // $kodeTerpilih === null) — SEMUA bidang yang match SALAH SATU jenis
    // anomali digambar warna MERAH ini, tanpa dibedakan per kategori. Warna
    // per kategori di PRIORITAS_WARNA di atas tetap dipakai, tapi HANYA saat
    // user sudah memilih satu kategori spesifik ($kodeTerpilih diisi).
    private const WARNA_ANOMALI = '#ef4444';

    // Warna bidang SEHAT — dipakai HANYA saat $tampilkanSehat true (lihat
    // build() di bawah), konsisten dengan warna badge "Sehat" (emerald) di
    // frontend (src/components/Badge.jsx StatusAnomaliBadge).
    private const WARNA_SEHAT = '#22c55e';
    private const OPASITAS_SEHAT = '0.35';

    /**
     * Palet warna per jenis anomali (kode => HEX), sama dengan warna polygon di peta saat satu kategori
     * dipilih. Dipakai menu Perbandingan Data Lama supaya chip/legenda sama dengan warna di peta.
     *
     * @return array<string,string>
     */
    public static function warnaJenis(): array
    {
        return self::PRIORITAS_WARNA;
    }

    /**
     * Membangun SLD 1.0.0 lengkap untuk SATU layer GeoServer.
     *
     * @param  string  $namaLayer  Nama layer, boleh dengan atau tanpa prefix
     *                              workspace (mis. "shp_features" atau
     *                              "bpn_geodashboard:shp_features"). Kalau
     *                              tidak mengandung ":", prefix workspace
     *                              dari config('geoserver.workspace') akan
     *                              ditambahkan otomatis — WAJIB karena
     *                              GeoServer akan menolak/mengabaikan
     *                              sld_body kalau <Name> tidak PERSIS
     *                              "workspace:layer" sesuai yang dipublish.
     * @param  string|null  $kodeTerpilih  Kode kategori anomali (kunci di
     *                              PRIORITAS_WARNA, mis. "overlap_gap") yang
     *                              lagi dipilih user di dashboard (klik salah
     *                              satu dari 7 kategori). Kalau diisi, SLD
     *                              HANYA berisi 1 rule untuk kategori itu —
     *                              jadi bidang yang punya banyak anomali
     *                              sekaligus (mis. "Overlap-gap, Bidang tidak
     *                              tepat, Luas tidak sesuai SU") akan tetap
     *                              digambar dengan warna kategori terpilih
     *                              saja, bukan warna prioritas tertinggi.
     *                              Kalau null (default), SEMUA kategori
     *                              anomali digambar dengan SATU warna yang
     *                              sama (WARNA_ANOMALI, merah) — bukan 7
     *                              warna berbeda — supaya tampilan pertama di
     *                              peta cukup 2 warna: Sehat (hijau) vs
     *                              Anomali (merah). PRIORITAS_WARNA (warna
     *                              per kategori) hanya dipakai saat
     *                              $kodeTerpilih diisi.
     * @param  bool  $tampilkanSehat  Default true: bidang sehat (tidak match
     *                              rule anomali manapun) ikut digambar hijau
     *                              di peta, sama seperti bidang anomali.
     *                              Set false secara eksplisit kalau suatu
     *                              saat ingin kembali ke tampilan lama yang
     *                              hanya menonjolkan bidang anomali saja
     *                              (bidang sehat transparan).
     */
    public static function build(string $namaLayer, ?string $kodeTerpilih = null, bool $tampilkanSehat = true): string
    {
        if (! str_contains($namaLayer, ':')) {
            $namaLayer = config('geoserver.workspace').':'.$namaLayer;
        }

        if ($kodeTerpilih !== null) {
            // Mode filter satu-kategori: cuma render kategori yang dipilih,
            // pakai warna spesifik kategori itu dari PRIORITAS_WARNA. Kalau
            // kode tidak dikenal, $palet jadi kosong -> tidak ada yang
            // digambar sama sekali (lebih aman daripada diam-diam nampilin semua).
            $palet = array_intersect_key(self::PRIORITAS_WARNA + self::WARNA_DUPLIKAT, [$kodeTerpilih => true]);

            $rules = '';
            foreach ($palet as $kode => $warna) {
                $kolom = ShpFeature::KOLOM_JENIS_ANOMALI[$kode] ?? null;
                if (! $kolom) {
                    continue; // Kode ini sudah tidak ada di ShpFeature::KOLOM_JENIS_ANOMALI -> lewati.
                }
                $rules .= self::rulePolygon($kolom, $warna, self::OPASITAS_ANOMALI);
            }
        } else {
            // Mode default (semua kategori, belum ada yang dipilih user):
            // SEMUA bidang yang match salah satu jenis anomali digambar
            // MERAH dalam satu <Rule> (filter OR dari semua kolom boolean
            // jenis anomali) — supaya tampilan pertama di peta cukup 2 warna
            // saja (Sehat = hijau, Anomali = merah), tidak langsung
            // menampilkan 7 warna kategori sekaligus.
            $rules = self::ruleAnomaliGabungan();
        }

        // Bidang SEHAT (tidak match rule anomali manapun di atas): sekarang
        // ikut digambar hijau secara DEFAULT (sama seperti bidang anomali),
        // lewat rule ElseFilter di PALING BAWAH. Set $tampilkanSehat=false
        // secara eksplisit kalau ingin kembali ke perilaku lama (bidang
        // sehat transparan, hanya anomali yang menonjol).
        if ($tampilkanSehat) {
            $rules .= self::ruleSehat();
        }

        $namaLayerAman = htmlspecialchars($namaLayer, ENT_XML1);

        // XML sengaja ditulis minim whitespace (lihat catatan ukuran URL di docblock class).
        return '<?xml version="1.0" encoding="UTF-8"?>'
            .'<StyledLayerDescriptor version="1.0.0" xmlns="http://www.opengis.net/sld" '
            .'xmlns:ogc="http://www.opengis.net/ogc" xmlns:xlink="http://www.w3.org/1999/xlink" '
            .'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '
            .'xsi:schemaLocation="http://www.opengis.net/sld http://schemas.opengis.net/sld/1.0.0/StyledLayerDescriptor.xsd">'
            ."<NamedLayer><Name>{$namaLayerAman}</Name><UserStyle><FeatureTypeStyle>{$rules}</FeatureTypeStyle></UserStyle></NamedLayer>"
            .'</StyledLayerDescriptor>';
    }

    /** Satu <Rule> yang cocok kalau kolom boolean $kolom bernilai true. */
    private static function rulePolygon(string $kolom, string $warna, string $opasitas): string
    {
        return '<Rule>'
            ."<ogc:Filter><ogc:PropertyIsEqualTo><ogc:PropertyName>{$kolom}</ogc:PropertyName>"
            .'<ogc:Literal>true</ogc:Literal></ogc:PropertyIsEqualTo></ogc:Filter>'
            .'<PolygonSymbolizer>'
            ."<Fill><CssParameter name=\"fill\">{$warna}</CssParameter><CssParameter name=\"fill-opacity\">{$opasitas}</CssParameter></Fill>"
            ."<Stroke><CssParameter name=\"stroke\">{$warna}</CssParameter><CssParameter name=\"stroke-width\">1</CssParameter></Stroke>"
            .'</PolygonSymbolizer>'
            .'</Rule>';
    }

    /**
     * Satu <Rule> MERAH tunggal untuk mode default: cocok kalau salah SATU
     * saja dari semua kolom boolean jenis anomali (di ShpFeature::KOLOM_JENIS_ANOMALI,
     * yang punya entri di PRIORITAS_WARNA) bernilai true — digabung pakai
     * <ogc:Or>. Jadi bidang dengan anomali apa pun (satu jenis atau lebih)
     * digambar warna sama (WARNA_ANOMALI), TIDAK dibedakan per kategori.
     */
    private static function ruleAnomaliGabungan(): string
    {
        $kolomKolom = [];
        foreach (self::PRIORITAS_WARNA as $kode => $warna) {
            $kolom = ShpFeature::KOLOM_JENIS_ANOMALI[$kode] ?? null;
            if ($kolom) {
                $kolomKolom[] = $kolom;
            }
        }

        if (empty($kolomKolom)) {
            // Tidak ada satu pun kolom anomali yang valid -> tidak ada rule sama sekali.
            return '';
        }

        $filterOr = self::filterOrKolomTrue($kolomKolom);

        return '<Rule>'
            ."<ogc:Filter>{$filterOr}</ogc:Filter>"
            .'<PolygonSymbolizer>'
            ."<Fill><CssParameter name=\"fill\">".self::WARNA_ANOMALI."</CssParameter><CssParameter name=\"fill-opacity\">".self::OPASITAS_ANOMALI."</CssParameter></Fill>"
            ."<Stroke><CssParameter name=\"stroke\">".self::WARNA_ANOMALI."</CssParameter><CssParameter name=\"stroke-width\">1</CssParameter></Stroke>"
            .'</PolygonSymbolizer>'
            .'</Rule>';
    }

    /**
     * Bangun ogc:Filter isi (tanpa wrapper <ogc:Filter>) berupa OR dari
     * "kolom = true" untuk tiap nama kolom di $kolomKolom. Kalau cuma ada
     * satu kolom, langsung dikembalikan tanpa <ogc:Or> (SLD/Filter 1.0
     * mewajibkan <ogc:Or> minimal 2 operand).
     *
     * @param  string[]  $kolomKolom
     */
    private static function filterOrKolomTrue(array $kolomKolom): string
    {
        $isEqualTo = static fn (string $kolom): string => "<ogc:PropertyIsEqualTo><ogc:PropertyName>{$kolom}</ogc:PropertyName>"
            .'<ogc:Literal>true</ogc:Literal></ogc:PropertyIsEqualTo>';

        if (count($kolomKolom) === 1) {
            return $isEqualTo($kolomKolom[0]);
        }

        $comparisons = implode('', array_map($isEqualTo, $kolomKolom));

        return "<ogc:Or>{$comparisons}</ogc:Or>";
    }

    /** Rule fallback (ElseFilter) berwarna hijau untuk bidang sehat — hanya dipakai saat $tampilkanSehat true. */
    private static function ruleSehat(): string
    {
        return '<Rule><ElseFilter/>'
            .'<PolygonSymbolizer>'
            ."<Fill><CssParameter name=\"fill\">".self::WARNA_SEHAT."</CssParameter><CssParameter name=\"fill-opacity\">".self::OPASITAS_SEHAT."</CssParameter></Fill>"
            ."<Stroke><CssParameter name=\"stroke\">".self::WARNA_SEHAT."</CssParameter><CssParameter name=\"stroke-width\">1</CssParameter></Stroke>"
            .'</PolygonSymbolizer>'
            .'</Rule>';
    }
}