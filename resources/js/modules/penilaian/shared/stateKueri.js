// State UI Penilaian Ahli Kantah yang harus bertahan antar-langkah.
// Rute (routes.jsx) me-remount halaman di tiap langkah (antrian -> klaim -> hasil), padahal toggle
// "Tampilkan klasifikasi" dan query saringan (jenis, tingkat, penanganan, desa, status, penilai, keputusan) dipakai lintas langkah.
// Disimpan di memori modul (hilang saat halaman dimuat ulang; toggle kembali ke default menyala).
export const FILTER_AWAL = { jenis: '', tingkat: '', penanganan: '', desa: '', status: '', petugas: '', keputusan: '' };
export const stateKantah = { tampilKlasifikasi: true, filter: { ...FILTER_AWAL } };
export const resetStateKantah = () => { stateKantah.tampilKlasifikasi = true; stateKantah.filter = { ...FILTER_AWAL }; };
