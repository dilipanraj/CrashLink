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
import {
  Account,
  authKey,
  SocketToken,
  subscribe,
  useIncidentSubscription,
} from './session'
import { createApi, type Api } from '../services/api/client'
import type { Role, Profile } from '../services/api/types'
import Victim from './Victim'
import Respond from './Respond'
import Analytics from './Analytics'
import ProfileView from './Profile'
import { adaptInvitation } from '../services/api/compatibility'
import type { InvitationWire } from '../services/api/types'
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
  vi.stubEnv('VITE_INCIDENT_LOCATION_V2', 'false')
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
  const stop = subscribe(cache, 'test', id, 'ws://localhost/ws/incidents')
  const ws = sockets[0]
  ws.onopen!(new Event('open'))
  expect(ws.send).toHaveBeenCalledWith(
    JSON.stringify({ type: 'auth', access_token: 'test' }),
  )
  const receive = (data: object) =>
    ws.onmessage!(new MessageEvent('message', { data: JSON.stringify(data) }))
  receive({ event: 'AI_ASSESSMENT_COMPLETED' })
  expect(refresh).not.toHaveBeenCalled()
  receive({ event: 'AUTHENTICATED', data: { role: 'VICTIM' } })
  expect(ws.send).toHaveBeenLastCalledWith(
    JSON.stringify({ type: 'subscribe', incident_id: id }),
  )
  expect(refresh).not.toHaveBeenCalled()
  receive({ event: 'AUTHENTICATED', data: { incident_id: id, role: 'VICTIM' } })
  receive({ event: 'AI_ASSESSMENT_COMPLETED', incident_id: 'unrelated' })
  receive({ event: 'AI_ASSESSMENT_COMPLETED', incident_id: id })
  receive({ event: 'AMBULANCE_STATUS_UPDATED', incident_id: id })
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

const nullIncident = {
  id,
  status: 'ACTIVE',
  source: 'MANUAL_SOS',
  latitude: null,
  longitude: null,
  location_source: 'UNAVAILABLE',
  recorded_at: null,
  demo_mode: true,
  incident_code: 'No pin case',
}
function incidentRoute() {
  return (
    <Routes>
      <Route path="/" element={<Victim />} />
      <Route path="/victim/incident/:id" element={<Victim />} />
    </Routes>
  )
}
it('submits an unavailable-location SOS only on the compatible API and shows honest alert states', async () => {
  vi.stubEnv('VITE_INCIDENT_LOCATION_V2', 'true')
  fix(true)
  const calls = adapter((c) =>
    c.url?.endsWith('/alerts')
      ? {
          ...history,
          total: 3,
          items: ['SIMULATED', 'PENDING', 'FAILED'].map((status) => ({
            id: status,
            status,
            channel: 'MOCK_SMS',
            message: 'Demo alert',
          })),
        }
      : c.url?.endsWith('/timeline')
        ? []
        : c.url?.endsWith('/ai-assessment')
          ? { status: 'FAILED', incident_id: id }
          : c.method === 'post' || c.url === '/incidents/' + id
            ? nullIncident
            : history,
  )
  mount(incidentRoute(), createApi('fixture', new AbortController().signal))
  fireEvent.click(screen.getByText('Use current GPS'))
  await screen.findByText(/GPS unavailable/)
  fireEvent.click(screen.getByRole('button', { name: 'SOS' }))
  await screen.findByText('Incident location unavailable.')
  screen.getByText(/awaiting confirmed coordinates/)
  const payload = JSON.parse(calls.find((c) => c.method === 'post')!.data)
  expect(payload).toMatchObject({
    location_source: 'UNAVAILABLE',
    idempotency_key: expect.any(String),
  })
  for (const key of ['latitude', 'longitude', 'recorded_at', 'gps_accuracy'])
    expect(payload).not.toHaveProperty(key)
  await screen.findByText('Simulated · no message sent')
  screen.getByText('Pending')
  screen.getByText('Failed')
  expect(screen.queryByRole('link', { name: /Google Maps/ })).toBeNull()
})

