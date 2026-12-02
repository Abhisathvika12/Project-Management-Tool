import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  CirclePlus,
  Pencil,
  RefreshCw,
  Trash2,
  UserRound,
} from 'lucide-react'
import { ConfirmDialog } from '../components/projects/ProjectDialogs.jsx'
import StoryFormModal from '../components/projects/StoryFormModal.jsx'
import Toast from '../components/Toast.jsx'
import { useAuth } from '../context/useAuth.js'
import { fetchProjectMembers } from '../services/members.js'
import {
  claimProject as claimProjectRequest,
  fetchProjects,
} from '../services/projects.js'
import {
  createStory,
  deleteStory,
  fetchProjectStories,
  updateStory,
} from '../services/stories.js'
import './Projects.css'
import './ProjectDetails.css'
import './Stories.css'

function readData(response, expectedType) {
  const envelope = response?.data
  if (!envelope || envelope.success !== true) {
    throw new Error(envelope?.error?.message || 'The server returned an invalid response.')
  }
  if (expectedType === 'list' && !Array.isArray(envelope.data)) {
    throw new Error('The server returned an invalid list.')
  }
  if (expectedType === 'object' && (!envelope.data || typeof envelope.data !== 'object')) {
    throw new Error('The server returned an invalid story.')
  }
  return envelope.data
}

function requestErrorMessage(error) {
  return (
    error.response?.data?.error?.message ||
    error.message ||
    'Something went wrong while loading stories.'
  )
}

function displayLabel(value) {
  return String(value || '')
    .replaceAll('_', ' ')
    .replaceAll('-', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function formatDate(value) {
  if (!value) return 'Date unavailable'
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
  }).format(parsed)
}

