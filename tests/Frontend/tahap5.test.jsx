import React from 'react'
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent, cleanup, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import { pasangBackend } from './_backend_stub.js'

let USER
vi.mock('../../resources/js/auth/AuthContext.jsx', () => ({ useAuth: () => ({ user: USER }), AuthProvider: ({ children }) => children }))
vi.mock('../../resources/js/modules/penilaian/penilaian-kantah/OrtofotoMap.jsx', () => ({ OrtofotoMap: () => <div data-testid="peta" />, default: () => null }))

const akun = (peran) => ({ id: 1, type: 'validator', role: peran === 'admin' ? 'admin' : 'kantah', peran, kantah: { kode: 'cimahi' } })
const Lokasi = () => <div data-testid="loc">{useLocation().pathname}</div>
async function mount(url) {
  const { PENILAIAN_ROUTES, configurePenilaian } = await import('../../resources/js/modules/penilaian/index.js')
  configurePenilaian({ MOCK: false, KANTAH: '' })
  return render(<MemoryRouter initialEntries={[url]}><Lokasi /><Routes><Route path="/admin/*" element={<Routes>{PENILAIAN_ROUTES}</Routes>} /></Routes></MemoryRouter>)
}
const B = '/admin/validator/penilaian-kantah'
const loc = () => screen.getByTestId('loc').textContent
const urutan = (log) => log.filter((l) => l.m === 'POST').map((l) => l.p.replace('/penilaian/klaim/', ''))

beforeAll(() => { global.ResizeObserver = global.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} } })
afterEach(cleanup)

