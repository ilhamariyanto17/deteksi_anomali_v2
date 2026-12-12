<?php

return [
    'paths' => ['api/*', 'sanctum/csrf-cookie'],
    'allowed_methods' => ['*'],
    // UI dan API sekarang satu origin (disajikan bersama oleh Laravel), jadi
    // CORS praktis tidak lagi dipakai di production. Entry di bawah hanya
    // untuk skenario `npm run dev` (Vite di port 5173) yang memanggil balik
    // ke `php artisan serve`.
    'allowed_origins' => [env('FRONTEND_URL', 'http://localhost:5173'), env('APP_URL', 'http://localhost:8000')],
    'allowed_origins_patterns' => [],
    'allowed_headers' => ['*'],
    'exposed_headers' => [],
    'max_age' => 0,
    'supports_credentials' => true,
];
