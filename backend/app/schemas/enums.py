"""String enums matching the CHECK constraints in Dilipan's models."""

from enum import Enum


class UserRole(str, Enum):
    VICTIM = "VICTIM"
    RESPONDER = "RESPONDER"
    AMBULANCE_DRIVER = "AMBULANCE_DRIVER"
    HOSPITAL_STAFF = "HOSPITAL_STAFF"
    ADMIN = "ADMIN"


class IncidentSource(str, Enum):
    MANUAL_SOS = "MANUAL_SOS"
    SIMULATED_CRASH = "SIMULATED_CRASH"
    WITNESS_REPORT = "WITNESS_REPORT"


class IncidentType(str, Enum):
    ROAD_ACCIDENT = "ROAD_ACCIDENT"
    MEDICAL_EMERGENCY = "MEDICAL_EMERGENCY"
    OTHER_EMERGENCY = "OTHER_EMERGENCY"


class IncidentStatus(str, Enum):
    POSSIBLE_CRASH = "POSSIBLE_CRASH"
    ACTIVE = "ACTIVE"
    CANCELLED = "CANCELLED"
    RESOLVED = "RESOLVED"


class SeverityLevel(str, Enum):
    UNKNOWN = "UNKNOWN"
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class AlertChannel(str, Enum):
    IN_APP = "IN_APP"
    MOCK_SMS = "MOCK_SMS"
    TWILIO_TEST = "TWILIO_TEST"


class AlertStatus(str, Enum):
    PENDING = "PENDING"
    SENT = "SENT"
    FAILED = "FAILED"
    SIMULATED = "SIMULATED"


class ResponderVerificationStatus(str, Enum):
    PENDING = "PENDING"
    DEMO_VERIFIED = "DEMO_VERIFIED"
    REJECTED = "REJECTED"


class ResponderSkill(str, Enum):
    FIRST_AID = "FIRST_AID"
    CPR = "CPR"
    BLEEDING_CONTROL = "BLEEDING_CONTROL"
    SCENE_SAFETY = "SCENE_SAFETY"
    EMS_COORDINATION = "EMS_COORDINATION"


class ResponderResponseStatus(str, Enum):
    INVITED = "INVITED"
    ACCEPTED = "ACCEPTED"
    DECLINED = "DECLINED"
    ON_MY_WAY = "ON_MY_WAY"
    ON_SCENE = "ON_SCENE"
    NEED_MORE_HELP = "NEED_MORE_HELP"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"


class ResponderAssignedRole(str, Enum):
    SCENE_SAFETY = "SCENE_SAFETY"
    TRAINED_FIRST_AID_SUPPORT = "TRAINED_FIRST_AID_SUPPORT"
    EMS_COORDINATION = "EMS_COORDINATION"


class AmbulanceType(str, Enum):
    BASIC = "BASIC"
    ADVANCED = "ADVANCED"
    DEMO = "DEMO"


class AmbulanceStatus(str, Enum):
    AVAILABLE = "AVAILABLE"
    RESERVED = "RESERVED"
    BUSY = "BUSY"
    OFFLINE = "OFFLINE"


class AmbulanceDispatchStatus(str, Enum):
    REQUESTED = "REQUESTED"
    ACCEPTED = "ACCEPTED"
    DECLINED = "DECLINED"
    EN_ROUTE = "EN_ROUTE"
    ON_SCENE = "ON_SCENE"
    PATIENT_PICKED_UP = "PATIENT_PICKED_UP"
    TRANSPORTING = "TRANSPORTING"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"


class HospitalPrealertStatus(str, Enum):
    PENDING = "PENDING"
    ACCEPTED = "ACCEPTED"
    REJECTED = "REJECTED"
    PATIENT_ARRIVED = "PATIENT_ARRIVED"
    CANCELLED = "CANCELLED"


class AIAssessmentStatus(str, Enum):
    COMPLETED = "COMPLETED"
    FALLBACK = "FALLBACK"
    FAILED = "FAILED"


class UrgencyLevel(str, Enum):
    UNKNOWN = "UNKNOWN"
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class HospitalCapability(str, Enum):
    EMERGENCY_DEPARTMENT = "EMERGENCY_DEPARTMENT"
    TRAUMA_CARE = "TRAUMA_CARE"
    CT_SCAN = "CT_SCAN"
    BLOOD_BANK = "BLOOD_BANK"
    ICU = "ICU"
    SURGERY = "SURGERY"

