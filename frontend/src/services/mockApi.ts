/**
 * Mock API Service implementing CrashLink V3 API contract.
 * Used when VITE_DEMO_MODE=true or as fallback adapter.
 */
import {
  mockUsers,
  mockIncidents,
  mockActiveIncident,
  mockTimelineEvents,
  mockEmergencyContacts,
  mockResponderInvitations,
  mockAmbulances,
  mockAmbulanceDispatches,
  mockHospitals,
  mockHospitalPreAlerts,
} from './fixtures/mockData';
import type {
  Incident,
  TimelineEvent,
  ResponderInvitation,
  AmbulanceDispatch,
  HospitalPreAlert,
  EmergencyContact,
  UserProfile,
} from './api/types';

// In-memory mutable state seeded from fixtures
let currentRole: string = localStorage.getItem('demo_role') || 'victim';

let activeIncident: Incident = { ...mockActiveIncident };
const incidentsList: Incident[] = [...mockIncidents];
const timelineEvents: TimelineEvent[] = [...mockTimelineEvents];
let emergencyContacts: EmergencyContact[] = [...mockEmergencyContacts];
const responderInvitations: ResponderInvitation[] = [...mockResponderInvitations];
const ambulanceDispatches: AmbulanceDispatch[] = [...mockAmbulanceDispatches];
const hospitalPreAlerts: HospitalPreAlert[] = [...mockHospitalPreAlerts];

export const setDemoRole = (role: string) => {
  currentRole = role;
  localStorage.setItem('demo_role', role);
};

export const getDemoRole = (): string => currentRole;

