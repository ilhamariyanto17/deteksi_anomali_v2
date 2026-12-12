import React, { useEffect, useMemo, useState } from 'react';
import { api, downloadBlob } from '../shared/api.js';
import { wilson, pct } from '../shared/metrics.js';
import { TabelTemuanTambahan } from './TemuanTambahan.jsx';
import { OPSI_TINGKAT, LABEL_TINGKAT, URUTAN_TINGKAT } from '../shared/tingkat.js';
import { STATUS_ANTRIAN } from '../shared/AntrianPenilaian.jsx';

// Hasil (rekap) — v4: query bersama (jenis, tingkat, desa, status, penilai, keputusan) menghitung ulang tiga kartu ringkas
// dan lima tabel terpisah (per jenis, tingkat, desa, penilai, keputusan), masing-masing dapat diekspor sendiri.
// Tingkat konfirmasi ahli = terkonfirmasi / (terkonfirmasi + bukan); item ragu tidak masuk penyebut.
// Kendali mutu validator (kappa, bidang kontrol/FN, durasi < 5 detik) dipindah ke bagian terlipat di bawah,
// bukan tampilan utama.
const TABEL = [
  { id: 'jenis', judul: 'Ringkasan per jenis', ket: 'Jumlah, keputusan, dan tingkat konfirmasi ahli pada query aktif.' },
  { id: 'tingkat', judul: 'Per tingkat keparahan', ket: 'Pecahan menurut kelas usulan (berat, sedang, ringan, tidak terhitung, tidak diklasifikasi).' },
  { id: 'desa', judul: 'Per desa/kelurahan', ket: 'Sebaran klaim dan konfirmasi ahli menurut desa pada query aktif.' },
  { id: 'penilai', judul: 'Per penilai', ket: 'Beban dan konfirmasi per penilai pada query aktif.' },
  { id: 'keputusan', judul: 'Per keputusan', ket: 'Matriks keputusan Kantah, dengan pecahan tingkat di kolom tambahan.' },
];
const KEPUTUSAN_OPSI = [['terkonfirmasi', 'Terkonfirmasi'], ['bukan', 'Bukan anomali'], ['ragu_dokumen', 'Ragu dokumen'], ['ragu_lapangan', 'Ragu lapangan']];
const FILTER_KOSONG = { jenis: '', tingkat: '', desa: '', status: '', petugas: '', keputusan: '' };
const n0 = (v) => v || 0;

function Konfirmasi({ x }) {
  const n = n0(x.terkonfirmasi) + n0(x.bukan);
  if (!n) return '—';
  const w = wilson(x.terkonfirmasi, n);
  return `${pct(w.p)} (${pct(w.lo)} – ${pct(w.hi)})`;
}

function TabelPecah({ id, items }) {
  if (!items?.length) return <p className="pk-muted">Tidak ada baris untuk query ini.</p>;
  if (id === 'keputusan') {
    return (
      <table className="pk-t">
        <thead><tr><th>Keputusan</th><th className="n">Jumlah</th>{URUTAN_TINGKAT.map((k) => <th key={k} className="n">{LABEL_TINGKAT[k]}</th>)}</tr></thead>
        <tbody>{items.map((r) => (
          <tr key={r.keputusan}><td>{r.label}</td><td className="n">{n0(r.jumlah)}</td>{URUTAN_TINGKAT.map((k) => <td key={k} className="n">{n0(r.per_tingkat?.[k]?.jumlah)}</td>)}</tr>
        ))}</tbody>
      </table>
    );
  }
  const kunci = id; // jenis | tingkat | desa | penilai
  return (
    <table className="pk-t">
      <thead><tr>
        <th>{{ jenis: 'Jenis anomali', tingkat: 'Tingkat', desa: 'Desa/Kel.', penilai: 'Penilai' }[id]}</th>
        <th className="n">Jumlah</th><th className="n">Dinilai</th><th className="n">Terkonfirmasi</th><th className="n">Bukan</th>
        <th className="n">Ragu dok.</th><th className="n">Ragu lap.</th><th className="n">Belum</th><th className="n">Tingkat konfirmasi ahli</th>
      </tr></thead>
      <tbody>{items.map((r) => (
        <tr key={r[kunci]}><td>{r.label}</td><td className="n">{n0(r.jumlah)}</td><td className="n">{n0(r.dinilai)}</td>
          <td className="n">{n0(r.terkonfirmasi)}</td><td className="n">{n0(r.bukan)}</td><td className="n">{n0(r.ragu_dokumen)}</td>
          <td className="n">{n0(r.ragu_lapangan)}</td><td className="n">{n0(r.belum)}</td><td className="n"><Konfirmasi x={r} /></td></tr>
      ))}</tbody>
    </table>
  );
}

