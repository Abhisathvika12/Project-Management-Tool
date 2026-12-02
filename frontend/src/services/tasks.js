import api from './api.js'

export function fetchStoryTasks(storyId, signal) {
  return api.get(`/api/stories/${storyId}/tasks`, { signal })
}

export function fetchTasks(params = {}, signal) {
  return api.get('/api/tasks', { params, signal })
}

export function createTask(storyId, task) {
  return api.post(`/api/stories/${storyId}/tasks`, task)
}

export function updateTask(taskId, task) {
  return api.put(`/api/tasks/${taskId}`, task)
}

export function deleteTask(taskId) {
  return api.delete(`/api/tasks/${taskId}`)
}
