import { useState, type FormEvent } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import {
  CheckCircle2,
  Loader2,
  Lock,
  LogIn,
  Mail,
  Shield,
  ShieldAlert,
  User,
  UserPlus,
} from 'lucide-react'
import type { SupabaseClient } from '@supabase/supabase-js'

export function SignIn({ auth }: { auth: SupabaseClient['auth'] }) {
  const navigate = useNavigate()
  const mode = useLocation().pathname === '/register' ? 'signup' : 'signin'
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)

    try {
      const credentials = { email: email.trim(), password }
      const result =
        mode === 'signin'
          ? await auth.signInWithPassword(credentials)
          : await auth.signUp({
              ...credentials,
              options: { data: { full_name: fullName.trim() } },
            })
      if (result.error)
        setError('Authentication failed. Check your details and try again.')
      else if (!result.data.session)
        setError('Check your email to confirm registration before signing in.')
    } catch {
      setError('Authentication service unavailable.')
    } finally {
      setPassword('')
      setSubmitting(false)
    }
  }
  return (
    <div className="min-h-screen w-full bg-slate-950 text-slate-100 flex flex-col">
      {/* Top strip */}
      <header className="border-b border-slate-800 bg-slate-900/80 px-4 py-3">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <div className="flex items-center gap-2">
            <Shield className="h-6 w-6 text-red-500" />
            <span className="text-lg font-extrabold tracking-tight">
              CrashLink
            </span>
            <span className="rounded bg-red-950 px-2 py-0.5 text-[10px] font-bold text-red-300 ring-1 ring-red-800">
              DEMO / TEST ONLY
            </span>
          </div>
          <span className="hidden text-xs text-slate-400 sm:block">
            Every Second Matters. Every Connection Saves Time.
          </span>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center p-4">
        <div className="grid w-full max-w-5xl gap-6 lg:grid-cols-[1.05fr_0.95fr]">
          {/* Left: Branding + Demo accounts */}
          <section className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-red-950/70 px-3 py-1 text-[11px] font-semibold text-red-300 ring-1 ring-red-800">
                <ShieldAlert className="h-3.5 w-3.5" />
                Emergency Response Prototype (Simulated)
              </div>

              <h1 className="mt-4 text-2xl font-extrabold leading-tight text-white sm:text-3xl">
                Pre-ambulance coordination in{' '}
                <span className="text-red-400">one connected workflow</span>
              </h1>
              <p className="mt-2 text-sm text-slate-400">
                Sign in to access role-specific portals for victims/bystanders,
                verified responders, ambulance drivers, hospital staff, and the
                command centre.
              </p>

              <div className="mt-4 rounded-xl border border-amber-800/60 bg-amber-950/40 p-3 text-xs text-amber-200">
                <strong>Demo safety:</strong> Crash detection is simulated.
                Ambulance, hospital, SMS, and AI workflows use demonstration
                data. No real emergency dispatch or medical diagnosis occurs.
              </div>
            </div>

            <ol className="mt-8 grid gap-3 text-sm text-slate-300">
              {[
                'Report an incident with a confirmed location',
                'Coordinate responders and hospital readiness',
                'Follow authorized timeline updates',
              ].map((step, i) => (
                <li key={step} className="rounded-xl bg-slate-950 p-4">
                  <b className="mr-3 text-red-400">0{i + 1}</b>
                  {step}
                </li>
              ))}
            </ol>
          </section>

          {/* Right: Login / Signup form */}
          <section className="rounded-2xl border border-slate-800 bg-white p-6 text-slate-900 shadow-xl dark:bg-slate-900 dark:text-slate-100">
            <div className="mb-4 flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => {
                  navigate('/login')
                  setError(null)
                }}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition ${
                  mode === 'signin'
                    ? 'bg-white text-slate-900 shadow dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  navigate('/register')
                  setError(null)
                }}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition ${
                  mode === 'signup'
                    ? 'bg-white text-slate-900 shadow dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <UserPlus className="h-3.5 w-3.5" />
                Victim Sign Up
              </button>
            </div>

            <h2 className="text-lg font-extrabold">
              {mode === 'signin'
                ? 'Sign in to CrashLink'
                : 'Create Victim Account'}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {mode === 'signin'
                ? 'Sign in with your assigned demo account.'
                : 'Public sign-up creates only a VICTIM profile. Responder/Admin roles are demo-assigned.'}
            </p>

            <form onSubmit={handleSubmit} className="mt-4 space-y-3">
              {mode === 'signup' && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Full Name
                  </label>
                  <div className="flex items-center rounded-lg border border-slate-300 bg-white px-3 py-2 focus-within:border-blue-500 dark:border-slate-700 dark:bg-slate-800">
                    <User className="mr-2 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Priya Sharma"
                      className="w-full bg-transparent text-sm outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Email
                </label>
                <div className="flex items-center rounded-lg border border-slate-300 bg-white px-3 py-2 focus-within:border-blue-500 dark:border-slate-700 dark:bg-slate-800">
                  <Mail className="mr-2 h-4 w-4 text-slate-400" />
                  <input
                    aria-label="Email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Your email address"
                    className="w-full bg-transparent text-sm outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Password
                </label>
                <div className="flex items-center rounded-lg border border-slate-300 bg-white px-3 py-2 focus-within:border-blue-500 dark:border-slate-700 dark:bg-slate-800">
                  <Lock className="mr-2 h-4 w-4 text-slate-400" />
                  <input
                    aria-label="Password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-transparent text-sm outline-none"
                  />
                </div>
              </div>

              {error && (
                <div className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:bg-red-950/60 dark:text-red-300">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                {mode === 'signin' ? 'Sign In' : 'Create Victim Account'}
              </button>
            </form>
          </section>
        </div>
      </main>
    </div>
  )
}
