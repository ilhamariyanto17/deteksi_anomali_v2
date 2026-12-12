import React from 'react';
import { labelTingkat } from './tingkat.js';

/** Lencana tingkat keparahan (usulan). Hanya dirender bila pemanggil sudah menyalakan "Tampilkan tingkat". */
export function TingkatBadge({ tingkat, tingkatRinci, tahanPrioritas = false, metrik, keterangan, compact = false, className = '' }) {
  const status = tingkatRinci === 'tidak_terhitung' || tingkat === 'tidak_terhitung' ? 'tidak_terhitung' : (tingkat || 'kosong');
  const teks = labelTingkat(tingkat, tingkatRinci);
  const title = [teks, metrik, tahanPrioritas ? 'Tidak diutamakan otomatis sebelum keputusan Kantah' : null, keterangan].filter(Boolean).join('. ');
  return (
    <span className={`pk-tingkat ${status}${tahanPrioritas ? ' tahan' : ''} ${className}`.trim()} title={title}>
      {teks}
      {tahanPrioritas && !compact ? <span className="pk-tingkat-tahan">tertahan</span> : null}
    </span>
  );
}
export default TingkatBadge;
