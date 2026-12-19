import axios from 'axios'
import type {
  Profile,
  Contact,
  Device,
  Incident,
  IncidentInput,
  Page,
  Timeline,
  Location,
  Invitation,
  ResponderStatus,
  Unit,
  Dispatch,
  DispatchStatus,
  Hospital,
  Availability,
  HospitalStatus,
  Prealert,
  AIAssessment,
  Metrics,
  Filters,
} from './types'

export function endpoint(value: string, socket = false) {
  const url = new URL(value, location.origin)
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !(
      url.protocol === (socket ? 'wss:' : 'https:') ||
      (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
        url.protocol === (socket ? 'ws:' : 'http:'))
    )
  )
    throw Error('Unsafe endpoint')
  return url.href
}
export function createApi(
  token: string,
  signal: AbortSignal,
  base = import.meta.env.VITE_API_BASE_URL || '/api/v1',
) {
  const transport = axios.create({
    baseURL: endpoint(base),
    headers: { Authorization: 'Bearer ' + token },
    timeout: 12000,
    signal,
  })
  async function request<T>(
    url: string,
    method = 'GET',
    data?: unknown,
    params?: object,
    headers?: Record<string, string>,
  ): Promise<T> {
    const res = await transport.request<{ success: boolean; data: T }>({
      url,
      method,
      data,
      params,
      headers,
    })
    if (res.status === 204 && method === 'DELETE') return undefined as T
    if (res.data?.success !== true) throw Error('Request rejected')
    return res.data.data
  }
  const list = async <T>(url: string, params?: object) => {
    const result = await request<Page<T> | T[]>(url, 'GET', undefined, params)
    const items = Array.isArray(result) ? result : result?.items
    if (!Array.isArray(items)) throw Error('Invalid list')
    return items
  }
  const id = (s: string) => {
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(s))
      throw Error('Invalid resource ID')
    return s
  }
  return {
    me: () => request<Profile>('/users/me'),
    profile: (
      p: Partial<Pick<Profile, 'full_name' | 'phone' | 'preferred_language'>>,
    ) => request<Profile>('/users/me', 'PATCH', p),
    contacts: () => list<Contact>('/contacts'),
    saveContact: (c: Omit<Contact, 'id'>, key?: string) =>
      request<Contact>(
        key ? '/contacts/' + id(key) : '/contacts',
        key ? 'PATCH' : 'POST',
        c,
      ),
    deleteContact: (key: string) =>
      request<void>('/contacts/' + id(key), 'DELETE'),
    devices: () => list<Device>('/devices'),
    registerDevice: (d: Pick<Device, 'device_name' | 'platform'>) =>
      request<Device>('/devices', 'POST', d),
    incidents: (offset = 0) =>
      request<Page<Incident>>('/incidents', 'GET', undefined, {
        limit: 20,
        offset,
      }),
    incident: (key: string) => request<Incident>('/incidents/' + id(key)),
    timeline: (key: string) =>
      list<Timeline>('/incidents/' + id(key) + '/timeline'),
    create: (payload: IncidentInput) =>
      request<Incident>('/incidents', 'POST', payload),
    transition: (key: string, action: 'cancel' | 'confirm' | 'resolve') =>
      request<Incident>('/incidents/' + id(key) + '/' + action, 'POST'),
    track: (key: string, loc: Location) =>
      request<void>('/incidents/' + id(key) + '/location', 'PATCH', loc),
    assessment: (key: string) =>
      request<AIAssessment>('/incidents/' + id(key) + '/ai-assessment'),
    assess: (key: string) =>
      request<{ queued: boolean; incident_id: string }>(
        '/incidents/' + id(key) + '/ai-assess',
        'POST',
      ),
    responder: () =>
      request<{
        verification_status: 'DEMO_VERIFIED' | 'PENDING' | 'REJECTED'
        is_available: boolean
      }>('/responders/me'),
    invitations: () => list<Invitation>('/responders/me/invitations'),
    available: (is_available: boolean) =>
      request<void>('/responders/me/availability', 'PATCH', { is_available }),
    position: (kind: 'responders' | 'ambulances', loc: Location) =>
      request<void>('/' + kind + '/me/location', 'PATCH', loc),
    respond: (
      key: string,
      action: 'accept' | 'decline' | 'escalate',
      safety = false,
    ) => {
      if (action === 'accept' && !safety) throw Error('Confirm scene safety')
      return request<Invitation>(
        '/responder-responses/' + id(key) + '/' + action,
        'POST',
        action === 'accept' ? { safety_checklist_confirmed: true } : undefined,
      )
    },
    responderStatus: (key: string, status: ResponderStatus) =>
      request<Invitation>(
        '/responder-responses/' + id(key) + '/status',
        'PATCH',
        { status },
      ),
    unit: () => request<Unit>('/ambulances/me'),
    unitStatus: (status: 'AVAILABLE' | 'OFFLINE') =>
      request<void>('/ambulances/me/availability', 'PATCH', { status }),
    nearbyUnits: (incident_id: string) =>
      list<{
        ambulance_id: string
        estimated_distance_km: number
        estimated_arrival_minutes: number
      }>('/ambulances/nearby', { incident_id }),
    dispatch: (incident_id: string, key: string, ambulance_id?: string) =>
      request<Dispatch>(
        '/ambulances/dispatch',
        'POST',
        { incident_id, ambulance_id },
        undefined,
        { 'Idempotency-Key': key },
      ),
    detail: (key: string) => request<Dispatch>('/dispatches/' + id(key)),
    hospitals: (incident_id: string) =>
      list<Hospital>('/hospitals/nearby', { incident_id }),
    dispatches: () => list<Dispatch>('/dispatches/me'),
    dispatchStatus: (key: string, status: DispatchStatus) =>
      request<Dispatch>('/dispatches/' + id(key) + '/status', 'PATCH', {
        status,
      }),
    hospital: () => request<Hospital>('/hospitals/me'),
    capacity: (v: Availability) =>
      request<Availability>('/hospitals/me/availability', 'PATCH', v),
    prealerts: () => list<Prealert>('/hospital-prealerts/me'),
    prealert: (incident_id: string, hospital_id: string) =>
      request<Prealert>('/hospitals/prealert', 'POST', {
        incident_id,
        hospital_id,
      }),
    hospitalStatus: (key: string, status: HospitalStatus) =>
      request<Prealert>('/hospital-prealerts/' + id(key) + '/status', 'PATCH', {
        status,
      }),
    analytics: <K extends keyof Metrics>(metric: K, filters: Filters) => {
      const load = (offset: number) =>
        request<Metrics[K]>('/analytics/' + metric, 'GET', undefined, {
          ...filters,
          limit: 100,
          offset,
        })
      return load(0).then(async (first) => {
        if (!('offset' in first)) return first
        const rows = 'points' in first ? first.points : first.items
        const all: unknown[] = [...rows]
        while (all.length < first.total) {
          const next = await load(all.length)
          if (
            !('offset' in next) ||
            next.offset !== all.length ||
            next.total !== first.total
          )
            throw Error('Page changed')
          const batch = 'points' in next ? next.points : next.items
          if (!batch.length) throw Error('Missing page')
          all.push(...batch)
        }
        return {
          ...first,
          ['points' in first ? 'points' : 'items']: all,
        } as Metrics[K]
      })
    },
  }
}
export type Api = ReturnType<typeof createApi>
