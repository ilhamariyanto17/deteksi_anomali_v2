# Skrip verifikasi modul Penilaian Kantah & Survei Lapangan

Skrip mandiri (bukan PHPUnit) karena migrasi lama proyek khusus PostgreSQL/PostGIS. Semuanya memakai data sintetis.

| Skrip | Database | Isi |
|---|---|---|
| `tahap1_sqlite.php` | SQLite in-memory | migrasi baru, pemetaan jenis, peran/middleware, model |
| `tahap2_sqlite.php` | SQLite **atau** PostgreSQL | sampling Kantah & Lapangan, reproduksi seed, API `/api/sampling` |
| `tahap3_sqlite.php` | SQLite **atau** PostgreSQL | API Penilaian Kantah: antrian, aturan buta, mulai/batal/nilai, rekap, Wilson, kappa |
| `tahap3_pgsql_geom.php` | PostgreSQL+PostGIS | geometri bidang, tetangga, isolasi dataset, luas overlap (m²), geometri tidak valid |
| `tahap3_pgsql_balapan.php` | PostgreSQL | penyimpanan serentak oleh banyak proses pada klaim yang sama |

## SQLite (tanpa setup)
    php tests/Verifikasi/tahap1_sqlite.php
    php tests/Verifikasi/tahap2_sqlite.php
    php tests/Verifikasi/tahap3_sqlite.php
    php tests/Verifikasi/tahap6_sqlite.php   # Survei Lapangan: antrian, GNSS/TM-3, kontrol tersamar, rekap, cek silang
    php tests/Verifikasi/tahap7_sqlite.php   # Hasil & ekspor: Wilson/kappa/FN/RMSE/CE95 vs hitungan manual, CSV, GeoPackage
Butuh ekstensi `pdo_sqlite`. Tidak menyentuh database di `.env`.

## PostgreSQL nyata
**Gunakan database KHUSUS UJI** (nama berakhiran `_uji` atau `_test`) — tabel `users, kantah, shp_datasets, shp_uploads, sampling_batch` DIKOSONGKAN.
Skrip menolak berjalan bila nama database tidak berakhiran itu.

    createdb bpn_uji && psql bpn_uji -c 'CREATE EXTENSION postgis'
    DB_CONNECTION=pgsql DB_DATABASE=bpn_uji DB_USERNAME=... DB_PASSWORD=... php artisan migrate
    DB_DATABASE=bpn_uji DB_USERNAME=... DB_PASSWORD=... ./tests/Verifikasi/jalankan_pg.sh

Kode keluar 0 = semua lulus.
