import { useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAccount } from './session'
import { useRead, useAction } from './hooks'
import { Action, Feedback } from './Common'
import type { Contact, Language } from '../services/api/types'
function ContactForm({ contact }: { contact?: Contact }) {
  const { api } = useAccount()
  const job = useAction()
  return (
    <form
      className="item"
      onSubmit={(e) => {
        e.preventDefault()
        const f = e.currentTarget,
          v = new FormData(f)
        job.mutate(async () => {
          await api.saveContact(
            {
              name: String(v.get('name')),
              phone: String(v.get('phone')),
              relationship: String(v.get('relationship')),
              is_primary: v.has('primary'),
            },
            contact?.id,
          )
          if (!contact) f.reset()
        })
      }}
    >
      {(['name', 'phone', 'relationship'] as const).map((k) => (
        <label key={k}>
          {k}
          <input required name={k} defaultValue={contact?.[k]} />
        </label>
      ))}
      <label>
        <input
          type="checkbox"
          name="primary"
          defaultChecked={contact?.is_primary}
        />
        Primary
      </label>
      <div className="row">
        <button disabled={job.isPending}>
          {contact ? 'Save' : 'Add contact'}
        </button>
        {contact && (
          <Action danger run={() => api.deleteContact(contact.id)}>
            Delete
          </Action>
        )}
      </div>
      <Feedback state={job} />
    </form>
  )
}
export default function Profile() {
  const { api, user } = useAccount()
  const contacts = useLocation().pathname === '/contacts'
  const list = useRead(['contacts'], api.contacts, contacts)
  const [offset, setOffset] = useState(0)
  const devices = useRead(
    ['devices', user.id, offset],
    () => api.devices(offset),
    !contacts,
  )
  const registration = useAction()
  const registering = useRef(false)
  const job = useAction()
  if (contacts)
    return (
      <section className="panel">
        <h2>Emergency contacts</h2>
        <Feedback state={list} />
        <div className="grid gap-4 md:grid-cols-2">
          {list.data?.map((c) => (
            <ContactForm key={c.id} contact={c} />
          ))}
          <ContactForm />
        </div>
      </section>
    )
  return (
    <section className="panel">
      <h2>
        {user.email} · {user.role}
      </h2>
      <form
        className="item"
        onSubmit={(e) => {
          e.preventDefault()
          const v = new FormData(e.currentTarget)
          job.mutate(() =>
            api.profile({
              full_name: String(v.get('name')),
              phone: String(v.get('phone')),
              preferred_language: v.get('language') as Language,
            }),
          )
        }}
      >
        <label>
          Name
          <input required name="name" defaultValue={user.full_name} />
        </label>
        <label>
          Phone
          <input name="phone" defaultValue={user.phone} />
        </label>
        <label>
          Language
          <select
            name="language"
            aria-label="Language"
            defaultValue={user.preferred_language}
          >
            <option value="en">English</option>
            <option value="ta">தமிழ்</option>
            <option value="hi">हिन्दी</option>
          </select>
        </label>
        <button disabled={job.isPending}>Update profile</button>
      </form>
      <Feedback state={job} />
      <h2>Devices</h2>
      <Feedback state={devices} />
      {devices.data?.items.map((d) => (
        <p key={d.id}>
          {d.device_name} · {d.platform}
        </p>
      ))}
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          const form = e.currentTarget
          const name = String(new FormData(form).get('name')).trim()
          if (!name || registering.current) return
          registering.current = true
          registration.mutate(
            () => api.registerDevice({ device_name: name, platform: 'WEB' }),
            {
              onSuccess: () => {
                form.reset()
                setOffset(0)
              },
              onSettled: () => {
                registering.current = false
              },
            },
          )
        }}
      >
        <label>
          Device name
          <input required name="name" maxLength={120} />
        </label>
        <button disabled={registration.isPending}>Register device</button>
      </form>
      <Feedback state={registration} />
      {(offset > 0 || (devices.data?.total ?? 0) > 20) && (
        <div className="row">
          <button disabled={!offset} onClick={() => setOffset(offset - 20)}>
            Previous
          </button>
          <button
            disabled={offset + 20 >= (devices.data?.total || 0)}
            onClick={() => setOffset(offset + 20)}
          >
            Next
          </button>
        </div>
      )}
    </section>
  )
}
