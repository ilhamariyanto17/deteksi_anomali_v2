import React from 'react'
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import { pasangLapangan } from './_lapangan_stub.js'

let USER
vi.mock('../../resources/js/auth/AuthContext.jsx', () => ({ useAuth: () => ({ user: USER }), AuthProvider: ({ children }) => children }))
// Peta Leaflet tidak jalan di jsdom: ganti dengan penanda yang bisa diperiksa.
vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }) => <div data-testid="peta">{children}</div>,
  TileLayer: () => null, GeoJSON: () => <i data-testid="bidang-geojson" />,
  CircleMarker: ({ center }) => <i data-testid="penanda" data-c={center.join(',')} />,
  Polygon: ({ positions }) => <i data-testid="poligon-ukur" data-n={positions.length} />,
  Polyline: () => <i data-testid="vektor" />,
}))

const akun = (peran) => ({ id: 1, type: 'validator', role: peran === 'admin' ? 'admin' : 'kantah', peran })
const Lokasi = () => <div data-testid="loc">{useLocation().pathname}</div>
async function mount(url) {
  const { PENILAIAN_ROUTES, configurePenilaian } = await import('../../resources/js/modules/penilaian/index.js')
  configurePenilaian({ MOCK: false, KANTAH: '' })
  return render(<MemoryRouter initialEntries={[url]}><Lokasi /><Routes><Route path="/admin/*" element={<Routes>{PENILAIAN_ROUTES}</Routes>} /></Routes></MemoryRouter>)
}
const B = '/admin/validator/survei-lapangan'
const loc = () => screen.getByTestId('loc').textContent
const posts = (log) => log.filter((l) => l.m === 'POST' && l.p.startsWith('/lapangan/titik')).map((l) => l.p.replace('/lapangan/titik/', ''))
const isi = (label, v) => fireEvent.change(screen.getByLabelText(label), { target: { value: v } })
const f = (n) => n.toFixed(2)
// 3 titik batas: rerata = pusat + (dx, dy) → vektor (dx, dy)
const tigaTitik = (P, dx, dy) => `B1 ${f(P.x + dx - 10)} ${f(P.y + dy - 10)} fix\nB2 ${f(P.x + dx + 10)} ${f(P.y + dy - 10)} fix\nB3 ${f(P.x + dx)} ${f(P.y + dy + 20)} float`
const tempelkan = (teks) => { fireEvent.change(screen.getByLabelText('Tempel titik'), { target: { value: teks } }); fireEvent.click(screen.getByText('Tambahkan ke tabel')) }

beforeAll(() => { global.ResizeObserver = global.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} } })
afterEach(cleanup)

describe('parseTitik & KML', () => {
  it('mengurai berbagai format baris GNSS dan melaporkan baris rusak', async () => {
    const { parseTitik } = await import('../../resources/js/modules/penilaian/survei-lapangan/KonfirmasiLapangan.jsx')
    const r = parseTitik('B1 312751.20 9236830.10 fix\n312771,5\t9236830,25\nP3;312760.0;9236840.0;FLOAT\n\nA,1,2', 'single', 4)
    expect(r.galat).toEqual([])
    expect(r.titik).toEqual([
      { nama: 'B1', x: '312751.2', y: '9236830.1', solusi: 'fix' },
      { nama: 'B5', x: '312771.5', y: '9236830.25', solusi: 'single' },
      { nama: 'P3', x: '312760', y: '9236840', solusi: 'float' },
      { nama: 'A', x: '1', y: '2', solusi: 'single' },
    ])
    const g = parseTitik('B1 abc 5\nB2 1 2 rtk')
    expect(g.titik).toEqual([]); expect(g.galat).toHaveLength(2); expect(g.galat[0]).toMatch(/Baris 1/); expect(g.galat[1]).toMatch(/solusi "rtk"/)
  })
  it('KML memakai <name> (bukan <n>) dan meng-escape karakter XML', async () => {
    const { titikToKml } = await import('../../resources/js/modules/penilaian/survei-lapangan/AntrianLapangan.jsx')
    const kml = titikToKml([{ nib: 'A&B<1>', jenis_label: 'Di "Luar" ADM', lon: 107.5, lat: -6.9 }])
    expect(kml).toContain('<name>NIB A&amp;B&lt;1&gt;</name>'); expect(kml).toContain('Di &quot;Luar&quot; ADM'); expect(kml).toContain('<coordinates>107.5,-6.9,0</coordinates>'); expect(kml).not.toContain('<n>')
  })
})

