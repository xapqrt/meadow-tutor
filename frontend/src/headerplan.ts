import type { SessionPlan } from "./api"

/** One-line header summary of today's plan, so a judge sees it without scrolling. */
export function headerPlanLine(plan: SessionPlan | null | undefined): string | null {
  if (!plan || !plan.steps.length) return null
  const n = plan.steps.length
  const spare = plan.spare > 0 ? ` + ${plan.spare} min spare` : ""
  return `${plan.minutes} min plan: ${n} step${n === 1 ? "" : "s"}${spare}`
}
