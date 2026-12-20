import { useState, type FormEvent } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { Access } from '../components/Access'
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
    <Access
      mode={mode}
      change={(next) => {
        setError(null)
        navigate(next === 'signup' ? '/register' : '/login')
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
    />
  )
}
