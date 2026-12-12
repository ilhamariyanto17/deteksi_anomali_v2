import React from 'react';
import { PenangananBadge } from './PenangananBadge.jsx';
import { OPSI_PENANGANAN } from './penanganan.js';
import { mmss, tglWaktu } from './waktu.js';

// Daftar Antrian Penilaian — dipakai oleh Penilaian Ahli Kantah dan Survei Lapangan.
// Desain buta: tidak ada kolom skor model, penanda kontrol, atau penanda penilaian ganda.
// Klasifikasi penanganan: saringan dan KOLOM penanganan tampil secara bawaan (klasifikasi sistem diturunkan dari
// jenis anomali yang memang sudah terlihat). "Tampilkan klasifikasi" dapat dimatikan untuk menyembunyikan kolomnya.
export const STATUS_ANTRIAN = { belum: 'Belum', sedang: 'Sedang dinilai', selesai: 'Selesai', ragu: 'Ragu' };

export function ProgresBar({ label, selesai, total }) {
  return (
    <div className="pk-prog"><span className="pk-prog-l">{label}</span>
      <span className="pk-prog-b"><span style={{ width: `${total ? (selesai / total) * 100 : 0}%` }} /></span>
      <span className="pk-muted pk-prog-n">{selesai} / {total}</span></div>
  );
}

/**
 * props: items[{id,nib,jenis,jenis_label,kantah,desa,petugas,status_antrian,durasi_detik,mulai_pada,selesai_pada}],
 *        jenisOptions[[kode,label]], petugasLabel ('Penilai'|'Surveyor'), petugasOptions[],
 *        filter {jenis,penanganan,desa,status,petugas}, onFilter(f), progres {per_jenis[], per_petugas[]},
 *        onOpen(item), onNext(), judul, catatan, memuat (bool), bisaNilai (default true; false = hanya lihat),
 *        desaOptions[] (kosong = tanpa saringan desa), showPenangananFilter (default false),
 *        tampilKlasifikasi (bool), onTampilKlasifikasi(bool) (tanpa onTampilKlasifikasi = tanpa tombol/kolom penanganan)
 */
export function AntrianPenilaian({ judul, catatan, items, jenisOptions, desaOptions = [], showPenangananFilter = false, tampilKlasifikasi = false, onTampilKlasifikasi, petugasLabel = 'Penilai', petugasOptions = [], filter, onFilter, progres, onOpen, onNext, extra, memuat = false, bisaNilai = true }) {
  const set = (k) => (e) => onFilter({ ...filter, [k]: e.target.value });
  const kolomPenanganan = !!onTampilKlasifikasi && tampilKlasifikasi;
  const lebar = 10 + (kolomPenanganan ? 1 : 0);
  return (
    <>
      <div className="pk-card pk-mb">
        <div className="pk-bar"><b>{judul}</b>
          <div className="pk-filters">
            <label className="pk-fl">Jenis<select className="pk-sel" value={filter.jenis || ''} onChange={set('jenis')}><option value="">Semua</option>{jenisOptions.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            {showPenangananFilter && <label className="pk-fl">Klasifikasi penanganan<select className="pk-sel" value={filter.penanganan || ''} onChange={set('penanganan')}><option value="">Semua</option>{OPSI_PENANGANAN.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>}
            {desaOptions.length > 0 && <label className="pk-fl">Desa/Kel.<select className="pk-sel" value={filter.desa || ''} onChange={set('desa')}><option value="">Semua</option>{desaOptions.map((d) => <option key={d} value={d}>{d}</option>)}</select></label>}
            <label className="pk-fl">Status<select className="pk-sel" value={filter.status || ''} onChange={set('status')}><option value="">Semua</option>{Object.entries(STATUS_ANTRIAN).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            {petugasOptions.length > 0 && <label className="pk-fl">{petugasLabel}<select className="pk-sel" value={filter.petugas || ''} onChange={set('petugas')}><option value="">Semua</option>{petugasOptions.map((p) => <option key={p}>{p}</option>)}</select></label>}
            {onTampilKlasifikasi && <label className="pk-toggle" title="Tampilkan/sembunyikan kolom klasifikasi penanganan."><input type="checkbox" checked={!!tampilKlasifikasi} onChange={(e) => onTampilKlasifikasi(e.target.checked)} /> Tampilkan klasifikasi</label>}
            {extra}
            {bisaNilai && <button className="pk-btn p" onClick={onNext}>Nilai berikutnya ›</button>}
          </div>
        </div>
        <div className="pk-note">{catatan}</div>
      </div>
      {progres && <div className="pk-row pk-top pk-mb">
        <div className="pk-card pk-flex1"><b>Progres per jenis anomali</b>{progres.per_jenis.map((j) => <ProgresBar key={j.jenis} label={j.jenis_label} selesai={j.selesai} total={j.total} />)}</div>
        <div className="pk-card pk-flex1"><b>Progres per {petugasLabel.toLowerCase()}</b>{progres.per_petugas.map((p) => <ProgresBar key={p.nama} label={p.nama} selesai={p.selesai} total={p.total} />)}</div>
      </div>}
      <div className="pk-card">
        <table className="pk-t"><thead><tr><th>#</th><th>NIB</th><th>Jenis anomali</th>{kolomPenanganan && <th>Penanganan</th>}<th>Kantah</th><th>Desa/Kel.</th><th>{petugasLabel}</th><th>Status</th><th>Tanggal penilaian</th><th className="n">Durasi</th><th /></tr></thead>
          <tbody>{items.length ? items.map((a, i) => (
            <tr key={a.id}><td>{i + 1}</td><td>{a.nib}</td><td>{a.jenis_label}</td>
              {kolomPenanganan && <td><PenangananBadge penanganan={a.penanganan} catatan={a.penanganan_catatan} /></td>}
              <td>{a.kantah}</td><td>{a.desa}</td><td>{a.petugas}</td>
              <td><span className={`pk-status ${a.status_antrian}`}>{STATUS_ANTRIAN[a.status_antrian]}</span></td>
              <td style={{ whiteSpace: 'nowrap' }} title={a.selesai_pada ? `Dinilai: ${tglWaktu(a.selesai_pada)}` : a.mulai_pada ? `Dimulai: ${tglWaktu(a.mulai_pada)}` : undefined}>{tglWaktu(a.selesai_pada || a.mulai_pada)}</td><td className="n">{mmss(a.durasi_detik)}</td>
              <td className="n"><button className={`pk-btn sm ${bisaNilai && a.status_antrian !== 'selesai' && a.status_antrian !== 'ragu' ? 'p' : ''}`} onClick={() => onOpen(a)}>{!bisaNilai || a.status_antrian === 'selesai' || a.status_antrian === 'ragu' ? 'Buka' : 'Nilai'}</button></td></tr>))
            : <tr><td colSpan={lebar} className="pk-empty">{memuat ? 'Memuat…' : 'Tidak ada klaim untuk filter ini. Bila antrian memang kosong, batch sampling belum dibuat di langkah Konfigurasi Sampel.'}</td></tr>}</tbody></table>
        <div className="pk-muted pk-mt">Menampilkan {items.length} item.</div>
      </div>
    </>
  );
}
export default AntrianPenilaian;