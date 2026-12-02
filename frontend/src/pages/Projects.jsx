import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowUpRight,
  CalendarDays,
  Check,
  CirclePlus,
  FolderKanban,
  Pencil,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/useAuth.js'
import ProjectFormModal from '../components/projects/ProjectFormModal.jsx'
import { ConfirmDialog } from '../components/projects/ProjectDialogs.jsx'
import {
  createProject as createProjectRequest,
  claimProject as claimProjectRequest,
  deleteProject as deleteProjectRequest,
  fetchProjects,
  updateProject as updateProjectRequest,
} from '../services/projects.js'
import './Projects.css'

function readProjects(response) {
  const envelope = response?.data
  if (!envelope || envelope.success !== true || !Array.isArray(envelope.data)) {
    throw new Error(
      envelope?.error?.message || 'The projects response was incomplete or invalid.',
    )
  }
  return envelope.data
}

function getErrorMessage(error) {
  return (
    error.response?.data?.error?.message ||
    error.message ||
    'Something went wrong while loading projects.'
  )
}

function formatStatus(status) {
  return status
    .replaceAll('_', ' ')
    .replaceAll('-', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function statusTone(status) {
  const normalized = status.toLowerCase().replaceAll('_', ' ').replaceAll('-', ' ')
  if (normalized === 'active' || normalized === 'in progress') return 'active'
  if (normalized === 'completed' || normalized === 'complete' || normalized === 'done') {
    return 'completed'
  }
  if (normalized === 'on hold' || normalized === 'paused') return 'paused'
  return 'planning'
}

function formatDate(value) {
  if (!value) return 'Not set'
  const parsed = new Date(`${value}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return value
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(parsed)
}

function ProjectCard({ project, onEdit, onDelete, onClaim, claiming }) {
  const canManage = project.current_user_role === 'leader'
  return (
    <article className="project-card">
      <div className="project-card-top">
        <span className="project-card-icon">
          <FolderKanban size={19} strokeWidth={1.8} aria-hidden="true" />
        </span>
        <span className={`project-status status-${statusTone(project.status)}`}>
          <span className="project-status-dot" />
          {formatStatus(project.status)}
        </span>
      </div>

      <div className="project-card-title-row">
        <h3 title={project.name}>{project.name}</h3>
        <span className="project-card-id">#{project.id}</span>
      </div>
      <p className={`project-description${project.description ? '' : ' is-empty'}`}>
        {project.description || 'No description provided.'}
      </p>

      <div className="project-date-list">
        <div className="project-date-item">
          <CalendarDays size={15} strokeWidth={1.8} aria-hidden="true" />
          <span>Start date</span>
          <strong>{formatDate(project.start_date)}</strong>
        </div>
        <div className="project-date-item">
          <CalendarDays size={15} strokeWidth={1.8} aria-hidden="true" />
          <span>Due date</span>
          <strong>{formatDate(project.end_date)}</strong>
        </div>
      </div>

      <div className="project-card-actions">
        {canManage && (
          <>
            <button
              className="project-action-button"
              type="button"
              onClick={() => onEdit(project)}
              aria-label={`Edit ${project.name}`}
            >
              <Pencil size={14} aria-hidden="true" />
              Edit
            </button>
            <button
              className="project-action-button project-delete-button"
              type="button"
              onClick={() => onDelete(project)}
              aria-label={`Delete ${project.name}`}
            >
              <Trash2 size={14} aria-hidden="true" />
              Delete
            </button>
          </>
        )}
        {project.can_claim && (
          <button
            className="project-action-button"
            type="button"
            onClick={() => onClaim(project)}
            disabled={claiming}
          >
            {claiming ? 'Claiming...' : 'Claim legacy project'}
          </button>
        )}
        <Link
          className="project-open-link"
          to={`/projects/${project.id}`}
          aria-label={`View stories in ${project.name}`}
        >
          Stories
          <ArrowUpRight size={14} aria-hidden="true" />
        </Link>
      </div>
    </article>
  )
}

function ProjectSkeleton() {
  return (
    <div className="projects-grid" aria-label="Loading projects">
      {[0, 1, 2].map((item) => (
        <div className="project-card project-card-skeleton" key={item}>
          <span className="skeleton project-skeleton-icon" />
          <span className="skeleton project-skeleton-title" />
          <span className="skeleton project-skeleton-description" />
          <span className="skeleton project-skeleton-date" />
          <span className="skeleton project-skeleton-date" />
          <span className="skeleton project-skeleton-actions" />
        </div>
      ))}
    </div>
  )
}

function Projects() {
  const { user } = useAuth()
  const [projects, setProjects] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editingProject, setEditingProject] = useState(null)
  const [deletingProject, setDeletingProject] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [claimingId, setClaimingId] = useState(null)
  const [claimError, setClaimError] = useState('')
  const hasLoadedProjects = useRef(false)

  const loadProjects = useCallback(async (signal) => {
    setLoading(!hasLoadedProjects.current)
    setRefreshing(hasLoadedProjects.current)
    setError('')

    try {
      const response = await fetchProjects(signal)
      const results = readProjects(response)
      if (signal?.aborted) return
      setProjects(results)
      hasLoadedProjects.current = true
    } catch (requestError) {
      if (signal?.aborted) return
      setError(getErrorMessage(requestError))
    } finally {
      if (!signal?.aborted) {
        setLoading(false)
        setRefreshing(false)
      }
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    loadProjects(controller.signal)
    return () => controller.abort()
  }, [loadProjects])

  const openCreateForm = () => {
    setEditingProject(null)
    setNotice('')
    setFormOpen(true)
  }

  const openEditForm = (project) => {
    setEditingProject(project)
    setNotice('')
    setFormOpen(true)
  }

  const saveProject = async (values) => {
    const isEditing = Boolean(editingProject)
    const response = isEditing
      ? await updateProjectRequest(editingProject.id, values)
      : await createProjectRequest(values)
    const project = response?.data?.data

    if (response?.data?.success !== true || !project?.id) {
      throw new Error(
        response?.data?.error?.message || 'The server did not confirm the project change.',
      )
    }

    setProjects((currentProjects) => {
      const current = currentProjects || []
      if (isEditing) {
        return current.map((item) => (item.id === project.id ? project : item))
      }
      return [...current, project].sort((first, second) => first.id - second.id)
    })
    setNotice(isEditing ? 'Project changes saved.' : 'Project created.')
    setFormOpen(false)
    setEditingProject(null)
  }

  const confirmDelete = async () => {
    if (!deletingProject) return
    setDeleting(true)
    setDeleteError('')
    try {
      const response = await deleteProjectRequest(deletingProject.id)
      if (response?.data?.success !== true) {
        throw new Error(
          response?.data?.error?.message || 'The server did not confirm the deletion.',
        )
      }
      setProjects((currentProjects) =>
        (currentProjects || []).filter((project) => project.id !== deletingProject.id),
      )
      setNotice('Project deleted.')
      setDeletingProject(null)
    } catch (requestError) {
      setDeleteError(getErrorMessage(requestError))
    } finally {
      setDeleting(false)
    }
  }

  const claimLegacyProject = async (project) => {
    setClaimingId(project.id)
    setClaimError('')
    try {
      const response = await claimProjectRequest(project.id)
      if (response?.data?.success !== true) {
        throw new Error(response?.data?.error?.message || 'The project could not be claimed.')
      }
      await loadProjects()
      setNotice(`"${project.name}" is now owned by your team.`)
    } catch (requestError) {
      setClaimError(getErrorMessage(requestError))
    } finally {
      setClaimingId(null)
    }
  }

  return (
    <div className="page-view projects-page">
      <div className="projects-heading">
        <div>
          <div className="breadcrumb">
            <span>Workspace</span>
            <span className="breadcrumb-separator">/</span>
            <span className="breadcrumb-current">Projects</span>
          </div>
          <h2>Projects</h2>
          <p>Organize your work and keep each team initiative moving forward.</p>
        </div>
        <div className="projects-heading-actions">
          <button
            className="project-refresh-button"
            type="button"
            onClick={() => loadProjects()}
            disabled={loading || refreshing}
            aria-label="Refresh projects"
          >
            <RefreshCw
              size={15}
              className={refreshing ? 'is-spinning' : ''}
              aria-hidden="true"
            />
            Refresh
          </button>
          {user?.role === 'team_leader' && (
            <button className="create-project-button" type="button" onClick={openCreateForm}>
              <CirclePlus size={17} strokeWidth={1.9} aria-hidden="true" />
              New project
            </button>
          )}
        </div>
      </div>

      {error && projects !== null && (
        <div className="projects-alert projects-alert-error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>Couldn&apos;t refresh projects: {error}</span>
          <button type="button" onClick={() => loadProjects()}>Try again</button>
        </div>
      )}
      {notice && (
        <div className="projects-alert projects-alert-success" role="status">
          <Check size={16} aria-hidden="true" />
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} aria-label="Dismiss message">
            ×
          </button>
        </div>
      )}
      {claimError && (
        <div className="projects-alert projects-alert-error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>{claimError}</span>
          <button type="button" onClick={() => setClaimError('')} aria-label="Dismiss claim error">×</button>
        </div>
      )}

      {loading ? (
        <ProjectSkeleton />
      ) : projects === null ? (
        <section className="projects-load-error" role="alert">
          <span className="projects-error-icon"><AlertCircle size={21} /></span>
          <h3>Projects are unavailable</h3>
          <p>{error || 'Project information could not be loaded from the server.'}</p>
          <button className="project-refresh-button" type="button" onClick={() => loadProjects()}>
            <RefreshCw size={15} aria-hidden="true" />
            Try again
          </button>
        </section>
      ) : projects.length === 0 ? (
        <section className="projects-empty-state">
          <span className="projects-empty-icon"><FolderKanban size={22} /></span>
          <span className="projects-empty-eyebrow">YOUR WORKSPACE</span>
          <h3>No projects yet</h3>
          <p>Create a project to give your team&apos;s work a home.</p>
          {user?.role === 'team_leader' ? (
            <button className="create-project-button" type="button" onClick={openCreateForm}>
              <CirclePlus size={17} aria-hidden="true" />
              Create your first project
            </button>
          ) : (
            <p>Ask a Team Leader to add you to a project.</p>
          )}
        </section>
      ) : (
        <>
          <div className="projects-list-heading">
            <div>
              <h3>All projects</h3>
              <span>{projects.length} {projects.length === 1 ? 'project' : 'projects'}</span>
            </div>
          </div>
          <section className="projects-grid" aria-label="Projects">
            {projects.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                onEdit={openEditForm}
                onClaim={claimLegacyProject}
                claiming={claimingId === project.id}
                onDelete={(item) => {
                  setDeleteError('')
                  setDeletingProject(item)
                }}
              />
            ))}
          </section>
        </>
      )}

      {formOpen && (
        <ProjectFormModal
          key={editingProject?.id || 'new-project'}
          project={editingProject}
          onClose={() => {
            if (!formOpen) return
            setFormOpen(false)
            setEditingProject(null)
          }}
          onSave={saveProject}
        />
      )}

      {deletingProject && (
        <ConfirmDialog
          title={`Delete ${deletingProject.name}?`}
          description="This project and its user stories and tasks will be permanently deleted. This action cannot be undone."
          confirmLabel="Delete project"
          busy={deleting}
          error={deleteError}
          onCancel={() => {
            if (!deleting) setDeletingProject(null)
          }}
          onConfirm={confirmDelete}
        />
      )}
    </div>
  )
}

export default Projects
