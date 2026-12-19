export interface TimelineStep {
  time: string
  label: string
}

export interface AiAdvisory {
  status: 'COMPLETED' | 'FALLBACK' | 'FAILED'
  urgency_level: 'UNKNOWN' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
  incident_summary: string
  suggested_capabilities: string[]
  uncertainty_notes: string
  translated_summary?: {
    en?: string
    ta?: string
    hi?: string
  }
}

export interface IncidentDetail {
  timeline: TimelineStep[]
  filter_status: 'PASS' | 'FAIL'
  filter_note: string
  base_impact: number
  base_note: string
  corridor_bonus: number
  night_bonus: number
  victim_name: string
  blood_group: string
  emergency_contact: string
  source?: 'MANUAL_SOS' | 'SIMULATED_CRASH' | 'WITNESS_REPORT'
  created_at?: string
  confirmed_at?: string
  resolved_at?: string
  response_time_minutes?: number | null
  resolution_duration_minutes?: number | null
  ai_advisory?: AiAdvisory
}

export interface DashboardIncident extends IncidentDetail {
  id: string
  incident_code: string
  location_name: string
  latitude: number
  longitude: number
  severity_score: number
  severity_level: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW'
  status: 'ACTIVE' | 'RESOLVED' | 'POSSIBLE_CRASH' | 'CANCELLED'
  time_label: string
}

export const defaultTimeline: TimelineStep[] = [
  { time: 'T+0s', label: 'Impact Detected by Sensor (simulated)' },
  { time: 'T+12s', label: 'Automated SMS / Push Dispatched (mock)' },
  { time: 'T+25s', label: 'Bystander Beacon (1km Radius Broadcast)' },
  { time: 'T+40s', label: 'Volunteer Acknowledged & En Route' },
  { time: 'T+60s', label: 'Trauma Hospital Pre-Alert Sent' },
  { time: 'T+120s', label: 'Ambulance Dispatched (ETA 5 min)' },
]

const defaultAiAdvisory: AiAdvisory = {
  status: 'COMPLETED',
  urgency_level: 'HIGH',
  incident_summary: 'Reported collision; assessment requested (advisory only).',
  suggested_capabilities: [
    'EMERGENCY_DEPARTMENT',
    'TRAUMA_CARE',
    'CT_SCAN',
  ],
  uncertainty_notes: 'Report not independently verified. Demo advisory only.',
  translated_summary: {
    en: 'Reported road collision; emergency evaluation advised.',
    ta: 'சாலை விபத்து தெரிவிக்கப்பட்டுள்ளது; அவசர பரிசோதனை பரிந்துரைக்கப்படுகிறது.',
    hi: 'सड़क दुर्घटना की सूचना; आपातकालीन मूल्यांकन की सलाह दी जाती है।',
  },
}

