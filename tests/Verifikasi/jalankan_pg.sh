#!/usr/bin/env bash
# Menjalankan uji yang berbasis PostgreSQL nyata. WAJIB database KHUSUS UJI (nama berakhiran _uji atau _test):
# tabel-tabelnya DIKOSONGKAN. Skema harus sudah dimigrasi: DB_DATABASE=xxx_uji php artisan migrate
# Pemakaian: DB_DATABASE=bpn_uji DB_USERNAME=... DB_PASSWORD=... ./tests/Verifikasi/jalankan_pg.sh
cd "$(dirname "$0")/../.." || exit 1
export UJI_PG=1 DB_CONNECTION=pgsql DB_HOST="${DB_HOST:-127.0.0.1}" DB_PORT="${DB_PORT:-5432}"
export CACHE_STORE=array SESSION_DRIVER=array QUEUE_CONNECTION=sync
gagal=0
for s in tahap2_sqlite.php tahap3_sqlite.php tahap3_pgsql_geom.php tahap3_pgsql_balapan.php; do
  echo "== $s"; php "tests/Verifikasi/$s" | tail -1 || gagal=1
  php "tests/Verifikasi/$s" >/dev/null 2>&1 || gagal=1
done
exit $gagal
