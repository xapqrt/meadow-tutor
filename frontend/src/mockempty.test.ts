import { describe, expect, it } from "vitest"
import { mockHistoryEmptyState } from "./SarvamMockTest"

describe("mockHistoryEmptyState", () => {
  it("names the empty state for a fresh desk", () => {
    expect(mockHistoryEmptyState(0)).toContain("No mocks logged yet")
  })
  it("stays silent once mocks exist", () => {
    expect(mockHistoryEmptyState(3)).toBeNull()
  })
  it("stays silent when history never loaded", () => {
    expect(mockHistoryEmptyState(null)).toBeNull()
    expect(mockHistoryEmptyState(undefined)).toBeNull()
  })
})
