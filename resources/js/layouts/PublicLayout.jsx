import PublicNavbar from '../components/public/PublicNavbar.jsx'
import PublicFooter from '../components/public/PublicFooter.jsx'

export default function PublicLayout({ children }) {
  return (
    <div className="min-h-screen flex flex-col bg-white">
      <PublicNavbar />
      <main className="flex-1">{children}</main>
      <PublicFooter />
    </div>
  )
}
