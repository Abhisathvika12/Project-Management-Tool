import {
  BarChart3,
  BookOpen,
  BriefcaseBusiness,
  CheckSquare,
  LayoutDashboard,
  Kanban,
  UsersRound,
  Workflow,
} from 'lucide-react'
import { NavLink } from 'react-router-dom'

const navigation = [
  { label: 'Dashboard', to: '/', icon: LayoutDashboard, end: true },
  { label: 'Projects', to: '/projects', icon: BriefcaseBusiness },
  { label: 'Stories', to: '/stories', icon: BookOpen },
  { label: 'My Tasks', to: '/my-tasks', icon: CheckSquare },
  { label: 'Board', to: '/board', icon: Kanban },
  { label: 'Team', to: '/team', icon: UsersRound },
  { label: 'Reports', to: '/reports', icon: BarChart3 },
]

function Sidebar({ user }) {
  const visibleNavigation = navigation.filter(
    (item) => item.to !== '/reports' || user?.role === 'team_leader',
  )

  return (
    <aside className="sidebar">
      <NavLink className="brand" to="/" aria-label="Project management home">
        <span className="brand-mark">
          <Workflow size={21} strokeWidth={2.2} />
        </span>
        <span className="brand-name">Project Management</span>
      </NavLink>

      <div className="workspace-switcher">
        <span className="workspace-avatar">A</span>
        <span className="workspace-copy">
          <span className="workspace-label">WORKSPACE</span>
          <span className="workspace-name">{user?.name || 'My workspace'}</span>
        </span>
        <span className="workspace-menu" aria-hidden="true">⌄</span>
      </div>

      <nav className="sidebar-nav" aria-label="Main navigation">
        <span className="nav-section-label">MENU</span>
        {visibleNavigation.map(({ label, to, icon: Icon, end }) => (
          <NavLink
            key={to}
            className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
            to={to}
            end={end}
            title={label}
          >
            <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-bottom">
        <div className="sidebar-divider" />
        <div className="sidebar-note">
          <span>Plan / Build / Deliver</span>
        </div>
      </div>
    </aside>
  )
}

export default Sidebar
