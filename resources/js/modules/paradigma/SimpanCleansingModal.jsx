import { useEffect, useRef, useState } from 'react'
import { api } from './api.js'
import { angka, formatTanggal, pesanError } from './util.js'
import { Button, ErrorBanner, Field, INPUT_CLASS, Modal, Notice, Spinner } from './ui.jsx'

/**
 * Simpan hasil job PARADIGM-A sebagai Data Plugin: masuk ke Data Sebelum Cleansing (jalur checker / shp_features).
 *
 * Tidak ada pilihan project: server membaca kecamatan + kelurahan dari layer persil lalu
 * menentukan sendiri project tujuannya (yang sudah menyimpan wilayah itu, atau project baru).
 * Langkah: memeriksa -> konfirmasi (teks berbeda bila project sudah punya data) -> hasil.
 */
export default function SimpanCleansingModal({ job, onClose, onSelesai }) {
  const [langkah, setLangkah] = useState('memeriksa') // memeriksa | konfirmasi | hasil
  const [periksa, setPeriksa] = useState(null)
  const [kantah, setKantah] = useState([])
  const [kantahId, setKantahId] = useState('')
  const [sibuk, setSibuk] = useState(false)
  const [error, setError] = useState(null)
  const [hasil, setHasil] = useState(null)
  const tokenRef = useRef(null)
  const selesaiRef = useRef(false)

  useEffect(() => {
    let batal = false
    async function muat() {
      try {
        const data = await api.periksaCleansing(job.id)
        if (batal) {
          api.batalCleansing(data.token)
          return
        }
        tokenRef.current = data.token
        setPeriksa(data)
        if (data.butuh_kantah) setKantah(await api.daftarKantah())
        setLangkah('konfirmasi')
      } catch (err) {
        if (!batal) setError(pesanError(err, 'Hasil job tidak dapat diperiksa.'))
      }
    }
    muat()
    return () => {
      batal = true
      // Popup ditutup tanpa menyimpan: minta server membersihkan file sementaranya.
      if (tokenRef.current && !selesaiRef.current) api.batalCleansing(tokenRef.current)
    }
  }, [job.id])

  const lama = periksa?.data_lama
  const adaData = Boolean(lama?.ada_data)
  const tujuan = periksa?.tujuan

  async function simpan() {
    setSibuk(true)
    setError(null)
    try {
      const data = await api.simpanCleansing({
        token: tokenRef.current,
        ganti: adaData,
        kantah_id: kantahId ? Number(kantahId) : undefined,
      })
      selesaiRef.current = true
      setHasil(data)
      setLangkah('hasil')
      onSelesai?.(data)
    } catch (err) {
      setError(pesanError(err, 'Data Plugin gagal disimpan.'))
    } finally {
      setSibuk(false)
    }
  }

  const ringkasMasuk = periksa
    ? `${angka(periksa.bidang)} persil${periksa.titik > 0 ? ` dan ${angka(periksa.titik)} titik overlap/gap` : ''}`
    : ''
  const wilayahTampil = (periksa?.wilayah ?? []).slice(0, 4).join(', ')
  const wilayahSisa = Math.max(0, (periksa?.wilayah ?? []).length - 4)
  const kantahKurang = Boolean(periksa?.butuh_kantah) && kantahId === ''

  let footer = null
  if (langkah === 'konfirmasi') {
    footer = (
      <>
        <Button kind="ghost" onClick={onClose} disabled={sibuk}>Batal</Button>
        <Button kind={adaData ? 'danger' : 'primary'} onClick={simpan} disabled={sibuk || kantahKurang}>
          {sibuk ? 'Menyimpan...' : adaData ? 'Hapus data lama dan ganti' : 'Ya, masukkan data'}
        </Button>
      </>
    )
  } else if (langkah === 'hasil') {
    footer = <Button onClick={onClose}>Selesai</Button>
  } else if (error) {
    footer = <Button kind="ghost" onClick={onClose}>Tutup</Button>
  }

  return (
    <Modal title="Simpan Data Plugin" onClose={sibuk ? () => {} : onClose} footer={footer}>
      <div className="space-y-4">
        {langkah === 'memeriksa' && !error && (
          <Spinner label="Memeriksa hasil job dan wilayahnya, ini bisa beberapa menit untuk data besar..." />
        )}

        {langkah === 'konfirmasi' && periksa && (
          <>
            {!adaData ? (
              <>
                <p className="text-base font-medium text-slate-900">Apakah Anda ingin memasukkan data ini?</p>
                <p className="text-sm text-slate-600">
                  Wilayah <strong>{wilayahTampil}</strong>{wilayahSisa > 0 ? ` dan ${wilayahSisa} lainnya` : ''} belum
                  tersimpan sebagai Data Sebelum Cleansing. Akan dimasukkan ke project{' '}
                  <strong>{tujuan.nama}</strong>{tujuan.baru ? ' (project baru)' : ''}: {ringkasMasuk}.
                </p>
              </>
            ) : (
              <>
                <p className="text-base font-medium text-slate-900">
                  Apakah Anda ingin menghapus data lama dan menggantinya dengan data ini?
                </p>
                <p className="text-sm text-slate-600">
                  Wilayah <strong>{wilayahTampil}</strong>{wilayahSisa > 0 ? ` dan ${wilayahSisa} lainnya` : ''} sudah
                  tersimpan di project <strong>{tujuan.nama}</strong>.
                </p>
                <Notice tone="warning">
                  <span className="block font-medium">Data lama yang akan dihapus:</span>
                  <span className="block">
                    {angka(lama.bidang)} bidang, {angka(lama.titik)} titik, {angka(lama.vektor)} vektor
                    {lama.terakhir_diunggah ? ` (terakhir diunggah ${formatTanggal(lama.terakhir_diunggah)})` : ''}.
                  </span>
                  {periksa.wilayah_lain > 0 && (
                    <span className="mt-1 block">
                      Project ini juga berisi {angka(periksa.wilayah_lain)} wilayah lain yang tidak ada pada hasil ini, dan ikut terhapus.
                    </span>
                  )}
                </Notice>
                <p className="text-sm text-slate-600">
                  Penggantinya: {ringkasMasuk}. Data validator tidak ikut terhapus. Jika penyimpanan gagal, data lama tetap utuh.
                </p>
              </>
            )}

            {periksa.butuh_kantah && (
              <Field label="Kantah pemilik project baru" required>
                <select className={INPUT_CLASS} value={kantahId} onChange={(e) => setKantahId(e.target.value)}>
                  <option value="">Pilih kantah...</option>
                  {kantah.map((k) => <option key={k.id} value={k.id}>{k.nama}</option>)}
                </select>
              </Field>
            )}

            {sibuk && <Spinner label="Menyimpan, proses ini bisa beberapa menit..." />}
          </>
        )}

        {langkah === 'hasil' && hasil && (
          <>
            <Notice tone="success">{hasil.message}</Notice>
            <p className="text-sm text-slate-600">
              Masuk ke project <strong>{hasil.dataset?.nama}</strong>: {angka(hasil.bidang_masuk)} bidang
              ({angka(hasil.anomali_bidang)} anomali) dan {angka(hasil.titik_masuk)} titik.
            </p>
          </>
        )}

        <ErrorBanner message={error} />
      </div>
    </Modal>
  )
}
