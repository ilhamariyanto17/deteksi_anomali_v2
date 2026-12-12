import React, { useEffect, useState } from 'react';
import { api } from '../shared/api.js';

// Jenis anomali (7 jenis TOR) dan keputusan pada form temuan tambahan (spesifikasi v0.5, A.5).
export const JENIS_TOR = {
  overlap_gap: 'Overlap/Gap', non_bidang: 'Non Bidang', luar_adm: 'Di Luar ADM', shift: 'Bidang Tidak Tepat/Shift',
  luas_su: 'Luas Tidak Sesuai SU', potong_tahu: 'Bentuk Seragam/Potong Tahu', luas_tidak_wajar: 'Luas Tidak Wajar',
};
const KEPUTUSAN = { terkonfirmasi: 'Anomali terkonfirmasi', bukan: 'Bukan anomali', ragu_dokumen: 'Ragu – perlu dokumen', ragu_lapangan: 'Ragu – perlu lapangan' };
const USULAN = { draft: 'Draft', diusulkan: 'Diusulkan', disetujui: 'Disetujui', ditolak: 'Ditolak' };
const waktu = (iso) => (iso ? new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '–');
const angka = (v) => (v == null ? '–' : Number(v).toLocaleString('id-ID'));

// Tab "Bidang tetangga": kartu hanya-baca (tidak dibuka sebagai klaim, tanpa skor model dan penilaian orang lain)
// + form "Tambah sebagai titik validasi" yang menyimpan temuan tambahan.
export function PanelBidangTetangga({ terpilih, klaimId, bisaNilai, onTersimpan }) {
  const [bidang, setBidang] = useState(null);
  const [galat, setGalat] = useState(null);
  const [form, setForm] = useState(false);

  useEffect(() => {
    setBidang(null); setGalat(null); setForm(false);
    if (!terpilih?.nib) return undefined;
    let batal = false;
    api.bidang(terpilih.nib, klaimId).then((b) => { if (!batal) setBidang(b); }).catch((e) => { if (!batal) setGalat(e.message); });
    return () => { batal = true; };
  }, [terpilih?.nib, klaimId]);

  if (!terpilih) return <div className="pk-card"><div className="pk-muted">Klik sebuah bidang tetangga (garis tipis) di peta untuk memeriksanya.</div></div>;
  if (galat) return <div className="pk-card"><div className="pk-err">{galat}</div></div>;
  if (!bidang) return <div className="pk-card">Memuat bidang…</div>;

  return (
    <div className="pk-card">
      <div className="pk-row"><b className="pk-nib">NIB {bidang.nib}</b><span className="pk-sp" /><span className="pk-pill">Hanya baca</span></div>
      <table className="pk-t"><tbody>
        <tr><td>Desa/Kel.</td><td><b>{bidang.desa || '–'}</b>{bidang.kecamatan ? `, Kec. ${bidang.kecamatan}` : ''}</td></tr>
        <tr><td>Luas tertulis (m²)</td><td><b>{angka(bidang.luas_tertulis_m2)}</b></td></tr>
        <tr><td>Luas peta (m²)</td><td><b>{angka(bidang.luas_peta_m2)}</b></td></tr>
        <tr><td>Tipe hak</td><td><b>{bidang.tipe_hak || '–'}</b></td></tr>
        <tr><td>Penggunaan</td><td><b>{bidang.penggunaan || '–'}</b></td></tr>
        <tr><td>Asal data</td><td><b>{bidang.asal_data || '–'}</b></td></tr>
        <tr><td>Anomali terdeteksi</td><td>{bidang.anomali_terdeteksi?.length ? bidang.anomali_terdeteksi.map((a) => a.jenis_label).join(', ') : <span className="pk-muted">Belum ada</span>}</td></tr>
      </tbody></table>
      {!form && bisaNilai && <div className="pk-row pk-mt"><span className="pk-sp" /><button className="pk-btn p" onClick={() => setForm(true)}>Tambah sebagai titik validasi</button></div>}
      {!form && !bisaNilai && <div className="pk-note">Mode lihat: hanya pemilik klaim yang dapat menambahkan temuan.</div>}
      {form && <FormTemuan terpilih={terpilih} bidang={bidang} klaimId={klaimId} onBatal={() => setForm(false)} onTersimpan={(t) => { setForm(false); onTersimpan?.(t); }} />}
    </div>
  );
}

