import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate, Link } from 'react-router-dom'
import {
  QueryClientProvider,
  QueryClient,
  useQuery,
} from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Shield, LogOut } from 'lucide-react'
import { auth, authKey, Account, subscribe } from './integration/session'
import { createApi, type Api } from './services/api/client'
import { homes, type Role } from './services/api/types'
import { SignIn } from './integration/SignIn'
import './integration/live.css'
const Victim = lazy(() => import('./integration/Victim'))
const Respond = lazy(() => import('./integration/Respond'))
const Analytics = lazy(() => import('./integration/Analytics'))
const Profile = lazy(() => import('./integration/Profile'))
const Admin = lazy(() => import('./integration/Admin'))

function Portals({
  api,
  session,
  logout,
}: {
  api: Api
  session: Session
  logout: () => void
}) {
  const profile = useQuery({
    queryKey: ['profile'],
    queryFn: api.me,
    refetchInterval: 60000,
  })
  const user = profile.data
  if (profile.isPending) return <p role="status">Verifying account…</p>
  if (
    profile.isError ||
    !user?.is_active ||
    user.id !== session.user.id ||
    !Object.hasOwn(homes, user.role)
  )
    return (
      <main className="panel">
        <p role="alert">
          Unable to verify an active profile. Portal access blocked.
        </p>
        <button onClick={() => profile.refetch()}>Retry</button>
        <button onClick={logout}>Sign out</button>
      </main>
    )
  const home = homes[user.role]
  const guard = (role: Role, view: React.ReactNode) =>
    user.role === role ? view : <Navigate replace to={home} />
  return (
    <Account.Provider value={{ user, api }}>
      <header className="border-b border-slate-800 bg-slate-900">
        <div className="mx-auto flex max-w-screen-2xl flex-wrap items-center gap-4 px-5 py-3">
          <Link
            className="flex items-center gap-2 text-xl font-black"
            to={home}
          >
            <Shield className="text-red-500" />
            CrashLink
          </Link>
          <span className="rounded bg-red-950 px-2 py-1 text-xs text-red-200">
            DEMO ONLY · No real dispatch
          </span>
          <nav className="ml-auto flex flex-wrap items-center gap-3 text-sm">
            <Link to={home}>Dashboard</Link>
            {user.role === 'ADMIN' && <Link to="/analytics">Analytics</Link>}
            {user.role === 'VICTIM' && (
              <Link to="/report">Report accident</Link>
            )}
            <Link to="/contacts">Contacts</Link>
            <Link to="/profile">{user.full_name}</Link>
            <button onClick={logout}>
              <LogOut size={15} /> Sign out
            </button>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-screen-2xl space-y-4 p-4">
        <Suspense fallback="Loading portal…">
          <Routes>
            {['/victim', '/victim/incident/:id', '/report'].map((path) => (
              <Route
                key={path}
                path={path}
                element={guard('VICTIM', <Victim />)}
              />
            ))}
            {(['RESPONDER', 'AMBULANCE_DRIVER', 'HOSPITAL_STAFF'] as const).map(
              (role) => (
                <Route
                  key={role}
                  path={homes[role]}
                  element={guard(role, <Respond />)}
                />
              ),
            )}
            <Route path="/admin" element={guard('ADMIN', <Admin />)} />
            <Route path="/analytics" element={guard('ADMIN', <Analytics />)} />
            <Route path="/contacts" element={<Profile />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="*" element={<Navigate replace to={home} />} />
          </Routes>
        </Suspense>
      </main>
    </Account.Provider>
  )
}

function SignedIn({
  session,
  logout,
}: {
  session: Session
  logout: () => void
}) {
  const [cache] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: false,
            refetchInterval: 20000,
            networkMode: 'always',
          },
          mutations: { retry: false, networkMode: 'always' },
        },
      }),
  )
  const [controller] = useState(() => new AbortController())
  const api = useMemo(
    () => createApi(session.access_token, controller.signal),
    [session.access_token, controller],
  )
  useEffect(() => {
    const stop = subscribe(cache, session.access_token)
    return () => stop?.()
  }, [cache, session.access_token])
  useEffect(
    () => () => {
      cache.clear()
    },
    [cache],
  )
  return (
    <QueryClientProvider client={cache}>
      <Portals
        session={session}
        api={api}
        logout={() => {
          controller.abort()
          cache.clear()
          logout()
        }}
      />
    </QueryClientProvider>
  )
}

export default function App() {
  const [session, setSession] = useState<Session | null>()
  useEffect(() => {
    for (const key of [
      'crashlink_demo_user',
      'crashlink_demo_contacts',
      'crashlink_demo_devices',
      'demo_role',
      'access_token',
    ])
      localStorage.removeItem(key)
    if (!auth) return
    const { data } = auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [])
  async function logout() {
    setSession(null)
    try {
      await auth?.signOut({ scope: 'local' })
    } finally {
      for (const key of Object.keys(sessionStorage)) {
        if (
          key === authKey ||
          key.startsWith(authKey + '-') ||
          key.startsWith('cl.intent.')
        )
          sessionStorage.removeItem(key)
      }
      window.history.replaceState(null, '', '/login')
      window.dispatchEvent(new PopStateEvent('popstate'))
    }
  }
  if (!auth)
    return (
      <div className="live p-6">
        Demo integration requires the public Supabase configuration and
        VITE_DEMO_MODE=true. Check frontend/.env.example.
      </div>
    )
  return (
    <BrowserRouter>
      <div className="live">
        {session === undefined ? (
          'Restoring session…'
        ) : session ? (
          <SignedIn key={session.user.id} session={session} logout={logout} />
        ) : (
          <SignIn auth={auth} />
        )}
      </div>
    </BrowserRouter>
  )
}
