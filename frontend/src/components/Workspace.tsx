import { useState, type ReactNode } from 'react'
import {
  Activity,
  Ambulance,
  Building2,
  Clock3,
  HeartPulse,
  LayoutDashboard,
  LogOut,
  Moon,
  ShieldCheck,
  Sun,
  type LucideIcon,
} from 'lucide-react'
import type { Role } from '../services/api/types'
import './workspace.css'

const roles: Record<Role, [string, LucideIcon]> = {
  VICTIM: ['Victim & bystander', HeartPulse],
  RESPONDER: ['Community responder', ShieldCheck],
  AMBULANCE_DRIVER: ['Ambulance driver', Ambulance],
  HOSPITAL_STAFF: ['Hospital staff', Building2],
  ADMIN: ['Administrator', LayoutDashboard],
}
export function Workspace({
  role,
  name,
  title,
  subtitle,
  logout,
  preview = false,
  actions,
  children,
}: {
  role: Role
  name: string
  title: string
  subtitle?: string
  logout: () => void
  preview?: boolean
  actions?: ReactNode
  children: ReactNode
}) {
  const [dark, setDark] = useState(
    () => localStorage.getItem('cl.theme') === 'dark',
  )
  const [label, Icon] = roles[role]
  return (
    <div
      className={
        'cl ' + (dark ? 'dark' : '') + (preview ? ' preview' : ' integrated')
      }
    >
      <header className="mast">
        <div className="wrap">
          <div className="brand">
            <Activity aria-hidden />
            CrashLink
          </div>
          <div className="role">
            <Icon />
            {label}
          </div>
          <span className="demo">{preview ? 'Demo preview' : 'Demo only'}</span>
          <div className="person">
            <b>
              {name
                .split(' ')
                .slice(0, 2)
                .map((n) => n[0])
                .join('')}
            </b>
            <span>{name}</span>
          </div>
          <button
            className="icon"
            aria-label={dark ? 'Light mode' : 'Dark mode'}
            title={dark ? 'Light mode' : 'Dark mode'}
            onClick={() => {
              localStorage.setItem('cl.theme', dark ? 'light' : 'dark')
              setDark(!dark)
            }}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
          <button className="signout" aria-label="Sign out" onClick={logout}>
            <LogOut />
            <span>Sign out</span>
          </button>
        </div>
      </header>
      <div className="wrap desk">
        <div className="page-title">
          <div>
            <h1>{title}</h1>
            <p>
              {subtitle && subtitle + ' · '}
              {preview
                ? 'Simulated data and actions'
                : 'Demonstration environment'}{' '}
              · No emergency services contacted
            </p>
          </div>
          {actions && <nav className="tools">{actions}</nav>}
        </div>
        {children}
      </div>
    </div>
  )
}
export function Badge({ value }: { value: string }) {
  const tone = /CRITICAL/.test(value)
    ? 'critical'
    : /PENDING|INVITED|REQUESTED|HIGH|RESERVED|NEED_|FALLBACK/.test(value)
      ? 'warn'
      : /AVAILABLE|RESOLVED|COMPLETED|ACCEPTED|ARRIVED|VERIFIED/.test(value)
        ? 'good'
        : 'info'
  return <span className={'badge ' + tone}>{value.replaceAll('_', ' ')}</span>
}
export function Heading({
  icon: Icon,
  children,
}: {
  icon: LucideIcon
  children: ReactNode
}) {
  return (
    <h2 className="heading">
      <Icon />
      {children}
    </h2>
  )
}
export function ResponseTimeline({
  steps,
  title = 'Response timeline',
}: {
  steps: { time: string; label: string }[]
  title?: string
}) {
  return (
    <section className="card">
      <Heading icon={Clock3}>{title}</Heading>
      <ol className="events">
        {steps.map(({ time, label }, i) => (
          <li key={i}>
            <time>{time}</time>
            <span>
              {/sms|push|notified/i.test(label)
                ? 'Simulated alert step · no message sent'
                : /pre-?alert sent/i.test(label)
                  ? 'Hospital prealert · simulated only'
                  : /broadcast/i.test(label)
                    ? 'Simulated responder invitation'
                    : /ambulance dispatched/i.test(label)
                      ? 'Simulation · ' + label
                      : label}
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}
