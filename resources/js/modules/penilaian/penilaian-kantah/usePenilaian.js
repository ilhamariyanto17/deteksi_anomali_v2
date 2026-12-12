import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../shared/api.js';
import { stateKantah } from '../shared/stateKueri.js';

// Setiap validator adalah penilai dan menilai jatahnya sendiri, lalu boleh melanjutkan klaim validator lain di Kantah yang sama yang
// masih bebas. Server memberi `milik_sendiri` = "boleh dikerjakan" pada DETAIL klaim (jatah sendiri atau klaim bebas yang bisa
// diambil alih saat /mulai); pada baris antrian `milik_sendiri` tetap berarti jatah sendiri, jadi "Nilai berikutnya" mendahulukan
// jatah sendiri lalu meminta server (nextFromApi) untuk klaim bebas. Admin (superuser) boleh menyimpan klaim mana pun.
// /mulai & /batal (status "Sedang dinilai") dipicu bila `milik_sendiri` pada detail klaim true.
export const bisaMenilai = (role) => role === 'validator' || role === 'admin';

// State antrian (dengan filter) + klaim aktif + penyimpanan penilaian (dengan durasi).
export function usePenilaian(role = 'validator') {
  // Query bersama antrian, "Nilai berikutnya", dan Hasil: jenis, penanganan, desa, status, penilai, keputusan.
  // Query disimpan juga di stateKueri agar bertahan saat halaman di-remount per langkah (lihat stateKueri.js).
  const [filter, setFilterRaw] = useState(() => ({ ...stateKantah.filter }));
  const setFilter = useCallback((f) => { stateKantah.filter = f; setFilterRaw(f); }, []);
  const [items, setItems] = useState([]);
  const [opsi, setOpsi] = useState({ desa: [] });
  const [progres, setProgres] = useState(null);
  const [batch, setBatch] = useState(null); // seed yang sedang dikerjakan pengguna ini (null = belum memilih)
  const [klaim, setKlaim] = useState(null);
  const [error, setError] = useState(null);
  const [memuat, setMemuat] = useState(true);
  const t0 = useRef(Date.now());
  const menilai = bisaMenilai(role);

  const loadAntrian = useCallback(async () => {
    setError(null);
    try {
      const [r, p] = await Promise.all([
        api.antrian({ jenis: filter.jenis, penanganan: filter.penanganan, desa: filter.desa, status: filter.status, keputusan: filter.keputusan, penilai: filter.petugas }),
        api.progresAntrian(),
      ]);
      setItems(r.items.map((a) => ({ ...a, petugas: a.penilai })));
      setBatch(r.batch || null);
      if (r.opsi?.desa) setOpsi((o) => ({ ...o, desa: r.opsi.desa }));
      setProgres({ per_jenis: p.per_jenis, per_petugas: p.per_penilai.map((x) => ({ nama: x.penilai, total: x.total, selesai: x.selesai })) });
    } catch (e) { setError(e.message); }
    finally { setMemuat(false); }
  }, [filter]);
  useEffect(() => { loadAntrian(); }, [loadAntrian]);

  // true bila klaim berhasil dibuka. Galat (404 bukan milik, 409 batch tidak aktif, 410 bidang hilang) tampil di banner.
  const open = useCallback(async (id) => {
    setKlaim(null); setError(null);
    try {
      const k = await api.klaim(id);
      if (k.milik_sendiri) {
        if (!k.mulai_pada && k.status_antrian !== 'selesai' && k.status_antrian !== 'ragu') k.mulai_pada = new Date().toISOString();
        if (k.status_antrian === 'belum') k.status_antrian = 'sedang';
      }
      setKlaim(k); t0.current = Date.now(); // peta langsung tampil, tidak menunggu /mulai
      if (k.milik_sendiri) {
        // Belum -> Sedang dinilai (waktu mulai dicatat server) berjalan di belakang; bila ditolak (404/409/410) klaim ditutup lagi.
        api.mulaiKlaim(id).catch((e) => { setKlaim((a) => (a?.id === k.id ? null : a)); setError(e.message); });
      }
      return true;
    } catch (e) { setError(e.message); return false; }
  }, []);

  // "‹ Antrian" tanpa menyimpan: Sedang dinilai -> Belum. Tidak berpengaruh pada klaim yang sudah dinilai.
  const batal = useCallback(async () => {
    const id = klaim?.id; setKlaim(null);
    if (id && klaim?.milik_sendiri) { try { await api.batalKlaim(id); } catch (e) { setError(e.message); } }
    await loadAntrian();
  }, [klaim, loadAntrian]);

  // Lepas klaim yang sedang dibuka tanpa menyimpan (dipakai "Sebelumnya" dan "Lewati"): Sedang dinilai -> Belum.
  // Tidak berpengaruh pada klaim yang sudah dinilai; daftar antrian tidak dimuat ulang agar perpindahan cepat.
  const lepas = useCallback(async () => {
    if (klaim?.id && klaim?.milik_sendiri) { try { await api.batalKlaim(klaim.id); } catch (e) { setError(e.message); } }
  }, [klaim]);

  const nextId = useCallback((exceptId) => items.find((a) => a.id !== exceptId && (a.status_antrian === 'belum' || a.status_antrian === 'sedang') && (role === 'admin' || a.milik_sendiri))?.id, [items, role]);

  // Cadangan "Nilai berikutnya": tanya server memakai query yang sama (mis. bila daftar di layar belum memuat baris yang cocok).
  const nextFromApi = useCallback(async (exceptId) => {
    try {
      const r = await api.berikutnya({ jenis: filter.jenis, penanganan: filter.penanganan, desa: filter.desa, status: filter.status, keputusan: filter.keputusan, penilai: filter.petugas, kecuali: exceptId });
      return r?.id || null;
    } catch (e) { setError(e.message); return null; }
  }, [filter]);

  // Melempar galat bila server menolak (mis. 409 sudah dinilai, 422); pemanggil menampilkan pesannya.
  const simpan = useCallback(async (form) => {
    const durasi_detik = Math.floor((Date.now() - t0.current) / 1000);
    await api.nilai(klaim.id, { ...form, durasi_detik, dimulai_pada: new Date(t0.current).toISOString() });
    const id = klaim.id; setKlaim(null); await loadAntrian(); return id;
  }, [klaim, loadAntrian]);

  const sudahDinilai = !!klaim && (!!klaim.penilaian_sendiri || klaim.status_antrian === 'selesai' || klaim.status_antrian === 'ragu');
  const bisaIsi = !!klaim && !sudahDinilai && (role === 'admin' || !!klaim.milik_sendiri); // boleh mengisi klaim yang sedang dibuka (yang sudah dinilai hanya bisa dilihat)

  return { filter, setFilter, items, opsi, progres, batch, klaim, open, batal, lepas, simpan, nextId, nextFromApi, error, memuat, menilai, bisaIsi, startedAt: t0, reload: loadAntrian };
}

export function useTimer(startRef, dep) {
  const [s, setS] = useState(0);
  useEffect(() => { const id = setInterval(() => setS(Math.floor((Date.now() - startRef.current) / 1000)), 500); return () => clearInterval(id); }, [startRef, dep]);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}