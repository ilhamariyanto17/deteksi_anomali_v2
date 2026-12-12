import React from 'react';
import './penilaian.css';
// Tiga metode terpisah, sesuai dashboard existing. Kartu 1 & 2 milik dashboard; 2 dan 3 disediakan modul ini.
export const METODE = [
  { id: 'checker', no: 1, judul: 'Pengecekan Akurasi Data', ket: 'Bandingkan hasil plugin dengan deteksi manual ArcGIS/QGIS.', poin: ['Confusion matrix tingkat 1 dan 2'] },
  { id: 'lapangan', no: 2, judul: 'Hasil Survei Lapangan', ket: 'Verifikasi klaim deteksi otomatis terhadap kondisi riil di lapangan, pada titik-titik sampel.', poin: ['Overall accuracy & precision per jenis anomali', 'Disertai confidence interval (Wilson)', 'RMSE/CE95 pergeseran klaim Shift'] },
  { id: 'kantah', no: 3, judul: 'Penilaian Ahli Kantah', ket: 'Pegawai Kantah menilai tiap klaim anomali di atas ortofoto dan dokumen SU/GU.', poin: ['Unit: satu klaim anomali per NIB', 'Urutan acak, kontrol tersembunyi, penilaian ganda', 'Tingkat konfirmasi ahli + Wilson CI, kappa'] },
];
export function MetodeCard({ metode, selected, onSelect }) {
  return (
    <div className={`pk-metode ${selected ? 'is-selected' : ''} ${metode.id === 'lapangan' ? 'g' : ''}`} onClick={onSelect} role="button" tabIndex={0}>
      <div className="pk-metode-ic">{metode.no}</div>
      <h3>{metode.judul}</h3>
      <p className="pk-muted">{metode.ket}</p>
      <ul>{metode.poin.map((p) => <li key={p}>{p}</li>)}</ul>
      <div className="pk-metode-ft">{selected ? 'Metode ini dipilih' : 'Pilih metode ini'}</div>
    </div>
  );
}
// Layar Pilih Metode lengkap (opsional dipakai bila dashboard belum punya).
export function PilihMetode({ value, onChange, onLanjut }) {
  return (
    <div className="pk-card">
      <b>Pilih metode validasi</b>
      <div className="pk-muted pk-mb">Ketiga metode diproses dan disajikan terpisah — tidak digabung ke satu matriks.</div>
      <div className="pk-methods">{METODE.map((m) => <MetodeCard key={m.id} metode={m} selected={value === m.id} onSelect={() => onChange(m.id)} />)}</div>
      <div className="pk-row pk-mt"><span className="pk-sp" /><button className="pk-btn p" onClick={onLanjut}>Lanjut ›</button></div>
    </div>
  );
}
