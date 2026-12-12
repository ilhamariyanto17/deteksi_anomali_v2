import { http } from '../../api/client.js'
import { pesanError } from './util.js'

/**
 * Klien API PARADIGM-A. Semua permintaan lewat Laravel (/api/paradigma/*), yang memeriksa
 * hak akses (type=operator) lalu meneruskan ke layanan FastAPI. Memakai `http` milik app
 * (token Sanctum otomatis); timeout default http (6 dtk) terlalu pendek, jadi diatur per panggilan.
 */
const BASE = '/paradigma'
const T_BIASA = 60 * 1000
const T_PANJANG = 10 * 60 * 1000

function query(params = {}) {
  const qs = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return
    // Parameter berulang (selected_checks=a&selected_checks=b) sesuai harapan FastAPI.
    if (Array.isArray(value)) value.forEach((v) => qs.append(key, String(v)))
    else qs.append(key, String(value))
  })
  const text = qs.toString()
  return text ? `?${text}` : ''
}

async function call(method, path, { params, data, timeout = T_BIASA, ...rest } = {}) {
  const res = await http.request({ method, url: `${BASE}${path}${query(params)}`, data, timeout, ...rest })
  return res.data
}

/** Unduh file hasil proxy sebagai Blob lalu picu penyimpanan di browser. */
export async function unduhFile(path, namaCadangan, params) {
  try {
    const res = await http.get(`${BASE}${path}${query(params)}`, { responseType: 'blob', timeout: T_PANJANG })
    const disposisi = res.headers?.['content-disposition'] || ''
    const cocok = /filename\*?=(?:UTF-8''|")?([^";]+)/i.exec(disposisi)
    const nama = cocok ? decodeURIComponent(cocok[1]) : namaCadangan
    const url = URL.createObjectURL(res.data)
    const a = document.createElement('a')
    a.href = url
    a.download = nama
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  } catch (err) {
    // Pada responseType blob, isi error juga berupa Blob: baca dulu supaya pesannya terbaca.
    if (err?.response?.data instanceof Blob) {
      try {
        const body = JSON.parse(await err.response.data.text())
        err.response.data = body
      } catch {
        // biarkan pesan bawaan
      }
    }
    throw err
  }
}

export const api = {
  // ---- Kantah (data Laravel) ----
  async daftarKantah() {
    const { data } = await http.get('/paradigma-kantah', { timeout: T_BIASA })
    return data.data
  },

  // ---- Data Cleansing (endpoint Laravel, bukan proxy FastAPI) ----
  // Project tujuan ditentukan server dari kecamatan/kelurahan di layer persil.
  async periksaCleansing(jobId) {
    const { data } = await http.post('/paradigma-cleansing/periksa', { job_id: jobId }, { timeout: T_PANJANG })
    return data
  },
  async simpanCleansing(payload) {
    const { data } = await http.post('/paradigma-cleansing/simpan', payload, { timeout: T_PANJANG })
    return data
  },
  batalCleansing: (token) => http.post('/paradigma-cleansing/batal', { token }, { timeout: T_BIASA }).catch(() => null),

  // ---- Proyek ----
  daftarProyek: () => call('get', '/projects'),
  buatProyek: (payload) => call('post', '/projects', { data: payload }),
  ambilProyek: (id) => call('get', `/projects/${id}`),
  ubahProyek: (id, payload) => call('patch', `/projects/${id}`, { data: payload }),
  hapusProyek: (id) => call('delete', `/projects/${id}`),

  // ---- Dataset ----
  daftarDataset: (projectId) => call('get', `/projects/${projectId}/datasets`),
  unggahDataset: (projectId, file, nama, onProgress) => {
    const form = new FormData()
    form.append('file', file)
    return call('post', `/projects/${projectId}/datasets/upload`, {
      params: { name: nama },
      data: form,
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: T_PANJANG,
      maxContentLength: Infinity,
      maxBodyLength: Infinity,
      onUploadProgress: onProgress,
    })
  },
  ambilDataset: (id) => call('get', `/datasets/${id}`),
  hapusDataset: (id) => call('delete', `/datasets/${id}`),
  setRoleLayer: (datasetId, layerId, role) =>
    call('patch', `/datasets/${datasetId}/layers/${layerId}/role`, { data: { role } }),
  setMappingLayer: (datasetId, layerId, mapping) =>
    call('put', `/datasets/${datasetId}/layers/${layerId}/mapping`, { data: { mapping } }),
  validasiDataset: (id, { useAccFoto, selectedChecks }) =>
    call('post', `/datasets/${id}/validate`, {
      params: { use_acc_foto: String(Boolean(useAccFoto)), selected_checks: selectedChecks },
      timeout: T_PANJANG,
    }),

  // ---- Job ----
  daftarJob: (params) => call('get', '/jobs', { params }),
  buatJob: (payload) => call('post', '/jobs', { data: payload }),
  ambilJob: (id) => call('get', `/jobs/${id}`),
  mulaiJob: (id) => call('post', `/jobs/${id}/start`),
  batalkanJob: (id) => call('post', `/jobs/${id}/cancel`),
  keputusanGate0: (id, decision) => call('post', `/jobs/${id}/gate0`, { data: { decision } }),
  hapusJob: (id) => call('delete', `/jobs/${id}`),
  layerJob: (id) => call('get', `/jobs/${id}/layers`, { timeout: T_PANJANG }),
  geojsonLayer: (id, nama) =>
    call('get', `/jobs/${id}/layers/${encodeURIComponent(nama)}/geojson`, { timeout: 2 * 60 * 1000 }),
  eksporJob: (id, format, layers, nama) =>
    unduhFile(`/jobs/${id}/export`, nama, { format, layer: layers }),
  unduhArtefak: (jobId, artefak) =>
    unduhFile(`/jobs/${jobId}/artifacts/${artefak.id}/download`, artefak.name),

  // ---- Konfigurasi ----
  daftarKonfigurasi: () => call('get', '/config/versions'),
  konfigurasiAktif: () => call('get', '/config/active'),
  ambilKonfigurasi: (id) => call('get', `/config/versions/${id}`),
  simpanKonfigurasi: (payload) => call('post', '/config/versions', { data: payload }),
  aktifkanKonfigurasi: (id) => call('post', `/config/versions/${id}/activate`),
}

export { pesanError }
