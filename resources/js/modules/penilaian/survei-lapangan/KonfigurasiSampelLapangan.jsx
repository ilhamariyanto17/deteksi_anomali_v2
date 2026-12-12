import React, { useEffect, useState } from 'react';
import { api } from '../shared/api.js';
import { sampleSize } from '../shared/metrics.js';
import { SeedTersimpan } from '../shared/SeedTersimpan.jsx';

const bulat = (v) => Math.max(0, Math.floor(Number(v) || 0));
const tgl = (iso) => (iso ? new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '–');

// Langkah 2 Survei Lapangan: hanya Shift & Di Luar ADM (30–40 titik/jenis) + kontrol, klaster per desa, impor opsional
// dari Penilaian Ahli Kantah. Jumlah titik, kontrol, klaster desa, dan beban surveyor dihitung SERVER
// (POST /api/sampling?metode=lapangan&simulasi=1 tidak menyimpan apa pun). Hanya admin yang boleh mengubah/menyimpan.
export function KonfigurasiSampelLapangan({ role = 'admin', onLanjut, onKembali }) {
  const [cfg, setCfg] = useState(null); const [target, setTarget] = useState({});
  const [seed, setSeed] = useState(0); const [kontrol, setKontrol] = useState(10); const [impor, setImpor] = useState(false); const [imporUsulan, setImporUsulan] = useState(false);
  const [hasil, setHasil] = useState(null); const [galat, setGalat] = useState(null); const [sibuk, setSibuk] = useState(false);
  const [nama, setNama] = useState(''); const [draftId, setDraftId] = useState(null); const [versi, setVersi] = useState(0);
  const admin = role === 'admin' || role === 'validator'; // admin & validator boleh mengubah/menyimpan (penilai/surveyor tidak sampai ke halaman ini)

  useEffect(() => {
    api.getSampling('lapangan')
      .then((c) => { setCfg(c); setSeed(c.seed); setKontrol(c.jumlah_kontrol); setTarget(Object.fromEntries(c.jenis.map((j) => [j.jenis, j.target]))); })
      .catch((e) => setGalat(e.message));
  }, [versi]);
  if (!cfg) return <div className="pk-card">{galat ? <span className="pk-err">{galat}</span> : 'Memuat…'}</div>;

  const body = () => ({ seed: bulat(seed), target, jumlah_kontrol: bulat(kontrol), impor_ragu_kantah: impor, impor_usulan_kantah: imporUsulan, klaster: 'desa', ...(nama.trim() ? { nama: nama.trim() } : {}), ...(draftId ? { draft_id: draftId } : {}) });
  const gunakanDraf = (d) => {
    const k = d.konfigurasi || {};
    setSeed(d.seed); setKontrol(k.jumlah_kontrol ?? kontrol); setImpor(!!k.impor_ragu_kantah); setImporUsulan(!!k.impor_usulan_kantah);
    setTarget({ ...Object.fromEntries(cfg.jenis.map((j) => [j.jenis, 0])), ...(k.target || {}) });
    setNama(d.nama && d.nama !== d.id ? d.nama : ''); setDraftId(d.id); setHasil(null); window.scrollTo?.({ top: 0, behavior: 'smooth' });
  };
  const jalankan = async (fn, sukses) => { setSibuk(true); setGalat(null); try { sukses(await fn()); } catch (e) { setGalat(e.message); } finally { setSibuk(false); } };
  const hitung = () => jalankan(() => api.simulasiSampling('lapangan', body()), setHasil);
  const simpan = () => jalankan(() => api.postSampling('lapangan', body()), (b) => { setHasil(b); setDraftId(null); onLanjut?.(b); });
  const ubah = (fn) => (e) => { fn(e.target.value); setHasil(null); };

  const tot = Object.values(target).reduce((a, b) => a + b, 0);
  const terpilih = cfg.batch_terpilih; // seed yang sedang dikerjakan pengguna ini (bukan seed "aktif" bersama)
  const klaster = hasil?.klaster?.length ? hasil.klaster : cfg.klaster;
  const perJenis = Object.fromEntries((hasil?.per_jenis || []).map((j) => [j.jenis, j]));

  return (
    <>
    <div className="pk-row pk-top">
      <div className="pk-card pk-flex1">
        <div className="pk-row"><b>Konfigurasi sampel lapangan</b><span className="pk-sp" /><span className="pk-muted">Seed</span><input className="pk-in" aria-label="Seed" value={seed} disabled={!admin} onChange={ubah((v) => setSeed(bulat(v)))} />{admin && <button className="pk-btn p g" disabled={sibuk || tot === 0} onClick={hitung}>Buat sampel</button>}</div>
        <p className="pk-muted">Stratified random dari hasil deteksi otomatis, hanya jenis anomali posisi (Shift, Di Luar ADM), lalu dikelompokkan per desa. Jenis lain dinilai di Penilaian Ahli Kantah.</p>
        {admin && <div className="pk-row" style={{ marginTop: 8 }}><span className="pk-muted">Nama seed (opsional)</span><input className="pk-in" style={{ width: 240 }} maxLength={80} aria-label="Nama seed" value={nama} onChange={(e) => setNama(e.target.value)} />{draftId && <span className="pk-note" style={{ margin: 0 }}>Mengisi draf <b>{draftId}</b> · <a href="#" className="pk-link" onClick={(e) => { e.preventDefault(); setDraftId(null); }}>lepas draf</a></span>}</div>}
        {terpilih
          ? <div className="pk-note">Seed yang Anda kerjakan: <b>{terpilih.nama || terpilih.id}</b> · seed {terpilih.seed} · dibuat {tgl(terpilih.dibuat_pada)}. Menyimpan konfigurasi baru membuat seed baru untuk Anda; seed lain (termasuk milik rekan satu Kantah) tidak berubah dan tetap dapat dipilih dari daftar di bawah.</div>
          : <div className="pk-note">Anda belum memilih seed. Buat sampel baru di sini, atau pilih seed yang sudah ada dari daftar di bawah.</div>}
        <table className="pk-t"><thead><tr><th>Jenis anomali</th><th>Yang diperiksa</th><th className="n">Populasi klaim</th><th className="n">Target titik (30–40)</th>{hasil && <th className="n">Terpilih</th>}</tr></thead>
          <tbody>{cfg.jenis.map((j) => (
            <tr key={j.jenis}><td>{j.jenis_label}</td><td className="pk-muted">{j.diperiksa}</td><td className="n">{j.populasi}</td>
              <td className="n"><input className="pk-in" aria-label={`Target ${j.jenis_label}`} value={target[j.jenis] ?? 0} disabled={!admin} onChange={ubah((v) => setTarget({ ...target, [j.jenis]: bulat(v) }))} /></td>
              {hasil && <td className="n">{perJenis[j.jenis] ? `${perJenis[j.jenis].terpilih}${perJenis[j.jenis].kontrol ? ` + ${perJenis[j.jenis].kontrol} kontrol` : ''}` : '–'}</td>}</tr>))}</tbody></table>
        <h4>Sumber titik</h4>
        <label className="pk-block"><input type="checkbox" checked disabled /> Sampel acak terstratifikasi dari hasil deteksi otomatis (wajib)</label>
        <label className="pk-block"><input type="checkbox" checked disabled /> Bidang kontrol tidak terindikasi anomali: <input className="pk-in" aria-label="Jumlah kontrol" value={kontrol} disabled={!admin} onChange={ubah((v) => setKontrol(bulat(v)))} /> titik (disamarkan sebagai klaim biasa di antrian)</label>
        <label className="pk-block"><input type="checkbox" checked={impor} disabled={!admin} onChange={(e) => { setImpor(e.target.checked); setHasil(null); }} /> Opsional: impor klaim Shift/Di Luar ADM berstatus "Ragu – perlu lapangan" dari Penilaian Ahli Kantah ({cfg.impor_kantah_tersedia} tersedia)</label>
        <label className="pk-block"><input type="checkbox" checked={imporUsulan} disabled={!admin} onChange={(e) => { setImporUsulan(e.target.checked); setHasil(null); }} /> Opsional: impor usulan titik lapangan dari Kantah yang berstatus "Disetujui" ({cfg.impor_usulan_tersedia ?? 0} tersedia). Bukan sampel acak: di luar target dan dilaporkan terpisah, tidak masuk Wilson CI lapangan.</label>
        {hasil ? (
          <div className="pk-note">Seed {hasil.seed} · {hasil.total_titik - hasil.total_kontrol} titik klaim + {hasil.total_kontrol} kontrol = <b>{hasil.total_titik}</b> titik
            {hasil.per_surveyor?.length > 0 && <> · beban: {hasil.per_surveyor.map((s) => `${s.nama} ${s.jumlah}`).join(', ')}</>}
            {hasil.batch_id && <> · batch {hasil.batch_id}</>}{hasil.simulasi && <> · <i>simulasi, belum disimpan</i></>}</div>
        ) : (
          <div className="pk-note">Seed {seed} · {tot} titik klaim + {kontrol} kontrol = <b>{tot + bulat(kontrol)}</b> titik · {impor ? 'klaim impor dihitung dalam target, sisanya acak' : 'tanpa impor dari Penilaian Ahli Kantah'}. {admin && 'Klik "Buat sampel" untuk angka pasti dan klaster desa.'}</div>
        )}
        {hasil?.peringatan?.length > 0 && <ul className="pk-note" style={{ margin: '8px 0', paddingLeft: 20 }}>{hasil.peringatan.map((w, i) => <li key={i}>{w}</li>)}</ul>}
        {galat && <div className="pk-err">{galat}</div>}
        <div className="pk-row pk-mt"><button className="pk-btn" onClick={onKembali}>‹ Kembali</button><span className="pk-sp" />
          
          {admin && <button className="pk-btn p" disabled={sibuk || tot === 0} onClick={simpan}>Simpan &amp; lanjut ke antrian ›</button>}
          {admin && terpilih && <button className="pk-btn" onClick={() => onLanjut?.()}>Lanjut dengan seed saya ›</button>}
          {!admin && <button className="pk-btn p" onClick={() => onLanjut?.()}>Lanjut ›</button>}</div>
      </div>
      <div className="pk-card pk-side"><b>Klaster per desa</b>
        <table className="pk-t"><thead><tr><th>Desa</th><th className="n">Shift</th><th className="n">Di Luar ADM</th><th className="n">Kontrol</th><th className="n">Total</th></tr></thead>
          <tbody>{klaster.length ? klaster.map((k) => <tr key={k.desa}><td>{k.desa}</td><td className="n">{k.shift}</td><td className="n">{k.luar_adm}</td><td className="n">{k.kontrol}</td><td className="n"><b>{k.shift + k.luar_adm}</b></td></tr>) : <tr><td colSpan={5} className="pk-muted">Belum ada batch. Klik "Buat sampel" untuk melihat sebaran.</td></tr>}{klaster.length > 0 && <tr><td><b>Total</b></td><td className="n"><b>{klaster.reduce((a, k) => a + k.shift, 0)}</b></td><td className="n"><b>{klaster.reduce((a, k) => a + k.luar_adm, 0)}</b></td><td className="n"><b>{klaster.reduce((a, k) => a + k.kontrol, 0)}</b></td><td className="n"><b>{klaster.reduce((a, k) => a + k.shift + k.luar_adm, 0)}</b></td></tr>}</tbody></table>
        <p className="pk-muted">Ukuran sampel: ±15% → {sampleSize(0.15)}, ±20% → {sampleSize(0.2)} per jenis. 30–40 titik per jenis memberi margin galat sekitar ±15–18%.</p></div>
    </div>
    {admin && <div className="pk-card pk-mt"><SeedTersimpan metode="lapangan" onLanjut={() => onLanjut?.()} onGunakanDraf={gunakanDraf} onBerubah={() => { setVersi((v) => v + 1); setDraftId(null); }} onDihapus={(id) => setDraftId((d) => (d === id ? null : d))} /></div>}
    </>
  );
}
export default KonfigurasiSampelLapangan;