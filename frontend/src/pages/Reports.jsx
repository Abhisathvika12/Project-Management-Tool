import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  BarChart3,
  Check,
  Clock3,
  Download,
  FileSpreadsheet,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from 'lucide-react'
import {
  downloadReport as downloadReportRequest,
  fetchReportJobs,
  generateProjectSummary,
} from '../services/reports.js'
import './Reports.css'

const activeStatuses = new Set(['Pending', 'Processing'])

function readJobs(response) {
  const envelope = response?.data
  if (!envelope || envelope.success !== true || !Array.isArray(envelope.data)) {
    throw new Error(envelope?.error?.message || 'The server returned an invalid report job list.')
  }
  return envelope.data
}

function readGeneratedJob(response) {
  const envelope = response?.data
  if (
    response?.status !== 202 ||
    envelope?.success !== true ||
    !Number.isInteger(envelope.data?.job_id) ||
    envelope.data?.status !== 'Pending'
  ) {
    throw new Error(envelope?.error?.message || 'The server did not confirm the report request.')
  }
  return envelope.data
}

function errorMessage(error) {
  return (
    error.response?.data?.error?.message ||
    error.message ||
    'Something went wrong while loading reports.'
  )
}

async function downloadErrorMessage(error) {
  const responseData = error.response?.data
  if (responseData instanceof Blob) {
    try {
      const body = JSON.parse(await responseData.text())
      if (body?.error?.message) return body.error.message
    } catch {
      return error.message || 'The report could not be downloaded.'
    }
  }
  return errorMessage(error)
}

