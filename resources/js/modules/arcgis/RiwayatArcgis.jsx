import { AlertTriangle, FileArchive, FolderOpen, History, Loader2, Trash2 } from 'lucide-react'
import { formatNumber } from '../../utils/format.js'

const tgl = (iso) => (iso ? new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '')
const ukuran = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)

/** Ringkas per baris: berapa jenis anomali yang dibandingkan dan rata-rata kesepakatan per jenis. */
function ringkasJenis(ringkasan) {
  const ok = (ringkasan || []).filter((o) => o.status === 'ok' && o.po != null)
  if (!ok.length) return null
  const rata = ok.reduce((a, o) => a + o.po, 0) / ok.length
  return { n: ok.length, rata: `${(rata * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%` }
}

const Chip = ({ children, tone = 'slate' }) => (
  <span className={`inline-flex items-center text-[10px] px-1.5 py-0.5 rounded ${tone === 'blue' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'}`}>{children}</span>
)

/** Daftar hasil validasi ArcGIS yang pernah disimpan: buka lagi atau hapus. Gaya sama dengan riwayat di Analisis Perbandingan. */
export default function RiwayatArcgis({ items, memuat, error, aktifId, bukaId, hapusId, onBuka, onHapus }) {
  return (
    <section className="card">
      <header className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-slate-100">
        <History size={16} className="text-slate-500" />
        <h2 className="font-semibold text-slate-800 text-sm mr-auto">Riwayat validasi ArcGIS</h2>
        <span className="text-xs text-slate-500">{formatNumber(items.length)} hasil tersimpan</span>
      </header>

      {error && <p className="px-4 pt-3 flex items-start gap-2 text-sm text-red-700"><AlertTriangle size={16} className="shrink-0 mt-0.5" />{error}</p>}

      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 text-slate-600 text-xs">
            <tr>
              <th className="text-left font-semibold px-3 py-2">Judul dan berkas</th>
              <th className="text-right font-semibold px-3 py-2">Persil berpasangan</th>
              <th className="text-left font-semibold px-3 py-2">Ringkasan</th>
              <th className="text-left font-semibold px-3 py-2">Disimpan</th>
              <th className="text-right font-semibold px-3 py-2">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {memuat && (
              <tr><td colSpan={5} className="px-3 py-8 text-center text-slate-400"><Loader2 size={16} className="inline animate-spin mr-2" />Memuat…</td></tr>
            )}
            {!memuat && items.length === 0 && (
              <tr><td colSpan={5} className="px-3 py-8 text-center text-slate-400">Belum ada hasil yang disimpan. Setelah perbandingan selesai, pilih &quot;Simpan hasil&quot; di halaman hasil; hasilnya muncul di sini.</td></tr>
            )}
            {!memuat && items.map((r) => {
              const aktif = r.id === aktifId
              const rj = ringkasJenis(r.ringkasan)
              const sibuk = bukaId === r.id || hapusId === r.id
              return (
                <tr key={r.id} className={aktif ? 'bg-blue-50/60' : 'hover:bg-slate-50'}>
                  <td className="px-3 py-2 max-w-[380px]">
                    <span className="inline-flex items-center gap-2 text-slate-800 font-medium">
                      <FileArchive size={14} className="text-slate-400 shrink-0" />{r.judul}
                    </span>
                    {aktif && <span className="ml-2"><Chip tone="blue">sedang dibuka</Chip></span>}
                    <p className="mt-0.5 text-[11px] text-slate-500 font-mono break-all">(1) {r.nama_berkas_1} · (2) {r.nama_berkas_2}</p>
                    <p className="mt-1 flex flex-wrap gap-1.5">
                      <Chip>{r.mode_sumber === 'project' ? `project, ${r.sumber === 'cleansing' ? 'data cleansing' : 'sebelum cleansing'}` : 'berkas unggahan'}</Chip>
                    </p>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                    {formatNumber(r.pasang)}
                    <p className="text-[11px] text-slate-400">dari {formatNumber(r.jumlah_persil_1)} persil</p>
                  </td>
                  <td className="px-3 py-2 text-slate-600 text-xs">
                    {rj ? <>{rj.n} jenis dibandingkan<p className="text-[11px] text-slate-400">kesepakatan rata-rata {rj.rata}</p></> : <span className="text-slate-400">—</span>}
                  </td>
                  <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                    {tgl(r.dibuat_pada)}
                    <p className="text-[11px] text-slate-400">{r.pengguna ? `oleh ${r.pengguna} · ` : ''}{ukuran(r.ukuran_bytes || 0)}</p>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => onBuka(r.id)} disabled={sibuk}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 text-blue-700 text-xs font-medium hover:bg-blue-50 disabled:opacity-60">
                        {bukaId === r.id ? <Loader2 size={13} className="animate-spin" /> : <FolderOpen size={13} />}
                        {bukaId === r.id ? 'Membuka…' : 'Buka'}
                      </button>
                      <button type="button" onClick={() => onHapus(r)} disabled={sibuk} title="Hapus dari riwayat"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-medium hover:bg-red-50 disabled:opacity-60">
                        {hapusId === r.id ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />} Hapus
                      </button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
