export default function PageNumberBadge({ number, size = 'md' }) {
  const dims = size === 'sm' ? 'w-5 h-5 text-[11px]' : 'w-6 h-6 text-xs'
  return (
    <span className={`${dims} rounded-md bg-blue-600 text-white font-bold flex items-center justify-center shrink-0`}>
      {number}
    </span>
  )
}
