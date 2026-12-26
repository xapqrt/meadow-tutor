import React from "react"
;(globalThis as unknown as { React: typeof React }).React = React
import { describe, expect, it } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { Reader } from "../src/Reader"
import { analyse, outlineOf } from "../src/docnav"

const md = "# Title\n\nIntro.\n\n## First section\n\nBody one.\n\n## Second section\n\nBody two."

describe("outlineOf", () => {
  it("lists every heading top-down with depth from the shallowest", () => {
    expect(outlineOf(analyse(md)).map((x) => [x.id, x.depth])).toEqual([["h0", 0], ["h1", 1], ["h2", 1]])
  })
})

describe("Reader contents sidebar", () => {
  it("renders the outline the app sidebar lists, with every section target present in the body", () => {
    const html = renderToStaticMarkup(<Reader id={83} title="T" markdown={md} full />)
    expect((html.match(/data-id=/g) ?? []).length).toBe(3)
    for (const id of ["h0", "h1", "h2"]) expect(html).toContain(`data-at="${id}"`)
  })
})
