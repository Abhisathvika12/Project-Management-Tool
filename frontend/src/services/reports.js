import api from './api.js'

export function generateProjectSummary() {
  return api.post('/api/reports/generate', { report_type: 'project_summary' })
}

export function fetchReportJobs(signal) {
  return api.get('/api/reports/jobs', { signal })
}

export function downloadReport(jobId) {
  return api.get(`/api/reports/download/${jobId}`, { responseType: 'blob' })
}
