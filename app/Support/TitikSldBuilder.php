<?php

namespace App\Support;

/**
 * SLD (Styled Layer Descriptor) dinamis untuk layer titik pendukung
 * (shp_titik: titik overlap/gap) — pola yang sama dengan AnomaliSldBuilder
 * untuk polygon: dikirim frontend sebagai parameter WMS `sld_body`, jadi
 * warna cukup diubah di kode ini tanpa membuka dashboard GeoServer.
 *
 * Simbol: lingkaran kecil (PointSymbolizer/Mark "circle") berwarna per
 * kolom `jenis` (nilai sudah dinormalisasi jadi "overlap"/"gap" oleh
 * ShpImportService::normalisasiJenisTitik()). Nilai lain jatuh ke rule
 * ElseFilter (abu-abu) supaya titik tidak pernah "hilang" dari peta.
 */
class TitikSldBuilder
{
    /** jenis titik -> [warna isi, label] — dipakai juga untuk legenda di frontend. */
    public const JENIS = [
        'overlap' => ['warna' => '#dc2626', 'label' => 'Titik Overlap'],
        'gap' => ['warna' => '#f59e0b', 'label' => 'Titik Gap'],
    ];

    public const WARNA_LAINNYA = '#64748b';

    private const UKURAN = 9;

    public static function build(string $namaLayer): string
    {
        if (! str_contains($namaLayer, ':')) {
            $namaLayer = config('geoserver.workspace').':'.$namaLayer;
        }

        $rules = '';
        foreach (self::JENIS as $jenis => $def) {
            $rules .= '<Rule>'
                ."<ogc:Filter><ogc:PropertyIsEqualTo><ogc:PropertyName>jenis</ogc:PropertyName><ogc:Literal>{$jenis}</ogc:Literal></ogc:PropertyIsEqualTo></ogc:Filter>"
                .self::symbolizer($def['warna'])
                .'</Rule>';
        }
        $rules .= '<Rule><ElseFilter/>'.self::symbolizer(self::WARNA_LAINNYA).'</Rule>';

        $namaLayerAman = htmlspecialchars($namaLayer, ENT_XML1);

        return '<?xml version="1.0" encoding="UTF-8"?>'
            .'<StyledLayerDescriptor version="1.0.0" xmlns="http://www.opengis.net/sld" '
            .'xmlns:ogc="http://www.opengis.net/ogc" xmlns:xlink="http://www.w3.org/1999/xlink" '
            .'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
            ."<NamedLayer><Name>{$namaLayerAman}</Name><UserStyle><FeatureTypeStyle>"
            .$rules
            .'</FeatureTypeStyle></UserStyle></NamedLayer></StyledLayerDescriptor>';
    }

    private static function symbolizer(string $warna): string
    {
        $u = self::UKURAN;

        return '<PointSymbolizer><Graphic><Mark><WellKnownName>circle</WellKnownName>'
            ."<Fill><CssParameter name=\"fill\">{$warna}</CssParameter></Fill>"
            .'<Stroke><CssParameter name="stroke">#ffffff</CssParameter><CssParameter name="stroke-width">1.5</CssParameter></Stroke>'
            ."</Mark><Size>{$u}</Size></Graphic></PointSymbolizer>";
    }
}