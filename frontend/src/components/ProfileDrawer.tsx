import { useState, type FormEvent } from 'react'
import {
  Building2,
  HeartPulse,
  PhoneCall,
  Plus,
  Save,
  Smartphone,
  Trash2,
  User,
  X,
} from 'lucide-react'
import type { AuthUser } from '../contexts/AuthContext'

interface EmergencyContact {
  id: string
  name: string
  phone: string
  relationship: string
  is_primary: boolean
}

interface DeviceItem {
  id: string
  device_name: string
  platform: string
  push_token?: string
  registered_at: string
}

interface ProfileDrawerProps {
  user: AuthUser | null
  onClose: () => void
  onProfileSaved: (fullName: string) => void
}

const CONTACTS_KEY = 'crashlink_demo_contacts'
const DEVICES_KEY = 'crashlink_demo_devices'

function loadContacts(): EmergencyContact[] {
  try {
    const raw = localStorage.getItem(CONTACTS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as EmergencyContact[]
      if (Array.isArray(parsed) && parsed.length > 0) return parsed
    }
  } catch {
    // ignore
  }
  return [
    {
      id: 'contact-1',
      name: 'Sharma Family Contact',
      phone: '+91 98765 43210',
      relationship: 'Spouse',
      is_primary: true,
    },
  ]
}

function loadDevices(): DeviceItem[] {
  try {
    const raw = localStorage.getItem(DEVICES_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as DeviceItem[]
      if (Array.isArray(parsed) && parsed.length > 0) return parsed
    }
  } catch {
    // ignore
  }
  return [
    {
      id: 'dev-1',
      device_name: 'Chrome Desktop (Demo)',
      platform: 'WEB_DESKTOP',
      push_token: 'demo-token-mock',
      registered_at: '2026-12-19',
    },
  ]
}

