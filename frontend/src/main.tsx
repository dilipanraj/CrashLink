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
    <Suspense fallback="Loading CrashLink…">
      {preview && (
        <div className="bg-amber-200 p-2 text-center">
          Offline UI preview · simulated accounts and data only
        </div>
      )}
      {createElement(entry)}
    </Suspense>
  </StrictMode>,
)
