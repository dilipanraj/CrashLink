export const homes = {
  VICTIM: '/victim',
  RESPONDER: '/responder',
  AMBULANCE_DRIVER: '/ambulance',
  HOSPITAL_STAFF: '/hospital',
  ADMIN: '/admin',
} as const
export type Role = keyof typeof homes
export type Language = 'en' | 'ta' | 'hi'
export interface Profile {
  id: string
  role: Role
  full_name: string
  email: string
  phone?: string
  preferred_language: Language
  is_active: boolean
}
export interface Contact {
  id: string
  name: string
  phone: string
  relationship: string
  is_primary: boolean
}
export interface Device {
  id: string
  device_name: string
  platform: string
  last_seen_at: string
}
export type Point = { latitude: number; longitude: number }
export type Location = Point & {
  accuracy: number
  location_updated_at?: string
}
export type Severity = 'UNKNOWN' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
export type Source = 'MANUAL_SOS' | 'SIMULATED_CRASH' | 'WITNESS_REPORT'
export type IncidentType =
  'ROAD_ACCIDENT' | 'MEDICAL_EMERGENCY' | 'OTHER_EMERGENCY'
export type Status = 'POSSIBLE_CRASH' | 'ACTIVE' | 'CANCELLED' | 'RESOLVED'
export type ConfirmedFix = Point & {
  location_source: 'GPS' | 'MANUAL'
  recorded_at: string
  accuracy?: number
}
type IncidentLocationInput =
  | (Point & {
      location_source?: 'GPS' | 'MANUAL'
      recorded_at?: string
      gps_accuracy?: number
    })
  | {
      location_source: 'UNAVAILABLE'
      latitude?: null
      longitude?: null
      recorded_at?: null
      gps_accuracy?: null
    }
export type IncidentInput = IncidentLocationInput & {
  incident_type: IncidentType
  source: Source
  demo_mode: true
  idempotency_key: string
  description?: string
  reported_victim_count?: number
}
export interface Incident {
  latitude: number | null
  longitude: number | null
  location_source?: 'GPS' | 'MANUAL' | 'LEGACY' | 'UNAVAILABLE'
  recorded_at?: string | null
  gps_accuracy?: number | null
  id: string
  dispatch_id?: string
  incident_code: string
  status: Status
  source: Source
  severity_level?: Severity
  incident_type: IncidentType
  location_name?: string
  created_at: string
  demo_mode: boolean
  is_synthetic: boolean
}
export interface Timeline {
  id: string
  metadata?: { dispatch_id?: string }
  event_type: string
  message: string
  created_at: string
}
export type ResponderStatus =
  | 'INVITED'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'ON_MY_WAY'
  | 'ON_SCENE'
  | 'NEED_MORE_HELP'
  | 'COMPLETED'
  | 'CANCELLED'
export interface Invitation {
  id: string
  incident_id: string
  status: ResponderStatus
  incident_location?: Point
  assigned_role?: string
  approximate?: Point & { radius_m: number }
  urgency_level: Severity
}
export interface InvitationWire {
  response_id: string
  incident_id: string
  incident_type: IncidentType
  urgency_level: Severity
  status: ResponderStatus
  assigned_role:
    'SCENE_SAFETY' | 'TRAINED_FIRST_AID_SUPPORT' | 'EMS_COORDINATION' | null
  location: Point & { radius_m: number }
  exact_location?: Point | null
}
export interface AlertRecord {
  id: string
  incident_id: string
  channel: 'IN_APP' | 'MOCK_SMS' | 'TWILIO_TEST'
  message: string
  status: 'PENDING' | 'SENT' | 'FAILED' | 'SIMULATED'
  created_at: string
}
export type AmbulanceStatus = 'AVAILABLE' | 'RESERVED' | 'BUSY' | 'OFFLINE'
export interface Unit {
  id: string
  vehicle_number: string
  ambulance_type: 'BASIC' | 'ADVANCED' | 'DEMO'
  stale: boolean
  location_updated_at?: string
  status: AmbulanceStatus
}
export type DispatchStatus =
  | 'REQUESTED'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'EN_ROUTE'
  | 'ON_SCENE'
  | 'PATIENT_PICKED_UP'
  | 'TRANSPORTING'
  | 'COMPLETED'
  | 'CANCELLED'
export interface Dispatch {
  id: string
  incident_id: string
  ambulance_id: string
  status: DispatchStatus
  estimated_arrival_minutes?: number
  stale?: boolean
  location_updated_at?: string
  ambulance_location?: Point
  incident_location?: Point
  destination?: Point & { name: string }
  estimated_distance_km?: number
}
export interface Availability {
  emergency_beds_available: number
  icu_beds_available: number
  trauma_team_available: boolean
  ct_scan_available: boolean
  blood_bank_available: boolean
  accepting_patients: boolean
}
export interface Hospital {
  id: string
  name: string
  availability: Availability & { updated_at?: string }
}
export type HospitalStatus =
  'PENDING' | 'ACCEPTED' | 'REJECTED' | 'PATIENT_ARRIVED' | 'CANCELLED'
export interface Prealert {
  id: string
  incident_id: string
  status: HospitalStatus
  emergency_summary: string
}
export type Capability =
  | 'EMERGENCY_DEPARTMENT'
  | 'TRAUMA_CARE'
  | 'CT_SCAN'
  | 'BLOOD_BANK'
  | 'ICU'
  | 'SURGERY'
export interface AIAssessment {
  id: string
  incident_id: string
  model_name: string
  urgency_level: Severity
  incident_summary: string
  suggested_capabilities: Capability[]
  uncertainty_notes: string
  translated_summary: Record<Language, string> | null
  status: 'COMPLETED' | 'FALLBACK' | 'FAILED'
  created_at: string
}
export type Dataset = 'SYNTHETIC_DEMO' | 'LIVE_DEMO' | 'ALL_DEMO'
export type Filters = {
  dataset: Dataset
  start_at?: string
  end_at?: string
  severity?: Severity
  source?: Source
  incident_type?: IncidentType
  status?: Status
}
export type Page<T> = {
  items: T[]
  limit: number
  offset: number
  total: number
}
type Label = { dataset: Dataset; disclosure: string; timezone: string }
type Duration = {
  mean: number | null
  min: number | null
  max: number | null
  sample_size: number
}
export type Metrics = {
  summary: Label & {
    total: number
    active: number
    resolved: number
    by_severity: Record<string, number>
    by_source: Record<string, number>
    by_type: Record<string, number>
  }
  hotspots: Label & {
    points: (Point & {
      weight: number
      count: number
      by_severity: Record<string, number>
    })[]
    total: number
    limit: number
    offset: number
    grid_degrees: number
  }
  hourly: Label & Page<{ hour: number; count: number }>
  daily: Label & Page<{ day: string; count: number }>
  locations: Label & Page<{ location: string; count: number }>
  'response-times': Label & {
    unit: 'seconds'
    dispatches: number
    response: Duration
    resolution: Duration
  }
}
