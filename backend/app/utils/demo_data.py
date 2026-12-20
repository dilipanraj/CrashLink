"""Versioned fictional fixtures. No network, clock, password or database access."""
from collections import defaultdict
from datetime import UTC, datetime, timedelta
from random import Random
from uuid import UUID, uuid5

VERSION = "crashlink-demo-v3"
NAMESPACE = UUID("05d48450-d065-47e0-bc7f-b792bc69f754")
START = datetime(2026, 9, 1, tzinfo=UTC)
LOCALITIES = [
    ("Ramapuram", 13.031, 80.180), ("Porur", 13.038, 80.157),
    ("Guindy", 13.007, 80.220), ("Kathipara", 13.007, 80.203),
    ("Vadapalani", 13.050, 80.212), ("Velachery", 12.980, 80.220),
    ("Mount Road", 13.060, 80.263), ("T. Nagar", 13.041, 80.234),
]
ACCOUNTS = {
    f"clv3-{label}{i}@example.com": role
    for label, role, count in [
        ("admin", "ADMIN", 1), ("victim", "VICTIM", 2), ("responder", "RESPONDER", 5),
        ("driver", "AMBULANCE_DRIVER", 3), ("hospital", "HOSPITAL_STAFF", 4),
    ] for i in range(1, count + 1)
}


def stable(key):
    return uuid5(NAMESPACE, f"{VERSION}/{key}")


def build(identities):
    """Use real Auth UUIDs only at apply time. Other IDs are stable across projects."""
    if set(identities) != set(ACCOUNTS) or len(set(identities.values())) != 15:
        raise ValueError("Expected a distinct identity for each demo account")
    data = defaultdict(list)
    people = defaultdict(list)
    rng = Random(20261220)

    def add(table, key, **fields):
        pk = stable(f"{table}/{key}")
        data[table].append(dict(id=pk, **fields))
        return pk

    for email, role in ACCOUNTS.items():
        uid = identities[email]
        people[role].append(uid)
        name = role.replace("_", " ").title()
        data["users"].append(dict(id=uid, email=email, role=role,
                                  full_name=f"Demo {name} {len(people[role])}",
                                  created_at=START, updated_at=START))
    for n, uid in enumerate(people["VICTIM"]):
        for j in range(2):
            k = 2*n+j+1
            add("emergency_contacts", k, user_id=uid, name=f"Demo contact {k}",
                phone=f"DEMO-ONLY-{k:02}", relationship="Demo contact",
                is_primary=j == 0, created_at=START)
    skills = ["FIRST_AID", "CPR", "BLEEDING_CONTROL", "SCENE_SAFETY", "EMS_COORDINATION"]
    for n, uid in enumerate(people["RESPONDER"]):
        add("responders", n, user_id=uid, skills=[skills[n]],
            verification_status="DEMO_VERIFIED", is_available=False, created_at=START)
    units = [add("ambulances", n, driver_user_id=uid, vehicle_number=f"DEMO-CL-{n+1:02}",
                 ambulance_type="DEMO", status="OFFLINE", demo_mode=True, created_at=START)
             for n, uid in enumerate(people["AMBULANCE_DRIVER"])]
    hospitals = []
    for n, uid in enumerate(people["HOSPITAL_STAFF"]):
        place, lat, lon = LOCALITIES[2*n]
        caps = ["EMERGENCY_DEPARTMENT", "ICU"]
        if n in (0, 2):
            caps += ["TRAUMA_CARE", "CT_SCAN"]
        if n in (0, 1, 3):
            caps += ["BLOOD_BANK", "SURGERY"]
        hospital = add("hospitals", n, staff_user_id=uid, name=f"Fictional Demo Hospital {n+1}",
                       address=f"Simulated location, {place}", latitude=lat+.003,
                       longitude=lon-.002, capabilities=caps, is_active=True,
                       demo_mode=True, created_at=START)
        hospitals.append(hospital)
        add("hospital_availability", n, hospital_id=hospital, emergency_beds_available=8+n,
            icu_beds_available=2+n, trauma_team_available="TRAUMA_CARE" in caps,
            ct_scan_available="CT_SCAN" in caps, blood_bank_available="BLOOD_BANK" in caps,
            accepting_patients=True, updated_at=START)

    for i in range(150):
        area = rng.choices(range(8), weights=[24, 20, 17, 14, 10, 7, 5, 3])[0]
        place, lat, lon = LOCALITIES[area]
        victim = people["VICTIM"][i % 2]
        source = ["MANUAL_SOS", "SIMULATED_CRASH", "WITNESS_REPORT"][i % 3]
        witness = source == "WITNESS_REPORT"
        detected = START + timedelta(hours=1+16*i, minutes=rng.randrange(360))
        confirmed = detected + timedelta(seconds=15 if source == "SIMULATED_CRASH" else 0)
        assigned = confirmed + timedelta(seconds=rng.randint(20, 100))
        accepted = assigned + timedelta(seconds=rng.randint(10, 50))
        minutes = rng.randint(4, 18)
        arrived = assigned + timedelta(minutes=minutes)
        pickup = arrived + timedelta(minutes=rng.randint(3, 9))
        completed = pickup + timedelta(minutes=rng.randint(7, 26))
        resolved = completed + timedelta(minutes=2)
        severity, score = rng.choice([("LOW", 20), ("MEDIUM", 45), ("HIGH", 70), ("CRITICAL", 95)])
        incident = add("incidents", i, location_source="LEGACY", incident_code=f"CL-DEMO-V3-{i+1:03}",
                       idempotency_key=f"{VERSION}-incident-{i+1}", reported_by=victim,
                       victim_user_id=None if witness else victim, source=source,
                       incident_type="ROAD_ACCIDENT", location_name=place,
                       latitude=round(lat+rng.uniform(-.006, .006), 6),
                       longitude=round(lon+rng.uniform(-.006, .006), 6),
                       description="Fictional road accident for demonstration only.",
                       reported_victim_count=1, severity_level=severity, severity_score=score,
                       severity_reasons=["Synthetic demonstration scenario"], status="RESOLVED",
                       demo_mode=True, is_synthetic=True, detected_at=detected,
                       confirmed_at=confirmed, created_at=confirmed, updated_at=resolved,
                       resolved_at=resolved)
        dispatch = add("ambulance_dispatches", i, incident_id=incident, ambulance_id=units[i % 3],
                       hospital_id=hospitals[area // 2], status="COMPLETED",
                       assigned_at=assigned, accepted_at=accepted, arrived_at=arrived,
                       patient_picked_up_at=pickup, completed_at=completed, updated_at=completed,
                       estimated_arrival_minutes=minutes, eta_source="SYNTHETIC_DEMO")
        for event, at in [
            ("INCIDENT_CREATED", confirmed), ("AMBULANCE_DISPATCHED", assigned),
            ("AMBULANCE_ACCEPTED", accepted), ("ON_SCENE", arrived),
            ("PATIENT_PICKED_UP", pickup), ("PATIENT_ARRIVED", completed),
            ("INCIDENT_RESOLVED", resolved),
        ]:
            add("incident_events", f"{i}/{event}", incident_id=incident, event_type=event,
                message="Demo: " + event.replace("_", " ").title(), created_at=at,
                metadata={"dataset": "SYNTHETIC_DEMO", **(
                    {"dispatch_id": str(dispatch)} if assigned <= at <= completed else {})})
    return dict(data)