it('recovers an incident with the actual GPS timestamp and then an explicitly confirmed pin', async () => {
  vi.stubEnv('VITE_INCIDENT_LOCATION_V2', 'true')
  const timestamp = Date.now() - 1500
  vi.stubGlobal('navigator', {
    ...navigator,
    geolocation: {
      getCurrentPosition: (ok: (p: unknown) => void) =>
        ok({ timestamp, coords: { latitude: 12, longitude: 80, accuracy: 5 } }),
    },
  })
  const calls = adapter((c) =>
    c.url === '/incidents'
      ? { ...history, items: [nullIncident] }
      : c.url?.endsWith('/alerts')
        ? history
        : c.url?.endsWith('/timeline')
          ? []
          : nullIncident,
  )
  mount(incidentRoute(), createApi('fixture', new AbortController().signal))
  fireEvent.click(await screen.findByText('No pin case · ACTIVE'))
  fireEvent.click(await screen.findByText('Update incident using GPS'))
  await waitFor(() =>
    expect(calls.filter((c) => c.method === 'patch')).toHaveLength(1),
  )
  expect(JSON.parse(calls.find((c) => c.method === 'patch')!.data)).toEqual({
    location_source: 'GPS',
    latitude: 12,
    longitude: 80,
    accuracy: 5,
    recorded_at: new Date(timestamp).toISOString(),
  })
  await waitFor(() =>
    expect(
      (screen.getByText('Update incident using GPS') as HTMLButtonElement)
        .disabled,
    ).toBe(false),
  )
  act(() =>
    mock.mapEvents.mock.lastCall?.[0].click({
      latlng: { wrap: () => ({ lat: 10, lng: 70 }) },
    }),
  )
  await screen.findByText(/Confirm scene pin/)
  expect(calls.filter((c) => c.method === 'patch')).toHaveLength(1)
  fireEvent.click(screen.getByText(/Confirm scene pin/))
  await waitFor(() =>
    expect(calls.filter((c) => c.method === 'patch')).toHaveLength(2),
  )
  expect(JSON.parse(calls.filter((c) => c.method === 'patch')[1].data)).toEqual(
    {
      location_source: 'MANUAL',
      latitude: 10,
      longitude: 70,
      recorded_at: expect.any(String),
    },
  )
})

it('guards unavailable submissions at the transport boundary while disabled', async () => {
  const calls = adapter(() => ({}))
  await expect(
    createApi('fixture', new AbortController().signal).create({
      location_source: 'UNAVAILABLE',
      incident_type: 'ROAD_ACCIDENT',
      source: 'MANUAL_SOS',
      demo_mode: true,
      idempotency_key: id,
    }),
  ).rejects.toThrow('confirmed location')
  expect(calls).toHaveLength(0)
})

it.each(['GPS', 'MANUAL'] as const)(
  'sends confirmed %s provenance on create and recovery with unknown-location submissions disabled',
  async (location_source) => {
    const calls = adapter(() => ({}))
    const api = createApi('fixture', new AbortController().signal)
    const fix = {
      location_source,
      latitude: 13.04,
      longitude: 80.2,
      recorded_at: new Date().toISOString(),
    }
    const body = {
      ...fix,
      incident_type: 'ROAD_ACCIDENT' as const,
      source: 'MANUAL_SOS' as const,
      demo_mode: true as const,
      idempotency_key: id,
    }
    await api.create(body)
    await api.track(id, fix)
    expect(JSON.parse(calls[0].data)).toEqual(body)
    expect(JSON.parse(calls[1].data)).toEqual(fix)
  },
)

