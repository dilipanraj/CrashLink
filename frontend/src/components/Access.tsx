import { Activity, ArrowRight, LockKeyhole, Moon, Sun } from 'lucide-react'
import { useState, type FormEventHandler, type ReactNode } from 'react'
import './workspace.css'
type AccessProps = {
  preview?: ReactNode
  mode: 'signin' | 'signup'
  change: (mode: 'signin' | 'signup') => void
  fullName: string
  setFullName: (name: string) => void
  email: string
  setEmail: (email: string) => void
  password: string
  setPassword: (password: string) => void
  submitting: boolean
  error: string | null
  submit: FormEventHandler<HTMLFormElement>
}
export function Access({
  preview,
  mode,
  change,
  fullName,
  setFullName,
  email,
  setEmail,
  password,
  setPassword,
  submitting,
  error,
  submit,
}: AccessProps) {
  const [dark, toggle] = useState(
    () => localStorage.getItem('cl.theme') === 'dark',
  )
  const registering = mode === 'signup'
  return (
    <div className={'cl access ' + (dark ? 'dark' : '')}>
      <header className="mast">
        <div className="wrap">
          <div className="brand">
            <Activity />
            CrashLink
          </div>
          <span className="demo">{preview ? 'Demo preview' : 'Demo only'}</span>
          <button
            className="ml-auto"
            aria-label={dark ? 'Light mode' : 'Dark mode'}
            onClick={() => {
              localStorage.setItem('cl.theme', dark ? 'light' : 'dark')
              toggle(!dark)
            }}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
        </div>
      </header>
      <main className="wrap desk">
        <section>
          <div className="caption">Emergency response coordination</div>
          <h1>
            {preview ? 'Explore the role portals' : 'Welcome to CrashLink'}
          </h1>
          <p>
            Report an incident, coordinate a response and follow the handover to
            hospital.
          </p>
          {preview || (
            <div className="callout info">
              <LockKeyhole />
              Your verified profile determines which portal you can access.
            </div>
          )}
          <p className="muted">
            Demonstration only. No real dispatch, emergency notifications or
            medical diagnosis.
          </p>
        </section>
        <form className="card" onSubmit={submit}>
          <div className="segments">
            <button
              type="button"
              aria-pressed={!registering}
              onClick={() => change('signin')}
            >
              Sign in
            </button>
            <button
              type="button"
              aria-pressed={registering}
              onClick={() => change('signup')}
            >
              Victim sign up
            </button>
          </div>
          <h2>
            {registering
              ? 'Create a victim account'
              : preview
                ? 'Preview sign-in'
                : 'Sign in to your account'}
          </h2>
          {preview && (
            <p className="notice">
              Local simulation. Use a fictional email and password only.
            </p>
          )}
          {registering && (
            <label>
              Full name
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                autoComplete="name"
              />
            </label>
          )}
          <label>
            Email
            <input
              required
              type="email"
              placeholder="Your email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
            />
          </label>
          <label>
            Password
            <input
              required
              type="password"
              placeholder="Enter password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={registering ? 'new-password' : 'current-password'}
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <button
            type="submit"
            className="primary w-full"
            disabled={submitting}
          >
            {submitting
              ? 'Please wait…'
              : registering
                ? 'Create victim account'
                : 'Sign in'}
            <ArrowRight />
          </button>
        </form>
      </main>
    </div>
  )
}
