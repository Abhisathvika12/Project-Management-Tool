import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  CalendarDays,
  CirclePlus,
  ClipboardList,
  Pencil,
  RefreshCw,
  Trash2,
  UserRound,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { ConfirmDialog } from '../components/projects/ProjectDialogs.jsx'
import Toast from '../components/Toast.jsx'
import StoryFormModal from '../components/projects/StoryFormModal.jsx'
import TaskCard from '../components/projects/TaskCard.jsx'
import TaskFormModal from '../components/projects/TaskFormModal.jsx'
import {
  claimProject as claimProjectRequest,
  fetchProject,
} from '../services/projects.js'
import {
  createStory,
  deleteStory,
  fetchProjectStories,
  updateStory,
} from '../services/stories.js'
import {
  createTask,
  deleteTask,
  fetchStoryTasks,
  updateTask,
} from '../services/tasks.js'
import { fetchProjectMembers } from '../services/members.js'
import './Projects.css'
import './ProjectDetails.css'

function unwrapData(response, expectedType) {
  const envelope = response?.data
  if (!envelope || envelope.success !== true) {
    throw new Error(envelope?.error?.message || 'The server returned an invalid response.')
  }
  if (expectedType === 'list' && !Array.isArray(envelope.data)) {
    throw new Error('The server returned an invalid story list.')
  }
  if (expectedType === 'object' && (!envelope.data || typeof envelope.data !== 'object')) {
    throw new Error('The server returned incomplete project details.')
  }
  return envelope.data
}

function requestErrorMessage(error) {
  return (
    error.response?.data?.error?.message ||
    error.message ||
    'Something went wrong while loading this project.'
  )
}

function displayLabel(value) {
  return String(value)
    .replaceAll('_', ' ')
    .replaceAll('-', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function formatDate(value, includeTime = false) {
  if (!value) return 'Not set'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...(includeTime ? { hour: 'numeric', minute: '2-digit' } : {}),
  }).format(date)
}

function StoryCard({
  story,
  assignee,
  tasksState,
  usersById,
  canManageProject,
  onEdit,
  onDelete,
  onCreateTask,
  onEditTask,
  onDeleteTask,
  onRetryTasks,
  onTaskStatusChange,
}) {
  const priorityClass = story.priority.toLowerCase().replace(/[^a-z0-9-]/g, '-')
  const taskItems = tasksState?.items || []

  return (
    <article className="story-card">
      <div className="story-card-main">
        <div className="story-card-kicker">
          <span className="story-id">STORY #{story.id}</span>
          <span className={`story-priority priority-${priorityClass}`}>
            {displayLabel(story.priority)} priority
          </span>
        </div>
        <h3>{story.title}</h3>
        <p className={`story-description${story.description ? '' : ' is-empty'}`}>
          {story.description || 'No description provided.'}
        </p>
        <div className="story-card-meta">
          <span className="story-status">{displayLabel(story.status)}</span>
          <span className="story-assignee">
            <UserRound size={14} aria-hidden="true" />
            {assignee ? assignee.name : story.assignee_id ? `Member #${story.assignee_id}` : 'Unassigned'}
          </span>
          <span className="story-created">
            <CalendarDays size={14} aria-hidden="true" />
            Created {formatDate(story.created_at, true)}
          </span>
        </div>
      </div>
      {canManageProject && (
        <div className="story-card-actions">
          <button
            className="project-action-button"
            type="button"
            onClick={() => onEdit(story)}
            aria-label={`Edit story ${story.title}`}
          >
            <Pencil size={14} aria-hidden="true" />
            Edit
          </button>
          <button
            className="project-action-button project-delete-button"
            type="button"
            onClick={() => onDelete(story)}
            aria-label={`Delete story ${story.title}`}
          >
            <Trash2 size={14} aria-hidden="true" />
            Delete
          </button>
        </div>
      )}
      <section className="story-tasks" aria-label={`Tasks for ${story.title}`}>
        <div className="story-tasks-heading">
          <h4>Tasks <span>{taskItems.length}</span></h4>
          {canManageProject && (
            <button
              className="task-add-button"
              type="button"
              onClick={() => onCreateTask(story)}
              disabled={tasksState?.loading}
            >
              <CirclePlus size={14} aria-hidden="true" />
              Add Task
            </button>
          )}
        </div>
        {tasksState?.loading && taskItems.length === 0 && (
          <p className="task-panel-message">Loading tasks...</p>
        )}
        {tasksState?.error && (
          <div className="task-panel-error" role="alert">
            <span>{tasksState.error}</span>
            <button type="button" onClick={() => onRetryTasks(story)}>Try again</button>
          </div>
        )}
        {!tasksState?.loading && !tasksState?.error && taskItems.length === 0 && (
          <p className="task-panel-message">No tasks yet. Add a task to break down this story.</p>
        )}
        {taskItems.length > 0 && (
          <div className="task-list">
            {taskItems.map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                assignee={usersById.get(task.assignee_id)}
                listLoading={tasksState?.loading}
                onEdit={(item) => onEditTask(story, item)}
                onDelete={onDeleteTask}
                onStatusChange={onTaskStatusChange}
              />
            ))}
          </div>
        )}
      </section>
    </article>
  )
}

