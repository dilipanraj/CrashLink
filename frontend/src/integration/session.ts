import { createContext, useContext } from 'react'
import { createClient } from '@supabase/supabase-js'
import type { Api } from '../services/api/client'
import type { Profile } from '../services/api/types'
import { endpoint } from '../services/api/client'
import type { QueryClient } from '@tanstack/react-query'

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

export function subscribe(
  cache: QueryClient,
  token: string,
  wsUrl = import.meta.env.VITE_WS_URL,
) {
  if (!wsUrl) return
  let target: string
  try {
    target = endpoint(wsUrl, true)
  } catch {
    return
  }
  let socket: WebSocket,
    stopped = false,
    delay = 1000
  let retry: number, deadline: number, ping: number, lastSeen: number
  function connect() {
    let ready = false
    let ws: WebSocket
    try {
      ws = socket = new WebSocket(target)
    } catch {
      return
    }
    deadline = window.setTimeout(() => ws.close(), 8000)
    ws.onopen = () => {
      if (!stopped && socket === ws)
        ws.send(JSON.stringify({ type: 'auth', access_token: token }))
    }
    ws.onmessage = (e) => {
      if (stopped || socket !== ws) return
      try {
        const msg = JSON.parse(e.data)
        lastSeen = Date.now()
        if (msg.type === 'authenticated') {
          ready = true
          delay = 1000
          clearTimeout(deadline)
          clearInterval(ping)
          ping = window.setInterval(() => {
            if (Date.now() - lastSeen > 60000) {
              ws.close()
              return
            }
            if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'ping' }))
          }, 25000)
          void cache.invalidateQueries()
        } else if (ready && typeof msg.event === 'string') {
          // Never render socket payloads. Recheck authorization with REST.
          void cache.invalidateQueries({
            predicate: (q) => q.queryKey[0] !== 'profile',
          })
        }
      } catch {
        return
      }
    }
    ws.onclose = () => {
      clearTimeout(deadline)
      clearInterval(ping)
      if (!stopped) {
        retry = window.setTimeout(connect, delay)
        delay = Math.min(30000, delay * 2)
      }
    }
  }
  connect()
  return () => {
    stopped = true
    clearTimeout(retry)
    clearTimeout(deadline)
    clearInterval(ping)
    socket?.close()
  }
}
