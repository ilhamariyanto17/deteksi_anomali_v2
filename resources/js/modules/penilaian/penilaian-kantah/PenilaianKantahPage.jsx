import React, { useState } from 'react';
import { usePenilaian, useTimer } from './usePenilaian.js';
import { OrtofotoMap } from './OrtofotoMap.jsx';
import { RekapKantah } from './RekapKantah.jsx';
import { PanelBidangTetangga, DaftarTemuan } from './TemuanTambahan.jsx';
import { api } from '../shared/api.js';
import { KonfigurasiSampelKantah } from './KonfigurasiSampelKantah.jsx';
import { Banner, Stepper, PENYEBAB } from '../shared/ui.jsx';
import '../shared/penilaian.css';
import { AntrianPenilaian } from '../shared/AntrianPenilaian.jsx';
import { PenangananBadge } from '../shared/PenangananBadge.jsx';
import { PILIHAN_PENILAI } from '../shared/penanganan.js';
import { stateKantah } from '../shared/stateKueri.js';
import { mmss, tglWaktu } from '../shared/waktu.js';
import { catatRiwayat, hitungNavigasi } from '../shared/navigasi.js';

export const KEPUTUSAN = { terkonfirmasi: 'Anomali terkonfirmasi', bukan: 'Bukan anomali', ragu_dokumen: 'Ragu – perlu dokumen', ragu_lapangan: 'Ragu – perlu lapangan' };
const LABEL_EVIDENCE = { luastertul_m2: 'LUASTERTUL (m²)', luaspeta_m2: 'LUASPETA (m²)', selisih_m2: 'Selisih (m²)', selisih_persen: 'Selisih (%)', luas_overlap_m2: 'Luas overlap (m²)', nib_bertampalan: 'NIB bertampalan', pergeseran_m: 'Pergeseran (m)', rotasi_derajat: 'Rotasi (°)', faktor_skala: 'Faktor skala' };


