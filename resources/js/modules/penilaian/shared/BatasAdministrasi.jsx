import React, { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Marker, Polyline, useMap, useMapEvents } from 'react-leaflet';
import { api } from './api.js';

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sama = (a, b) => !!a && !!b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

// GeoJSON LineString/MultiLineString -> larik garis [lat, lon] untuk <Polyline>.
function keGaris(geom) {
  if (!geom) return [];
  const garis = geom.type === 'LineString' ? [geom.coordinates] : geom.type === 'MultiLineString' ? geom.coordinates : [];
  return garis.map((g) => g.map(([x, y]) => [y, x]));
}

// Layer Batas Administrasi (spesifikasi v0.5, A.6): garis putus-putus berwarna kontras + label desa/kelurahan.
// Hidup/mati dikontrol dari panel Layer peta lewat prop `aktif` (komponen ini tidak punya tombol sendiri). Dipakai di dalam <MapContainer> peta Kantah dan peta Lapangan. Data: GET /api/batas-administrasi?bbox=
// (dimuat ulang saat peta digeser/di-zoom). `desa` = desa/kelurahan yang tercatat untuk bidang ini: digarisbawahi lebih tebal.
export function BatasAdministrasi({ desa, aktif = false }) {
  const map = useMap();
  const [fitur, setFitur] = useState([]);
  const [pesan, setPesan] = useState(null);
  const ctl = useRef(null);
  const tunda = useRef(null);
  const urut = useRef(0);

  useEffect(() => {
    if (ctl.current) { L.DomEvent.disableClickPropagation(ctl.current); L.DomEvent.disableScrollPropagation(ctl.current); }
  }, []);

  const muat = useCallback(() => {
    const b = map.getBounds().pad(0.2);
    const bbox = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map((v) => v.toFixed(6)).join(',');
    const no = ++urut.current; // abaikan respons usang
    api.batasAdministrasi({ bbox })
      .then((r) => {
        if (no !== urut.current) return;
        setFitur(r.features || []);
        setPesan(r.tersedia === false ? 'Data batas administrasi belum tersedia di server.' : (r.features?.length ? null : 'Tidak ada batas administrasi pada tampilan ini.'));
      })
      .catch((e) => { if (no === urut.current) setPesan(e.message); });
  }, [map]);

  useMapEvents({ moveend: () => { if (aktif) { clearTimeout(tunda.current); tunda.current = setTimeout(muat, 300); } } });
  useEffect(() => {
    if (aktif) muat(); else { urut.current++; setFitur([]); setPesan(null); }
    return () => clearTimeout(tunda.current);
  }, [aktif, muat]);

  return (
    <>
      {aktif && pesan && <div ref={ctl} className="pk-adm-ctl"><div className="pk-note">{pesan}</div></div>}
      {aktif && fitur.map((f, i) => {
        const p = f.properties || {};
        if (p.tipe === 'garis') {
          const ini = sama(p.nama, desa);
          return <Polyline key={`g${p.kode ?? ''}${p.nama}${i}`} positions={keGaris(f.geometry)} interactive={false}
            pathOptions={{ color: ini ? '#c2410c' : '#f59e0b', weight: ini ? 3.5 : 2.5, dashArray: '10 7', opacity: 0.95 }} />;
        }
        if (p.tipe === 'label' && f.geometry?.type === 'Point') {
          const [x, y] = f.geometry.coordinates;
          return <Marker key={`l${p.kode ?? ''}${p.nama}${i}`} position={[y, x]} interactive={false} keyboard={false}
            icon={L.divIcon({ className: 'pk-adm-label', html: esc(p.nama), iconSize: [0, 0] })} />;
        }
        return null;
      })}
    </>
  );
}
export default BatasAdministrasi;