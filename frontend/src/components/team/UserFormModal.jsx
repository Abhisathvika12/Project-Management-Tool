import { useEffect, useState } from 'react'
import { X } from 'lucide-react'

function UserFormModal({ user, onClose, onSave }) {
  const [values, setValues] = useState({
    name: user?.name || '',
    email: user?.email || '',
    role: user?.role || 'member',
  })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !saving) onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose, saving])

  const updateValue = (event) => {
    const { name, value } = event.target
    setValues((current) => ({ ...current, [name]: value }))
    setError('')
  }

  const submitForm = async (event) => {
    event.preventDefault()
    const valuesToSave = {
      name: values.name.trim(),
      email: values.email.trim(),
      role: values.role.trim(),
    }
    if (!valuesToSave.name) {
      setError('Name is required.')
      return
    }
    if (valuesToSave.name.length > 120) {
      setError('Name must be 120 characters or fewer.')
      return
    }
    if (!valuesToSave.email) {
      setError('Email is required.')
      return
    }
    if (valuesToSave.email.length > 254) {
      setError('Email must be 254 characters or fewer.')
      return
    }
    if (!valuesToSave.role) {
      setError('Role is required.')
      return
    }
    if (valuesToSave.role.length > 40) {
      setError('Role must be 40 characters or fewer.')
      return
    }

    setSaving(true)
    setError('')
    try {
      await onSave(valuesToSave)
    } catch (saveError) {
      setError(
        saveError.response?.data?.error?.message ||
          saveError.message ||
          'The team member could not be saved.',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="team-dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose()
      }}
    >
      <section
        className="team-form-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="team-form-title"
      >
        <div className="team-dialog-heading">
          <div>
            <span className="team-dialog-eyebrow">
              {user ? 'MEMBER DETAILS' : 'GROW YOUR TEAM'}
            </span>
            <h2 id="team-form-title">{user ? 'Edit team member' : 'Add a team member'}</h2>
            <p>
              {user
                ? "Update this member's name, email, or role."
                : 'Add a collaborator to make them available for assignments.'}
            </p>
          </div>
          <button
            className="team-dialog-close"
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close dialog"
          >
            <X size={18} />
          </button>
        </div>

        <form className="team-form" onSubmit={submitForm}>
          <label className="team-form-field">
            <span>Name <b aria-hidden="true">*</b></span>
            <input
              autoFocus
              name="name"
              type="text"
              value={values.name}
              onChange={updateValue}
              maxLength={120}
              autoComplete="name"
              placeholder="e.g. Alex Morgan"
              required
            />
          </label>

          <label className="team-form-field">
            <span>Email <b aria-hidden="true">*</b></span>
            <input
              name="email"
              type="email"
              value={values.email}
              onChange={updateValue}
              maxLength={254}
              autoComplete="email"
              placeholder="alex@example.com"
              required
            />
          </label>

          <label className="team-form-field">
            <span>Role <b aria-hidden="true">*</b></span>
            <input
              name="role"
              type="text"
              value={values.role}
              onChange={updateValue}
              maxLength={40}
              placeholder="e.g. member"
              required
            />
          </label>

          {error && <div className="team-form-error" role="alert">{error}</div>}

          <div className="team-dialog-actions">
            <button
              className="team-cancel-button"
              type="button"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button className="team-submit-button" type="submit" disabled={saving}>
              {saving ? 'Saving...' : user ? 'Save changes' : 'Add member'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

export default UserFormModal
