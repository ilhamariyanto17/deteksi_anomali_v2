import { Component, useEffect, useMemo, useRef, useState } from 'react'
import { GeoJSON, MapContainer, ScaleControl, TileLayer, useMap } from 'react-leaflet'
import L from 'leaflet'
import { Layers, MapPinned } from 'lucide-react'
import { api } from './api.js'
import { angka, pesanError } from './util.js'
import { ErrorBanner, Notice, Spinner } from './ui.jsx'

// Kolom hasil analisis pada layer persil (nama kolom GeoPackage dari mesin QGIS).
const KOLOM_ANOMALI = ['BATAS_ADM', 'NON_BIDANG', 'LUAS_SU', 'LU_TDK_WAJ', 'BIDTDKTEPA', 'LUASSERAGA', 'OVERLAPGAP', 'OVERLAP', 'GAP', 'OTHER']
const LABEL_ANOMALI = {
  BATAS_ADM: 'Batas administrasi',
  NON_BIDANG: 'Non-bidang',
  LUAS_SU: 'Luas SU',
  LU_TDK_WAJ: 'Luas tidak wajar',
  BIDTDKTEPA: 'Bidang tidak tepat',
  LUASSERAGA: 'Luas seragam',
  OVERLAPGAP: 'Overlap / gap',
  OVERLAP: 'Overlap',
  GAP: 'Gap',
  OTHER: 'Lainnya (hole / sliver)',
}
const BATAS_FITUR_PETA = 100_000

class Pembatas extends Component {
  state = { gagal: false }
  static getDerivedStateFromError() {
    return { gagal: true }
  }
  render() {
    return this.state.gagal ? null : this.props.children
  }
}

const esc = (v) =>
  String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

const geojsonValid = (d) =>
  Boolean(d) && typeof d === 'object' && (d.type === 'FeatureCollection' ? Array.isArray(d.features) : ['Feature', 'GeometryCollection'].includes(d.type))

function adaAnomali(props) {
  return KOLOM_ANOMALI.some((kolom) => {
    const nilai = String(props[kolom] ?? '').trim().toUpperCase()
    if (!nilai) return false
    return ['OVERLAPGAP', 'OTHER'].includes(kolom) ? nilai !== 'TIDAK' : nilai === 'YA'
  })
}

function popupPersil(props) {
  const id = props.ID ?? props.ID_PERSIL ?? props.ID_PERSIL_1 ?? '—'
  const baris = KOLOM_ANOMALI.map((kolom) => {
    const nilai = String(props[kolom] ?? '').trim()
    if (!nilai) return ''
    const buruk = nilai.toUpperCase() === 'YA' || (['OVERLAPGAP', 'OTHER'].includes(kolom) && nilai.toUpperCase() !== 'TIDAK')
    return `<tr><td style="padding:1px 8px 1px 0">${LABEL_ANOMALI[kolom]}</td><td style="font-weight:600;color:${buruk ? '#be123c' : '#047857'}">${esc(nilai)}</td></tr>`
  }).join('')
  return `<div style="font-size:12px"><strong>${esc(id)}</strong><table style="margin-top:4px">${baris}</table></div>`
}

function warnaTitik(props) {
  const jenis = String(props.JENIS ?? '').toLowerCase()
  if (jenis.includes('overlap') && jenis.includes('gap')) return '#7c3aed'
  if (jenis.includes('overlap')) return '#e11d48'
  if (jenis.includes('gap')) return '#d97706'
  return '#0891b2'
}

function FitBounds({ data }) {
  const map = useMap()
  const kunciTerakhir = useRef('')
  useEffect(() => {
    if (!data) return
    const kunci = JSON.stringify(data.bbox ?? data.features?.length ?? 0)
    if (kunci === kunciTerakhir.current) return
    kunciTerakhir.current = kunci
    const batas = L.geoJSON(data).getBounds()
    if (batas.isValid()) map.fitBounds(batas, { padding: [24, 24], maxZoom: 18 })
  }, [data, map])
  return null
}

