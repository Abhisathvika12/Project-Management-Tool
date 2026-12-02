function MetricCard({ label, value, icon: Icon, tone, detail }) {
  return (
    <article className={`metric-card metric-card-${tone}`}>
      <div className="metric-card-top">
        <span className={`metric-icon metric-icon-${tone}`}>
          <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
        </span>
        <span className="metric-period">ALL TIME</span>
      </div>
      <div className="metric-value">{value.toLocaleString()}</div>
      <div className="metric-label">{label}</div>
      <div className="metric-card-bottom">
        <span>{detail}</span>
      </div>
    </article>
  )
}

export default MetricCard