it('adapts actual responder wire fields and sends the backend response UUID on acceptance', async () => {
  const responseId = '00000000-0000-4000-8000-000000000002'
  const wire: InvitationWire = {
    response_id: responseId,
    incident_id: id,
    incident_type: 'ROAD_ACCIDENT',
    status: 'INVITED',
    urgency_level: 'HIGH',
    assigned_role: 'SCENE_SAFETY',
    location: { latitude: 12, longitude: 80, radius_m: 200 },
    exact_location: { latitude: 12.34, longitude: 80.1 },
  }
  expect(adaptInvitation(wire).incident_location).toBeUndefined()
  expect(
    adaptInvitation({ ...wire, status: 'ACCEPTED' }).incident_location,
  ).toEqual(wire.exact_location)
  expect(
    adaptInvitation({ ...wire, status: 'COMPLETED' }).incident_location,
  ).toBeUndefined()
  const calls = adapter((c) =>
    c.url?.endsWith('invitations')
      ? { items: [wire], total: 1 }
      : c.url?.endsWith('/accept')
        ? { ...wire, status: 'ACCEPTED' }
        : {},
  )
  mount(
    <Respond />,
    createApi('fixture', new AbortController().signal),
    'RESPONDER',
  )
  await screen.findByText(/roughly 200 m/)
  fireEvent.click(screen.getByRole('checkbox'))
  fireEvent.click(screen.getByText('Accept'))
  await waitFor(() =>
    expect(
      calls.some(
        (c) => c.url === '/responder-responses/' + responseId + '/accept',
      ),
    ).toBe(true),
  )
  expect(JSON.parse(calls.find((c) => c.method === 'post')!.data)).toEqual({
    safety_checklist_confirmed: true,
  })
})

it('blocks a blank hospital rejection and submits a trimmed reason', async () => {
  const calls = adapter((c) =>
    c.url?.endsWith('/me') && c.url.includes('prealerts')
      ? {
          items: [
            { id, status: 'PENDING', emergency_summary: 'Demo prealert' },
          ],
        }
      : {},
  )
  mount(
    <Respond />,
    createApi('fixture', new AbortController().signal),
    'HOSPITAL_STAFF',
  )
  const reject = (await screen.findByText('Reject')) as HTMLButtonElement
  expect(reject.disabled).toBe(true)
  fireEvent.change(screen.getByLabelText('Rejection reason'), {
    target: { value: '   ' },
  })
  expect(reject.disabled).toBe(true)
  fireEvent.change(screen.getByLabelText('Rejection reason'), {
    target: { value: '  No beds  ' },
  })
  fireEvent.click(reject)
  await waitFor(() =>
    expect(calls.some((c) => c.method === 'patch')).toBe(true),
  )
  expect(JSON.parse(calls.find((c) => c.method === 'patch')!.data)).toEqual({
    status: 'REJECTED',
    rejection_reason: 'No beds',
  })
})

it('uses account-scoped device requests and sends no client owner ID or token', async () => {
  const calls = adapter((c) =>
    c.method === 'get'
      ? {
          ...history,
          total: 1,
          items: [{ id, device_name: 'My browser', platform: 'WEB' }],
        }
      : {},
  )
  mount(
    <ProfileView />,
    createApi('account-fixture', new AbortController().signal),
  )
  await screen.findByText('My browser · WEB')
  expect(calls[0]).toMatchObject({
    url: '/devices',
    params: { offset: 0, limit: 20 },
  })
  expect(calls[0].headers.Authorization).toBe('Bearer account-fixture')
  fireEvent.change(screen.getByLabelText('Device name'), {
    target: { value: '  Demo phone  ' },
  })
  fireEvent.click(screen.getByText('Register device'))
  await waitFor(() => expect(calls.some((c) => c.method === 'post')).toBe(true))
  expect(JSON.parse(calls.find((c) => c.method === 'post')!.data)).toEqual({
    device_name: 'Demo phone',
    platform: 'WEB',
  })
})

