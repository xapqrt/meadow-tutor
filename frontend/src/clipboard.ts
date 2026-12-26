/** Clipboard helper that never throws: async Clipboard API first, textarea fallback second. */
export async function copyText(text: string): Promise<boolean> {
  try {
    const nav = (globalThis as { navigator?: { clipboard?: { writeText(t: string): Promise<void> } } }).navigator
    const secure = (globalThis as { isSecureContext?: boolean }).isSecureContext !== false
    if (nav?.clipboard && secure) {
      await nav.clipboard.writeText(text)
      return true
    }
  } catch {
    /* fall through to the textarea path */
  }
  try {
    const doc = (globalThis as { document?: Document }).document
    if (!doc) return false
    const ta = doc.createElement("textarea")
    ta.value = text
    ta.setAttribute("readonly", "")
    ta.style.position = "fixed"
    ta.style.opacity = "0"
    doc.body.appendChild(ta)
    ta.select()
    const ok = doc.execCommand("copy")
    ta.remove()
    return ok
  } catch {
    return false
  }
}
