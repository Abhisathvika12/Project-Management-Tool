import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Circle,
  Clock3,
  FolderKanban,
  ListFilter,
  RefreshCw,
  UserRound,
} from 'lucide-react'
import { fetchProjects } from '../services/projects.js'
import { fetchProjectStories } from '../services/stories.js'
import { fetchStoryTasks, updateTask } from '../services/tasks.js'
import { fetchUsers } from '../services/users.js'
import './Board.css'

const columns = [
  { status: 'todo', label: 'To Do', icon: Circle, tone: 'todo' },
  { status: 'in_progress', label: 'In Progress', icon: Clock3, tone: 'progress' },
  { status: 'done', label: 'Done', icon: CheckCircle2, tone: 'done' },
]

const taskStatuses = [
  { value: 'todo', label: 'To Do' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'done', label: 'Done' },
]

function readList(response) {
  const envelope = response?.data
  if (!envelope || envelope.success !== true || !Array.isArray(envelope.data)) {
    throw new Error(envelope?.error?.message || 'The server returned an invalid list.')
  }
  return envelope.data
}

function readObject(response) {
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
    'Something went wrong while loading the board.'
  )
}

function displayLabel(value) {
  return String(value)
    .replaceAll('_', ' ')
    .replaceAll('-', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function statusColumn(status) {
  const normalized = String(status).trim().toLowerCase().replace(/[-\s]+/g, '_')
  if (['todo', 'to_do', 'pending'].includes(normalized)) return 'todo'
  if (['in_progress', 'inprogress'].includes(normalized)) return 'in_progress'
  if (['done', 'completed', 'complete'].includes(normalized)) return 'done'
  return null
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

function BoardTaskCard({ task, user, onStatusChange }) {
  const [updating, setUpdating] = useState(false)
  const [error, setError] = useState('')
  const normalizedPriority = task.priority.toLowerCase().replace(/[^a-z0-9-]/g, '-')
  const knownStatus = taskStatuses.some((status) => status.value === task.status)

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
    <article className="board-task-card">
      <div className="board-task-kicker">
        <span className={`board-priority priority-${normalizedPriority}`}>
          {displayLabel(task.priority)}
        </span>
        <span className="board-task-id">#{task.id}</span>
      </div>
      <h4>{task.title}</h4>
      <p className={`board-task-description${task.description ? '' : ' is-empty'}`}>
        {task.description || 'No description provided.'}
      </p>

      <div className="board-task-context">
        <span>
          <BookOpen size={13} aria-hidden="true" />
          {task.story_title}
        </span>
        <span>
          <FolderKanban size={13} aria-hidden="true" />
          {task.project_name}
        </span>
      </div>

      <div className="board-task-meta">
        <span>
          <UserRound size={14} aria-hidden="true" />
          {user?.name || (task.assignee_id ? `Member #${task.assignee_id}` : 'Unassigned')}
        </span>
        <span className={task.due_date ? '' : 'is-empty'}>
          <CalendarDays size={14} aria-hidden="true" />
          {formatDueDate(task.due_date)}
        </span>
      </div>

      <label className="board-status-control">
        <span>Status</span>
        <select
          value={task.status}
          onChange={handleStatusChange}
          disabled={updating || !task.can_update}
          aria-label={`Status for ${task.title}`}
        >
          {!knownStatus && <option value={task.status}>{displayLabel(task.status)}</option>}
          {taskStatuses.map((status) => (
            <option key={status.value} value={status.value}>{status.label}</option>
          ))}
        </select>
        {updating && <span className="board-status-saving">Saving...</span>}
      </label>
      {error && <p className="board-task-error" role="alert">{error}</p>}
    </article>
  )
}

function BoardSkeleton() {
  return (
    <div className="board-columns" aria-label="Loading board">
      {columns.map((column) => (
        <section className="board-column" key={column.status}>
          <div className="board-column-header">
            <span className={`board-column-icon tone-${column.tone}`}>
              <column.icon size={16} aria-hidden="true" />
            </span>
            <span className="board-column-title">{column.label}</span>
            <span className="board-column-count"> </span>
          </div>
          <div className="board-column-body">
            {[0, 1].map((item) => (
              <div className="board-task-card board-task-skeleton" key={item}>
                <span className="skeleton board-skeleton-kicker" />
                <span className="skeleton board-skeleton-title" />
                <span className="skeleton board-skeleton-description" />
                <span className="skeleton board-skeleton-meta" />
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

function Board() {
  const [projects, setProjects] = useState([])
  const [users, setUsers] = useState([])
  const [tasks, setTasks] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [usersError, setUsersError] = useState('')
  const [notice, setNotice] = useState('')
  const [projectFilter, setProjectFilter] = useState('all')
  const [assigneeFilter, setAssigneeFilter] = useState('all')

  const loadBoard = useCallback(async (signal, isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true)
    } else {
      setLoading(true)
    }
    setError('')

    try {
      let memberListError = ''
      const usersRequest = fetchUsers(signal)
        .then((response) => readList(response))
        .catch((requestError) => {
          if (signal?.aborted) throw requestError
          memberListError = errorMessage(requestError)
          return []
        })

      const [projectResponse, userList] = await Promise.all([
        fetchProjects(signal),
        usersRequest,
      ])
      const projectList = readList(projectResponse)
      const storyGroups = await Promise.all(
        projectList.map(async (project) => {
          const response = await fetchProjectStories(project.id, signal)
          return readList(response).map((story) => ({ project, story }))
        }),
      )
      const storyEntries = storyGroups.flat()
      const taskGroups = await Promise.all(
        storyEntries.map(async ({ project, story }) => {
          const response = await fetchStoryTasks(story.id, signal)
          return readList(response).map((task) => ({
            ...task,
            project_id: project.id,
            project_name: project.name,
            story_title: story.title,
          }))
        }),
      )

      if (signal?.aborted) return
      setProjects(projectList)
      setUsers(userList)
      setUsersError(memberListError)
      setTasks(taskGroups.flat())
    } catch (requestError) {
      if (signal?.aborted) return
      setError(errorMessage(requestError))
    } finally {
      if (!signal?.aborted) {
        if (isRefresh) {
          setRefreshing(false)
        } else {
          setLoading(false)
        }
      }
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    Promise.resolve().then(() => {
      if (!controller.signal.aborted) loadBoard(controller.signal)
    })
    return () => controller.abort()
  }, [loadBoard])

  const usersById = useMemo(
    () => new Map(users.map((user) => [user.id, user])),
    [users],
  )

  const filteredTasks = useMemo(
    () =>
      (tasks || []).filter((task) => {
        const matchesProject =
          projectFilter === 'all' || task.project_id === Number(projectFilter)
        const matchesAssignee =
          assigneeFilter === 'all' ||
          (assigneeFilter === 'unassigned'
            ? task.assignee_id === null
            : task.assignee_id === Number(assigneeFilter))
        return matchesProject && matchesAssignee
      }),
    [assigneeFilter, projectFilter, tasks],
  )

  const tasksByStatus = useMemo(
    () =>
      Object.fromEntries(
        columns.map((column) => [
          column.status,
          filteredTasks.filter((task) => statusColumn(task.status) === column.status),
        ]),
      ),
    [filteredTasks],
  )

  const unmappedTasks = useMemo(
    () => filteredTasks.filter((task) => statusColumn(task.status) === null),
    [filteredTasks],
  )

  const changeTaskStatus = async (task, status) => {
    const response = await updateTask(task.id, { status })
    const updatedTask = readObject(response)
    if (updatedTask.id !== task.id) {
      throw new Error('The server did not confirm the task status change.')
    }
    setTasks((currentTasks) =>
      (currentTasks || []).map((item) =>
        item.id === updatedTask.id ? { ...item, ...updatedTask } : item,
      ),
    )
    setNotice(`"${task.title}" moved to ${displayLabel(status)}.`)
  }

  const refresh = () => {
    setNotice('')
    loadBoard(undefined, true)
  }

  if (loading) {
    return (
      <div className="page-view board-page">
        <div className="board-heading">
          <div>
            <span className="board-eyebrow">WORKFLOW</span>
            <h2>Kanban board</h2>
            <p>Track tasks as they move through your team's workflow.</p>
          </div>
        </div>
        <BoardSkeleton />
      </div>
    )
  }

  if (tasks === null) {
    return (
      <div className="page-view board-page">
        <div className="board-heading">
          <div>
            <span className="board-eyebrow">WORKFLOW</span>
            <h2>Kanban board</h2>
            <p>Track tasks as they move through your team's workflow.</p>
          </div>
          <button className="board-refresh-button" type="button" onClick={() => loadBoard()}>
            <RefreshCw size={15} aria-hidden="true" />
            Try again
          </button>
        </div>
        <section className="board-load-error" role="alert">
          <span><AlertCircle size={21} /></span>
          <h3>Board data is unavailable</h3>
          <p>{error}</p>
        </section>
      </div>
    )
  }

  return (
    <div className="page-view board-page">
      <div className="board-heading">
        <div>
          <span className="board-eyebrow">WORKFLOW</span>
          <h2>Kanban board</h2>
          <p>Track tasks as they move through your team's workflow.</p>
        </div>
        <button
          className="board-refresh-button"
          type="button"
          onClick={refresh}
          disabled={refreshing}
          aria-label="Refresh board"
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
        <div className="board-alert board-alert-error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>Couldn&apos;t refresh the board: {error}</span>
          <button type="button" onClick={refresh}>Try again</button>
        </div>
      )}
      {usersError && (
        <div className="board-alert board-alert-warning" role="status">
          <AlertCircle size={16} aria-hidden="true" />
          <span>Member data is unavailable; assignees are shown by ID.</span>
        </div>
      )}
      {notice && (
        <div className="board-alert board-alert-success" role="status">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} aria-label="Dismiss message">x</button>
        </div>
      )}

      <section className="board-toolbar" aria-label="Board filters">
        <div className="board-filter-label">
          <ListFilter size={16} aria-hidden="true" />
          <span>Filter board</span>
        </div>
        <label className="board-filter">
          <span>Project</span>
          <select
            value={projectFilter}
            onChange={(event) => setProjectFilter(event.target.value)}
            aria-label="Filter by project"
          >
            <option value="all">All projects</option>
            {projects.map((project) => (
              <option key={project.id} value={String(project.id)}>{project.name}</option>
            ))}
          </select>
        </label>
        <label className="board-filter">
          <span>Assignee</span>
          <select
            value={assigneeFilter}
            onChange={(event) => setAssigneeFilter(event.target.value)}
            aria-label="Filter by assignee"
          >
            <option value="all">All members</option>
            <option value="unassigned">Unassigned</option>
            {users.map((user) => (
              <option key={user.id} value={String(user.id)}>{user.name}</option>
            ))}
          </select>
        </label>
        <span className="board-task-total">
          {filteredTasks.length} {filteredTasks.length === 1 ? 'task' : 'tasks'}
        </span>
      </section>

      {tasks.length === 0 ? (
        <section className="board-empty-state">
          <span className="board-empty-icon"><FolderKanban size={22} /></span>
          <h3>No tasks on the board yet</h3>
          <p>Create tasks from a user story to see them here.</p>
        </section>
      ) : filteredTasks.length === 0 ? (
        <section className="board-empty-state board-filter-empty">
          <span className="board-empty-icon"><ListFilter size={21} /></span>
          <h3>No tasks match these filters</h3>
          <p>Try a different project or assignee.</p>
          <button
            type="button"
            className="board-clear-filters"
            onClick={() => {
              setProjectFilter('all')
              setAssigneeFilter('all')
            }}
          >
            Clear filters
          </button>
        </section>
      ) : (
        <>
          <div className="board-columns">
            {columns.map((column) => {
              const Icon = column.icon
              const columnTasks = tasksByStatus[column.status]
              return (
                <section className="board-column" key={column.status}>
                  <div className="board-column-header">
                    <span className={`board-column-icon tone-${column.tone}`}>
                      <Icon size={16} aria-hidden="true" />
                    </span>
                    <h3 className="board-column-title">{column.label}</h3>
                    <span className="board-column-count">{columnTasks.length}</span>
                  </div>
                  <div className="board-column-body">
                    {columnTasks.length === 0 ? (
                      <p className="board-column-empty">No tasks in this column.</p>
                    ) : (
                      columnTasks.map((task) => (
                        <BoardTaskCard
                          key={task.id}
                          task={task}
                          user={usersById.get(task.assignee_id)}
                          onStatusChange={changeTaskStatus}
                        />
                      ))
                    )}
                  </div>
                </section>
              )
            })}
          </div>
          {unmappedTasks.length > 0 && (
            <section className="board-unmapped-section">
              <div>
                <h3>Other task statuses</h3>
                <p>These tasks use a status outside the three board columns. Choose a board status to move one.</p>
              </div>
              <div className="board-unmapped-list">
                {unmappedTasks.map((task) => (
                  <BoardTaskCard
                    key={task.id}
                    task={task}
                    user={usersById.get(task.assignee_id)}
                    onStatusChange={changeTaskStatus}
                  />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}

export default Board
