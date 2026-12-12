<?php

use App\Http\Controllers\TileProxyController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Web Routes
|--------------------------------------------------------------------------
| UI (React) dan API sekarang disatukan dalam satu aplikasi Laravel.
| Semua request selain /api/* dan /sanctum/* dilayani oleh SPA React
| (resources/js/main.jsx) lewat view app.blade.php, sehingga routing
| di sisi client (react-router-dom) tetap berfungsi saat reload/deep-link.
*/
// Proxy tile peta dasar (lihat TileProxyController). Harus di atas catch-all SPA.
Route::get('/tiles/{provider}/{z}/{x}/{y}', [TileProxyController::class, 'show'])
    ->whereIn('provider', ['osm', 'esri', 'topo'])
    ->whereNumber(['z', 'x', 'y'])
    ->middleware('throttle:1200,1')
    ->name('tiles');

Route::view('/{any}', 'app')
    ->where('any', '^(?!api|sanctum|storage|tiles).*$')
    ->name('spa');
