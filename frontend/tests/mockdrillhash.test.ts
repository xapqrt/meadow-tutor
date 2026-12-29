import { describe, expect, it } from "vitest"
import { drillHashFor } from "../src/SarvamMockTest"
import { drillTopicFromHash } from "../src/SarvamDrill"

describe("drillHashFor (card 71)", () => {
  it("writes the #drill-topic hash the drill card parses back", () => {
    expect(drillHashFor("Kinematics")).toBe("#drill-topic=Kinematics")
    expect(drillTopicFromHash(drillHashFor("Kinematics"))).toBe("Kinematics")
  })
  it("encodes spaces so a multi-word subject round-trips", () => {
    const h = drillHashFor("Laws of Motion")
    expect(h).toBe("#drill-topic=Laws%20of%20Motion")
    expect(drillTopicFromHash(h)).toBe("Laws of Motion")
  })
})
