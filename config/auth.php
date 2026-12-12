<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Guard Default
    |--------------------------------------------------------------------------
    |
    | API ini berbasis token (Laravel Sanctum personal access token / Bearer
    | token), bukan session cookie. Guard "web" tetap didefinisikan karena
    | dibutuhkan beberapa bagian internal framework, tapi rute /api/* selalu
    | diautentikasi lewat middleware "auth:sanctum" (lihat routes/api.php),
    | bukan guard default ini.
    |
    */

    'defaults' => [
        'guard' => 'web',
        'passwords' => 'users',
    ],

    'guards' => [
        'web' => [
            'driver' => 'session',
            'provider' => 'users',
        ],
    ],

    /*
    |--------------------------------------------------------------------------
    | Provider Pengguna
    |--------------------------------------------------------------------------
    */

    'providers' => [
        'users' => [
            'driver' => 'eloquent',
            'model' => App\Models\User::class,
        ],
    ],

    /*
    |--------------------------------------------------------------------------
    | Reset Password
    |--------------------------------------------------------------------------
    */

    'passwords' => [
        'users' => [
            'provider' => 'users',
            'table' => 'password_reset_tokens',
            'expire' => 60,
            'throttle' => 60,
        ],
    ],

    'password_timeout' => 10800,

];