function StoryCard({ story, project, members, onEdit, onDelete }) {
  const assignee = members.find((member) => member.id === story.assignee_id)
  const canManage = project.current_user_role === 'leader'
  const priorityClass = String(story.priority || '')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')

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
            {assignee?.name || (story.assignee_id ? `Member #${story.assignee_id}` : 'Unassigned')}
          </span>
          <span className="story-created">
            <CalendarDays size={14} aria-hidden="true" />
            Created {formatDate(story.created_at)}
          </span>
        </div>
      </div>
      {canManage && (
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
    </article>
  )
}

function Stories() {
  const { user } = useAuth()
  const [projects, setProjects] = useState(null)
  const [storiesByProject, setStoriesByProject] = useState({})
  const [membersByProject, setMembersByProject] = useState({})
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [claimError, setClaimError] = useState('')
  const [claimingProjectId, setClaimingProjectId] = useState(null)
  const [notice, setNotice] = useState('')
  const [formState, setFormState] = useState(null)
  const [deletingStory, setDeletingStory] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const hasLoaded = useRef(false)

  const loadStories = useCallback(async (signal) => {
    setLoading(!hasLoaded.current)
    setRefreshing(hasLoaded.current)
    setError('')

    try {
      const projectResponse = await fetchProjects(signal)
      const loadedProjects = readData(projectResponse, 'list')
      const projectDetails = await Promise.all(
        loadedProjects.map(async (project) => {
          const [storyResponse, memberResponse] = await Promise.all([
            fetchProjectStories(project.id, signal),
            fetchProjectMembers(project.id, signal),
          ])
          return {
            project,
            stories: readData(storyResponse, 'list'),
            members: readData(memberResponse, 'list'),
          }
        }),
      )

      if (signal?.aborted) return
      setProjects(loadedProjects)
      setStoriesByProject(
        Object.fromEntries(projectDetails.map(({ project, stories }) => [project.id, stories])),
      )
      setMembersByProject(
        Object.fromEntries(projectDetails.map(({ project, members }) => [project.id, members])),
      )
      hasLoaded.current = true
    } catch (loadError) {
      if (!signal?.aborted) setError(requestErrorMessage(loadError))
    } finally {
      if (!signal?.aborted) {
        setLoading(false)
        setRefreshing(false)
      }
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    loadStories(controller.signal)
    return () => controller.abort()
  }, [loadStories])

  const openCreateForm = (project) => {
    setNotice('')
    setFormState({ project, story: null })
  }

  const claimLegacyProject = async (project) => {
    setClaimingProjectId(project.id)
    setClaimError('')
    try {
      const result = readData(await claimProjectRequest(project.id), 'object')
      if (result.current_user_role !== 'leader') {
        throw new Error('The server did not confirm project ownership.')
      }
      setProjects((current) =>
        (current || []).map((item) =>
          item.id === project.id
            ? { ...item, owner_id: result.owner_id, current_user_role: 'leader', can_claim: false }
            : item,
        ),
      )
      setNotice(`"${project.name}" claimed. Existing stories and tasks were preserved.`)
      await loadStories()
    } catch (claimRequestError) {
      setClaimError(requestErrorMessage(claimRequestError))
    } finally {
      setClaimingProjectId(null)
    }
  }

  const saveStory = async (values) => {
    if (!formState) return
    const { project, story } = formState
    const response = story
      ? await updateStory(story.id, values)
      : await createStory(project.id, values)
    const savedStory = readData(response, 'object')

    if (!savedStory.id || savedStory.project_id !== project.id) {
      throw new Error('The server did not confirm the story was saved to this project.')
    }

    setStoriesByProject((current) => {
      const projectStories = current[project.id] || []
      return {
        ...current,
        [project.id]: story
          ? projectStories.map((item) => (item.id === savedStory.id ? savedStory : item))
          : [...projectStories, savedStory],
      }
    })
    setNotice(story ? 'Story changes saved.' : 'Story created.')
    setFormState(null)
  }

  const confirmDelete = async () => {
    if (!deletingStory) return
    setDeleting(true)
    setDeleteError('')
    try {
      const response = await deleteStory(deletingStory.story.id)
      const result = readData(response, 'object')
      if (result.deleted !== true) {
        throw new Error('The server did not confirm the story deletion.')
      }
      setStoriesByProject((current) => ({
        ...current,
        [deletingStory.project.id]: (current[deletingStory.project.id] || []).filter(
          (story) => story.id !== deletingStory.story.id,
        ),
      }))
      setNotice('Story deleted.')
      setDeletingStory(null)
    } catch (deleteRequestError) {
      setDeleteError(requestErrorMessage(deleteRequestError))
    } finally {
      setDeleting(false)
    }
  }

  const storyCount = Object.values(storiesByProject).reduce(
    (count, stories) => count + stories.length,
    0,
  )

  return (
    <div className="page-view projects-page project-details-page stories-page">
      <div className="projects-heading">
        <div>
          <div className="breadcrumb">
            <span>Workspace</span>
            <span className="breadcrumb-separator">/</span>
            <span className="breadcrumb-current">Stories</span>
          </div>
          <h2>Stories</h2>
          <p>View and manage user stories across your accessible projects.</p>
        </div>
        <div className="projects-heading-actions">
          <button
            className="project-refresh-button"
            type="button"
            onClick={() => loadStories()}
            disabled={loading || refreshing}
            aria-label="Refresh stories"
          >
            <RefreshCw
              size={15}
              className={refreshing ? 'is-spinning' : ''}
              aria-hidden="true"
            />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="projects-alert projects-alert-error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>Stories could not be loaded: {error}</span>
          <button type="button" onClick={() => loadStories()}>Try again</button>
        </div>
      )}
      {claimError && (
        <div className="projects-alert projects-alert-error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>Project could not be claimed: {claimError}</span>
          <button type="button" onClick={() => setClaimError('')} aria-label="Dismiss claim error">
            ×
          </button>
        </div>
      )}
      <Toast message={notice} onDismiss={() => setNotice('')} />

      {loading && projects === null ? (
        <div className="stories-loading" role="status">
          <RefreshCw size={17} className="is-spinning" aria-hidden="true" />
          Loading stories...
        </div>
      ) : !error && projects?.length === 0 ? (
        <section className="projects-empty-state stories-empty-state">
          <span className="projects-empty-icon"><BookOpen size={22} aria-hidden="true" /></span>
          <span className="projects-empty-eyebrow">PROJECT STORIES</span>
          <h3>No projects available</h3>
          <p>Create a project or accept a team invitation to see its stories here.</p>
        </section>
      ) : (
        <div className="stories-project-list">
          {(projects || []).map((project) => {
            const stories = storiesByProject[project.id] || []
            const members = membersByProject[project.id] || []
            const canManage = project.current_user_role === 'leader'
            const canClaim = user?.role === 'team_leader' && project.can_claim

            return (
              <section className="stories-project-section" key={project.id}>
                <div className="stories-section-heading">
                  <div>
                    <span className="project-dialog-eyebrow">PROJECT WORK</span>
                    <h2>
                      {project.name}
                      <span>{stories.length}</span>
                    </h2>
                    <p>Stories in this project backlog.</p>
                  </div>
                  {canManage && (
                    <button
                      className="create-project-button"
                      type="button"
                      onClick={() => openCreateForm(project)}
                    >
                      <CirclePlus size={17} aria-hidden="true" />
                      Add Story
                    </button>
                  )}
                </div>

                {canClaim && (
                  <div className="project-claim-callout" aria-label={`Claim ${project.name}`}>
                    <div className="project-claim-copy">
                      <strong>Claim this project to manage its stories</strong>
                      <span>
                        Existing stories, tasks, and assignments will be preserved.
                      </span>
                    </div>
                    <button
                      className="create-project-button"
                      type="button"
                      onClick={() => claimLegacyProject(project)}
                      disabled={claimingProjectId === project.id}
                    >
                      {claimingProjectId === project.id ? 'Claiming...' : 'Claim Project'}
                    </button>
                  </div>
                )}

                {stories.length === 0 ? (
                  <div className="stories-project-empty">
                    <BookOpen size={18} aria-hidden="true" />
                    <div>
                      <h3>No stories in this project yet</h3>
                      <p>
                        {canManage
                          ? 'Add a story to define the work for this project.'
                          : 'Stories added to this project will appear here.'}
                      </p>
                    </div>
                  </div>
                ) : (
                  <section className="story-list" aria-label={`${project.name} stories`}>
                    {stories.map((story) => (
                      <StoryCard
                        key={story.id}
                        story={story}
                        project={project}
                        members={members}
                        onEdit={(item) => {
                          setNotice('')
                          setFormState({ project, story: item })
                        }}
                        onDelete={(item) => {
                          setDeleteError('')
                          setDeletingStory({ project, story: item })
                        }}
                      />
                    ))}
                  </section>
                )}
              </section>
            )
          })}
        </div>
      )}

      {formState && (
        <StoryFormModal
          key={formState.story?.id || `new-story-${formState.project.id}`}
          story={formState.story}
          users={membersByProject[formState.project.id] || []}
          usersLoading={false}
          usersError=""
          onClose={() => setFormState(null)}
          onSave={saveStory}
        />
      )}

      {deletingStory && (
        <ConfirmDialog
          title={`Delete story "${deletingStory.story.title}"?`}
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

      {!loading && !error && projects?.length > 0 && storyCount === 0 && (
        <p className="stories-total-count">No stories have been created yet.</p>
      )}
    </div>
  )
}

export default Stories