it('switches subscriptions on incident and token changes and ignores obsolete sockets', () => {
  vi.stubEnv('VITE_WS_URL', 'ws://localhost/ws/incidents')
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
  function ActiveIncident({ incident }: { incident: string }) {
    useIncidentSubscription(incident)
    return null
  }
  const view = (token: string, incident: string) => (
    <QueryClientProvider client={cache}>
      <SocketToken.Provider value={token}>
        <ActiveIncident incident={incident} />
      </SocketToken.Provider>
    </QueryClientProvider>
  )
  const page = render(view('old-token', id))
  sockets[0].onopen!(new Event('open'))
  page.rerender(view('refreshed-token', id))
  expect(sockets[0].close).toHaveBeenCalled()
  sockets[1].onopen!(new Event('open'))
  expect(sockets[1].send).toHaveBeenCalledWith(
    JSON.stringify({ type: 'auth', access_token: 'refreshed-token' }),
  )
  const other = '00000000-0000-4000-8000-000000000002'
  page.rerender(view('refreshed-token', other))
  expect(sockets[1].close).toHaveBeenCalled()
  const frame = (data: object) =>
    new MessageEvent('message', { data: JSON.stringify(data) })
  sockets[1].onmessage!(
    frame({ event: 'AUTHENTICATED', data: { role: 'VICTIM' } }),
  )
  expect(sockets[1].send).toHaveBeenCalledTimes(1)
  sockets[2].onopen!(new Event('open'))
  sockets[2].onmessage!(
    frame({ event: 'AUTHENTICATED', data: { role: 'VICTIM' } }),
  )
  expect(sockets[2].send).toHaveBeenLastCalledWith(
    JSON.stringify({ type: 'subscribe', incident_id: other }),
  )
  sockets[2].onmessage!(
    frame({
      event: 'AUTHENTICATED',
      data: { role: 'VICTIM', incident_id: id },
    }),
  )
  expect(refresh).not.toHaveBeenCalled()
})

it('requests token recovery once on auth closure and does not reconnect on denied access', () => {
  vi.useFakeTimers()
  const sockets: WebSocket[] = []
  class Socket {
    close = vi.fn()
    constructor() {
      sockets.push(this as unknown as WebSocket)
    }
  }
  vi.stubGlobal('WebSocket', Socket)
  const cache = new QueryClient()
  const unauthorized = vi.fn()
  const denied = vi.fn()
  const close = subscribe(cache, 'fixture', id, 'ws://localhost/ws/incidents', {
    unauthorized,
    denied,
  })
  sockets[0].onclose!(new CloseEvent('close', { code: 4401 }))
  sockets[0].onclose!(new CloseEvent('close', { code: 4401 }))
  expect(unauthorized).toHaveBeenCalledTimes(1)
  close?.()
  const stop = subscribe(cache, 'fixture', id, 'ws://localhost/ws/incidents', {
    unauthorized,
    denied,
  })
  sockets[1].onclose!(new CloseEvent('close', { code: 4403 }))
  vi.advanceTimersByTime(60000)
  expect(sockets).toHaveLength(2)
  expect(unauthorized).toHaveBeenCalledTimes(1)
  expect(denied).toHaveBeenCalledTimes(2)
  stop?.()
})

it('clears the device list during a session change and fetches only the new account', async () => {
  const otherId = '00000000-0000-4000-8000-000000000002'
  let sessionChanged: (
    event: string,
    value: { user: { id: string }; access_token: string } | null,
  ) => void = () => {}
  mock.restore.mockImplementation((cb) => {
    sessionChanged = cb
    cb('INITIAL_SESSION', { user: { id }, access_token: 'first-fixture' })
    return { data: { subscription: { unsubscribe: vi.fn() } } }
  })
  window.history.replaceState(null, '', '/profile')
  adapter((c) => {
    const first = c.headers.Authorization === 'Bearer first-fixture'
    return c.url === '/users/me'
      ? { ...profile, id: first ? id : otherId }
      : {
          ...history,
          items: [
            {
              id: first ? id : otherId,
              device_name: first ? 'First device' : 'Second device',
              platform: 'WEB',
            },
          ],
          total: 1,
        }
  })
  render(<App />)
  await screen.findByText('First device · WEB')
  act(() =>
    sessionChanged('SIGNED_IN', {
      user: { id: otherId },
      access_token: 'second-fixture',
    }),
  )
  expect(screen.queryByText('First device · WEB')).toBeNull()
  await screen.findByText('Second device · WEB')
})
