import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  BriefcaseBusiness,
  Check,
  CheckSquare2,
  CircleAlert,
  Clock3,
  Layers3,
  RefreshCw,
  UsersRound,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import ActivityFeed from '../components/dashboard/ActivityFeed.jsx'
import MetricCard from '../components/dashboard/MetricCard.jsx'
import { fetchDashboardActivities, fetchDashboardStats } from '../services/dashboard.js'
import { fetchTasks } from '../services/tasks.js'
import './Dashboard.css'

const metricCards = [
  {
    label: 'Total projects',
    key: 'total_projects',
    icon: BriefcaseBusiness,
    tone: 'blue',
    detail: 'Across your workspace',
  },
  {
    label: 'User stories',
    key: 'total_user_stories',
    icon: Layers3,
    tone: 'violet',
    detail: 'Across all projects',
  },
  {
    label: 'Total tasks',
    key: 'total_tasks',
    icon: CheckSquare2,
    tone: 'amber',
    detail: 'All tracked work',
  },
  {
    label: 'Team members',
    key: 'team_members',
    icon: UsersRound,
    tone: 'green',
    detail: 'In your workspace',
  },
]

const taskStatuses = [
  { label: 'Completed', key: 'completed_tasks', icon: Check, tone: 'complete' },
  { label: 'In progress', key: 'in_progress_tasks', icon: Clock3, tone: 'progress' },
  { label: 'Pending', key: 'pending_tasks', icon: CircleAlert, tone: 'pending' },
]

function readEnvelope(response, section) {
  const envelope = response?.data
  if (!envelope || envelope.success !== true || envelope.data == null) {
    throw new Error(envelope?.error?.message || `Could not load ${section}.`)
  }
  return envelope.data
}

function validateStats(stats) {
  const numericFields = [
    'total_projects',
    'total_user_stories',
    'total_tasks',
    'completed_tasks',
    'pending_tasks',
    'in_progress_tasks',
    'team_members',
    'overall_completion_percentage',
  ]
  if (
    !stats ||
    numericFields.some((field) => !Number.isFinite(stats[field]) || stats[field] < 0)
  ) {
    throw new Error('The dashboard statistics response was incomplete or invalid.')
  }
  return stats
}

function getErrorMessage(error) {
  return (
    error.response?.data?.error?.message ||
    error.message ||
    'Something went wrong while loading the dashboard.'
  )
}

