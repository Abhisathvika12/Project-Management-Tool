import { useEffect, useState } from 'react'
import { CalendarDays, X } from 'lucide-react'

const taskStatuses = [
  { value: 'todo', label: 'To Do' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'done', label: 'Done' },
]

function isValidDate(value) {
  if (!value) return true
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (year < 1) return false

  const parsed = new Date(0)
  parsed.setUTCHours(0, 0, 0, 0)
  parsed.setUTCFullYear(year, month - 1, day)
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  )
}

function TaskFormModal({ task, users, usersLoading, usersError, onClose, onSave }) {
  const [values, setValues] = useState({
    title: task?.title || '',
    description: task?.description || '',
    priority: task?.priority || 'medium',
    status: task?.status || 'todo',
    assignee_id: task?.assignee_id ? String(task.assignee_id) : '',
    due_date: task?.due_date || '',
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
    const status = values.status

    if (!title) {
      setError('Task title is required.')
      return
    }
    if (title.length > 200) {
      setError('Task title must be 200 characters or fewer.')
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
    if (!isValidDate(values.due_date)) {
      setError('Due date must be a valid calendar date.')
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
        due_date: values.due_date || null,
      })
    } catch (saveError) {
      setError(
        saveError.response?.data?.error?.message ||
          saveError.message ||
          'The task could not be saved.',
      )
    } finally {
      setSaving(false)
    }
  }

  const knownStatus = taskStatuses.some((option) => option.value === values.status)
  const hasCurrentAssignee =
    task?.assignee_id && !users.some((user) => user.id === task.assignee_id)

  return (
    <div
      className="project-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose()
      }}
    >
      <section
        className="project-form-dialog task-form-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-form-title"
      >
        <div className="project-dialog-heading">
          <div>
            <span className="project-dialog-eyebrow">
              {task ? 'TASK DETAILS' : 'STORY WORK'}
            </span>
            <h2 id="task-form-title">{task ? 'Edit task' : 'Create a task'}</h2>
            <p>
              {task
                ? 'Update task details, status, or assignment.'
                : 'Break this story into a piece of actionable work.'}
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
            <span>Task title <b aria-hidden="true">*</b></span>
            <input
              autoFocus
              name="title"
              type="text"
              value={values.title}
              onChange={updateValue}
              maxLength={200}
              placeholder="What needs to be done?"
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
              placeholder="Add helpful details..."
            />
          </label>

          <div className="task-form-fields">
            <label className="project-form-field">
              <span>Priority <b aria-hidden="true">*</b></span>
              <input
                name="priority"
                type="text"
                list="task-priority-options"
                value={values.priority}
                onChange={updateValue}
                maxLength={20}
                required
              />
              <datalist id="task-priority-options">
                <option value="low" />
                <option value="medium" />
                <option value="high" />
                <option value="critical" />
              </datalist>
            </label>
            <label className="project-form-field">
              <span>Status <b aria-hidden="true">*</b></span>
              <select name="status" value={values.status} onChange={updateValue} required>
                {!knownStatus && <option value={values.status}>{values.status}</option>}
                {taskStatuses.map((status) => (
                  <option key={status.value} value={status.value}>{status.label}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="task-form-fields">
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
                  <option value={String(task.assignee_id)}>
                    Member #{task.assignee_id} (not in member list)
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
                  Member list unavailable. You can still save the task without changing its assignment.
                </small>
              )}
            </label>
            <label className="project-form-field">
              <span><CalendarDays size={14} aria-hidden="true" /> Due date</span>
              <input
                name="due_date"
                type="date"
                value={values.due_date}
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
              {saving ? 'Saving...' : task ? 'Save changes' : 'Create task'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

export default TaskFormModal