export function ProfileDrawer({
  user,
  onClose,
  onProfileSaved,
}: ProfileDrawerProps) {
  const [fullName, setFullName] = useState(
    () => user?.full_name || 'Taniya Sharma'
  )
  const [phone, setPhone] = useState('+91 98765 43210')
  const [bloodGroup, setBloodGroup] = useState('O+')
  const [medicalNotes, setMedicalNotes] = useState('')
  const [language, setLanguage] = useState<'en' | 'ta' | 'hi'>(
    () => user?.preferred_language || 'en'
  )

  const [contacts, setContacts] = useState<EmergencyContact[]>(() =>
    loadContacts()
  )
  const [newContactName, setNewContactName] = useState('')
  const [newContactPhone, setNewContactPhone] = useState('')
  const [newContactRel, setNewContactRel] = useState('')

  const [devices, setDevices] = useState<DeviceItem[]>(() => loadDevices())
  const [deviceName, setDeviceName] = useState('')
  const [platform, setPlatform] = useState('WEB_MOBILE')
  const [pushToken, setPushToken] = useState('')

  const [savedMessage, setSavedMessage] = useState<string | null>(null)

  const handleAddContact = () => {
    if (!newContactName.trim() || !newContactPhone.trim()) return
    const next: EmergencyContact = {
      id: `contact-${Math.floor(1000 + Math.random() * 9000)}`,
      name: newContactName.trim(),
      phone: newContactPhone.trim(),
      relationship: newContactRel.trim() || 'Family',
      is_primary: contacts.length === 0,
    }
    setContacts((prev) => [...prev, next])
    setNewContactName('')
    setNewContactPhone('')
    setNewContactRel('')
  }

  const handleDeleteContact = (id: string) => {
    setContacts((prev) => prev.filter((c) => c.id !== id))
  }

  const handleSetPrimary = (id: string) => {
    setContacts((prev) =>
      prev.map((c) => ({ ...c, is_primary: c.id === id }))
    )
  }

  const handleAddDevice = () => {
    if (!deviceName.trim()) return
    const next: DeviceItem = {
      id: `dev-${Math.floor(1000 + Math.random() * 9000)}`,
      device_name: deviceName.trim(),
      platform: platform.trim() || 'WEB',
      push_token: pushToken.trim() || undefined,
      registered_at: 'Demo session',
    }
    setDevices((prev) => [...prev, next])
    setDeviceName('')
    setPushToken('')
  }

  const handleDeleteDevice = (id: string) => {
    setDevices((prev) => prev.filter((d) => d.id !== id))
  }

  const handleSaveAll = (e: FormEvent) => {
    e.preventDefault()
    localStorage.setItem(CONTACTS_KEY, JSON.stringify(contacts))
    localStorage.setItem(DEVICES_KEY, JSON.stringify(devices))
    onProfileSaved(fullName.trim() || user?.full_name || 'Victim')
    setSavedMessage('Profile, contacts, and devices saved locally (demo).')
  }

  return (
    <div className="fixed inset-0 z-[2500] flex justify-end bg-slate-950/70 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-md flex-col overflow-y-auto border-l border-slate-200 bg-white p-5 text-slate-900 shadow-2xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <User className="h-5 w-5 text-blue-600" />
            <h2 className="text-base font-extrabold">
              Victim Profile, Contacts &amp; Devices
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close profile drawer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSaveAll} className="mt-4 space-y-5 text-xs">
          {/* Profile */}
          <section className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
            <h3 className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
              <HeartPulse className="h-4 w-4 text-red-500" />
              Own Profile (Role: {user?.role || 'VICTIM'} — read-only)
            </h3>

            <label className="block">
              <span className="text-slate-600 dark:text-slate-300">
                Full Name
              </span>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </label>

            <label className="block">
              <span className="text-slate-600 dark:text-slate-300">
                Email (read-only)
              </span>
              <input
                type="email"
                value={user?.email || 'victim@crashlink.demo'}
                disabled
                className="mt-1 w-full rounded-md border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/50"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="text-slate-600 dark:text-slate-300">
                  Phone
                </span>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </label>

              <label className="block">
                <span className="text-slate-600 dark:text-slate-300">
                  Blood Group
                </span>
                <input
                  type="text"
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="text-slate-600 dark:text-slate-300">
                  Preferred Language
                </span>
                <select
                  value={language}
                  onChange={(e) =>
                    setLanguage(e.target.value as 'en' | 'ta' | 'hi')
                  }
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="en">English (US)</option>
                  <option value="ta">Tamil</option>
                  <option value="hi">Hindi</option>
                </select>
              </label>
            </div>

            <label className="block">
              <span className="text-slate-600 dark:text-slate-300">
                Medical Notes (optional demo note)
              </span>
              <textarea
                rows={2}
                value={medicalNotes}
                onChange={(e) => setMedicalNotes(e.target.value)}
                placeholder="No real patient data — demo notes only"
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </label>
          </section>

          {/* Contacts */}
          <section className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
            <h3 className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
              <PhoneCall className="h-4 w-4 text-emerald-600" />
              Emergency Contacts
            </h3>

            <div className="space-y-1.5">
              {contacts.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-900"
                >
                  <div>
                    <div className="font-bold">
                      {c.name}{' '}
                      {c.is_primary && (
                        <span className="ml-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                          PRIMARY
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {c.phone} • {c.relationship}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {!c.is_primary && (
                      <button
                        type="button"
                        onClick={() => handleSetPrimary(c.id)}
                        className="rounded border border-slate-300 px-1.5 py-0.5 text-[10px] font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        Make Primary
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteContact(c.id)}
                      className="rounded p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50"
                      aria-label="Delete contact"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-1.5 border-t border-slate-200 pt-2 sm:grid-cols-3 dark:border-slate-700">
              <input
                type="text"
                value={newContactName}
                onChange={(e) => setNewContactName(e.target.value)}
                placeholder="Name"
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <input
                type="text"
                value={newContactPhone}
                onChange={(e) => setNewContactPhone(e.target.value)}
                placeholder="Phone"
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <input
                type="text"
                value={newContactRel}
                onChange={(e) => setNewContactRel(e.target.value)}
                placeholder="Relation"
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <button
              type="button"
              onClick={handleAddContact}
              className="flex items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Contact
            </button>
          </section>

          {/* Devices */}
          <section className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
            <h3 className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
              <Smartphone className="h-4 w-4 text-blue-600" />
              Registered Devices (Demo push)
            </h3>

            <div className="space-y-1.5">
              {devices.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-900"
                >
                  <div>
                    <div className="flex items-center gap-1 font-bold">
                      <Building2 className="h-3 w-3 text-slate-400" />
                      {d.device_name}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {d.platform} • Token: {d.push_token || 'none (mock)'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteDevice(d.id)}
                    className="rounded p-1 text-red-600 hover:bg-red-50"
                    aria-label="Delete device"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-1.5 border-t border-slate-200 pt-2 sm:grid-cols-2 dark:border-slate-700">
              <input
                type="text"
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                placeholder="Device name"
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <input
                type="text"
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                placeholder="Platform (WEB_ANDROID etc.)"
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <input
                type="text"
                value={pushToken}
                onChange={(e) => setPushToken(e.target.value)}
                placeholder="Push token (optional mock)"
                className="sm:col-span-2 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <button
              type="button"
              onClick={handleAddDevice}
              className="flex items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Register Device
            </button>
          </section>

          {savedMessage && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
              {savedMessage}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Close
            </button>
            <button
              type="submit"
              className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-blue-700"
            >
              <Save className="h-3.5 w-3.5" />
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default ProfileDrawer