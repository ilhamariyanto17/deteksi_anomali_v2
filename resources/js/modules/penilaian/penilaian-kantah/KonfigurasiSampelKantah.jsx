import React, { useEffect, useRef, useState } from 'react';
import { api } from '../shared/api.js';
import { sampleSize } from '../shared/metrics.js';
import { SeedTersimpan } from '../shared/SeedTersimpan.jsx';

const bulat = (v) => Math.max(0, Math.floor(Number(v) || 0));
const persen = (v) => `${Math.round(v * 100)}%`;
// Checkbox dengan keadaan setengah terpilih (indeterminate) untuk centang per Kantah.
function Cek({ checked, setengah, ...rest }) {
  const r = useRef(null);
  useEffect(() => { if (r.current) r.current.indeterminate = !!setengah && !checked; }, [checked, setengah]);
  return <input type="checkbox" ref={r} checked={!!checked} {...rest} />;
}
const tgl = (iso) => (iso ? new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '–');

// Langkah 2 wizard Penilaian Ahli Kantah: target per jenis, alokasi per Kantah, seed, kontrol 10%, ganda 15%.
// Alokasi per Kantah, jumlah kontrol/ganda, dan beban per penilai dihitung SERVER (POST /api/sampling?simulasi=1
// tidak menyimpan apa pun); UI tidak lagi memperkirakannya sendiri. Hanya admin yang boleh mengubah/menyimpan;
// penilai tidak melihat konfigurasi.
export function KonfigurasiSampelKantah({ role = 'admin', onLanjut, onKembali }) {
  const [cfg, setCfg] = useState(null);
  const [target, setTarget] = useState({});
  const [off, setOff] = useState({});        // id project -> true bila project TIDAK ikut disampel (kosong = semua project ikut)
  const [cari, setCari] = useState('');       // saring daftar project
  const [seed, setSeed] = useState(0);
  const [hasil, setHasil] = useState(null);   // ringkasan simulasi / batch tersimpan
  const [nama, setNama] = useState('');        // nama seed (opsional, maks 80)
  const [draftId, setDraftId] = useState(null); // draf hasil duplikasi yang sedang diisi
  const [prop, setProp] = useState(null);      // proporsi kontrol/ganda dari draf
  const [versi, setVersi] = useState(0);       // naik setelah seed dipilih: ambil ulang seed terpilih
  const [galat, setGalat] = useState(null);
  const [sibuk, setSibuk] = useState(false);
  const admin = role === 'admin' || role === 'validator'; // admin & validator boleh mengubah/menyimpan (penilai/surveyor tidak sampai ke halaman ini)

  useEffect(() => {
    api.getSampling('kantah')
      .then((c) => { setCfg(c); setOff({}); setSeed(c.seed); setTarget(Object.fromEntries(c.jenis.map((j) => [j.jenis, Math.min(c.target_default, j.populasi)]))); })
      .catch((e) => setGalat(e.message));
  }, [versi]);
  if (!cfg) return <div className="pk-card">{galat ? <span className="pk-err">{galat}</span> : 'Memuat…'}</div>;

  const pk = prop?.kontrol ?? cfg.proporsi_kontrol;
  const pg = prop?.ganda ?? cfg.proporsi_ganda;
  // Project (shp_datasets) yang ikut disampel. Populasi per checker/Kantah dihitung ulang dari project terpilih.
  const projects = cfg.project || [];
  const adaProject = projects.length > 0;
  const projOn = (p) => !off[p.id];
  const aktifProj = projects.filter(projOn);
  const kids = (cfg.jenis[0]?.per_kantah || []).map((x) => x.kantah_id ?? 0);
  const popJK = (j, i) => (adaProject ? aktifProj.filter((p) => (p.kantah_id ?? 0) === kids[i]).reduce((a, p) => a + (p.per_jenis?.[j.jenis] ?? 0), 0) : (j.per_kantah?.[i]?.populasi ?? 0));
  const popJ = (j) => (adaProject ? aktifProj.reduce((a, p) => a + (p.per_jenis?.[j.jenis] ?? 0), 0) : j.populasi);
  const terbatas = adaProject && aktifProj.length < projects.length;
  const datasetIds = terbatas ? aktifProj.map((p) => p.id) : null;
  const body = () => ({ seed: bulat(seed), target, dataset_ids: datasetIds, proporsi_kontrol: pk, proporsi_ganda: pg, strata: ['kantah', 'jenis'], ...(nama.trim() ? { nama: nama.trim() } : {}), ...(draftId ? { draft_id: draftId } : {}) });
  const gunakanDraf = (d) => {
    const k = d.konfigurasi || {};
    setSeed(d.seed); setTarget({ ...Object.fromEntries(cfg.jenis.map((j) => [j.jenis, 0])), ...(k.target || {}) });
    // Pulihkan pilihan project: `project_ids` kosong/null = semua project ikut.
    setOff(Array.isArray(k.project_ids) && k.project_ids.length ? Object.fromEntries(projects.filter((p) => !k.project_ids.includes(p.id)).map((p) => [p.id, true])) : {});
    setProp({ kontrol: k.proporsi_kontrol ?? cfg.proporsi_kontrol, ganda: k.proporsi_ganda ?? cfg.proporsi_ganda });
    setNama(d.nama && d.nama !== d.id ? d.nama : ''); setDraftId(d.id); setHasil(null); window.scrollTo?.({ top: 0, behavior: 'smooth' });
  };
  const jalankan = async (fn, sukses) => {
    setSibuk(true); setGalat(null);
    try { sukses(await fn()); } catch (e) { setGalat(e.message); } finally { setSibuk(false); }
  };
  const hitung = () => jalankan(() => api.simulasiSampling('kantah', body()), setHasil);
  const simpan = () => jalankan(() => api.postSampling('kantah', body()), (b) => { setHasil(b); setDraftId(null); onLanjut?.(b); });

  const tot = cfg.jenis.reduce((a, j) => a + Math.min(target[j.jenis] ?? 0, popJ(j)), 0);
  const ubahOff = (fn) => { setOff((o) => { const n = { ...o }; fn(n); return n; }); setHasil(null); };
  const setProj = (p, v) => ubahOff((n) => { n[p.id] = !v; });
  const setGrup = (daftar, v) => ubahOff((n) => daftar.forEach((p) => { n[p.id] = !v; }));
  const q = cari.trim().toLowerCase();
  const tampil = (p) => !q || [p.nama, p.kode, p.kelurahan, p.wilayah, p.kantah].some((x) => String(x || '').toLowerCase().includes(q));
  const grupKantah = [...projects.reduce((m, p) => { const g = m.get(p.kantah_id) || { kid: p.kantah_id, nama: p.kantah, daftar: [] }; g.daftar.push(p); return m.set(p.kantah_id, g); }, new Map()).values()];
  const terpilih = cfg.batch_terpilih; // seed yang sedang dikerjakan pengguna ini (bukan seed "aktif" bersama)
  const perJenis = Object.fromEntries((hasil?.per_jenis || []).map((j) => [j.jenis, j]));
  const ubahTarget = (jenis, v) => { setTarget({ ...target, [jenis]: bulat(v) }); setHasil(null); };

  return (
    <>
    <div className="pk-row pk-top">
      <div className="pk-card pk-flex1">
        <div className="pk-row"><b>Konfigurasi sampel penilaian Kantah</b><span className="pk-sp" /><span className="pk-muted">Seed</span><input className="pk-in" value={seed} disabled={!admin} onChange={(e) => { setSeed(bulat(e.target.value)); setHasil(null); }} />{admin && <button className="pk-btn p" disabled={sibuk || tot === 0} onClick={hitung}>Buat sampel</button>}</div>
        <p className="pk-muted">Stratified random per Kantah × jenis anomali. Seed disimpan agar sampel dapat direproduksi: seed dan target yang sama menghasilkan sampel yang sama.</p>
        {admin && <div className="pk-row" style={{ marginTop: 8 }}><span className="pk-muted">Nama seed (opsional)</span><input className="pk-in" style={{ width: 240 }} maxLength={80} aria-label="Nama seed" value={nama} onChange={(e) => setNama(e.target.value)} />{draftId && <span className="pk-note" style={{ margin: 0 }}>Mengisi draf <b>{draftId}</b> · <a href="#" className="pk-link" onClick={(e) => { e.preventDefault(); setDraftId(null); }}>lepas draf</a></span>}</div>}
        {terpilih
          ? <div className="pk-note">Seed yang Anda kerjakan: <b>{terpilih.nama || terpilih.id}</b> · seed {terpilih.seed} · dibuat {tgl(terpilih.dibuat_pada)}. Menyimpan konfigurasi baru membuat seed baru untuk Anda; seed lain (termasuk milik rekan satu Kantah) tidak berubah dan tetap dapat dipilih dari daftar di bawah.</div>
          : <div className="pk-note">Anda belum memilih seed. Buat sampel baru di sini, atau pilih seed yang sudah ada dari daftar di bawah.</div>}
        <table className="pk-t"><thead><tr><th>Jenis anomali</th><th className="n">Populasi</th><th className="n">Target</th>{cfg.kantah.map((k) => <th key={k} className="n">{k}{hasil ? ' (terpilih / populasi)' : ' (populasi)'}</th>)}</tr></thead>
          <tbody>{cfg.jenis.map((j) => {
            const sim = perJenis[j.jenis];
            return (
              <tr key={j.jenis}><td>{j.jenis_label}</td><td className="n">{popJ(j)}</td>
                <td className="n"><input className="pk-in" value={target[j.jenis] ?? 0} disabled={!admin} onChange={(e) => ubahTarget(j.jenis, e.target.value)} /></td>
                {cfg.kantah.map((k, i) => {
                  const pop = j.per_kantah?.[i] == null ? null : popJK(j, i);
                  const terpilih = sim?.per_kantah?.[i]?.terpilih;
                  return <td key={k} className="n">{pop == null ? '–' : terpilih == null ? pop : `${terpilih} / ${pop}`}</td>;
                })}</tr>);
          })}</tbody></table>
        {hasil ? (
          <div className="pk-note">Seed {hasil.seed} · {hasil.total_klaim} klaim + kontrol tersembunyi {hasil.total_kontrol} ({persen(pk)}) · penilaian ganda {hasil.total_item_ganda} ({persen(pg)}, selalu ke penilai berbeda) · total penugasan {hasil.total_penugasan}
            {hasil.per_penilai?.length > 0 && <> · beban: {hasil.per_penilai.map((p) => `${p.nama} ${p.jumlah}`).join(', ')}</>}
            {hasil.batch_id && <> · batch {hasil.batch_id}</>}{hasil.simulasi && <> · <i>simulasi, belum disimpan</i></>}</div>
        ) : (
          <div className="pk-note">Seed {seed} · target {tot} klaim · kontrol tersembunyi ≈ {Math.round(tot * pk)} ({persen(pk)}) · penilaian ganda ≈ {Math.round(tot * pg)} ({persen(pg)}). {admin && 'Klik "Buat sampel" untuk angka pasti dan alokasi per Kantah.'}</div>
        )}
        {hasil?.peringatan?.length > 0 && <ul className="pk-note" style={{ margin: '8px 0', paddingLeft: 20 }}>{hasil.peringatan.map((w, i) => <li key={i}>{w}</li>)}</ul>}
        {galat && <div className="pk-err">{galat}</div>}
        <div className="pk-row pk-mt"><button className="pk-btn" onClick={onKembali}>‹ Kembali</button><span className="pk-sp" />
          
          {admin && <button className="pk-btn p" disabled={sibuk || tot === 0} onClick={simpan}>Simpan &amp; lanjut ke antrian ›</button>}
          {admin && terpilih && <button className="pk-btn" onClick={() => onLanjut?.()}>Lanjut dengan seed saya ›</button>}
          {!admin && <button className="pk-btn p" onClick={() => onLanjut?.()}>Lanjut ›</button>}</div>
      </div>
      <div className="pk-side" style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: 'none', overflowY: 'visible' }}>
      <div className="pk-card"><b>Ukuran sampel</b><div className="pk-muted">n = z² · p(1−p) / e², z = 1,96, p = 0,5</div>
        <table className="pk-t"><tbody>{[[0.1, 'Target Kantah (~100/jenis)'], [0.125, ''], [0.15, ''], [0.2, 'Minimum indikatif']].map(([e, k]) => <tr key={e}><td>±{String(e * 100).replace('.', ',')}%</td><td className="n">{sampleSize(e)}</td><td>{k}</td></tr>)}</tbody></table>
        <p className="pk-muted">Dibulatkan ke atas. Hanya admin dan validator yang dapat mengubah konfigurasi.</p></div>
        {adaProject && <div className="pk-card"><b>Project yang dinilai</b>
          <div className="pk-muted">Pilih project (per desa/wilayah) yang ikut disampel. Hanya yang dicentang yang masuk sampel dan antrian penilaian; populasi di tabel mengikuti pilihan.</div>
          <div className="pk-row" style={{ margin: '8px 0' }}>
            <input className="pk-in" style={{ flex: 1, minWidth: 0 }} placeholder="Cari project / desa / Kantah" aria-label="Cari project" value={cari} onChange={(e) => setCari(e.target.value)} />
          </div>
          <div style={{ maxHeight: 300, overflowY: 'auto', border: '1px solid #eef1f5', borderRadius: 8, padding: '4px 10px' }}>
            {grupKantah.map((g) => {
              const lihat = g.daftar.filter(tampil);
              if (lihat.length === 0) return null;
              const nOn = g.daftar.filter(projOn).length;
              return (
                <div key={g.kid} style={{ padding: '6px 0' }}>
                  <label className="pk-row" style={{ flexWrap: 'nowrap', fontWeight: 600, cursor: admin ? 'pointer' : 'default' }}>
                    <Cek checked={nOn === g.daftar.length} setengah={nOn > 0 && nOn < g.daftar.length} disabled={!admin} onChange={(e) => setGrup(g.daftar, e.target.checked)} />
                    <span style={{ flex: 1 }}>{g.nama}</span><span className="pk-muted" style={{ fontWeight: 400 }}>{nOn}/{g.daftar.length}</span>
                  </label>
                  {lihat.map((p) => (
                    <label key={p.id} className="pk-row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start', padding: '4px 0 4px 22px', cursor: admin ? 'pointer' : 'default', opacity: projOn(p) ? 1 : 0.55 }}>
                      <input type="checkbox" style={{ marginTop: 3 }} checked={projOn(p)} disabled={!admin} onChange={(e) => setProj(p, e.target.checked)} />
                      <span style={{ flex: 1 }}>{p.nama || p.kode}<span className="pk-muted" style={{ display: 'block', fontSize: 12 }}>{[p.kelurahan || p.wilayah, p.kode && p.nama ? p.kode : null].filter(Boolean).join(' · ')}</span></span>
                      <span className="pk-muted" title="Jumlah klaim anomali (semua jenis)">{p.total}</span>
                    </label>))}
                </div>); })}
          </div>
          <div className="pk-row" style={{ marginTop: 8 }}><span className="pk-muted">{aktifProj.length} dari {projects.length} project dipilih</span><span className="pk-sp" />
            {admin && <><button type="button" className="pk-link" onClick={() => setGrup(projects, true)}>Pilih semua</button><button type="button" className="pk-link pk-muted" onClick={() => setGrup(projects, false)}>Kosongkan</button></>}</div>
          {aktifProj.length === 0 && <div className="pk-err" style={{ marginTop: 6 }}>Pilih minimal satu project.</div>}
        </div>}
      </div>
    </div>
    {admin && <div className="pk-card pk-mt"><SeedTersimpan metode="kantah" onLanjut={() => onLanjut?.()} onGunakanDraf={gunakanDraf} onBerubah={() => { setVersi((v) => v + 1); setDraftId(null); }} onDihapus={(id) => setDraftId((d) => (d === id ? null : d))} /></div>}
    </>
  );
}
export default KonfigurasiSampelKantah;