function Dashboard() {
  const [stats, setStats] = useState(null)
  const [activities, setActivities] = useState(null)
  const [myTasks, setMyTasks] = useState(null)
  const [statsError, setStatsError] = useState('')
  const [activitiesError, setActivitiesError] = useState('')
  const [tasksError, setTasksError] = useState('')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [lastUpdated, setLastUpdated] = useState(null)
  const hasLoadedData = useRef(false)

  const loadDashboard = useCallback(async (signal) => {
    setLoading(!hasLoadedData.current)
    setRefreshing(hasLoadedData.current)
    setStatsError('')
    setActivitiesError('')
    setTasksError('')

    const [statsResult, activitiesResult, tasksResult] = await Promise.allSettled([
      fetchDashboardStats(signal),
      fetchDashboardActivities(signal),
      fetchTasks({ mine: true }, signal),
    ])

    if (signal?.aborted) return
    let requestFailed = false

    if (statsResult.status === 'fulfilled') {
      try {
        setStats(validateStats(readEnvelope(statsResult.value, 'dashboard statistics')))
        hasLoadedData.current = true
      } catch (error) {
        requestFailed = true
        setStatsError(getErrorMessage(error))
      }
    } else {
      requestFailed = true
      setStatsError(getErrorMessage(statsResult.reason))
    }

    if (activitiesResult.status === 'fulfilled') {
      try {
        const data = readEnvelope(activitiesResult.value, 'recent activity')
        if (!Array.isArray(data)) {
          throw new Error('The recent activity response was invalid.')
        }
        setActivities(data)
        hasLoadedData.current = true
      } catch (error) {
        requestFailed = true
        setActivitiesError(getErrorMessage(error))
      }
    } else {
      requestFailed = true
      setActivitiesError(getErrorMessage(activitiesResult.reason))
    }

    if (tasksResult.status === 'fulfilled') {
      try {
        const data = readEnvelope(tasksResult.value, 'your assigned tasks')
        if (!Array.isArray(data)) throw new Error('The task response was invalid.')
        setMyTasks(data)
      } catch (error) {
        requestFailed = true
        setTasksError(getErrorMessage(error))
      }
    } else {
      requestFailed = true
      setTasksError(getErrorMessage(tasksResult.reason))
    }

    if (!requestFailed) setLastUpdated(new Date())
    setLoading(false)
    setRefreshing(false)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    loadDashboard(controller.signal)
    return () => controller.abort()
  }, [loadDashboard])

  const handleRefresh = () => loadDashboard()
  const progress = stats
    ? Math.min(100, Math.max(0, stats.overall_completion_percentage))
    : 0

  return (
    <div className="page-view dashboard-page">
      <div className="dashboard-heading">
        <div>
          <div className="breadcrumb">
            <span>Workspace</span>
            <span className="breadcrumb-separator">/</span>
            <span className="breadcrumb-current">Overview</span>
          </div>
          <h2>{stats?.role === 'team_member' ? 'Your work at a glance' : 'Work at a glance'}</h2>
          <p>
            {stats?.role === 'team_member'
              ? 'See your assigned work and the progress of projects you share.'
              : 'Track progress and stay close to the work happening across your team.'}
          </p>
        </div>
        <div className="dashboard-heading-actions">
          {lastUpdated && (
            <span className="last-updated">
              Updated {lastUpdated.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
            </span>
          )}
          <button
            className="refresh-button"
            type="button"
            onClick={handleRefresh}
            disabled={loading || refreshing}
          >
            <RefreshCw
              size={15}
              className={refreshing ? 'refresh-icon is-spinning' : 'refresh-icon'}
              aria-hidden="true"
            />
            Refresh
          </button>
        </div>
      </div>

      {statsError && stats && (
        <div className="dashboard-error" role="alert">
          <CircleAlert size={17} aria-hidden="true" />
          <span>Couldn&apos;t refresh statistics: {statsError}</span>
        </div>
      )}

      {stats ? (
        <>
          <section className="metric-grid" aria-label="Workspace statistics">
            {metricCards.map((card) => {
              const isMember = stats.role === 'team_member'
              const memberDetails = {
                total_projects: 'Projects you belong to',
                total_user_stories: 'In shared projects',
                total_tasks: 'Assigned to you',
                team_members: 'Across shared projects',
              }
              return (
                <MetricCard
                  key={card.key}
                  label={isMember && card.key === 'total_tasks' ? 'My tasks' : card.label}
                  value={stats[card.key]}
                  icon={card.icon}
                  tone={card.tone}
                  detail={isMember ? memberDetails[card.key] : card.detail}
                />
              )
            })}
          </section>

          <section className="dashboard-main-grid">
            <article className="dashboard-panel progress-panel">
              <div className="panel-heading">
                <div>
                  <span className="panel-eyebrow">DELIVERY</span>
                  <h3>Task progress</h3>
                </div>
                <span className="panel-heading-icon progress-heading-icon">
                  <BarChart3 size={18} aria-hidden="true" />
                </span>
              </div>

              <div className="progress-summary">
                <div>
                  <span className="progress-value">{progress.toFixed(1)}%</span>
                  <span className="progress-caption">
                    {stats.role === 'team_member' ? 'your task completion' : 'overall completion'}
                  </span>
                </div>
                <span className="progress-total">
                  {stats.completed_tasks} of {stats.total_tasks} tasks
                </span>
              </div>
              <div
                className="progress-track"
                role="progressbar"
                aria-label="Overall task completion"
                aria-valuemin="0"
                aria-valuemax="100"
                aria-valuenow={progress}
              >
                <span className="progress-fill" style={{ width: `${progress}%` }} />
              </div>

              <div className="status-list">
                {taskStatuses.map(({ label, key, icon: Icon, tone }) => (
                  <div className="status-row" key={key}>
                    <span className={`status-icon status-icon-${tone}`}>
                      <Icon size={14} aria-hidden="true" />
                    </span>
                    <span className="status-label">{label}</span>
                    <span className="status-count">{stats[key]}</span>
                  </div>
                ))}
              </div>
            </article>

            <article className="dashboard-panel activity-panel">
              <div className="panel-heading">
                <div>
                  <span className="panel-eyebrow">WORKSPACE FEED</span>
                  <h3>Recent activity</h3>
                </div>
                <span className="panel-heading-icon activity-heading-icon">
                  <Activity size={18} aria-hidden="true" />
                </span>
              </div>
              {activitiesError && (
                <div className="activity-inline-error" role="alert">
                  <span>{activitiesError}</span>
                  <button type="button" onClick={handleRefresh}>Try again</button>
                </div>
              )}
              {activities === null && loading ? (
                <div className="activity-skeleton-list" aria-label="Loading recent activity">
                  {[0, 1, 2, 3].map((item) => (
                    <div className="activity-skeleton-row" key={item}>
                      <span className="skeleton skeleton-avatar" />
                      <span className="activity-skeleton-lines">
                        <span className="skeleton skeleton-line" />
                        <span className="skeleton skeleton-line skeleton-line-short" />
                      </span>
                    </div>
                  ))}
                </div>
              ) : activities?.length ? (
                <ActivityFeed activities={activities} />
              ) : activitiesError ? null : (
                <div className="activity-empty">
                  <span className="activity-empty-icon"><Activity size={19} /></span>
                  <strong>No recent activity yet</strong>
                  <span>Updates will appear here as work happens.</span>
                </div>
              )}
              {activities?.length > 0 && (
                <div className="activity-footer">
                  <span>Latest workspace updates</span>
                  <ArrowUpRight size={14} aria-hidden="true" />
                </div>
              )}
            </article>
          </section>
          <section className="dashboard-panel dashboard-my-tasks">
            <div className="panel-heading">
              <div>
                <span className="panel-eyebrow">PERSONAL WORK QUEUE</span>
                <h3>Tasks assigned to you</h3>
              </div>
              <Link className="dashboard-tasks-link" to="/my-tasks">View all</Link>
            </div>
            {tasksError && (
              <div className="activity-inline-error" role="alert">
                <span>{tasksError}</span>
                <button type="button" onClick={handleRefresh}>Try again</button>
              </div>
            )}
            {myTasks === null && loading ? (
              <div className="dashboard-task-skeleton" aria-label="Loading assigned tasks">
                {[0, 1, 2].map((item) => <span className="skeleton" key={item} />)}
              </div>
            ) : myTasks?.length ? (
              <div className="dashboard-task-list">
                {myTasks.slice(0, 5).map((task) => (
                  <Link
                    className="dashboard-task-row"
                    key={task.id}
                    to={`/projects/${task.project_id}`}
                  >
                    <span className={`dashboard-task-status status-${task.status}`}>
                      {task.status.replaceAll('_', ' ')}
                    </span>
                    <span className="dashboard-task-copy">
                      <strong>{task.title}</strong>
                      <small>{task.project_name} · {task.story_title}</small>
                    </span>
                    <span className="dashboard-task-due">
                      {task.due_date || 'No due date'}
                    </span>
                  </Link>
                ))}
              </div>
            ) : tasksError ? null : (
              <div className="dashboard-task-empty">
                <CheckSquare2 size={18} />
                <span>No tasks are assigned to you yet.</span>
              </div>
            )}
          </section>
        </>
      ) : loading ? (
        <DashboardLoading />
      ) : (
        <section className="dashboard-load-error" role="alert">
          <span className="load-error-icon"><CircleAlert size={21} /></span>
          <h3>Dashboard data is unavailable</h3>
          <p>{statsError || 'The statistics could not be loaded from the server.'}</p>
          <button className="refresh-button" type="button" onClick={handleRefresh}>
            <RefreshCw size={15} aria-hidden="true" />
            Try again
          </button>
        </section>
      )}
    </div>
  )
}

function DashboardLoading() {
  return (
    <>
      <section className="metric-grid" aria-label="Loading workspace statistics">
        {[0, 1, 2, 3].map((item) => (
          <div className="metric-card metric-card-skeleton" key={item}>
            <span className="skeleton skeleton-icon" />
            <span className="skeleton skeleton-line skeleton-label" />
            <span className="skeleton skeleton-value" />
            <span className="skeleton skeleton-line skeleton-line-short" />
          </div>
        ))}
      </section>
      <section className="dashboard-main-grid">
        <div className="dashboard-panel panel-skeleton">
          <span className="skeleton skeleton-line skeleton-label" />
          <span className="skeleton skeleton-value" />
          <span className="skeleton skeleton-progress" />
          <span className="skeleton skeleton-line" />
          <span className="skeleton skeleton-line" />
        </div>
        <div className="dashboard-panel panel-skeleton">
          <span className="skeleton skeleton-line skeleton-label" />
          <span className="skeleton skeleton-line" />
          <span className="skeleton skeleton-line" />
          <span className="skeleton skeleton-line" />
        </div>
      </section>
    </>
  )
}

export default Dashboard
