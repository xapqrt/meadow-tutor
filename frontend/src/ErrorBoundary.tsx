import { Component, type ReactNode } from 'react'

/** If one part of the page crashes, show a way back instead of a blank screen. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error) {
    console.error('UI crashed:', error)
    // a stale page after a rebuild: its lazy chunks are gone. One reload fixes it (see main.tsx).
    if (/dynamically imported module|Importing a module script failed/i.test(error.message)) {
      try { if (sessionStorage.getItem('reloadedForBuild')) return; sessionStorage.setItem('reloadedForBuild', '1') } catch { return }
      location.reload()
    }
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div style={{ padding: 40, fontFamily: 'system-ui', maxWidth: 560 }}>
        <h2 style={{ margin: '0 0 8px' }}>Something on this screen broke.</h2>
        <p style={{ color: '#5f6675' }}>Your progress is saved. Reload to carry on.</p>
        <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, color: '#a8442a' }}>{String(this.state.error.message)}</pre>
        <button onClick={() => location.reload()} style={{ padding: '8px 16px', borderRadius: 8, border: 0, background: '#2f7d4f', color: '#fff', cursor: 'pointer' }}>Reload</button>
      </div>
    )
  }
}