export const mockApi = {
  // Health
  async getHealth() {
    return { success: true, message: 'Service healthy', data: { status: 'UP', database: 'CONNECTED' } };
  },

  // Users
  async getUsersMe() {
    const user = mockUsers[currentRole] || mockUsers.victim;
    return { success: true, data: user };
  },

  async updateUsersMe(data: Partial<UserProfile>) {
    const user = mockUsers[currentRole] || mockUsers.victim;
    Object.assign(user, data);
    return { success: true, message: 'Profile updated', data: user };
  },

  // Contacts
  async getContacts() {
    return { success: true, data: { items: emergencyContacts, total: emergencyContacts.length, limit: 20, offset: 0 } };
  },

  async createContact(data: Omit<EmergencyContact, 'id' | 'user_id'>) {
    const newContact: EmergencyContact = {
      id: `contact-${Date.now()}`,
      user_id: mockUsers[currentRole]?.id || 'user-victim-1',
      ...data,
    };
    emergencyContacts.push(newContact);
    return { success: true, message: 'Contact added', data: newContact };
  },

  async updateContact(id: string, data: Partial<EmergencyContact>) {
    const contact = emergencyContacts.find((c) => c.id === id);
    if (!contact) throw new Error('Contact not found');
    Object.assign(contact, data);
    return { success: true, message: 'Contact updated', data: contact };
  },

  async deleteContact(id: string) {
    emergencyContacts = emergencyContacts.filter((c) => c.id !== id);
    return { success: true, message: 'Contact deleted', data: { id } };
  },

  // Incidents
  async getIncidents() {
    return { success: true, data: { items: incidentsList, total: incidentsList.length, limit: 20, offset: 0 } };
  },

  async listIncidents(filter: 'ACTIVE' | 'RESOLVED' | 'ALL' = 'ACTIVE') {
    let items = incidentsList;
    if (filter === 'ACTIVE') {
      items = incidentsList.filter((i) => i.status === 'ACTIVE' || i.status === 'POSSIBLE_CRASH' || i.status === 'CONFIRMED');
    } else if (filter === 'RESOLVED') {
      items = incidentsList.filter((i) => i.status === 'RESOLVED');
    }
    return { success: true, data: { items, total: items.length, limit: 20, offset: 0 } };
  },

  async getIncident(id: string) {
    const incident = incidentsList.find((i) => i.id === id || i.incident_code === id) || activeIncident;
    return { success: true, data: incident };
  },

  async getIncidentDetail(id: string) {
    const incident = incidentsList.find((i) => i.id === id || i.incident_code === id) || activeIncident;
    return { success: true, data: incident };
  },

  async createIncident(payload: {
    incident_type: string;
    source: string;
    latitude: number;
    longitude: number;
    gps_accuracy?: number;
    description?: string;
    reported_victim_count?: number;
    demo_mode?: boolean;
  }) {
    activeIncident = {
      id: `incident-uuid-${Date.now()}`,
      incident_code: `INC-${Math.floor(1300 + Math.random() * 900)}`,
      status: 'POSSIBLE_CRASH',
      ...payload,
      created_at: new Date().toISOString(),
      location_name: 'Mount Road, T. Nagar Junction, Chennai',
      severity_score: 85,
      severity_level: 'CRITICAL',
      relative_time: 'Just now',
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
      timeline_steps: [
        { time_label: 'T+0s', title: 'Impact Detected by Sensor (simulated)', description: 'Sensor event trigger', status: 'COMPLETED' },
      ],
    };
    incidentsList.unshift(activeIncident);
    timelineEvents.push({
      id: `event-${Date.now()}`,
      incident_id: activeIncident.id,
      event: 'INCIDENT_CREATED',
      timestamp: new Date().toISOString(),
      data: { source: payload.source },
    });
    return { success: true, message: 'Incident created', data: activeIncident };
  },

  async createManualSos(payload: {
    latitude: number;
    longitude: number;
    description?: string;
    reported_victim_count?: number;
  }) {
    const newIncident: Incident = {
      id: `incident-uuid-${Date.now()}`,
      incident_code: `INC-${Math.floor(1300 + Math.random() * 900)}`,
      incident_type: 'ROAD_ACCIDENT',
      source: 'MANUAL_SOS',
      status: 'ACTIVE',
      latitude: payload.latitude,
      longitude: payload.longitude,
      description: payload.description || 'Manual SOS Emergency Triggered',
      reported_victim_count: payload.reported_victim_count || 1,
      demo_mode: true,
      created_at: new Date().toISOString(),
      location_name: 'Mount Road, T. Nagar Junction, Chennai',
      severity_score: 88,
      severity_level: 'CRITICAL',
      relative_time: 'Just now',
      false_positive_filter: 'PASS',
      severity_multipliers: {
        base_impact_score: 80,
        highway_speed_corridor: false,
        night_hours: true,
        multiplier: 1.2,
      },
      victim_profile: {
        name: mockUsers[currentRole]?.full_name || 'Priya Sharma',
        blood_group: 'O+ve',
        emergency_contact: 'Emergency Contact (+91 98765 43299)',
        protection_badge_text: 'Good Samaritan Law Protected - Sec 134A MV Act / TN Safe Corridor',
      },
      timeline_steps: [
        { time_label: 'T+0s', title: 'Manual SOS Triggered', description: 'Emergency button pressed by user', status: 'COMPLETED' },
        { time_label: 'T+12s', title: 'Automated SMS / Push Dispatched', description: 'Contacts notified', status: 'COMPLETED' },
        { time_label: 'T+40s', title: 'Ambulance Dispatched (ETA 5 min)', description: 'TN-01-AB-1080 dispatched', status: 'COMPLETED' },
      ],
    };
    incidentsList.unshift(newIncident);
    activeIncident = newIncident;
    return { success: true, message: 'Manual SOS created successfully', data: newIncident };
  },

  async createSimulatedCrash(payloadWithIdempotencyKey: {
    idempotency_key?: string;
    severity?: string;
    latitude?: number;
    longitude?: number;
    description?: string;
  }) {
    const lat = payloadWithIdempotencyKey.latitude || 13.0418;
    const lon = payloadWithIdempotencyKey.longitude || 80.2341;
    const newIncident: Incident = {
      id: `incident-uuid-${Date.now()}`,
      incident_code: `INC-${Math.floor(1300 + Math.random() * 900)}`,
      incident_type: 'ROAD_ACCIDENT',
      source: 'SIMULATED_CRASH',
      status: 'ACTIVE',
      latitude: lat,
      longitude: lon,
      description: payloadWithIdempotencyKey.description || 'Simulated High-G Crash Event Triggered',
      reported_victim_count: 1,
      demo_mode: true,
      created_at: new Date().toISOString(),
      location_name: 'Mount Road, T. Nagar Junction, Chennai',
      severity_score: 94,
      severity_level: 'CRITICAL',
      relative_time: 'Just now',
      false_positive_filter: 'PASS',
      severity_multipliers: {
        base_impact_score: 85,
        highway_speed_corridor: true,
        night_hours: true,
        multiplier: 1.3,
      },
      victim_profile: {
        name: 'Priya Sharma',
        blood_group: 'O+ve',
        emergency_contact: 'Rajesh Sharma (+91 98765 43299)',
        protection_badge_text: 'Good Samaritan Law Protected - Sec 134A MV Act / TN Safe Corridor',
      },
      timeline_steps: [
        { time_label: 'T+0s', title: 'Impact Detected by Sensor (simulated)', description: 'High-g accelerometer trigger', status: 'COMPLETED' },
        { time_label: 'T+12s', title: 'Automated SMS / Push Dispatched', description: 'Emergency SMS sent', status: 'COMPLETED' },
        { time_label: 'T+25s', title: 'Bystander Beacon (1km Radius Broadcast)', description: 'Local volunteers notified', status: 'COMPLETED' },
        { time_label: 'T+40s', title: 'Volunteer Acknowledged & En Route', description: 'Arun Kumar en route', status: 'COMPLETED' },
        { time_label: 'T+60s', title: 'Trauma Hospital Pre-Alert Sent', description: 'Apollo Emergency Care notified', status: 'COMPLETED' },
        { time_label: 'T+120s', title: 'Ambulance Dispatched (ETA 5 min)', description: 'TN-01-AB-1080 dispatched', status: 'COMPLETED' },
      ],
    };
    incidentsList.unshift(newIncident);
    activeIncident = newIncident;
    return { success: true, message: 'Simulated crash created successfully', data: newIncident };
  },

  async confirmIncident(id: string) {
    const inc = incidentsList.find((i) => i.id === id);
    if (inc) {
      inc.status = 'ACTIVE';
      activeIncident = inc;
      timelineEvents.push({
        id: `event-${Date.now()}`,
        incident_id: id,
        event: 'INCIDENT_CONFIRMED',
        timestamp: new Date().toISOString(),
      });
    }
    return { success: true, message: 'Incident confirmed', data: activeIncident };
  },

  async cancelIncident(id: string) {
    const inc = incidentsList.find((i) => i.id === id);
    if (inc) {
      inc.status = 'CANCELLED';
      timelineEvents.push({
        id: `event-${Date.now()}`,
        incident_id: id,
        event: 'INCIDENT_CANCELLED',
        timestamp: new Date().toISOString(),
      });
    }
    return { success: true, message: 'Incident cancelled', data: activeIncident };
  },

  async resolveIncident(id: string) {
    const inc = incidentsList.find((i) => i.id === id);
    if (inc) {
      inc.status = 'RESOLVED';
      inc.relative_time = 'Resolved';
      timelineEvents.push({
        id: `event-${Date.now()}`,
        incident_id: id,
        event: 'INCIDENT_RESOLVED',
        timestamp: new Date().toISOString(),
      });
    }
    if (activeIncident.id === id) {
      activeIncident.status = 'RESOLVED';
    }
    return { success: true, message: 'Incident resolved', data: inc || activeIncident };
  },

  async updateIncidentLocation(id: string, payload: { latitude: number; longitude: number; accuracy: number }) {
    const inc = incidentsList.find((i) => i.id === id);
    if (inc) {
      inc.latitude = payload.latitude;
      inc.longitude = payload.longitude;
      inc.gps_accuracy = payload.accuracy;
      timelineEvents.push({
        id: `event-${Date.now()}`,
        incident_id: id,
        event: 'VICTIM_LOCATION_UPDATED',
        timestamp: new Date().toISOString(),
        data: payload,
      });
    }
    return { success: true, message: 'Location updated', data: inc || activeIncident };
  },

  async getIncidentTimeline(id: string) {
    const inc = incidentsList.find((i) => i.id === id);
    const steps = inc?.timeline_steps || [];
    return { success: true, data: { items: timelineEvents.filter((e) => e.incident_id === id), steps, total: timelineEvents.length, limit: 50, offset: 0 } };
  },

  async aiAssessIncident(id: string) {
    const assessment = {
      incident_id: id,
      severity: 'HIGH',
      recommended_action: 'Dispatch Level 1 Trauma Ambulance & Nearest Community Responder',
      confidence_score: 0.94,
      summary: 'High deceleration impact detected. Airbag deployment signal confirmed. Probable severe injury.',
      created_at: new Date().toISOString(),
    };
    timelineEvents.push({
      id: `event-${Date.now()}`,
      incident_id: id,
      event: 'AI_ASSESSMENT_COMPLETED',
      timestamp: new Date().toISOString(),
      data: assessment,
    });
    return { success: true, message: 'AI assessment complete', data: assessment };
  },

  async getAIAssessment(id: string) {
    return {
      success: true,
      data: {
        incident_id: id,
        severity: 'HIGH',
        recommended_action: 'Dispatch Level 1 Trauma Ambulance',
        confidence_score: 0.94,
        summary: 'High deceleration impact detected.',
        created_at: new Date().toISOString(),
      },
    };
  },

  // Responders
  async getRespondersMe() {
    return { success: true, data: { id: 'resp-profile-1', user_id: mockUsers.responder.id, is_available: true, latitude: 13.015, longitude: 80.188 } };
  },

  async updateResponderAvailability(is_available: boolean) {
    return { success: true, message: 'Availability updated', data: { is_available } };
  },

  async updateResponderLocation(payload: { latitude: number; longitude: number }) {
    return { success: true, message: 'Location updated', data: payload };
  },

  async getResponderInvitations() {
    return { success: true, data: { items: responderInvitations, total: responderInvitations.length, limit: 20, offset: 0 } };
  },

  async getNearbyResponders() {
    return { success: true, data: { items: [{ id: 'resp-1', full_name: 'Arun Kumar', distance_km: 0.8, is_available: true }] } };
  },

  async acceptResponderResponse(id: string, payload: { safety_checklist_confirmed: boolean }) {
    const inv = responderInvitations.find((i) => i.id === id);
    if (inv) inv.status = 'ACCEPTED';
    timelineEvents.push({
      id: `event-${Date.now()}`,
      incident_id: inv?.incident_id || activeIncident.id,
      event: 'RESPONDER_ACCEPTED',
      timestamp: new Date().toISOString(),
      data: payload,
    });
    return { success: true, message: 'Invitation accepted', data: inv };
  },

  async declineResponderResponse(id: string) {
    const inv = responderInvitations.find((i) => i.id === id);
    if (inv) inv.status = 'DECLINED';
    return { success: true, message: 'Invitation declined', data: inv };
  },

  async updateResponderResponseStatus(id: string, status: string) {
    return { success: true, message: 'Status updated', data: { id, status } };
  },

  async escalateResponderResponse(_id: string) {
    timelineEvents.push({
      id: `event-${Date.now()}`,
      incident_id: activeIncident.id,
      event: 'RESPONDER_ESCALATED',
      timestamp: new Date().toISOString(),
    });
    return { success: true, message: 'Incident escalated', data: { id: _id } };
  },

  // Ambulances
  async getAmbulancesMe() {
    return { success: true, data: mockAmbulances[0] };
  },

  async getNearbyAmbulances() {
    return { success: true, data: { items: mockAmbulances } };
  },

  async updateAmbulanceAvailability(status: string) {
    return { success: true, message: 'Ambulance status updated', data: { status } };
  },

  async updateAmbulanceLocation(payload: { latitude: number; longitude: number }) {
    return { success: true, message: 'Location updated', data: payload };
  },

  async dispatchAmbulance(payload: { incident_id: string; ambulance_id: string }) {
    const dispatch: AmbulanceDispatch = {
      id: `dispatch-uuid-${Date.now()}`,
      incident_id: payload.incident_id,
      ambulance_id: payload.ambulance_id,
      status: 'EN_ROUTE',
      created_at: new Date().toISOString(),
    };
    ambulanceDispatches.push(dispatch);
    timelineEvents.push({
      id: `event-${Date.now()}`,
      incident_id: payload.incident_id,
      event: 'AMBULANCE_DISPATCHED',
      timestamp: new Date().toISOString(),
      data: dispatch as unknown as Record<string, unknown>,
    });
    return { success: true, message: 'Ambulance dispatched', data: dispatch };
  },

  async getDispatchesMe() {
    return { success: true, data: { items: ambulanceDispatches, total: ambulanceDispatches.length, limit: 20, offset: 0 } };
  },

  async getDispatch(id: string) {
    const d = ambulanceDispatches.find((item) => item.id === id) || ambulanceDispatches[0];
    return { success: true, data: d };
  },

  async updateDispatchStatus(id: string, status: string) {
    const d = ambulanceDispatches.find((item) => item.id === id);
    if (d) d.status = status;
    timelineEvents.push({
      id: `event-${Date.now()}`,
      incident_id: d?.incident_id || activeIncident.id,
      event: 'AMBULANCE_STATUS_UPDATED',
      timestamp: new Date().toISOString(),
      data: { dispatch_id: id, status },
    });
    return { success: true, message: 'Dispatch status updated', data: d };
  },

  // Hospitals & Pre-alerts
  async getHospitals() {
    return { success: true, data: { items: mockHospitals, total: mockHospitals.length, limit: 20, offset: 0 } };
  },

  async getNearbyHospitals() {
    return { success: true, data: { items: mockHospitals } };
  },

  async getHospitalsMe() {
    return { success: true, data: mockHospitals[0] };
  },

  async updateHospitalAvailability(available_capacity: number) {
    return { success: true, message: 'Capacity updated', data: { available_capacity } };
  },

  async createHospitalPreAlert(payload: { incident_id: string; hospital_id: string }) {
    const preAlert: HospitalPreAlert = {
      id: `prealert-uuid-${Date.now()}`,
      incident_id: payload.incident_id,
      hospital_id: payload.hospital_id,
      status: 'PENDING',
      created_at: new Date().toISOString(),
    };
    hospitalPreAlerts.push(preAlert);
    timelineEvents.push({
      id: `event-${Date.now()}`,
      incident_id: payload.incident_id,
      event: 'HOSPITAL_PREALERT_CREATED',
      timestamp: new Date().toISOString(),
      data: preAlert as unknown as Record<string, unknown>,
    });
    return { success: true, message: 'Hospital pre-alert created', data: preAlert };
  },

  async getHospitalPreAlertsMe() {
    return { success: true, data: { items: hospitalPreAlerts, total: hospitalPreAlerts.length, limit: 20, offset: 0 } };
  },

  async updateHospitalPreAlertStatus(id: string, status: string) {
    const p = hospitalPreAlerts.find((item) => item.id === id);
    if (p) p.status = status;
    timelineEvents.push({
      id: `event-${Date.now()}`,
      incident_id: p?.incident_id || activeIncident.id,
      event: status === 'ACCEPTED' ? 'HOSPITAL_ACCEPTED' : 'HOSPITAL_REJECTED',
      timestamp: new Date().toISOString(),
      data: { prealert_id: id, status },
    });
    return { success: true, message: 'Pre-alert status updated', data: p };
  },

  // Alerts
  async getAlertsMe() {
    return { success: true, data: { items: [], total: 0 } };
  },

  async getIncidentAlerts() {
    return { success: true, data: { items: [], total: 0 } };
  },

  // Analytics
  async getAnalyticsSummary() {
    return {
      success: true,
      data: {
        dataset: 'SYNTHETIC_DEMO',
        total_incidents: 142,
        average_response_time_minutes: 6.4,
      },
    };
  },

  async getAnalyticsHotspots() {
    return {
      success: true,
      data: {
        dataset: 'SYNTHETIC_DEMO',
        points: [
          { latitude: 13.0418, longitude: 80.2341, weight: 15 },
          { latitude: 13.0827, longitude: 80.2707, weight: 9 },
          { latitude: 13.0067, longitude: 80.2206, weight: 12 },
        ],
      },
    };
  },

  async getAnalyticsHourly() {
    return { success: true, data: { dataset: 'SYNTHETIC_DEMO', hours: Array.from({ length: 24 }, (_, i) => ({ hour: i, count: Math.floor(Math.random() * 10) })) } };
  },

  async getAnalyticsDaily() {
    return { success: true, data: { dataset: 'SYNTHETIC_DEMO', days: [] } };
  },

  async getAnalyticsLocations() {
    return { success: true, data: { dataset: 'SYNTHETIC_DEMO', locations: [] } };
  },

  async getAnalyticsResponseTimes() {
    return { success: true, data: { dataset: 'SYNTHETIC_DEMO', average_minutes: 6.4 } };
  },

  // Admin
  async getAdminOverview() {
    return { success: true, data: { active_incidents: incidentsList.filter(i => i.status === 'ACTIVE').length, online_responders: 14, available_ambulances: 8, system_health: 'NORMAL' } };
  },

  async getAdminUsers() {
    return { success: true, data: { items: Object.values(mockUsers), total: Object.keys(mockUsers).length } };
  },

  async adminVerifyResponder(id: string, verified: boolean) {
    return { success: true, message: 'Responder verification updated', data: { id, verified } };
  },

  async getAdminAuditLogs() {
    return { success: true, data: { items: [{ id: 'log-1', action: 'INCIDENT_DISPATCH', timestamp: new Date().toISOString() }], total: 1 } };
  },
};
