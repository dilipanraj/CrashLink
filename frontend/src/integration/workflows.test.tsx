// @vitest-environment jsdom
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import axios from 'axios'
import type { InternalAxiosRequestConfig } from 'axios'
import { Account, authKey, subscribe } from './session'
import { createApi, type Api } from '../services/api/client'
import type { Role, Profile } from '../services/api/types'
import Victim from './Victim'
import Respond from './Respond'
import Analytics from './Analytics'
import { Advisory } from './Common'
import App from '../App'

const mock = vi.hoisted(() => ({
  mapEvents: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  restore: vi.fn(),
}))
vi.mock('./session', async (original) => ({
  ...(await original<typeof import('./session')>()),
  auth: {
    onAuthStateChange: mock.restore,
    signInWithPassword: mock.login,
    signOut: mock.logout,
  },
}))
vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  TileLayer: () => null,
  CircleMarker: () => null,
  Circle: () => null,
  Popup: () => null,
  useMap: () => ({ fitBounds: vi.fn() }),
  useMapEvents: mock.mapEvents,
}))
vi.mock('recharts', () => ({
  BarChart: () => null,
  Bar: () => null,
  CartesianGrid: () => null,
  ResponsiveContainer: () => null,
  Tooltip: () => null,
  XAxis: () => null,
  YAxis: () => null,
}))
const id = '00000000-0000-4000-8000-000000000001'
const profile = {
  id,
  full_name: 'Demo',
  email: 'demo@example.invalid',
  preferred_language: 'en',
  is_active: true,
  role: 'VICTIM',
} satisfies Profile
const original = axios.defaults.adapter
const history = { items: [], total: 0, offset: 0, limit: 20 }
beforeEach(() => {
  vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', '')
})
afterEach(() => {
  vi.unstubAllEnvs()
  cleanup()
  axios.defaults.adapter = original
  sessionStorage.clear()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
  window.history.replaceState(null, '', '/')
})
function mount(
  view: React.ReactNode,
  partial: Partial<Api>,
  role: Role = 'VICTIM',
) {
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const api = { incidents: async () => history, ...partial } as Api
  render(
    <MemoryRouter>
      <QueryClientProvider client={cache}>
        <Account.Provider value={{ api, user: { ...profile, role } }}>
          {view}
        </Account.Provider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
  return cache
}
function adapter(response: (config: InternalAxiosRequestConfig) => unknown) {
  const calls: InternalAxiosRequestConfig[] = []
  axios.defaults.adapter = async (config) => {
    calls.push(config)
    return {
      config,
      status: 200,
      statusText: 'OK',
      headers: {},
      data: { success: true, data: response(config) },
    }
  }
  return calls
}
function fix(denied = false) {
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      getCurrentPosition: (ok: (p: unknown) => void, fail: () => void) =>
        denied
          ? fail()
          : ok({
              timestamp: Date.now(),
              coords: { latitude: 12, longitude: 80, accuracy: 5 },
            }),
    },
  })
}
function restore(signedIn: boolean) {
  mock.restore.mockImplementation((cb) => {
    cb(
      'INITIAL_SESSION',
      signedIn ? { user: { id }, access_token: 'test' } : null,
    )
    return { data: { subscription: { unsubscribe: vi.fn() } } }
  })
}
it('submits credentials to Supabase and shows rejected login', async () => {
  restore(false)
  mock.login.mockResolvedValue({ error: true, data: {} })
  render(<App />)
  fireEvent.change(await screen.findByPlaceholderText('Your email address'), {
    target: { value: profile.email },
  })
  fireEvent.change(screen.getByLabelText('Password'), {
    target: { value: 'fixture' },
  })
  fireEvent.submit(screen.getByLabelText('Password').closest('form')!)
  await screen.findByText(/Authentication failed/)
  expect(mock.login).toHaveBeenCalledWith({
    email: profile.email,
    password: 'fixture',
  })
})
it('restores the session, enforces profile role and clears account data on logout', async () => {
  restore(true)
  window.history.replaceState(null, '', '/analytics')
  const calls = adapter((c) => (c.url === '/users/me' ? profile : history))
  sessionStorage.setItem(authKey, 'test')
  sessionStorage.setItem('cl.intent.example', 'test')
  render(<App />)
  await screen.findByText('My incidents')
  expect(calls[0].headers.Authorization).toBe('Bearer test')
  expect(calls.some((c) => c.url?.includes('analytics'))).toBe(false)
  fireEvent.click(screen.getByText('Sign out'))
  await screen.findByPlaceholderText('Your email address')
  expect(mock.logout).toHaveBeenCalledWith({ scope: 'local' })
  expect(sessionStorage.length).toBe(0)
  expect(screen.queryByText('My incidents')).toBeNull()
})
it('blocks mismatched profile IDs', async () => {
  restore(true)
  adapter(() => ({ ...profile, id: 'another' }))
  render(<App />)
  await screen.findByText(/Portal access blocked/)
})
it('denied GPS never enables SOS or sends a fallback', async () => {
  fix(true)
  const create = vi.fn()
  mount(<Victim />, { create })
  fireEvent.click(screen.getByText('Use current GPS'))
  await screen.findByText(/GPS unavailable/)
  expect((screen.getByText('SOS') as HTMLButtonElement).disabled).toBe(true)
  expect(create).not.toHaveBeenCalled()
})
it('retries the same confirmed SOS after API failure', async () => {
  fix()
  const create = vi.fn().mockRejectedValue(Error())
  mount(<Victim />, { create })
  fireEvent.click(screen.getByText('Use current GPS'))
  await screen.findByText(/GPS confirmed/)
  fireEvent.click(screen.getByText('SOS'))
  fireEvent.click(await screen.findByText('Retry request'))
  await waitFor(() => expect(create).toHaveBeenCalledTimes(2))
  expect(create.mock.calls[0][0]).toMatchObject({
    latitude: 12,
    longitude: 80,
    gps_accuracy: 5,
    source: 'MANUAL_SOS',
    idempotency_key: expect.any(String),
  })
  expect(create.mock.calls[1][0]).toEqual(create.mock.calls[0][0])
})
it('cancels a simulated crash locally before expiry', async () => {
  fix()
  const create = vi.fn()
  mount(<Victim />, { create })
  fireEvent.click(screen.getByText('Use current GPS'))
  await screen.findByText(/GPS confirmed/)
  vi.useFakeTimers()
  fireEvent.click(screen.getByText(/Simulate crash/))
  fireEvent.click(screen.getByText(/cancel simulation/))
  await act(() => vi.advanceTimersByTimeAsync(16000))
  expect(create).not.toHaveBeenCalled()
})
it('uses the authorized incident ID for cancellation even with AI unavailable', async () => {
  const transition = vi.fn().mockResolvedValue({})
  mount(
    <Routes>
      <Route path="/" element={<Victim />} />
      <Route path="/victim/incident/:id" element={<Victim />} />
    </Routes>,
    {
      incidents: vi.fn().mockResolvedValue({
        ...history,
        items: [{ id, incident_code: 'Case', status: 'ACTIVE' }],
      }),
      incident: vi.fn().mockResolvedValue({ id, status: 'ACTIVE' }),
      timeline: async () => [],
      assessment: vi.fn().mockRejectedValue(Error()),
      transition,
    },
  )
  fireEvent.click(await screen.findByText(/Case · ACTIVE/))
  await screen.findByText('Assessment unavailable')
  fireEvent.click(screen.getByText('Cancel incident'))
  await waitFor(() => expect(transition).toHaveBeenCalledWith(id, 'cancel'))
})
it('uses server fallback and translations', async () => {
  mount(<Advisory id={id} active />, {
    assessment: vi.fn().mockResolvedValue({
      incident_id: id,
      status: 'FALLBACK',
      urgency_level: 'UNKNOWN',
      translated_summary: { en: 'English summary', ta: 'சுருக்கம்' },
      suggested_capabilities: [],
      uncertainty_notes: 'Limited context',
    }),
  })
  await screen.findByText(/FALLBACK · UNKNOWN/)
  fireEvent.change(screen.getByLabelText('Summary language'), {
    target: { value: 'ta' },
  })
  screen.getByText('சுருக்கம்')
  screen.getByText('Limited context')
})
it('requires the responder safety check', async () => {
  const respond = vi.fn().mockResolvedValue({})
  mount(
    <Respond />,
    {
      responder: vi
        .fn()
        .mockResolvedValue({ verification_status: 'DEMO_VERIFIED' }),
      invitations: vi.fn().mockResolvedValue([{ id, status: 'INVITED' }]),
      respond,
    },
    'RESPONDER',
  )
  const button = await screen.findByText('Accept')
  expect((button as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByRole('checkbox'))
  fireEvent.click(button)
  await waitFor(() => expect(respond).toHaveBeenCalledWith(id, 'accept', true))
})
it('confirms an accepted prealert with staff action', async () => {
  const hospitalStatus = vi.fn().mockResolvedValue({})
  mount(
    <Respond />,
    {
      hospital: vi.fn().mockResolvedValue({ name: 'Demo' }),
      prealerts: vi.fn().mockResolvedValue([{ id, status: 'ACCEPTED' }]),
      hospitalStatus,
    },
    'HOSPITAL_STAFF',
  )
  fireEvent.click(await screen.findByText('Confirm patient arrival'))
  await waitFor(() =>
    expect(hospitalStatus).toHaveBeenCalledWith(id, 'PATIENT_ARRIVED'),
  )
})
it('shows only the allowed next driver action and suppresses stale tracking', async () => {
  const dispatchStatus = vi.fn().mockResolvedValue({})
  mount(
    <Respond />,
    {
      unit: vi.fn().mockResolvedValue({ status: 'BUSY' }),
      dispatches: vi.fn().mockResolvedValue([{ id, status: 'ACCEPTED' }]),
      detail: vi
        .fn()
        .mockResolvedValue({ id, status: 'ACCEPTED', stale: true }),
      dispatchStatus,
    },
    'AMBULANCE_DRIVER',
  )
  await screen.findByText(/Stale GPS/)
  expect(screen.queryByText('COMPLETED')).toBeNull()
  fireEvent.click(screen.getByText('EN ROUTE'))
  await waitFor(() =>
    expect(dispatchStatus).toHaveBeenCalledWith(id, 'EN_ROUTE'),
  )
})
it('uses all eight dispatch routes with stable reservation header', async () => {
  const calls = adapter(() => [])
  const api = createApi('test', new AbortController().signal)
  await api.unit()
  await api.unitStatus('AVAILABLE')
  await api.position('ambulances', { latitude: 1, longitude: 2, accuracy: 3 })
  await api.nearbyUnits(id)
  await api.dispatch(id, id)
  await api.dispatches()
  await api.detail(id)
  await api.dispatchStatus(id, 'ACCEPTED')
  expect(calls.map((c) => c.url)).toEqual([
    '/ambulances/me',
    '/ambulances/me/availability',
    '/ambulances/me/location',
    '/ambulances/nearby',
    '/ambulances/dispatch',
    '/dispatches/me',
    '/dispatches/' + id,
    '/dispatches/' + id + '/status',
  ])
  expect(calls[4].headers['Idempotency-Key']).toBe(id)
})
it('collects every page of heatmap cells', async () => {
  adapter((c) => ({
    total: 2,
    offset: c.params.offset,
    points: [{ weight: c.params.offset + 1 }],
  }))
  const api = createApi('test', new AbortController().signal)
  expect(
    (await api.analytics('hotspots', { dataset: 'ALL_DEMO' })).points,
  ).toEqual([{ weight: 1 }, { weight: 2 }])
})
it('applies dataset and inclusive IST end date across six reports', async () => {
  const calls = adapter((c) => ({
    dataset: c.params.dataset,
    disclosure: 'Demo observations',
    items: [],
    points: [],
    by_severity: {},
    by_source: {},
    response: { mean: null, sample_size: 0 },
    resolution: { mean: null, sample_size: 0 },
  }))
  mount(<Analytics />, createApi('test', new AbortController().signal), 'ADMIN')
  await screen.findByText(/Demo observations/)
  fireEvent.change(screen.getByLabelText('dataset'), {
    target: { value: 'ALL_DEMO' },
  })
  fireEvent.change(screen.getByLabelText('Through'), {
    target: { value: '2026-12-01' },
  })
  fireEvent.click(screen.getByText('Apply filters'))
  await waitFor(() => expect(calls.length).toBe(12))
  for (const c of calls.slice(6))
    expect(c.params).toMatchObject({
      dataset: 'ALL_DEMO',
      end_at: '2026-12-01T18:30:00.000Z',
    })
})
it('authenticates before refresh and stops reconnecting after cleanup', () => {
  vi.useFakeTimers()
  const sockets: WebSocket[] = []
  class Socket {
    send = vi.fn()
    close = vi.fn()
    constructor() {
      sockets.push(this as unknown as WebSocket)
    }
  }
  vi.stubGlobal('WebSocket', Socket)
  const cache = new QueryClient()
  const refresh = vi.spyOn(cache, 'invalidateQueries')
  const stop = subscribe(cache, 'test', 'ws://localhost/ws/incidents')
  const ws = sockets[0]
  ws.onopen!(new Event('open'))
  expect(ws.send).toHaveBeenCalledWith(
    JSON.stringify({ type: 'auth', access_token: 'test' }),
  )
  const receive = (data: object) =>
    ws.onmessage!(new MessageEvent('message', { data: JSON.stringify(data) }))
  receive({ event: 'AI_ASSESSMENT_COMPLETED' })
  expect(refresh).not.toHaveBeenCalled()
  receive({ type: 'authenticated' })
  receive({ event: 'AI_ASSESSMENT_COMPLETED' })
  receive({ event: 'AMBULANCE_STATUS_UPDATED' })
  expect(refresh).toHaveBeenCalledTimes(3)
  ws.onclose!(new CloseEvent('close'))
  vi.advanceTimersByTime(1000)
  expect(sockets.length).toBe(2)
  stop?.()
  vi.advanceTimersByTime(40000)
  expect(sockets.length).toBe(2)
  expect(sockets[1].close).toHaveBeenCalled()
})
it('loads the installed Leaflet heatmap as a layer without sending coordinates', async () => {
  const { HeatLayer } = await import('leaflet.heat')
  const { Layer } = await import('leaflet')
  expect(new HeatLayer([[1, 2, 3]])).toBeInstanceOf(Layer)
})
it('creates once at countdown expiry and confirms a pending simulated crash', async () => {
  fix()
  const create = vi
    .fn()
    .mockResolvedValue({ id, status: 'POSSIBLE_CRASH', demo_mode: true })
  const transition = vi.fn().mockResolvedValue({ status: 'ACTIVE' })
  mount(<Victim />, { create, transition })
  fireEvent.click(screen.getByText('Use current GPS'))
  await screen.findByText(/GPS confirmed/)
  vi.useFakeTimers()
  fireEvent.click(screen.getByText(/Simulate crash/))
  await act(() => vi.advanceTimersByTimeAsync(14999))
  expect(create).not.toHaveBeenCalled()
  await act(() => vi.advanceTimersByTimeAsync(1001))
  expect(create).toHaveBeenCalledTimes(1)
  expect(transition).toHaveBeenCalledWith(id, 'confirm')
})
it('binds witness observations to a confirmed fix', async () => {
  fix()
  const create = vi.fn().mockRejectedValue(Error())
  const cache = new QueryClient()
  render(
    <MemoryRouter initialEntries={['/report']}>
      <QueryClientProvider client={cache}>
        <Account.Provider
          value={{
            api: { create, incidents: async () => history } as unknown as Api,
            user: profile,
          }}
        >
          <Victim />
        </Account.Provider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
  fireEvent.click(screen.getByText('Use current GPS'))
  await screen.findByText(/GPS confirmed/)
  fireEvent.change(screen.getByLabelText('Observed conditions'), {
    target: { value: 'Synthetic report' },
  })
  fireEvent.click(screen.getByText('Submit witness report'))
  await waitFor(() =>
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        source: 'WITNESS_REPORT',
        description: 'Synthetic report',
        latitude: 12,
      }),
    ),
  )
})
it('uses the authenticated account for contacts and device registration', async () => {
  const calls = adapter(() => [])
  const api = createApi('test', new AbortController().signal)
  await api.contacts()
  await api.saveContact(
    {
      name: 'Synthetic',
      relationship: 'Friend',
      phone: 'fixture',
      is_primary: false,
    },
    id,
  )
  await api.deleteContact(id)
  await api.devices()
  await api.registerDevice({ device_name: 'Demo', platform: 'WEB' })
  expect(calls.map((c) => c.url)).toEqual([
    '/contacts',
    '/contacts/' + id,
    '/contacts/' + id,
    '/devices',
    '/devices',
  ])
  expect(calls.every((c) => c.headers.Authorization === 'Bearer test')).toBe(
    true,
  )
})
it('never sends the initial view or an unconfirmed manual pin', async () => {
  const create = vi.fn().mockRejectedValue(Error())
  mount(<Victim />, { create })
  const sos = screen.getByText('SOS') as HTMLButtonElement
  expect(sos.disabled).toBe(true)
  act(() =>
    mock.mapEvents.mock.calls
      .at(-1)![0]
      .click({ latlng: { wrap: () => ({ lat: 12.98, lng: 80.19 }) } }),
  )
  expect(sos.disabled).toBe(true)
  expect(screen.queryByRole('link', { name: /View confirmed/ })).toBeNull()
  fireEvent.click(screen.getByText(/Confirm pin ·/))
  const link = screen.getByRole('link', { name: /View confirmed/ })
  expect(link.getAttribute('href')).toBe(
    'https://www.google.com/maps/search/?api=1&query=12.98%2C80.19',
  )
  fireEvent.click(sos)
  await waitFor(() => expect(create).toHaveBeenCalledTimes(1))
  expect(create.mock.calls[0][0]).toMatchObject({
    latitude: 12.98,
    longitude: 80.19,
    gps_accuracy: undefined,
  })
})
