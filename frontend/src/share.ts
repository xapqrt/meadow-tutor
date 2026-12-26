import { copyText } from "./clipboard"

/** Share helper: the device share sheet first, a copied link as the fallback. Returns what happened. */
export type ShareOutcome = "shared" | "copied" | "none"
export async function shareOrCopy(title: string, url: string): Promise<ShareOutcome> {
  const nav = (globalThis as { navigator?: { share?: (d: { title: string; url: string }) => Promise<void> } }).navigator
  if (nav?.share) {
    try { await nav.share({ title, url }); return "shared" } catch { /* cancelled: fall through to the copy */ }
  }
  return (await copyText(url)) ? "copied" : "none"
}
