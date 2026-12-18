# GeoDashboard Anomali BPN (aplikasi Laravel)

Aplikasi web untuk memantau dan menangani anomali bidang tanah. Satu aplikasi Laravel 11
melayani **API** (`/api/*`) dan **UI React** (SPA, di-build dengan Vite ke `public/build`).
Pekerjaan berat di sisi Python (deteksi anomali dengan QGIS, validasi/confusion matrix)
dikerjakan oleh layanan terpisah, [`paradigma-api`](./README.md) (FastAPI).

```
Browser (React SPA)
   │
   ▼
Laravel  ──────────────►  PostgreSQL + PostGIS   (data utama)
   │  └─────────────────►  GeoServer              (WMS/WFS untuk peta)
   │
   └─ /api/paradigma/*  ─►  paradigma-api (FastAPI) ─► QGIS headless
      (memakai X-Service-Key)
```

Browser **tidak pernah** memanggil `paradigma-api` langsung; semuanya lewat Laravel
(`ParadigmaProxyController`), yang juga menyaring hak akses pengguna.

---

## Daftar isi
1. [Prasyarat](#1-prasyarat)
2. [Instalasi](#2-instalasi)
3. [Mengisi file `.env`](#3-mengisi-file-env) ← **bagian terpenting**
4. [Migrasi & seeder](#4-migrasi--seeder)
5. [Publish layer GeoServer](#5-publish-layer-geoserver)
6. [Menjalankan aplikasi](#6-menjalankan-aplikasi)
7. [Penjadwalan (scheduler)](#7-penjadwalan-scheduler)
8. [Akun demo & peran pengguna](#8-akun-demo--peran-pengguna)
9. [Perintah Artisan khusus](#9-perintah-artisan-khusus)
10. [Checklist produksi](#10-checklist-produksi)
11. [Pemecahan masalah](#11-pemecahan-masalah)

---

## 1. Prasyarat

| Kebutuhan | Keterangan |
|---|---|
| **PHP ≥ 8.2** | Ekstensi: `pdo_pgsql`, `pdo_sqlite` (wajib, untuk membaca/menulis GeoPackage), `mbstring`, `zip`, `fileinfo`, `openssl`, `curl`, `dom`, `xml`, `ctype`, `tokenizer` |
| **Composer 2** | Untuk memasang dependensi PHP |
| **PostgreSQL + PostGIS** | Migrasi menjalankan `CREATE EXTENSION IF NOT EXISTS postgis`; user database harus berhak membuat ekstensi (atau minta DBA membuatnya lebih dulu) |
| **GeoServer** | Menyajikan layer peta (WMS/WFS). Data Store mengarah ke database PostGIS di atas |
| **paradigma-api** | Layanan FastAPI untuk fitur PARADIGM-A dan Validasi Anomali (lihat `README.md` repo tersebut) |
| **Node.js + npm** | Hanya bila frontend perlu di-build ulang (hasil build sudah ada di `public/build`) |

---

## 2. Instalasi

> **Catatan paket zip:** `composer.zip` yang Anda kirim tidak memuat `composer.json`, `artisan`,
> `bootstrap/`, `package.json`, dan `vite.config.js`. Ambil file-file itu dari repositori
> asli, karena tanpa itu langkah di bawah tidak bisa dijalankan. Folder `vendor/` dan
> `node_modules/` juga tidak ikut dan dibuat ulang oleh perintah di bawah.

```bash
composer install                   # memasang dependensi PHP (vendor/)
cp .env.example .env               # lalu isi sesuai bagian 3
php artisan key:generate           # mengisi APP_KEY otomatis
php artisan storage:link           # tautan public/storage
```

Bila frontend perlu di-build ulang:

```bash
npm install
npm run build                      # hasil ke public/build
```

Folder `storage/` dan `bootstrap/cache/` harus bisa ditulis oleh user web server.

---

## 3. Mengisi file `.env`

Aturan penulisan:
- `NAMA=nilai`, tanpa spasi di sekitar `=`.
- Nilai yang mengandung spasi atau `#` dibungkus tanda kutip: `APP_NAME="GeoDashboard Anomali BPN"`.
- Setelah mengubah `.env` di produksi jalankan `php artisan config:clear` (atau
  `config:cache` ulang).

### 3.1 Aplikasi

```env
APP_NAME="GeoDashboard Anomali BPN"
APP_ENV=local              # production di server
APP_KEY=                   # diisi oleh php artisan key:generate
APP_DEBUG=true             # WAJIB false di produksi
APP_TIMEZONE=Asia/Jakarta
APP_URL=http://backend.test    # alamat aplikasi yang dibuka pengguna

APP_LOCALE=id
APP_FALLBACK_LOCALE=en
```

- `APP_KEY`: jangan diisi manual. Jalankan `php artisan key:generate` **sekali**. Mengganti
  `APP_KEY` di server yang sudah berjalan membuat data terenkripsi lama tidak terbaca.
- `APP_URL`: isi alamat yang benar-benar dipakai pengguna (mis. `https://geodashboard.contoh.go.id`).

### 3.2 Database (PostgreSQL + PostGIS)

```env
DB_CONNECTION=pgsql
DB_HOST=127.0.0.1
DB_PORT=5432
DB_DATABASE=bpn_geodashboard
DB_USERNAME=postgres
DB_PASSWORD=GANTI_PASSWORD
```

**Langkah menyiapkan database:**

1. Buat database kosong (di `psql` sebagai superuser):
   ```sql
   CREATE DATABASE bpn_geodashboard;
   ```
2. Aktifkan PostGIS di database itu (disarankan dilakukan superuser):
   ```sql
   \c bpn_geodashboard
   CREATE EXTENSION IF NOT EXISTS postgis;
   ```
3. Isi `DB_*` di `.env`. Disarankan memakai user khusus aplikasi (bukan `postgres`) yang
   menjadi pemilik database, bukan superuser.

Catatan:
- Kredensial yang sama dipakai GeoServer untuk Data Store (`config/geoserver.php` membaca
  `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`, dan opsional `DB_SCHEMA`).
- Bila `DB_HOST` bukan alamat lokal, pastikan firewall membuka port PostgreSQL hanya untuk
  server aplikasi.
- Password dengan karakter khusus aman ditulis di dalam tanda kutip: `DB_PASSWORD="p@ss#1"`.

### 3.3 Sesi, cache, antrian

```env
SESSION_DRIVER=file
CACHE_STORE=file
QUEUE_CONNECTION=sync
```

Bawaan ini cukup: tidak butuh Redis atau queue worker. Untuk beban besar, ganti ke `redis`
atau `database` dan jalankan `php artisan queue:work`.

### 3.4 Sanctum & frontend

```env
FRONTEND_URL=http://localhost:5173
SANCTUM_STATEFUL_DOMAINS=localhost:5173
SANCTUM_TOKEN_EXPIRATION=10080      # menit; 10080 = 7 hari
TRUSTED_PROXIES=
```

- Login memakai **personal access token** (bukan cookie SPA), jadi `SANCTUM_STATEFUL_DOMAINS`
  tidak kritis. `FRONTEND_URL` hanya relevan bila Anda menjalankan Vite dev server terpisah
  (`npm run dev`, port 5173).
- `SANCTUM_TOKEN_EXPIRATION` harus berupa **angka menit**. Bila dikosongkan, bawaan kode
  adalah 7 hari.
- `TRUSTED_PROXIES`: isi `*` atau IP proxy bila aplikasi berada di belakang Nginx/load
  balancer (agar `https` dan IP klien terdeteksi benar).

### 3.5 PARADIGMA_SERVICE_URL & PARADIGMA_SERVICE_KEY (menghubungkan ke FastAPI)

```env
PARADIGMA_SERVICE_URL=http://127.0.0.1:8000
PARADIGMA_SERVICE_KEY=<string acak panjang, minimal 24 karakter>
PARADIGMA_TIMEOUT=600
PARADIGMA_CONNECT_TIMEOUT=5
```

**Cara mengisi `PARADIGMA_SERVICE_KEY`:**

1. Buat kunci acak:
   ```bash
   php -r "echo bin2hex(random_bytes(32));"
   ```
2. Tempel ke `.env` Laravel ini: `PARADIGMA_SERVICE_KEY=<hasil>`.
3. Tempel **nilai yang persis sama** ke `.env` `paradigma-api`
   (variabel `PARADIGMA_SERVICE_KEY` juga).
4. Jalankan `php artisan config:clear` di Laravel dan mulai ulang `paradigma-api`.

**Cara mengisi `PARADIGMA_SERVICE_URL`:** alamat tempat `paradigma-api` mendengarkan.
Port bawaan uvicorn pada panduan `paradigma-api` adalah **8000**, jadi nilai yang cocok adalah
`http://127.0.0.1:8000`. Port di URL ini harus sama dengan `--port` saat uvicorn dijalankan.
Layanan ini tidak perlu dibuka ke publik; cukup bisa dijangkau oleh server Laravel.

Hal lain:
- Bila Laravel dan FastAPI di server berbeda, isi `SERVICE_ALLOWED_IPS` di `.env`
  `paradigma-api` dengan IP server Laravel.
- `PARADIGMA_TIMEOUT` (detik): naikkan bila upload dataset besar atau ekspor hasil sering
  terputus.
- Kunci kosong membuat semua fitur PARADIGM-A dan Validasi Anomali gagal.

### 3.6 GeoServer

```env
GEOSERVER_URL=http://localhost:8090/geoserver
GEOSERVER_REST_URL=http://localhost:8090/geoserver/rest
GEOSERVER_USERNAME=admin
GEOSERVER_PASSWORD=GANTI_PASSWORD
GEOSERVER_WORKSPACE=bpn_geodashboard
GEOSERVER_STORE=shp_features_store
GEOSERVER_LAYER=shp_features
GEOSERVER_LAYER_VALIDASI=shp_features_validasi
```

| Variabel | Dipakai oleh | Keterangan |
|---|---|---|
| `GEOSERVER_URL` | **Browser** (WMS/WFS) | Harus bisa dijangkau dari komputer pengguna. Di server, isi alamat publik/lewat reverse proxy |
| `GEOSERVER_REST_URL` | **Server** (artisan) | Dipakai `geoserver:publish-layer`; boleh alamat internal |
| `GEOSERVER_USERNAME` / `PASSWORD` | Server | Akun admin GeoServer. **Ganti password bawaan** |
| `GEOSERVER_WORKSPACE` | Keduanya | Workspace tempat layer dipublish (dibuat otomatis oleh perintah publish) |
| `GEOSERVER_STORE` | Server | Nama PostGIS Data Store |
| `GEOSERVER_LAYER*` | Keduanya | Nama layer per tabel; bawaan sudah sesuai, ubah hanya bila perlu |

Variabel opsional (tidak ada di `.env` contoh, tetapi dibaca kode):

```env
GEOSERVER_LAYER_TITIK=shp_titik
GEOSERVER_LAYER_VEKTOR=shp_vektor
GEOSERVER_LAYER_PEMBANDING=shp_features_pembanding
GEOSERVER_LAYER_PERSIL_CLEANSING=shp_persil_cleansing
GEOSERVER_LAYER_UAV=                       # kosong = basemap Citra UAV memakai satelit
GEOSERVER_ORTOFOTO_URL=http://<host>:8090/geodilans
GEOSERVER_ORTOFOTO_WORKSPACE=anomali
GEOSERVER_ORTOFOTO_LAYERS=BANJARAN_NB,CANGKUANG_NB   # daftar layer ortofoto per desa, pisah koma
```

### 3.7 Survei Lapangan (TM-3), opsional

Bawaan sudah sesuai konvensi BPN (belahan selatan). Ubah hanya bila perangkat GNSS Anda
memakai false northing berbeda:

```env
PENILAIAN_TM3_FN_SELATAN=10000000
PENILAIAN_TM3_MAKS_JARAK_M=2000
```

### 3.8 Variabel lama yang bisa dihapus

```env
VALIDASI_ANOMALI_SERVICE_URL=http://127.0.0.1:8010
```

Variabel ini **tidak lagi dibaca kode**. Fitur Validasi Anomali sekarang dilayani
`paradigma-api` lewat `PARADIGMA_SERVICE_URL`; layanan `python_service` di port 8010 sudah
tidak dipakai. Aman dihapus.

### 3.9 Contoh `.env` minimal (produksi)

```env
APP_NAME="GeoDashboard Anomali BPN"
APP_ENV=production
APP_KEY=                       # php artisan key:generate
APP_DEBUG=false
APP_TIMEZONE=Asia/Jakarta
APP_URL=https://geodashboard.contoh.go.id
APP_LOCALE=id
APP_FALLBACK_LOCALE=en

LOG_CHANNEL=stack
LOG_LEVEL=warning

DB_CONNECTION=pgsql
DB_HOST=127.0.0.1
DB_PORT=5432
DB_DATABASE=bpn_geodashboard
DB_USERNAME=geodashboard
DB_PASSWORD=<password database>

SESSION_DRIVER=file
CACHE_STORE=file
QUEUE_CONNECTION=sync
SANCTUM_TOKEN_EXPIRATION=10080
TRUSTED_PROXIES=*

GEOSERVER_URL=https://geodashboard.contoh.go.id/geoserver
GEOSERVER_REST_URL=http://127.0.0.1:8090/geoserver/rest
GEOSERVER_USERNAME=admin
GEOSERVER_PASSWORD=<password geoserver>
GEOSERVER_WORKSPACE=bpn_geodashboard
GEOSERVER_STORE=shp_features_store
GEOSERVER_LAYER=shp_features
GEOSERVER_LAYER_VALIDASI=shp_features_validasi

PARADIGMA_SERVICE_URL=http://127.0.0.1:8000
PARADIGMA_SERVICE_KEY=<sama dengan paradigma-api>
PARADIGMA_TIMEOUT=600
PARADIGMA_CONNECT_TIMEOUT=5
```

> **Keamanan:** `.env` berisi rahasia (kunci aplikasi, password database dan GeoServer, kunci
> layanan). Jangan di-commit, jangan di-zip untuk dibagikan, dan jangan dikirim lewat
> chat/email. Bagikan hanya `.env.example` tanpa nilai rahasia.

---

## 4. Migrasi & seeder

```bash
php artisan migrate --force
php artisan db:seed --force
```

- `migrate` membuat seluruh tabel dan mengaktifkan PostGIS. Gagal di langkah ini hampir selalu
  karena user database tidak berhak membuat ekstensi (lihat [3.2](#32-database-postgresql--postgis)).
- `db:seed` mengisi data referensi (provinsi, kantor, wilayah administratif dari CSV di
  `database/seeders/data/wilayah/`) **dan akun demo**. Lihat [bagian 8](#8-akun-demo--peran-pengguna)
  sebelum menjalankannya di produksi.

---

## 5. Publish layer GeoServer

Setelah migrasi sukses dan GeoServer berjalan:

```bash
php artisan geoserver:publish-layer --semua
```

Perintah ini idempoten (aman dijalankan ulang tiap deploy). Bisa juga per layer:

```bash
php artisan geoserver:publish-layer validasi
php artisan geoserver:publish-layer cleansing
php artisan geoserver:publish-layer titik
php artisan geoserver:publish-layer vektor
php artisan geoserver:publish-layer pembanding
```

Bila gagal, periksa `GEOSERVER_REST_URL`, akun admin GeoServer, dan bahwa GeoServer bisa
terhubung ke PostgreSQL dengan `DB_*` yang sama.

---

## 6. Menjalankan aplikasi

Pengembangan:

```bash
php artisan serve                  # http://127.0.0.1:8000
```

> `php artisan serve` memakai port 8000 secara bawaan, **sama dengan** `paradigma-api`.
> Jalankan salah satunya di port lain, mis. `php artisan serve --port=8080`, atau jalankan
> `paradigma-api` di 8001 lalu sesuaikan `PARADIGMA_SERVICE_URL`.

Produksi: arahkan web server (Nginx/Apache) ke folder `public/`, dengan *fallback* ke
`index.php`. Setelah deploy:

```bash
php artisan config:cache
php artisan route:cache
php artisan view:cache
```

---

## 7. Penjadwalan (scheduler)

Aplikasi punya dua tugas terjadwal (`routes/console.php`):

| Tugas | Frekuensi | Fungsi |
|---|---|---|
| `shp:bersihkan-temp` | tiap jam | Membersihkan folder ekstraksi SHP sementara yang tertinggal |
| `pembanding:bersihkan` | tiap menit | Menghapus data "Perbandingan Data Lama" yang kedaluwarsa (2 jam) |

Agar berjalan otomatis:

- **Lokal:** `php artisan schedule:work`
- **Linux produksi:** tambahkan cron
  ```
  * * * * * cd /path/ke/app && php artisan schedule:run >> /dev/null 2>&1
  ```
- **Windows:** buat Task Scheduler yang menjalankan `php artisan schedule:run` tiap menit.

---

## 8. Akun demo & peran pengguna

Login memakai **username** (bukan email). `db:seed` membuat akun demo berikut (password
tertulis di `KantahUserSeeder.php` dan `PenilaianUserSeeder.php`):

| Username | Tipe | Keterangan |
|---|---|---|
| `admin` | admin | Superuser |
| `hasna`, `bumi`, `checker_baru` | checker | Per kantah |
| `validator_baru`, `validator_demo`, `penilai_demo1`, `penilai_demo2`, `surveyor_demo` | validator | Validator/penilai |

> **Penting untuk produksi:** password akun demo ini sederhana dan tertulis di kode. Setelah
> seeding, **ganti semua password** (atau hapus akun demo) lewat menu *Manajemen Pengguna*, dan
> terutama ganti password `admin`.

Tipe pengguna (`users.type`):

| Tipe | Akses utama |
|---|---|
| `admin` | Semua menu, kelola pengguna dan kantah, ubah konfigurasi PARADIGM-A |
| `operator` | Memproses PARADIGM-A (lewat `/api/paradigma/*`) |
| `checker` | Impor data dan pemeriksaan anomali di kantahnya |
| `validator` | Validasi anomali, penilaian ahli, survei lapangan |

Hanya `admin` dan `operator` yang diteruskan ke `paradigma-api`; tipe lain mendapat 403.

---

## 9. Perintah Artisan khusus

| Perintah | Fungsi |
|---|---|
| `geoserver:publish-layer [--semua]` | Publish tabel PostGIS sebagai layer GeoServer |
| `beranda:bangun-ringkasan` | Hitung ulang tabel `ringkasan_beranda` |
| `anomali:hitung-ulang` | Hitung ulang jenis/status/tingkat anomali tanpa upload ulang shapefile |
| `penilaian:hangatkan-tingkat` | Pra-hitung cache usulan tingkat untuk antrean Penilaian Kantah |
| `batas-administrasi:impor <berkas>` | Impor batas desa/kelurahan dari GeoJSON |
| `shp:bersihkan-temp [--jam=3] [--semua]` | Bersihkan folder temp SHP |
| `pembanding:bersihkan [--semua]` | Hapus data pembanding kedaluwarsa |

---

## 10. Checklist produksi

- [ ] `APP_ENV=production`, `APP_DEBUG=false`
- [ ] `APP_KEY` terisi (`key:generate`) dan dicadangkan
- [ ] Password database, GeoServer, dan akun `admin` aplikasi sudah diganti
- [ ] Akun demo dihapus atau password-nya diganti
- [ ] `PARADIGMA_SERVICE_KEY` sama di Laravel dan `paradigma-api`
- [ ] `paradigma-api` hanya mendengarkan `127.0.0.1` (tidak dibuka ke publik)
- [ ] `GEOSERVER_URL` bisa dijangkau dari browser pengguna
- [ ] Cron/Task Scheduler untuk `schedule:run` aktif
- [ ] `storage/` dan `bootstrap/cache/` bisa ditulis web server
- [ ] `config:cache`, `route:cache`, `view:cache` dijalankan setelah deploy
- [ ] HTTPS aktif, `TRUSTED_PROXIES` diisi bila di belakang proxy

---

## 11. Pemecahan masalah

| Gejala | Penyebab umum | Solusi |
|---|---|---|
| `could not find driver` | Ekstensi `pdo_pgsql` belum aktif | Aktifkan di `php.ini`, restart PHP |
| Migrasi gagal `permission denied to create extension "postgis"` | User DB bukan superuser | Minta superuser menjalankan `CREATE EXTENSION postgis;` di database |
| `SQLSTATE connection refused` / timeout | `DB_HOST`/`DB_PORT` salah, firewall, PostgreSQL mati | Cek dengan `psql` dari server aplikasi |
| Upload GeoPackage: "Ekstensi PHP pdo_sqlite belum aktif" | `pdo_sqlite` belum aktif | Aktifkan di `php.ini` |
| Fitur PARADIGM-A: 503 "tidak dapat dihubungi" | `paradigma-api` belum jalan, atau port di `PARADIGMA_SERVICE_URL` salah | Jalankan API; samakan port |
| 502 "menolak koneksi dari server" | `PARADIGMA_SERVICE_KEY` beda, atau IP Laravel tak ada di `SERVICE_ALLOWED_IPS` | Samakan kunci; tambahkan IP |
| Peta kosong, layer tidak muncul | Layer belum dipublish, atau `GEOSERVER_URL` tidak terjangkau dari browser | Jalankan `geoserver:publish-layer --semua`; cek URL dari browser |
| Upload besar terputus | `PARADIGMA_TIMEOUT`, `upload_max_filesize`, `post_max_size`, atau batas Nginx | Naikkan nilai-nilai tersebut |
| Perubahan `.env` tidak berpengaruh | Config ter-cache | `php artisan config:clear` |
| Halaman `500` tanpa pesan | `APP_DEBUG=false` | Lihat `storage/logs/laravel.log` |
