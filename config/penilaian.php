<?php

/**
 * Konfigurasi modul Penilaian Ahli Kantah & Survei Lapangan.
 *
 * TM-3 (Survei Lapangan): koordinat titik batas GNSS diinput surveyor dalam TM-3 zona BPN
 * (lebar 3°, meridian tengah = kelipatan 3° + 1,5°; mis. zona 48.2 = 106,5° BT). Server
 * menghitung "pusat bidang di peta" dalam sistem yang sama dari lat/lon titik, supaya
 * vektor pergeseran dx/dy (pusat terukur − pusat peta) bermakna.
 *
 * FALSE NORTHING sering berbeda antar instansi/perangkat. Contoh pada spesifikasi
 * (y ≈ 9.236.538 untuk Jawa Barat) mengikuti konvensi belahan selatan 10.000.000 m,
 * maka itulah bawaannya. Bila perangkat GNSS Anda memakai nilai lain (mis. 1.500.000
 * sesuai definisi EPSG DGN95 TM-3), ubah lewat .env — bila salah, server menolak
 * penyimpanan dengan pesan jelas (lihat maks_jarak_pusat_m), bukan menyimpan angka ngawur.
 */
return [
    'tm3' => [
        'k0' => (float) env('PENILAIAN_TM3_K0', 0.9999),
        'false_easting' => (float) env('PENILAIAN_TM3_FE', 200000),
        'false_northing_selatan' => (float) env('PENILAIAN_TM3_FN_SELATAN', 10000000),
        'false_northing_utara' => (float) env('PENILAIAN_TM3_FN_UTARA', 0),
        // Semi-major axis & invers flattening (WGS84 ≈ DGN95).
        'a' => 6378137.0,
        'inv_f' => 298.257223563,
        // Pusat bidang terukur yang lebih jauh dari ini dari pusat peta ditolak untuk jenis Shift
        // (hampir pasti salah zona/false northing/urutan x-y, bukan pergeseran sungguhan).
        'maks_jarak_pusat_m' => (float) env('PENILAIAN_TM3_MAKS_JARAK_M', 2000),
    ],
];
