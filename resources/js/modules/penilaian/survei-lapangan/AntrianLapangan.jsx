import React, { useCallback, useEffect, useState } from 'react';
import { api, downloadBlob } from '../shared/api.js';
import { AntrianPenilaian } from '../shared/AntrianPenilaian.jsx';

const xml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export function titikToKml(items) {
  const pm = items.map((t) => `<Placemark><name>NIB ${xml(t.nib)}</name><description>${xml(t.jenis_label)}</description><Point><coordinates>${t.lon},${t.lat},0</coordinates></Point></Placemark>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Titik Survei Lapangan</name>${pm}</Document></kml>`;
}

// Langkah Daftar Antrian Survei: hanya Shift & Di Luar ADM; kontrol disamarkan sebagai klaim biasa (backend tidak
// pernah mengirim `sumber`). Galat tampil di UI.
export function useAntrianLapangan(role = 'validator') {
  const [filter, setFilter] = useState({ jenis: '', status: '', petugas: '' });
  const [items, setItems] = useState([]); const [progres, setProgres] = useState(null);
  const [error, setError] = useState(null); const [memuat, setMemuat] = useState(true);
  const load = useCallback(async () => {
    setError(null);
    try {
      const [r, p] = await Promise.all([api.antrianLapangan({ jenis: filter.jenis, status: filter.status, surveyor: filter.petugas }), api.progresLapangan()]);
      setItems(r.items.map((t) => ({ ...t, petugas: t.surveyor })));
      setProgres({ per_jenis: p.per_jenis, per_petugas: p.per_surveyor.map((x) => ({ nama: x.surveyor, total: x.total, selesai: x.selesai })) });
    } catch (e) { setError(e.message); } finally { setMemuat(false); }
  }, [filter]);
  useEffect(() => { load(); }, [load]);
  const nextId = (except) => items.find((t) => t.id !== except && (t.status_antrian === 'belum' || t.status_antrian === 'sedang') && (role === 'admin' || t.milik_sendiri))?.id;
  return { filter, setFilter, items, progres, nextId, reload: load, error, memuat };
}

export function AntrianLapangan({ A, onOpen, role = 'validator' }) {
  const menilai = role === 'validator' || role === 'admin';
  const surveyor = (A.progres?.per_petugas || []).map((x) => x.nama).filter((n) => n && !n.startsWith('(')).sort();
  return (
    <>
      {A.error && <div className="pk-err pk-mb">{A.error}</div>}
      <AntrianPenilaian judul="Daftar antrian survei" items={A.items} memuat={A.memuat} bisaNilai={menilai}
        catatan="Bidang kontrol tampil sebagai klaim Shift/Di Luar ADM biasa; petugas survei tidak mengetahui mana yang kontrol. Skor model tidak ditampilkan."
        jenisOptions={[['shift', 'Bidang Tidak Tepat/Shift'], ['luar_adm', 'Di Luar ADM']]} petugasLabel="Surveyor" petugasOptions={surveyor}
        filter={A.filter} onFilter={A.setFilter} progres={A.progres} onOpen={(t) => onOpen(t.id)} onNext={() => onOpen(A.nextId())}
        extra={<button className="pk-btn" disabled={!A.items.length} onClick={() => downloadBlob(new Blob([titikToKml(A.items)], { type: 'application/vnd.google-earth.kml+xml' }), 'titik_survei_lapangan.kml')}>Unduh KML</button>} />
    </>
  );
}
export default AntrianLapangan;