function csvPecah(id, items) {
  const tk = URUTAN_TINGKAT;
  const cols = id === 'keputusan' ? ['label', 'jumlah', ...tk] : ['label', 'jumlah', 'dinilai', 'terkonfirmasi', 'bukan', 'ragu_dokumen', 'ragu_lapangan', 'belum'];
  const sel = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const nilai = (r, c) => (c === 'label' ? r.label : tk.includes(c) ? n0(r.per_tingkat?.[c]?.jumlah) : n0(r[c]));
  const judul = (c) => (tk.includes(c) ? LABEL_TINGKAT[c] : c);
  return [cols.map(judul).map(sel).join(','), ...items.map((r) => cols.map((c) => sel(nilai(r, c))).join(','))].join('\n');
}

export function RekapKantah({ filter: filterProp, onFilter, opsi = {}, jenisOptions = [], petugasOptions = [] }) {
  // Dipakai tanpa query dari induk pun tetap berfungsi (state lokal).
  const [lokal, setLokal] = useState(FILTER_KOSONG);
  const filter = filterProp || lokal;
  const setFilter = onFilter || setLokal;
  const [r, setR] = useState(null);
  const [galat, setGalat] = useState(null);
  const [lihat, setLihat] = useState({ jenis: true, tingkat: true, desa: true, penilai: true, keputusan: true });
  useEffect(() => {
    let batal = false;
    setGalat(null);
    api.rekap({ jenis: filter.jenis, tingkat: filter.tingkat, desa: filter.desa, status: filter.status, keputusan: filter.keputusan, penilai: filter.petugas })
      .then((x) => { if (!batal) setR(x); }).catch((e) => { if (!batal) setGalat(e.message); });
    return () => { batal = true; };
  }, [filter.jenis, filter.tingkat, filter.desa, filter.status, filter.keputusan, filter.petugas]); // eslint-disable-line
  const set = (k) => (e) => setFilter({ ...filter, [k]: e.target.value });
  const chips = useMemo(() => {
    const out = [];
    if (filter.jenis) out.push(['jenis', jenisOptions.find((j) => j[0] === filter.jenis)?.[1] || filter.jenis]);
    if (filter.tingkat) out.push(['tingkat', OPSI_TINGKAT.find((t) => t[0] === filter.tingkat)?.[1] || filter.tingkat]);
    if (filter.desa) out.push(['desa', filter.desa]);
    if (filter.status) out.push(['status', STATUS_ANTRIAN[filter.status] || filter.status]);
    if (filter.petugas) out.push(['penilai', filter.petugas]);
    if (filter.keputusan) out.push(['keputusan', KEPUTUSAN_OPSI.find((k) => k[0] === filter.keputusan)?.[1] || filter.keputusan]);
    return out;
  }, [filter, jenisOptions]);
  if (!r) return <div className="pk-card">{galat ? <span className="pk-err">{galat}</span> : 'Memuat…'}</div>;
  if (!r.batch_id) return <div className="pk-card">Belum ada batch penilaian. Admin perlu menyimpan konfigurasi sampel terlebih dahulu.</div>;
  // Angka dari server (Wilson, FN kontrol) dipakai apa adanya.
  const rows = r.per_jenis.map((j) => ({ ...j, w: j.tingkat_konfirmasi !== undefined ? j.tingkat_konfirmasi : (j.terkonfirmasi + j.bukan ? wilson(j.terkonfirmasi, j.terkonfirmasi + j.bukan) : null) }));
  const fn = (j) => (j.fn_kontrol !== undefined ? j.fn_kontrol : j.kontrol_n ? wilson(j.kontrol_anomali, j.kontrol_n) : null);
  const R = r.ringkasan; const penilai = r.per_penilai || []; const cepat = r.ditandai_cepat || [];
  const nama = (fmt) => `penilaian_kantah.${fmt}`;
  const unduh = async (fmt) => { setGalat(null); try { const b = await api.ekspor(fmt); downloadBlob(b, b.namaBerkas || nama(fmt)); } catch (e) { setGalat(`Ekspor ${fmt.toUpperCase()} gagal: ${e.message}`); } };
  const W = 860, x0 = 220, sc = (v) => x0 + v * (W - x0 - 60);
  const ada = rows.filter((j) => j.w);
  const sampelTotal = rows.reduce((a, j) => a + (j.sampel || 0), 0);
  const sumT = rows.reduce((a, j) => a + j.terkonfirmasi, 0); const sumB = rows.reduce((a, j) => a + j.bukan, 0);
  const gab = sumT + sumB ? wilson(sumT, sumT + sumB) : null;
  const raguLap = rows.reduce((a, j) => a + j.ragu_lapangan, 0);
  const kpi = r.kpi;
  const wk = kpi && kpi.terkonfirmasi + kpi.bukan ? wilson(kpi.terkonfirmasi, kpi.terkonfirmasi + kpi.bukan) : null;
  return (
    <>
      <div className="pk-card pk-mb">
        <div className="pk-row" style={{ flexWrap: 'wrap' }}>
          <b>Hasil penilaian Kantah</b><span className="pk-sp" />
          <label className="pk-fl">Jenis<select className="pk-sel" value={filter.jenis || ''} onChange={set('jenis')}><option value="">Semua</option>{jenisOptions.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="pk-fl">Tingkat<select className="pk-sel" value={filter.tingkat || ''} onChange={set('tingkat')}><option value="">Semua</option>{OPSI_TINGKAT.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="pk-fl">Desa/Kel.<select className="pk-sel" value={filter.desa || ''} onChange={set('desa')}><option value="">Semua</option>{(opsi.desa || []).map((d) => <option key={d} value={d}>{d}</option>)}</select></label>
          <label className="pk-fl">Status<select className="pk-sel" value={filter.status || ''} onChange={set('status')}><option value="">Semua</option>{Object.entries(STATUS_ANTRIAN).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          {petugasOptions.length > 0 && <label className="pk-fl">Penilai<select className="pk-sel" value={filter.petugas || ''} onChange={set('petugas')}><option value="">Semua</option>{petugasOptions.map((p) => <option key={p}>{p}</option>)}</select></label>}
          <label className="pk-fl">Keputusan<select className="pk-sel" value={filter.keputusan || ''} onChange={set('keputusan')}><option value="">Semua</option>{KEPUTUSAN_OPSI.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <button className="pk-btn" onClick={() => setFilter(FILTER_KOSONG)}>Reset query</button>
          <button className="pk-btn" onClick={() => unduh('csv')}>Ekspor CSV</button>
          <button className="pk-btn" onClick={() => unduh('gpkg')}>Ekspor GeoPackage</button>
        </div>
        <div className="pk-mt">{chips.length ? chips.map(([k, v]) => <span key={k} className="pk-chip">{v}</span>) : <span className="pk-muted">Query: semua klaim.</span>}</div>
        <p className="pk-muted">Tingkat konfirmasi ahli = terkonfirmasi / (terkonfirmasi + bukan anomali); item ragu tidak masuk penyebut. Bukan akurasi. Ambang tingkat adalah usulan, belum kesepakatan ATR/BPN. Bidang kontrol tidak ikut dihitung; item ganda dihitung satu kali.</p>
      </div>
      {galat && <div className="pk-err pk-mb">{galat}</div>}
      {kpi && <div className="pk-kpi3">
        <div className="pk-card"><span className="pk-muted">Klaim pada query</span><b>{kpi.jumlah}</b><span className="pk-muted">{kpi.dinilai} dinilai · {kpi.belum} belum diisi</span></div>
        <div className="pk-card"><span className="pk-muted">Tingkat konfirmasi ahli</span><b>{wk ? pct(wk.p) : '—'}</b><span className="pk-muted">{wk ? `Wilson 95%: ${pct(wk.lo)} – ${pct(wk.hi)} · penyebut ${kpi.terkonfirmasi + kpi.bukan}` : 'Penyebut 0'}</span></div>
        <div className="pk-card"><span className="pk-muted">Ragu dan tertahan</span><b>{n0(kpi.ragu_dokumen) + n0(kpi.ragu_lapangan)}</b><span className="pk-muted">{kpi.ragu_dokumen} dok. · {kpi.ragu_lapangan} lap. · {kpi.tertahan} tertahan</span></div>
      </div>}
      <div className="pk-card pk-mb">
        <b>Tabel</b>
        <div className="pk-tablesel">{TABEL.map((t) => <label key={t.id}><input type="checkbox" checked={!!lihat[t.id]} onChange={(e) => setLihat({ ...lihat, [t.id]: e.target.checked })} />{t.judul}</label>)}</div>
      </div>
      {TABEL.filter((t) => lihat[t.id]).map((t) => {
        const items = r.pecahan?.[t.id] || [];
        return (
          <div className="pk-card pk-rekap-card" key={t.id}>
            <div className="pk-row"><b>{t.judul}</b><span className="pk-sp" />
              <button className="pk-btn" disabled={!items.length} onClick={() => downloadBlob(new Blob([csvPecah(t.id, items)], { type: 'text/csv' }), `rekap_${t.id}.csv`)}>Ekspor CSV</button></div>
            <p className="pk-muted">{t.ket}</p>
            <TabelPecah id={t.id} items={items} />
          </div>
        );
      })}
      <details className="pk-card pk-det">
        <summary>Kendali mutu validator (seluruh batch, tidak mengikuti query)</summary>
        <p className="pk-muted">Kappa antar-penilai, bidang kontrol (indikasi false negative model), dan penanda durasi &lt; 5 detik. Tidak ditampilkan di tampilan utama.</p>
      {R && <div className="pk-kpi">
        <div className="pk-card"><span className="pk-muted">Klaim dinilai</span><b>{R.klaim_dinilai}</b><span className="pk-muted">dari {sampelTotal} di antrian · pasangan ganda {R.pasangan_ganda}</span></div>
        <div className="pk-card"><span className="pk-muted">Tingkat konfirmasi ahli (gabungan)</span><b>{gab ? pct(gab.p) : '–'}</b><span className="pk-muted">{gab ? `Wilson 95%: ${pct(gab.lo)} – ${pct(gab.hi)}` : 'Belum ada penilaian pasti'}</span></div>
        <div className="pk-card"><span className="pk-muted">Ditandai perlu lapangan</span><b>{raguLap}</b><span className="pk-muted">klaim "ragu – perlu lapangan" (sumber opsional Survei Lapangan)</span></div>
        <div className="pk-card"><span className="pk-muted">Bidang kontrol dinilai anomali</span><b>{R.kontrol_anomali}/{R.kontrol_dinilai}</b><span className="pk-muted">indikasi false negative model{R.fn_kontrol ? ` (${pct(R.fn_kontrol.p)})` : ''}</span></div>
      </div>}
      <div className="pk-card pk-mb">
        <b>Matriks status – Penilaian Ahli Kantah</b>
        <p className="pk-muted">Tingkat konfirmasi ahli = terkonfirmasi / (terkonfirmasi + bukan anomali); item ragu tidak masuk penyebut. Bukan akurasi. Jenis tanpa penilaian ditampilkan "–", bukan 0%.</p>
        <table className="pk-t"><thead><tr><th>Jenis anomali</th><th className="n">Dinilai</th><th className="n">Terkonfirmasi</th><th className="n">Bukan</th><th className="n">Ragu dok.</th><th className="n">Ragu lap.</th><th className="n">Tingkat konfirmasi ahli</th><th className="n">Wilson 95% CI</th><th className="n">Kappa (n)</th><th className="n">FN kontrol</th></tr></thead>
          <tbody>{rows.map((j) => { const f = fn(j); return <tr key={j.jenis}><td>{j.jenis_label}</td><td className="n">{j.dinilai}</td><td className="n">{j.terkonfirmasi}</td><td className="n">{j.bukan}</td><td className="n">{j.ragu_dokumen}</td><td className="n">{j.ragu_lapangan}</td><td className="n"><b>{j.w ? pct(j.w.p) : '–'}</b></td><td className="n">{j.w ? `${pct(j.w.lo)} – ${pct(j.w.hi)}` : '–'}</td><td className="n">{j.kappa == null ? '–' : String(Math.round(j.kappa * 100) / 100).replace('.', ',')} ({j.n_ganda})</td><td className="n">{j.kontrol_anomali}/{j.kontrol_n}{f ? ` (${pct(f.lo)} – ${pct(f.hi)})` : ''}</td></tr>; })}</tbody></table>
      </div>
      <div className="pk-row pk-top pk-mb">
        <div className="pk-card pk-flex1"><b>Per penilai</b>
          <table className="pk-t"><thead><tr><th>Penilai</th><th className="n">Dinilai</th><th className="n">Terkonf.</th><th className="n">Bukan</th><th className="n">Ragu</th><th className="n">Rata-rata durasi</th><th className="n">&lt; 5 detik</th></tr></thead>
            <tbody>{penilai.length ? penilai.map((p) => <tr key={p.penilai}><td>{p.penilai}</td><td className="n">{p.dinilai}</td><td className="n">{p.terkonfirmasi}</td><td className="n">{p.bukan}</td><td className="n">{p.ragu}</td><td className="n">{p.rata_durasi_detik == null ? '–' : `${p.rata_durasi_detik} dtk`}</td><td className="n">{p.ditandai_cepat ? <b>{p.ditandai_cepat}</b> : 0}</td></tr>) : <tr><td colSpan={7} className="pk-muted">Belum ada penilaian.</td></tr>}</tbody></table></div>
        <div className="pk-card pk-flex1"><b>Penanda durasi &lt; 5 detik</b>
          <p className="pk-muted">Penilaian yang disimpan kurang dari 5 detik. Ini penanda untuk ditinjau, bukan bukti kesalahan.</p>
          <table className="pk-t"><thead><tr><th>Klaim</th><th>NIB</th><th>Jenis</th><th>Penilai</th><th className="n">Durasi</th></tr></thead>
            <tbody>{cepat.length ? cepat.map((c) => <tr key={c.id}><td>{c.id}</td><td>{c.nib}</td><td>{c.jenis_label}</td><td>{c.penilai}</td><td className="n">{c.durasi_detik} dtk</td></tr>) : <tr><td colSpan={5} className="pk-muted">Tidak ada.</td></tr>}</tbody></table></div>
      </div>
      <div className="pk-card"><b>Tingkat konfirmasi ahli per jenis</b> <span className="pk-muted">· garis = Wilson 95% CI</span>
        <svg width={W} height={ada.length * 30 + 40} fontSize="12">
          {[0, 0.25, 0.5, 0.75, 1].map((t) => <g key={t}><line x1={sc(t)} x2={sc(t)} y1="0" y2={ada.length * 30 + 8} stroke="#e2e8f0" /><text x={sc(t)} y={ada.length * 30 + 26} textAnchor="middle" fill="#64748b">{t * 100}%</text></g>)}
          {ada.map((j, i) => { const y = i * 30 + 6; return (
            <g key={j.jenis}><text x="0" y={y + 13} fill="#334155">{j.jenis_label}</text>
              <rect x={x0} y={y} width={sc(j.w.p) - x0} height="16" rx="3" fill="#93b4f5" />
              <line x1={sc(j.w.lo)} x2={sc(j.w.hi)} y1={y + 8} y2={y + 8} stroke="#1e3a8a" strokeWidth="1.5" />
              <line x1={sc(j.w.lo)} x2={sc(j.w.lo)} y1={y + 4} y2={y + 12} stroke="#1e3a8a" strokeWidth="1.5" />
              <line x1={sc(j.w.hi)} x2={sc(j.w.hi)} y1={y + 4} y2={y + 12} stroke="#1e3a8a" strokeWidth="1.5" />
              <text x={sc(j.w.hi) + 6} y={y + 12} fill="#475569">{pct(j.w.p)}</text></g>); })}
        </svg></div>
      </details>
      <TabelTemuanTambahan />
    </>
  );
}
export default RekapKantah;