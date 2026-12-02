import api from './api.js'

export function fetchProjects(signal) {
  return api.get('/api/projects', { signal })
}

export function fetchProject(projectId, signal) {
  return api.get(`/api/projects/${projectId}`, { signal })
}

export function createProject(project) {
  return api.post('/api/projects', project)
}

export function updateProject(projectId, project) {
  return api.put(`/api/projects/${projectId}`, project)
}

export function deleteProject(projectId) {
  return api.delete(`/api/projects/${projectId}`)
}

export function claimProject(projectId) {
  return api.post(`/api/projects/${projectId}/claim`)
}