// tampilKlasifikasi: lencana klasifikasi penanganan tampil bila "Tampilkan klasifikasi" menyala (default menyala).
function FormPenilaian({ klaim, startedAt, onSimpan, onAntrian, onSebelumnya, onLewati, bisaSebelumnya = false, bisaLewati = false, bisaNilai = true, tampilKlasifikasi = false }) {
  const ps = klaim.penilaian_sendiri; // penilaian yang sudah tersimpan (hanya milik sendiri; keputusan orang lain tidak dikirim)
  const [f, setF] = useState(() => (ps
    ? { keputusan: ps.keputusan, penyebab: ps.penyebab || '', keyakinan: ps.keyakinan || 0, komentar: ps.komentar || '', penanganan_penilai: ps.penanganan_penilai || '' }
    : { keputusan: '', penyebab: '', keyakinan: 0, komentar: '', penanganan_penilai: '' }));
  const [msg, setMsg] = useState('');
  const [pindah, setPindah] = useState(false);
  const timer = useTimer(startedAt, klaim.id);
  const sudahDinilai = !!ps || klaim.status_antrian === 'selesai' || klaim.status_antrian === 'ragu';
  const waktuSelesai = ps?.disimpan_pada || klaim.selesai_pada;
  // "Sebelumnya"/"Lewati": pindah tanpa menyimpan; halaman melepas klaim ini (Sedang dinilai -> Belum) lalu membuka tujuan.
  const jalan = (fn) => async () => { if (pindah) return; setPindah(true); try { await fn(); } finally { setPindah(false); } };
  const submit = async (lanjut) => {
    if (!f.keputusan || !f.keyakinan) return setMsg('Pilih keputusan dan tingkat keyakinan.');
    try {
      await onSimpan({ ...f, penyebab: f.penyebab || null, penanganan_penilai: f.penanganan_penilai || null }, lanjut);
      setF({ keputusan: '', penyebab: '', keyakinan: 0, komentar: '', penanganan_penilai: '' }); setMsg('');
    } catch (e) { setMsg(e.message); } // mis. 409 "sudah dinilai", 422 validasi
  };
  return (
    <div className="pk-card">
      <div className="pk-row"><b className="pk-nib">NIB {klaim.nib}</b><span className="pk-sp" /><span className="pk-muted">Durasi</span><span className="pk-timer">{sudahDinilai ? mmss(ps?.durasi_detik ?? 0) : timer}</span></div>
      <div className="pk-muted">{sudahDinilai ? `Tanggal penilaian: ${tglWaktu(waktuSelesai)}` : `Tanggal mulai: ${tglWaktu(klaim.mulai_pada)}`}</div>
      <div className="pk-muted">Kel. {klaim.lokasi.desa}, Kec. {klaim.lokasi.kecamatan}, {klaim.lokasi.kabkota}</div>
      <p><span className="pk-pill">Dinilai: {klaim.jenis_label}</span>{tampilKlasifikasi && <><span> </span><PenangananBadge penanganan={klaim.penanganan} catatan={klaim.penanganan_catatan} /></>}{klaim.klaim_lain?.length ? <span className="pk-muted"> · klaim lain: {klaim.klaim_lain.join(', ')}</span> : null}</p>
      {tampilKlasifikasi && (
        <>
          <h4>Klasifikasi penanganan</h4>
          <select disabled={!bisaNilai} value={f.penanganan_penilai} onChange={(e) => setF({ ...f, penanganan_penilai: e.target.value })}>
            <option value="">— sesuai klasifikasi sistem —</option>
            {PILIHAN_PENILAI.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </>
      )}
      <h4>Bukti untuk jenis ini</h4>
      <table className="pk-t"><tbody>{Object.entries(klaim.evidence || {}).map(([k, v]) => <tr key={k}><td>{LABEL_EVIDENCE[k] || k.replace(/_/g, ' ')}</td><td><b>{String(v)}</b></td></tr>)}</tbody></table>
      <h4>Dokumen SU/GU</h4>
      <div className="pk-su">{klaim.su_url ? <a href={klaim.su_url} target="_blank" rel="noreferrer">Buka scan SU/GU</a> : 'Tidak tersedia'}</div>
      {sudahDinilai
        ? <div className="pk-note">Klaim ini sudah dinilai{waktuSelesai ? ` pada ${tglWaktu(waktuSelesai)}` : ''} dan tidak dapat diubah.</div>
        : !bisaNilai && <div className="pk-note">Mode lihat: {klaim.alasan_terkunci || 'klaim ini tidak dapat Anda kerjakan.'}</div>}
      <h4>Keputusan</h4>
      <div className="pk-dec">{Object.entries(KEPUTUSAN).map(([k, l]) => <button key={k} disabled={!bisaNilai} className={f.keputusan === k ? `on ${k}` : ''} onClick={() => setF({ ...f, keputusan: k })}>{l}</button>)}</div>
      {f.keputusan === 'ragu_lapangan' && <div className="pk-note">Klaim ditandai perlu lapangan; dapat diimpor (opsional) sebagai titik pada metode Hasil Survei Lapangan.</div>}
      <h4>Penyebab</h4>
      <select disabled={!bisaNilai} value={f.penyebab} onChange={(e) => setF({ ...f, penyebab: e.target.value })}><option value="">— pilih penyebab —</option>{PENYEBAB.map((p) => <option key={p}>{p}</option>)}</select>
      <h4>Tingkat keyakinan</h4>
      <div className="pk-dec three">{[1, 2, 3].map((n) => <button key={n} disabled={!bisaNilai} className={f.keyakinan === n ? 'on' : ''} onClick={() => setF({ ...f, keyakinan: n })}>{n} · {['Rendah', 'Sedang', 'Tinggi'][n - 1]}</button>)}</div>
      <h4>Komentar</h4>
      <textarea rows={2} disabled={!bisaNilai} value={f.komentar} onChange={(e) => setF({ ...f, komentar: e.target.value })} placeholder="Catatan untuk tim (opsional)" />
      <div className="pk-row pk-actions"><span className="pk-muted">{msg}</span><span className="pk-sp" /><button className="pk-btn" onClick={onAntrian}>‹ Antrian</button><button className="pk-btn" disabled={!bisaSebelumnya || pindah} title="Kembali ke klaim sebelumnya (tanpa menyimpan)" onClick={jalan(onSebelumnya)}>‹ Sebelumnya</button><button className="pk-btn" disabled={!bisaLewati || pindah} title="Lewati klaim ini tanpa menyimpan; tetap berstatus Belum" onClick={jalan(onLewati)}>Lewati ›</button>{bisaNilai && <><button className="pk-btn" onClick={() => submit(true)}>Simpan &amp; berikutnya</button><button className="pk-btn p" onClick={() => submit(false)}>Simpan &amp; kembali ke antrian</button></>}</div>
    </div>
  );
}

// Wizard: Pilih Metode (di dashboard) > Konfigurasi Sampel > Daftar Antrian > Proses Penilaian > Hasil
const JUDUL_LANGKAH = { konfigurasi: 'Konfigurasi Sampel', antrian: 'Daftar Antrian', proses: 'Proses Penilaian', hasil: 'Hasil' };
export const LANGKAH_KANTAH = ['konfigurasi', 'antrian', 'proses', 'hasil'];
export function PenilaianKantahPage({ role = 'admin', onGantiMetode, onUsulan, initialStep = 'konfigurasi', klaimId, onStepChange }) {
  const [step, setStepRaw] = useState(initialStep);
  // default menyala; bertahan antar-langkah; bertahan antar-langkah lewat stateKueri
  const [tampilKlasifikasi, setTampilKlasifikasiRaw] = useState(() => stateKantah.tampilKlasifikasi);
  const setTampilKlasifikasi = (v) => { stateKantah.tampilKlasifikasi = v; setTampilKlasifikasiRaw(v); };
  const P = usePenilaian(role);
  const [tab, setTab] = useState('penilaian');   // panel kanan: penilaian | tetangga | temuan
  const [terpilih, setTerpilih] = useState(null); // bidang tetangga yang diklik { nib, lat, lon }
  const [temuan, setTemuan] = useState(null);     // temuan tambahan pada klaim yang sedang dinilai
  const idKlaim = P.klaim?.id; // kode klaim yang sedang dinilai (beda dengan prop klaimId = id dari URL)
  const muatTemuan = React.useCallback(() => (idKlaim ? api.temuanTambahan({ klaim_asal_id: idKlaim }).then((r) => setTemuan(r.items)).catch(() => setTemuan([])) : undefined), [klaimId]);
  React.useEffect(() => { setTab('penilaian'); setTerpilih(null); setTemuan(null); muatTemuan(); }, [idKlaim, muatTemuan]);
  const setStep = (s, id) => { setStepRaw(s); onStepChange?.(s, id); };
  // Dengan router (onStepChange), pembukaan klaim dilakukan SATU kali oleh efek deep-link di bawah setelah URL
  // /klaim/:id berubah; membukanya di sini juga akan memanggil /mulai dua kali. Tanpa router, buka langsung.
  const riwayat = React.useRef([]); // klaim yang dibuka sebelumnya pada sesi ini (untuk "Sebelumnya")
  // opsi.lanjut = pindah dari layar proses (simpan riwayat); opsi.mundur = kembali; tanpa opsi = dibuka dari antrian (riwayat baru).
  const buka = (id, opsi = {}) => {
    if (!id) return;
    catatRiwayat(riwayat.current, { aktif: P.klaim?.id, id, ...opsi });
    if (onStepChange) setStep('proses', id); else P.open(id).then((ok) => ok && setStep('proses', id));
  };
  const { idSebelumnya, idLewati } = hitungNavigasi(P.items, P.klaim?.id, role, riwayat.current);
  const keSebelumnya = async () => { if (!idSebelumnya) return; await P.lepas(); buka(idSebelumnya, { mundur: riwayat.current.length > 0 && riwayat.current[riwayat.current.length - 1] === idSebelumnya }); };
  const keLewati = async () => { if (!idLewati) return; await P.lepas(); buka(idLewati, { lanjut: true }); };
  const keAntrian = async () => { await P.batal(); setStep('antrian'); }; // lepas status "Sedang dinilai" bila belum disimpan
  React.useEffect(() => { if (initialStep === 'proses' && klaimId) P.open(klaimId); }, [klaimId]); // /klaim/:id (deep link, dan pindah klaim lewat "Simpan & berikutnya")
  const jenisList = (P.progres?.per_jenis || []).map((j) => [j.jenis, j.jenis_label]);
  const penilaiList = (P.progres?.per_petugas || []).map((p) => p.nama);
  return (
    <div className="pk">
      {onGantiMetode && <button className="pk-back" onClick={onGantiMetode}>‹ Ganti metode validasi</button>}
      {onUsulan && <button className="pk-btn" style={{ float: 'right' }} onClick={onUsulan}>Usulan titik lapangan</button>}
      <header className="pk-head">
        <div className="pk-eyebrow">Validator Anomali Bidang</div>
        <h1>Penilaian Ahli Kantah – {JUDUL_LANGKAH[step]}</h1>
        <p className="pk-sub">Pegawai Kantah menilai tiap klaim anomali di atas ortofoto dan dokumen SU/GU.</p>
      </header>
      <Stepper steps={['Pilih Metode', 'Konfigurasi Sampel', 'Daftar Antrian', 'Proses Penilaian', 'Hasil']} current={LANGKAH_KANTAH.indexOf(step) + 1} onGo={(i) => (i === 0 ? onGantiMetode?.() : i === 3 ? buka(P.klaim?.id || P.nextId(), { lanjut: !!P.klaim }) : setStep(LANGKAH_KANTAH[i - 1]))} />
      <Banner />
      {P.error && <div className="pk-err">{P.error}</div>}
      {step === 'konfigurasi' && <KonfigurasiSampelKantah role={role} onKembali={onGantiMetode} onLanjut={() => { P.reload(); setStep('antrian'); }} />}
      {step === 'antrian' && !P.memuat && (P.batch
        ? <div className="pk-note pk-mb">Seed yang Anda kerjakan: <b>{P.batch.nama}</b> · seed {P.batch.seed}. Rekan satu Kantah dapat mengerjakan seed lain tanpa memengaruhi antrian Anda; ganti seed lewat langkah Konfigurasi Sampel.</div>
        : <div className="pk-note pk-mb">Anda belum memilih seed. Buka langkah <button className="pk-link" onClick={() => setStep('konfigurasi')}>Konfigurasi Sampel</button> untuk membuat seed baru atau memilih seed yang sudah ada.</div>)}
      {step === 'antrian' && <AntrianPenilaian judul="Daftar antrian penilaian" items={P.items}
        catatan="Urutan acak. Bidang kontrol (~10%) dan item penilaian ganda (~15%) tampil seperti klaim biasa — tidak ada penanda, dan skor model tidak ditampilkan. Kolom Penanganan menunjukkan klasifikasi usulan sistem (dapat disembunyikan lewat Tampilkan klasifikasi); belum kesepakatan ATR/BPN."
        jenisOptions={jenisList} desaOptions={P.opsi.desa} showPenangananFilter tampilKlasifikasi={tampilKlasifikasi} onTampilKlasifikasi={setTampilKlasifikasi} petugasLabel="Penilai" petugasOptions={penilaiList} filter={P.filter} onFilter={P.setFilter}
        progres={P.progres} memuat={P.memuat} bisaNilai={P.menilai} onOpen={(a) => buka(a.id)} onNext={async () => buka(P.nextId() || await P.nextFromApi())} />}
      {step === 'proses' && (P.klaim
        ? <div className="pk-grid"><div className="pk-card"><OrtofotoMap klaim={P.klaim} terpilih={terpilih} temuan={temuan} onPilihTetangga={(t) => { setTerpilih(t); setTab('tetangga'); }} /></div>
          <div>
            <div className="pk-tabs" role="tablist">{[['penilaian', 'Penilaian'], ['tetangga', 'Bidang tetangga'], ['temuan', `Temuan tambahan${temuan?.length ? ` (${temuan.length})` : ''}`]].map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
            <div style={{ display: tab === 'penilaian' ? 'block' : 'none' }}>
              <FormPenilaian key={P.klaim.id} klaim={P.klaim} startedAt={P.startedAt} onAntrian={keAntrian} bisaNilai={P.bisaIsi} tampilKlasifikasi={tampilKlasifikasi}
                onSebelumnya={keSebelumnya} onLewati={keLewati} bisaSebelumnya={!!idSebelumnya} bisaLewati={!!idLewati}
                onSimpan={async (f, lanjut) => { const aktif = P.klaim?.id; const id = await P.simpan(f); const n = lanjut && (P.nextId(id) || await P.nextFromApi(id)); if (n) { catatRiwayat(riwayat.current, { aktif, id: n, lanjut: true }); buka(n, { lanjut: true }); } else setStep('antrian'); }} />
            </div>
            {tab === 'tetangga' && <PanelBidangTetangga terpilih={terpilih} klaimId={idKlaim} bisaNilai={P.bisaIsi} onTersimpan={(t) => { muatTemuan(); setTerpilih(null); setTab('temuan'); }} />}
            {tab === 'temuan' && <DaftarTemuan items={temuan} bisaUsulkan={P.bisaIsi} onUsulkan={muatTemuan} />}
          </div></div>
        : <div className="pk-card">{P.error ? <>Klaim tidak dapat dibuka. <button className="pk-link" onClick={() => setStep('antrian')}>Kembali ke antrian</button></> : 'Memuat klaim…'}</div>)}
      {step === 'hasil' && <RekapKantah filter={P.filter} onFilter={P.setFilter} opsi={P.opsi} jenisOptions={jenisList} petugasOptions={penilaiList} />}
    </div>
  );
}
export default PenilaianKantahPage;