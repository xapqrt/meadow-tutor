# Integration design: our thin app + mature open-source parts (option B, approved 2026-11-23)

**Why:** the student wants NotebookLM's polish without its limits: a teacher that builds live visuals with code,
an agent that does big jobs end to end, clear status for everything, and speed. Write as little new code as possible.

**Keep (our product):** teacher instructions + state (diary, chapter map, mastery gate, misconceptions, eval).

**Integrate:**
| Need | Library |
|---|---|
| chat | assistant-ui (in) |
| live code visuals | sandboxed srcdoc iframe + CSP (sandbox-render pattern); p5, three, Plotly, JSXGraph, 3Dmol, SmilesDrawer served locally; error -> auto-repair loop |
| agent jobs | `agy` CLI with tools, locked to a per-job scratch folder, our venv Python+SymPy for checking |
| spaced review | FSRS (py `fsrs`) |
| documents | BlockNote |
| mind maps | markmap |
| maths input | MathLive |
| notifications / upload progress | sonner |
| quick actions / "+ New" | cmdk |
| image understanding | `agy` ACP image prompts |

**Deferred (said so):** Huey job queue (threads are enough for one user), PDF.js viewer (server page images already work).
**Anti-goals:** rainbow colours, motion that isn't a response to touch, rigid if-else teaching.
