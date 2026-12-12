// Nilai default; timpa dengan configurePenilaian({...}) atau variabel Vite (VITE_PENILAIAN_*).
// Alamat API dan token mengikuti api/client.js. Modul ini selalu memakai API asli (tidak ada mode data contoh).
// KANTAH: kosong = tidak memfilter Kantah (penilai sudah dibatasi ke barisnya sendiri oleh backend).
const env = (typeof import.meta !== 'undefined' && import.meta.env) || {};
export const defaultConfig = {
  KANTAH: '',
  ORTOFOTO: {
    type: 'xyz', // atau 'wms'
    url: env.VITE_ORTOFOTO_URL || '/tiles/esri/{z}/{x}/{y}',
    layers: '', format: 'image/png', attribution: 'Ortofoto',
    // v0.5 (A.6): zoom maksimum 22; maxNativeZoom = zoom terjauh yang punya tile asli, di atasnya tile diperbesar (overzoom).
    maxZoom: Number(env.VITE_ORTOFOTO_MAX_ZOOM) || 22,
    maxNativeZoom: Number(env.VITE_ORTOFOTO_MAX_NATIVE_ZOOM) || 19
  }
};

// Token opsional {desa} pada ORTOFOTO.url diganti nama desa/kelurahan klaim (A.6).
export const ortoUrl = (url, desa) => (url || '').replace('{desa}', encodeURIComponent(desa || ''));
