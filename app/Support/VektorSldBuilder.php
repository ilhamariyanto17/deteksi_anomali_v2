<?php

namespace App\Support;

/**
 * SLD (Styled Layer Descriptor) dinamis untuk layer vektor pendukung
 * (shp_vektor: garis) — pola yang sama dengan TitikSldBuilder/AnomaliSldBuilder:
 * dikirim frontend sebagai parameter WMS `sld_body`, jadi warna cukup diubah
 * di kode ini tanpa membuka dashboard GeoServer.
 *
 * Vektor tidak punya kolom jenis, jadi cukup SATU rule (garis ungu).
 */
class VektorSldBuilder
{
    /** Dipakai juga untuk legenda di frontend. */
    public const WARNA = '#7c3aed';

    public const LABEL = 'Vektor (Garis)';

    private const LEBAR = 2.5;

    public static function build(string $namaLayer): string
    {
        if (! str_contains($namaLayer, ':')) {
            $namaLayer = config('geoserver.workspace').':'.$namaLayer;
        }

        $namaLayerAman = htmlspecialchars($namaLayer, ENT_XML1);
        $warna = self::WARNA;
        $lebar = self::LEBAR;

        return '<?xml version="1.0" encoding="UTF-8"?>'
            .'<StyledLayerDescriptor version="1.0.0" xmlns="http://www.opengis.net/sld" '
            .'xmlns:ogc="http://www.opengis.net/ogc" xmlns:xlink="http://www.w3.org/1999/xlink" '
            .'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
            ."<NamedLayer><Name>{$namaLayerAman}</Name><UserStyle><FeatureTypeStyle><Rule>"
            .'<LineSymbolizer><Stroke>'
            ."<CssParameter name=\"stroke\">{$warna}</CssParameter>"
            ."<CssParameter name=\"stroke-width\">{$lebar}</CssParameter>"
            .'<CssParameter name="stroke-linecap">round</CssParameter>'
            .'<CssParameter name="stroke-linejoin">round</CssParameter>'
            .'</Stroke></LineSymbolizer>'
            .'</Rule></FeatureTypeStyle></UserStyle></NamedLayer></StyledLayerDescriptor>';
    }
}