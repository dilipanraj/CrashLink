import type {
  AlertRecord,
  Incident,
  Invitation,
  InvitationWire,
  Point,
} from './types'

export function resourceId(id: string) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))
    throw Error('Invalid resource ID')
  return id
}

export function coordinatePair(
  point?: { latitude: number | null; longitude: number | null } | null,
): Point | undefined {
  if (
    point &&
    typeof point.latitude === 'number' &&
    typeof point.longitude === 'number' &&
    Math.abs(point.latitude) <= 90 &&
    Math.abs(point.longitude) <= 180
  )
    return { latitude: point.latitude, longitude: point.longitude }
}

export function incidentPoint(incident: Incident) {
  return incident.location_source === 'UNAVAILABLE'
    ? undefined
    : coordinatePair(incident)
}

export function confirmedIncident(incident: Incident) {
  return (
    !!incidentPoint(incident) &&
    (incident.location_source === undefined ||
      ((incident.location_source === 'GPS' ||
        incident.location_source === 'MANUAL') &&
        typeof incident.recorded_at === 'string' &&
        Number.isFinite(Date.parse(incident.recorded_at))))
  )
}

export function adaptInvitation(wire: InvitationWire): Invitation {
  const approximate = coordinatePair(wire.location)
  if (
    !approximate ||
    !Number.isFinite(wire.location.radius_m) ||
    wire.location.radius_m < 1
  )
    throw Error('Invalid approximate location')
  if (
    ![
      'INVITED',
      'ACCEPTED',
      'DECLINED',
      'ON_MY_WAY',
      'ON_SCENE',
      'NEED_MORE_HELP',
      'COMPLETED',
      'CANCELLED',
    ].includes(wire.status)
  )
    throw Error('Invalid invitation status')
  const showExact = [
    'ACCEPTED',
    'ON_MY_WAY',
    'ON_SCENE',
    'NEED_MORE_HELP',
  ].includes(wire.status)
  return {
    id: resourceId(wire.response_id),
    incident_id: resourceId(wire.incident_id),
    status: wire.status,
    assigned_role: wire.assigned_role ?? undefined,
    urgency_level: wire.urgency_level,
    approximate: { ...approximate, radius_m: wire.location.radius_m },
    incident_location: showExact
      ? coordinatePair(wire.exact_location)
      : undefined,
  }
}

export function alertDelivery(alert: Pick<AlertRecord, 'status' | 'channel'>) {
  if (alert.status === 'FAILED') return 'Failed'
  if (alert.status === 'PENDING') return 'Pending'
  if (alert.status === 'SIMULATED' || alert.channel === 'MOCK_SMS')
    return 'Simulated · no message sent'
  if (alert.status === 'SENT' && alert.channel === 'IN_APP')
    return 'In-app notification'
  return 'Delivery unverified'
}
