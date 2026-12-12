import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, Polygon, Polyline, GeoJSON, CircleMarker, Tooltip } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { api, getConfig } from '../shared/api.js';
import { ortoUrl } from '../shared/config.js';
import { BatasAdministrasi } from '../shared/BatasAdministrasi.jsx';
import { useTimer } from '../penilaian-kantah/usePenilaian.js';
import { tglWaktu } from '../shared/waktu.js';

const STATUS = { terkonfirmasi: 'Anomali terkonfirmasi', bukan: 'Bukan anomali', tidak_pasti: 'Ragu – tidak dapat dipastikan' };
const LETAK = { di_dalam: 'Di dalam desa tercatat', desa_lain: 'Di desa/kel. lain', melintasi: 'Melintasi batas' };
const AKURASI = { fix: 'RTK Fix', float: 'RTK Float', single: 'Single' };
const ACUAN = { centroid: 'Centroid', S1: 'Sudut S1', S2: 'Sudut S2', S3: 'Sudut S3', S4: 'Sudut S4' };
const BATAS_FISIK = ['Patok ditemukan', 'Pagar/tembok', 'Pematang/batas alam', 'Tidak ada batas fisik'];
const MIN_TITIK_SHIFT = 1; // v0.5: sebelumnya 3; titik tambahan opsional
const f2 = (v) => v.toFixed(2).replace('.', ',');
const ARAH = ['utara', 'timur laut', 'timur', 'tenggara', 'selatan', 'barat daya', 'barat', 'barat laut'];
const angka = (v) => { const s = String(v ?? '').trim(); const n = typeof v === 'number' ? v : Number(s.replace(',', '.')); return s === '' || !Number.isFinite(n) ? null : n; };

// Vektor pergeseran = rata-rata (titik GNSS − titik acuan yang dipilih pada bidang di peta: centroid atau sudut S1–S4),
// TM-3, meter. Server menghitung ulang dengan rumus yang sama dan menjadi sumber kebenaran; ini hanya pratinjau.
// `acuanPeta` = { centroid:{x,y}, S1.. } dari server; acuan yang tidak tersedia dianggap centroid.
export function vektor(titikBatas, acuanPeta) {
  if (!titikBatas?.length || !acuanPeta?.centroid) return null;
  const n = titikBatas.length; let sx = 0, sy = 0, rx = 0, ry = 0;
  for (const p of titikBatas) {
    const r = acuanPeta[p.acuan] || acuanPeta.centroid;
    sx += p.x; sy += p.y; rx += r.x; ry += r.y;
  }
  const cx = sx / n, cy = sy / n, ax = rx / n, ay = ry / n;
  const dx = cx - ax, dy = cy - ay, az = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
  return { dx, dy, besar: Math.hypot(dx, dy), azimut: az, arah: ARAH[Math.round(az / 45) % 8], cx, cy, rx: ax, ry: ay };
}

// Tempel dari perangkat GNSS / lembar kerja. Satu titik per baris: "nama X Y [solusi]" atau "X Y".
// Pemisah: spasi, tab, titik koma, atau koma; desimal boleh koma ("178409,3"). Solusi: fix | float | single.
export function parseTitik(teks, solusiBawaan = 'fix', mulaiNomor = 1) {
  const titik = [], galat = [];
  String(teks || '').split(/\r?\n/).forEach((baris, i) => {
    const b = baris.trim();
    if (!b) return;
    let tok = b.split(/[\t; ]+/).filter(Boolean);
    if (tok.length < 2) tok = b.split(/\s*,\s*/).filter(Boolean);
    let nama = null;
    if (tok.length >= 3 && angka(tok[0]) === null) nama = tok.shift();
    const x = angka(tok[0]), y = angka(tok[1]), s = (tok[2] || '').toLowerCase();
    if (x === null || y === null) return galat.push(`Baris ${i + 1}: X dan Y harus angka ("${b.slice(0, 40)}")`);
    if (s && !AKURASI[s]) return galat.push(`Baris ${i + 1}: solusi "${tok[2]}" tidak dikenal (fix, float, single)`);
    titik.push({ nama: nama || `B${mulaiNomor + titik.length}`, x: String(x), y: String(y), solusi: s || solusiBawaan, acuan: 'centroid' });
  });
  return { titik, galat };
}

