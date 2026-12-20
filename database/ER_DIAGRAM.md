# CrashLink V3 entity relationships

Each edge is labelled with the child foreign key. A circle indicates optional participation, a bar indicates one and a crow’s foot indicates many. `auth_users` represents the external Supabase table `auth.users`. The profile ID references its primary key with ON DELETE RESTRICT. See the [data dictionary](DATA_DICTIONARY.md) for non-key fields and constraints.

```mermaid
erDiagram
    auth_users {
        uuid id PK
    }
    auth_users ||--o| users : "id"
    users {
        uuid id PK, FK
    }
    emergency_contacts {
        uuid id PK
        uuid user_id FK
    }
    devices {
        uuid id PK
        uuid user_id FK
    }
    incidents {
        uuid id PK
        uuid reported_by FK
        uuid victim_user_id FK
        double latitude "nullable pair"
        double longitude "nullable pair"
        varchar location_source
        timestamptz location_recorded_at "nullable"
    }
    incident_locations {
        uuid id PK
        uuid incident_id FK
    }
    incident_events {
        uuid id PK
        uuid incident_id FK
        uuid actor_user_id FK
    }
    alerts {
        uuid id PK
        uuid incident_id FK
        uuid recipient_user_id FK
    }
    responders {
        uuid id PK
        uuid user_id FK, UK
    }
    responder_responses {
        uuid id PK
        uuid incident_id FK
        uuid responder_id FK
    }
    hospitals {
        uuid id PK
        uuid staff_user_id FK
    }
    hospital_availability {
        uuid id PK
        uuid hospital_id FK, UK
    }
    hospital_prealerts {
        uuid id PK
        uuid incident_id FK
        uuid hospital_id FK
    }
    ambulances {
        uuid id PK
        uuid driver_user_id FK, UK
    }
    ambulance_dispatches {
        uuid id PK
        uuid incident_id FK
        uuid ambulance_id FK
        uuid hospital_id FK
    }
    ai_assessments {
        uuid id PK
        uuid incident_id FK
    }
    audit_logs {
        uuid id PK
        uuid actor_user_id FK
    }

    users ||--o{ emergency_contacts : "user_id"
    users ||--o{ devices : "user_id"
    users ||--o{ incidents : "reported_by"
    users |o--o{ incidents : "victim_user_id"
    incidents ||--o{ incident_locations : "incident_id"
    incidents ||--o{ incident_events : "incident_id"
    users |o--o{ incident_events : "actor_user_id"
    incidents ||--o{ alerts : "incident_id"
    users |o--o{ alerts : "recipient_user_id"
    users ||--o| responders : "user_id"
    incidents ||--o{ responder_responses : "incident_id"
    responders ||--o{ responder_responses : "responder_id"
    users |o--o{ hospitals : "staff_user_id"
    hospitals ||--|| hospital_availability : "hospital_id"
    incidents ||--o{ hospital_prealerts : "incident_id"
    hospitals ||--o{ hospital_prealerts : "hospital_id"
    users ||--o| ambulances : "driver_user_id"
    incidents ||--o{ ambulance_dispatches : "incident_id"
    ambulances ||--o{ ambulance_dispatches : "ambulance_id"
    hospitals |o--o{ ambulance_dispatches : "hospital_id"
    incidents ||--o{ ai_assessments : "incident_id"
    users |o--o{ audit_logs : "actor_user_id"
```

Each hospital requires one availability row. Create both together. Dispatch history permits multiple records per incident and unit, with at most one active dispatch for either. The pair of incident and responder is unique in `responder_responses`. The generic audit entity ID has no fixed FK target.
