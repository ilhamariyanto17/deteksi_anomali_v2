<?php

return [

    /*
    |--------------------------------------------------------------------------
    | View Storage Paths
    |--------------------------------------------------------------------------
    */

    'paths' => [
        resource_path('views'),
    ],

    /*
    |--------------------------------------------------------------------------
    | Compiled View Path
    |--------------------------------------------------------------------------
    |
    | Ini penyebab error "Please provide a valid cache path" — tanpa file
    | config ini, Illuminate\View\Compilers\Compiler tidak tahu ke mana harus
    | menyimpan hasil compile Blade (*.blade.php -> PHP). Pastikan folder
    | storage/framework/views ADA (biasanya dibuat otomatis lewat
    | .gitignore-nya, tapi kalau folder itu tidak ikut ter-commit/ter-zip,
    | buat manual: mkdir -p storage/framework/views).
    |
    */

    'compiled' => env(
        'VIEW_COMPILED_PATH',
        realpath(storage_path('framework/views'))
    ),

];
