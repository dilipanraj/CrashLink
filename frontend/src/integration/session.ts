import { createContext, useContext, useEffect, useRef } from 'react'
import { createClient } from '@supabase/supabase-js'
import type { Api } from '../services/api/client'
import type { Profile } from '../services/api/types'
import { endpoint } from '../services/api/client'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { resourceId } from '../services/api/compatibility'

export const authKey = 'crashlink.auth.v3'
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
export const auth =
  url &&
  key &&
  !key.startsWith('sb_secret_') &&
  import.meta.env.VITE_DEMO_MODE === 'true'
    ? createClient(url, key, {
        auth: {
          storage: sessionStorage,
          storageKey: authKey,
          persistSession: true,
          autoRefreshToken: true,
        },
      }).auth
    : null
export const Account = createContext<{ api: Api; user: Profile } | null>(null)
export function useAccount() {
  const account = useContext(Account)
  if (!account) throw Error('Missing session')
  return account
}

export const SocketToken = createContext<string | null>(null)

export function useIncidentSubscription(incidentId?: string) {
  const cache = useQueryClient()
  const token = useContext(SocketToken)
  const refreshed = useRef(false)
  const denied = useRef(new Set<string>())
  const lastToken = useRef<string | null>(null)
  useEffect(() => {
    if (lastToken.current !== token) {
      denied.current.clear()
      lastToken.current = token
    }
    if (!token || !incidentId || denied.current.has(incidentId)) return
    return subscribe(cache, token, incidentId, undefined, {
      ready: () => {
        refreshed.current = false
      },
      denied: () => denied.current.add(incidentId),
      unauthorized: () => {
        if (refreshed.current || !auth) return
        refreshed.current = true
        // Supabase delivers a new session through onAuthStateChange.
        void auth.refreshSession().catch(() => undefined)
      },
    })
  }, [cache, token, incidentId])
}

export function subscribe(
  cache: QueryClient,
  token: string,
  incidentId: string,
  wsUrl = import.meta.env.VITE_WS_URL,
  callbacks: {
    ready?: () => void
    unauthorized?: () => void
    denied?: () => void
  } = {},
) {
  if (!wsUrl) return
  let target: string
  try {
    resourceId(incidentId)
    target = endpoint(wsUrl, true)
  } catch {
    return
  }
  let socket: WebSocket | undefined
  let stopped = false
  let delay = 1000
  let retry: number | undefined
  let deadline: number | undefined
  let ping: number | undefined
  const incidentQueries = {
    predicate: (q: { queryKey: readonly unknown[] }) =>
      q.queryKey[0] !== 'profile',
  }
  function clearTimers() {
    clearTimeout(deadline)
    clearInterval(ping)
  }
  function reconnect() {
    if (stopped) return
    retry = window.setTimeout(connect, delay)
    delay = Math.min(30000, delay * 2)
  }
  function connect() {
    let phase: 'auth' | 'subscribe' | 'ready' = 'auth'
    let lastSeen = 0
    let ws: WebSocket
    try {
      ws = socket = new WebSocket(target)
    } catch {
      reconnect()
      return
    }
    const live = () => !stopped && socket === ws
    const armDeadline = () => {
      clearTimeout(deadline)
      deadline = window.setTimeout(() => ws.close(), 11000)
    }
    armDeadline()
    ws.onopen = () => {
      if (live()) ws.send(JSON.stringify({ type: 'auth', access_token: token }))
    }
    ws.onmessage = (e) => {
      if (!live()) return
      try {
        const msg = JSON.parse(e.data)
        if (
          phase === 'auth' &&
          msg.event === 'AUTHENTICATED' &&
          msg.data?.role &&
          !msg.data?.incident_id
        ) {
          phase = 'subscribe'
          ws.send(
            JSON.stringify({ type: 'subscribe', incident_id: incidentId }),
          )
          armDeadline()
        } else if (
          phase === 'subscribe' &&
          msg.event === 'AUTHENTICATED' &&
          msg.data?.incident_id === incidentId
        ) {
          phase = 'ready'
          lastSeen = Date.now()
          delay = 1000
          clearTimeout(deadline)
          ping = window.setInterval(() => {
            if (Date.now() - lastSeen > 60000) ws.close()
            else if (ws.readyState === 1)
              ws.send(JSON.stringify({ type: 'ping' }))
          }, 25000)
          callbacks.ready?.()
          void cache.invalidateQueries(incidentQueries)
        } else if (phase === 'ready' && msg.event === 'pong') {
          lastSeen = Date.now()
        } else if (
          phase === 'ready' &&
          msg.incident_id === incidentId &&
          typeof msg.event === 'string'
        ) {
          lastSeen = Date.now()
          // Treat frames as signals. Fetch details again through authorized REST.
          void cache.invalidateQueries(incidentQueries)
        }
      } catch {
        // Ignore malformed frames and let the heartbeat detect a stalled connection.
      }
    }
    ws.onclose = ({ code }) => {
      if (!live()) return
      clearTimers()
      socket = undefined
      if (code === 4401 || code === 4403) {
        callbacks.denied?.()
        void cache.resetQueries(incidentQueries)
        if (code === 4401) callbacks.unauthorized?.()
      } else if (code !== 4400) reconnect()
    }
  }
  connect()
  return () => {
    stopped = true
    clearTimeout(retry)
    clearTimers()
    socket?.close()
  }
}
