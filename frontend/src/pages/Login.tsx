import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Ambulance,
  Building2,
  HeartPulse,
  ShieldAlert,
  Shield,
  Users,
  ChevronRight,
} from 'lucide-react'
import { Access } from '../components/Access'
import { getRoleHomePath, useAuth, type Role } from '../contexts/AuthContext'

type Mode = 'signin' | 'signup'

const DEMO_CARDS: {
  role: Role
  title: string
  subtitle: string
  icon: typeof Shield
}[] = [
  {
    role: 'VICTIM',
    title: 'Victim / Bystander',
    subtitle: 'Taniya Sharma — SOS, map & timeline',
    icon: HeartPulse,
  },
  {
    role: 'RESPONDER',
    title: 'Responder',
    subtitle: 'Arun Kumar — Bystander beacon',
    icon: Users,
  },
  {
    role: 'AMBULANCE_DRIVER',
    title: 'Ambulance Driver',
    subtitle: 'Karthik Raj — Dispatch & ETA',
    icon: Ambulance,
  },
  {
    role: 'HOSPITAL_STAFF',
    title: 'Hospital Staff',
    subtitle: 'Dr. Meena — Pre-alerts & beds',
    icon: Building2,
  },
  {
    role: 'ADMIN',
    title: 'Admin Command',
    subtitle: 'Dilipan Raj — Oversight & analytics',
    icon: ShieldAlert,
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
            (c) =>
              c.role &&
              email.trim().toLowerCase().includes(c.role.toLowerCase()),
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
    <Access
      mode={mode}
      change={(next) => {
        setError(null)
        setMode(next)
      }}
      fullName={fullName}
      setFullName={setFullName}
      email={email}
      setEmail={setEmail}
      password={password}
      setPassword={setPassword}
      submitting={submitting}
      error={error}
      submit={handleSubmit}
      preview={
        <>
          <div className="demo-accounts">
            {DEMO_CARDS.map(({ role, icon: Icon, title, subtitle }) => (
              <button
                key={role}
                type="button"
                onClick={() => handleDemoLogin(role)}
              >
                <Icon />
                <span>
                  {title}
                  <small>{subtitle}</small>
                </span>
                <ChevronRight />
              </button>
            ))}
          </div>
          <details>
            <summary>Preview account emails</summary>
            <p className="muted">
              {['victim', 'responder', 'driver', 'hospital', 'admin']
                .map((n) => n + '@crashlink.demo')
                .join(' · ')}
            </p>
          </details>
        </>
      }
    />
  )
}