export const mockDashboardIncidents: DashboardIncident[] = [
  {
    id: 'inc-1251',
    incident_code: 'INC-1251',
    location_name: 'Mount Road, T. Nagar Junction, Chennai',
    latitude: 13.0418,
    longitude: 80.2341,
    severity_score: 95,
    severity_level: 'CRITICAL',
    status: 'ACTIVE',
    time_label: 'Just now',
    source: 'SIMULATED_CRASH',
    created_at: '2026-12-19T14:00:00.000Z',
    confirmed_at: '2026-12-19T14:00:15.000Z',
    resolved_at: null as unknown as string | undefined,
    response_time_minutes: 5.2,
    resolution_duration_minutes: null,
    timeline: defaultTimeline,
    filter_status: 'PASS',
    filter_note:
      'Passed phone drop & pothole secondary collision guards (simulated).',
    base_impact: 68,
    base_note: 'Extreme deceleration (simulated)',
    corridor_bonus: 17,
    night_bonus: 10,
    victim_name: 'Taniya Sharma',
    blood_group: 'O+',
    emergency_contact: '+91 98765 43210 (Spouse)',
    ai_advisory: defaultAiAdvisory,
  },
  {
    id: 'inc-1182',
    incident_code: 'INC-1182',
    location_name: 'Mount Road, T. Nagar Junction, Chennai',
    latitude: 13.0489,
    longitude: 80.2435,
    severity_score: 95,
    severity_level: 'CRITICAL',
    status: 'ACTIVE',
    time_label: 'Just now',
    source: 'SIMULATED_CRASH',
    created_at: '2026-12-19T13:55:00.000Z',
    confirmed_at: '2026-12-19T13:55:15.000Z',
    response_time_minutes: 6.1,
    resolution_duration_minutes: null,
    timeline: defaultTimeline,
    filter_status: 'PASS',
    filter_note:
      'Passed phone drop & pothole secondary collision guards (simulated).',
    base_impact: 68,
    base_note: 'Extreme deceleration (simulated)',
    corridor_bonus: 17,
    night_bonus: 10,
    victim_name: 'Demo Victim B',
    blood_group: 'A+',
    emergency_contact: '+91 90000 11122 (Family)',
    ai_advisory: defaultAiAdvisory,
  },
  {
    id: 'inc-1380',
    incident_code: 'INC-1380',
    location_name: 'Mount Road, T. Nagar Junction, Chennai',
    latitude: 13.0335,
    longitude: 80.2512,
    severity_score: 95,
    severity_level: 'CRITICAL',
    status: 'ACTIVE',
    time_label: 'Just now',
    source: 'WITNESS_REPORT',
    created_at: '2026-12-19T13:45:00.000Z',
    confirmed_at: '2026-12-19T13:45:05.000Z',
    response_time_minutes: 4.8,
    resolution_duration_minutes: null,
    timeline: defaultTimeline,
    filter_status: 'PASS',
    filter_note: 'Witness report received; demo verification pass.',
    base_impact: 68,
    base_note: 'Observed collision (demo)',
    corridor_bonus: 17,
    night_bonus: 10,
    victim_name: 'Demo Victim C',
    blood_group: 'B+',
    emergency_contact: '+91 90000 33344 (Parent)',
    ai_advisory: {
      ...defaultAiAdvisory,
      status: 'FALLBACK',
      uncertainty_notes:
        'AI service unavailable; deterministic fallback summary shown.',
    },
  },
  {
    id: 'inc-1042',
    incident_code: 'INC-1042',
    location_name: 'Anna Salai, near Guindy, Chennai',
    latitude: 13.0067,
    longitude: 80.2206,
    severity_score: 92,
    severity_level: 'CRITICAL',
    status: 'RESOLVED',
    time_label: '18 min ago',
    source: 'MANUAL_SOS',
    created_at: '2026-12-18T10:20:00.000Z',
    confirmed_at: '2026-12-18T10:20:00.000Z',
    resolved_at: '2026-12-18T10:52:00.000Z',
    response_time_minutes: 5.5,
    resolution_duration_minutes: 32,
    timeline: defaultTimeline,
    filter_status: 'PASS',
    filter_note:
      'Passed phone drop & pothole secondary collision guards (simulated).',
    base_impact: 65,
    base_note: 'Extreme deceleration (simulated)',
    corridor_bonus: 17,
    night_bonus: 10,
    victim_name: 'Demo Victim D',
    blood_group: 'AB+',
    emergency_contact: '+91 90000 55566 (Spouse)',
    ai_advisory: defaultAiAdvisory,
  },
  {
    id: 'inc-1039',
    incident_code: 'INC-1039',
    location_name: 'OMR, Sholinganallur, Chennai',
    latitude: 12.901,
    longitude: 80.2279,
    severity_score: 78,
    severity_level: 'HIGH',
    status: 'RESOLVED',
    time_label: '6 min ago',
    source: 'WITNESS_REPORT',
    created_at: '2026-12-17T21:10:00.000Z',
    confirmed_at: '2026-12-17T21:10:05.000Z',
    resolved_at: '2026-12-17T21:34:05.000Z',
    response_time_minutes: 7.4,
    resolution_duration_minutes: 24,
    timeline: defaultTimeline,
    filter_status: 'PASS',
    filter_note:
      'Passed phone drop & pothole secondary collision guards (simulated).',
    base_impact: 55,
    base_note: 'Moderate deceleration (simulated)',
    corridor_bonus: 15,
    night_bonus: 8,
    victim_name: 'Demo Victim E',
    blood_group: 'O-',
    emergency_contact: '+91 90000 77788 (Friend)',
    ai_advisory: defaultAiAdvisory,
  },
]

export const aggregatedHotspotPoints = [
  { latitude: 13.0418, longitude: 80.2341, weight: 24 },
  { latitude: 13.0067, longitude: 80.2206, weight: 19 },
  { latitude: 12.901, longitude: 80.2279, weight: 17 },
  { latitude: 13.0827, longitude: 80.2707, weight: 14 },
  { latitude: 12.9784, longitude: 80.2206, weight: 11 },
]