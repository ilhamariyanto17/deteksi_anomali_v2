import React from 'react'
import { describe, it, expect, vi, beforeAll } from 'vitest'
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'

let USER = { id: 1, type: 'validator', role: 'kantah', peran: 'koordinator', kantah: { kode: 'cimahi' } }
vi.mock('../../resources/js/auth/AuthContext.jsx', () => ({ useAuth: () => ({ user: USER }), AuthProvider: ({ children }) => children }))

beforeAll(() => {
  window.matchMedia = window.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }))
  global.ResizeObserver = global.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} }
})

const Lokasi = () => <div data-testid="loc">{useLocation().pathname}</div>

async function mount(url) {
  const { PENILAIAN_ROUTES, configurePenilaian } = await import('../../resources/js/modules/penilaian/index.js')
  configurePenilaian({ MOCK: true }) // default sejak tahap 5 = API asli
  const Validator = (await import('../../resources/js/pages/admin/Validator.jsx')).default
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Lokasi />
      <Routes>
        <Route path="/admin/*" element={<Routes>
          <Route path="validator" element={<Validator />} />
          {PENILAIAN_ROUTES}
        </Routes>} />
      </Routes>
    </MemoryRouter>
  )
}

describe('tahap 4', () => {
  it('Validator menampilkan 3 kartu metode & kartu ke-3 menuju route penilaian', async () => {
    await mount('/admin/validator')
    expect(await screen.findByText('Penilaian Ahli Kantah')).toBeTruthy()
    expect(screen.getByText('Hasil Survei Lapangan')).toBeTruthy()
    fireEvent.click(screen.getByText('Penilaian Ahli Kantah'))
    fireEvent.click(screen.getByText(/^Lanjut/))
    await waitFor(() => expect(screen.getByTestId('loc').textContent).toBe('/admin/validator/penilaian-kantah'))
    expect((await screen.findAllByText(/Konfigurasi/i)).length).toBeGreaterThan(0)
  })
  for (const [url, teks] of [
    ['/admin/validator/penilaian-kantah', /Konfigurasi/i],
    ['/admin/validator/penilaian-kantah/antrian', /antrian/i],
    ['/admin/validator/penilaian-kantah/hasil', /hasil|rekap|precision/i],
    ['/admin/validator/survei-lapangan', /Konfigurasi/i],
    ['/admin/validator/survei-lapangan/antrian', /antrian/i],
  ]) {
    it(`membuka ${url} dengan mock`, async () => {
      cleanup(); await mount(url)
      expect((await screen.findAllByText(teks)).length).toBeGreaterThan(0)
    })
  }
  it('akun non-validator ditolak RoleRoute', async () => {
    cleanup(); USER = { id: 2, type: 'checker', role: 'kantah', peran: null }
    await mount('/admin/validator/penilaian-kantah')
    await new Promise((r) => setTimeout(r, 200))
    expect(screen.queryByText(/Konfigurasi Sampel/i)).toBeNull()
    USER = { id: 1, type: 'validator', role: 'kantah', peran: 'koordinator', kantah: { kode: 'cimahi' } }
  })
})
