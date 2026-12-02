import { Bell, Check, ChevronDown, LogOut, RefreshCw, UserRound } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth.js'
import { fetchNotifications, markNotificationRead } from '../services/notifications.js'

const pageTitles = {
  '/': 'Dashboard',
  '/projects': 'Projects',
  '/stories': 'Stories',
  '/my-tasks': 'My Tasks',
  '/board': 'Board',
  '/team': 'Team',
  '/reports': 'Reports',
}

function Header() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const [logoutError, setLogoutError] = useState('')
  const [notifications, setNotifications] = useState([])
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [notificationsError, setNotificationsError] = useState('')
  const [notificationsLoading, setNotificationsLoading] = useState(false)
  const [markingId, setMarkingId] = useState(null)
  const title =
    pageTitles[pathname] ||
    (pathname.startsWith('/projects/') ? 'Project details' : 'Dashboard')

  const loadNotifications = useCallback(async (signal) => {
    setNotificationsLoading(true)
    setNotificationsError('')
    try {
      const response = await fetchNotifications(signal)
      const envelope = response?.data
      if (envelope?.success !== true || !Array.isArray(envelope.data)) {
        throw new Error(envelope?.error?.message || 'The notification response was invalid.')
      }
      if (!signal?.aborted) setNotifications(envelope.data)
    } catch (error) {
      if (!signal?.aborted) {
        setNotificationsError(
          error.response?.data?.error?.message ||
            error.message ||
            'Notifications could not be loaded.',
        )
      }
    } finally {
      if (!signal?.aborted) setNotificationsLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    Promise.resolve().then(() => {
      if (!controller.signal.aborted) loadNotifications(controller.signal)
    })
    const intervalId = window.setInterval(() => loadNotifications(), 30000)
    return () => {
      controller.abort()
      window.clearInterval(intervalId)
    }
  }, [loadNotifications])

  const unreadCount = notifications.filter((item) => !item.read_at).length

  const openNotification = async (item) => {
    setNotificationsError('')
    if (!item.read_at) {
      setMarkingId(item.id)
      let markedRead = false
      try {
        const response = await markNotificationRead(item.id)
        const envelope = response?.data
        if (envelope?.success !== true || !envelope.data?.read_at) {
          throw new Error(envelope?.error?.message || 'The notification could not be marked as read.')
        }
        setNotifications((current) =>
          current.map((notification) =>
            notification.id === item.id ? envelope.data : notification,
          ),
        )
        markedRead = true
      } catch (error) {
        setNotificationsError(
          error.response?.data?.error?.message ||
            error.message ||
            'The notification could not be marked as read.',
        )
      } finally {
        setMarkingId(null)
      }
      if (!markedRead) return
    }
    setNotificationsOpen(false)
    navigate(`/projects/${item.project_id}`)
  }

  const notificationText = (item) => {
    if (item.event_type === 'project_added') {
      return `You were added to ${item.project_name}.`
    }
    if (item.event_type === 'task_assigned') {
      return `You were assigned ${item.entity_title || 'a task'} in ${item.project_name}.`
    }
    return `There is an update in ${item.project_name}.`
  }

  const formatNotificationTime = (value) => {
    if (!value) return ''
    const timestamp = /(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? value : `${value}Z`
    const date = new Date(timestamp)
    return Number.isNaN(date.getTime())
      ? ''
      : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
  }

  const handleLogout = async () => {
    setLogoutError('')
    try {
      await logout()
    } catch (error) {
      setLogoutError(error.response?.data?.error?.message || 'Could not end the session cleanly.')
    }
  }

  return (
    <header className="topbar">
      <div className="topbar-heading">
        <span className="topbar-overline">WORKSPACE</span>
        <h1>{title}</h1>
      </div>

      <div className="topbar-actions">
        <div className="notification-menu">
          <button
            className="icon-button notification-button"
            type="button"
            aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
            aria-expanded={notificationsOpen}
            aria-controls="notification-popover"
            onClick={() => setNotificationsOpen((open) => !open)}
          >
            <Bell size={19} strokeWidth={1.8} />
            {unreadCount > 0 && (
              <span className="notification-count">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>
          {notificationsOpen && (
            <section className="notification-popover" id="notification-popover" aria-label="Notifications">
              <div className="notification-popover-heading">
                <div>
                  <strong>Notifications</strong>
                  <span>{unreadCount ? `${unreadCount} unread` : 'You’re all caught up'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => loadNotifications()}
                  disabled={notificationsLoading}
                  aria-label="Refresh notifications"
                  title="Refresh notifications"
                >
                  <RefreshCw size={14} className={notificationsLoading ? 'is-spinning' : ''} />
                </button>
              </div>
              {notificationsError && (
                <div className="notification-error" role="alert">{notificationsError}</div>
              )}
              {notificationsLoading && notifications.length === 0 ? (
                <p className="notification-empty">Loading notifications...</p>
              ) : notifications.length ? (
                <ul className="notification-list">
                  {notifications.map((item) => (
                    <li key={item.id}>
                      <button
                        className={`notification-item${item.read_at ? '' : ' is-unread'}`}
                        type="button"
                        onClick={() => openNotification(item)}
                        disabled={markingId === item.id}
                      >
                        <span className="notification-item-icon">
                          {item.read_at ? <Check size={15} /> : <Bell size={15} />}
                        </span>
                        <span className="notification-item-copy">
                          <strong>{notificationText(item)}</strong>
                          <small>
                            {item.actor_name ? `By ${item.actor_name} · ` : ''}
                            {formatNotificationTime(item.created_at)}
                          </small>
                        </span>
                        {!item.read_at && <span className="notification-unread-dot" />}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : notificationsError ? null : (
                <p className="notification-empty">Project additions and task assignments will appear here.</p>
              )}
            </section>
          )}
        </div>

        <button className="profile-button" type="button" aria-label="Your profile menu">
          <span className="profile-avatar"><UserRound size={18} /></span>
          <span className="profile-copy">
            <span className="profile-name">{user?.name || 'Your profile'}</span>
            <span className="profile-role">
              {user?.role === 'team_leader' ? 'Team Leader' : 'Team Member'}
            </span>
          </span>
          <ChevronDown size={16} className="profile-chevron" aria-hidden="true" />
        </button>
        <button
          className="icon-button"
          type="button"
          onClick={handleLogout}
          aria-label="Sign out"
          title={logoutError || 'Sign out'}
        >
          <LogOut size={18} strokeWidth={1.8} />
        </button>
      </div>
    </header>
  )
}

export default Header
