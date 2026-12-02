import { BriefcaseBusiness, CheckSquare2, Layers3, UserRound } from 'lucide-react'

const entityIcons = {
  project: BriefcaseBusiness,
  user_story: Layers3,
  task: CheckSquare2,
  user: UserRound,
}

function formatEntityType(entityType) {
  return entityType.replaceAll('_', ' ')
}

function formatAction(action) {
  if (!action) return 'Updated'
  return `${action.charAt(0).toUpperCase()}${action.slice(1)}`
}

function formatTimestamp(timestamp) {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return timestamp || ''
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

function ActivityFeed({ activities }) {
  return (
    <ol className="activity-list">
      {activities.map((activity) => {
        const Icon = entityIcons[activity.entity_type] || UserRound
        const key = `${activity.entity_type}-${activity.entity_id}-${activity.created_at}`
        return (
          <li className="activity-item" key={key}>
            <span className={`activity-icon activity-icon-${activity.entity_type}`}>
              <Icon size={15} strokeWidth={1.8} aria-hidden="true" />
            </span>
            <div className="activity-copy">
              <p>
                <strong>{formatAction(activity.action)}</strong>{' '}
                {formatEntityType(activity.entity_type)}{' '}
                <span className="activity-entity">#{activity.entity_id}</span>
              </p>
              <span className="activity-meta">
                {activity.user_name ? `By ${activity.user_name} · ` : ''}
                {formatTimestamp(activity.created_at)}
              </span>
            </div>
          </li>
        )
      })}
    </ol>
  )
}

export default ActivityFeed
