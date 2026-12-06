import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import * as Sentry from '@sentry/react'
import { installPortalAuth } from './utils/portalApi'

installPortalAuth()

// Browser errors go to our own Bugsink (Sentry protocol) at /bugsink/. The DSN is a public
// ingest key, safe to ship in the bundle. Only production builds report.
if (import.meta.env.PROD) {
  Sentry.init({
    dsn: import.meta.env.VITE_SENTRY_DSN || 'https://d61b007ae682428eac68ae7078477e0d@nexdsupportal.in/bugsink/2',
    environment: 'production',
    sendDefaultPii: false,
    // Session-expiry redirects and cancelled requests are normal, not bugs.
    ignoreErrors: ['ResizeObserver loop', 'Request aborted', 'canceled', 'Network Error'],
  })
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
