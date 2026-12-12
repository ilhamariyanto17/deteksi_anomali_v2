import React, { useEffect, useState } from 'react';
import { api, downloadBlob } from '../shared/api.js';
import { wilson, cohenKappa, rmseCe95, pct } from '../shared/metrics.js';

const f2 = (v) => v.toFixed(2).replace('.', ',');
// Langkah Hasil: tingkat konfirmasi lapangan per jenis (Shift, Di Luar ADM) + Wilson CI, RMSE/CE95 pergeseran, hasil letak ADM, cek silang opsional.
export function HasilLapangan() {
  const [r, setR] = useState(null); const [galat, setGalat] = useState(null);
  useEffect(() => { api.rekapLapangan().then(setR).catch((e) => setGalat(e.message)); }, []);
  // Nama berkas dari server (memuat id batch); galat ekspor ditampilkan, bukan ditelan.
  const ekspor = async (format) => { setGalat(null); try { const b = await api.ekspor(format, 'lapangan'); downloadBlob(b, b.namaBerkas || `survei_lapangan.${format}`); } catch (e) { setGalat(`Ekspor ${format.toUpperCase()} gagal: ${e.message}`); } };
  if (!r) return <div className="pk-card">{galat ? <span className="pk-err">{galat}</span> : 'Memuat…'}</div>;
  if (!r.batch_id) return <div className="pk-card">Belum ada batch survei lapangan. Admin perlu menyimpan konfigurasi sampel terlebih dahulu.</div>;
  // Angka dari server dipakai apa adanya.
  const rows = r.per_jenis.map((j) => ({ ...j, w: j.tingkat_konfirmasi !== undefined ? j.tingkat_konfirmasi : (j.terkonfirmasi + j.bukan ? wilson(j.terkonfirmasi, j.terkonfirmasi + j.bukan) : null) }));
  const S = r.pergeseran;
  const e = S.rmse_r != null ? { rmseX: S.rmse_x, rmseY: S.rmse_y, rmseR: S.rmse_r, ce95: S.ce95 } : S.dx.length ? rmseCe95(S.dx, S.dy) : null;
  const arah = (S.arah || []).filter((a) => a.jumlah > 0); const maks = Math.max(1, ...arah.map((a) => a.jumlah));
  const fnk = r.kontrol.fn_kontrol !== undefined ? r.kontrol.fn_kontrol : (r.kontrol.anomali + r.kontrol.bukan ? wilson(r.kontrol.anomali, r.kontrol.anomali + r.kontrol.bukan) : null);
  const surveyor = r.per_surveyor || []; const cepat = r.ditandai_cepat || [];
  const X = r.cek_silang_kantah?.matriks; const A = r.letak_adm || {};
  const P = (j, k) => (j.w ? pct(j.w[k]) : '–'); // tanpa penyebut (w = null): tidak ada angka, bukan 0% dan tidak crash
  const ada = rows.filter((j) => j.w); const CW = 560, X0 = 150, cx = (v) => X0 + v * (CW - X0 - 50);
  const kap = r.cek_silang_kantah?.kappa ?? (X ? cohenKappa(X) : null);
  return (
    <>
      {r.usulan_kantah?.n > 0 && <div className="pk-note pk-mb"><b>Titik dari usulan Kantah:</b> {r.usulan_kantah.selesai} dari {r.usulan_kantah.n} selesai (terkonfirmasi {r.usulan_kantah.terkonfirmasi}, bukan anomali {r.usulan_kantah.bukan}, tidak pasti {r.usulan_kantah.tidak_pasti}). Dilaporkan terpisah: bukan sampel acak, tidak masuk Wilson CI, CE95, maupun kappa.</div>}
      <div className="pk-row pk-mb"><span className="pk-muted">{r.selesai} dari {r.total_titik} titik selesai. Kontrol dipisahkan dari klaim hanya di halaman hasil (validator/admin).</span><span className="pk-sp" />
        <button className="pk-btn" onClick={() => ekspor('csv')}>Ekspor CSV</button><button className="pk-btn" onClick={() => ekspor('gpkg')}>Ekspor GeoPackage</button></div>
      {galat && <div className="pk-err pk-mb">{galat}</div>}
      <div className="pk-kpi">
        <div className="pk-card"><span className="pk-muted">Titik selesai</span><b>{r.selesai} / {r.total_titik}</b><span className="pk-muted">kontrol selesai {r.kontrol.n}; ternyata anomali (FN) {r.kontrol.anomali}{fnk ? ` · ${pct(fnk.p)}, Wilson ${pct(fnk.lo)} – ${pct(fnk.hi)}` : ''}</span></div>
        {rows.map((j) => <div key={j.jenis} className="pk-card"><span className="pk-muted">Konfirmasi lapangan – {j.jenis_label}</span><b>{P(j, 'p')}</b><span className="pk-muted">Wilson 95%: {P(j, 'lo')} – {P(j, 'hi')} · n={j.terkonfirmasi + j.bukan}</span></div>)}
        <div className="pk-card"><span className="pk-muted">CE95 pergeseran (Shift)</span><b>{e ? `${f2(e.ce95)} m` : '–'}</b><span className="pk-muted">RMSE r {e ? f2(e.rmseR) : '–'} m{S.median_besar != null ? ` · median ${f2(S.median_besar)} m` : ''}</span></div>
      </div>
      <div className="pk-row pk-top">
        <div className="pk-flex1">
          <div className="pk-card pk-mb"><b>Matriks status – Survei Lapangan</b>
            <p className="pk-muted">Tingkat konfirmasi lapangan = terkonfirmasi / (terkonfirmasi + bukan anomali). Titik "ragu – tidak dapat dipastikan" dikeluarkan dari penyebut.</p>
            <table className="pk-t"><thead><tr><th>Jenis</th><th className="n">Selesai</th><th className="n">Terkonfirmasi</th><th className="n">Bukan</th><th className="n">Ragu</th><th className="n">Tingkat konfirmasi</th><th className="n">Wilson 95% CI</th></tr></thead>
              <tbody>{rows.map((j) => <tr key={j.jenis}><td>{j.jenis_label}</td><td className="n">{j.selesai}</td><td className="n">{j.terkonfirmasi}</td><td className="n">{j.bukan}</td><td className="n">{j.tidak_pasti}</td><td className="n"><b>{P(j, 'p')}</b></td><td className="n">{P(j, 'lo')} – {P(j, 'hi')}</td></tr>)}</tbody></table>
            {ada.length > 0 && <svg viewBox={`0 0 ${CW} ${ada.length * 30 + 34}`} width="100%" fontSize="12" className="pk-mt">
              {[0, 0.5, 1].map((t) => <g key={t}><line x1={cx(t)} x2={cx(t)} y1="0" y2={ada.length * 30 + 6} stroke="#e2e8f0" /><text x={cx(t)} y={ada.length * 30 + 24} textAnchor="middle" fill="#64748b">{t * 100}%</text></g>)}
              {ada.map((j, i) => { const y = i * 30 + 6; return (
                <g key={j.jenis}><text x="0" y={y + 13} fill="#334155">{j.jenis_label}</text>
                  <rect x={cx(0)} y={y} width={cx(j.w.p) - cx(0)} height="16" rx="3" fill="#86d3b0" />
                  <line x1={cx(j.w.lo)} x2={cx(j.w.hi)} y1={y + 8} y2={y + 8} stroke="#047857" strokeWidth="1.5" />
                  <text x={cx(Math.max(j.w.hi, j.w.p)) + 6} y={y + 12} fill="#475569">{pct(j.w.p)}</text></g>); })}
            </svg>}</div>
          <div className="pk-card"><b>Hasil posisi Di Luar ADM</b>
            <table className="pk-t"><tbody><tr><td>Di desa/kel. lain</td><td className="n">{A.desa_lain}</td></tr><tr><td>Melintasi batas</td><td className="n">{A.melintasi}</td></tr><tr><td>Di dalam desa tercatat</td><td className="n">{A.di_dalam}</td></tr><tr><td className="pk-muted">Ragu – tidak dapat dipastikan</td><td className="n">{A.tidak_pasti}</td></tr></tbody></table></div>
        </div>
        <div className="pk-flex1">
          <div className="pk-card pk-mb"><b>Vektor pergeseran terukur (klaim Shift terkonfirmasi)</b><div className="pk-muted">Pusat bidang terukur GNSS − pusat bidang di peta, TM-3. n = {S.dx.length}</div>
            {e && <table className="pk-t"><tbody><tr><td>RMSE x / y</td><td className="n">{f2(e.rmseX)} / {f2(e.rmseY)} m</td></tr><tr><td>RMSE r</td><td className="n">{f2(e.rmseR)} m</td></tr><tr><td>CE95 = 1,7308 × RMSE r</td><td className="n"><b>{f2(e.ce95)} m</b></td></tr>{S.median_besar != null && <tr><td>Median besar pergeseran</td><td className="n">{f2(S.median_besar)} m</td></tr>}</tbody></table>}
            {arah.length > 0 && <><h4>Sebaran arah</h4><table className="pk-t"><tbody>{arah.map((a) => <tr key={a.arah}><td>{a.arah}</td><td style={{ width: '55%' }}><div style={{ height: 10, borderRadius: 3, background: '#86d3b0', width: `${(a.jumlah / maks) * 100}%` }} /></td><td className="n">{a.jumlah}</td></tr>)}</tbody></table></>}</div>
          <div className="pk-card pk-mb"><b>Per surveyor</b>
            <table className="pk-t"><thead><tr><th>Surveyor</th><th className="n">Selesai</th><th className="n">Terkonf.</th><th className="n">Bukan</th><th className="n">Ragu</th><th className="n">Rata-rata durasi</th><th className="n">&lt; 5 detik</th></tr></thead>
              <tbody>{surveyor.length ? surveyor.map((v) => <tr key={v.surveyor}><td>{v.surveyor}</td><td className="n">{v.selesai}</td><td className="n">{v.terkonfirmasi}</td><td className="n">{v.bukan}</td><td className="n">{v.tidak_pasti}</td><td className="n">{v.rata_durasi_detik == null ? '–' : `${v.rata_durasi_detik} dtk`}</td><td className="n">{v.ditandai_cepat ? <b>{v.ditandai_cepat}</b> : 0}</td></tr>) : <tr><td colSpan={7} className="pk-muted">Belum ada konfirmasi.</td></tr>}</tbody></table></div>
          {cepat.length > 0 && <div className="pk-card pk-mb"><b>Penanda durasi &lt; 5 detik</b> <span className="pk-muted">· untuk ditinjau, bukan bukti kesalahan</span>
            <table className="pk-t"><thead><tr><th>Titik</th><th>NIB</th><th>Jenis</th><th>Surveyor</th><th className="n">Durasi</th></tr></thead><tbody>{cepat.map((c) => <tr key={c.id}><td>{c.id}</td><td>{c.nib}</td><td>{c.jenis_label}</td><td>{c.surveyor}</td><td className="n">{c.durasi_detik} dtk</td></tr>)}</tbody></table></div>}
          {X && <div className="pk-card pk-opsional"><div className="pk-row"><b>Cek silang dengan Penilaian Ahli Kantah</b><span className="pk-sp" /><span className="pk-status">Opsional</span></div>
            <p className="pk-muted">Hanya untuk titik yang juga dinilai di metode Penilaian Ahli Kantah. Bukan bagian dari metrik utama.</p>
            <table className="pk-t"><thead><tr><th>Kantah \ Lapangan</th><th className="n">Terkonf.</th><th className="n">Bukan</th></tr></thead><tbody><tr><td>Terkonfirmasi</td><td className="n">{X[0]}</td><td className="n">{X[1]}</td></tr><tr><td>Bukan anomali</td><td className="n">{X[2]}</td><td className="n">{X[3]}</td></tr></tbody></table>
            <p className="pk-muted">Cohen's kappa {kap == null || !Number.isFinite(kap) ? '–' : f2(kap)} · n = {X.reduce((a, b) => a + b, 0)}</p></div>}
        </div>
      </div>
    </>
  );
}
export default HasilLapangan;