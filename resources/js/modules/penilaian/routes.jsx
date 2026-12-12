import React from 'react';
import { Route, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.jsx';
import RoleRoute from '../../auth/RoleRoute.jsx';
import { PenilaianKantahPage } from './penilaian-kantah/index.js';
import { SurveiLapanganPage } from './survei-lapangan/index.js';
import { UsulanLapangan } from './penilaian-kantah/UsulanLapangan.jsx';

// Dua modul route terpisah, masing-masing dengan sub-route per langkah. Diletakkan di dalam
// <Routes> bersarang milik "/admin/*" (App.jsx), jadi path Route RELATIF terhadap /admin,
// sedangkan navigasi (useNavigate) memakai path absolut.
//   /admin/validator/penilaian-kantah            -> Konfigurasi Sampel
//   /admin/validator/penilaian-kantah/antrian    -> Daftar Antrian Penilaian
//   /admin/validator/penilaian-kantah/klaim/:id  -> Proses (nilai satu klaim)
//   /admin/validator/penilaian-kantah/hasil      -> Hasil
//   (pola sama untuk /admin/validator/survei-lapangan, dengan /titik/:id)
const REL = { kantah: 'validator/penilaian-kantah', lapangan: 'validator/survei-lapangan' };
const ABS = Object.fromEntries(Object.entries(REL).map(([k, v]) => [k, `/admin/${v}`]));
const HOME = '/admin/validator';
const pathFor = (base, seg) => (s, id) => (s === 'konfigurasi' ? base : s === 'proses' ? `${base}/${seg}/${id}` : `${base}/${s}`);

// Peran di sisi UI: tidak ada lagi peran "penilai" terpisah. SEMUA user type=validator adalah penilai
// (menilai antrian miliknya, mengatur konfigurasi sampel, melihat hasil & ekspor); 'admin' = superuser.
// Filter Kantah TIDAK dikirim: batch berstrata lintas Kantah, jadi menyaring dengan Kantah milik akun
// bisa mengosongkan antrian.
function useModulPenilaian() {
  const { user } = useAuth();
  return user?.role === 'admin' ? 'admin' : 'validator';
}

function Kantah({ step }) {
  const nav = useNavigate(); const { id } = useParams(); const role = useModulPenilaian(); const to = pathFor(ABS.kantah, 'klaim');
  return <PenilaianKantahPage key={step === 'proses' ? 'p' : step} role={role} initialStep={step} klaimId={id} onGantiMetode={() => nav(HOME)} onUsulan={() => nav(`${ABS.kantah}/usulan`)} onStepChange={(s, i) => nav(to(s, i))} />;
}
function Lapangan({ step }) {
  const nav = useNavigate(); const { id } = useParams(); const role = useModulPenilaian(); const to = pathFor(ABS.lapangan, 'titik');
  return <SurveiLapanganPage key={step === 'proses' ? 'p' : step} role={role} initialStep={step} titikId={id} onGantiMetode={() => nav(HOME)} onStepChange={(s, i) => nav(to(s, i))} />;
}
// Gerbang halaman /admin/validator (alat Validator lama). Tanpa peran penilai terpisah, semua yang lolos
// RoleRoute (admin, validator) diteruskan apa adanya; komponen ini dipertahankan agar App.jsx tidak berubah.
export function ValidatorGerbang({ children }) {
  return children;
}

// Akses menu: user type 'validator' (atau admin) lewat RoleRoute, sama seperti route /validator di App.jsx.
const sub = (k, El, seg) => [
  ['', 'konfigurasi', 'k'], ['/antrian', 'antrian', 'a'], [`/${seg}/:id`, 'proses', 'p'], ['/hasil', 'hasil', 'h'],
].map(([suffix, step, key]) => (
  <Route key={`${k}-${key}`} path={`${REL[k]}${suffix}`} element={<RoleRoute allow={['validator']}><El step={step} /></RoleRoute>} />
));
// Usulan titik lapangan (A.5): …/penilaian-kantah/usulan, untuk validator/admin.
function Usulan() {
  const nav = useNavigate();
  return <UsulanLapangan onKembali={() => nav(`${ABS.kantah}/hasil`)} />;
}
const USULAN_ROUTE = <Route key="kantah-usulan" path={`${REL.kantah}/usulan`} element={<RoleRoute allow={['validator']}><Usulan /></RoleRoute>} />;
export const PENILAIAN_KANTAH_ROUTES = [...sub('kantah', Kantah, 'klaim'), USULAN_ROUTE];
export const SURVEI_LAPANGAN_ROUTES = sub('lapangan', Lapangan, 'titik');
// kompatibel dengan v3
export const PENILAIAN_KANTAH_ROUTE = PENILAIAN_KANTAH_ROUTES[0];
export const SURVEI_LAPANGAN_ROUTE = SURVEI_LAPANGAN_ROUTES[0];
export const PENILAIAN_ROUTES = [...PENILAIAN_KANTAH_ROUTES, ...SURVEI_LAPANGAN_ROUTES];
export const PENILAIAN_PATH = ABS; // { kantah, lapangan } absolut, dipakai kartu metode di Validator.jsx