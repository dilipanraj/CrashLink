/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useContext,
  useState,
  type ReactNode,
} from 'react'

export type Role =
  | 'VICTIM'
  | 'RESPONDER'
  | 'AMBULANCE_DRIVER'
  | 'HOSPITAL_STAFF'
  | 'ADMIN'

export interface AuthUser {
  id: string
  full_name: string
  email: string
  role: Role
  label: string
  preferred_language: 'en' | 'ta' | 'hi'
  is_demo: boolean
}

interface AuthContextValue {
  user: AuthUser | null
  loading: boolean
  login: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string }>
  loginAsDemo: (role: Role) => void
  signupVictim: (
    fullName: string,
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string }>
  logout: () => void
}

const STORAGE_KEY = 'crashlink_demo_user'

export const DEMO_USERS: Record<Role, AuthUser> = {
  VICTIM: {
    id: 'demo-victim-1',
    full_name: 'Taniya Sharma',
    email: 'victim@crashlink.demo',
    role: 'VICTIM',
    label: 'Judge / Bystander',
    preferred_language: 'en',
    is_demo: true,
  },
  RESPONDER: {
    id: 'demo-responder-1',
    full_name: 'Arun Kumar',
    email: 'responder@crashlink.demo',
    role: 'RESPONDER',
    label: 'Verified Demo Responder',
    preferred_language: 'en',
    is_demo: true,
  },
  AMBULANCE_DRIVER: {
    id: 'demo-driver-1',
    full_name: 'Karthik Raj',
    email: 'driver@crashlink.demo',
    role: 'AMBULANCE_DRIVER',
    label: 'Ambulance Unit TN-01-AB-1234',
    preferred_language: 'en',
    is_demo: true,
  },
  HOSPITAL_STAFF: {
    id: 'demo-hospital-1',
    full_name: 'Dr. Meena Krishnan',
    email: 'hospital@crashlink.demo',
    role: 'HOSPITAL_STAFF',
    label: 'Chennai Trauma Center',
    preferred_language: 'en',
    is_demo: true,
  },
  ADMIN: {
    id: 'demo-admin-1',
    full_name: 'Dilipan Raj',
    email: 'admin@crashlink.demo',
    role: 'ADMIN',
    label: 'Command Centre',
    preferred_language: 'en',
    is_demo: true,
  },
}

export function getRoleHomePath(role: Role): string {
  switch (role) {
    case 'VICTIM':
      return '/victim'
    case 'RESPONDER':
      return '/responder'
    case 'AMBULANCE_DRIVER':
      return '/ambulance_driver'
    case 'HOSPITAL_STAFF':
      return '/hospital_staff'
    case 'ADMIN':
      return '/admin'
  }
}

function loadStoredUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as AuthUser
      if (parsed && parsed.role) {
        return parsed
      }
    }
  } catch {
    localStorage.removeItem(STORAGE_KEY)
  }
  return null
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() => loadStoredUser())
  const loading = false

  const persistUser = (next: AuthUser | null) => {
    setUser(next)
    if (next) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } else {
      localStorage.removeItem(STORAGE_KEY)
    }
  }

  const login = async (email: string, password: string) => {
    const trimmed = email.trim().toLowerCase()
    if (!trimmed || !password) {
      return { ok: false, error: 'Please enter both email and password.' }
    }

    const matched = Object.values(DEMO_USERS).find(
      (u) => u.email.toLowerCase() === trimmed
    )

    const loggedInUser: AuthUser = matched
      ? { ...matched, preferred_language: matched.preferred_language }
      : {
          id: `user-${Date.now()}`,
          full_name: trimmed.split('@')[0] || 'Demo Victim',
          email: trimmed,
          role: 'VICTIM',
          label: 'Victim / Bystander',
          preferred_language: 'en',
          is_demo: true,
        }

    persistUser(loggedInUser)
    return { ok: true }
  }

  const loginAsDemo = (role: Role) => {
    persistUser({ ...DEMO_USERS[role] })
  }

  const signupVictim = async (
    fullName: string,
    email: string,
    password: string
  ) => {
    const trimmedName = fullName.trim()
    const trimmedEmail = email.trim().toLowerCase()
    if (!trimmedName || !trimmedEmail || password.length < 6) {
      return {
        ok: false,
        error:
          'Enter full name, valid email, and password (min 6 characters).',
      }
    }

    const newVictim: AuthUser = {
      id: `victim-${Date.now()}`,
      full_name: trimmedName,
      email: trimmedEmail,
      role: 'VICTIM',
      label: 'Victim / Bystander',
      preferred_language: 'en',
      is_demo: true,
    }

    persistUser(newVictim)
    return { ok: true }
  }

  const logout = () => {
    persistUser(null)
  }

  return (
    <AuthContext.Provider
      value={{ user, loading, login, loginAsDemo, signupVictim, logout }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider')
  }
  return ctx
}