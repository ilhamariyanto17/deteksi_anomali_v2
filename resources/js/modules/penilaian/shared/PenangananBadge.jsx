import React from 'react';
import { LABEL_PENANGANAN, LABEL_RINGKAS_PENANGANAN } from './penanganan.js';

/** Lencana klasifikasi penanganan. Hanya dirender bila pemanggil sudah menyalakan "Tampilkan klasifikasi". */
export function PenangananBadge({ penanganan, catatan, className = '' }) {
  if (!penanganan) return <span className="pk-muted">—</span>;
  const ringkas = LABEL_RINGKAS_PENANGANAN[penanganan] || penanganan;
  const teks = catatan ? `${catatan} · ${ringkas}` : ringkas;
  return (
    <span className={`pk-pen ${penanganan} ${className}`.trim()} title={LABEL_PENANGANAN[penanganan] || ringkas}>
      {teks}
    </span>
  );
}
export default PenangananBadge;
