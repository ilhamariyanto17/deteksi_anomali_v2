import React, { useEffect, useState } from 'react';
import { TileLayer, WMSTileLayer } from 'react-leaflet';
import { api, getConfig } from './api.js';

const ENV = (typeof import.meta !== 'undefined' && import.meta.env) || {};
// Mode ortofoto: 'wms' (bawaan; WMS 256px sejajar grid GeoWebCache) atau 'gwc' (TMS GeoWebCache, paling cepat & bisa di-cache browser).
const MODE = ENV.VITE_ORTOFOTO_MODE || 'wms';
const GWC_GRIDSET = ENV.VITE_ORTOFOTO_GWC_GRIDSET || 'EPSG:900913';
const GWC_EXT = ENV.VITE_ORTOFOTO_GWC_FORMAT === 'jpeg' ? 'jpeg' : 'png';
// Zoom terjauh yang benar-benar diminta ke GeoServer; di atasnya tile diperbesar di browser (tanpa request baru).
const ORTO_NATIVE_ZOOM = Number(ENV.VITE_ORTOFOTO_NATIVE_ZOOM) || 20;
import { ortoUrl } from './config.js';

// Daftar layer ortofoto per desa dimuat sekali per sesi (konfigurasi saja, ringan).
let janji = null;
const muatDaftar = () => (janji ||= api.ortofoto().catch((e) => { janji = null; throw e; }));

/** "Desa Rancaekek Wetan" -> "RANCAEKEK_WETAN" (sama dengan OrtofotoController::kunciDesa di backend). */
export const kunciDesa = (nama) => String(nama || '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toUpperCase().trim()
  .replace(/^(DESA|KELURAHAN|KEL\.?|DS\.?)\s+/, '')
  .replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');

/** Layer ortofoto GeoServer untuk satu desa: { status: 'memuat'|'ada'|'tidak'|'galat', layer, wmsUrl, format }. */
export function useOrtofotoDesa(desa) {
  const [daftar, setDaftar] = useState(null);
  const [galat, setGalat] = useState(false);
  useEffect(() => {
    let batal = false;
    muatDaftar().then((d) => { if (!batal) setDaftar(d); }).catch(() => { if (!batal) setGalat(true); });
    return () => { batal = true; };
  }, []);
  if (galat) return { status: 'galat' };
  if (!daftar) return { status: 'memuat' };
  const kunci = kunciDesa(desa);
  const cocok = kunci ? (daftar.layers || []).find((l) => l.kunci === kunci) : null;
  return cocok
    ? { status: 'ada', layer: cocok.layer, nama: cocok.nama, baseUrl: daftar.base_url, wmsUrl: daftar.wms_url, format: daftar.format || 'image/png' }
    : { status: 'tidak' };
}

/** Zoom cadangan (klaim tanpa geometri) dan batas zoom terdekat saat peta memusatkan bidang. */
export const ZOOM_AWAL = 17;
export const ZOOM_BIDANG_MAKS = 21;

/** Peta dasar lewat proxy tile server: 'satelit' (bawaan, citra Esri), 'osm' (OpenStreetMap), atau 'mati' (tanpa peta dasar). */
export function PetaDasar({ jenis = 'satelit', desa }) {
  const O = getConfig().ORTOFOTO;
  if (jenis === 'mati') return null;
  if (jenis === 'osm') return <TileLayer key="osm" zIndex={1} url="/tiles/osm/{z}/{x}/{y}" maxZoom={O.maxZoom} maxNativeZoom={19} attribution="&copy; OpenStreetMap" />;
  return <TileLayer key="satelit" zIndex={1} url={ortoUrl(O.url, desa)} maxZoom={O.maxZoom} maxNativeZoom={O.maxNativeZoom} attribution={O.attribution} />;
}

/**
 * Ortofoto desa (layer WMS GeoServer) di dalam <MapContainer>, dipasang HANYA saat layer Ortofoto dinyalakan
 * dan berada DI ATAS peta dasar; di luar cakupannya peta dasar tetap terlihat. Desa tanpa layer tidak menambah apa pun.
 */
export function OrtofotoLayer({ info }) {
  const O = getConfig().ORTOFOTO;
  if (info.status !== 'ada') return null;
  // Opsi bersama: tile level lama tidak dibuang saat zoom (tidak ada area kosong), buffer lebih lebar,
  // dan zoom di atas ORTO_NATIVE_ZOOM hanya memperbesar tile yang sudah ada (tidak render ulang di server).
  const umum = {
    maxZoom: O.maxZoom, maxNativeZoom: ORTO_NATIVE_ZOOM, zIndex: 2, // di atas peta dasar (zIndex 1)
    updateWhenZooming: false, updateWhenIdle: true, keepBuffer: 4,
    attribution: `Ortofoto ${info.nama}`,
  };
  if (MODE === 'gwc') {
    // GeoWebCache TMS: tile dirender sekali, disimpan di server, dan dikirim dengan header cache ke browser.
    const url = `${info.baseUrl}/gwc/service/tms/1.0.0/${info.layer}@${GWC_GRIDSET}@${GWC_EXT}/{z}/{x}/{y}.${GWC_EXT}`;
    return <TileLayer key={`gwc|${url}`} url={url} tms {...umum} />;
  }
  // WMS 256px (tanpa tileSize 512/zoomOffset) supaya BBOX sejajar grid GWC dan `tiled` benar-benar memakai cache.
  return (
    <WMSTileLayer
      key={`${info.wmsUrl}|${info.layer}`}
      url={info.wmsUrl} layers={info.layer} format={info.format} transparent styles="" tiled
      {...umum}
    />
  );
}