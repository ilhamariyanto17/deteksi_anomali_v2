import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Pemuat data sederhana (pengganti react-query, supaya tidak menambah dependensi).
 *  - `fn`        : fungsi async yang mengembalikan data
 *  - `deps`      : dimuat ulang saat berubah
 *  - `interval`  : ms, atau fungsi (data) => ms | false untuk polling (mis. job yang sedang jalan)
 *  - `enabled`   : false = jangan memuat
 * Mengembalikan { data, error, loading, reload }. `loading` hanya true pada pemuatan pertama;
 * polling dan reload() memperbarui data diam-diam tanpa mengosongkan tampilan.
 */
export function useAsync(fn, deps = [], { interval = null, enabled = true } = {}) {
  const [state, setState] = useState({ data: undefined, error: null, loading: enabled })
  const [tick, setTick] = useState(0)
  const fnRef = useRef(fn)
  const intervalRef = useRef(interval)
  const dataRef = useRef(undefined)
  const keyRef = useRef(null)
  fnRef.current = fn
  intervalRef.current = interval

  const reload = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    if (!enabled) {
      setState((s) => ({ ...s, loading: false }))
      return undefined
    }
    let hidup = true
    let timer = null

    const jalankan = async () => {
      if (dataRef.current === undefined) setState((s) => ({ ...s, loading: true }))
      try {
        const data = await fnRef.current()
        if (!hidup) return
        dataRef.current = data
        setState({ data, error: null, loading: false })
        const ms = typeof intervalRef.current === 'function' ? intervalRef.current(data) : intervalRef.current
        if (ms) timer = setTimeout(jalankan, ms)
      } catch (error) {
        if (!hidup) return
        setState((s) => ({ data: s.data, error, loading: false }))
        // Gangguan sesaat saat polling tidak menghentikan pembaruan.
        if (intervalRef.current && dataRef.current !== undefined) timer = setTimeout(jalankan, 5000)
      }
    }

    // Ganti dependensi = data lama tidak relevan lagi. reload() (tick) sengaja TIDAK mengosongkan.
    const kunci = JSON.stringify(deps)
    if (keyRef.current !== kunci) {
      keyRef.current = kunci
      dataRef.current = undefined
      setState({ data: undefined, error: null, loading: true })
    }
    jalankan()
    return () => {
      hidup = false
      if (timer) clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, enabled, tick])

  return { ...state, reload }
}