describe('Penilai: satu siklus nilai dengan API asli', () => {
  beforeEach(() => { USER = akun('penilai') })

  it('antrian -> buka (GET klaim lalu POST mulai) -> nilai -> kembali, status Selesai', async () => {
    const be = pasangBackend({ peran: 'penilai' })
    await mount(`${B}/antrian`)
    expect(await screen.findByText('10.01.01.00001')).toBeTruthy()
    expect(be.log.find((l) => l.p === '/penilaian/antrian').q.kantah).toBeUndefined() // tanpa filter Kantah
    fireEvent.click(screen.getAllByText(/^Nilai ›/)[0])
    await waitFor(() => expect(loc()).toBe(`${B}/klaim/K-11`))
    expect(await screen.findByTestId('peta')).toBeTruthy()
    expect(be.antrian[0].status_antrian).toBe('sedang')
    // urutan: detail dulu baru mulai
    const iDetail = be.log.findIndex((l) => l.p === '/penilaian/klaim/K-11' && l.m === 'GET'); const iMulai = be.log.findIndex((l) => l.p.endsWith('/mulai'))
    expect(iDetail).toBeGreaterThan(-1); expect(iMulai).toBeGreaterThan(iDetail)

    fireEvent.click(screen.getByText('Anomali terkonfirmasi'))
    fireEvent.click(screen.getByText(/3 · Tinggi/))
    fireEvent.click(screen.getByText(/Simpan & kembali ke antrian/))
    await waitFor(() => expect(loc()).toBe(`${B}/antrian`))
    const kirim = be.log.find((l) => l.p.endsWith('/nilai')).body
    expect(kirim).toMatchObject({ keputusan: 'terkonfirmasi', keyakinan: 3, penyebab: null })
    expect(typeof kirim.durasi_detik).toBe('number'); expect(kirim.dimulai_pada).toMatch(/T/)
    expect(await screen.findByText('Selesai', { selector: 'span.pk-status' })).toBeTruthy()
  })

  it('"Simpan & berikutnya" pindah ke klaim berikutnya; /mulai tepat sekali per klaim', async () => {
    const be = pasangBackend({ peran: 'penilai' })
    await mount(`${B}/antrian`)
    fireEvent.click((await screen.findAllByText(/^Nilai ›/))[0])
    await screen.findByTestId('peta')
    fireEvent.click(screen.getByText('Bukan anomali')); fireEvent.click(screen.getByText(/2 · Sedang/))
    fireEvent.click(screen.getByText(/Simpan & berikutnya/))
    await waitFor(() => expect(loc()).toBe(`${B}/klaim/K-12`))
    await waitFor(() => expect(urutan(be.log)).toEqual(['K-11/mulai', 'K-11/nilai', 'K-12/mulai']))
    expect(await screen.findByText(/NIB 10.01.01.00002/)).toBeTruthy()
    expect(be.antrian.map((a) => a.status_antrian)).toEqual(['selesai', 'sedang'])
  })

  it('"‹ Antrian" tanpa menyimpan memanggil /batal dan status kembali Belum', async () => {
    const be = pasangBackend({ peran: 'penilai' })
    await mount(`${B}/antrian`)
    fireEvent.click((await screen.findAllByText(/^Nilai ›/))[0])
    await screen.findByTestId('peta')
    fireEvent.click(screen.getByText('‹ Antrian'))
    await waitFor(() => expect(loc()).toBe(`${B}/antrian`))
    expect(urutan(be.log)).toEqual(['K-11/mulai', 'K-11/batal'])
    expect(be.antrian[0].status_antrian).toBe('belum')
  })

  it('galat server saat simpan (409) tampil di form, tidak menelan galat', async () => {
    const be = pasangBackend({ peran: 'penilai' }); be.state.paksa409 = true
    await mount(`${B}/klaim/K-11`)
    await screen.findByTestId('peta')
    fireEvent.click(screen.getByText('Bukan anomali')); fireEvent.click(screen.getByText(/1 · Rendah/))
    fireEvent.click(screen.getByText(/Simpan & kembali ke antrian/))
    expect(await screen.findByText('Batch penilaian ini sudah tidak aktif.')).toBeTruthy()
    expect(loc()).toBe(`${B}/klaim/K-11`)
  })

  it('klaim bukan milik (404) tampil sebagai galat, tidak macet di "Memuat"', async () => {
    pasangBackend({ peran: 'penilai' })
    await mount(`${B}/klaim/K-999`)
    expect(await screen.findByText('Klaim tidak ditemukan.')).toBeTruthy()
    expect(screen.getByText(/Klaim tidak dapat dibuka/)).toBeTruthy()
  })

  it('penilai dialihkan dari Konfigurasi dan Hasil ke antrian tanpa memanggil /sampling atau /rekap', async () => {
    const be = pasangBackend({ peran: 'penilai' })
    await mount(B)
    await waitFor(() => expect(loc()).toBe(`${B}/antrian`))
    cleanup(); await mount(`${B}/hasil`)
    await waitFor(() => expect(loc()).toBe(`${B}/antrian`))
    expect(be.log.some((l) => l.p === '/sampling' || l.p === '/penilaian/rekap')).toBe(false)
  })

  it('surveyor ditolak dengan pesan, tanpa request', async () => {
    USER = akun('surveyor'); const be = pasangBackend({ peran: 'surveyor' })
    await mount(`${B}/antrian`)
    expect(await screen.findByText(/tidak memiliki akses ke Penilaian Ahli Kantah/)).toBeTruthy()
    expect(be.log.length).toBe(0)
  })
})

describe('Koordinator: hanya melihat', () => {
  beforeEach(() => { USER = akun('koordinator') })
  it('membuka klaim tanpa /mulai; form terkunci dan tanpa tombol simpan; antrian tanpa "Nilai berikutnya"', async () => {
    const be = pasangBackend({ peran: 'koordinator' })
    await mount(`${B}/antrian`)
    await screen.findByText('10.01.01.00001')
    expect(screen.queryByText(/Nilai berikutnya/)).toBeNull()
    fireEvent.click(screen.getAllByText(/^Buka ›/)[0])
    await screen.findByTestId('peta')
    expect(be.log.some((l) => l.p.endsWith('/mulai'))).toBe(false)
    expect(screen.getByText(/Mode lihat/)).toBeTruthy()
    expect(screen.getByText('Bukan anomali').disabled).toBe(true)
    expect(screen.queryByText(/Simpan & berikutnya/)).toBeNull()
    fireEvent.click(screen.getByText('‹ Antrian'))
    await waitFor(() => expect(loc()).toBe(`${B}/antrian`))
    expect(be.log.some((l) => l.p.endsWith('/batal'))).toBe(false)
  })
  it('Hasil menampilkan rekap; kappa null tampil "–" bukan "null"', async () => {
    pasangBackend({ peran: 'koordinator' })
    await mount(`${B}/hasil`)
    expect((await screen.findAllByText('Overlap/Gap')).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/^– \(0\)$/).length).toBe(1)
    expect(screen.queryByText(/null/)).toBeNull()
  })
})

