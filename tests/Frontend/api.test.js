import { describe, it, expect } from 'vitest'
import { http } from '../../resources/js/api/client.js'
import { api, configurePenilaian } from '../../resources/js/modules/penilaian/shared/api.js'

describe('adapter non-mock', () => {
  it('memakai baseURL /api, token Bearer, strip awalan /api, dan membuang field buta', async () => {
    localStorage.setItem('bpn_auth_token', 'tok123')
    const log = []
    http.defaults.adapter = async (cfg) => {
      log.push({ m: cfg.method, base: cfg.baseURL, url: cfg.url, auth: cfg.headers.Authorization, params: cfg.params })
      return { data: { items: [{ id: 'K1', confidence: 0.9, is_kontrol: true, jenis: 'x' }], total: 1 }, status: 200, statusText: 'OK', headers: {}, config: cfg }
    }
    configurePenilaian({ MOCK: false, KANTAH: 'cimahi' })
    const r = await api.antrian({ jenis: 'duplikat' })
    expect(log[0]).toMatchObject({ m: 'get', base: '/api', url: '/penilaian/antrian?kantah=cimahi&jenis=duplikat', auth: 'Bearer tok123' })
    expect(r.items[0]).toEqual({ id: 'K1', jenis: 'x' })
  })
  it('meneruskan pesan galat backend dan status', async () => {
    http.defaults.adapter = async (cfg) => { const e = new Error('x'); e.response = { status: 404, data: { message: 'Klaim tidak ditemukan.' } }; e.config = cfg; throw e }
    await expect(api.klaim('Z')).rejects.toMatchObject({ message: 'Klaim tidak ditemukan.', status: 404 })
  })
})
