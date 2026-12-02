import { useEffect, useState } from 'react'
import { ArrowRight, CheckCircle2, Workflow } from 'lucide-react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import api from '../services/api.js'
import { useAuth } from '../context/useAuth.js'
import './AuthPages.css'

function AuthBrand() {
  return (
    <Link className="auth-brand" to="/welcome">
      <span className="auth-brand-mark"><Workflow size={21} /></span>
      <span>Project Management Tool</span>
    </Link>
  )
}

function AuthShell({ children, eyebrow, title, description }) {
  return (
    <main className="auth-page">
      <div className="auth-glow auth-glow-one" />
      <div className="auth-glow auth-glow-two" />
      <div className="auth-topbar"><AuthBrand /><span>AGILE PROJECT WORKSPACE</span></div>
      <section className="auth-card">
        <span className="auth-eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p className="auth-description">{description}</p>
        {children}
      </section>
      <p className="auth-footnote">Plan together. Make progress visible.</p>
    </main>
  )
}

function authError(error) {
  return (
    error.response?.data?.error?.message ||
    error.message ||
    'Something went wrong. Please try again.'
  )
}

function dashboardPath(user) {
  return user?.role === 'team_member' ? '/my-tasks' : '/'
}

function returnPath(location) {
  const pathname = location?.pathname
  if (!pathname?.startsWith('/') || pathname.startsWith('//')) return null
  return `${pathname}${location.search || ''}${location.hash || ''}`
}

export function Welcome() {
  const location = useLocation()
  const requestedLocation = location.state?.from

  return (
    <AuthShell
      eyebrow="A CALMER WAY TO SHIP"
      title={<>Bring your team&apos;s work <span>into focus.</span></>}
      description="Plan projects, share responsibility, and see progress clearly—from the first story to the final task."
    >
      <div className="welcome-highlights">
        <span><CheckCircle2 size={16} /> Shared project visibility</span>
        <span><CheckCircle2 size={16} /> Clear task ownership</span>
        <span><CheckCircle2 size={16} /> Progress your team can trust</span>
      </div>
      <div className="auth-actions">
        <Link
          className="auth-primary-button"
          to="/signup"
          state={{ from: requestedLocation }}
        >
          Get started <ArrowRight size={17} />
        </Link>
        <Link
          className="auth-secondary-button"
          to="/login"
          state={{ from: requestedLocation }}
        >
          Sign in
        </Link>
      </div>
      <p className="auth-form-note">
        Create a Team Leader or Team Member account. Team Leaders can add registered
        members to their projects at any time.
      </p>
    </AuthShell>
  )
}

