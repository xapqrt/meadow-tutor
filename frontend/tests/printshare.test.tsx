import React from "react"
import { afterEach, describe, expect, it } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { readFileSync } from "node:fs"
import { Reader } from "../src/Reader"
import { shareOrCopy } from "../src/share"

type ShareFn = (d: { title: string; url: string }) => Promise<void>
const realNav = (globalThis as unknown as { navigator?: { share?: ShareFn } }).navigator

const setNav = (nav: { share?: ShareFn } | undefined) => {
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: nav })
}

afterEach(() => {
  setNav(realNav)
})

describe("shareOrCopy", () => {
  it("uses the native share sheet when the device has one, passing title and url", async () => {
    let got: { title: string; url: string } | null = null
    setNav({ share: async (d) => { got = d } })
    expect(await shareOrCopy("Oscillations", "https://mt.local/#/c/1")).toBe("shared")
    expect(got).toEqual({ title: "Oscillations", url: "https://mt.local/#/c/1" })
  })

  it("falls through to a copied link when the sheet is missing or cancelled, never throwing", async () => {
    setNav(undefined)
    // no document in this environment: copyText reports failure, so the outcome is none, not an exception
    expect(await shareOrCopy("Oscillations", "https://mt.local/#/c/1")).toBe("none")
    setNav({ share: async () => { throw new Error("user cancelled") } })
    expect(await shareOrCopy("Oscillations", "https://mt.local/#/c/1")).toBe("none")
  })
})

describe("reader print + share pass", () => {
  it("the reader bar carries a Share button with a label", () => {
    const html = renderToStaticMarkup(<Reader id={1} title="Oscillations" markdown={"# Wave basics\n\nSimple harmonic motion.\n\nProblem 1. Find the period.\n\n[[solution]]\nT = 2s."} full={false} />)
    expect(html).toContain("aria-label=\"Share this chapter\"")
    expect(html).toContain(">Share</span>")
  })

  it("the share handler prefers the sheet and falls back to the clipboard util", () => {
    const src = readFileSync(new URL("../src/Reader.tsx", import.meta.url), "utf8")
    expect(src).toContain("shareOrCopy(title, url)")
    expect(src).toContain("import { shareOrCopy } from")
    const util = readFileSync(new URL("../src/share.ts", import.meta.url), "utf8")
    expect(util).toContain("copyText")
  })

  it("the stylesheet ships the print block: chrome hidden, ink stays dark on white", () => {
    const css = readFileSync(new URL("../src/App.css", import.meta.url), "utf8")
    expect(css).toContain("@media print")
    expect(css).toContain(".rbar, .rtoc, .rprog, .rfind, .rback, .rresume { display: none !important; }")
    expect(css).toContain(".topbar, .side-toggle, .side-scrim, .pane.left { display: none !important; }")
    expect(css).toContain(".sheethead .acts { display: none !important; }")
    expect(css).toContain("@page { margin: 14mm; }")
  })
})
