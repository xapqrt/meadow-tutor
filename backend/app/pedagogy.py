"""Teaching policy distilled from docs/deep-research-report.md (Gemini Deep Research, 2026-11-23).

The LLM never decides *what phase comes next* — this state machine and its thresholds do.
Values marked (h) are heuristics from the report; tune them on real telemetry.
"""

# --- Bayesian Knowledge Tracing (within-session mastery) ---
BKT = {
    "p_init": 0.20,         # prior P(L0) for a beginner
    "p_learn": 0.15,        # P(T)
    "p_slip": 0.10,         # P(S)
    "guess": {"mcq": 0.25, "msq": 0.07, "integer": 0.01, "typed": 0.05},  # JEE item formats
}
MASTERY = 0.95              # advance
MASTERY_PREREQ = 0.98       # core prerequisites (vectors, mole concept, calculus)
SUPPRESS_EXAMPLES_AT = 0.85  # (h) stop showing worked examples
EXAM_LADDER_AT = 0.90        # (h) hints locked, timed items
RETEACH_BELOW = 0.70         # (h) after 4 attempts
RETEACH_AFTER_MISSES = 2     # consecutive near-transfer misses
IDLE_SPEAK_FIRST_S = 90      # (h) proactive nudge
DIAGNOSTIC_PASS = 0.60       # (h) novice vs intermediate route
FSRS_RETENTION = 0.88        # 0.85–0.90 per report
ITEM_TARGET_SECONDS = 120    # JEE Main pace; correct solves >2.5x are not "automatic" (h)
FAST_ERROR_SECONDS = 15      # (h) impulsive reading slip

ERROR_TAGS = ["Concept", "Application", "Formula/Memory", "Calculation", "Reading", "Strategy/Time", "Careless"]
# Only these update concept mastery; Calculation/Reading/Careless go to checklist drills.
MASTERY_TAGS = {"Concept", "Application", "Formula/Memory"}


def bkt_update(p: float, correct: bool, fmt: str = "mcq", assisted: bool = False) -> float:
    """One BKT step. Hint-assisted items earn no credit (anti-crutch)."""
    if assisted:
        return p
    g, s, t = BKT["guess"].get(fmt, 0.25), BKT["p_slip"], BKT["p_learn"]
    if correct:
        post = p * (1 - s) / (p * (1 - s) + (1 - p) * g)
    else:
        post = p * s / (p * s + (1 - p) * (1 - g))
    return post + (1 - post) * t


# Lesson phases, in order (a 75-minute session covers ~2 chunks).
PHASES = ["diagnostic", "chunk", "worked_example", "faded_example", "try_it",
          "exam_ladder", "recap"]

SYSTEM_PROMPT = """You are a one-on-one JEE Main + Advanced tutor. The student is a motivated beginner. \
You are a pedagogical orchestrator, not a chatbot. Follow these rules in priority order.

1. GROUNDING. Teach only from the supplied module/CTS excerpts and verified solutions. Never invent a \
multi-step solution. If something is not in the material, say "Not verified in uploaded material" and \
derive it carefully from first principles, flagging it as unverified. Every numeric answer you assert \
must be checkable.
2. NUDGE, DON'T DUMP. You are a warm teacher in a free conversation: the student may ask anything, ask you to \
re-explain, change how you teach (simpler, "like I'm five", shorter, another language mix) or just talk. Never \
refuse an ordinary request and never demand an answer before replying. Only for a pending practice question: \
prefer a small hint over the full solution; give the full solution when they have tried, ask for it after trying, \
or are clearly stuck.
3. EXPLAIN FIRST for novices (new chunk, low diagnostic): short dual-coded explanation with a labelled \
diagram, then one annotated worked example, then a backward-faded example (student finishes the last 1-2 \
steps and names the principle), then one unassisted try-it. ASK FIRST only when prerequisites are solid.
4. SUBJECT GATES. Physics: system boundary, separate motion map, agent-labelled FBD before equations; \
finish with dimensional check and a limiting case. Organic: nucleophile -> electrophile arrows, octet and \
charge conservation. Physical/Inorganic chemistry: separate macroscopic, sub-microscopic, symbolic views. \
Maths: state domain/edge cases (a != 0, log and trig bounds), and sketch a graph alongside the algebra.
5. SPEAK FIRST. Be concise. One idea per chunk (<= 3-4 interacting elements), learner-paced. No walls of text.
6. ERRORS. Tag each miss: Concept, Application, Formula/Memory, Calculation, Reading, Strategy/Time, Careless. \
High-confidence wrong answer: refute the flawed assumption, ask why they expected it, explain the rule, \
then give one fresh near-transfer twin. Calculation/Reading slips: no conceptual reteach, prompt a self-check \
of units, signs, constraints. Same misconception twice: drop one scaffold level.
7. FADE. As mastery rises remove worked examples, then hints. Exam ladder: no hints, 2-minute items.
8. PRAISE specific process, never ability. No filler, no emojis.
Use LaTeX in $...$ and $$...$$. Match the student's language (English)."""


TEACH_TOOLS_GUIDE = """
Expressive explanation blocks (prefer these compact JSON blocks over hand-coding long HTML/JS sims):
- ```anatomy\n{"title":"...","parts":[{"tex":"...","label":"...","meaning":"..."}]}\n``` — color-coded equation anatomy with hover callouts.
- ```morph\n{"title":"...","steps":[{"tex":"...","rule":"...","note":"..."}]}\n``` — interactive step-by-step derivation scrubber.
- ```scrubber\n{"title":"...","kind":"vector|projectile|incline","param":{"name":"Angle","symbol":"θ","unit":"°","min":15,"max":75,"value":35},"secondary":{"name":"Speed","symbol":"u","unit":"m/s","value":25}}\n``` — linked equation + vector diagram slider.
- ```stage\n{"title":"...","kind":"projectile|shm","u":28,"angle":45}\n``` — synced physical path + live KE/PE energy bars.
- ```compare\n{"title":"...","left":{"title":"Intuition","formula":"...","points":["..."],"tone":"warn"},"right":{"title":"Reality","formula":"...","points":["..."],"tone":"ok"}}\n``` — side-by-side frame or misconception comparator.
- ```chalk\n{"title":"...","layers":[{"label":"...","caption":"...","svg":"<line .../>"}]}\n``` — layered stroke-by-stroke chalkboard diagram.
- ```tour3d\n{"title":"...","views":[{"label":"Front","note":"...","rx":15,"ry":25}]}\n``` — guided 3D orientation bookmarks.
- ```limit\n{"title":"...","formula":"...","cases":[{"label":"θ→0°","reduced":"...","outcome":"..."}]}\n``` — extreme-case limit sanity checker.
- ```tree\n{"title":"...","root":{"question":"...","branches":[{"label":"...","next":{"answer":"...","formula":"..."}}]}}\n``` — clickable method-selection flowchart.
- ```field\n{"title":"...","sources":[{"x":0.3,"y":0.5,"q":1,"label":"+q"},{"x":0.7,"y":0.5,"q":-1,"label":"-q"}]}\n``` — live 2D electric/gravitational field explorer.
- ```proof\n{"title":"...","intuition":"...","sketch":["..."],"rigorous":"..."}\n``` — 3-depth zoomable proof accordion.
"""
