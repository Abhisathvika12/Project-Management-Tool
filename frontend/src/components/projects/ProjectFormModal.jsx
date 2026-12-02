import { useEffect, useState } from 'react'
import { CalendarDays, X } from 'lucide-react'

const statusOptions = [
  { value: 'planning', label: 'Planning' },
  { value: 'active', label: 'Active' },
  { value: 'on_hold', label: 'On hold' },
  { value: 'completed', label: 'Completed' },
]

function ProjectFormModal({ project, onClose, onSave }) {
  const [values, setValues] = useState({
    name: project?.name || '',
    description: project?.description || '',
    status: project?.status || 'planning',
    start_date: project?.start_date || '',
    end_date: project?.end_date || '',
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
    const name = values.name.trim()
    if (!name) {
      setError('Project name is required.')
      return
    }
    if (name.length > 160) {
      setError('Project name must be 160 characters or fewer.')
      return
    }
    if (
      values.start_date &&
      values.end_date &&
      values.end_date < values.start_date
    ) {
      setError('End date must be on or after the start date.')
      return
    }

    setSaving(true)
    setError('')
    try {
      await onSave({
        name,
        description: values.description.trim() || null,
        status: values.status,
        start_date: values.start_date || null,
        end_date: values.end_date || null,
      })
    } catch (saveError) {
      setError(
        saveError.response?.data?.error?.message ||
          saveError.message ||
          'The project could not be saved.',
      )
    } finally {
      setSaving(false)
    }
  }

  const knownStatus = statusOptions.some((option) => option.value === values.status)

  return (
    <div
      className="project-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose()
      }}
    >
      <section
        className="project-form-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="project-form-title"
      >
        <div className="project-dialog-heading">
          <div>
            <span className="project-dialog-eyebrow">
              {project ? 'PROJECT SETTINGS' : 'GET STARTED'}
            </span>
            <h2 id="project-form-title">{project ? 'Edit project' : 'Create a project'}</h2>
            <p>
              {project
                ? 'Update the details for this project.'
                : "Set up a space for your team's work."}
            </p>
          </div>
          <button
            className="project-dialog-close"
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close dialog"
          >
            <X size={18} />
          </button>
        </div>

        <form className="project-form" onSubmit={submitForm}>
          <label className="project-form-field">
            <span>Project name <b aria-hidden="true">*</b></span>
            <input
              autoFocus
              name="name"
              type="text"
              value={values.name}
              onChange={updateValue}
              maxLength={160}
              placeholder="e.g. Website redesign"
              required
            />
            <small>{values.name.length}/160 characters</small>
          </label>

          <label className="project-form-field">
            <span>Description</span>
            <textarea
              name="description"
              value={values.description}
              onChange={updateValue}
              rows={3}
              placeholder="What is this project about?"
            />
          </label>

          <label className="project-form-field">
            <span>Status</span>
            <select name="status" value={values.status} onChange={updateValue} required>
              {!knownStatus && <option value={values.status}>{values.status}</option>}
              {statusOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>

          <div className="project-form-dates">
            <label className="project-form-field">
              <span><CalendarDays size={14} aria-hidden="true" /> Start date</span>
              <input
                name="start_date"
                type="date"
                value={values.start_date}
                onChange={updateValue}
              />
            </label>
            <label className="project-form-field">
              <span><CalendarDays size={14} aria-hidden="true" /> End date</span>
              <input
                name="end_date"
                type="date"
                value={values.end_date}
                min={values.start_date || undefined}
                onChange={updateValue}
              />
            </label>
          </div>

          {error && (
            <div className="project-form-error" role="alert">
              <span>{error}</span>
            </div>
          )}

          <div className="project-form-actions">
            <button
              className="project-cancel-button"
              type="button"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button className="create-project-button" type="submit" disabled={saving}>
              {saving ? 'Saving...' : project ? 'Save changes' : 'Create project'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

export default ProjectFormModal