describe('Surveyor: konfirmasi titik dengan API asli', () => {
  beforeEach(() => { USER = akun('surveyor') })

  it('antrian -> buka (GET lalu mulai, sekali) -> isi GNSS -> vektor -> simpan -> Selesai', async () => {
    const be = pasangLapangan({ peran: 'surveyor' })
    await mount(`${B}/antrian`)
    expect(await screen.findByText('01.00001')).toBeTruthy()
    fireEvent.click(screen.getAllByText(/^Nilai ›/)[0])
    await waitFor(() => expect(loc()).toBe(`${B}/titik/T-00001`))
    expect(await screen.findByText(/Titik batas terukur GNSS \(TM-3 zona 48\.2\)/)).toBeTruthy()
    expect(screen.getByText(/X 312756\.42 · Y 9236842\.55/)).toBeTruthy() // pusat peta milik server, bukan angka tetap
    await waitFor(() => expect(posts(be.log)).toEqual(['T-00001/mulai']))
    expect(be.log.findIndex((l) => l.m === 'GET' && l.p === '/lapangan/titik/T-00001')).toBeLessThan(be.log.findIndex((l) => l.p.endsWith('/mulai')))

    tempelkan(tigaTitik(be.PUSAT, 2.7, -1.9))
    expect(screen.getByLabelText('X titik 2').value).toBe(f(be.PUSAT.x + 12.7))
    expect(screen.getByText(/2,70 \/ -1,90 m/)).toBeTruthy()      // ΔX / ΔY
    expect(screen.getByText('3,30 m')).toBeTruthy()                  // besar
    expect(screen.getByText(/125° \(tenggara\)/)).toBeTruthy()       // azimut = 180° − atan(2,7/1,9) ≈ 125,1°
    expect(screen.getByTestId('poligon-ukur').dataset.n).toBe('3'); expect(screen.getByTestId('vektor')).toBeTruthy()
    isi('PDOP', '1,6'); fireEvent.change(screen.getByLabelText('Batas fisik'), { target: { value: 'Patok ditemukan' } })
    fireEvent.click(screen.getByText('Anomali terkonfirmasi'))
    fireEvent.click(screen.getByText(/Simpan & kembali ke antrian/))
    await waitFor(() => expect(loc()).toBe(`${B}/antrian`))

    const kirim = be.log.find((l) => l.m === 'POST' && l.p === '/lapangan/titik/T-00001').body
    expect(kirim).toMatchObject({ jenis: 'shift', status: 'terkonfirmasi', akurasi: 'fix', pdop: 1.6, batas_fisik: 'Patok ditemukan', letak_adm: null, foto: [] })
    expect(kirim.titik_batas).toHaveLength(3); expect(kirim.titik_batas[0]).toEqual({ nama: 'B1', x: +f(be.PUSAT.x - 7.3), y: +f(be.PUSAT.y - 11.9), solusi: 'fix' }); expect(kirim.titik_batas[2].solusi).toBe('float')
    expect(typeof kirim.durasi_detik).toBe('number'); expect(kirim.dimulai_pada).toMatch(/T/)
    expect(kirim).not.toHaveProperty('nib'); expect(kirim).not.toHaveProperty('pergeseran') // server yang menghitung
    expect(await screen.findByText('Selesai', { selector: 'span.pk-status' })).toBeTruthy()
    expect(be.state.hasil['T-00001'].pergeseran).toEqual({ dx: 2.7, dy: -1.9, besar: 3.3 })
  })

  it('validasi di klien (sama dengan server): <3 titik, jarak > batas, letak ADM — tanpa mengirim', async () => {
    const be = pasangLapangan({ peran: 'surveyor' })
    await mount(`${B}/titik/T-00001`)
    await screen.findByText(/Titik batas terukur GNSS/)
    fireEvent.click(screen.getByText(/Simpan & kembali ke antrian/)); expect(screen.getByText('Pilih keputusan.')).toBeTruthy()
    fireEvent.click(screen.getByText('Anomali terkonfirmasi'))
    tempelkan(`B1 ${f(be.PUSAT.x)} ${f(be.PUSAT.y)}\nB2 ${f(be.PUSAT.x + 5)} ${f(be.PUSAT.y)}`)
    expect(screen.getByText(/Isi minimal 3 titik untuk menghitung pergeseran \(2\/3\)/)).toBeTruthy()
    fireEvent.click(screen.getByText(/Simpan & kembali ke antrian/)); expect(screen.getByText(/Ambil minimal 3 titik batas GNSS/)).toBeTruthy()
    tempelkan(`B3 ${f(be.PUSAT.x + 5000)} ${f(be.PUSAT.y)}`)               // rerata ≈ 1.667 km ... lalu tambah jauh
    tempelkan(`B4 ${f(be.PUSAT.x + 9000)} ${f(be.PUSAT.y)}`)
    expect(screen.getAllByText(/Periksa TM-3 zona 48\.2 dan urutan X\/Y/).length).toBeGreaterThan(0)
    expect(screen.queryByTestId('poligon-ukur')).toBeNull()                 // tidak menggambar titik yang jelas salah zona
    fireEvent.click(screen.getByText(/Simpan & kembali ke antrian/)); expect(screen.getByText(/dari pusat bidang di peta \(batas 2000 m\)/)).toBeTruthy()
    isi('PDOP', '120'); fireEvent.click(screen.getByText(/Simpan & kembali ke antrian/)); expect(screen.getByText(/PDOP harus angka 0–99,9/)).toBeTruthy()
    isi('X titik 1', 'abc'); isi('PDOP', ''); fireEvent.click(screen.getByText(/Simpan & kembali ke antrian/)); expect(screen.getByText(/Titik B1: X dan Y harus angka/)).toBeTruthy()
    expect(be.log.some((l) => l.m === 'POST' && !l.p.endsWith('/mulai'))).toBe(false)
  })

  it('Di Luar ADM: letak wajib kecuali ragu; desa lapangan bawaan = desa tercatat; tanpa titik batas', async () => {
    const be = pasangLapangan({ peran: 'surveyor' })
    await mount(`${B}/titik/T-00002`)
    await screen.findByText(/Letak bidang terhadap batas administrasi/)
    expect(screen.queryByText('Vektor pergeseran')).toBeNull()
    expect(screen.getByLabelText('Desa menurut lapangan').value).toBe('Desa 1-B')
    fireEvent.click(screen.getByText('Anomali terkonfirmasi'))
    fireEvent.click(screen.getByText(/Simpan & kembali ke antrian/)); expect(screen.getByText(/Isi letak bidang terhadap batas administrasi/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Letak bidang'), { target: { value: 'desa_lain' } })
    fireEvent.click(screen.getByText(/Simpan & kembali ke antrian/))
    await waitFor(() => expect(loc()).toBe(`${B}/antrian`))
    expect(be.log.find((l) => l.m === 'POST' && l.p === '/lapangan/titik/T-00002').body).toMatchObject({ jenis: 'luar_adm', status: 'terkonfirmasi', letak_adm: 'desa_lain', desa_lapangan: 'Desa 1-B', dikonfirmasi_aparat: false, titik_batas: [], batas_fisik: null })
    cleanup(); be.titik[1].status_antrian = 'sedang'
  })

  it('Ragu pada Di Luar ADM boleh tanpa letak -> status antrian "Ragu"', async () => {
    const be = pasangLapangan({ peran: 'surveyor' })
    await mount(`${B}/titik/T-00002`)
    await screen.findByText(/Letak bidang/)
    fireEvent.click(screen.getByText(/Ragu – tidak dapat dipastikan/)); fireEvent.click(screen.getByText(/Simpan & kembali ke antrian/))
    await waitFor(() => expect(loc()).toBe(`${B}/antrian`))
    expect(be.titik[1].status_antrian).toBe('ragu')
  })

  it('"‹ Antrian" tanpa menyimpan memanggil /batal; status kembali Belum', async () => {
    const be = pasangLapangan({ peran: 'surveyor' })
    await mount(`${B}/antrian`)
    fireEvent.click((await screen.findAllByText(/^Nilai ›/))[0])
    await screen.findByText(/Titik batas terukur GNSS/)
    fireEvent.click(screen.getByText('‹ Antrian'))
    await waitFor(() => expect(loc()).toBe(`${B}/antrian`))
    expect(posts(be.log)).toEqual(['T-00001/mulai', 'T-00001/batal']); expect(be.titik[0].status_antrian).toBe('belum')
  })

  it('"Simpan & berikutnya" pindah ke titik berikutnya; /mulai tepat sekali per titik', async () => {
    const be = pasangLapangan({ peran: 'surveyor' })
    await mount(`${B}/antrian`)
    fireEvent.click((await screen.findAllByText(/^Nilai ›/))[0])
    await screen.findByText(/Titik batas terukur GNSS/)
    tempelkan(tigaTitik(be.PUSAT, 1, 1)); fireEvent.click(screen.getByText('Bukan anomali'))
    fireEvent.click(screen.getByText(/Simpan & berikutnya/))
    await waitFor(() => expect(loc()).toBe(`${B}/titik/T-00002`))
    await waitFor(() => expect(posts(be.log)).toEqual(['T-00001/mulai', 'T-00001', 'T-00002/mulai']))
    expect(await screen.findByText(/Letak bidang terhadap batas administrasi/)).toBeTruthy()
    expect(screen.getByLabelText('Tempel titik', { exact: false })).toBeTruthy()
  })

  it('titik yang sudah dikonfirmasi dibuka baca-saja: terisi, terkunci, tanpa /mulai dan tanpa tombol simpan', async () => {
    const be = pasangLapangan({ peran: 'surveyor' })
    be.titik[0].status_antrian = 'selesai'
    be.state.hasil['T-00001'] = { status: 'terkonfirmasi', titik_batas: [{ nama: 'B1', x: 1, y: 2, solusi: 'fix' }], akurasi: 'fix', pdop: 1.6, batas_fisik: 'Pagar/tembok', pergeseran: { dx: 2.7, dy: -1.9, besar: 3.3 }, letak_adm: null, desa_lapangan: null, dikonfirmasi_aparat: null, catatan: 'ok', durasi_detik: 90, disimpan_pada: '2026-10-26T08:00:00+07:00' }
    await mount(`${B}/titik/T-00001`)
    expect(await screen.findByText(/dan tidak dapat diubah/)).toBeTruthy()
    expect(screen.getByLabelText('X titik 1').disabled).toBe(true); expect(screen.getByLabelText('X titik 1').value).toBe('1')
    expect(screen.getByText('Anomali terkonfirmasi').disabled).toBe(true); expect(screen.getByText('3,30 m')).toBeTruthy()
    expect(screen.queryByText(/Simpan &/)).toBeNull(); expect(screen.queryByText('+ Tambah titik')).toBeNull()
    expect(be.log.some((l) => l.p.endsWith('/mulai'))).toBe(false)
    fireEvent.click(screen.getByText('‹ Antrian')); await waitFor(() => expect(loc()).toBe(`${B}/antrian`))
    expect(be.log.some((l) => l.p.endsWith('/batal'))).toBe(false)
  })

  it('galat server tampil di form: 409 batch tidak aktif; titik tidak ada -> pesan dan tombol kembali', async () => {
    const be = pasangLapangan({ peran: 'surveyor' }); be.state.paksa409 = true
    await mount(`${B}/titik/T-00001`)
    await screen.findByText(/Titik batas terukur GNSS/)
    tempelkan(tigaTitik(be.PUSAT, 1, 1)); fireEvent.click(screen.getByText('Bukan anomali')); fireEvent.click(screen.getByText(/Simpan & kembali ke antrian/))
    expect(await screen.findByText('Batch survei lapangan ini sudah tidak aktif.')).toBeTruthy(); expect(loc()).toBe(`${B}/titik/T-00001`)
    cleanup(); await mount(`${B}/titik/T-99999`)
    expect(await screen.findByText('Titik tidak ditemukan.')).toBeTruthy()
  })

  it('surveyor dialihkan dari Konfigurasi dan Hasil ke antrian tanpa memanggil /sampling atau /rekap', async () => {
    const be = pasangLapangan({ peran: 'surveyor' })
    await mount(B); await waitFor(() => expect(loc()).toBe(`${B}/antrian`))
    cleanup(); await mount(`${B}/hasil`); await waitFor(() => expect(loc()).toBe(`${B}/antrian`))
    expect(be.log.some((l) => l.p === '/sampling' || l.p === '/lapangan/rekap')).toBe(false)
  })
})

describe('Peran lain', () => {
  it('penilai ditolak dengan pesan, tanpa request', async () => {
    USER = akun('penilai'); const be = pasangLapangan({ peran: 'penilai' })
    await mount(`${B}/antrian`)
    expect(await screen.findByText(/Peran penilai tidak memiliki akses ke Survei Lapangan/)).toBeTruthy(); expect(be.log.length).toBe(0)
  })
  it('koordinator: lihat antrian & detail (mode lihat, tanpa /mulai), hasil tampil, "Nilai berikutnya" tidak ada', async () => {
    USER = akun('koordinator'); const be = pasangLapangan({ peran: 'koordinator' })
    await mount(`${B}/antrian`)
    await screen.findByText('01.00001'); expect(screen.queryByText(/Nilai berikutnya/)).toBeNull()
    fireEvent.click(screen.getAllByText(/^Buka ›/)[0])
    expect(await screen.findByText(/Mode lihat/)).toBeTruthy()
    expect(screen.queryByText(/Simpan &/)).toBeNull(); expect(be.log.some((l) => l.p.endsWith('/mulai'))).toBe(false)
    cleanup(); await mount(`${B}/hasil`)
    expect((await screen.findAllByText(/1 dari 2 titik selesai/)).length).toBeGreaterThan(0)
    expect(screen.queryByText(/NaN|null|undefined/)).toBeNull()
  })
})

describe('Admin: konfigurasi sampel lapangan', () => {
  beforeEach(() => { USER = akun('admin') })
  it('Hitung alokasi memakai ?simulasi=1 dengan body benar; angka & klaster dari server', async () => {
    const be = pasangLapangan({ peran: 'admin' })
    await mount(B)
    await screen.findByText('Konfigurasi sampel lapangan')
    fireEvent.click(screen.getByText('Hitung alokasi'))
    expect(await screen.findByText(/simulasi, belum disimpan/)).toBeTruthy()
    const post = be.log.find((l) => l.m === 'POST')
    expect(post.q).toMatchObject({ metode: 'lapangan', simulasi: '1' })
    expect(post.body).toEqual({ seed: 20261026, target: { shift: 35, luar_adm: 35 }, jumlah_kontrol: 10, impor_ragu_kantah: false, klaster: 'desa' })
    expect(screen.getByText('Desa 1-A')).toBeTruthy(); expect(screen.getByText(/sv1 40, sv2 40/)).toBeTruthy()
  })
  it('batch aktif: simpan butuh izin arsip; dengan izin mengirim ganti_batch_aktif dan lanjut ke antrian', async () => {
    const be = pasangLapangan({ peran: 'admin', batchAktif: { id: 'LAP-001', seed: 1, dibuat_pada: null } })
    await mount(B)
    await screen.findByText(/Batch aktif:/)
    const simpan = screen.getByText(/Simpan & lanjut ke antrian/); expect(simpan.disabled).toBe(true)
    fireEvent.click(screen.getByLabelText(/Arsipkan batch aktif LAP-001/)); expect(simpan.disabled).toBe(false)
    fireEvent.click(simpan)
    await waitFor(() => expect(loc()).toBe(`${B}/antrian`))
    expect(be.log.find((l) => l.m === 'POST' && !l.q.simulasi).body.ganti_batch_aktif).toBe(true)
  })
  it('target dibersihkan menjadi bilangan bulat ≥ 0; impor Ragu Kantah ikut dikirim', async () => {
    const be = pasangLapangan({ peran: 'admin' })
    await mount(B)
    await screen.findByText('Konfigurasi sampel lapangan')
    fireEvent.change(screen.getByLabelText('Target Di Luar ADM'), { target: { value: '-4' } }); expect(screen.getByLabelText('Target Di Luar ADM').value).toBe('0')
    fireEvent.click(screen.getByLabelText(/impor klaim Shift/)); fireEvent.click(screen.getByText('Hitung alokasi'))
    await screen.findByText(/simulasi, belum disimpan/)
    expect(be.log.find((l) => l.m === 'POST').body).toMatchObject({ target: { shift: 35, luar_adm: 0 }, impor_ragu_kantah: true })
  })
})

describe('Mode demo (MOCK=true) menjalankan form yang sama', () => {
  it('siklus penuh Shift di mock: vektor dihitung, simpan, titik menjadi terkunci', async () => {
    USER = akun('surveyor')
    const { PENILAIAN_ROUTES, configurePenilaian } = await import('../../resources/js/modules/penilaian/index.js')
    const { default: data } = await import('../../resources/js/modules/penilaian/shared/mock/data.json')
    const { pusatMock } = await import('../../resources/js/modules/penilaian/shared/mockLapangan.js')
    const t = data.titik.find((x) => !x.status && x.jenis === 'shift')
    configurePenilaian({ MOCK: true })
    render(<MemoryRouter initialEntries={[`${B}/titik/${t.id}`]}><Lokasi /><Routes><Route path="/admin/*" element={<Routes>{PENILAIAN_ROUTES}</Routes>} /></Routes></MemoryRouter>)
    await screen.findByText(/Titik batas terukur GNSS/)
    const P = pusatMock(t.lat, t.lon)
    tempelkan(tigaTitik(P, 4, 3)); fireEvent.click(screen.getByText('Anomali terkonfirmasi'))
    expect(screen.getByText('5,00 m')).toBeTruthy()
    fireEvent.click(screen.getByText(/Simpan & kembali ke antrian/))
    await waitFor(() => expect(loc()).toBe(`${B}/antrian`))
    cleanup()
    render(<MemoryRouter initialEntries={[`${B}/titik/${t.id}`]}><Lokasi /><Routes><Route path="/admin/*" element={<Routes>{PENILAIAN_ROUTES}</Routes>} /></Routes></MemoryRouter>)
    expect(await screen.findByText(/dan tidak dapat diubah/)).toBeTruthy()
  })
})
