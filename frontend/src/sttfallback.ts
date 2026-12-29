/** Saaras-STT fallback for the voice answer: record in-browser, POST the blob to
 * /api/sarvam/stt, and read the transcript back. Keyless mock until the key lands. */
export type SttResult = { text: string; mock: boolean; provider: string | null }

export function normalizeStt(data: unknown): SttResult | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (typeof d.text !== "string") return null
  return { text: d.text, mock: d.mock === true, provider: typeof d.provider === "string" ? d.provider : null }
}

export async function transcribeSaaras(blob: Blob): Promise<SttResult> {
  const form = new FormData()
  form.append("audio", blob, "answer.webm")
  const res = await fetch("/api/sarvam/stt", { method: "POST", body: form })
  if (!res.ok) throw new Error(res.statusText)
  const parsed = normalizeStt(await res.json())
  if (!parsed) throw new Error("stt response unreadable")
  return parsed
}
