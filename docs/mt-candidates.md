# MT next-feature candidates (overnight fire 23:35 IST Fri Dec 25, MT-5 standing rule)

Harsh-scored 1-5 on the ops rubric (reach, novelty, hook, verifiability, history fit).
All three are NEW: none of the 21 existing Sarvam components or 25 routes covers them.

1. Session composer - one call that turns tonight's heatmap into an ordered,
   time-budgeted plan (recall -> practice -> teach-back rotation, weakest topic
   first, leftover minutes to the top topic). reach 4, novelty 4, hook 3,
   verifiability 5, history fit 4 = 20. BUILD.
2. Doubt chain deepener - each doubt spawns a 2-step follow-up chain with
   expected answers (mock-authored). reach 4, novelty 3, hook 3, verifiability 3,
   history fit 4 = 18. Next if time.
3. Curveback note diff - after a mistake, the minimal note rewrite tied to the
   diary row. reach 3, novelty 3, hook 3, verifiability 5, history fit 3 = 17.
   Parked.

# MT next-feature candidates, round 2 (overnight fire 01:05 IST Sun Dec 27, MT-5 standing rule)

Same rubric. None of these overlap the 28 existing features, the 3 scored Fri Dec 25,
or the focus-timer card (5cf296b).

1. Revision load balancer - splits a day's minutes across topics weighted by
   weakness x exam proximity (heatmap weakness per topic + days to that topic's
   exam), remainder absorbed by the top topic, total always equals the budget.
   reach 4, novelty 3, hook 4, verifiability 5, history fit 5 = 21. BUILD.
2. Exam run-rate projector - from cards seen, target cards and days to the exam,
   computes required daily card rate vs the last week's actual pace and the
   shortfall. reach 4, novelty 3, hook 4, verifiability 5, history fit 4 = 20. BUILD.
3. Streak-breaker re-entry plan - after a broken focus-streak, a 3-day ramp plan
   sized to the last good session lengths. reach 3, novelty 3, hook 4,
   verifiability 4, history fit 3 = 17. PARKED.

# MT next-feature candidates, round 3 (overnight fire 23:30 IST Sun Dec 27, MT-5 standing rule)

Same rubric. None overlap the 32 existing features, rounds 1-2, the focus timer,
level-up card + confetti (5d91779), or the guided demo tour (163d800).

1. Confidence calibration tracker - from predicted vs actual scores per topic,
   the mean gap and an overconfident / calibrated / underconfident verdict, so
   the student sees where self-estimation drifts. reach 4, novelty 4, hook 4,
   verifiability 5, history fit 4 = 21. BUILD.
2. Interleaving mixer - one practice round whose slots are spread round-robin
   across topics proportional to weakness weights, so same-topic items never
   bunch up. reach 4, novelty 4, hook 3, verifiability 4, history fit 4 = 19. BUILD.
3. Mistake autopsy taxonomy - classify diary mistakes into concept-gap, slip
   and time-pressure kinds with per-topic counts and one corrective action.
   reach 3, novelty 3, hook 3, verifiability 5, history fit 3 = 17. PARKED.

# MT next-feature candidates, round 4 (overnight fire 23:30 IST Mon Dec 28, MT-5 standing rule)

Same rubric. None overlap the 37 existing features (incl. the mock-test family),
rounds 1-3, the focus timer, level-up card, demo tour or confetti.

1. Weakness delta tracker - compares a topic's weakness before and after a
   focused drill and answers did the practice actually work (improved / stuck
   / worse per topic, best and worst movers). reach 4, novelty 4, hook 4,
   verifiability 5, history fit 4 = 21. BUILD.
2. Exam-eve triage - when hours left are fewer than hours needed, keeps topics
   by marks-per-hour value density and names what is dropped and what it costs.
   reach 4, novelty 4, hook 5, verifiability 4, history fit 4 = 21. BUILD.
3. Time-per-question budget coach - from mock-postmortem timing, a per-question
   minute budget per section. reach 3, novelty 3, hook 4, verifiability 4,
   history fit 4 = 18. PARKED.


