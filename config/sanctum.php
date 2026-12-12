<?php

use Laravel\Sanctum\Sanctum;

return [

    /*
    |--------------------------------------------------------------------------
    | Stateful Domains
    |--------------------------------------------------------------------------
    |
    | TIDAK dipakai di sini karena autentikasi dilakukan lewat Bearer token
    | (personal access token), bukan cookie SPA-stateful. Dibiarkan kosong
    | secara sengaja.
    |
    */

    'stateful' => [],

    'guard' => ['web'],

    /*
    |--------------------------------------------------------------------------
    | Masa Berlaku Token (menit)
    |--------------------------------------------------------------------------
    |
    | null = token tidak pernah kedaluwarsa otomatis (dicabut manual lewat
    | logout). Ganti ke angka menit kalau ingin token otomatis kedaluwarsa.
    |
    */

    'expiration' => env('SANCTUM_TOKEN_EXPIRATION', 60 * 24 * 7), // menit; default 7 hari

    'token_prefix' => env('SANCTUM_TOKEN_PREFIX', ''),

    'middleware' => [
        'authenticate_session' => Laravel\Sanctum\Http\Middleware\AuthenticateSession::class,
        'encrypt_cookies' => Illuminate\Cookie\Middleware\EncryptCookies::class,
        'validate_csrf_token' => Illuminate\Foundation\Http\Middleware\ValidateCsrfToken::class,
    ],

];
