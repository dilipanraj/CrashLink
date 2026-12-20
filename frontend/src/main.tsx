import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'leaflet/dist/leaflet.css'
import './index.css'
import { lazy, Suspense, createElement } from 'react'
const preview =
  import.meta.env.DEV && import.meta.env.VITE_UI_PREVIEW === 'true'
const entry = preview
  ? lazy(() => import('./Preview'))
  : lazy(() => import('./App'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback="Loading CrashLink…">{createElement(entry)}</Suspense>
  </StrictMode>,
)