# MT next-feature candidates, round 5 (overnight fire 23:30 IST Tue Dec 29, MT-5 standing rule)
1. Spaced review scheduler - next drill date per topic from the last drill verdict;
   improved gaps double (3, 6, 12... cap 30), stuck waits 2, worse re-drills the next
   day; due-today list ordered worst-first. reach 5, novelty 3, hook 4, verifiability 5,
   history fit 5 = 22.
2. Mock volatility tracker - mean, spread and first-half vs second-half trend over the
   mock history; a wide spread reads as shaky level, not one bad day. reach 4,
   novelty 4, hook 4, verifiability 4, history fit 4 = 20.
3. Topic dependency unblock order - when a downstream topic keeps failing, name the
   prerequisite to fix first from a static concept map. reach 3, novelty 3, hook 3,
   verifiability 3, history fit 4 = 16.

Built: 1 and 2.

# MT next-feature candidates, round 6 (candidate-hunt standing rule, 0600 fire Wed Dec 30 2026)
1. Per-subject accuracy map - right/total aggregation across logged exams in
   mock-test/history, weakest-first accuracy chips on the mock card. reach 4,
   novelty 3, hook 4, verifiability 5, history fit 5 = 21. BUILT this fire.
2. Time-sink tags on the postmortem - questions taking over 2x the median
   seconds get a time-sink tag beside the timing bars. reach 3, novelty 4,
   hook 4, verifiability 4, history fit 4 = 19.
3. Streak-freeze forecast - names when the next 7-day freeze lands from the
   streak math. reach 3, novelty 3, hook 3, verifiability 4, history fit 4 = 17.

# MT next-feature candidates, round 6 (overnight fire 23:30 IST Wed Dec 30, MT-5 standing rule)
1. Card leech detector - flags cards failed on 3 or more of their last five reviews;
   rewrite it or demote it. reach 4, novelty 4, hook 4, verifiability 5, history fit 4 = 21.
2. Mistake recurrence tracker - same topic flagged twice inside a 7-day window means
   the fix did not stick; per-topic counts, worst first. reach 4, novelty 3, hook 4,
   verifiability 5, history fit 4 = 20.
3. Target-gap planner - from the target score and the mock trajectory, per-subject
   marks needed each week. reach 4, novelty 3, hook 3, verifiability 4, history fit 4 = 18.

Built: 1 and 2.

# MT next-feature candidates, round 7 (overnight fire 23:30 IST Thu Dec 31, MT-5 standing rule)
1. Topic rust detector - flags topics with no drill for stale_days, ordered by days
   idle, last verdict attached; the rust list. reach 5, novelty 3, hook 4,
   verifiability 5, history fit 5 = 22.
2. Section strategy simulator - paper attempt order by marks-per-minute, partial
   credit when the clock runs out mid-section, skipped sections named with marks
   forgone. reach 4, novelty 4, hook 4, verifiability 4, history fit 4 = 20.
3. Syllabus coverage heatmap - drilled topics vs a static syllabus map, coverage per
   subject and the gap list. reach 4, novelty 3, hook 4, verifiability 4, history
   fit 4 = 19.

Built: 1 and 2.

# MT next-feature candidates, round 8 (overnight fire 23:30 IST Fri Jan 1, MT-5 standing rule)
1. Score trend projector - least-squares line over dated mock history projected to
   exam day, slope named, up/flat/down verdict. reach 5, novelty 3, hook 5,
   verifiability 4, history fit 4 = 21.
2. Confidence crosscheck - topics rated confident whose drills still went badly;
   the overconfidence list, biggest gap first. reach 4, novelty 3, hook 5,
   verifiability 4, history fit 3 = 19.
3. Session-length optimizer - accuracy vs minutes-in-session curve, best session
   length named. reach 3, novelty 3, hook 4, verifiability 4, history fit 4 = 18.

Built: 1 and 2.
