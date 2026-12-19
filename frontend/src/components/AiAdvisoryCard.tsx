import { Brain, ShieldAlert } from 'lucide-react'
import type { DashboardIncident } from '../services/fixtures/dashboardFixtures'

export function AiAdvisoryCard({ incident }: { incident: DashboardIncident }) {
  const advisory = incident.ai_advisory || {
    status: 'FALLBACK' as const,
    urgency_level: incident.severity_level,
    incident_summary: `Deterministic fallback summary for ${incident.incident_code}: ${incident.location_name}.`,
    suggested_capabilities: ['EMERGENCY_DEPARTMENT', 'TRAUMA_CARE'],
    uncertainty_notes:
      'AI advisory unavailable or pending. Deterministic severity rules used instead.',
    translated_summary: {
      en: 'Advisory fallback active. No diagnosis provided.',
      ta: 'ஆலோசனை கிடைக்கவில்லை. நோய் கண்டறிதல் அல்ல.',
      hi: 'सलाह अनुपलब्ध है। यह चिकित्सा निदान नहीं है।',
    },
  }

  const statusBadge =
    advisory.status === 'COMPLETED'
      ? 'bg-emerald-100 text-emerald-800'
      : advisory.status === 'FALLBACK'
        ? 'bg-amber-100 text-amber-800'
        : 'bg-red-100 text-red-800'

  return (
    <section className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 text-xs dark:border-indigo-900 dark:bg-indigo-950/30">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
          <Brain className="h-4 w-4 text-indigo-600" />
          AI Advisory (Non-diagnostic)
        </div>
        <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${statusBadge}`}>
          {advisory.status}
        </span>
      </div>

      <div className="mt-2 space-y-1.5 text-slate-700 dark:text-slate-300">
        <p>
          <span className="font-bold">Advisory Urgency:</span>{' '}
          {advisory.urgency_level}
        </p>
        <p>
          <span className="font-bold">Summary:</span>{' '}
          {advisory.incident_summary}
        </p>
        <div>
          <span className="font-bold">Suggested Capabilities:</span>
          <div className="mt-1 flex flex-wrap gap-1">
            {advisory.suggested_capabilities.map((cap) => (
              <span
                key={cap}
                className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800 ring-1 ring-indigo-200 dark:bg-slate-900 dark:text-indigo-300 dark:ring-indigo-800"
              >
                {cap}
              </span>
            ))}
          </div>
        </div>
        {advisory.uncertainty_notes && (
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            <span className="font-bold">Uncertainty:</span>{' '}
            {advisory.uncertainty_notes}
          </p>
        )}
        {advisory.translated_summary?.en && (
          <p className="rounded bg-white/70 p-2 text-[11px] text-slate-600 dark:bg-slate-900/60 dark:text-slate-300">
            <span className="font-bold">EN:</span>{' '}
            {advisory.translated_summary.en}
          </p>
        )}
      </div>

      <div className="mt-2 flex items-start gap-1.5 rounded-md border border-indigo-200 bg-white/80 p-2 text-[10px] font-medium text-indigo-900 dark:border-indigo-800 dark:bg-slate-900/70 dark:text-indigo-200">
        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          AI is advisory only: it never diagnoses, prescribes, dispatches
          autonomously, or suppresses alerts.
        </span>
      </div>
    </section>
  )
}

export default AiAdvisoryCard