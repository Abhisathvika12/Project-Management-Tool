import api from './api.js'

export function fetchProjectStories(projectId, signal) {
  return api.get(`/api/projects/${projectId}/stories`, { signal })
}

export function createStory(projectId, story) {
  return api.post(`/api/projects/${projectId}/stories`, story)
}

export function updateStory(storyId, story) {
  return api.put(`/api/stories/${storyId}`, story)
}

export function deleteStory(storyId) {
  return api.delete(`/api/stories/${storyId}`)
}