export default function ResultsMap({ jobId, layers }) {
  const tersedia = useMemo(() => new Set(layers.map((l) => l.name)), [layers])
  const bawaan = useMemo(() => {
    const awal = ['persil']
    if (tersedia.has('poin_overlap_gap')) awal.push('poin_overlap_gap')
    return awal.filter((n) => tersedia.has(n))
  }, [tersedia])

  const [terpilih, setTerpilih] = useState(bawaan)
  const [basemap, setBasemap] = useState(false)
  const [data, setData] = useState({}) // nama layer -> FeatureCollection
  const [memuat, setMemuat] = useState({}) // nama layer -> true
  const [gagal, setGagal] = useState({}) // nama layer -> pesan
  const diminta = useRef(new Set())

  useEffect(() => {
    setTerpilih((cur) => (cur.length ? cur : bawaan))
  }, [bawaan])

  // Muat layer yang dicentang dan belum pernah dimuat (hasil di-cache selama peta tampil).
  useEffect(() => {
    terpilih.forEach((nama) => {
      if (diminta.current.has(nama)) return
      diminta.current.add(nama)
      setMemuat((m) => ({ ...m, [nama]: true }))
      api
        .geojsonLayer(jobId, nama)
        .then((hasil) => {
          const obj = typeof hasil === 'string' ? JSON.parse(hasil) : hasil
          if (!geojsonValid(obj)) throw new Error(`Respons layer ${nama} bukan GeoJSON yang valid.`)
          setData((d) => ({ ...d, [nama]: obj }))
        })
        .catch((err) => {
          diminta.current.delete(nama) // boleh dicoba lagi bila dicentang ulang
          setGagal((g) => ({ ...g, [nama]: pesanError(err, 'Terjadi kesalahan') }))
        })
        .finally(() => setMemuat((m) => ({ ...m, [nama]: false })))
    })
  }, [terpilih, jobId])

  const toggle = (nama) => {
    setGagal((g) => {
      const { [nama]: _, ...sisa } = g
      return sisa
    })
    setTerpilih((cur) => (cur.includes(nama) ? cur.filter((x) => x !== nama) : [...cur, nama]))
  }

  const persil = terpilih.includes('persil') ? data.persil : null
  const titik = terpilih.includes('poin_overlap_gap') ? data.poin_overlap_gap : null
  const sedangMemuat = terpilih.some((n) => memuat[n])
  const daftarGagal = Object.entries(gagal).filter(([n]) => terpilih.includes(n))
  const jumlahVektor = layers.find((l) => l.name === 'vektor_pergeseran_icp')?.feature_count

  return (
    <div className="space-y-3">
      {daftarGagal.length > 0 && (
        <ErrorBanner>
          {daftarGagal.map(([nama, pesan]) => (
            <div key={nama}>Gagal memuat layer <strong>{nama}</strong>: {pesan}</div>
          ))}
        </ErrorBanner>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {layers.map((layer) => {
            const terlaluBesar = layer.feature_count > BATAS_FITUR_PETA
            return (
              <label
                key={layer.name}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${
                  terlaluBesar ? 'cursor-not-allowed border-slate-200 text-slate-300' : 'cursor-pointer border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <input type="checkbox" checked={terpilih.includes(layer.name)} disabled={terlaluBesar} onChange={() => toggle(layer.name)} />
                <span>{layer.name.replaceAll('_', ' ')}</span>
                <small className="text-slate-400">{angka(layer.feature_count)}</small>
              </label>
            )
          })}
        </div>
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600">
          <input type="checkbox" checked={basemap} onChange={(e) => setBasemap(e.target.checked)} />
          Basemap online
        </label>
      </div>

      {basemap && (
        <Notice tone="warning">
          Basemap online mengirim koordinat tampilan ke penyedia peta pihak ketiga. Gunakan hanya bila kebijakan data mengizinkan.
        </Notice>
      )}

      <div className="relative h-[480px] overflow-hidden rounded-lg border border-slate-200">
        <MapContainer center={[-6.9, 107.55]} zoom={13} scrollWheelZoom style={{ height: '100%', width: '100%' }}>
          {basemap && (
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
          )}
          <ScaleControl position="bottomleft" />
          <FitBounds data={persil ?? null} />

          {persil && (
            <Pembatas>
              <GeoJSON
                key={`persil-${persil.features?.length ?? 0}`}
                data={persil}
                style={(f) => {
                  const buruk = adaAnomali(f?.properties ?? {})
                  return {
                    color: buruk ? '#be123c' : '#047857',
                    weight: buruk ? 1.1 : 0.8,
                    fillColor: buruk ? '#fb7185' : '#34d399',
                    fillOpacity: 0.32,
                  }
                }}
                onEachFeature={(f, layer) => layer.bindPopup(popupPersil(f.properties ?? {}))}
              />
            </Pembatas>
          )}

          {titik && (
            <Pembatas>
              <GeoJSON
                key={`og-${titik.features?.length ?? 0}`}
                data={titik}
                pointToLayer={(f, latlng) =>
                  L.circleMarker(latlng, { radius: 4, weight: 1, color: '#ffffff', fillColor: warnaTitik(f.properties ?? {}), fillOpacity: 0.9 })
                }
                onEachFeature={(f, layer) => {
                  const p = f.properties ?? {}
                  layer.bindPopup(
                    `<div style="font-size:12px"><strong>${esc(p.JENIS ?? 'OG')}</strong><br/>ID: ${esc(p.ID_PERSIL_1 ?? p.ID_PERSIL_ ?? '—')}<br/>Blok: ${esc(p.ID_BLOK ?? '—')}</div>`,
                  )
                }}
              />
            </Pembatas>
          )}
        </MapContainer>

        {sedangMemuat && (
          <div className="pointer-events-none absolute inset-0 z-[500] flex items-center justify-center bg-white/60">
            <Spinner label="Memuat layer peta..." />
          </div>
        )}
        {!sedangMemuat && terpilih.length === 0 && (
          <div className="pointer-events-none absolute inset-0 z-[500] flex items-center justify-center gap-2 bg-white/70 text-sm text-slate-500">
            <MapPinned size={20} /> Pilih layer untuk ditampilkan.
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5"><i className="inline-block h-3 w-3 rounded-sm border border-emerald-700 bg-emerald-300" /> Persil normal</span>
        <span className="inline-flex items-center gap-1.5"><i className="inline-block h-3 w-3 rounded-sm border border-rose-700 bg-rose-300" /> Persil anomali</span>
        <span className="inline-flex items-center gap-1.5"><i className="inline-block h-3 w-3 rounded-full bg-rose-600" /> Titik overlap</span>
        <span className="inline-flex items-center gap-1.5"><i className="inline-block h-3 w-3 rounded-full bg-amber-600" /> Titik gap</span>
        <span className="inline-flex items-center gap-1.5 text-slate-400">
          <Layers size={14} /> Vektor ICP ({jumlahVektor != null ? angka(jumlahVektor) : '—'}) tidak dimuat di peta karena ukurannya besar.
        </span>
      </div>
    </div>
  )
}
