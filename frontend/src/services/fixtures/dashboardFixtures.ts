export interface TimelineStep {
  time: string
  label: string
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
    timeline: defaultTimeline,
    filter_status: 'PASS',
    filter_note: 'Passed phone drop & pothole secondary collision guards (simulated).',
    base_impact: 68,
    base_note: 'Extreme deceleration (simulated)',
    corridor_bonus: 17,
    night_bonus: 10,
    victim_name: 'Taniya Sharma',
    blood_group: 'O+',
    emergency_contact: '+91 98765 43210 (Spouse)',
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
    timeline: defaultTimeline,
    filter_status: 'PASS',
    filter_note: 'Passed phone drop & pothole secondary collision guards (simulated).',
    base_impact: 68,
    base_note: 'Extreme deceleration (simulated)',
    corridor_bonus: 17,
    night_bonus: 10,
    victim_name: 'Demo Victim B',
    blood_group: 'A+',
    emergency_contact: '+91 90000 11122 (Family)',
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
    timeline: defaultTimeline,
    filter_status: 'PASS',
    filter_note: 'Passed phone drop & pothole secondary collision guards (simulated).',
    base_impact: 68,
    base_note: 'Extreme deceleration (simulated)',
    corridor_bonus: 17,
    night_bonus: 10,
    victim_name: 'Demo Victim C',
    blood_group: 'B+',
    emergency_contact: '+91 90000 33344 (Parent)',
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
    time_label: 'Just now',
    timeline: defaultTimeline,
    filter_status: 'PASS',
    filter_note: 'Passed phone drop & pothole secondary collision guards (simulated).',
    base_impact: 65,
    base_note: 'Extreme deceleration (simulated)',
    corridor_bonus: 17,
    night_bonus: 10,
    victim_name: 'Demo Victim D',
    blood_group: 'AB+',
    emergency_contact: '+91 90000 55566 (Spouse)',
  },
  {
    id: 'inc-1039',
    incident_code: 'INC-1039',
    location_name: 'OMR, Sholinganallur, Chennai',
    latitude: 12.901,
    longitude: 80.2279,
    severity_score: 78,
    severity_level: 'HIGH',
    status: 'ACTIVE',
    time_label: '6 min ago',
    timeline: defaultTimeline,
    filter_status: 'PASS',
    filter_note: 'Passed phone drop & pothole secondary collision guards (simulated).',
    base_impact: 55,
    base_note: 'Moderate deceleration (simulated)',
    corridor_bonus: 15,
    night_bonus: 8,
    victim_name: 'Demo Victim E',
    blood_group: 'O-',
    emergency_contact: '+91 90000 77788 (Friend)',
  },
]