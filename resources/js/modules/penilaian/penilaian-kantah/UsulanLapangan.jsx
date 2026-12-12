import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../shared/api.js';
import '../shared/penilaian.css';

const KEPUTUSAN = { terkonfirmasi: 'Anomali terkonfirmasi', bukan: 'Bukan anomali', ragu_dokumen: 'Ragu – perlu dokumen', ragu_lapangan: 'Ragu – perlu lapangan' };
const STATUS = { diusulkan: 'Menunggu', disetujui: 'Disetujui', ditolak: 'Ditolak' };
const waktu = (iso) => (iso ? new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '–');

// Halaman "Usulan titik lapangan" (spesifikasi v0.5, A.5): hanya validator/admin. Temuan tambahan yang diusulkan penilai
// disetujui atau ditolak (dengan catatan); yang disetujui dapat diimpor ke Survei Lapangan lewat kotak centang di
// Konfigurasi Sampel Lapangan dan dilaporkan terpisah (tidak masuk Wilson CI lapangan).
export function UsulanLapangan({ onKembali }) {
  const [items, setItems] = useState(null);
  const [galat, setGalat] = useState(null);
  const [catatan, setCatatan] = useState({});
  const [sibuk, setSibuk] = useState(null);

  const muat = useCallback(() => api.temuanTambahan({}).then((r) => setItems((r.items || []).filter((t) => t.status_usulan !== 'draft'))).catch((e) => setGalat(e.message)), []);
  useEffect(() => { muat(); }, [muat]);

  const putuskan = async (t, keputusan) => {
    setSibuk(t.id); setGalat(null);
    try { await api.putuskanUsulan(t.id, keputusan, (catatan[t.id] || '').trim()); await muat(); } catch (e) { setGalat(e.message); } finally { setSibuk(null); }
  };
  const menunggu = (items || []).filter((t) => t.status_usulan === 'diusulkan');
  const riwayat = (items || []).filter((t) => t.status_usulan !== 'diusulkan');

  return (
    <div className="pk">
      {onKembali && <button className="pk-back" onClick={onKembali}>‹ Kembali</button>}
      <header className="pk-head">
        <div className="pk-eyebrow">Validator Anomali Bidang</div>
        <h1>Usulan titik lapangan</h1>
        <p className="pk-sub">Temuan tambahan yang diusulkan penilai. Usulan yang disetujui dapat diimpor ke Survei Lapangan; titik hasil impor dilaporkan terpisah dan tidak masuk Wilson CI lapangan.</p>
      </header>
      {galat && <div className="pk-err">{galat}</div>}
      <div className="pk-card pk-mb">
        <b>Menunggu keputusan ({menunggu.length})</b>
        {!items ? <div className="pk-muted">Memuat…</div> : menunggu.length === 0 ? <div className="pk-muted">Tidak ada usulan yang menunggu.</div> : (
          <table className="pk-t"><thead><tr><th>Temuan</th><th>Jenis</th><th>Keputusan penilai</th><th className="n">Yakin</th><th>Penilai</th><th>Komentar</th><th>Catatan keputusan</th><th /></tr></thead>
            <tbody>{menunggu.map((t) => (
              <tr key={t.id}><td>{t.nib}<div className="pk-muted">{t.id} · klaim {t.klaim_asal_id} · {waktu(t.dibuat_pada)}</div></td><td>{t.jenis_label}{t.sudah_terdeteksi ? <div className="pk-muted">sudah terdeteksi</div> : null}</td>
                <td>{KEPUTUSAN[t.keputusan] || t.keputusan}</td><td className="n">{t.keyakinan}</td><td>{t.penilai || '–'}</td><td>{t.komentar || '–'}</td>
                <td><textarea rows={2} maxLength={1000} aria-label={`Catatan ${t.id}`} value={catatan[t.id] || ''} onChange={(e) => setCatatan({ ...catatan, [t.id]: e.target.value })} placeholder="Catatan (opsional)" /></td>
                <td className="n"><button className="pk-btn p" disabled={sibuk === t.id} onClick={() => putuskan(t, 'setujui')}>Setujui</button>{' '}<button className="pk-btn" disabled={sibuk === t.id} onClick={() => putuskan(t, 'tolak')}>Tolak</button></td></tr>))}</tbody></table>
        )}
      </div>
      <div className="pk-card">
        <b>Riwayat keputusan ({riwayat.length})</b>
        {riwayat.length === 0 ? <div className="pk-muted">Belum ada.</div> : (
          <table className="pk-t"><thead><tr><th>Temuan</th><th>Jenis</th><th>Status</th><th>Catatan</th><th>Titik lapangan</th></tr></thead>
            <tbody>{riwayat.map((t) => <tr key={t.id}><td>{t.nib}<div className="pk-muted">{t.id} · {t.penilai || '–'}</div></td><td>{t.jenis_label}</td><td><b>{STATUS[t.status_usulan] || t.status_usulan}</b></td><td>{t.catatan_usulan || '–'}</td><td>{t.titik_lapangan_id || (t.status_usulan === 'disetujui' ? 'Belum diimpor' : '–')}</td></tr>)}</tbody></table>
        )}
      </div>
    </div>
  );
}
export default UsulanLapangan;
