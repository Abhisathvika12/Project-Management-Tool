import api from './api.js'

export function fetchNotifications(signal) {
  return api.get('/api/notifications', { signal })
}

export function markNotificationRead(notificationId) {
  return api.patch(`/api/notifications/${notificationId}`, { read: true })
}
