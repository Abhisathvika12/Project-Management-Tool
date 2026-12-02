import api from './api.js'

export function fetchUsers(signal) {
  return api.get('/api/users', { signal })
}

export function createUser(user) {
  return api.post('/api/users', user)
}

export function updateUser(userId, user) {
  return api.put(`/api/users/${userId}`, user)
}

export function deleteUser(userId) {
  return api.delete(`/api/users/${userId}`)
}
