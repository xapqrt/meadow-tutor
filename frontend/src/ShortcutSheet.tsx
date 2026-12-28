import { todayShortcuts } from './todayShortcuts'

/** Desk cheat card (card 56): every keyboard shortcut on one grid, sourced verbatim from todayShortcuts. */
export function ShortcutSheet({ dueTotal, examable }: { dueTotal: number; examable: number }) {
  const shortcuts = todayShortcuts(dueTotal, examable)
  return (
    <section className="cheatsheet" aria-label="Keyboard shortcuts cheat card">
      <h2>Keyboard shortcuts</h2>
      <ul className="cheatsheet-grid">
        {shortcuts.map((s) => (
          <li key={s.key} className={s.enabled ? undefined : 'off'}>
            <kbd>{s.key}</kbd>
            <div>
              <strong>{s.label}</strong>
              <span className="muted small">{s.help}</span>
            </div>
          </li>
        ))}
      </ul>
      <p className="muted small">Keys work anywhere on the desk; on touch screens the pills are tappable, and the chip strip below jumps to any card.</p>
    </section>
  )
}
