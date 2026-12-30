# 15-second demo: deck-build to review loop

One continuous take of the loop that makes Meadow Tutor a tutor: build a deck from a
chapter note, flip through it, then review what came due. Record at 1280x800 (or 390x844
for the mobile cut), 30 fps, screen + mic off, cursor visible. Every click below is
against the running app at http://127.0.0.1:8000 with the built-in mock study data.

| t | shot | action |
| --- | --- | --- |
| 0:00-0:02 | Study desk | Land on the desk. Nothing clicked yet: the mock-data note and Start tour button are on screen. |
| 0:02-0:05 | Flashcards page | Open Flashcards. Type a topic (Optics) and 10, hit Build. Cards appear with the source note on each. |
| 0:05-0:07 | Flip | Tap the top card: it flips with the tilt-in animation; the answer side carries the from-your-notes source line. |
| 0:07-0:09 | Review | Back on the desk, tap Review. One due card shows with N due in the header. Rate it Good. |
| 0:09-0:12 | Mock history | Tap the mock test card: the history rows show each score with the pacing tag (finished in X of Y min) and the up-or-down arrow vs the previous attempt; hit Copy on a result for a share text that carries the pacing line. |
| 0:12-0:15 | Caught up | The review view reads All caught up: N reviewed, then back to the desk for the last second. |

Record tips: hold each shot still for its full window (no drift), make the Build and
Review clicks the only fast moves, and let the flip animation play out fully before the
next cut. If the desk is empty on a fresh boot, the mock seed loads it automatically.
