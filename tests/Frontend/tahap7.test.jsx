import React from 'react'
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent, cleanup, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { pasangHasil } from './_hasil_stub.js'

let USER
vi.mock('../../resources/js/auth/AuthContext.jsx', () => ({ useAuth: () => ({ user: USER }), AuthProvider: ({ children }) => children }))

const unduhan = []
beforeAll(() => {
  global.ResizeObserver = global.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} }
  URL.createObjectURL = vi.fn(() => 'blob:uji'); URL.revokeObjectURL = vi.fn()
  HTMLAnchorElement.prototype.click = function () { unduhan.push(this.download) }
})
beforeEach(() => { unduhan.length = 0; USER = { id: 1, type: 'validator', role: 'kantah', peran: 'koordinator' } })
afterEach(cleanup)

async function mount(url, mock = false) {
  const { PENILAIAN_ROUTES, configurePenilaian } = await import('../../resources/js/modules/penilaian/index.js')
  configurePenilaian({ MOCK: mock, KANTAH: '' })
  return render(<MemoryRouter initialEntries={[url]}><Routes><Route path="/admin/*" element={<Routes>{PENILAIAN_ROUTES}</Routes>} /></Routes></MemoryRouter>)
}
const HK = '/admin/validator/penilaian-kantah/hasil', HL = '/admin/validator/survei-lapangan/hasil'

describe('Hasil Penilaian Kantah memakai angka server', () => {
  it('Wilson, kappa, FN kontrol, per penilai, dan penanda < 5 detik tampil benar', async () => {
    pasangHasil(); await mount(HK)
    expect(await screen.findByText('Klaim dinilai')).toBeTruthy()
    const baris = screen.getAllByText('Overlap/Gap', { selector: 'td' })[0].closest('tr')
    expect(within(baris).getByText('71,4%')).toBeTruthy()                       // 5/7
    expect(within(baris).getByText('35,9% – 91,8%')).toBeTruthy()               // Wilson hitungan manual
    expect(within(baris).getByText('0,5 (4)')).toBeTruthy()                     // kappa, n ganda
    expect(within(baris).getByText('1/3 (6,1% – 79,2%)')).toBeTruthy()          // FN kontrol + CI
    const kosong = screen.getByText('Bidang Tidak Tepat/Shift', { selector: 'td' }).closest('tr')
    expect(within(kosong).getAllByText('–')).toHaveLength(2); expect(within(kosong).getByText('– (0)')).toBeTruthy() // tingkat, Wilson, kappa: tanpa penyebut = "–", bukan "0%"
    expect(screen.queryByText('0,0%')).toBeNull()
    expect(screen.getByText('33,3%')).toBeTruthy(); expect(screen.getByText(/Wilson 6,1% – 79,2%/)).toBeTruthy() // KPI FN
    const pn1 = screen.getByText('pn1').closest('tr'); expect(within(pn1).getByText('49 dtk')).toBeTruthy(); expect(within(pn1).getByText('1', { selector: 'b' })).toBeTruthy()
    const cepat = screen.getByText('K-3').closest('tr'); expect(within(cepat).getByText('3 dtk')).toBeTruthy(); expect(within(cepat).getByText('pn2')).toBeTruthy()
    expect(document.querySelectorAll('svg text').length).toBe(2)                // grafik hanya jenis yang punya data (nama + persen)
    expect(screen.queryByText(/NaN|undefined|null/)).toBeNull()
  })
  it('Ekspor CSV dan GeoPackage: parameter benar dan nama berkas dari server (memuat id batch)', async () => {
    const be = pasangHasil(); await mount(HK)
    fireEvent.click(await screen.findByText('Ekspor CSV')); await waitFor(() => expect(unduhan).toEqual(['penilaian_kantah_KTH-001.csv']))
    fireEvent.click(screen.getByText('Ekspor GeoPackage')); await waitFor(() => expect(unduhan).toHaveLength(2))
    expect(unduhan[1]).toBe('penilaian_kantah_KTH-001.gpkg')
    const e = be.log.filter((l) => l.p === '/ekspor'); expect(e[0].params).toEqual({ metode: 'kantah', format: 'csv' }); expect(e[1].params).toEqual({ metode: 'kantah', format: 'gpkg' }); expect(e[0].tipe).toBe('blob')
  })
  it('galat ekspor berbentuk Blob dibaca: pesan backend tampil, tidak ada unduhan', async () => {
    pasangHasil({ ekspor404: true }); await mount(HK)
    fireEvent.click(await screen.findByText('Ekspor CSV'))
    expect(await screen.findByText('Ekspor CSV gagal: Belum ada batch penilaian Kantah untuk diekspor.')).toBeTruthy()
    expect(unduhan).toEqual([])
  })
})

describe('Hasil Survei Lapangan memakai angka server', () => {
  it('RMSE, CE95, median, sebaran arah, FN kontrol, per surveyor, penanda < 5 detik', async () => {
    pasangHasil(); await mount(HL)
    expect(await screen.findByText(/12 dari 80 titik selesai\./)).toBeTruthy()
    expect(screen.getAllByText('14,35 m').length).toBe(2)                        // CE95 = 1,7308 × 8,2916 (kartu KPI dan tabel)
    expect(screen.getByText('3,50 / 7,52 m')).toBeTruthy(); expect(screen.getAllByText('8,29 m').length).toBeGreaterThan(0)
    expect(screen.getAllByText('7,50 m').length).toBeGreaterThan(0)             // median
    const sel = screen.getByText('selatan', { selector: 'td' }).closest('tr'); expect(within(sel).getByText('2')).toBeTruthy()
    expect(screen.queryByText('utara', { selector: 'td' })).toBeNull()          // sektor kosong tidak ditampilkan
    expect(screen.getByText(/33,3%, Wilson 6,1% – 79,2%/)).toBeTruthy()
    const shift = screen.getAllByText('Bidang Tidak Tepat/Shift', { selector: 'td' })[0].closest('tr'); expect(within(shift).getByText('80,0%')).toBeTruthy(); expect(within(shift).getByText('37,6% – 96,4%')).toBeTruthy()
    const sv = screen.getAllByText('sv1', { selector: 'td' })[0].closest('tr'); expect(within(sv).getByText('40 dtk')).toBeTruthy()
    const cepat = screen.getByText('T-00001').closest('tr'); expect(within(cepat).getByText('2 dtk')).toBeTruthy()
    expect(screen.queryByText(/NaN|undefined|null/)).toBeNull()
  })
  it('Ekspor CSV dan GeoPackage lapangan memakai metode=lapangan dan nama dari server', async () => {
    const be = pasangHasil(); await mount(HL)
    fireEvent.click(await screen.findByText('Ekspor CSV')); fireEvent.click(screen.getByText('Ekspor GeoPackage'))
    await waitFor(() => expect(unduhan).toHaveLength(2)); expect(unduhan.sort()).toEqual(['survei_lapangan_LAP-001.csv', 'survei_lapangan_LAP-001.gpkg'])
    expect(be.log.filter((l) => l.p === '/ekspor').every((l) => l.params.metode === 'lapangan')).toBe(true)
  })
})

describe('Mode demo (MOCK): halaman hasil tetap tampil tanpa angka server', () => {
  it.each([[HK, /Matriks status – Penilaian Ahli Kantah/], [HL, /Matriks status – Survei Lapangan/]])('%s', async (url, judul) => {
    await mount(url, true)
    expect((await screen.findAllByText(judul)).length).toBeGreaterThan(0)
    expect(screen.queryByText(/NaN|undefined|null/)).toBeNull()
  })
})
