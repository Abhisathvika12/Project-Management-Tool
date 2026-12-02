import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ListFilter,
  RefreshCw,
  Search,
  UserRound,
} from 'lucide-react'
import { fetchTasks, updateTask } from '../services/tasks.js'
import './MyTasks.css'

const editableStatuses = [
  { value: 'todo', label: 'To Do' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'done', label: 'Done' },
]

function readList(response, label) {
  const envelope = response?.data
  if (!envelope || envelope.success !== true || !Array.isArray(envelope.data)) {
    throw new Error(envelope?.error?.message || `The server returned an invalid ${label} list.`)
  }
  return envelope.data
}

function readTask(response) {
  const envelope = response?.data
  if (!envelope || envelope.success !== true || !envelope.data || typeof envelope.data !== 'object') {
    throw new Error(envelope?.error?.message || 'The server returned an invalid task.')
  }
  return envelope.data
}

function errorMessage(error) {
  return (
    error.response?.data?.error?.message ||
    error.message ||
    'Something went wrong while loading tasks.'
  )
}

function displayLabel(value) {
  const normalized = String(value).trim().toLowerCase().replace(/[-\s]+/g, '_')
  const knownLabels = {
    todo: 'To Do',
    to_do: 'To Do',
    in_progress: 'In Progress',
    inprogress: 'In Progress',
    done: 'Done',
    complete: 'Complete',
    completed: 'Completed',
  }
  if (Object.hasOwn(knownLabels, normalized)) return knownLabels[normalized]
  return String(value)
    .replace(/[_-]+/g, ' ')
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

function TaskRow({ task, onStatusChange }) {
  const [updating, setUpdating] = useState(false)
  const [error, setError] = useState('')
  const normalizedPriority = String(task.priority)
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
  const isKnownStatus = editableStatuses.some((status) => status.value === task.status)

  const handleStatusChange = async (event) => {
    const newStatus = event.target.value
    if (newStatus === task.status) return
    setUpdating(true)
    setError('')
    try {
      await onStatusChange(task, newStatus)
    } catch (requestError) {
      setError(errorMessage(requestError))
    } finally {
      setUpdating(false)
    }
  }

  return (
    <article className="my-task-card">
      <div className="my-task-main">
        <div className="my-task-heading">
          <h3>{task.title}</h3>
          <span className={`my-task-priority priority-${normalizedPriority}`}>
            {displayLabel(task.priority)}
          </span>
        </div>
        <p className={`my-task-description${task.description ? '' : ' is-empty'}`}>
          {task.description || 'No description provided.'}
        </p>
        <div className="my-task-context">
          <span title={`Story: ${task.story_title}`}>
            <BookOpen size={14} aria-hidden="true" />
            {task.story_title}
          </span>
          <span title={`Project: ${task.project_name}`}>
            <span className="my-task-project-mark" aria-hidden="true" />
            {task.project_name}
          </span>
        </div>
      </div>

      <div className="my-task-assignee" title={task.assignee_name || 'Unassigned'}>
        <span className="my-task-meta-icon"><UserRound size={15} aria-hidden="true" /></span>
        <span>
          <small>Assignee</small>
          <strong>{task.assignee_name || 'Unassigned'}</strong>
        </span>
      </div>

      <div className="my-task-due-date">
        <span className="my-task-meta-icon"><CalendarDays size={15} aria-hidden="true" /></span>
        <span>
          <small>Due date</small>
          <strong>{formatDueDate(task.due_date)}</strong>
        </span>
      </div>

      <label className="my-task-status-control">
        <span>Status</span>
        <select
          value={task.status}
          onChange={handleStatusChange}
          disabled={updating || !task.can_update}
          aria-label={`Status for ${task.title}`}
        >
          {!isKnownStatus && (
            <option value={task.status}>{displayLabel(task.status)}</option>
          )}
          {editableStatuses.map((status) => (
            <option key={status.value} value={status.value}>{status.label}</option>
          ))}
        </select>
        {updating && <small className="my-task-saving">Saving...</small>}
        {error && <small className="my-task-inline-error" role="alert">{error}</small>}
      </label>
    </article>
  )
}

function TaskSkeleton() {
  return (
    <div className="my-task-list" aria-label="Loading tasks">
      {[0, 1, 2].map((item) => (
        <div className="my-task-card my-task-skeleton" key={item}>
          <span className="my-task-skeleton-title" />
          <span className="my-task-skeleton-description" />
          <span className="my-task-skeleton-meta" />
        </div>
      ))}
    </div>
  )
}

function MyTasks() {
  const [tasks, setTasks] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [priorityFilter, setPriorityFilter] = useState('all')

  const loadTasks = useCallback(async (signal, isRefresh = false) => {
    if (isRefresh) setRefreshing(true)
    else setLoading(true)
    setError('')

    try {
      const response = await fetchTasks({ mine: true }, signal)
      const taskList = readList(response, 'my task')

      if (signal?.aborted) return
      setTasks(taskList)
    } catch (requestError) {
      if (signal?.aborted) return
      setError(errorMessage(requestError))
    } finally {
      if (!signal?.aborted) {
        setLoading(false)
        setRefreshing(false)
      }
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    Promise.resolve().then(() => {
      if (!controller.signal.aborted) loadTasks(controller.signal)
    })
    return () => controller.abort()
  }, [loadTasks])

  const statusOptions = useMemo(
    () => Array.from(new Set((tasks || []).map((task) => task.status).filter(Boolean))),
    [tasks],
  )
  const priorityOptions = useMemo(
    () => Array.from(new Set((tasks || []).map((task) => task.priority).filter(Boolean))),
    [tasks],
  )

  const filteredTasks = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    return (tasks || []).filter((task) => {
      const matchesSearch = !query || task.title.toLocaleLowerCase().includes(query)
      const matchesStatus = statusFilter === 'all' || task.status === statusFilter
      const matchesPriority = priorityFilter === 'all' || task.priority === priorityFilter
      return matchesSearch && matchesStatus && matchesPriority
    })
  }, [priorityFilter, search, statusFilter, tasks])

  const changeTaskStatus = async (task, status) => {
    const response = await updateTask(task.id, { status })
    const updatedTask = readTask(response)
    if (updatedTask.id !== task.id) {
      throw new Error('The server did not confirm the task status change.')
    }
    setTasks((currentTasks) =>
      (currentTasks || []).map((item) =>
        item.id === updatedTask.id ? { ...item, ...updatedTask } : item,
      ),
    )
    setNotice(`"${task.title}" status changed to ${displayLabel(status)}.`)
  }

  const refresh = () => {
    setNotice('')
    loadTasks(undefined, true)
  }

  const clearFilters = () => {
    setSearch('')
    setStatusFilter('all')
    setPriorityFilter('all')
  }

  if (loading) {
    return (
      <div className="page-view my-tasks-page">
        <div className="my-tasks-heading">
          <div>
            <span className="my-tasks-eyebrow">YOUR ASSIGNED WORK</span>
            <h2>My Tasks</h2>
            <p>See your assigned work and update its status.</p>
          </div>
        </div>
        <TaskSkeleton />
      </div>
    )
  }

  if (tasks === null) {
    return (
      <div className="page-view my-tasks-page">
        <div className="my-tasks-heading">
          <div>
            <span className="my-tasks-eyebrow">YOUR ASSIGNED WORK</span>
            <h2>My Tasks</h2>
            <p>See your assigned work and update its status.</p>
          </div>
          <button className="my-tasks-refresh" type="button" onClick={() => loadTasks()}>
            <RefreshCw size={15} aria-hidden="true" />
            Try again
          </button>
        </div>
        <section className="my-tasks-state my-tasks-error-state" role="alert">
          <span className="my-tasks-state-icon"><AlertCircle size={21} /></span>
          <h3>Tasks are unavailable</h3>
          <p>{error}</p>
        </section>
      </div>
    )
  }

  return (
    <div className="page-view my-tasks-page">
      <div className="my-tasks-heading">
        <div>
          <span className="my-tasks-eyebrow">YOUR ASSIGNED WORK</span>
          <h2>My Tasks</h2>
          <p>See your assigned work and update its status.</p>
        </div>
        <button
          className="my-tasks-refresh"
          type="button"
          onClick={refresh}
          disabled={refreshing}
          aria-label="Refresh tasks"
        >
          <RefreshCw
            size={15}
            className={refreshing ? 'is-spinning' : ''}
            aria-hidden="true"
          />
          Refresh
        </button>
      </div>

      {error && (
        <div className="my-tasks-alert my-tasks-alert-error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>Couldn&apos;t refresh tasks: {error}</span>
          <button type="button" onClick={refresh}>Try again</button>
        </div>
      )}
      {notice && (
        <div className="my-tasks-alert my-tasks-alert-success" role="status">
          <Check size={16} aria-hidden="true" />
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} aria-label="Dismiss message">
            ×
          </button>
        </div>
      )}

      <section className="my-tasks-toolbar" aria-label="Task filters">
        <label className="my-tasks-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search task titles"
            aria-label="Search task titles"
          />
        </label>
        <label className="my-tasks-filter">
          <span>Status</span>
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            aria-label="Filter by status"
          >
            <option value="all">All statuses</option>
            {statusOptions.map((status) => (
              <option key={status} value={status}>{displayLabel(status)}</option>
            ))}
          </select>
        </label>
        <label className="my-tasks-filter">
          <span>Priority</span>
          <select
            value={priorityFilter}
            onChange={(event) => setPriorityFilter(event.target.value)}
            aria-label="Filter by priority"
          >
            <option value="all">All priorities</option>
            {priorityOptions.map((priority) => (
              <option key={priority} value={priority}>{displayLabel(priority)}</option>
            ))}
          </select>
        </label>
        <span className="my-tasks-result-count">
          {filteredTasks.length} {filteredTasks.length === 1 ? 'task' : 'tasks'}
        </span>
      </section>

      {tasks.length === 0 ? (
        <section className="my-tasks-state">
          <span className="my-tasks-state-icon"><CheckCircle2 size={21} /></span>
          <h3>No tasks assigned</h3>
          <p>Tasks assigned to your account will appear here.</p>
        </section>
      ) : filteredTasks.length === 0 ? (
        <section className="my-tasks-state my-tasks-filter-empty">
          <span className="my-tasks-state-icon"><ListFilter size={21} /></span>
          <h3>No tasks match these filters</h3>
          <p>Try changing the search or filters to see more tasks.</p>
          <button className="my-tasks-clear-button" type="button" onClick={clearFilters}>
            Clear filters
          </button>
        </section>
      ) : (
        <div className="my-task-list">
          <div className="my-task-list-heading">
            <span className="my-task-summary-icon">
              <ListFilter size={16} aria-hidden="true" />
            </span>
            <h3>Tasks assigned to you</h3>
            <span>{filteredTasks.length} shown</span>
          </div>
          {filteredTasks.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              onStatusChange={changeTaskStatus}
            />
          ))}
        </div>
      )}
    </div>
  )
}

export default MyTasks
