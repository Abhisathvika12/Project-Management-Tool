import api from './api.js'

export function fetchDashboardStats(signal) {
  return api.get('/api/dashboard/stats', { signal })
}

export function fetchDashboardActivities(signal) {
  return api.get('/api/dashboard/activities', { signal })
}
