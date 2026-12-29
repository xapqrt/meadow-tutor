import { describe, expect, it } from "vitest"
import { drillHashFor } from "../src/SarvamMockTest"
import { drillTopicFromHash } from "../src/SarvamDrill"

describe("podium deep-link round-trip (card 76)", () => {
  it("drillHashFor output is readable by drillTopicFromHash", () => {
    expect(drillTopicFromHash(drillHashFor("Physics"))).toBe("Physics")
    expect(drillTopicFromHash(drillHashFor("Newton's Laws"))).toBe("Newton's Laws")
    expect(drillHashFor("Physics")).toBe("#drill-topic=Physics")
  })
})
