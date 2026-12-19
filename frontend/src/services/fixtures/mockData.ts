import type {
  UserProfile,
  Incident,
  TimelineEvent,
  ResponderInvitation,
  AmbulanceDispatch,
  HospitalPreAlert,
  Hospital,
  Ambulance,
  EmergencyContact,
} from '../api/types';

export const mockUsers: Record<string, UserProfile> = {
  victim: {
    id: 'user-victim-1',
    email: 'victim@crashlink.demo',
    role: 'VICTIM',
    full_name: 'Priya Sharma',
    phone_number: '+919876543210',
    created_at: '2026-12-01T00:00:00Z',
  },
  responder: {
    id: 'user-responder-1',
    email: 'responder@crashlink.demo',
    role: 'RESPONDER',
    full_name: 'Arun Kumar',
    phone_number: '+919876543211',
    created_at: '2026-12-01T00:00:00Z',
  },
  ambulance_driver: {
    id: 'user-ambulance-1',
    email: 'ambulance@crashlink.demo',
    role: 'AMBULANCE_DRIVER',
    full_name: 'Selvam Murugan',
    phone_number: '+919876543212',
    created_at: '2026-12-01T00:00:00Z',
  },
  hospital_staff: {
    id: 'user-hospital-1',
    email: 'hospital@crashlink.demo',
    role: 'HOSPITAL_STAFF',
    full_name: 'Dr. Meenakshi Sundaram',
    phone_number: '+919876543213',
    created_at: '2026-12-01T00:00:00Z',
  },
  admin: {
    id: 'user-admin-1',
    email: 'admin@crashlink.demo',
    role: 'ADMIN',
    full_name: 'Super Admin',
    phone_number: '+919876543214',
    created_at: '2026-12-01T00:00:00Z',
  },
  judge: {
    id: 'user-judge-1',
    email: 'taniya.sharma@crashlink.demo',
    role: 'ADMIN',
    full_name: 'Taniya Sharma — Judge / Bystander',
    phone_number: '+919876543299',
    created_at: '2026-12-01T00:00:00Z',
  },
};

export const mockEmergencyContacts: EmergencyContact[] = [
  {
    id: 'contact-1',
    user_id: 'user-victim-1',
    name: 'Rajesh Sharma',
    phone: '+919876543299',
    relationship: 'Spouse',
  },
];

const standardTimelineSteps = [
  { time_label: 'T+0s', title: 'Impact Detected by Sensor (simulated)', description: 'High-g deceleration sensor trigger on mobile accelerometer', status: 'COMPLETED' as const },
  { time_label: 'T+12s', title: 'Automated SMS / Push Dispatched', description: 'Immediate alert broadcasted to emergency contacts', status: 'COMPLETED' as const },
  { time_label: 'T+25s', title: 'Bystander Beacon (1km Radius Broadcast)', description: 'Nearby registered Good Samaritans alerted', status: 'COMPLETED' as const },
  { time_label: 'T+40s', title: 'Volunteer Acknowledged & En Route', description: 'Arun Kumar accepted and heading to location', status: 'COMPLETED' as const },
  { time_label: 'T+60s', title: 'Trauma Hospital Pre-Alert Sent', description: 'Apollo Emergency Care notified of incoming trauma case', status: 'COMPLETED' as const },
  { time_label: 'T+120s', title: 'Ambulance Dispatched (ETA 5 min)', description: 'TN-01-AB-1080 dispatched from Royapettah station', status: 'COMPLETED' as const },
];

