import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/useAuth.js'

export function RequireAuth({ children }) {
  const { user, loading, error, retryUser } = useAuth()
  const location = useLocation()

  if (loading) {
    return <div className="auth-route-state" role="status">Checking your account...</div>
  }
  if (error) {
    return (
      <div className="auth-route-state" role="alert">
        <p>{error}</p>
        <button type="button" onClick={retryUser}>Try again</button>
      </div>
    )
  }
  if (!user) {
    return <Navigate to="/welcome" replace state={{ from: location }} />
  }
  return children
}

export function PublicOnly({ children }) {
  const { user, loading } = useAuth()
  if (loading) return <div className="auth-route-state" role="status">Loading your workspace...</div>
  if (user) return <Navigate to={user.role === 'team_member' ? '/my-tasks' : '/'} replace />
  return children
}