const dariHasil = (t) => {
  const h = t.hasil;
  return {
    status: h?.status || '', akurasi: h?.akurasi || 'fix', pdop: h?.pdop == null ? '' : String(h.pdop),
    titik: (h?.titik_batas || []).map((p) => ({ nama: p.nama, x: String(p.x), y: String(p.y), solusi: p.solusi || h.akurasi || 'fix', acuan: p.acuan || 'centroid' })),
    batas_fisik: h?.batas_fisik || '', letak_adm: h?.letak_adm || '', desa_lapangan: h?.desa_lapangan ?? t.desa ?? '',
    aparat: !!h?.dikonfirmasi_aparat, catatan: h?.catatan || '',
  };
};

// Langkah Proses: satu titik dari antrian; form menekankan posisi.
// Pemilik titik (validator, `milik_sendiri` dari server) dan 'admin' dapat mengisi; selain itu hanya melihat. Titik yang sudah dikonfirmasi bersifat baca-saja.
export function KonfirmasiLapangan({ titikId, role = 'validator', onAntrian, onSelesai, onSebelumnya, onLewati, bisaSebelumnya = false, bisaLewati = false }) {
  const [t, setT] = useState(null); const [f, setF] = useState(null);
  const [galatMuat, setGalatMuat] = useState(null); const [msg, setMsg] = useState(''); const [tempel, setTempel] = useState(''); const [sibuk, setSibuk] = useState(false);
  const [lay, setLay] = useState({ ortofoto: true, bidang: true, gnss: true, adm: false });
  const t0 = useRef(Date.now()); const selesai = useRef(false); const timer = useTimer(t0, titikId);
  const pemilik = !!t?.milik_sendiri; // hanya pemilik yang memicu /mulai & /batal otomatis
  const menilai = pemilik || role === 'admin';
  // Batas Administrasi otomatis hidup untuk titik "di luar ADM"; tiap titik baru memulai dari bawaan itu.
  useEffect(() => { setLay((o) => ({ ...o, adm: t?.jenis === 'luar_adm' })); }, [t?.id, t?.jenis]);

  useEffect(() => {
    let usang = false; setT(null); setF(null); setGalatMuat(null); setMsg(''); setTempel(''); setSibuk(false); selesai.current = false;
    (async () => {
      try {
        const x = await api.getTitik(titikId);
        if (usang) return;
        if (x.milik_sendiri && !x.hasil) {
          await api.mulaiTitik(titikId); // Belum -> Sedang dinilai; waktu mulai dicatat server
          if (!x.mulai_pada) x.mulai_pada = new Date().toISOString();
        }
        if (usang) return;
        t0.current = Date.now(); selesai.current = !!x.hasil;
        setT(x); setF(dariHasil(x));
      } catch (e) { if (!usang) setGalatMuat(e.message); }
    })();
    return () => { usang = true; };
  }, [titikId]);

  const valid = useMemo(() => (f?.titik || []).map((p) => ({ nama: (p.nama || '').trim() || '?', x: angka(p.x), y: angka(p.y), solusi: p.solusi, acuan: p.acuan || 'centroid' })).filter((p) => p.x !== null && p.y !== null), [f?.titik]);
  const pusat = t?.pusat_peta;
  const acuanPeta = useMemo(() => t?.titik_acuan || (pusat ? { centroid: pusat } : null), [t?.titik_acuan, pusat]);
  const v = useMemo(() => (t?.jenis === 'shift' ? vektor(valid, acuanPeta) : null), [t?.jenis, valid, acuanPeta]);
  const sebaran = v && valid.length >= MIN_TITIK_SHIFT && v.besar > (t?.maks_jarak_pusat_m ?? 2000) ? v.besar : null;

  if (galatMuat) return <div className="pk-card"><div className="pk-err">{galatMuat}</div><div className="pk-mt"><button className="pk-btn" onClick={onAntrian}>‹ Antrian</button></div></div>;
  if (!t || !f) return <div className="pk-card">Memuat titik…</div>;

  const set = (p) => setF({ ...f, ...p });
  const tersimpan = !!t.hasil; const bisaIsi = menilai && !tersimpan; const adm = t.jenis === 'luar_adm'; const ro = !bisaIsi;
  const ubahTitik = (i, p) => set({ titik: f.titik.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const tambah = () => set({ titik: [...f.titik, { nama: `B${f.titik.length + 1}`, x: '', y: '', solusi: f.akurasi, acuan: 'centroid' }] });
  const hapus = (i) => set({ titik: f.titik.filter((_, j) => j !== i) });
  const impor = () => {
    const { titik, galat } = parseTitik(tempel, f.akurasi, f.titik.length + 1);
    if (galat.length) return setMsg(galat.join(' · '));
    if (!titik.length) return setMsg('Tidak ada baris untuk diimpor.');
    set({ titik: [...f.titik, ...titik] }); setTempel(''); setMsg('');
  };

  // Aturan sama dengan SurveiLapanganService (server tetap memeriksa ulang).
  const periksa = () => {
    if (!f.status) return 'Pilih keputusan.';
    const rusak = f.titik.findIndex((p) => (String(p.x).trim() !== '' || String(p.y).trim() !== '') && (angka(p.x) === null || angka(p.y) === null));
    if (rusak >= 0) return `Titik ${f.titik[rusak].nama || rusak + 1}: X dan Y harus angka.`;
    const pdop = angka(f.pdop);
    if (String(f.pdop).trim() !== '' && (pdop === null || pdop < 0 || pdop > 99.9)) return 'PDOP harus angka 0–99,9.';
    if (t.jenis === 'shift' && f.status === 'terkonfirmasi' && valid.length < MIN_TITIK_SHIFT) return `Ambil minimal ${MIN_TITIK_SHIFT} titik batas GNSS untuk menghitung pergeseran.`;
    if (adm && f.status !== 'tidak_pasti' && !f.letak_adm) return 'Isi letak bidang terhadap batas administrasi.';
    if (sebaran) return `Pusat bidang terukur berjarak ${f2(sebaran)} m dari pusat bidang di peta (batas ${t.maks_jarak_pusat_m} m). Periksa sistem koordinat: ${t.zona}, X (Timur) lalu Y (Utara).`;
    return '';
  };
  const simpan = async (lanjut) => {
    const m = periksa(); if (m) return setMsg(m);
    setSibuk(true); setMsg('');
    try {
      await api.simpanTitik(t.id, {
        jenis: t.jenis, status: f.status, akurasi: f.akurasi, pdop: angka(f.pdop),
        titik_batas: valid.map((p) => ({ nama: p.nama, x: p.x, y: p.y, solusi: p.solusi || f.akurasi, acuan: p.acuan })),
        batas_fisik: t.jenis === 'shift' ? f.batas_fisik || null : null,
        letak_adm: adm ? f.letak_adm || null : null, desa_lapangan: adm ? f.desa_lapangan || null : null, dikonfirmasi_aparat: adm ? !!f.aparat : null,
        catatan: f.catatan || null, durasi_detik: Math.floor((Date.now() - t0.current) / 1000), dimulai_pada: new Date(t0.current).toISOString(), foto: [],
      });
      selesai.current = true;
      onSelesai(t.id, lanjut);
    } catch (e) { setMsg(e.message); } finally { setSibuk(false); }
  };
  // "‹ Antrian" tanpa menyimpan: lepas status "Sedang dinilai" (tidak berpengaruh pada titik yang sudah dikonfirmasi).
  const lepasTitik = async () => {
    if (pemilik && bisaIsi && !selesai.current) { try { await api.batalTitik(t.id); } catch { /* galat batal tidak menghalangi kembali */ } }
  };
  const kembali = async () => { await lepasTitik(); onAntrian(); };
  // "Sebelumnya"/"Lewati": pindah tanpa menyimpan; titik ini dilepas (Sedang dinilai -> Belum) dan tetap bisa dikerjakan nanti.
  const keSebelumnya = async () => { if (sibuk) return; setSibuk(true); await lepasTitik(); onSebelumnya?.(); };
  const keLewati = async () => { if (sibuk) return; setSibuk(true); await lepasTitik(); onLewati?.(); };

  const hasilServer = tersimpan && t.hasil.pergeseran ? { dx: t.hasil.pergeseran.dx, dy: t.hasil.pergeseran.dy, besar: t.hasil.pergeseran.besar, azimut: 0, arah: '' } : null;
  const tampilV = v && valid.length >= MIN_TITIK_SHIFT ? v : hasilServer;
  const mLat = 1 / 110574, mLon = 1 / (111320 * Math.cos((t.lat * Math.PI) / 180)); // meter -> derajat (pratinjau peta)
  const keLatLon = (x, y) => [t.lat + (y - pusat.y) * mLat, t.lon + (x - pusat.x) * mLon];
  const ukur = pusat && !sebaran ? valid.map((p) => keLatLon(p.x, p.y)) : [];
  const pusatUkur = v && valid.length >= MIN_TITIK_SHIFT && !sebaran ? keLatLon(v.cx, v.cy) : null;
  const O = getConfig().ORTOFOTO;

  return (
    <div className="pk-grid">
      <div className="pk-card">
        <div className="pk-mapwrap">
        <MapContainer key={t.id} center={[t.lat, t.lon]} zoom={19} maxZoom={O.maxZoom} style={{ height: 'clamp(420px, calc(100vh - 280px), 720px)', background: '#d4d8de', borderRadius: 8 }}>
          {lay.ortofoto && <TileLayer url={ortoUrl(O.url, t.desa)} maxZoom={O.maxZoom} maxNativeZoom={O.maxNativeZoom} attribution={O.attribution} />}
          {lay.bidang && (t.geometry
            ? <GeoJSON data={t.geometry} style={{ color: '#dc2626', weight: 4, fill: false }} />
            : <CircleMarker center={[t.lat, t.lon]} radius={9} pathOptions={{ color: '#dc2626', weight: 3, fillOpacity: 0.15 }} />)}
          {lay.gnss && <>
          {ukur.length >= 3 && <Polygon positions={ukur} pathOptions={{ color: '#059669', dashArray: '5 4', fill: false }} />}
          {ukur.length > 0 && ukur.length < 3 && ukur.map((p, i) => <CircleMarker key={i} center={p} radius={4} pathOptions={{ color: '#059669' }} />)}
          {pusatUkur && <Polyline positions={[keLatLon(v.rx, v.ry), pusatUkur]} pathOptions={{ color: '#0f172a', weight: 2 }} />}
          {t.jenis === 'shift' && Object.entries(t.titik_acuan || {}).filter(([k]) => k !== 'centroid').map(([k, c]) => (
            <CircleMarker key={k} center={keLatLon(c.x, c.y)} radius={5} pathOptions={{ color: '#dc2626', weight: 2, fillOpacity: 1, fillColor: '#fff' }}><Tooltip permanent direction="top" offset={[0, -4]}>{k}</Tooltip></CircleMarker>
          ))}
          </>}
          <BatasAdministrasi desa={t.desa} aktif={lay.adm} />
        </MapContainer>
        <div className="pk-lay">
          <b>Layer</b>
          {[['ortofoto', 'Ortofoto'], ['bidang', 'Bidang KKP'], ['gnss', 'Titik GNSS & vektor'], ['adm', 'Batas Administrasi']].map(([k, l]) => (
            <label key={k}><input type="checkbox" checked={lay[k]} onChange={() => setLay((o) => ({ ...o, [k]: !o[k] }))} /> {l}</label>
          ))}
        </div>
        </div>
        <div className="pk-muted pk-mt">Merah: {t.geometry ? 'bidang di peta (KKP)' : 'lokasi bidang di peta (geometri tidak tersedia)'} · hijau putus-putus: bidang terukur GNSS · garis hitam: vektor pergeseran.</div>
      </div>
      <div className="pk-card">
        <div className="pk-row"><div><div className="pk-muted">{t.surveyor}</div><b className="pk-nib">NIB {t.nib}</b></div><span className="pk-sp" /><span className="pk-muted">Durasi</span><span className="pk-timer">{ro ? '–' : timer}</span></div>
        <div className="pk-muted">{tersimpan ? `Tanggal penilaian: ${tglWaktu(t.hasil.disimpan_pada)}` : `Tanggal mulai: ${tglWaktu(t.mulai_pada)}`}</div>
        <p><span className="pk-pill">Diperiksa: {t.jenis_label}</span> <span className="pk-muted">Kel. {t.desa}</span></p>
        {tersimpan && <div className="pk-note">Sudah dikonfirmasi{t.hasil.disimpan_pada ? ` pada ${new Date(t.hasil.disimpan_pada).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}` : ''} dan tidak dapat diubah.</div>}
        {!menilai && !tersimpan && <div className="pk-note">Mode lihat: hanya pemilik titik (atau admin) yang dapat mengisi konfirmasi titik ini.</div>}

        <h4>Titik batas terukur GNSS ({t.zona})</h4>
        {pusat && <div className="pk-muted">Pusat bidang di peta: X {pusat.x.toFixed(2)} · Y {pusat.y.toFixed(2)} (meter, X = Timur, Y = Utara).</div>}
        <table className="pk-t"><thead><tr><th>Titik</th><th className="n">X (Timur)</th><th className="n">Y (Utara)</th><th>Solusi</th>{t.jenis === 'shift' && <th>Acuan di peta</th>}{!ro && <th />}</tr></thead>
          <tbody>{f.titik.length ? f.titik.map((u, i) => (
            <tr key={i}>
              <td><input className="pk-in" style={{ width: 54, textAlign: 'left' }} aria-label={`Nama titik ${i + 1}`} value={u.nama} disabled={ro} onChange={(e) => ubahTitik(i, { nama: e.target.value })} /></td>
              <td className="n"><input className="pk-in" style={{ width: 104 }} inputMode="decimal" aria-label={`X titik ${i + 1}`} value={u.x} disabled={ro} onChange={(e) => ubahTitik(i, { x: e.target.value })} /></td>
              <td className="n"><input className="pk-in" style={{ width: 112 }} inputMode="decimal" aria-label={`Y titik ${i + 1}`} value={u.y} disabled={ro} onChange={(e) => ubahTitik(i, { y: e.target.value })} /></td>
              <td><select className="pk-sel" aria-label={`Solusi titik ${i + 1}`} value={u.solusi} disabled={ro} onChange={(e) => ubahTitik(i, { solusi: e.target.value })}>{Object.entries(AKURASI).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
              {t.jenis === 'shift' && <td><select className="pk-sel" aria-label={`Acuan titik ${i + 1}`} value={u.acuan || 'centroid'} disabled={ro} onChange={(e) => ubahTitik(i, { acuan: e.target.value })}>{Object.keys(t.titik_acuan || { centroid: 1 }).map((k) => <option key={k} value={k}>{ACUAN[k] || k}</option>)}</select></td>}
              {!ro && <td><button className="pk-link" aria-label={`Hapus titik ${i + 1}`} onClick={() => hapus(i)}>Hapus</button></td>}
            </tr>)) : <tr><td colSpan={6} className="pk-muted">Belum ada titik</td></tr>}</tbody></table>
        {!ro && <>
          <div className="pk-row pk-mt"><button className="pk-btn pk-flex1" onClick={tambah}>+ Tambah titik</button>
            <select className="pk-sel" aria-label="Solusi bawaan" value={f.akurasi} onChange={(e) => set({ akurasi: e.target.value })}>{Object.entries(AKURASI).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <span className="pk-muted">PDOP</span><input className="pk-in" inputMode="decimal" aria-label="PDOP" value={f.pdop} onChange={(e) => set({ pdop: e.target.value })} /></div>
          <details className="pk-mt"><summary className="pk-muted">Tempel dari perangkat GNSS</summary>
            <textarea rows={3} aria-label="Tempel titik" placeholder={'B1 312751.20 9236830.10 fix\nB2 312771.20 9236830.10\n(nama X Y [solusi] — satu titik per baris)'} value={tempel} onChange={(e) => setTempel(e.target.value)} />
            <button className="pk-btn pk-mt" onClick={impor}>Tambahkan ke tabel</button></details></>}
        {ro && t.hasil?.pdop != null && <div className="pk-muted pk-mt">PDOP {String(t.hasil.pdop).replace('.', ',')} · solusi bawaan {AKURASI[t.hasil.akurasi] || '–'}</div>}

        {t.jenis === 'shift' ? <>
          <h4>Vektor pergeseran</h4>
          <table className="pk-t"><tbody>
            <tr><td>ΔX / ΔY</td><td className="n">{tampilV ? `${f2(tampilV.dx)} / ${f2(tampilV.dy)} m` : '–'}</td></tr>
            <tr><td>Besar pergeseran</td><td className="n"><b>{tampilV ? `${f2(tampilV.besar)} m` : '–'}</b></td></tr>
            <tr><td>Arah (azimut)</td><td className="n">{tampilV && tampilV.arah ? `${tampilV.azimut.toFixed(0)}° (${tampilV.arah})` : '–'}</td></tr></tbody></table>
          {sebaran && <div className="pk-err">Berjarak {f2(sebaran)} m dari pusat peta (batas {t.maks_jarak_pusat_m} m). Periksa {t.zona} dan urutan X/Y.</div>}
          {!ro && valid.length > 0 && valid.length < MIN_TITIK_SHIFT && <div className="pk-muted">Isi minimal {MIN_TITIK_SHIFT} titik untuk menghitung pergeseran ({valid.length}/{MIN_TITIK_SHIFT}).</div>}
          <h4>Batas fisik di lapangan</h4>
          <select aria-label="Batas fisik" disabled={ro} value={f.batas_fisik} onChange={(e) => set({ batas_fisik: e.target.value })}><option value="">— pilih —</option>{BATAS_FISIK.map((o) => <option key={o}>{o}</option>)}</select>
        </> : <>
          <h4>Letak bidang terhadap batas administrasi</h4>
          <select aria-label="Letak bidang" disabled={ro} value={f.letak_adm} onChange={(e) => set({ letak_adm: e.target.value })}><option value="">— pilih —</option>{Object.entries(LETAK).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <div className="pk-row pk-mt"><span className="pk-muted">Desa/kel. menurut lapangan</span><input className="pk-in" style={{ width: 160, textAlign: 'left' }} aria-label="Desa menurut lapangan" disabled={ro} value={f.desa_lapangan} onChange={(e) => set({ desa_lapangan: e.target.value })} /></div>
          <label className="pk-block"><input type="checkbox" disabled={ro} checked={f.aparat} onChange={(e) => set({ aparat: e.target.checked })} /> Dikonfirmasi aparat desa/kelurahan</label>
        </>}

        <h4>Keputusan</h4>
        <div className="pk-dec">{Object.entries(STATUS).map(([k, l]) => <button key={k} disabled={ro} className={f.status === k ? 'on' : ''} onClick={() => set({ status: k })}>{l}</button>)}</div>
        <h4>Catatan</h4>
        <textarea rows={2} aria-label="Catatan" disabled={ro} placeholder="Catatan patok / sengketa (opsional)" value={f.catatan} onChange={(e) => set({ catatan: e.target.value })} />
        {!ro && <div className="pk-muted">Unggah foto belum tersedia pada versi ini.</div>}
        {msg && <div className="pk-err pk-mt">{msg}</div>}
        <div className="pk-row pk-actions"><button className="pk-btn" onClick={kembali}>‹ Antrian</button>
          <button className="pk-btn" disabled={!bisaSebelumnya || sibuk} title="Kembali ke titik sebelumnya (tanpa menyimpan)" onClick={keSebelumnya}>‹ Sebelumnya</button>
          <button className="pk-btn" disabled={!bisaLewati || sibuk} title="Lewati titik ini tanpa menyimpan; tetap berstatus Belum" onClick={keLewati}>Lewati ›</button><span className="pk-sp" />
          {bisaIsi && <><button className="pk-btn" disabled={sibuk} onClick={() => simpan(true)}>Simpan &amp; berikutnya</button><button className="pk-btn p" disabled={sibuk} onClick={() => simpan(false)}>Simpan &amp; kembali ke antrian</button></>}</div>
      </div>
    </div>
  );
}
export default KonfirmasiLapangan;