// Navigasi "Sebelumnya" dan "Lewati" pada layar penilaian (Kantah dan Lapangan).
//  - Lewati    : pindah TANPA menyimpan ke item berikutnya yang belum selesai (urutan antrian, memutar ke awal
//                bila sudah di ujung). Item yang dilewati tetap "Belum" dan bisa dikerjakan nanti.
//  - Sebelumnya: kembali ke item yang dibuka sebelumnya (riwayat sesi ini); bila riwayat kosong, item sebelumnya
//                dalam urutan antrian milik pengguna.
export const belumSelesai = (a) => a.status_antrian === 'belum' || a.status_antrian === 'sedang';

export function hitungNavigasi(items, idAktif, role, riwayat = []) {
  const milikku = items.filter((a) => role === 'admin' || a.milik_sendiri);
  const idx = milikku.findIndex((a) => a.id === idAktif);
  let idLewati = null;
  if (idx >= 0) {
    for (let k = 1; k < milikku.length; k += 1) {
      const a = milikku[(idx + k) % milikku.length];
      if (belumSelesai(a)) { idLewati = a.id; break; }
    }
  }
  const idSebelumnya = riwayat.length ? riwayat[riwayat.length - 1] : (idx > 0 ? milikku[idx - 1].id : null);
  return { idSebelumnya, idLewati };
}

// Catat perpindahan ke `id` pada `riwayat` (array mutable, mis. dari useRef):
//  mundur=true  -> buang entri teratas; lanjut=true -> simpan item aktif; selain itu (dibuka dari antrian) -> riwayat baru.
export function catatRiwayat(riwayat, { aktif, id, mundur = false, lanjut = false }) {
  if (mundur) riwayat.pop();
  else if (lanjut) { if (aktif && aktif !== id && riwayat[riwayat.length - 1] !== aktif) riwayat.push(aktif); }
  else riwayat.length = 0;
}
