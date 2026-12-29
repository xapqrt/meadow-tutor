import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import '@fontsource-variable/nunito'
import '@fontsource-variable/newsreader'
import './index.css'
import './App.css'  // the Stage, Drill and lab instruments
import App from './App.tsx'
import { ErrorBoundary } from './ErrorBoundary'
import { initTheme } from './theme'

// After a rebuild the old page asks for chunk files that no longer exist ("Failed to fetch dynamically imported
// module"). Reload once to pick up the new build instead of showing the crash screen.
window.addEventListener('vite:preloadError', (e) => {
  try { if (sessionStorage.getItem('reloadedForBuild')) return; sessionStorage.setItem('reloadedForBuild', '1') } catch { /* private mode */ }
  e.preventDefault()
  location.reload()
})
setTimeout(() => { try { sessionStorage.removeItem('reloadedForBuild') } catch { /* private mode */ } }, 10000)

initTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary><App /></ErrorBoundary>
  </StrictMode>,
)