export function Login() {
  const { login } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [values, setValues] = useState({ email: '', password: '' })
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      const user = await login(values)
      navigate(
        searchParams.get('next') || returnPath(location.state?.from) || dashboardPath(user),
        { replace: true },
      )
    } catch (requestError) {
      setError(authError(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell
      eyebrow="WELCOME BACK"
      title="Sign in to your account"
      description="Use your account to continue to your team workspace."
    >
      <form className="auth-form" onSubmit={submit}>
        <label>
          <span>Email address</span>
          <input
            type="email"
            autoComplete="email"
            maxLength={254}
            value={values.email}
            onChange={(event) => setValues({ ...values, email: event.target.value })}
            placeholder="you@company.com"
            required
          />
        </label>
        <label>
          <span>Password</span>
          <input
            type="password"
            autoComplete="current-password"
            value={values.password}
            onChange={(event) => setValues({ ...values, password: event.target.value })}
            required
          />
        </label>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <button className="auth-primary-button" type="submit" disabled={submitting}>
          {submitting ? 'Signing in...' : 'Sign in'} <ArrowRight size={17} />
        </button>
      </form>
      <p className="auth-switch">
        Need an account? <Link to="/signup">Create one</Link>
      </p>
    </AuthShell>
  )
}

export function Signup() {
  const { register } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const inviteToken = searchParams.get('invite') || ''
  const [invitationState, setInvitationState] = useState({
    token: '',
    invitation: null,
    error: '',
  })
  const invitation = invitationState.token === inviteToken
    ? invitationState.invitation
    : null
  const invitationError = invitationState.token === inviteToken
    ? invitationState.error
    : ''
  const loading = Boolean(inviteToken) && invitationState.token !== inviteToken
  const [values, setValues] = useState({
    name: '',
    email: '',
    password: '',
    confirmation: '',
    role: 'team_member',
  })
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    let active = true
    if (!inviteToken) return () => { active = false }

    const loadInvitation = async () => {
      try {
        const response = await api.get(
          `/api/auth/invitations/${encodeURIComponent(inviteToken)}`,
        )
        if (response.data?.success !== true) throw new Error('The invitation could not be verified.')
        if (active) {
          setInvitationState({
            token: inviteToken,
            invitation: response.data.data,
            error: '',
          })
          setValues((current) => ({
            ...current,
            email: response.data.data.email,
            role: 'team_member',
          }))
        }
      } catch (requestError) {
        if (active) {
          setInvitationState({
            token: inviteToken,
            invitation: null,
            error: authError(requestError),
          })
        }
      }
    }
    loadInvitation()
    return () => { active = false }
  }, [inviteToken])

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    if (values.password !== values.confirmation) {
      setError('The passwords do not match.')
      return
    }
    setSubmitting(true)
    try {
      const details = {
        name: values.name,
        email: values.email,
        password: values.password,
        role: values.role,
      }
      if (inviteToken && invitation) details.invite_token = inviteToken
      const user = await register(details)
      navigate(dashboardPath(user), { replace: true })
    } catch (requestError) {
      setError(authError(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell
      eyebrow={invitation ? 'PROJECT INVITATION' : 'CREATE YOUR ACCOUNT'}
      title={invitation ? 'Join your project team' : 'Create your account'}
      description="Sign up as a Team Leader or Team Member to start working with your team."
    >
      {loading ? (
        <div className="auth-loading" role="status">Verifying project invitation...</div>
      ) : (
        <>
          {invitation && (
            <div className="invitation-summary">
              <span>Invited to</span>
              <strong>{invitation.project_name}</strong>
              <small>{invitation.email}</small>
            </div>
          )}
          <form className="auth-form" onSubmit={submit}>
            {invitationError && (
              <div className="auth-error" role="alert">{invitationError}</div>
            )}
            <label>
              <span>Your name</span>
              <input
                type="text"
                autoComplete="name"
                maxLength={120}
                value={values.name}
                onChange={(event) => setValues({ ...values, name: event.target.value })}
                required
              />
            </label>
            <label>
              <span>Email address</span>
              <input
                type="email"
                autoComplete="email"
                maxLength={254}
                value={values.email}
                onChange={(event) => setValues({ ...values, email: event.target.value })}
                readOnly={Boolean(invitation)}
                required
              />
            </label>
            <label>
              <span>Account role</span>
              <select
                value={values.role}
                onChange={(event) => setValues({ ...values, role: event.target.value })}
                disabled={Boolean(invitation)}
                required
              >
                <option value="team_leader">Team Leader</option>
                <option value="team_member">Team Member</option>
              </select>
            </label>
            <label>
              <span>Password <small>(at least 12 characters)</small></span>
              <input
                type="password"
                autoComplete="new-password"
                minLength={12}
                value={values.password}
                onChange={(event) => setValues({ ...values, password: event.target.value })}
                required
              />
            </label>
            <label>
              <span>Confirm password</span>
              <input
                type="password"
                autoComplete="new-password"
                value={values.confirmation}
                onChange={(event) => setValues({ ...values, confirmation: event.target.value })}
                required
              />
            </label>
            {error && <div className="auth-error" role="alert">{error}</div>}
            <button
              className="auth-primary-button"
              type="submit"
              disabled={submitting}
            >
              {submitting ? 'Creating account...' : 'Create account'} <ArrowRight size={17} />
            </button>
          </form>
        </>
      )}
      <p className="auth-switch">
        Already have an account? <Link to="/login">Sign in</Link>
      </p>
    </AuthShell>
  )
}
