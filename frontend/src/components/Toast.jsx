import { useEffect } from 'react'
import { CheckCircle2, CircleAlert, X } from 'lucide-react'

function Toast({ message, type = 'success', onDismiss }) {
  useEffect(() => {
    if (!message) return undefined
    const timerId = window.setTimeout(() => onDismiss?.(), 5000)
    return () => window.clearTimeout(timerId)
  }, [message, onDismiss])

  if (!message) return null

  const isError = type === 'error'
  const Icon = isError ? CircleAlert : CheckCircle2
  return (
    <div
      className={`app-toast app-toast-${isError ? 'error' : 'success'}`}
      role={isError ? 'alert' : 'status'}
    >
      <Icon size={17} aria-hidden="true" />
      <span>{message}</span>
      <button type="button" onClick={onDismiss} aria-label="Dismiss message">
        <X size={15} aria-hidden="true" />
      </button>
    </div>
  )
}

export default Toast
