// Format tanggal/waktu proses penilaian (zona waktu perangkat) dan durasi, dipakai di antrian, form, dan rekap.
export const tglWaktu = (iso) => {
  if (!iso) return '–';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '–' : d.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
};
export const mmss = (d) => (d ? `${String(Math.floor(d / 60)).padStart(2, '0')}:${String(d % 60).padStart(2, '0')}` : '–');
