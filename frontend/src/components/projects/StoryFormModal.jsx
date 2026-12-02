import { useEffect, useState } from 'react'
import { X } from 'lucide-react'

function StoryFormModal({ story, users, usersLoading, usersError, onClose, onSave }) {
  const [values, setValues] = useState({
    title: story?.title || '',
    description: story?.description || '',
    priority: story?.priority || 'medium',
    status: story?.status || 'backlog',
    assignee_id: story?.assignee_id ? String(story.assignee_id) : '',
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
    const title = values.title.trim()
    const priority = values.priority.trim()
    const status = values.status.trim()

    if (!title) {
      setError('Story title is required.')
      return
    }
    if (title.length > 200) {
      setError('Story title must be 200 characters or fewer.')
      return
    }
    if (!priority || priority.length > 20) {
      setError('Priority is required and must be 20 characters or fewer.')
      return
    }
    if (!status || status.length > 40) {
      setError('Status is required and must be 40 characters or fewer.')
      return
    }

    setSaving(true)
    setError('')
    try {
      await onSave({
        title,
        description: values.description.trim() || null,
        priority,
        status,
        assignee_id: values.assignee_id ? Number(values.assignee_id) : null,
      })
    } catch (saveError) {
      setError(
        saveError.response?.data?.error?.message ||
          saveError.message ||
          'The story could not be saved.',
      )
    } finally {
      setSaving(false)
    }
  }

  const hasCurrentAssignee =
    story?.assignee_id && !users.some((user) => user.id === story.assignee_id)

  return (
    <div
      className="project-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose()
      }}
    >
      <section
        className="project-form-dialog story-form-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="story-form-title"
      >
        <div className="project-dialog-heading">
          <div>
            <span className="project-dialog-eyebrow">
              {story ? 'STORY DETAILS' : 'PROJECT BACKLOG'}
            </span>
            <h2 id="story-form-title">{story ? 'Edit user story' : 'Create a user story'}</h2>
            <p>
              {story
                ? 'Update the story details and assignment.'
                : 'Describe a piece of work for this project.'}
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
            <span>Story title <b aria-hidden="true">*</b></span>
            <input
              autoFocus
              name="title"
              type="text"
              value={values.title}
              onChange={updateValue}
              maxLength={200}
              placeholder="e.g. As a user, I want to..."
              required
            />
            <small>{values.title.length}/200 characters</small>
          </label>

          <label className="project-form-field">
            <span>Description</span>
            <textarea
              name="description"
              value={values.description}
              onChange={updateValue}
              rows={3}
              placeholder="Add context or acceptance notes..."
            />
          </label>

          <div className="story-form-fields">
            <label className="project-form-field">
              <span>Priority <b aria-hidden="true">*</b></span>
              <input
                name="priority"
                type="text"
                list="story-priority-options"
                value={values.priority}
                onChange={updateValue}
                maxLength={20}
                required
              />
              <datalist id="story-priority-options">
                <option value="low" />
                <option value="medium" />
                <option value="high" />
                <option value="critical" />
              </datalist>
            </label>
            <label className="project-form-field">
              <span>Status <b aria-hidden="true">*</b></span>
              <input
                name="status"
                type="text"
                list="story-status-options"
                value={values.status}
                onChange={updateValue}
                maxLength={40}
                required
              />
              <datalist id="story-status-options">
                <option value="backlog" />
                <option value="in_progress" />
                <option value="done" />
              </datalist>
            </label>
          </div>

          <label className="project-form-field">
            <span>Assigned member</span>
            <select
              name="assignee_id"
              value={values.assignee_id}
              onChange={updateValue}
              disabled={usersLoading}
            >
              <option value="">{usersLoading ? 'Loading members...' : 'Unassigned'}</option>
              {hasCurrentAssignee && (
                <option value={String(story.assignee_id)}>
                  Member #{story.assignee_id} (not in member list)
                </option>
              )}
              {users.map((user) => (
                <option key={user.id} value={String(user.id)}>
                  {user.name} · {user.role}
                </option>
              ))}
            </select>
            {usersError && (
              <small className="story-assignee-help">
                Member list unavailable. You can still save the story without changing its assignment.
              </small>
            )}
          </label>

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
              {saving ? 'Saving...' : story ? 'Save changes' : 'Create story'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

export default StoryFormModal
