import React, { useEffect, useRef, useState } from 'react';
import { Banner, Stepper } from '../shared/ui.jsx';
import { KonfigurasiSampelLapangan } from './KonfigurasiSampelLapangan.jsx';
import { AntrianLapangan, useAntrianLapangan } from './AntrianLapangan.jsx';
import { KonfirmasiLapangan } from './KonfirmasiLapangan.jsx';
import { HasilLapangan } from './HasilLapangan.jsx';
import { catatRiwayat, hitungNavigasi } from '../shared/navigasi.js';
import '../shared/penilaian.css';

// Modifikasi metode "Hasil Survei Lapangan": Pilih Metode > Konfigurasi Sampel > Daftar Antrian > Konfirmasi Lapangan > Hasil
// Lingkup: hanya bidang yang posisinya diduga tidak di lokasi yang benar (Shift, Di Luar ADM) + bidang kontrol.
const JUDUL_LANGKAH = { konfigurasi: 'Konfigurasi Sampel', antrian: 'Daftar Antrian', proses: 'Konfirmasi Lapangan', hasil: 'Hasil' };
export const LANGKAH_LAPANGAN = ['konfigurasi', 'antrian', 'proses', 'hasil'];
export function SurveiLapanganPage({ role = 'admin', onGantiMetode, initialStep = 'konfigurasi', titikId: initId, onStepChange }) {
  const [step, setStepRaw] = useState(initialStep); const [titikId, setTitikId] = useState(initId);
  const A = useAntrianLapangan(role);
  const setStep = (s, id) => { setStepRaw(s); onStepChange?.(s, id); };
  useEffect(() => { if (initId) setTitikId(initId); }, [initId]); // URL /titik/:id berubah dari luar (tombol back)
  const riwayat = useRef([]); // titik yang dibuka sebelumnya pada sesi ini (untuk "Sebelumnya")
  // opsi.lanjut = pindah dari layar proses (simpan riwayat); opsi.mundur = kembali; tanpa opsi = dibuka dari antrian (riwayat baru).
  const buka = (id, opsi = {}) => { if (!id) return; catatRiwayat(riwayat.current, { aktif: titikId, id, ...opsi }); setTitikId(id); setStep('proses', id); };
  const { idSebelumnya, idLewati } = hitungNavigasi(A.items, titikId, role, riwayat.current);
  return (
    <div className="pk pk-g">
      {onGantiMetode && <button className="pk-back" onClick={onGantiMetode}>‹ Ganti metode validasi</button>}
      <header className="pk-head">
        <div className="pk-eyebrow">Validator Anomali Bidang</div>
        <h1>Survei Lapangan – {JUDUL_LANGKAH[step]}</h1>
        <p className="pk-sub">Fokus pada bidang yang posisinya diduga tidak berada di lokasi yang benar: Bidang Tidak Tepat/Shift dan Di Luar ADM. Jenis lain dinilai di Penilaian Ahli Kantah.</p>
      </header>
      <Stepper accent="g" steps={['Pilih Metode', 'Konfigurasi Sampel', 'Daftar Antrian', 'Konfirmasi Lapangan', 'Hasil']} current={LANGKAH_LAPANGAN.indexOf(step) + 1}
        onGo={(i) => (i === 0 ? onGantiMetode?.() : i === 3 ? buka(titikId || A.nextId(), { lanjut: !!titikId }) : setStep(LANGKAH_LAPANGAN[i - 1]))} />
      <Banner />
      {step === 'konfigurasi' && <KonfigurasiSampelLapangan role={role} onKembali={onGantiMetode} onLanjut={() => setStep('antrian')} />}
      {step === 'antrian' && <AntrianLapangan A={A} role={role} onOpen={buka} />}
      {step === 'proses' && titikId && <KonfirmasiLapangan titikId={titikId} role={role} onAntrian={() => { A.reload(); setStep('antrian'); }}
        onSebelumnya={() => buka(idSebelumnya, { mundur: riwayat.current.length > 0 && riwayat.current[riwayat.current.length - 1] === idSebelumnya })} onLewati={() => buka(idLewati, { lanjut: true })} bisaSebelumnya={!!idSebelumnya} bisaLewati={!!idLewati}
        onSelesai={async (id, lanjut) => { await A.reload(); const n = lanjut && A.nextId(id); if (n) buka(n, { lanjut: true }); else setStep('antrian'); }} />}
      {step === 'hasil' && <HasilLapangan />}
    </div>
  );
}
export default SurveiLapanganPage;