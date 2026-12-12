import React, { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

const tgl = (iso) => (iso ? new Date(iso).toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '–');
// Tidak ada seed "aktif" bersama: tiap pengguna memilih seed yang ia kerjakan. Status yang tampil = progres isi seed.
const PROGRES = { draft: 'Draf', belum: 'Belum dikerjakan', berjalan: 'Sedang dikerjakan', selesai: 'Selesai' };
const PER_HALAMAN = 25;
const SARINGAN_KOSONG = { q: '', jenis: '', desa: '' };

// Seed/Job tersimpan (spesifikasi v0.5, A.7): daftar dengan progres, lihat data (isi seed berhalaman + konfigurasi),
// kerjakan seed (dipilih untuk pengguna ini lalu ke antrian), duplikasi menjadi draf, dan hapus. Hanya dipakai validator &
// admin. Seed milik Kantah terlihat oleh semua validator Kantah itu dan dipilih PER PENGGUNA: memilih seed tidak
// menonaktifkan seed lain dan tidak mengubah seed yang sedang dikerjakan rekan. Draf diisi sampelnya lewat form
// konfigurasi di atas (onGunakanDraf memuat konfigurasinya ke form; menyimpan memakai draft_id). `onLanjut` (opsional)
// membawa pengguna ke antrian setelah seed dipilih.
export function SeedTersimpan({ metode, onGunakanDraf, onBerubah, onDihapus, onLanjut }) {
  const [daftar, setDaftar] = useState(null);
  const [pratinjau, setPratinjau] = useState(null);
  const [data, setData] = useState(null);          // isi seed (halaman aktif) untuk pratinjau
  const [saring, setSaring] = useState(SARINGAN_KOSONG); // saringan yang sudah diterapkan
  const [cari, setCari] = useState('');            // isi kolom NIB sebelum diterapkan (Enter / Cari)
  const [halaman, setHalaman] = useState(1);
  const [memuatData, setMemuatData] = useState(false);
  const [galat, setGalat] = useState(null);
  const [info, setInfo] = useState(null);
  const [sibuk, setSibuk] = useState(false);

  const muatDaftar = useCallback(() => api.daftarSeed(metode).then((r) => setDaftar(r.seed)).catch((e) => setGalat(e.message)), [metode]);
  useEffect(() => { muatDaftar(); }, [muatDaftar]);

  // Isi seed untuk panel "Lihat data": dimuat ulang saat seed, halaman, atau saringan berganti.
  const idPratinjau = pratinjau?.id;
  useEffect(() => {
    if (!idPratinjau) { setData(null); return undefined; }
    let batal = false;
    setMemuatData(true);
    api.dataSeed(idPratinjau, { halaman, per: PER_HALAMAN, ...saring })
      .then((d) => { if (!batal) setData(d); })
      .catch((e) => { if (!batal) setGalat(e.message); })
      .finally(() => { if (!batal) setMemuatData(false); });
    return () => { batal = true; };
  }, [idPratinjau, halaman, saring]);

  const jalan = async (fn, sukses) => {
    setSibuk(true); setGalat(null); setInfo(null);
    try { await sukses(await fn()); } catch (e) { setGalat(e.message); } finally { setSibuk(false); }
  };
  const tutup = () => { setPratinjau(null); setData(null); setSaring(SARINGAN_KOSONG); setCari(''); setHalaman(1); };
  const lihat = (id) => jalan(() => api.detailSeed(id), (p) => { setSaring(SARINGAN_KOSONG); setCari(''); setHalaman(1); setData(null); setPratinjau(p); });
  const terapkan = (s) => { setSaring(s); setHalaman(1); };

  // Pilih `s` sebagai seed yang dikerjakan pengguna ini. Hanya pilihan pengguna ini yang berubah (seed lain dan pilihan
  // rekan tidak tersentuh), jadi tidak perlu konfirmasi. `kePenilaian` = setelah itu langsung ke antrian.
  const pilih = (s, kePenilaian = false) => jalan(() => api.muatSeed(s.id), async () => {
    tutup(); setInfo(`Anda sekarang mengerjakan seed ${s.nama}.`); await muatDaftar(); onBerubah?.();
    if (kePenilaian) onLanjut?.();
  });
  // "Kerjakan": seed yang sudah dipilih langsung ke antrian; seed lain dipilih dulu.
  const kerjakan = (s) => (s.dipilih ? onLanjut?.() : pilih(s, true));
  const duplikasi = (id) => jalan(() => api.duplikasiSeed(id), async (d) => { setInfo(`Draf "${d.nama}" dibuat dari ${id}. Klik "Gunakan konfigurasi" untuk mengubah dan menyimpannya.`); await muatDaftar(); });
  const hapus = (s) => {
    const dibuka = s.sudah_dikerjakan > 0 ? `\n${s.sudah_dikerjakan} item yang pernah dibuka (belum disimpan hasilnya) ikut dihapus.` : '';
    if (!window.confirm(`Hapus seed "${s.nama}"?\nSampel dan konfigurasinya akan dihapus permanen dan tidak dapat dibatalkan.${dibuka}`)) return undefined;
    return jalan(() => api.hapusSeed(s.id), async () => { if (pratinjau?.id === s.id) tutup(); setInfo(`Seed ${s.nama} dihapus.`); await muatDaftar(); onDihapus?.(s.id); });
  };
  // Dapat dihapus selama belum ada hasil tersimpan (item selesai/ragu) dan tidak sedang dikerjakan rekan; item yang hanya dibuka boleh.
  const dapatDihapus = (s) => !(s.sudah_dinilai > 0) && !(s.dipakai_lain > 0);
  const alasan = (s) => (s.dipakai_lain > 0 ? `Seed sedang dikerjakan ${s.dipakai_lain} pengguna lain, tidak dapat dihapus` : s.sudah_dinilai > 0 ? `Seed sudah memiliki ${s.sudah_dinilai} item dinilai, tidak dapat dihapus` : 'Hapus seed');
  const gunakan = (id) => jalan(() => api.detailSeed(id), (d) => onGunakanDraf?.(d));

  const maks = data?.halaman_maks || 1;

  return (
    <div>
      <div className="pk-row"><b>Seed/Job tersimpan</b><span className="pk-sp" /><span className="pk-muted">Pilih seed yang ingin Anda kerjakan; rekan satu Kantah bebas memilih seed lain. "Kerjakan" membuka antrian seed itu; "Lihat data" menampilkan isinya.</span></div>
      {info && <div className="pk-note">{info}</div>}
      {galat && <div className="pk-err">{galat}</div>}
      {!daftar ? <div className="pk-muted">Memuat…</div> : daftar.length === 0 ? <div className="pk-muted">Belum ada seed. Buat sampel di form atas.</div> : (
        <table className="pk-t"><thead><tr><th>Nama</th><th>Seed</th><th>Tanggal</th><th>Pembuat</th><th className="n">Jumlah sampel</th><th className="n">Dikerjakan</th><th>Status</th><th /></tr></thead>
          <tbody>{daftar.map((s) => (
            <tr key={s.id}><td>{s.nama}{s.dipilih && <> <span className="pk-badge dipilih">Sedang Anda kerjakan</span></>}{s.dipakai_lain > 0 && <span className="pk-muted"> · {s.dipakai_lain} rekan lain mengerjakan</span>}</td><td>{s.seed}</td><td>{tgl(s.tanggal)}</td><td>{s.pembuat || '–'}</td>
              <td className="n">{s.jumlah_sampel}</td>
              <td className="n" title={`${s.sudah_dinilai || 0} selesai/ragu, ${s.sudah_dikerjakan || 0} sudah dibuka`}>{s.status === 'draft' ? '–' : `${s.sudah_dinilai || 0} / ${s.jumlah_sampel}`}</td>
              <td><span className={`pk-badge ${s.progres}`}>{PROGRES[s.progres] || s.progres}</span></td>
              <td className="pk-aksi"><div className="pk-aksi-wrap">
                {s.status === 'draft'
                  ? <button type="button" className="pk-btn sm" disabled={sibuk} onClick={() => gunakan(s.id)}>Gunakan konfigurasi</button>
                  : <button type="button" className="pk-btn sm p" disabled={sibuk || (s.dipilih && !onLanjut)} title={onLanjut ? undefined : 'Halaman ini tidak menyediakan langkah lanjut'} onClick={() => kerjakan(s)}>{s.dipilih ? 'Lanjutkan' : 'Kerjakan'}</button>}
                <button type="button" className="pk-btn sm" disabled={sibuk} onClick={() => lihat(s.id)}>Lihat data</button>
                <button type="button" className="pk-btn sm" disabled={sibuk} onClick={() => duplikasi(s.id)}>Duplikasi</button>
                <span title={alasan(s)}><button type="button" className="pk-btn sm" disabled={sibuk || !dapatDihapus(s)} onClick={() => hapus(s)}>Hapus</button></span></div></td></tr>))}</tbody></table>
      )}
      {pratinjau && (
        <div className="pk-note" style={{ marginTop: 12 }}>
          <div className="pk-row"><b>{pratinjau.nama}</b><span className="pk-muted"> · seed {pratinjau.seed} · {PROGRES[pratinjau.progres]} · {pratinjau.jumlah_sampel} sampel · {pratinjau.sudah_dinilai || 0} dinilai</span><span className="pk-sp" /><button className="pk-btn" onClick={tutup}>Tutup</button></div>
          <div>Target: {Object.entries(pratinjau.konfigurasi.target || {}).map(([j, n]) => `${j} ${n}`).join(', ') || '–'}
            {pratinjau.konfigurasi.proporsi_kontrol != null && <> · kontrol {Math.round(pratinjau.konfigurasi.proporsi_kontrol * 100)}%</>}
            {pratinjau.konfigurasi.proporsi_ganda != null && <> · ganda {Math.round(pratinjau.konfigurasi.proporsi_ganda * 100)}%</>}
            {pratinjau.konfigurasi.jumlah_kontrol != null && <> · kontrol {pratinjau.konfigurasi.jumlah_kontrol} titik</>}
            {pratinjau.konfigurasi.impor_ragu_kantah ? ' · impor klaim "Ragu" dari Kantah' : ''}</div>

          <form className="pk-row pk-mt" onSubmit={(e) => { e.preventDefault(); terapkan({ ...saring, q: cari.trim() }); }}>
            <input className="pk-in" style={{ width: 180 }} placeholder="Cari NIB" aria-label="Cari NIB" value={cari} onChange={(e) => setCari(e.target.value)} />
            <select className="pk-in" aria-label="Jenis" value={saring.jenis} onChange={(e) => terapkan({ ...saring, jenis: e.target.value })}>
              <option value="">Semua jenis</option>
              {(data?.opsi?.jenis || []).map((j) => <option key={j.jenis} value={j.jenis}>{j.jenis_label}</option>)}
            </select>
            <select className="pk-in" aria-label="Desa" value={saring.desa} onChange={(e) => terapkan({ ...saring, desa: e.target.value })}>
              <option value="">Semua desa</option>
              {(data?.opsi?.desa || []).map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
            <button type="submit" className="pk-btn sm" disabled={memuatData}>Cari</button>
            {(saring.q || saring.jenis || saring.desa) && <button type="button" className="pk-btn sm" onClick={() => { setCari(''); terapkan(SARINGAN_KOSONG); }}>Reset</button>}
            <span className="pk-sp" /><span className="pk-muted">{memuatData ? 'Memuat…' : data ? `${data.total} ${metode === 'kantah' ? 'klaim' : 'titik'}` : ''}</span>
          </form>

          {data && data.items.length > 0 ? (
            <table className="pk-t"><thead><tr><th>NIB</th><th>Jenis</th><th>Desa</th><th>Kecamatan</th><th>Kantah</th></tr></thead>
              <tbody>{data.items.map((c, i) => <tr key={`${c.nib}-${c.jenis}-${i}`}><td>{c.nib || '–'}</td><td>{c.jenis_label}</td><td>{c.desa || '–'}</td><td>{c.kecamatan || '–'}</td><td>{c.kantah || '–'}</td></tr>)}</tbody></table>
          ) : !memuatData && <div className="pk-muted">{pratinjau.status === 'draft' ? 'Draf belum memiliki sampel. Gunakan konfigurasinya di form atas lalu simpan untuk menghasilkan sampel.' : 'Tidak ada data yang cocok.'}</div>}
          {data && maks > 1 && (
            <div className="pk-row pk-mt"><button className="pk-btn sm" disabled={memuatData || halaman <= 1} onClick={() => setHalaman((h) => Math.max(1, h - 1))}>‹ Sebelumnya</button>
              <span className="pk-muted">Halaman {halaman} dari {maks}</span>
              <button className="pk-btn sm" disabled={memuatData || halaman >= maks} onClick={() => setHalaman((h) => Math.min(maks, h + 1))}>Berikutnya ›</button></div>
          )}

          <div className="pk-row pk-mt"><span className="pk-sp" />
            {pratinjau.status === 'draft'
              ? <button className="pk-btn p" disabled={sibuk} onClick={() => onGunakanDraf?.(pratinjau)}>Gunakan konfigurasi</button>
              : <>
                {!pratinjau.dipilih && <button className="pk-btn" disabled={sibuk} onClick={() => pilih(pratinjau)}>Pilih seed ini</button>}
                {onLanjut && <button className="pk-btn p" disabled={sibuk} onClick={() => kerjakan(pratinjau)}>{pratinjau.dipilih ? 'Lanjutkan penilaian ›' : 'Kerjakan seed ini ›'}</button>}</>}
            <span title={alasan(pratinjau)}><button className="pk-btn" disabled={sibuk || !dapatDihapus(pratinjau)} onClick={() => hapus(pratinjau)}>Hapus seed</button></span></div>
        </div>
      )}
    </div>
  );
}
export default SeedTersimpan;