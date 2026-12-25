import { describe, expect, it } from "vitest"
import { featureLabel, normalizeProductMap } from "../src/SarvamProductMap"

describe("product-map adapter", () => {
  it("keeps string rows and their model lists, keyless included", () => {
    const n = normalizeProductMap({
      products: {
        voice_revision: ["saaras:v4", "sarvam-105b", "bulbul:v4-flash"],
        spaced_repetition: [],
        exam_countdown: "junk",
        bad: [7, null],
      },
    })
    expect(n.products).toEqual([
      { feature: "voice_revision", models: ["saaras:v4", "sarvam-105b", "bulbul:v4-flash"] },
      { feature: "spaced_repetition", models: [] },
    ])
  })
  it("returns empty on junk shapes and labels fall back cleanly", () => {
    expect(normalizeProductMap(null)).toEqual({ products: [] })
    expect(normalizeProductMap({ products: "nope" })).toEqual({ products: [] })
    expect(featureLabel("voice_revision")).toBe("Voice revision")
    expect(featureLabel("brand_new_feature")).toBe("brand new feature")
  })
})
