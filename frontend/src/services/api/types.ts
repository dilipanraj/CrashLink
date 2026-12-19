/**
 * CrashLink V3 API Types
 * Strictly aligned with docs/API_CONTRACT.md
 * NOTE: Fields not fully specified in contract are marked with [BLOCKER: Unspecified in contract].
 */

export type UserRole = 'VICTIM' | 'RESPONDER' | 'AMBULANCE_DRIVER' | 'HOSPITAL_STAFF' | 'ADMIN';

export interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data: T;
  error_code?: string;
}

export interface PaginatedApiResponse<T> {
  success: boolean;
  message?: string;
  data: {
    items: T[];
    total: number;
    limit: number;
    offset: number;
  };
  error_code?: string;
}

export interface ApiErrorResponse {
  success: false;
  message: string;
  error_code: string;
}

// /users/me
export interface UserProfile {
  id: string;
  email: string;
  role: UserRole;
  full_name: string; // [BLOCKER: Exact field name optional in contract, assumed full_name]
  phone_number?: string; // [BLOCKER: Unspecified in contract]
  created_at: string;
}

// /contacts
export interface EmergencyContact {
  id: string;
  user_id: string;
  name: string;
  phone: string;
  relationship?: string; // [BLOCKER: Unspecified in contract]
}

// /incidents
export type IncidentType = 'ROAD_ACCIDENT' | 'MEDICAL_EMERGENCY' | 'FIRE' | 'CRIME' | string;
export type IncidentSource = 'SIMULATED_CRASH' | 'MANUAL_SOS' | 'AUTOMATED_IOT' | string;
export type IncidentStatus = 'POSSIBLE_CRASH' | 'ACTIVE' | 'CONFIRMED' | 'CANCELLED' | 'RESOLVED' | string;
export type SeverityLevel = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export interface IncidentTimelineStep {
  time_label: string; // e.g. "T+0s"
  title: string;      // e.g. "Impact Detected by Sensor (simulated)"
  description?: string;
  status: 'COMPLETED' | 'IN_PROGRESS' | 'PENDING';
}

export interface SeverityMultipliers {
  base_impact_score: number;       // 0-100
  highway_speed_corridor: boolean;
  night_hours: boolean;
  multiplier: number;              // e.g. 1.2x
}

export interface VictimProfileProtection {
  name: string;
  blood_group: string;
  emergency_contact: string;
  protection_badge_text: string;   // e.g. "Good Samaritan Law Protected - Sec 134A MV Act / TN Safe Corridor"
}

export interface Incident {
  id: string;
  incident_code: string;           // e.g. INC-1251
  incident_type: IncidentType;
  source: IncidentSource;
  status: IncidentStatus;
  latitude: number;
  longitude: number;
  gps_accuracy?: number;
  description?: string;
  reported_victim_count?: number;
  demo_mode?: boolean;
  created_at: string;
  updated_at?: string; // [BLOCKER: Unspecified in contract]

  // Mock-only / derived view fields (clearly marked per instruction)
  location_name?: string;          // [BLOCKER: Unspecified in contract - mock/view field]
  severity_score?: number;         // [BLOCKER: Unspecified in contract - mock/view field, 0-100]
  severity_level?: SeverityLevel;  // [BLOCKER: Unspecified in contract - mock/view field]
  relative_time?: string;          // [BLOCKER: Unspecified in contract - mock/view field]
  false_positive_filter?: string | { status: string; confidence: number }; // [BLOCKER: Unspecified in contract - mock/view field]
  severity_multipliers?: SeverityMultipliers; // [BLOCKER: Unspecified in contract - mock/view field]
  victim_profile?: VictimProfileProtection;   // [BLOCKER: Unspecified in contract - mock/view field]
  timeline_steps?: IncidentTimelineStep[];    // [BLOCKER: Unspecified in contract - mock/view field]
}

export interface IncidentLocationUpdatePayload {
  latitude: number;
  longitude: number;
  accuracy: number;
}

// /incidents/{id}/timeline
export type TimelineEventType =
  | 'INCIDENT_CREATED'
  | 'INCIDENT_CONFIRMED'
  | 'INCIDENT_CANCELLED'
  | 'INCIDENT_RESOLVED'
  | 'VICTIM_LOCATION_UPDATED'
  | 'AI_ASSESSMENT_COMPLETED'
  | 'RESPONDER_INVITED'
  | 'RESPONDER_ACCEPTED'
  | 'RESPONDER_ON_SCENE'
  | 'RESPONDER_ESCALATED'
  | 'AMBULANCE_DISPATCHED'
  | 'AMBULANCE_ACCEPTED'
  | 'AMBULANCE_LOCATION_UPDATED'
  | 'AMBULANCE_STATUS_UPDATED'
  | 'HOSPITAL_PREALERT_CREATED'
  | 'HOSPITAL_ACCEPTED'
  | 'HOSPITAL_REJECTED'
  | 'PATIENT_ARRIVED'
  | string;

export interface TimelineEvent {
  id: string;
  incident_id: string;
  event: TimelineEventType;
  timestamp: string;
  data?: Record<string, unknown>;
}

export interface AIAssessment {
  incident_id: string;
  severity: string;
  recommended_action: string;
  confidence_score: number;
  summary: string;
  created_at: string;
}

// Responders & Invitations (/responders/me, /responder-responses/{id}/...)
export type ResponderResponseStatus = 'INVITED' | 'ACCEPTED' | 'DECLINED' | 'ON_SCENE' | 'ESCALATED' | string;

export interface ResponderProfile {
  id: string;
  user_id: string;
  is_available: boolean;
  latitude?: number;
  longitude?: number;
  specialization?: string; // [BLOCKER: Unspecified in contract]
}

export interface ResponderInvitation {
  id: string; // responder-response id
  incident_id: string;
  responder_id: string;
  status: ResponderResponseStatus;
  incident?: Incident; // [BLOCKER: Unspecified in contract whether nested]
}

export interface ResponderAcceptPayload {
  safety_checklist_confirmed: boolean;
}

// Ambulances & Dispatches (/ambulances/..., /dispatches/...)
export type DispatchStatus = 'PENDING' | 'EN_ROUTE' | 'ON_SCENE' | 'COMPLETED' | 'CANCELLED' | string;

export interface Ambulance {
  id: string;
  vehicle_number: string;
  status: string;
  latitude?: number;
  longitude?: number;
}

export interface AmbulanceDispatch {
  id: string;
  incident_id: string;
  ambulance_id: string;
  status: DispatchStatus;
  created_at: string;
}

export interface AmbulanceDispatchCreatePayload {
  incident_id: string;
  ambulance_id: string;
}

// Hospitals & Pre-alerts (/hospitals/..., /hospital-prealerts/...)
export type PreAlertStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'ARRIVED' | string;

export interface Hospital {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  available_capacity: number; // [BLOCKER: Unspecified in contract]
}

export interface HospitalPreAlert {
  id: string;
  incident_id: string;
  hospital_id: string;
  status: PreAlertStatus;
  created_at: string;
}

export interface HospitalPreAlertCreatePayload {
  incident_id: string;
  hospital_id: string;
}

// Analytics
export interface AnalyticsHotspot {
  latitude: number;
  longitude: number;
  weight: number;
}

export interface AnalyticsSummaryData {
  dataset: string;
  points?: AnalyticsHotspot[];
  total_incidents?: number; // [BLOCKER: Unspecified in contract]
  average_response_time_minutes?: number; // [BLOCKER: Unspecified in contract]
}
