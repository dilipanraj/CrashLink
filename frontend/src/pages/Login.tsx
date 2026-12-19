import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Ambulance,
  Building2,
  CheckCircle2,
  HeartPulse,
  Loader2,
  Lock,
  LogIn,
  Mail,
  Shield,
  ShieldAlert,
  User,
  UserPlus,
  Users,
} from 'lucide-react'
import {
  getRoleHomePath,
  useAuth,
  type Role,
} from '../contexts/AuthContext'

type Mode = 'signin' | 'signup'

const DEMO_CARDS: {
  role: Role
  title: string
  subtitle: string
  icon: typeof Shield
  color: string
}[] = [
  {
    role: 'VICTIM',
    title: 'Victim / Bystander',
    subtitle: 'Taniya Sharma — SOS, map & timeline',
    icon: HeartPulse,
    color: 'bg-red-600',
  },
  {
    role: 'RESPONDER',
    title: 'Responder',
    subtitle: 'Arun Kumar — Bystander beacon',
    icon: Users,
    color: 'bg-blue-600',
  },
  {
    role: 'AMBULANCE_DRIVER',
    title: 'Ambulance Driver',
    subtitle: 'Karthik Raj — Dispatch & ETA',
    icon: Ambulance,
    color: 'bg-orange-600',
  },
  {
    role: 'HOSPITAL_STAFF',
    title: 'Hospital Staff',
    subtitle: 'Dr. Meena — Pre-alerts & beds',
    icon: Building2,
    color: 'bg-purple-600',
  },
  {
    role: 'ADMIN',
    title: 'Admin Command',
    subtitle: 'Dilipan Raj — Oversight & analytics',
    icon: ShieldAlert,
    color: 'bg-slate-800',
  },
]

export default function Login() {
  const navigate = useNavigate()
  const { login, loginAsDemo, signupVictim } = useAuth()

  const [mode, setMode] = useState<Mode>('signin')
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
      if (mode === 'signup') {
        const res = await signupVictim(fullName, email, password)
        if (!res.ok) {
          setError(res.error || 'Unable to create account.')
          return
        }
        navigate('/victim', { replace: true })
      } else {
        const res = await login(email, password)
        if (!res.ok) {
          setError(res.error || 'Invalid credentials.')
          return
        }
        // Known demo email maps to its role; otherwise Victim
        const matchedRole =
          DEMO_CARDS.find(
            (c) => c.role && email.trim().toLowerCase().includes(c.role.toLowerCase())
          )?.role || 'VICTIM'
        navigate(getRoleHomePath(matchedRole), { replace: true })
      }
    } finally {
      setSubmitting(false)
    }
  }

  const handleDemoLogin = (role: Role) => {
    loginAsDemo(role)
    navigate(getRoleHomePath(role), { replace: true })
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

            <div className="mt-6">
              <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                One-Click Demo Accounts
              </h2>
              <div className="grid gap-2 sm:grid-cols-2">
                {DEMO_CARDS.map((card) => {
                  const Icon = card.icon
                  return (
                    <button
                      key={card.role}
                      type="button"
                      onClick={() => handleDemoLogin(card.role)}
                      className="flex items-start gap-2.5 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-left transition hover:border-slate-600 hover:bg-slate-800/80"
                    >
                      <span
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${card.color} text-white`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span>
                        <span className="block text-xs font-bold text-white">
                          {card.title}
                        </span>
                        <span className="block text-[11px] text-slate-400">
                          {card.subtitle}
                        </span>
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          </section>

          {/* Right: Login / Signup form */}
          <section className="rounded-2xl border border-slate-800 bg-white p-6 text-slate-900 shadow-xl dark:bg-slate-900 dark:text-slate-100">
            <div className="mb-4 flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => {
                  setMode('signin')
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
                  setMode('signup')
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
                ? 'Use a demo email below or click any demo account on the left.'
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
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="victim@crashlink.demo"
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
                {mode === 'signin'
                  ? 'Sign In'
                  : 'Create Victim Account'}
              </button>
            </form>

            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
              <strong>Demo emails:</strong>
              <ul className="mt-1 space-y-0.5 font-mono text-[10px]">
                <li>victim@crashlink.demo</li>
                <li>responder@crashlink.demo</li>
                <li>driver@crashlink.demo</li>
                <li>hospital@crashlink.demo</li>
                <li>admin@crashlink.demo</li>
              </ul>
              <p className="mt-1.5">
                Any password works in demo mode. Supabase Auth will replace
                this mock handler when backend auth is connected.
              </p>
            </div>
          </section>
        </div>
      </main>
    </div>
  )
}