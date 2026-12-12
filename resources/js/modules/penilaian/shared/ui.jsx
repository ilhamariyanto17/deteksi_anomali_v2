import React from 'react';
import './penilaian.css';

// Banner informasi opsional; tanpa isi tidak merender apa pun (data selalu dari API asli).
export function Banner({ children }) {
  return children ? <div className="pk-banner">{children}</div> : null;
}
// Wizard mengikuti pola dashboard: Pilih Metode > Konfigurasi > Proses > Hasil
export function Stepper({ steps, current, onGo, accent }) {
  return (
    <nav className={`pk-steps ${accent || ''}`} aria-label="Langkah">
      {steps.map((s, i) => (
        <React.Fragment key={s}>
          {i > 0 && <hr className={i <= current ? 'done' : ''} />}
          <button type="button" className={i === current ? 'on' : i < current ? 'done' : ''} aria-current={i === current ? 'step' : undefined} onClick={() => onGo?.(i)}><i>{i < current ? '✓' : i + 1}</i><span>{s}</span></button>
        </React.Fragment>
      ))}
    </nav>
  );
}
export const PENYEBAB = ['Kesalahan plotting', 'Data PTSL', 'Perubahan fisik', 'Ortofoto kurang jelas', 'Lainnya'];