function FormTemuan({ terpilih, bidang, klaimId, onBatal, onTersimpan }) {
  const [f, setF] = useState({ jenis_anomali: '', keputusan: '', keyakinan: 0, komentar: '' });
  const [msg, setMsg] = useState('');
  const [sibuk, setSibuk] = useState(false);
  const terdeteksi = !!f.jenis_anomali && (bidang.anomali_terdeteksi || []).some((a) => a.jenis === f.jenis_anomali);

  const simpan = async () => {
    if (!f.jenis_anomali || !f.keputusan || !f.keyakinan) return setMsg('Pilih jenis anomali, keputusan, dan tingkat keyakinan.');
    setSibuk(true); setMsg('');
    try {
      onTersimpan?.(await api.simpanTemuan({ nib: bidang.nib, lat: terpilih.lat, lon: terpilih.lon, ...f, komentar: f.komentar || null, klaim_asal_id: klaimId }));
    } catch (e) { setMsg(e.message); } finally { setSibuk(false); }
  };

  return (
    <div className="pk-note" style={{ marginTop: 12 }}>
      <b>Temuan tambahan</b>
      <div className="pk-muted">Bukan sampel acak: tidak masuk tingkat konfirmasi maupun Wilson CI. Dicatat sebagai kandidat survei lapangan.</div>
      <h4>Jenis anomali</h4>
      <select value={f.jenis_anomali} onChange={(e) => setF({ ...f, jenis_anomali: e.target.value })}><option value="">— pilih jenis —</option>{Object.entries(JENIS_TOR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      {terdeteksi && <div className="pk-muted">Jenis ini sudah terdeteksi untuk NIB tersebut (informasi saja).</div>}
      <h4>Keputusan</h4>
      <div className="pk-dec">{Object.entries(KEPUTUSAN).map(([k, l]) => <button key={k} className={f.keputusan === k ? `on ${k}` : ''} onClick={() => setF({ ...f, keputusan: k })}>{l}</button>)}</div>
      <h4>Tingkat keyakinan</h4>
      <div className="pk-dec three">{[1, 2, 3].map((n) => <button key={n} className={f.keyakinan === n ? 'on' : ''} onClick={() => setF({ ...f, keyakinan: n })}>{n} · {['Rendah', 'Sedang', 'Tinggi'][n - 1]}</button>)}</div>
      <h4>Komentar</h4>
      <textarea rows={2} maxLength={2000} value={f.komentar} onChange={(e) => setF({ ...f, komentar: e.target.value })} placeholder="Apa yang terlihat pada bidang ini (opsional)" />
      <div className="pk-muted">Titik klik: {terpilih.lat.toFixed(6)}, {terpilih.lon.toFixed(6)}</div>
      <div className="pk-row pk-mt"><span className="pk-err">{msg}</span><span className="pk-sp" /><button className="pk-btn" onClick={onBatal}>Batal</button><button className="pk-btn p" disabled={sibuk} onClick={simpan}>Simpan temuan</button></div>
    </div>
  );
}

// Tab "Temuan tambahan": temuan yang dibuat penilai pada klaim yang sedang dinilai.
export function DaftarTemuan({ items, bisaUsulkan = false, onUsulkan }) {
  const [galat, setGalat] = useState(null);
  const [sibuk, setSibuk] = useState(null);
  if (!items) return <div className="pk-card">Memuat…</div>;
  const layak = (t) => bisaUsulkan && t.status_usulan === 'draft' && ['shift', 'luar_adm'].includes(t.jenis_anomali) && t.keputusan !== 'bukan';
  const usulkan = async (t) => {
    setSibuk(t.id); setGalat(null);
    try { await api.usulkanTemuan(t.id); await onUsulkan?.(); } catch (e) { setGalat(e.message); } finally { setSibuk(null); }
  };
  return (
    <div className="pk-card">
      <b>Temuan tambahan pada klaim ini</b>
      {galat && <div className="pk-err">{galat}</div>}
      {items.length === 0 ? <div className="pk-muted">Belum ada. Klik bidang tetangga di peta lalu pilih "Tambah sebagai titik validasi".</div> : (
        <table className="pk-t"><thead><tr><th>NIB</th><th>Jenis</th><th>Keputusan</th><th className="n">Yakin</th><th>Usulan</th></tr></thead>
          <tbody>{items.map((t) => <tr key={t.id}><td>{t.nib}<div className="pk-muted">{t.id} · {waktu(t.dibuat_pada)}</div></td><td>{t.jenis_label}{t.sudah_terdeteksi ? <div className="pk-muted">sudah terdeteksi</div> : null}</td>
            <td>{KEPUTUSAN[t.keputusan] || t.keputusan}</td><td className="n">{t.keyakinan}</td><td>{USULAN[t.status_usulan] || t.status_usulan}{t.catatan_usulan ? <div className="pk-muted">{t.catatan_usulan}</div> : null}{layak(t) && <div><button className="pk-btn" disabled={sibuk === t.id} onClick={() => usulkan(t)}>Usulkan ke lapangan</button></div>}</td></tr>)}</tbody></table>
      )}
    </div>
  );
}

// Halaman Hasil (validator): tabel terpisah dengan catatan penjelas; tidak dihitung dalam tingkat konfirmasi/Wilson CI/kappa.
export function TabelTemuanTambahan() {
  const [d, setD] = useState(null);
  const [galat, setGalat] = useState(null);
  useEffect(() => { api.temuanTambahan({}).then(setD).catch((e) => setGalat(e.message)); }, []);
  return (
    <div className="pk-card pk-mb">
      <b>Temuan tambahan penilai</b>
      <p className="pk-muted">Bidang tetangga dipilih sendiri oleh penilai, bukan sampel acak, sehingga TIDAK dimasukkan ke tingkat konfirmasi, Wilson CI, maupun kappa, dan tidak menjadi dasar klaim false negative. Temuan ini hanya kandidat survei lapangan dan indikator awal anomali yang mungkin terlewat penyaring otomatis.</p>
      {galat && <div className="pk-err">{galat}</div>}
      {!d && !galat ? 'Memuat…' : d && (d.items.length === 0 ? <div className="pk-muted">Belum ada temuan tambahan.</div> : (
        <table className="pk-t"><thead><tr><th>ID</th><th>NIB</th><th>Jenis</th><th>Keputusan</th><th className="n">Yakin</th><th>Penilai</th><th>Klaim asal</th><th>Terdeteksi</th><th>Usulan</th></tr></thead>
          <tbody>{d.items.map((t) => <tr key={t.id}><td>{t.id}</td><td>{t.nib}</td><td>{t.jenis_label}</td><td>{KEPUTUSAN[t.keputusan] || t.keputusan}</td><td className="n">{t.keyakinan}</td><td>{t.penilai || '–'}</td><td>{t.klaim_asal_id}</td><td>{t.sudah_terdeteksi ? 'Ya' : 'Tidak'}</td><td>{USULAN[t.status_usulan] || t.status_usulan}</td></tr>)}</tbody></table>
      ))}
    </div>
  );
}
