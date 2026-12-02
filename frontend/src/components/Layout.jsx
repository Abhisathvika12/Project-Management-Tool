import { Outlet } from 'react-router-dom'
import { useAuth } from '../context/useAuth.js'
import Header from './Header.jsx'
import Sidebar from './Sidebar.jsx'

function Layout() {
  const { user } = useAuth()
  return (
    <div className="app-shell">
      <Sidebar user={user} />
      <div className="main-column">
        <Header />
        <main className="page-content">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

export default Layout
