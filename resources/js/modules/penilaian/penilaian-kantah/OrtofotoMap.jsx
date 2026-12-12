import React, { useMemo, useState } from 'react';
import { MapContainer, GeoJSON, CircleMarker, Tooltip, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { getConfig } from '../shared/api.js';
import { OrtofotoLayer, PetaDasar, ZOOM_AWAL, ZOOM_BIDANG_MAKS, useOrtofotoDesa } from '../shared/OrtofotoLayer.jsx';
import { BatasAdministrasi } from '../shared/BatasAdministrasi.jsx';

const PAD = { padding: [120, 120], maxZoom: ZOOM_BIDANG_MAKS };
// Batas bidang klaim (null bila geometri tidak ada / tidak valid).
const batasGeom = (geom) => {
  if (!geom) return null;
  try { const b = L.geoJSON(geom).getBounds(); return b.isValid() ? b : null; } catch { return null; }
};
// Peta langsung memusat ke bidang (tanpa animasi terbang).
function Fit({ bounds }) {
  const map = useMap();
  React.useEffect(() => { if (bounds) map.fitBounds(bounds, { ...PAD, animate: false }); }, [bounds, map]);
  return null;
}
const LAYERS = { ortofoto: 'Ortofoto', bidang: 'Bidang KKP', tetangga: 'Tetangga', ai: 'Indikasi batas AI', adm: 'Batas Administrasi', temuan: 'Temuan tambahan' };
// Layer "AI" hanya ditawarkan bila klaim membawa indikasi_ai (backend mengirim null bila belum tersedia).

// onPilihTetangga({ nib, lat, lon }) dipanggil saat bidang tetangga diklik (A.5); `terpilih` menyorot bidang itu;
// `temuan` = temuan tambahan klaim ini, digambar sebagai penanda kecil.
export function OrtofotoMap({ klaim, height = 'clamp(420px, calc(100vh - 280px), 720px)', onPilihTetangga, terpilih, temuan }) {
  const cb = React.useRef(onPilihTetangga);
  cb.current = onPilihTetangga;
  const desa = klaim?.lokasi?.desa;
  const O = getConfig().ORTOFOTO;
  const orto = useOrtofotoDesa(desa); // layer ortofoto GeoServer sesuai desa klaim
  const [dasar, setDasar] = useState('satelit'); // peta dasar: citra satelit (bawaan) | OpenStreetMap
  const [on, setOn] = useState({ dasar: true, ortofoto: true, bidang: true, tetangga: true, ai: true, adm: klaim?.jenis === 'luar_adm', temuan: true });
  const key = klaim?.id || 'x';
  // Batas Administrasi otomatis hidup untuk klaim "di luar ADM"; tiap klaim baru memulai dari bawaan itu.
  React.useEffect(() => { setOn((o) => ({ ...o, adm: klaim?.jenis === 'luar_adm' })); }, [key, klaim?.jenis]);
  const center = useMemo(() => [-6.901, 107.5203], []);
  // Batas bidang dipakai sebagai tampilan AWAL peta, jadi tile pertama langsung diminta di lokasi bidang
  // (sebelumnya peta dibuka di titik tetap lalu "terbang" ke bidang, sehingga tile dimuat dua kali).
  const bounds = useMemo(() => batasGeom(klaim?.geometry), [klaim?.geometry]);
  return (
    <div className="pk-mapwrap">
      <MapContainer key={key} {...(bounds ? { bounds, boundsOptions: PAD } : { center, zoom: ZOOM_AWAL })} maxZoom={O.maxZoom} preferCanvas zoomAnimation={false} style={{ height, background: '#d4d8de', borderRadius: 8 }}>
        {on.dasar && <PetaDasar jenis={dasar} desa={desa} />}
        {on.ortofoto && <OrtofotoLayer info={orto} />}
        {klaim && on.tetangga && <GeoJSON key={key + 't'} data={klaim.tetangga}
          style={(f) => (terpilih?.nib && f.properties?.nib === terpilih.nib ? { color: '#2563eb', weight: 3, fill: true, fillColor: '#2563eb', fillOpacity: 0.12 } : { color: '#e2e8f0', weight: 1, fill: true, fillOpacity: 0 })}
          onEachFeature={(f, layer) => layer.on('click', (e) => { L.DomEvent.stopPropagation(e); cb.current?.({ nib: f.properties?.nib, lat: e.latlng.lat, lon: e.latlng.lng }); })} />}
        {terpilih && <CircleMarker center={[terpilih.lat, terpilih.lon]} radius={6} pathOptions={{ color: '#2563eb', weight: 2, fillColor: '#fff', fillOpacity: 1 }} interactive={false} />}
        {on.temuan && (temuan || []).map((t) => <CircleMarker key={t.id} center={[t.lat, t.lon]} radius={5} pathOptions={{ color: '#ea580c', weight: 2, fillColor: '#fed7aa', fillOpacity: 1 }}><Tooltip direction="top">{t.id} · {t.jenis_label}</Tooltip></CircleMarker>)}
        {klaim && on.bidang && <GeoJSON key={key + 'b'} data={klaim.geometry} style={{ color: '#dc2626', weight: 4, fill: false, interactive: false }} />}
        {klaim && on.ai && klaim.indikasi_ai && <GeoJSON key={key + 'a'} data={klaim.indikasi_ai} style={{ color: '#22d3ee', weight: 2.5, dashArray: '6 5', fill: false }} />}
        <Fit bounds={bounds} />
        <BatasAdministrasi desa={desa} aktif={on.adm} />
      </MapContainer>
      {klaim && !klaim.geometry && <div className="pk-lay" style={{ top: 'auto', bottom: 8, zIndex: 1000 }}>Geometri bidang tidak tersedia untuk klaim ini.</div>}
      <div className="pk-lay">
        <b>Layer</b>
        {Object.entries(LAYERS).filter(([k]) => k !== 'ai' || klaim?.indikasi_ai).map(([k, l]) => (
          <label key={k}><input type="checkbox" checked={on[k]} onChange={() => setOn({ ...on, [k]: !on[k] })} /> {l}{k === 'ortofoto' && orto.status === 'ada' ? ` · ${orto.nama}` : ''}</label>
        ))}
        {on.ortofoto && orto.status === 'tidak' && desa && <div className="pk-note" style={{ marginTop: 6, maxWidth: 220 }}>Ortofoto desa {desa} belum tersedia di GeoServer.</div>}
        <label style={{ marginTop: 6 }}><input type="checkbox" checked={on.dasar} onChange={() => setOn({ ...on, dasar: !on.dasar })} /> <b>Peta dasar</b></label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, opacity: on.dasar ? 1 : 0.5 }}>Jenis
          <select value={dasar} disabled={!on.dasar} onChange={(e) => setDasar(e.target.value)} style={{ fontSize: 12, padding: '2px 4px', border: '1px solid #cbd5e1', borderRadius: 6 }}>
            <option value="satelit">Citra satelit</option>
            <option value="osm">OpenStreetMap</option>
          </select>
        </label>
        {on.ortofoto && orto.status === 'galat' && <div className="pk-note" style={{ marginTop: 6, maxWidth: 220 }}>Daftar ortofoto tidak dapat dimuat (GeoServer tidak terjangkau).</div>}
      </div>
    </div>
  );
}
export default OrtofotoMap;