import { ArrowUpRight, Sparkles } from 'lucide-react'

function PagePlaceholder({ icon: Icon, section, title, description, emptyMessage }) {
  return (
    <div className="page-view">
      <div className="page-intro">
        <div>
          <div className="breadcrumb">
            <span>Workspace</span>
            <span className="breadcrumb-separator">/</span>
            <span className="breadcrumb-current">{section}</span>
          </div>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
        <div className="page-intro-mark" aria-hidden="true">
          <Sparkles size={18} />
        </div>
      </div>

      <section className="empty-panel" aria-label={`${section} placeholder`}>
        <div className="empty-art" aria-hidden="true">
          <div className="empty-art-card empty-art-card-back">
            <span />
            <span />
            <span />
          </div>
          <div className="empty-art-card empty-art-card-front">
            <span className="empty-art-icon"><Icon size={23} strokeWidth={1.7} /></span>
            <span className="empty-art-line empty-art-line-long" />
            <span className="empty-art-line" />
            <span className="empty-art-dots"><i /><i /><i /></span>
          </div>
          <span className="empty-art-sparkle sparkle-one">✳</span>
          <span className="empty-art-sparkle sparkle-two">✦</span>
        </div>
        <span className="empty-eyebrow">YOUR WORKSPACE, AT A GLANCE</span>
        <h3>{emptyMessage}</h3>
        <p>Once this area is connected to your workspace, you&apos;ll find everything you need right here.</p>
        <span className="placeholder-badge">
          <span className="badge-dot" />
          Ready to get started
          <ArrowUpRight size={14} aria-hidden="true" />
        </span>
      </section>
    </div>
  )
}

export default PagePlaceholder
