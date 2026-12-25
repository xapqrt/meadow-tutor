import { describe, expect, it } from "vitest"
import { normalizePanicPlan } from "../src/SarvamPanic"

// The panic-plan adapter: worst topics first, script lines optional.
describe("normalizePanicPlan", () => {
  it("passes through steps and a script", () => {
    const n = normalizePanicPlan({
      minutes: 20,
      steps: [
        { n: 1, topic: "Thermodynamics", risk: 4.5, line: "Thermodynamics pe 3 minute: sabse badi galti dohrao." },
        { n: 2, topic: "Kinematics", risk: 2, line: "Kinematics pe 3 minute." },
      ],
      script: { lines: ["Namaste! Aaj ke 20 minute, chalo shuru karein.", "Ek quick sawaal: khud se poochho kyun."] },
    })
    expect(n).not.toBeNull()
    expect(n!.minutes).toBe(20)
    expect(n!.steps[0].topic).toBe("Thermodynamics")
    expect(n!.script).toEqual(["Namaste! Aaj ke 20 minute, chalo shuru karein.", "Ek quick sawaal: khud se poochho kyun."])
  })

  it("keeps plans without a script and rejects empties", () => {
    const n = normalizePanicPlan({ minutes: 10, steps: [{ n: 1, topic: "general", risk: 0, line: "Kuch urgent nahi: ek chhota recap kar lo." }] })
    expect(n).not.toBeNull()
    expect(n!.script).toBeUndefined()
    expect(normalizePanicPlan({ steps: [] })).toBeNull()
    expect(normalizePanicPlan(null)).toBeNull()
    expect(normalizePanicPlan("nope")).toBeNull()
  })
})
