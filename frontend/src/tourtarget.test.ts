import { describe, expect, it } from "vitest"
import { findTarget } from "./SarvamDemoTour"

// findTarget only needs querySelectorAll + closest + textContent + className,
// so a tiny document shim keeps this test runnable without jsdom.
type Spec = { text: string; cls: string; isTourCard: boolean }

function installDoc(specs: Spec[]) {
  const els = specs.map((s) => {
    const el: any = { textContent: s.text, className: s.cls }
    el.closest = (sel: string) => (sel.includes("demo-tour") && s.isTourCard ? el : null)
    return el
  })
  ;(globalThis as any).document = { querySelectorAll: () => els }
  return els
}

describe("findTarget skips the tour own card", () => {
  it("never outlines the tour card, even when its text matches the step", () => {
    const els = installDoc([
      { text: "Demo tour. Take a mock test right from this card.", cls: "card demo-tour", isTourCard: true },
      { text: "Mock test", cls: "cheat-head", isTourCard: false },
    ])
    const el: any = findTarget("Mock test")
    expect(el).not.toBeNull()
    expect(el.textContent).toBe("Mock test")
    expect(els[0]).not.toBe(el)
  })

  it("supports sel: selector finds", () => {
    const q: any = { textContent: "Good evening.", className: "thead" }
    ;(globalThis as any).document = { querySelectorAll: () => [], querySelector: () => q }
    const el: any = findTarget("sel:.thead h1")
    expect(el).not.toBeNull()
    expect(el.textContent).toBe("Good evening.")
  })

  it("returns null when nothing matches", () => {
    installDoc([{ text: "nothing here", cls: "", isTourCard: false }])
    expect(findTarget("Mock test")).toBeNull()
  })
})