export const mockIncidents: Incident[] = [
  {
    id: 'incident-uuid-001',
    incident_code: 'INC-1251',
    incident_type: 'ROAD_ACCIDENT',
    source: 'SIMULATED_CRASH',
    status: 'ACTIVE',
    latitude: 13.0418,
    longitude: 80.2341,
    gps_accuracy: 10,
    description: 'Multi-vehicle collision near traffic junction with severe impact indication.',
    reported_victim_count: 2,
    demo_mode: true,
    created_at: '2026-12-19T10:00:00Z',
    location_name: 'Mount Road, T. Nagar Junction, Chennai',
    severity_score: 88,
    severity_level: 'CRITICAL',
    relative_time: '2 mins ago',
    false_positive_filter: 'PASS',
    severity_multipliers: {
      base_impact_score: 75,
      highway_speed_corridor: true,
      night_hours: false,
      multiplier: 1.25,
    },
    victim_profile: {
      name: 'Priya Sharma',
      blood_group: 'O+ve',
      emergency_contact: 'Rajesh Sharma (+91 98765 43299)',
      protection_badge_text: 'Good Samaritan Law Protected - Sec 134A MV Act / TN Safe Corridor',
    },
    timeline_steps: standardTimelineSteps,
  },
  {
    id: 'incident-uuid-002',
    incident_code: 'INC-1248',
    incident_type: 'ROAD_ACCIDENT',
    source: 'MANUAL_SOS',
    status: 'ACTIVE',
    latitude: 13.0827,
    longitude: 80.2707,
    gps_accuracy: 15,
    description: 'Two-wheeler skid during peak traffic.',
    reported_victim_count: 1,
    demo_mode: true,
    created_at: '2026-12-19T09:45:00Z',
    location_name: 'Marina Beach Service Road, Chennai',
    severity_score: 52,
    severity_level: 'MEDIUM',
    relative_time: '18 mins ago',
    false_positive_filter: 'PASS',
    severity_multipliers: {
      base_impact_score: 45,
      highway_speed_corridor: false,
      night_hours: false,
      multiplier: 1.1,
    },
    victim_profile: {
      name: 'Karthik Raja',
      blood_group: 'B+ve',
      emergency_contact: 'Divya Raja (+91 98765 43288)',
      protection_badge_text: 'Good Samaritan Law Protected - Sec 134A MV Act / TN Safe Corridor',
    },
    timeline_steps: [
      { time_label: 'T+0s', title: 'Manual SOS Triggered', description: 'Emergency button pressed by victim', status: 'COMPLETED' },
      { time_label: 'T+30s', title: 'Ambulance Dispatched (ETA 7 min)', description: 'Dispatch unit assigned', status: 'COMPLETED' },
      { time_label: 'T+90s', title: 'Responder En Route', description: 'Volunteer en route', status: 'COMPLETED' },
    ],
  },
  {
    id: 'incident-uuid-003',
    incident_code: 'INC-1239',
    incident_type: 'ROAD_ACCIDENT',
    source: 'AUTOMATED_IOT',
    status: 'RESOLVED',
    latitude: 13.0067,
    longitude: 80.2206,
    gps_accuracy: 8,
    description: 'Minor fender bender handled successfully.',
    reported_victim_count: 1,
    demo_mode: true,
    created_at: '2026-12-19T08:30:00Z',
    location_name: 'Guindy Industrial Estate, Chennai',
    severity_score: 25,
    severity_level: 'LOW',
    relative_time: '1 hour ago',
    false_positive_filter: 'PASS',
    severity_multipliers: {
      base_impact_score: 20,
      highway_speed_corridor: false,
      night_hours: false,
      multiplier: 1.0,
    },
    victim_profile: {
      name: 'Senthil Nathan',
      blood_group: 'A+ve',
      emergency_contact: 'Anitha Senthil (+91 98765 43277)',
      protection_badge_text: 'Good Samaritan Law Protected - Sec 134A MV Act / TN Safe Corridor',
    },
    timeline_steps: [
      { time_label: 'T+0s', title: 'Impact Detected by Sensor', description: 'Automated IoT sensor trigger', status: 'COMPLETED' },
      { time_label: 'T+60s', title: 'Incident Resolved on Scene', description: 'No ambulance required; minor incident cleared', status: 'COMPLETED' },
    ],
  },
];

export const mockActiveIncident: Incident = mockIncidents[0];

export const mockTimelineEvents: TimelineEvent[] = [
  {
    id: 'event-1',
    incident_id: 'incident-uuid-001',
    event: 'INCIDENT_CREATED',
    timestamp: '2026-12-19T10:00:00Z',
    data: { source: 'SIMULATED_CRASH' },
  },
  {
    id: 'event-2',
    incident_id: 'incident-uuid-001',
    event: 'INCIDENT_CONFIRMED',
    timestamp: '2026-12-19T10:00:15Z',
    data: { confirmed_by: 'victim' },
  },
  {
    id: 'event-3',
    incident_id: 'incident-uuid-001',
    event: 'RESPONDER_INVITED',
    timestamp: '2026-12-19T10:00:16Z',
    data: { responder_id: 'user-responder-1' },
  },
  {
    id: 'event-4',
    incident_id: 'incident-uuid-001',
    event: 'AMBULANCE_DISPATCHED',
    timestamp: '2026-12-19T10:00:20Z',
    data: { ambulance_id: 'amb-001' },
  },
];

export const mockResponderInvitations: ResponderInvitation[] = [
  {
    id: 'resp-response-1',
    incident_id: 'incident-uuid-001',
    responder_id: 'user-responder-1',
    status: 'INVITED',
    incident: mockActiveIncident,
  },
];

export const mockAmbulances: Ambulance[] = [
  {
    id: 'amb-001',
    vehicle_number: 'TN-01-AB-1080',
    status: 'AVAILABLE',
    latitude: 13.02,
    longitude: 80.19,
  },
];

export const mockAmbulanceDispatches: AmbulanceDispatch[] = [
  {
    id: 'dispatch-uuid-1',
    incident_id: 'incident-uuid-001',
    ambulance_id: 'amb-001',
    status: 'EN_ROUTE',
    created_at: '2026-12-19T10:00:20Z',
  },
];

export const mockHospitals: Hospital[] = [
  {
    id: 'hosp-001',
    name: 'Apollo Emergency Care Chennai',
    address: 'Greams Road, Chennai',
    latitude: 13.06,
    longitude: 80.25,
    available_capacity: 12,
  },
];

export const mockHospitalPreAlerts: HospitalPreAlert[] = [
  {
    id: 'prealert-uuid-1',
    incident_id: 'incident-uuid-001',
    hospital_id: 'hosp-001',
    status: 'PENDING',
    created_at: '2026-12-19T10:00:25Z',
  },
];
