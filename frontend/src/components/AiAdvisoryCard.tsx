import { Sparkles } from 'lucide-react'
import { Badge, Heading } from './Workspace'
import type { DashboardIncident } from '../services/fixtures/dashboardFixtures'

export default function AiAdvisoryCard({
  incident,
  language = 'en',
}: {
  incident: DashboardIncident
  language?: 'en' | 'ta' | 'hi'
}) {
  const a = incident.ai_advisory
  return (
    <section className="card ai">
      <div className="between">
        <Heading icon={Sparkles}>AI advisory</Heading>
        {a && <Badge value={a.status} />}
      </div>
      {!a || a.status === 'FAILED' ? (
        <p>Assessment unavailable</p>
      ) : (
        <>
          <p>
            <strong>Urgency · {a.urgency_level}</strong>
          </p>
          <p>{a.incident_summary}</p>
          {a.translated_summary?.[language] && (
            <p className="muted">{a.translated_summary[language]}</p>
          )}
          <div className="chips">
            {a.suggested_capabilities.map((c) => (
              <span key={c} className="chip">
                {c.toLowerCase().replaceAll('_', ' ')}
              </span>
            ))}
          </div>
          <p className="muted">
            {a.uncertainty_notes} Advisory only. No diagnosis.
          </p>
        </>
      )}
    </section>
  )
}
