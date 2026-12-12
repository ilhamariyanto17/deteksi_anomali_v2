export default function ProgressBar({ value, colorClass = 'bg-blue-600', trackClass = 'bg-slate-100', height = 'h-2' }) {
  const pct = Math.min(100, Math.max(0, value))

  return (
    <div className={`w-full ${height} ${trackClass} rounded-full overflow-hidden`}>
      <div className={`h-full ${colorClass} rounded-full transition-all`} style={{ width: `${pct}%` }} />
    </div>
  )
}
