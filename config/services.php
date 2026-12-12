<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | Konfigurasi service pihak ketiga / internal yang dipanggil dari backend.
    | Tambahkan blok baru di sini kalau ada integrasi lain di kemudian hari.
    |
    */

    // SATU-SATUNYA layanan Python (FastAPI = paradigma-api): Gate 0, deteksi anomali, grid
    // akurasi foto, job, ekspor hasil, DAN validasi anomali (confusion matrix menu Validator,
    // Opsi A shapefile vs shapefile, Opsi B survei lapangan; dulu di `python_service` :8010).
    // Browser TIDAK memanggilnya langsung:
    //   - /api/paradigma/*  -> ParadigmaProxyController (user type=operator & admin)
    //   - /api/validator/analitik, /api/validasi/* -> ValidasiAnomaliService (dipanggil dari
    //     controller Laravel yang sudah memeriksa hak akses user)
    // Keduanya memakai kunci layanan + timeout yang sama.
    'paradigma' => [
        'base_url' => env('PARADIGMA_SERVICE_URL', 'http://127.0.0.1:8000'),
        // Rahasia bersama dengan FastAPI (nilai yang sama di PARADIGMA_SERVICE_KEY pada sisi FastAPI).
        'service_key' => env('PARADIGMA_SERVICE_KEY'),
        // Detik. Unggah dataset besar dan ekspor hasil bisa lama.
        'timeout' => (int) env('PARADIGMA_TIMEOUT', 600),
        'connect_timeout' => (int) env('PARADIGMA_CONNECT_TIMEOUT', 5),
    ],

];