function formatDateTime(value) {
  if (!value) return 'Just requested'
  const timestamp = /(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? value : `${value}Z`
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

function statusTone(status) {
  switch (status) {
    case 'Pending':
      return 'pending'
    case 'Processing':
      return 'processing'
    case 'Completed':
      return 'completed'
    case 'Failed':
      return 'failed'
    default:
      return 'unknown'
  }
}

function ReportJobCard({ job, downloading, onDownload }) {
  const isCompleted = job.status === 'Completed' && Boolean(job.download_url)
  return (
    <article className="report-job-card">
      <div className="report-job-icon">
        <FileSpreadsheet size={19} strokeWidth={1.8} aria-hidden="true" />
      </div>

      <div className="report-job-details">
        <div className="report-job-title-row">
          <h3>Project summary</h3>
          <span className="report-job-id">Report #{job.id}</span>
        </div>
        <p>CSV · Requested {formatDateTime(job.created_at)}</p>
        <div className="report-job-meta">
          <span>
            <RotateCcw size={13} aria-hidden="true" />
            {job.retry_count} {job.retry_count === 1 ? 'retry' : 'retries'}
          </span>
          {job.updated_at && job.updated_at !== job.created_at && (
            <span>Updated {formatDateTime(job.updated_at)}</span>
          )}
        </div>
        {job.status === 'Failed' && job.error_message && (
          <p className="report-job-error-message" role="note">{job.error_message}</p>
        )}
      </div>

      <span className={`report-status status-${statusTone(job.status)}`}>
        {(job.status === 'Pending' || job.status === 'Processing') && (
          <span className="report-status-spinner" aria-hidden="true" />
        )}
        {job.status}
      </span>

      {isCompleted ? (
        <button
          className="report-download-button"
          type="button"
          onClick={() => onDownload(job)}
          disabled={downloading}
          aria-label={`Download project summary report ${job.id}`}
        >
          <Download size={15} aria-hidden="true" />
          {downloading ? 'Preparing...' : 'Download CSV'}
        </button>
      ) : (
        <span className="report-download-unavailable">
          {job.status === 'Failed' ? 'Unavailable' : 'Preparing'}
        </span>
      )}
    </article>
  )
}

function ReportSkeleton() {
  return (
    <div className="report-job-list" aria-label="Loading report jobs">
      {[0, 1].map((item) => (
        <div className="report-job-card report-job-skeleton" key={item}>
          <span className="report-skeleton-icon" />
          <span className="report-skeleton-details" />
          <span className="report-skeleton-status" />
        </div>
      ))}
    </div>
  )
}

function Reports() {
  const [jobs, setJobs] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [downloadingJobId, setDownloadingJobId] = useState(null)
  const [error, setError] = useState('')
  const [downloadError, setDownloadError] = useState('')
  const [notice, setNotice] = useState('')
  const hasLoadedJobs = useRef(false)

  const loadJobs = useCallback(async (signal, { silent = false } = {}) => {
    if (!silent) {
      if (hasLoadedJobs.current) setRefreshing(true)
      else setLoading(true)
    }
    setError('')

    try {
      const response = await fetchReportJobs(signal)
      const result = readJobs(response)
      if (signal?.aborted) return
      setJobs(result)
      hasLoadedJobs.current = true
    } catch (requestError) {
      if (signal?.aborted) return
      setError(errorMessage(requestError))
    } finally {
      if (!signal?.aborted && !silent) {
        setLoading(false)
        setRefreshing(false)
      }
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    Promise.resolve().then(() => {
      if (!controller.signal.aborted) loadJobs(controller.signal)
    })
    return () => controller.abort()
  }, [loadJobs])

  const hasActiveJobs = (jobs || []).some((job) => activeStatuses.has(job.status))
  useEffect(() => {
    if (!hasActiveJobs) return undefined
    const timeout = window.setTimeout(() => {
      loadJobs(undefined, { silent: true })
    }, 2000)
    return () => window.clearTimeout(timeout)
  }, [hasActiveJobs, jobs, loadJobs])

  const generateReport = async () => {
    setGenerating(true)
    setError('')
    setDownloadError('')
    setNotice('')
    try {
      const response = await generateProjectSummary()
      const job = readGeneratedJob(response)
      setNotice(`Project summary report #${job.job_id} was queued for background generation.`)
      await loadJobs(undefined, { silent: true })
    } catch (requestError) {
      setError(errorMessage(requestError))
    } finally {
      setGenerating(false)
    }
  }

  const downloadReport = async (job) => {
    if (job.status !== 'Completed' || !job.download_url) return
    setDownloadingJobId(job.id)
    setDownloadError('')
    try {
      const response = await downloadReportRequest(job.id)
      if (response.status !== 200 || !(response.data instanceof Blob)) {
        throw new Error('The server returned an invalid report file.')
      }

      const fileUrl = URL.createObjectURL(response.data)
      const anchor = document.createElement('a')
      anchor.href = fileUrl
      anchor.download = `project-summary-${job.id}.csv`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(fileUrl), 1000)
      setNotice(`Project summary report #${job.id} downloaded.`)
    } catch (requestError) {
      setDownloadError(await downloadErrorMessage(requestError))
    } finally {
      setDownloadingJobId(null)
    }
  }

  const refresh = () => {
    setNotice('')
    setDownloadError('')
    loadJobs()
  }

  if (loading) {
    return (
      <div className="page-view reports-page">
        <div className="reports-heading">
          <div>
            <span className="reports-eyebrow">PROJECT INSIGHTS</span>
            <h2>Reports</h2>
            <p>Generate and download progress reports from your workspace data.</p>
          </div>
        </div>
        <ReportSkeleton />
      </div>
    )
  }

  if (jobs === null) {
    return (
      <div className="page-view reports-page">
        <div className="reports-heading">
          <div>
            <span className="reports-eyebrow">PROJECT INSIGHTS</span>
            <h2>Reports</h2>
            <p>Generate and download progress reports from your workspace data.</p>
          </div>
          <button className="reports-refresh-button" type="button" onClick={() => loadJobs()}>
            <RefreshCw size={15} aria-hidden="true" />
            Try again
          </button>
        </div>
        <section className="reports-state-panel" role="alert">
          <span className="reports-state-icon reports-error-icon"><AlertCircle size={21} /></span>
          <h3>Reports are unavailable</h3>
          <p>{error || 'Report jobs could not be loaded from the server.'}</p>
        </section>
      </div>
    )
  }

  return (
    <div className="page-view reports-page">
      <div className="reports-heading">
        <div>
          <span className="reports-eyebrow">PROJECT INSIGHTS</span>
          <h2>Reports</h2>
          <p>Generate and download progress reports from your workspace data.</p>
        </div>
        <div className="reports-heading-actions">
          <button
            className="reports-refresh-button"
            type="button"
            onClick={refresh}
            disabled={refreshing || generating}
            aria-label="Refresh report jobs"
          >
            <RefreshCw
              size={15}
              className={refreshing ? 'is-spinning' : ''}
              aria-hidden="true"
            />
            Refresh
          </button>
          <button
            className="reports-generate-button"
            type="button"
            onClick={generateReport}
            disabled={generating}
          >
            <BarChart3 size={16} aria-hidden="true" />
            {generating ? 'Requesting...' : 'Generate report'}
          </button>
        </div>
      </div>

      {error && (
        <div className="reports-alert reports-alert-error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>Couldn&apos;t load reports: {error}</span>
          <button type="button" onClick={refresh}>Try again</button>
        </div>
      )}
      {downloadError && (
        <div className="reports-alert reports-alert-error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>Download failed: {downloadError}</span>
          <button
            type="button"
            onClick={() => setDownloadError('')}
            aria-label="Dismiss download error"
          >
            ×
          </button>
        </div>
      )}
      {notice && (
        <div className="reports-alert reports-alert-success" role="status">
          <Check size={16} aria-hidden="true" />
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} aria-label="Dismiss message">
            ×
          </button>
        </div>
      )}

      <section className="reports-info-banner" aria-label="Background report generation">
        <span className="reports-info-icon"><Clock3 size={18} aria-hidden="true" /></span>
        <div>
          <strong>Generated in the background</strong>
          <p>
            Reports are queued and processed by the separate worker. This page checks active jobs
            automatically, so you can keep working while a CSV is prepared.
          </p>
        </div>
        <Sparkles size={16} className="reports-info-sparkle" aria-hidden="true" />
      </section>

      <section className="reports-type-card">
        <div className="reports-type-icon">
          <FileSpreadsheet size={21} strokeWidth={1.8} aria-hidden="true" />
        </div>
        <div className="reports-type-copy">
          <span className="reports-type-label">AVAILABLE REPORT</span>
          <h3>Project summary</h3>
          <p>
            A downloadable CSV with project status, total stories, total tasks, and task counts by
            completion status.
          </p>
        </div>
        <span className="reports-type-format">CSV</span>
      </section>

      <div className="reports-jobs-heading">
        <div>
          <h3>Report history</h3>
          <span>{jobs.length} {jobs.length === 1 ? 'report' : 'reports'}</span>
        </div>
      </div>

      {jobs.length === 0 ? (
        <section className="reports-state-panel reports-empty-state">
          <span className="reports-state-icon"><BarChart3 size={21} /></span>
          <h3>No reports generated yet</h3>
          <p>Generate a project summary to see its job status and download the CSV when it is ready.</p>
          <button
            className="reports-generate-button"
            type="button"
            onClick={generateReport}
            disabled={generating}
          >
            <BarChart3 size={16} aria-hidden="true" />
            {generating ? 'Requesting...' : 'Generate your first report'}
          </button>
        </section>
      ) : (
        <div className="report-job-list" aria-label="Report job history">
          {jobs.map((job) => (
            <ReportJobCard
              key={job.id}
              job={job}
              downloading={downloadingJobId === job.id}
              onDownload={downloadReport}
            />
          ))}
        </div>
      )}

      {hasActiveJobs && (
        <p className="reports-polling-note">
          <span className="reports-status-spinner" aria-hidden="true" />
          Checking for report updates automatically.
        </p>
      )}
    </div>
  )
}

export default Reports
