import { describe, expect, it } from "vitest"
import { normalizeCheatSheet } from "../src/SarvamCheatSheet"

// The cheat-sheet adapter: both provider shapes (sectioned sheets and the
// flat bullets+formulas mock) flow through normalizeCheatSheet.
describe("normalizeCheatSheet", () => {
  it("passes through sectioned sheets", () => {
    const n = normalizeCheatSheet({
      topic: "Thermodynamics",
      sections: [
        { title: "Must know", points: ["Zeroth law defines temperature.", "Entropy never decreases in a closed system."] },
        { title: "Formulas", points: ["dS = dQ/T"] },
      ],
    })
    expect(n).not.toBeNull()
    expect(n!.sections.length).toBe(2)
    expect(n!.sections[1].points[0]).toBe("dS = dQ/T")
  })

  it("reshapes flat bullets + formulas into sections", () => {
    const n = normalizeCheatSheet({ bullets: ["Mock bullet 1", "Mock bullet 2"], formulas: ["PV = nRT"] }, "Kinematics")
    expect(n).not.toBeNull()
    expect(n!.topic).toBe("Kinematics")
    expect(n!.sections[0].title).toBe("Must know")
    expect(n!.sections[1].points).toEqual(["PV = nRT"])
    expect(normalizeCheatSheet(null)).toBeNull()
    expect(normalizeCheatSheet({ bullets: [] })).toBeNull()
  })
})
