export default function Tentang() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12">
      <h1 className="text-2xl font-extrabold text-slate-900 mb-4">Tentang Kami</h1>
      <div className="prose prose-slate max-w-none text-sm text-slate-600 leading-relaxed space-y-4">
        <p>
          GeoDashboard Anomali Bidang Tanah adalah sistem yang dikembangkan untuk mendukung
          Kementerian ATR/BPN dalam menjaga kualitas dan validitas data pertanahan di seluruh
          Indonesia. Sistem ini memanfaatkan analisis spasial dan kecerdasan buatan untuk
          mengidentifikasi potensi ketidaksesuaian pada bidang tanah secara otomatis.
        </p>
        <p>
          Melalui deteksi dini, kantor pertanahan dapat memprioritaskan perbaikan data secara
          lebih efisien, mengurangi risiko sengketa batas bidang, dan meningkatkan kepercayaan
          masyarakat terhadap data pertanahan nasional.
        </p>
        <h2 className="text-base font-semibold text-slate-800 pt-2">Visi</h2>
        <p>Mewujudkan tata kelola pertanahan yang transparan, akurat, dan terpercaya melalui pemanfaatan teknologi geospasial.</p>
        <h2 className="text-base font-semibold text-slate-800 pt-2">Misi</h2>
        <ul className="list-disc pl-5 space-y-1">
          <li>Mendeteksi anomali bidang tanah secara otomatis dan konsisten.</li>
          <li>Menyediakan visualisasi peta yang mudah dipahami oleh publik maupun petugas.</li>
          <li>Mempercepat proses validasi dan perbaikan data pertanahan.</li>
          <li>Mendukung keterbukaan informasi pertanahan bagi masyarakat.</li>
        </ul>
      </div>
    </div>
  )
}
