import axios from 'axios'

let csrfToken = null

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '',
  timeout: 10000,
  withCredentials: true,
  headers: {
    Accept: 'application/json',
  },
})

api.interceptors.request.use((config) => {
  if (
    csrfToken &&
    !['get', 'head', 'options'].includes(String(config.method || 'get').toLowerCase())
  ) {
    config.headers.set('X-CSRF-Token', csrfToken)
  }
  return config
})

export function setCsrfToken(token) {
  csrfToken = token || null
}

export default api
