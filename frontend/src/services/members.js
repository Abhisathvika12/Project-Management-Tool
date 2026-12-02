import api from './api.js'

export function fetchProjectMembers(projectId, signal) {
  return api.get(`/api/projects/${projectId}/members`, { signal })
}

export function fetchProjectProgress(projectId, signal) {
  return api.get(`/api/projects/${projectId}/progress`, { signal })
}

export function inviteProjectMember(projectId, email) {
  return api.post(`/api/projects/${projectId}/invitations`, { email })
}

export function fetchProjectInvitations(projectId, signal) {
  return api.get(`/api/projects/${projectId}/invitations`, { signal })
}

export function fetchMyInvitations(signal) {
  return api.get('/api/invitations', { signal })
}

export function acceptProjectInvitation(invitationId) {
  return api.post(`/api/invitations/${invitationId}/accept`)
}

export function rejectProjectInvitation(invitationId) {
  return api.post(`/api/invitations/${invitationId}/reject`)
}