function StoriesSkeleton() {
  return (
    <div className="story-list" aria-label="Loading stories">
      {[0, 1, 2].map((item) => (
        <div className="story-card story-card-loading" key={item}>
          <span className="skeleton story-skeleton-label" />
          <span className="skeleton story-skeleton-title" />
          <span className="skeleton story-skeleton-description" />
          <span className="skeleton story-skeleton-meta" />
        </div>
      ))}
    </div>
  )
}

function ProjectDetails() {
  const { projectId: rawProjectId } = useParams()
  const projectId = Number(rawProjectId)
  const invalidProjectId = !Number.isInteger(projectId) || projectId < 1
  const [project, setProject] = useState(null)
  const [stories, setStories] = useState(null)
  const [tasksByStory, setTasksByStory] = useState({})
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(!invalidProjectId)
  const [refreshing, setRefreshing] = useState(false)
  const [usersLoading, setUsersLoading] = useState(true)
  const [error, setError] = useState('')
  const [errorProjectId, setErrorProjectId] = useState(null)
  const [loadedProjectId, setLoadedProjectId] = useState(null)
  const [usersError, setUsersError] = useState('')
  const [notice, setNotice] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editingStory, setEditingStory] = useState(null)
  const [taskDialog, setTaskDialog] = useState(null)
  const [deletingStory, setDeletingStory] = useState(null)
  const [deletingTask, setDeletingTask] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [claimingProject, setClaimingProject] = useState(false)
  const [claimError, setClaimError] = useState('')

  const usersById = useMemo(
    () => new Map(users.map((user) => [user.id, user])),
    [users],
  )

  const loadTasksForStories = useCallback(async (storiesToLoad, signal) => {
    if (storiesToLoad.length === 0) {
      if (!signal?.aborted) setTasksByStory({})
      return
    }

    setTasksByStory((current) => {
      const next = {}
      storiesToLoad.forEach((story) => {
        next[story.id] = {
          items: current[story.id]?.items || [],
          loading: true,
          error: '',
        }
      })
      return { ...current, ...next }
    })

    await Promise.all(
      storiesToLoad.map(async (story) => {
        try {
          const response = await fetchStoryTasks(story.id, signal)
          const tasks = unwrapData(response, 'list')
          if (signal?.aborted) return
          setTasksByStory((current) => ({
            ...current,
            [story.id]: { items: tasks, loading: false, error: '' },
          }))
        } catch (requestError) {
          if (signal?.aborted) return
          setTasksByStory((current) => ({
            ...current,
            [story.id]: {
              items: current[story.id]?.items || [],
              loading: false,
              error: requestErrorMessage(requestError),
            },
          }))
        }
      }),
    )
  }, [])

  const loadProjectAndStories = useCallback(async (signal, isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true)
    }
    try {
      const [projectResponse, storiesResponse] = await Promise.all([
        fetchProject(projectId, signal),
        fetchProjectStories(projectId, signal),
      ])
      const projectData = unwrapData(projectResponse, 'object')
      const storyData = unwrapData(storiesResponse, 'list')
      if (signal?.aborted) return
      setProject(projectData)
      setStories(storyData)
      setLoadedProjectId(projectId)
      setError('')
      setErrorProjectId(null)
      loadTasksForStories(storyData, signal)
    } catch (requestError) {
      if (signal?.aborted) return
      setError(requestErrorMessage(requestError))
      setErrorProjectId(projectId)
    } finally {
      if (!signal?.aborted) {
        if (isRefresh) {
          setRefreshing(false)
        } else {
          setLoading(false)
        }
      }
    }
  }, [loadTasksForStories, projectId])

  const loadUsers = useCallback(async (signal) => {
    try {
      const response = await fetchProjectMembers(projectId, signal)
      const userData = unwrapData(response, 'list')
      if (!signal?.aborted) {
        setUsers(userData)
        setUsersError('')
      }
    } catch (requestError) {
      if (!signal?.aborted) {
        setUsersError(requestErrorMessage(requestError))
        setUsers([])
      }
    } finally {
      if (!signal?.aborted) setUsersLoading(false)
    }
  }, [projectId])

  useEffect(() => {
    if (invalidProjectId) return undefined
    const controller = new AbortController()
    Promise.resolve().then(() => {
      if (!controller.signal.aborted) {
        loadProjectAndStories(controller.signal)
        loadUsers(controller.signal)
      }
    })
    return () => controller.abort()
  }, [invalidProjectId, loadProjectAndStories, loadUsers])

  const refresh = () => {
    setError('')
    setErrorProjectId(null)
    setUsersLoading(true)
    loadProjectAndStories(undefined, true)
    loadUsers()
  }

  const claimLegacyProject = async () => {
    setClaimingProject(true)
    setClaimError('')
    try {
      const result = unwrapData(await claimProjectRequest(projectId), 'object')
      if (result.current_user_role !== 'leader') {
        throw new Error('The server did not confirm project ownership.')
      }
      setProject((current) =>
        current
          ? { ...current, owner_id: result.owner_id, current_user_role: 'leader', can_claim: false }
          : current,
      )
      setNotice('Project claimed. Existing stories, tasks, and assignments were preserved.')
      await Promise.all([
        loadProjectAndStories(undefined, true),
        loadUsers(),
      ])
    } catch (requestError) {
      setClaimError(requestErrorMessage(requestError))
    } finally {
      setClaimingProject(false)
    }
  }

  const saveStory = async (values) => {
    const isEditing = Boolean(editingStory)
    const response = isEditing
      ? await updateStory(editingStory.id, values)
      : await createStory(projectId, values)
    const story = unwrapData(response, 'object')

    if (!story.id) {
      throw new Error('The server did not confirm the story change.')
    }
    setStories((currentStories) => {
      const current = currentStories || []
      if (isEditing) {
        return current.map((item) => (item.id === story.id ? story : item))
      }
      return [...current, story].sort((first, second) => first.id - second.id)
    })
    if (!isEditing) loadTasksForStories([story])
    setNotice(isEditing ? 'Story changes saved.' : 'User story created.')
    setFormOpen(false)
    setEditingStory(null)
  }

  const saveTask = async (values) => {
    if (!taskDialog) return
    const isEditing = Boolean(taskDialog.task)
    const storyId = isEditing ? taskDialog.task.story_id : taskDialog.story.id
    const response = isEditing
      ? await updateTask(taskDialog.task.id, values)
      : await createTask(storyId, values)
    const task = unwrapData(response, 'object')

    if (!task.id || task.story_id !== storyId) {
      throw new Error('The server did not confirm the task change.')
    }
    setTasksByStory((current) => {
      const state = current[storyId] || { items: [], loading: false, error: '' }
      const items = isEditing
        ? state.items.map((item) => (item.id === task.id ? task : item))
        : [...state.items, task].sort((first, second) => first.id - second.id)
      return { ...current, [storyId]: { ...state, items, loading: false, error: '' } }
    })
    setNotice(isEditing ? 'Task changes saved.' : 'Task created.')
    setTaskDialog(null)
  }

  const changeTaskStatus = async (task, status) => {
    const response = await updateTask(task.id, { status })
    const updatedTask = unwrapData(response, 'object')
    if (!updatedTask.id || updatedTask.story_id !== task.story_id) {
      throw new Error('The server did not confirm the task status change.')
    }
    setTasksByStory((current) => {
      const state = current[task.story_id] || { items: [], loading: false, error: '' }
      return {
        ...current,
        [task.story_id]: {
          ...state,
          items: state.items.map((item) => (item.id === updatedTask.id ? updatedTask : item)),
        },
      }
    })
    setNotice(`Task status changed to ${displayLabel(updatedTask.status)}.`)
  }

  const confirmDelete = async () => {
    if (!deletingStory) return
    setDeleting(true)
    setDeleteError('')
    try {
      const response = await deleteStory(deletingStory.id)
      const result = unwrapData(response, 'object')
      if (result.deleted !== true) {
        throw new Error('The server did not confirm the story deletion.')
      }
      setStories((currentStories) =>
        (currentStories || []).filter((story) => story.id !== deletingStory.id),
      )
      setTasksByStory((current) => {
        const next = { ...current }
        delete next[deletingStory.id]
        return next
      })
      setNotice('User story deleted.')
      setDeletingStory(null)
    } catch (requestError) {
      setDeleteError(requestErrorMessage(requestError))
    } finally {
      setDeleting(false)
    }
  }

  const confirmDeleteTask = async () => {
    if (!deletingTask) return
    setDeleting(true)
    setDeleteError('')
    try {
      const response = await deleteTask(deletingTask.id)
      const result = unwrapData(response, 'object')
      if (result.deleted !== true) {
        throw new Error('The server did not confirm the task deletion.')
      }
      setTasksByStory((current) => {
        const state = current[deletingTask.story_id] || { items: [], loading: false, error: '' }
        return {
          ...current,
          [deletingTask.story_id]: {
            ...state,
            items: state.items.filter((task) => task.id !== deletingTask.id),
          },
        }
      })
      setNotice('Task deleted.')
      setDeletingTask(null)
    } catch (requestError) {
      setDeleteError(requestErrorMessage(requestError))
    } finally {
      setDeleting(false)
    }
  }

  const editTask = (story, task) => setTaskDialog({ story, task })
  const retryStoryTasks = (story) => loadTasksForStories([story])

  const projectLoading =
    !invalidProjectId &&
    (loading || (loadedProjectId !== projectId && errorProjectId !== projectId))
  const currentError = errorProjectId === projectId ? error : ''
  const canManageProject = project?.current_user_role === 'leader'

  if (projectLoading) {
    return (
      <div className="page-view projects-page project-details-page">
        <div className="projects-heading">
          <div>
            <div className="breadcrumb">
              <Link to="/projects">Projects</Link>
              <span className="breadcrumb-separator">/</span>
              <span className="breadcrumb-current">Loading project</span>
            </div>
            <h2>Project details</h2>
          </div>
        </div>
        <StoriesSkeleton />
      </div>
    )
  }

  if (invalidProjectId || !project || stories === null) {
    return (
      <div className="page-view projects-page project-details-page">
        <Link className="project-back-link" to="/projects">
          <ArrowLeft size={15} aria-hidden="true" />
          Back to projects
        </Link>
        <section className="projects-load-error" role="alert">
          <span className="projects-error-icon"><AlertCircle size={21} /></span>
          <h3>Project details are unavailable</h3>
          <p>
            {invalidProjectId
              ? 'This project ID is invalid.'
              : currentError || 'The project could not be loaded.'}
          </p>
          {!invalidProjectId && (
            <button className="project-refresh-button" type="button" onClick={refresh}>
              <RefreshCw size={15} aria-hidden="true" />
              Try again
            </button>
          )}
        </section>
      </div>
    )
  }

  return (
    <div className="page-view projects-page project-details-page">
      <div className="project-detail-toolbar">
        <div className="breadcrumb">
          <Link to="/projects">Projects</Link>
          <span className="breadcrumb-separator">/</span>
          <span className="breadcrumb-current">{project.name}</span>
        </div>
        <Link className="project-back-link" to="/projects">
          <ArrowLeft size={15} aria-hidden="true" />
          All projects
        </Link>
      </div>

      <section className="project-overview-card">
        <div className="project-overview-heading">
          <span className="project-card-icon">
            <ClipboardList size={20} aria-hidden="true" />
          </span>
          <div>
            <span className="project-dialog-eyebrow">PROJECT DETAILS</span>
            <h2>{project.name}</h2>
          </div>
          <span className={`project-status status-${project.status.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}>
            <span className="project-status-dot" />
            {displayLabel(project.status)}
          </span>
        </div>
        <p className={`project-overview-description${project.description ? '' : ' is-empty'}`}>
          {project.description || 'No description provided.'}
        </p>
        <div className="project-overview-dates">
          <span><CalendarDays size={15} aria-hidden="true" /> Starts <strong>{formatDate(project.start_date)}</strong></span>
          <span><CalendarDays size={15} aria-hidden="true" /> Ends <strong>{formatDate(project.end_date)}</strong></span>
        </div>
      </section>

      {project.can_claim && (
        <section className="project-claim-callout" aria-label="Claim legacy project">
          <div className="project-claim-copy">
            <strong>Claim this project to manage its work</strong>
            <span>
              Claiming preserves its existing stories, tasks, and assignments, then enables
              story, task, and team management.
            </span>
            {claimError && <span className="project-claim-error" role="alert">{claimError}</span>}
          </div>
          <button
            className="create-project-button"
            type="button"
            onClick={claimLegacyProject}
            disabled={claimingProject}
          >
            {claimingProject ? 'Claiming...' : 'Claim Project'}
          </button>
        </section>
      )}

      {currentError && (
        <div className="projects-alert projects-alert-error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>Couldn&apos;t refresh project stories: {currentError}</span>
          <button type="button" onClick={refresh}>Try again</button>
        </div>
      )}
      {usersError && (
        <div className="projects-alert projects-alert-error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>Member list unavailable. Stories can still be managed without changing assignments.</span>
          <button type="button" onClick={() => loadUsers()}>Try again</button>
        </div>
      )}
      <Toast message={notice} onDismiss={() => setNotice('')} />

      <div className="stories-section-heading">
        <div>
          <span className="project-dialog-eyebrow">PROJECT WORK</span>
          <h2>User stories <span>{stories.length}</span></h2>
          <p>Capture the needs and outcomes your team is working toward.</p>
        </div>
        <div className="stories-heading-actions">
          <button
            className="project-refresh-button"
            type="button"
            onClick={refresh}
            disabled={refreshing}
            aria-label="Refresh project and stories"
          >
            <RefreshCw
              size={15}
              className={refreshing ? 'is-spinning' : ''}
              aria-hidden="true"
            />
            Refresh
          </button>
          {canManageProject && (
            <button
              className="create-project-button"
              type="button"
              onClick={() => {
                setEditingStory(null)
                setNotice('')
                setFormOpen(true)
              }}
            >
              <CirclePlus size={17} aria-hidden="true" />
              Add Story
            </button>
          )}
        </div>
      </div>

      {stories.length === 0 ? (
        <section className="projects-empty-state story-empty-state">
          <span className="projects-empty-icon"><ClipboardList size={22} /></span>
          <span className="projects-empty-eyebrow">PROJECT BACKLOG</span>
          <h3>No user stories yet</h3>
          <p>Add the first story to define a need or outcome for this project.</p>
          {canManageProject && (
            <button
              className="create-project-button"
              type="button"
              onClick={() => {
                setEditingStory(null)
                setFormOpen(true)
              }}
            >
              <CirclePlus size={17} aria-hidden="true" />
              Add Story
            </button>
          )}
        </section>
      ) : (
        <section className="story-list" aria-label="User stories">
          {stories.map((story) => (
            <StoryCard
              key={story.id}
              story={story}
              assignee={usersById.get(story.assignee_id)}
              tasksState={tasksByStory[story.id]}
              usersById={usersById}
              canManageProject={canManageProject}
              onEdit={(item) => {
                setEditingStory(item)
                setNotice('')
                setFormOpen(true)
              }}
              onDelete={(item) => {
                setDeleteError('')
                setDeletingStory(item)
              }}
              onCreateTask={(item) => setTaskDialog({ story: item, task: null })}
              onEditTask={editTask}
              onDeleteTask={(item) => {
                setDeleteError('')
                setDeletingTask(item)
              }}
              onRetryTasks={retryStoryTasks}
              onTaskStatusChange={changeTaskStatus}
            />
          ))}
        </section>
      )}

      {formOpen && (
        <StoryFormModal
          key={editingStory?.id || 'new-story'}
          story={editingStory}
          users={users}
          usersLoading={usersLoading}
          usersError={usersError}
          onClose={() => {
            setFormOpen(false)
            setEditingStory(null)
          }}
          onSave={saveStory}
        />
      )}

      {taskDialog && (
        <TaskFormModal
          key={taskDialog.task?.id || `new-task-${taskDialog.story.id}`}
          task={taskDialog.task}
          users={users}
          usersLoading={usersLoading}
          usersError={usersError}
          onClose={() => setTaskDialog(null)}
          onSave={saveTask}
        />
      )}

      {deletingStory && !deletingTask && (
        <ConfirmDialog
          title={`Delete story "${deletingStory.title}"?`}
          description="This story and any tasks linked to it will be permanently deleted. This action cannot be undone."
          confirmLabel="Delete story"
          busy={deleting}
          error={deleteError}
          onCancel={() => {
            if (!deleting) setDeletingStory(null)
          }}
          onConfirm={confirmDelete}
        />
      )}
      {deletingTask && (
        <ConfirmDialog
          title={`Delete task "${deletingTask.title}"?`}
          description="This task will be permanently deleted. This action cannot be undone."
          confirmLabel="Delete task"
          busy={deleting}
          error={deleteError}
          onCancel={() => {
            if (!deleting) setDeletingTask(null)
          }}
          onConfirm={confirmDeleteTask}
        />
      )}
    </div>
  )
}

export default ProjectDetails
