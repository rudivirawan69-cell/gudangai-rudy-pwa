import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './ui-adaptive-device-layout.css'
import './css-theme-imports.css'
import App from './App.jsx'

// Recover once from stale Vite lazy chunks after a production deployment.
// A short session guard prevents reload loops if the requested chunk is still unavailable.
const PRELOAD_RECOVERY_KEY = 'gudangai:vite-preload-recovery-at'
const PRELOAD_RECOVERY_COOLDOWN_MS = 60_000

window.addEventListener('vite:preloadError', (event) => {
  let lastRecoveryAt = 0
  try {
    lastRecoveryAt = Number(sessionStorage.getItem(PRELOAD_RECOVERY_KEY)) || 0
  } catch (_) {
    // Without a persistent session guard, leave the original import error visible.
    return
  }

  if (Date.now() - lastRecoveryAt < PRELOAD_RECOVERY_COOLDOWN_MS) return

  try {
    sessionStorage.setItem(PRELOAD_RECOVERY_KEY, String(Date.now()))
  } catch (_) {
    return
  }
  event.preventDefault()
  window.location.reload()
})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Register the versioned Service Worker only in secure production contexts or localhost.
const isLocalhost = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
const canRegisterServiceWorker = Boolean(
  'serviceWorker' in navigator &&
  window.isSecureContext &&
  (window.location.protocol === 'https:' || isLocalhost)
);
if (canRegisterServiceWorker) {
  window.addEventListener('load', async () => {
    try {
      const registration = await navigator.serviceWorker.register(
        `${import.meta.env.BASE_URL}sw.js`,
        { updateViaCache: 'none' },
      )

      let reloadAfterActivation = false
      let updatePromptOpen = false

      const askToUpdate = (waitingWorker) => {
        if (!waitingWorker || updatePromptOpen) return
        updatePromptOpen = true
        const accepted = window.confirm('Pembaruan GudangAI tersedia. Perbarui aplikasi sekarang?')
        updatePromptOpen = false
        if (accepted) {
          reloadAfterActivation = true
          waitingWorker.postMessage({ type: 'SKIP_WAITING' })
        }
      }

      const inspectWaitingWorker = () => {
        if (registration.waiting && navigator.serviceWorker.controller) {
          askToUpdate(registration.waiting)
        }
      }

      const watchInstallingWorker = () => {
        const installing = registration.installing
        if (!installing) return
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            askToUpdate(registration.waiting || installing)
          }
        })
      }

      registration.addEventListener('updatefound', watchInstallingWorker)
      watchInstallingWorker()
      inspectWaitingWorker()

      const checkForUpdate = () => registration.update().catch(() => {})
      checkForUpdate()
      window.addEventListener('pageshow', checkForUpdate)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          checkForUpdate()
          inspectWaitingWorker()
        }
      })

      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!reloadAfterActivation) return
        reloadAfterActivation = false
        window.location.reload()
      })
    } catch (_) {
      // Keep the application usable if Service Worker registration is unavailable.
    }
  })
}
