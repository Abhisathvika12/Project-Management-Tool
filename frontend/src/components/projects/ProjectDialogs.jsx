import { AlertTriangle, X } from 'lucide-react'

export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  busy,
  error,
  onCancel,
  onConfirm,
}) {
  return (
    <div
      className="project-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel()
      }}
    >
      <section
        className="project-confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="project-confirm-title"
        aria-describedby="project-confirm-description"
      >
        <button
          className="project-dialog-close confirm-close"
          type="button"
          onClick={onCancel}
          disabled={busy}
          aria-label="Close confirmation"
        >
          <X size={18} />
        </button>
        <span className="confirm-warning-icon"><AlertTriangle size={21} /></span>
        <h2 id="project-confirm-title">{title}</h2>
        <p id="project-confirm-description">{description}</p>
        {error && <div className="project-form-error" role="alert">{error}</div>}
        <div className="project-form-actions">
          <button
            className="project-cancel-button"
            type="button"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            className="confirm-delete-button"
            type="button"
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Deleting...' : confirmLabel}
          </button>
        </div>
      </section>
    </div>
  )
}
