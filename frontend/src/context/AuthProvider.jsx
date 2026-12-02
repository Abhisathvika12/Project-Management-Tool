import { useCallback, useEffect, useMemo, useState } from 'react'
import api, { setCsrfToken } from '../services/api.js'
import { AuthContext } from './authContext.js'

function unwrapAuth(response) {
  const envelope = response?.data
  if (envelope?.success !== true || !envelope.data?.user || !envelope.data?.csrf_token) {
    throw new Error(envelope?.error?.message || 'The server returned an invalid account response.')
  }
  setCsrfToken(envelope.data.csrf_token)
  return envelope.data.user
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const refreshUser = useCallback(async () => {
    try {
      const response = await api.get('/api/auth/me')
      setUser(unwrapAuth(response))
    } catch (requestError) {
      setCsrfToken(null)
      setUser(null)
      if (requestError.response?.status !== 401) {
        setError(
          requestError.response?.data?.error?.message ||
            requestError.message ||
            'Unable to verify your account.',
        )
      }
    } finally {
      setLoading(false)
    }
  }, [])

  const retryUser = useCallback(() => {
    setLoading(true)
    setError('')
    return refreshUser()
  }, [refreshUser])

  useEffect(() => {
    Promise.resolve().then(refreshUser)
  }, [refreshUser])

  const finishAuthentication = useCallback((response) => {
    const account = unwrapAuth(response)
    setUser(account)
    setError('')
    return account
  }, [])

  const login = useCallback(async (credentials) => {
    const response = await api.post('/api/auth/login', credentials)
    return finishAuthentication(response)
  }, [finishAuthentication])

  const register = useCallback(async (details) => {
    const response = await api.post('/api/auth/register', details)
    return finishAuthentication(response)
  }, [finishAuthentication])

  const logout = useCallback(async () => {
    try {
      await api.post('/api/auth/logout')
    } finally {
      setCsrfToken(null)
      setUser(null)
    }
  }, [])

  const value = useMemo(
    () => ({
      user,
      loading,
      error,
      refreshUser,
      retryUser,
      login,
      register,
      logout,
    }),
    [user, loading, error, refreshUser, retryUser, login, register, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
