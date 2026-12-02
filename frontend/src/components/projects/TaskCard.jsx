import { useState } from 'react'
import { CalendarDays, Pencil, Trash2, UserRound } from 'lucide-react'

const taskStatuses = [
  { value: 'todo', label: 'To Do' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'done', label: 'Done' },
]

function displayLabel(value) {
  return String(value)
    .replaceAll('_', ' ')
    .replaceAll('-', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function formatDueDate(value) {
  if (!value) return 'No due date'
  const date = new Date(`${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date)
}

function TaskCard({ task, assignee, listLoading, onEdit, onDelete, onStatusChange }) {
  const [updatingStatus, setUpdatingStatus] = useState(false)
  const [statusError, setStatusError] = useState('')
  const priorityClass = task.priority.toLowerCase().replace(/[^a-z0-9-]/g, '-')
  const knownStatus = taskStatuses.some((status) => status.value === task.status)

  const changeStatus = async (event) => {
    const status = event.target.value
    if (status === task.status) return
    setUpdatingStatus(true)
    setStatusError('')
    try {
      await onStatusChange(task, status)
    } catch (error) {
      setStatusError(
        error.response?.data?.error?.message ||
          error.message ||
          'Could not update task status.',
      )
    } finally {
      setUpdatingStatus(false)
    }
  }

  return (
    <article className="task-card">
      <div className="task-card-heading">
        <div className="task-card-title-block">
          <span className="task-id">TASK #{task.id}</span>
          <h5>{task.title}</h5>
        </div>
        <span className={`story-priority priority-${priorityClass}`}>
          {displayLabel(task.priority)}
        </span>
      </div>
      {task.description && <p className="task-description">{task.description}</p>}
      <div className="task-card-footer">
        <label className="task-status-control">
          <select
            value={task.status}
            onChange={changeStatus}
            disabled={updatingStatus || listLoading || !task.can_update}
            aria-label={`Status for ${task.title}`}
          >
            {!knownStatus && <option value={task.status}>{displayLabel(task.status)}</option>}
            {taskStatuses.map((status) => (
              <option key={status.value} value={status.value}>{status.label}</option>
            ))}
          </select>
          {updatingStatus && <span className="task-status-saving">Saving...</span>}
        </label>
        <span className="task-meta-item">
          <UserRound size={13} aria-hidden="true" />
          {assignee?.name || task.assignee_name || (task.assignee_id ? `Member #${task.assignee_id}` : 'Unassigned')}
        </span>
        <span className={`task-meta-item${task.due_date ? '' : ' is-empty'}`}>
          <CalendarDays size={13} aria-hidden="true" />
          {formatDueDate(task.due_date)}
        </span>
        {task.can_manage && (
          <div className="task-actions">
            <button
              className="task-icon-button"
              type="button"
              onClick={() => onEdit(task)}
              disabled={listLoading}
              aria-label={`Edit task ${task.title}`}
            >
              <Pencil size={13} aria-hidden="true" />
              Edit
            </button>
            <button
              className="task-icon-button task-icon-delete"
              type="button"
              onClick={() => onDelete(task)}
              disabled={listLoading}
              aria-label={`Delete task ${task.title}`}
            >
              <Trash2 size={13} aria-hidden="true" />
              Delete
            </button>
          </div>
        )}
      </div>
      {statusError && <p className="task-status-error" role="alert">{statusError}</p>}
    </article>
  )
}

export default TaskCard