describe('Admin: konfigurasi sampel', () => {
  beforeEach(() => { USER = akun('admin') })
  it('Hitung alokasi memakai ?simulasi=1 dan menampilkan angka & alokasi per Kantah dari server', async () => {
    const be = pasangBackend({ peran: 'admin' })
    await mount(B)
    await screen.findByText('Konfigurasi sampel penilaian Kantah')
    fireEvent.click(screen.getByText('Hitung alokasi'))
    expect(await screen.findByText(/total penugasan 38/)).toBeTruthy()
    const post = be.log.find((l) => l.m === 'POST')
    expect(post.q).toMatchObject({ metode: 'kantah', simulasi: '1' })
    expect(post.body).toMatchObject({ seed: 20261023, proporsi_kontrol: 0.1, proporsi_ganda: 0.15, strata: ['kantah', 'jenis'] })
    expect(post.body.target.overlap_gap).toBe(60)
    expect(screen.getByText('20 / 40')).toBeTruthy(); expect(screen.getByText('10 / 20')).toBeTruthy()
    expect(screen.getByText(/contoh peringatan/)).toBeTruthy()
    expect(screen.getByText(/beban: penilai_demo1 19, penilai_demo2 19/)).toBeTruthy()
    expect(screen.getByText(/10%\)/)).toBeTruthy() // bukan 10.000000000000002%
  })
  it('simpan tanpa izin ganti batch aktif dinonaktifkan; dengan izin mengirim ganti_batch_aktif lalu lanjut ke antrian', async () => {
    const be = pasangBackend({ peran: 'admin', batchAktif: { id: 'KTH-001', seed: 1, dibuat_pada: '2026-10-22T08:00:00+07:00' } })
    await mount(B)
    await screen.findByText(/Batch aktif:/)
    const simpan = screen.getByText(/Simpan & lanjut ke antrian/)
    expect(simpan.disabled).toBe(true)
    fireEvent.click(screen.getByLabelText(/Arsipkan batch aktif KTH-001/))
    expect(simpan.disabled).toBe(false)
    fireEvent.click(simpan)
    await waitFor(() => expect(loc()).toBe(`${B}/antrian`))
    expect(be.log.find((l) => l.m === 'POST' && !l.q.simulasi).body.ganti_batch_aktif).toBe(true)
  })
  it('"Pakai batch aktif" lanjut ke antrian tanpa POST', async () => {
    const be = pasangBackend({ peran: 'admin', batchAktif: { id: 'KTH-001', seed: 1, dibuat_pada: null } })
    await mount(B)
    fireEvent.click(await screen.findByText(/Pakai batch aktif/))
    await waitFor(() => expect(loc()).toBe(`${B}/antrian`))
    expect(be.log.some((l) => l.m === 'POST')).toBe(false)
  })
  it('input target dibersihkan: nilai negatif/huruf menjadi bilangan bulat ≥ 0', async () => {
    pasangBackend({ peran: 'admin' })
    await mount(B)
    await screen.findByText('Konfigurasi sampel penilaian Kantah')
    const input = screen.getByDisplayValue('60')
    fireEvent.change(input, { target: { value: '-5' } }); expect(input.value).toBe('0')
    fireEvent.change(input, { target: { value: 'abc' } }); expect(input.value).toBe('0')
    expect(screen.getByText('Hitung alokasi').disabled).toBe(true)
  })
})
