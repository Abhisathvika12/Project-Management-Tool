import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  CircleAlert,
  CircleCheck,
  Clipboard,
  Mail,
  RefreshCw,
  Search,
  UserPlus,
  UsersRound,
  X,
} from 'lucide-react'
import { useAuth } from '../context/useAuth.js'
import Toast from '../components/Toast.jsx'
import {
  claimProject as claimProjectRequest,
  fetchProjects,
} from '../services/projects.js'
import {
  acceptProjectInvitation,
  fetchMyInvitations,
  fetchProjectInvitations,
  fetchProjectProgress,
  inviteProjectMember,
  rejectProjectInvitation,
} from '../services/members.js'
import { fetchTasks } from '../services/tasks.js'
import './Team.css'

function readData(response, label) {
  const envelope = response?.data
  if (envelope?.success !== true || envelope.data == null) {
    throw new Error(envelope?.error?.message || `The server returned an invalid ${label} response.`)
  }
  return envelope.data
}

function errorMessage(error) {
  return (
    error.response?.data?.error?.message ||
    error.message ||
    'Something went wrong while loading project members.'
  )
}

function initials(name) {
  return String(name || '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
}

function TeamMemberCard({ member, tasks }) {
  const assigned = Number(member.assigned) || 0
  const completed = Number(member.completed) || 0
  const progress = assigned ? Math.round((completed / assigned) * 100) : 0

  return (
    <article className="team-member-card">
      <div className="team-member-card-top">
        <span className="team-member-avatar" aria-hidden="true">{initials(member.name)}</span>
        <span className={`team-member-role-badge${member.project_role === 'leader' ? ' is-leader' : ''}`}>
          {member.project_role === 'leader' ? 'Project leader' : 'Team member'}
        </span>
      </div>
      <div className="team-member-identity">
        <h3 title={member.name}>{member.name}</h3>
      </div>
      {member.email ? (
        <a className="team-member-email" href={`mailto:${member.email}`}>
          <Mail size={14} aria-hidden="true" />
          <span title={member.email}>{member.email}</span>
        </a>
      ) : (
        <span className="team-member-email team-email-private">Email visible to project leader</span>
      )}
      <div className="team-progress-summary">
        <strong>{completed}<span>/{assigned}</span></strong>
        <span>tasks completed</span>
        <b>{progress}%</b>
      </div>
      <div
        className="team-progress-track"
        role="progressbar"
        aria-label={`${member.name} task completion`}
        aria-valuemin="0"
        aria-valuemax="100"
        aria-valuenow={progress}
      >
        <span style={{ width: `${progress}%` }} />
      </div>
      <div className="team-member-stats">
        <span><i className="team-stat-dot stat-progress" />{member.in_progress || 0} in progress</span>
        <span><i className="team-stat-dot stat-overdue" />{member.overdue || 0} overdue</span>
      </div>
      <div className="team-assigned-work">
        <strong>Assigned work <span>{tasks.length}</span></strong>
        {tasks.length ? (
          <ul>
            {tasks.map((task) => (
              <li key={task.id}>
                <span title={task.title}>{task.title}</span>
                <small className={`team-task-status task-${task.status}`}>{String(task.status).replaceAll('_', ' ')}</small>
              </li>
            ))}
          </ul>
        ) : (
          <p>No tasks assigned in this project.</p>
        )}
      </div>
    </article>
  )
}

function TeamSkeleton() {
  return (
    <div className="team-members-grid" aria-label="Loading project team">
      {[0, 1, 2].map((item) => (
        <div className="team-member-card team-member-skeleton" key={item}>
          <span className="team-skeleton-avatar" />
          <span className="team-skeleton-name" />
          <span className="team-skeleton-email" />
          <span className="team-skeleton-actions" />
        </div>
      ))}
    </div>
  )
}

function MemberInvitations({
  invitations,
  loading,
  error,
  respondingId,
  onAccept,
  onReject,
  onRetry,
}) {
  return (
    <section className="team-invitations-panel">
      <div className="team-invitations-heading">
        <span className="team-invite-icon"><Mail size={18} aria-hidden="true" /></span>
        <div>
          <strong>Project invitations</strong>
          <small>Accept an invitation to join its project, or reject it.</small>
        </div>
      </div>
      {error && (
        <div className="team-form-error" role="alert">
          {error}
          <button type="button" onClick={onRetry}>Try again</button>
        </div>
      )}
      {loading && !invitations?.length ? (
        <p className="team-invitations-empty" role="status">Loading invitations...</p>
      ) : invitations?.length ? (
        <ul className="team-invitations-list">
          {invitations.map((invitation) => (
            <li className="team-invitation-item" key={invitation.id}>
              <div className="team-invitation-copy">
                <strong>{invitation.project_name}</strong>
                <small>
                  Invited by {invitation.invited_by_name || 'a project leader'}
                  {invitation.created_at
                    ? ` · ${new Date(invitation.created_at).toLocaleDateString()}`
                    : ''}
                </small>
              </div>
              <span className={`team-invitation-status status-${invitation.status}`}>
                {invitation.status}
              </span>
              {invitation.status === 'pending' && (
                <div className="team-invitation-actions">
                  <button
                    className="team-add-button"
                    type="button"
                    onClick={() => onAccept(invitation)}
                    disabled={respondingId === invitation.id}
                  >
                    <CircleCheck size={14} aria-hidden="true" />
                    {respondingId === invitation.id ? 'Saving...' : 'Accept'}
                  </button>
                  <button
                    className="team-action-button"
                    type="button"
                    onClick={() => onReject(invitation)}
                    disabled={respondingId === invitation.id}
                  >
                    <X size={14} aria-hidden="true" />
                    Reject
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="team-invitations-empty">You don’t have any project invitations.</p>
      )}
    </section>
  )
}

function ProjectInvitationHistory({ invitations, loading, error, onRetry }) {
  return (
    <div className="team-invitation-history">
      <div className="team-invitation-history-heading">
        <strong>Invitations</strong>
        <small>Pending, accepted, and rejected invitations for this project.</small>
      </div>
      {error ? (
        <div className="team-form-error" role="alert">
          {error}
          <button type="button" onClick={onRetry}>Try again</button>
        </div>
      ) : loading && !invitations?.length ? (
        <p className="team-invitations-empty" role="status">Loading invitations...</p>
      ) : invitations?.length ? (
        <ul className="team-invitations-list">
          {invitations.map((invitation) => (
            <li className="team-invitation-item" key={invitation.id}>
              <div className="team-invitation-copy">
                <strong>{invitation.email}</strong>
                <small>
                  Invited by {invitation.invited_by_name || 'a project leader'}
                  {invitation.created_at
                    ? ` · ${new Date(invitation.created_at).toLocaleDateString()}`
                    : ''}
                </small>
              </div>
              <span className={`team-invitation-status status-${invitation.status}`}>
                {invitation.status}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="team-invitations-empty">No invitations have been sent for this project.</p>
      )}
    </div>
  )
}

function Team() {
  const { user } = useAuth()
  const isLeader = user?.role === 'team_leader'
  const [projects, setProjects] = useState(null)
  const [selectedProjectId, setSelectedProjectId] = useState('')
  const [members, setMembers] = useState(null)
  const [projectTasks, setProjectTasks] = useState(null)
  const [unassigned, setUnassigned] = useState(null)
  const [loadingProjects, setLoadingProjects] = useState(true)
  const [loadingTeam, setLoadingTeam] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [teamError, setTeamError] = useState('')
  const [email, setEmail] = useState('')
  const [inviting, setInviting] = useState(false)
  const [inviteError, setInviteError] = useState('')
  const [inviteResult, setInviteResult] = useState(null)
  const [claimingProject, setClaimingProject] = useState(false)
  const [claimError, setClaimError] = useState('')
  const [copyMessage, setCopyMessage] = useState('')
  const [search, setSearch] = useState('')
  const [invitations, setInvitations] = useState(null)
  const [invitationsLoading, setInvitationsLoading] = useState(false)
  const [invitationsError, setInvitationsError] = useState('')
  const [respondingInvitationId, setRespondingInvitationId] = useState(null)
  const [invitationToast, setInvitationToast] = useState(null)

  const selectedProject = useMemo(
    () => (projects || []).find((project) => String(project.id) === selectedProjectId) || null,
    [projects, selectedProjectId],
  )
  const filteredMembers = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    if (!query) return members || []
    return (members || []).filter((member) =>
      `${member.name || ''} ${member.email || ''}`.toLocaleLowerCase().includes(query),
    )
  }, [members, search])

  const loadProjects = useCallback(async (signal) => {
    setLoadingProjects(true)
    setError('')
    try {
      const data = readData(await fetchProjects(signal), 'projects')
      if (!Array.isArray(data)) throw new Error('The server returned an invalid project list.')
      if (signal?.aborted) return
      setProjects(data)
      setSelectedProjectId((current) =>
        data.some((project) => String(project.id) === current)
          ? current
          : data[0] ? String(data[0].id) : '',
      )
    } catch (requestError) {
      if (!signal?.aborted) setError(errorMessage(requestError))
    } finally {
      if (!signal?.aborted) setLoadingProjects(false)
    }
  }, [])

  const loadProjectTeam = useCallback(async (signal, isRefresh = false) => {
    if (!selectedProjectId) {
      setMembers(null)
      setProjectTasks(null)
      setUnassigned(null)
      setLoadingTeam(false)
      return
    }
    if (isRefresh) setRefreshing(true)
    else setLoadingTeam(true)
    setTeamError('')
    try {
      const [progressResponse, tasksResponse] = await Promise.all([
        fetchProjectProgress(selectedProjectId, signal),
        fetchTasks({ project_id: selectedProjectId }, signal),
      ])
      const data = readData(progressResponse, 'project progress')
      const tasks = readData(tasksResponse, 'project tasks')
      if (!Array.isArray(data.members) || !data.unassigned) {
        throw new Error('The server returned incomplete project progress data.')
      }
      if (!Array.isArray(tasks)) throw new Error('The server returned an invalid project task list.')
      if (signal?.aborted) return
      setMembers(data.members)
      setUnassigned(data.unassigned)
      setProjectTasks(tasks)
    } catch (requestError) {
      if (!signal?.aborted) setTeamError(errorMessage(requestError))
    } finally {
      if (!signal?.aborted) {
        setLoadingTeam(false)
        setRefreshing(false)
      }
    }
  }, [selectedProjectId])

  const loadInvitations = useCallback(async (signal) => {
    if (isLeader && (!selectedProjectId || selectedProject?.current_user_role !== 'leader')) {
      setInvitations([])
      setInvitationsLoading(false)
      setInvitationsError('')
      return
    }

    setInvitationsLoading(true)
    setInvitationsError('')
    try {
      const response = isLeader
        ? await fetchProjectInvitations(selectedProjectId, signal)
        : await fetchMyInvitations(signal)
      const data = readData(response, 'invitations')
      if (!Array.isArray(data)) throw new Error('The server returned an invalid invitation list.')
      if (!signal?.aborted) setInvitations(data)
    } catch (requestError) {
      if (!signal?.aborted) setInvitationsError(errorMessage(requestError))
    } finally {
      if (!signal?.aborted) setInvitationsLoading(false)
    }
  }, [isLeader, selectedProject?.current_user_role, selectedProjectId])

  useEffect(() => {
    const controller = new AbortController()
    Promise.resolve().then(() => {
      if (!controller.signal.aborted) loadProjects(controller.signal)
    })
    return () => controller.abort()
  }, [loadProjects])

  useEffect(() => {
    const controller = new AbortController()
    Promise.resolve().then(() => {
      if (!controller.signal.aborted) loadProjectTeam(controller.signal)
    })
    return () => controller.abort()
  }, [loadProjectTeam])

  useEffect(() => {
    const controller = new AbortController()
    Promise.resolve().then(() => {
      if (!controller.signal.aborted) loadInvitations(controller.signal)
    })
    return () => controller.abort()
  }, [loadInvitations])

  const refresh = async () => {
    const controller = new AbortController()
    setRefreshing(true)
    await Promise.all([
      loadProjects(controller.signal),
      loadProjectTeam(controller.signal, true),
      loadInvitations(controller.signal),
    ])
    setRefreshing(false)
  }

  const claimSelectedProject = async () => {
    if (!selectedProject) return
    setClaimingProject(true)
    setClaimError('')
    try {
      const result = readData(
        await claimProjectRequest(selectedProject.id),
        'project claim',
      )
      if (result.current_user_role !== 'leader') {
        throw new Error('The server did not confirm project ownership.')
      }
      setInvitationToast({
        message: 'Project claimed. Existing stories, tasks, and assignments were preserved.',
        type: 'success',
      })
      await Promise.all([
        loadProjects(),
        loadProjectTeam(undefined, true),
      ])
    } catch (requestError) {
      setClaimError(errorMessage(requestError))
    } finally {
      setClaimingProject(false)
    }
  }

  const inviteMember = async (event) => {
    event.preventDefault()
    if (!selectedProjectId) return
    setInviting(true)
    setInviteError('')
    setInviteResult(null)
    setCopyMessage('')
    try {
      const result = readData(
        await inviteProjectMember(selectedProjectId, email.trim()),
        'invitation',
      )
      setInviteResult(result)
      setInvitationToast({
        message: `Invitation sent to ${result.email}; it is pending their response.`,
        type: 'success',
      })
      setEmail('')
      await loadInvitations()
    } catch (requestError) {
      setInviteError(errorMessage(requestError))
      setInvitationToast({
        message: errorMessage(requestError),
        type: 'error',
      })
    } finally {
      setInviting(false)
    }
  }

  const respondToInvitation = async (invitation, action) => {
    setRespondingInvitationId(invitation.id)
    setInvitationsError('')
    try {
      const response = action === 'accept'
        ? await acceptProjectInvitation(invitation.id)
        : await rejectProjectInvitation(invitation.id)
      const result = readData(response, 'invitation')
      await Promise.all([
        loadInvitations(),
        action === 'accept' ? loadProjects() : Promise.resolve(),
      ])
      setInvitationToast({
        message: action === 'accept'
          ? `You joined ${result.project_name}.`
          : `You rejected the invitation to ${result.project_name}.`,
        type: 'success',
      })
    } catch (requestError) {
      setInvitationsError(errorMessage(requestError))
      setInvitationToast({
        message: errorMessage(requestError),
        type: 'error',
      })
    } finally {
      setRespondingInvitationId(null)
    }
  }

  const copyInviteLink = async () => {
    if (!inviteResult?.invite_url) return
    try {
      await navigator.clipboard.writeText(inviteResult.invite_url)
      setCopyMessage('Invitation link copied.')
    } catch {
      setCopyMessage('Copy was unavailable. Select and copy the invitation link above.')
    }
  }

  return (
    <div className="page-view team-page">
      <Toast
        message={invitationToast?.message}
        type={invitationToast?.type}
        onDismiss={() => setInvitationToast(null)}
      />
      <div className="team-heading">
        <div>
          <div className="breadcrumb">
            <span>Workspace</span>
            <span className="breadcrumb-separator">/</span>
            <span className="breadcrumb-current">Team</span>
          </div>
          <h2>Team</h2>
          <p>Review project invitations, teammates, and task progress.</p>
        </div>
        <button
          className="team-refresh-button"
          type="button"
          onClick={refresh}
          disabled={loadingProjects || loadingTeam || refreshing}
          aria-label="Refresh team and project progress"
        >
          <RefreshCw size={15} className={refreshing ? 'is-spinning' : ''} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {error && (
        <div className="team-alert team-alert-error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>{error}</span>
          <button type="button" onClick={refresh}>Try again</button>
        </div>
      )}
      {teamError && (
        <div className="team-alert team-alert-error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>{teamError}</span>
          <button type="button" onClick={() => loadProjectTeam()}>Try again</button>
        </div>
      )}
      {!isLeader && (
        <MemberInvitations
          invitations={invitations}
          loading={invitationsLoading}
          error={invitationsError}
          respondingId={respondingInvitationId}
          onAccept={(invitation) => respondToInvitation(invitation, 'accept')}
          onReject={(invitation) => respondToInvitation(invitation, 'reject')}
          onRetry={() => loadInvitations()}
        />
      )}

      {loadingProjects ? (
        <TeamSkeleton />
      ) : projects === null ? (
        <section className="team-state-panel" role="alert">
          <span className="team-state-icon team-state-error-icon"><AlertCircle size={21} /></span>
          <h3>Projects are unavailable</h3>
          <p>{error || 'Project information could not be loaded from the server.'}</p>
          <button className="team-refresh-button" type="button" onClick={refresh}>Try again</button>
        </section>
      ) : projects.length === 0 ? (
        <section className="team-state-panel">
          <span className="team-state-icon"><UsersRound size={22} /></span>
          <span className="team-state-eyebrow">PROJECT COLLABORATION</span>
          <h3>No projects to show</h3>
          <p>
            {isLeader
              ? 'Create a project first, then invite registered teammates to collaborate.'
              : 'You will see project teammates and their progress when you are added to a project.'}
          </p>
        </section>
      ) : (
        <>
          <section className="team-project-toolbar">
            <div className="team-project-select-copy">
              <span className="team-project-select-icon"><UsersRound size={17} /></span>
              <span>
                <strong>Project team</strong>
                <small>{projects.length} {projects.length === 1 ? 'project' : 'projects'} available</small>
              </span>
            </div>
            <label className="team-project-select">
              <span>Project</span>
              <select
                value={selectedProjectId}
                onChange={(event) => {
                  setSelectedProjectId(event.target.value)
                  setMembers(null)
                  setProjectTasks(null)
                  setUnassigned(null)
                  setInviteResult(null)
                  setInviteError('')
                  setTeamError('')
                  setInvitations(null)
                  setInvitationsError('')
                  setSearch('')
                }}
                aria-label="Select project"
              >
                {projects.map((project) => (
                  <option key={project.id} value={String(project.id)}>{project.name}</option>
                ))}
              </select>
            </label>
          </section>

          {selectedProject && (
            <section className="team-project-summary">
              <div>
                <span className="team-project-summary-eyebrow">CURRENT PROJECT</span>
                <h3>{selectedProject.name}</h3>
                <p>{selectedProject.description || 'No project description.'}</p>
              </div>
              <div className="team-project-summary-actions">
                <span className={`team-project-status status-${String(selectedProject.status).toLowerCase().replace(/\s+/g, '-')}`}>
                  {selectedProject.status}
                </span>
                {isLeader && selectedProject.can_claim && (
                  <button
                    className="team-add-button"
                    type="button"
                    onClick={claimSelectedProject}
                    disabled={claimingProject}
                  >
                    {claimingProject ? 'Claiming...' : 'Claim Project'}
                  </button>
                )}
              </div>
            </section>
          )}
          {claimError && <div className="team-form-error" role="alert">{claimError}</div>}

          {isLeader && selectedProject?.current_user_role === 'leader' && (
            <section className="team-invite-panel">
              <div className="team-invite-copy">
                <span className="team-invite-icon"><UserPlus size={18} /></span>
                <span>
                  <strong>Invite a team member</strong>
                  <small>Invited members must accept before they can access this project.</small>
                </span>
              </div>
              <form className="team-invite-form" onSubmit={inviteMember}>
                <label className="team-visually-hidden" htmlFor="team-invite-email">Email address</label>
                <input
                  id="team-invite-email"
                  type="email"
                  required
                  maxLength={254}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="teammate@example.com"
                  autoComplete="email"
                />
                <button className="team-add-button" type="submit" disabled={inviting}>
                  <UserPlus size={15} aria-hidden="true" />
                  {inviting ? 'Sending...' : 'Invite Team Member'}
                </button>
              </form>
              {inviteError && <div className="team-form-error" role="alert">{inviteError}</div>}
              {inviteResult?.invite_url && (
                <div className="team-invite-result team-invite-link" role="status">
                  <Mail size={16} />
                  <div>
                    <strong>Share this signup link</strong>
                    <span>It expires {inviteResult.expires_at ? new Date(inviteResult.expires_at).toLocaleString() : 'in 7 days'}.</span>
                    <input readOnly value={inviteResult.invite_url} aria-label="Invitation signup link" />
                  </div>
                  <button type="button" onClick={copyInviteLink} aria-label="Copy invitation link">
                    <Clipboard size={15} />
                  </button>
                  {copyMessage && <small>{copyMessage}</small>}
                </div>
              )}
              <ProjectInvitationHistory
                invitations={invitations}
                loading={invitationsLoading}
                error={invitationsError}
                onRetry={() => loadInvitations()}
              />
            </section>
          )}

          <div className="team-members-heading">
            <div>
              <span className="team-list-icon"><UsersRound size={17} aria-hidden="true" /></span>
              <h3>People and progress</h3>
              {members && <span className="team-member-count">{members.length} members</span>}
            </div>
            {members?.length > 0 && (
              <label className="team-search">
                <Search size={15} aria-hidden="true" />
                <span className="team-visually-hidden">Search project members by name or email</span>
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search name or email"
                  aria-label="Search project members by name or email"
                />
                {search && (
                  <button type="button" onClick={() => setSearch('')} aria-label="Clear search">
                    <X size={14} aria-hidden="true" />
                  </button>
                )}
              </label>
            )}
            <span className="team-progress-legend">
              <i className="team-stat-dot stat-progress" /> In progress
              <i className="team-stat-dot stat-overdue" /> Overdue
            </span>
          </div>

          {loadingTeam ? (
            <TeamSkeleton />
          ) : members === null ? (
            <section className="team-state-panel team-search-empty">
              <span className="team-state-icon team-state-error-icon"><CircleAlert size={21} /></span>
              <h3>Progress is unavailable</h3>
              <p>{teamError || 'Could not load this project’s member progress.'}</p>
              <button className="team-refresh-button" type="button" onClick={() => loadProjectTeam()}>
                Try again
              </button>
            </section>
          ) : members.length === 0 ? (
            <section className="team-state-panel team-search-empty">
              <span className="team-state-icon"><UsersRound size={21} /></span>
              <h3>No project members yet</h3>
              <p>{isLeader ? 'Invite a teammate above to get started.' : 'No members are currently listed for this project.'}</p>
            </section>
          ) : filteredMembers.length === 0 ? (
            <section className="team-state-panel team-search-empty">
              <span className="team-state-icon"><Search size={21} /></span>
              <h3>No matching members</h3>
              <p>Try a different name or email address.</p>
              <button className="team-refresh-button" type="button" onClick={() => setSearch('')}>
                Clear search
              </button>
            </section>
          ) : (
            <section className="team-members-grid" aria-label="Project members and task progress">
              {filteredMembers.map((member) => (
                <TeamMemberCard
                  key={member.id}
                  member={member}
                  tasks={(projectTasks || []).filter((task) => task.assignee_id === member.id)}
                />
              ))}
            </section>
          )}

          {unassigned && unassigned.assigned > 0 && (
            <div className="team-unassigned-note" role="status">
              <CircleAlert size={16} />
              <span>
                {unassigned.assigned} {unassigned.assigned === 1 ? 'task has' : 'tasks have'} no assignee yet:
                {' '}{(projectTasks || []).filter((task) => task.assignee_id === null).map((task) => task.title).join(', ')}
              </span>
            </div>
          )}
        </>
      )}
    </div>
  )
}

export default Team
