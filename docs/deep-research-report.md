
Conversation with Gemini
I'm building a personal AI tutor for JEE Main + Advanced (Physics, Chemistry, Maths). The student is a beginner-to-intermediate learner with 3+ hours a day. They upload a chapter's module, CTS (class test sheet) questions and solutions, and then just say "teach me this chapter". The AI must run the whole lesson itself.



Research and give me a rigorous, evidence-based teaching blueprint. For every recommendation, cite the study or source and say how strong the evidence is. Cover:



Learning science that actually works for STEM problem-solving. Retrieval practice, spaced repetition, interleaving, worked-example fading, cognitive load theory, dual coding, mastery learning, self-explanation, productive failure, the expertise-reversal effect, desirable difficulties, and error-driven learning. For each: effect size, when it helps, when it backfires, and the exact way to apply it in a one-on-one AI lesson.


2. The ideal lesson loop for ONE JEE chapter. Give a minute-by-minute template for a 60–90 minute session: diagnostic pre-test, concept chunking size, when to explain vs ask first, worked example, then try-it, feedback, then the exam-style question ladder, then recap, then spaced review. Say how long each concept chunk should be and when to fade scaffolding.



3. How top JEE teachers and toppers actually learn. Methods used by strong coaching faculty and AIR top-100 students: first principles vs shortcut formulas, error logs, PYQ (past-year question) strategy, how many questions per concept, how to handle conceptual vs numerical questions, time management, and how to avoid the illusion of competence.



4. Subject-specific teaching strategies. Physics: modeling, free-body diagrams, limiting cases, dimensional analysis, simulations and misconceptions. Chemistry: physical (numerical), organic (mechanism-based reasoning, not memorization) and inorganic (structure-based memory, mnemonics, patterns). Maths: pattern recognition, proof intuition, graphical thinking, algebraic fluency.



5. How to use a coaching module plus CTS questions. How to turn existing questions into worked examples, near-transfer variants and far-transfer variants. How to sequence difficulty and generate good distractors for MCQ/MSQ/integer-type questions. How to detect and remediate misconceptions from a student's wrong answers.



6. What the best AI tutors get right and wrong. Khanmigo, Duolingo Max, Synthesis, Brilliant, NotebookLM, Study AI, Socratic and similar. Include the evidence from AI-tutoring RCTs (the Harvard physics AI tutor study, Stanford Tutor CoPilot, the Wharton "Generative AI can harm learning" study, Bastani et al.) and the design lessons: how to avoid giving away answers, over-reliance and hallucinated explanations.



7. Visual and interactive teaching. Which concepts benefit most from animation or interactive simulation (PhET evidence), and which interactive formats help most: sliders, predict-then-reveal, drag-and-drop, step-through derivations. Include the evidence on animation vs static diagrams.



8. Metrics and adaptivity. How to estimate mastery (Bayesian Knowledge Tracing, FSRS, item response theory), when to move on or reteach, and what to track (error types, time per question, confidence calibration).



9. A concrete "algorithm" at the end. A prioritized, step-by-step decision procedure an AI tutor can follow, written as rules (if the student does X, do Y). Keep it short enough to turn into a system prompt.



Prefer primary sources and meta-analyses (Hattie, Dunlosky et al., Roediger, Sweller, Mayer, Bjork, Chi, Kapur, Koedinger, Bloom). Flag anything that is popular but poorly supported. Format: headed sections, tables where useful, then a one-page summary. Think JEE, not generic education.

Here's my plan to tackle that topic. Let me know if you need to make changes.

 JEE AI Tutor Evidence Blueprint 
Research Websites
(1) Synthesize primary studies and meta-analyses (e.g., Hattie, Dunlosky et al., Roediger, Sweller, Mayer, Bjork, Chi, Kapur, Koedinger, Bloom) on STEM learning science—specifically retrieval practice, spaced repetition, interleaving, worked-example fading, cognitive load theory, dual coding, mastery learning, self-explanation, productive failure, expertise-reversal effect, desirable difficulties, and error-driven learning—documenting:
(a) reported effect sizes, evidence quality ratings, and popular but poorly supported educational myths
(b) boundary conditions, prior-knowledge interactions, and failure modes where each strategy backfires
(c) empirical timing benchmarks for diagnostic pre-testing, concept chunking sizes, explain-first versus ask-first (productive failure) sequencing, and scaffolding-fade schedules in 60-to-90-minute tutoring sessions
(2) Evaluate experimental RCTs on generative AI tutoring (including the Harvard physics AI tutor study, Stanford Tutor CoPilot, and the Wharton/Bastani et al. study) alongside architectural reviews of Khanmigo, Duolingo Max, Synthesis, Brilliant, NotebookLM, Study AI, and Socratic to extract design principles and guardrails against premature answer revelation, cognitive offloading/over-reliance, and mathematical or scientific hallucinations.
(3) Assess empirical evidence on visual and interactive STEM pedagogy, examining PhET simulation trials, Mayer's multimedia and cognitive load studies comparing animations with static diagrams, and the learning gains of specific interactive formats (sliders, predict-then-reveal, drag-and-drop, step-through derivations) across abstract and spatial concepts.
(4) Investigate JEE Main and Advanced preparation practices used by top coaching faculty and AIR top-100 rankers, examining first-principles derivation versus shortcut heuristics, PYQ integration workflows, structured error-log methodologies, problem volume calibration per concept, conceptual-versus-numerical balancing, exam pacing strategies, and techniques to counter the illusion of competence.
(5) Collect evidence-based, subject-specific STEM teaching methods and misconception catalogs tailored to JEE curricula:
(a) Physics: physical modeling, free-body diagrams, limiting-case checks, dimensional analysis, simulation integration, and high-frequency conceptual errors
(b) Chemistry: quantitative problem structuring for physical chemistry, electron-pushing mechanism reasoning for organic chemistry, and periodic/structural pattern frameworks and mnemonics for inorganic chemistry
(c) Mathematics: structural pattern recognition, intuitive proof scaffolding, graphical-algebraic dual representation, and symbolic manipulation fluency
(6) Research pedagogical task-design methods for transforming uploaded coaching modules and Class Test Sheets (CTS) into adaptive curricula, covering conversion of solved problems into faded worked examples, construction of near-transfer and far-transfer item variants, difficulty laddering, generation of diagnostic distractors for JEE MCQ/MSQ/integer formats, and automated misconception inference from wrong answers.
(7) Compare quantitative learner-modeling and scheduling frameworks—Bayesian Knowledge Tracing (BKT), Item Response Theory (IRT), and FSRS—alongside behavioral telemetry (error-type classification, response latency, confidence calibration) to define empirical mastery and reteaching thresholds and distill them into a compact, prioritized if-then decision policy suitable for an AI system prompt.
Analyze Results
Create Report
Ready in a few mins
Start research

I've completed your research. Feel free to ask me follow-up questions or request changes.

JEE AI Tutor Evidence Blueprint
23 Nov, 10:44




Gemini is AI and can make mistakes.

JEE AI Tutor Evidence Blueprint
An Evidence-Based Blueprint for a Personal JEE Main and Advanced AI Tutor
To teach a beginner-to-intermediate JEE aspirant who studies three or more hours daily from uploaded coaching modules and Class Test Sheets (CTS), your AI tutor must operate as a stateful pedagogical orchestrator rather than an unconstrained conversational chatbot. Randomized controlled trials (RCTs) demonstrate that unguarded large language models (LLMs) boost assisted practice scores while harming unassisted exam performance—reducing scores by 17% on a subsequent closed-book test in a Turkish high-school mathematics RCT through cognitive offloading ("the crutch effect"). By contrast, a custom physics AI tutor at Harvard that embedded pre-authored step-by-step solutions and external scaffolding rules outside the prompt produced more than double the median immediate learning gain of an active-learning lecture (0.63–1.3 standard deviations) in less median time.   

The core architectural thesis of this blueprint is adaptive scaffolding tied to schema maturity: beginners lacking organized domain schemas require explicit dual-coded explanations and backward-faded worked examples (g = 0.48) before attempting independent problems, whereas advancing learners must have worked examples and hints systematically stripped away to avoid the expertise-reversal effect and force unassisted JEE transfer. Every uploaded module and CTS sheet should be parsed into verified micro-skills tracked inside sessions via Bayesian Knowledge Tracing (BKT, targeting P(mastery) ≥ 0.95) and scheduled across days via the Free Spaced Repetition Scheduler (FSRS).   

Two evidentiary boundaries govern how confidently these recommendations transfer to JEE preparation. First, most effect sizes in Section 1 come from laboratory experiments or Western school and university cohorts rather than Indian engineering-entrance prep, and a 2025 meta-analysis found that retrieval-practice evidence in mathematics specifically remains inconclusive compared with verbal domains. Second, JEE-specific coaching norms—such as target question volumes per chapter, timed skip rules, and mistake-notebook workflows—reflect practitioner and topper consensus rather than randomized trials. This blueprint synthesizes peer-reviewed cognitive science with structured JEE coaching practice while flagging popular educational myths—including learning styles and unguided discovery—that erode exam readiness.   

1. Learning Science for STEM Problem-Solving
Building an AI tutor on generic study folklore wastes scarce JEE preparation hours. Cognitive and educational psychology establish clear effect sizes, boundary conditions, and failure modes across twelve foundational mechanisms.

Strategy	Key Evidence & Effect Size	Evidence Strength	When It Helps	When It Backfires	Exact 1-on-1 AI Tutor Application
Retrieval Practice	
g = 0.61 vs. alternatives; 0.40–0.88 in classrooms; g = 0.14 vs. elaborative encoding

Strong (general); Inconclusive in math specifically

Effortful, reasonably successful recall paired with corrective feedback

Pure novices with zero schema; repeated unguided failures without feedback

Open every session with unassisted formula/concept recall before showing module hints.

Spaced Repetition	
d = 0.85 verbal; 0.58–0.85 in classrooms; g = 1.01 spaced retrieval

Strong (multiple meta-analyses across 100+ years)

Long-term exam retention across weeks and months

Spacing too wide before initial encoding stabilizes; appears worse on immediate checks

Schedule failed CTS/PYQ triggers via FSRS when recall probability nears target retention, allowing relearning after lapses.

Interleaving	
0.39–0.66 across 3 meta-analyses; g = 0.42 overall, small in math

Moderate (strong for category discrimination; smaller in pure math)

Discriminating which law, substitution, or mechanism applies across mixed problem types

Introduced before basic procedures are learned; slows initial practice

Keep first 2–3 drills per sub-skill blocked, then mix prior-chapter problems into the exam ladder.

Worked-Example Fading	
g = 0.48 in math (55 RCTs); backward fading beats example–problem pairs

Strong (cognitive load & math RCTs)

Initial skill acquisition when working memory is overloaded

Experienced learners (expertise reversal); pairing with excessive prompts can dilute gains

Show 1 annotated illustration, then 1 backward-faded item (student supplies final steps), then an independent problem.

Cognitive Load Theory (CLT)	
Multimedia load effects d = 0.48–1.66 (coherence, segmenting, modality)

Strong (experimental & meta-analytic)

Multi-element STEM derivations exceeding working memory limits

Over-explaining steps that advanced learners already hold as integrated schemas

Segment explanations into learner-paced steps (d = 1.36) and embed labels directly onto diagrams (d = 0.48).

Dual Coding & Multimedia	
Functional visuals d > 0.50 vs. decorative d < 0.00; modality d = 1.17

Strong for CTML principles; Low for unguided mental imagery

Pairing concise diagrams/graphs with verbal reasoning

Decorative graphics, redundant audio + identical on-screen text, or unlabelled visual clutter

Pair every physics/chemistry/calculus concept with a clean, spatially integrated diagram or graph.

Mastery Learning	
d = 0.56 to d = 0.67 (16 meta-analyses); up to 2 SD in 1-on-1

Moderate–Strong (local tests can inflate d vs. standardized)

Cumulative STEM chains (e.g., Mole Concept → Electrochemistry)

Low cutoffs advance unready learners; unoptimized drilling wastes up to 58% of practice

Gate progression at unassisted BKT P(mastery) ≥ 0.95 (0.98 for core prerequisites).

Self-Explanation	
g = 0.55 (64 studies, 5,917 learners)

Moderate–Strong

Concurrent prompts asking why a step works or why an incorrect step fails

Open-ended essays on every step tire students; smaller benefit vs. other active strategies

Use concise principle prompts or explanation menus ("Which conservation law applies here?").

Productive Failure	
g = 0.44 (Sinha & Kapur, 2021); d = 0.39 across 3 meta-analyses

Moderate (requires structured consolidation)

Conceptual transfer when students have enough prior math/physics to explore

Pure novices with zero relevant concepts who resort to blind trial-and-error

Give a brief struggle prompt on novel extensions only if prerequisites pass, then contrast attempt with canonical model.

Expertise-Reversal Effect	
Longitudinal flips from d = +0.38/+1.08 (novice) to d = -0.33/-1.22 (expert)

Strong (replicated across formats & 2025 meta-analysis)

Dynamically stripping scaffolding as prior knowledge rises

Serving verbose explanations and worked examples to learners who already mastered the skill

Run a 3-item diagnostic; if passed, skip introductory theory and worked examples and jump to Level-2/Advanced items.

Desirable Difficulties	
Conceptual synthesis of spacing, interleaving, generation, variation

Strong (when calibrated to learner readiness)

Slowing practice intentionally to distinguish learning from immediate performance

Undesirable difficulties: overwhelming working memory or failing without corrective feedback

Disable hints on mixed exam sets and warn learners that productive struggle feels harder than blocked fluency.

Error-Driven Learning	
Pretesting large effect (β = -0.47); interactive error focus b = 0.17/hr

Strong (lab & classroom)

Related pre-instruction guesses + immediate refutation on high-confidence errors

Completely unrelated guesses; passive lecturing on errors without student interaction

Collect a confidence rating before revealing CTS answers; target high-confidence errors (hypercorrection) with refutation.

  
Several popular study habits lack empirical backing and should be explicitly blocked by the AI tutor. Matching instruction to self-reported learning styles (such as visual, auditory, or kinesthetic VARK categories) fails controlled testing (r = 0.075 correlation between belief and evidence in higher-education surveys); every JEE student requires content-driven dual coding rather than style pigeonholing. Similarly, Dunlosky et al. (2013) rated passive rereading, highlighting/underlining, untrained summarization, keyword mnemonics, and unguided imagery for text as Low Utility, noting that highlighting can even impair higher-level inference. Asking beginners to discover core laws with minimal guidance also underperforms explicit instruction across 108 studies (d = -0.38), fixed expanding-interval spacing shows no consistent advantage over uniform spacing, and generic praise ("You're smart!") yields near-zero or negative learning effects compared with specific task and process feedback.   

2. The Ideal Lesson Loop for One JEE Chapter
Because an entire JEE chapter typically spans multiple days of practice, a learner studying 3+ hours daily should run 60–90 minute modular AI lessons (standardized below on a 75-minute template), cycling across sub-topics until chapter mastery is reached. Segmenting instruction into learner-controlled chunks generates substantial transfer improvements (d = 1.36).   

Time Block	Phase	Pedagogical Action & Content Scope	Scaffolding State
0:00 – 0:07 (7 min)	Diagnostic Pre-Test & Pre-Questions	
Deliver 3 unassisted items: 2 prerequisite checks (e.g., vector decomposition/calculus before Rotational Motion) plus 1 forward-looking concept pretest. Collect confidence ratings (Low/Med/High).

Zero hints. Routes learner into Novice vs. Intermediate track.

0:07 – 0:21 (14 min)	Concept Chunk 1: Core Model	
Size: 1 atomic concept (~3–4 interacting elements max). If Diagnostic < 60% (Novice heuristic): Explain first via pretraining (definitions/notation) and dual-coded diagram. If Diagnostic ≥ 60% (Intermediate heuristic): Ask first with a 3-min Productive Failure prompt, then consolidate.

High guidance (explicit model + labeled diagram).

0:21 – 0:33 (12 min)	Worked Example → Backward Fading → Try-It	
Walk through 1 annotated module Illustration. Follow immediately with 1 backward-faded variant where the student executes the final 1–2 steps and gives a 1-line principle justification, then 1 unassisted Try-It (Concept Application item).

Graduated fading: Full example → Final-step faded → Independent Try-It.

0:33 – 0:55 (22 min)	Concept Chunk 2 + Faded Loop	Run a second 10–12 min concept chunk + 10 min faded practice. (For a 60-min session, stop after Chunk 1 + longer ladder; for a 90-min session, add a 15-min Chunk 3.)	
Adaptive: Omit full worked example if Chunk 1 BKT reaches P(L) ≥ 0.85.

0:55 – 1:10 (15 min)	Exam-Style Question Ladder & Interleaving	
Serve 4–5 unassisted items escalating across JEE Main single-concept, CTS/Main numerical, JEE Advanced multi-concept/MSQ, and 1–2 interleaved problems from prior chapters. Enforce a strict 2-minute per-item timer.

Zero scaffolding during attempt. Process/self-regulation feedback after submission.

1:10 – 1:15 (5 min)	Error-Log Recap & Spaced Scheduling	
Student writes/confirms the 1-line trigger (cue pointing to the right method) for every error or low-confidence guess. Log tags and queue items into FSRS for subsequent days.

Metacognitive reflection.

  
Three operational rules govern pacing and scaffolding inside this loop. First, keep each explanatory concept chunk to 10–14 minutes (3–5 minutes of dual-coded micro-explanation punctuated by active checks) and isolate at most 3–4 novel interacting elements at once. Second, determine when to explain first versus ask first via the diagnostic gate: when prerequisite schemas are missing or classic misconceptions appear (e.g., impetus beliefs in mechanics), explain explicitly first with a refutation example (d = -0.38 penalty for unguided beginners); when prerequisites hold and the topic extends an existing model, ask first with a 3-minute Productive Failure attempt before contrasting the student's work against the canonical solution. Third, fade scaffolding on observed BKT mastery rather than a fixed clock—moving from full worked example to backward-faded example after one correctly self-explained illustration, dropping worked examples entirely once an engineering heuristic threshold of P(L) ≥ 0.85 is crossed, and locking out all hints during the Exam Ladder above P(L) ≥ 0.90 to block the Bastani crutch effect.   

3. How Top JEE Teachers and AIR Top-100 Students Learn
Evidence note: Unlike Section 1's meta-analyses, the practices below derive from coaching-faculty guides, mistake-journal systems, and documented AIR-100 preparation playbooks. They represent strong practitioner consensus aligned with deliberate practice (d = 0.79 in Hattie), spacing, and feedback rather than direct RCTs on JEE cohorts.   

Elite JEE instruction and AIR top-100 preparation prioritize sequenced problem volume paired with ruthless error auditing over passive lecture consumption. In a documented AIR-100 coaching framework, students target roughly 350 problems per major chapter distributed across multiple days—averaging 120–140 questions per day on normal days (150–170 on heavy days, 80–90 minimum on bad days), while reserving fresh morning blocks for hard rank-building problems and afternoons for deep module solving. Rather than jumping prematurely to Olympiad or advanced reference texts, top students follow a seven-stage sequence: (1) 100% of module Illustrations, (2) 100% of Concept Application drills, (3) early calibration with JEE Main and Advanced PYQs, (4) JEE Main module exercises, (5) JEE Advanced module exercises, (6) multi-concept problems, and (7) selective Olympiad extensions. Realistic chapter completion benchmarks in that framework are ≥80% Concept exercises, ≥85% Main PYQs, ≥65–70% Advanced PYQs, and ≥60% Advanced module. Crucially, PYQs are integrated mid-chapter to calibrate exam thinking immediately rather than postponed to year-end revision.   

To answer how many questions per concept a student needs, JEE practice pairs targeted micro-remediation with adaptive mastery rather than a fixed quota. Coaching guides recommend 3–5 targeted similar problems whenever a conceptual or unit-conversion gap surfaces—scaling across sub-topics to the ~350 chapter total—while intelligent-tutoring data shows that stopping once BKT confirms mastery prevents up to 58% wasted over-practice. Top faculty consistently enforce first principles over memorized shortcuts: deriving results from conservation laws, geometry, or reaction mechanisms before allowing special-case formulas, because JEE Advanced alters boundary conditions where plug-and-chug fails.   

Toppers handle conceptual versus numerical bottlenecks, time management, and the illusion of competence through four disciplined habits that your AI tutor should automate:

Trigger-Based Error Logging (30–40 Min Analysis per 100 Questions): Toppers analyze mistakes within 24 hours—spending 45–60 minutes dissecting a full-length mock. Effective logs record five concise fields: source ID, error tag (Concept, Application, Formula/Memory, Calculation, Reading/Interpretation, Strategy/Time, or Silly/Careless), first divergent step, a 1-line trigger (the exact cue in the question signaling the right approach), and scheduled cold re-attempts at 1 week and 1 month.   

Anti-Illusion Rule: Coaching mentors enforce a blunt diagnostic rule: if you had to read the solution to see why you erred, it was not a silly mistake. An entry is marked "fixed" only when the student independently solves a fresh, structurally similar question—never by rereading a solution. Healthy progress manifests as Conceptual/Formula errors falling while Calculation/Silly slips temporarily surface and are then eliminated via pre-submit checklists (units, signs, boundary conditions like a ≠ 0).   

Dual-Mode Time Caps: During deep learning, mentors cap unassisted struggle on a hard problem at 5–10 minutes (using the first 2–3 minutes to inventory applicable concepts and given data) before consulting a worked solution. During timed PYQ/CTS simulations, students enforce a strict 90-second to 2-minute skip rule to protect overall score selection.   

4. Subject-Specific Teaching Strategies
Generic Socratic dialogue underperforms in JEE prep because Physics, Chemistry, and Mathematics break down at different cognitive bottlenecks.

Physics: Modeling Instruction, FBDs, and Misconception Refutation
Physics Education Research (PER)—centered on David Hestenes's Modeling Instruction and the Force Concept Inventory (FCI)—demonstrates that conventional lecture-plus-plug-and-chug leaves at least half of students holding pre-Newtonian misconceptions. Before permitting algebraic manipulation, the AI tutor should enforce Hestenes's explicit model specification:   

System & Object Modeling: Require the student to define whether the target is a material particle, rigid body, or multi-body system and draw system boundaries.   

Kinematical Motion Map (Separate from Forces): Sketch positions, velocities, and accelerations separately from forces so kinematics and dynamics variables are never conflated.   

Interaction Map & Free-Body Diagram (FBD): Require the student to name the physical agent responsible for every force drawn, enforcing Newton's binary interaction view.   

Law Classification & Verification: Classify governing relations into kinematical, dynamical, or interaction/conservation laws. Once a symbolic expression is derived, require dimensional analysis and limiting-case checks (e.g., θ → 0° or M → ∞) before finalizing (expert-physicist heuristics rather than isolated RCT variables).   

Throughout mechanics and electromagnetism, the AI must actively probe Hestenes's FCI misconception taxonomy: impetus beliefs (thinking a thrown object carries stored "hit force"), active-force errors (assuming motion implies a net force in the direction of motion, or rest implies zero force), action-reaction asymmetry (assuming a heavier mass exerts a larger force), centrifugal phantom forces in inertial frames, and assuming rigid obstacles exert no normal force. Pair invisible-field and wave topics with interactive simulations (d = 0.83–1.14 in PhET physics studies).   

Chemistry: Johnstone's Triangle Across Physical, Organic, and Inorganic
Alex Johnstone's cognitive research shows that chemistry overwhelms novices when teachers mix three representational corners simultaneously: Macroscopic (observable color, phase, heat), Sub-microscopic (atoms, orbitals, 3D electron density), and Symbolic (equations, curved arrows, thermodynamic variables). The AI must introduce one or two levels at a time and explicitly bridge translations between them.   

Organic Chemistry (Mechanism-First + Calibrated Memory): Novices sort reactions by surface functional groups, whereas experts track electron sources (nucleophiles) to electron sinks (electrophiles). Enforce arrow-pushing rules: verify arrow type (2-electron curved vs. 1-electron fishhook vs. resonance), direction (electron-rich to electron-poor), octet compliance on second-row elements (C, N, O, F), formal-charge conservation, atom/hydrogen conservation, and discrete multi-step intermediates rather than illegal concerted shortcuts. Crucially, peer-reviewed chemistry education research flags "Organic chemistry is purely logical and requires no memorization" as a myth: IUPAC roots, trivial names, and empirical reagent selectivity are historical/empirical conventions that beginners cannot derive from scratch. Teach acidity/basicity trends (e.g., sp vs. sp² vs. sp³ hybridization and orthogonal lone-pair geometry traps) and stereochemical pathways from first principles, while drilling nomenclature and reagent roles via FSRS active recall.   

Physical Chemistry (Numerical & Graphical Translation): Link sub-microscopic particle collisions/equilibrium shifts to symbolic rate laws, thermodynamic sign conventions, and curves. Rely on backward-faded worked examples (g = 0.48) and automated unit/stoichiometric-factor checklists (practitioner method aligned with CLT/error logs).   

Inorganic Chemistry (Structure-Based Patterns vs. Mnemonics): Ground periodic trends and coordination chemistry across Johnstone's triangle—for instance, linking aqueous Cu²⁺ blue color (macro) to octahedral complex geometry (sub-micro) and crystal-field d-orbital splitting diagrams (symbolic). For empirical NCERT exceptions and reactions, note an important evidentiary split: Dunlosky et al. (2013) rated isolated keyword mnemonics as Low Utility, whereas Hattie's broader synthesis recorded d = 0.76 for mnemonics. The highest-reliability JEE approach uses structure-based patterns first and FSRS retrieval testing—rather than passive rereading or clever mnemonics alone—to lock in irreducible NCERT facts.   

Mathematics: Pattern Discrimination, Visual Intuition, and Algebraic Rigor
In mathematics, worked examples (g = 0.48), concurrent self-explanation (d = 0.28 advantage over problem-solving alone in an algebra ITS), and analyzing incorrect worked examples for lower-knowledge learners carry the strongest empirical backing.   

Pattern Recognition & Method Selection: JEE Maths problems rarely label the required technique. After establishing blocked fluency on an individual technique, deploy mixed interleaved sets to train trigger recognition (e.g., King's property symmetry vs. substitution in definite integrals), respecting Brunmair and Richter's (2019) finding that interleaving math gains are modest unless foundational steps are already secure.   

Graphical & Dynamic Function Thinking: Connect symbolic equations to manipulable graphs (e.g., dragging tangent lines or varying function parameters), an approach that produced significant mastery gains on mathematical functions in a 2026 PhET quasi-experimental study (N = 84).   

Proof Intuition & Algebraic Fluency: While "proof intuition" is central to JEE Advanced coaching, no controlled study in the available literature isolates proof-intuition training for competitive math; approximate it via concurrent principle prompts asking why an algebraic step or theorem hypothesis holds. Pair timed CTS drills for algebraic speed with mandatory boundary checks (a ≠ 0 on quadratics, logarithmic/inverse-trig domain constraints, extraneous root checks).   

5. Using Uploaded Coaching Modules and CTS Questions
Raw scanned coaching PDFs cause OCR garbling of tables, subscripts, and equations, triggering hallucinations. Before starting a lesson, the tutor's ingestion pipeline should chunk the module and CTS into clean 15–20 page slices, extract deterministic Markdown/LaTeX at temperature = 0.0, and index every Illustration, Concept Application problem, CTS question, and official solution into a structured skill graph.   

Transforming One Module/CTS Item Across the Learning Sequence
Grounded in Atkinson, Renkl, and Merrill (2003) and JEE sequencing, the AI should turn each core uploaded question into four instructional forms:   

Segmented Worked Example (from Module Illustrations): Break the uploaded solution into numbered steps with bolded principle headers (signaling d = 0.74) and labels placed directly alongside the diagram (spatial contiguity d = 0.48).   

Backward-Faded & Erroneous Variants (from Level-1 CTS): Hide the final 1–2 steps of a verified CTS solution and require the student to complete them and state the governing principle. For struggling beginners, present a flawed CTS attempt containing one realistic misconception and ask them to diagnose and repair the error.   

Near-Transfer Variants: Preserve the identical physical/mathematical model while perturbing numerical values, surface scenario, or which variable is unknown (e.g., solving for friction coefficient μ instead of acceleration a).   

Far-Transfer Variants (from PYQs / Level-2 CTS): Combine two chapter sub-skills, relax an idealizing constraint (smooth → rough, fixed → movable pulley), or convert a single-choice CTS problem into an integer-type or JEE Advanced Multiple-Select (MSQ) format.

Difficulty Sequencing and Misconception-Driven Distractors
Sequence practice strictly from single-skill direct recall → backward-faded/near-transfer → JEE Main PYQ / 2-step CTS → multi-concept JEE Advanced MSQ/Integer → cross-chapter interleaved synthesis. When generating MCQs or MSQs from open-ended module problems, enforce Haladyna, Downing, and Rodriguez's (2002) item-writing rules: ensure the stem passes the Cover-Up Rule (a student can state what is asked before seeing options), phrase stems positively (or BOLD/CAPS NOT/EXCEPT), move repeated wording into the stem, keep options grammatically parallel, mutually exclusive, and similar in length, and ban "All of the above" and "None of the above". Notably, Haladyna and Downing (1993) found only 1–8% of standardized test items achieved three truly effective distractors, so two strong misconception-backed distractors (three total options) outperform padded filler.   

For STEM distractor synthesis, Smith and Woodhead (2024) demonstrated on Eedi math data that asking an LLM directly for 3 distractors lags human teachers at reflecting real student errors. Instead, use an over-generate-and-verify pipeline: prompt the LLM to list 3–5 specific error paths first (sign flip, missing factor of 2, sin/cos swap, non-inertial frame omission, impetus trap), compute the exact wrong numerical value for each path in a deterministic solver, verify distinctness from the key, and tag each distractor with its misconception_id. For MSQs, ensure each option tests an independent condition; for Integer-type items, state rounding rules explicitly and drop guessing probability near zero.   

Detecting and Remediating Misconceptions from Wrong Answers
When a student selects distractor D_k or submits an intermediate expression matching a known error signature, withhold the full solution initially. First prompt the student to briefly explain why they chose that step (interactive error discussion drove a b = 0.17 per-hour learning slope in Metcalfe et al.); second, deliver a targeted refutation hint contrasting their flawed assumption against the physical/chemical/algebraic constraint—capitalizing on hypercorrection when confidence was high; third, require a corrected re-solve followed by one fresh near-transfer verification item.   

6. What the Best AI Tutors Get Right and Wrong: RCT Evidence & Design Lessons
Field trials published between 2024 and 2026 expose a decisive gap between AI tools built as answer engines and those engineered with pedagogical guardrails.

Empirical Evidence from AI-Tutoring RCTs (2024–2026)
Study & Context	Sample & Design	Main Quantitative Result	Critical Caveats & Limitations
Harvard Physics AI Tutor (Kestin et al., Sci. Rep. 2025)

N = 194 analyzed (316 pre-tests), crossover RCT vs. active-learning class	
Median post-score 4.5 vs. 3.5 (from 2.75 pre-test); 0.63 SD (linear), 0.73–1.3 SD (quantile); median 49 min vs. 60 min

Delayed retention and unassisted exam transfer were NOT measured (only immediate post-test); relied on pre-authored step-by-step solutions and external scaffolding.

Wharton / Turkey Math (Bastani et al., PNAS 2025)

~1,000 high-school math students, 3-arm RCT (Control, GPT Base, GPT Tutor)	
Assisted practice: +48% (Base), +127% (Tutor). Unassisted exam: -17% (-0.054, Base), ~0% (-0.004, Tutor)

Unguarded GPT Base caused a learning crutch without student awareness; GPT Tutor neutralized harm via teacher hints/solutions, though didn't beat textbook control; measured short-term exam. (Aug 2025 correction fixed affiliation only.)

Stanford Tutor CoPilot (Wang et al., 2024 preprint)

900 tutors, 1,800 K–12 students, live online math RCT	
+4 p.p. topic mastery (62% → 66%); +9 p.p. for lower-rated tutors; ~2 SD higher log-odds of guiding prompts

Projected full-year standardized test gain is small (0.024 SD); tutors flagged some non-grade-level suggestions; sample counts vary slightly across preprint versions.

Khanmigo Tennessee Trial (Oreopoulos & Low, NBER WP 35620, Aug 2026)

2-year cluster RCT, 18 middle schools, remedial math	
+1.3 national percentile ranks/term (0.06–0.08 SD/yr); ~0.14 SD for full-year active use

Similar to Khan Academy without AI; tested 2023 tutor as part of broader program. 96% tried it, but messaged it in only 17% of mistake sessions.

Low-Resource Field RCTs (De Simone et al., World Bank 2025; Henkel et al., 2024)

6-wk Nigeria Copilot after-school; 8-mo Ghana Rori (~1,000 students, preprint)	
+0.31 SD composite / +0.23 SD English (Nigeria); +0.37 SD math (Ghana)

Nigeria students worked in pairs with supervising teachers; baseline schooling differs sharply from JEE prep.

  
Scale context: Across education RCTs, 36% of effects are smaller than 0.05 SD (Kraft, 2020), making 0.20–0.37 SD field gains meaningful while cautioning against extrapolating >1.0 SD short-term quiz gains to long-term exam mastery.   

Commercial AI Tutors: What They Get Right and Wrong
Note: Feature claims below draw largely on vendor documentation and third-party EdTech reviews alongside community critiques; independent RCTs isolating specific commercial products other than Khanmigo remain scarce.   

Tool	What It Gets Right	What It Gets Wrong / JEE Limitations
Khanmigo	
Conservative "no-cheating" Socratic guardrails; asks before telling; privacy and transcript logging.

Can feel tedious under time pressure; occasional complex algebraic slips; passive chat resulted in 17% mistake engagement in NBER trial.

Duolingo Max	
"Explain My Answer" closes error loops immediately; low-stakes Roleplay + post-session actionable summaries.

Built for conversational languages (~4 fully tested), not symbolic STEM derivations.

Brilliant (Koji)	
Reads live interactive screen state and pauses; speaks first at page start; strips hints in mastery practice sets; interleaves reviews.

User reviews warn of "breadcrumbing" (illusions of rapid progress) and insufficient depth for rigorous proof-based mastery.

Synthesis Tutor	
Real-time micro-assessments, adaptive pacing, and multisensory scaffolds effective for younger/neurodiverse learners.

Restricted to elementary math (ages 5–11); lacks high-school Physics/Chemistry or module ingestion.

NotebookLM	
Source-grounded RAG architecture attaches inline citations, sharply reducing open-web hallucinations; configurable via prompt manuals as a Socratic physics tutor.

Still hallucinates under creative ("rewrite") prompts or on raw scanned PDF tables; reverts to answer-giving or non-inertial frame errors when explicit solution guides are omitted.

Study AI / Google Socratic & Photomath-style apps	(No independent peer-reviewed RCTs isolating Study AI or Google Socratic were identified in the available literature.) Fast camera-to-step convenience.	
Instant answer/solution reveal UX mirrors the unguarded "GPT Base" crutch mechanism (-17% unassisted exam drop in Bastani et al., 2025; +48% problem completion but -17% understanding with unstructured AI in Jose et al., 2025).

  
Three Core Design Lessons for Your JEE Architecture
First, block answer-giving by state machine, not polite suggestions: enforce Bastani et al.'s (2025) prompt contract requiring the student to submit current work and identify where they are stuck before receiving any hint, and strip hints completely in exam-ladder sets. Second, never let the LLM invent solutions on the fly: Kestin et al. (2025) found next-token prediction unreliable on complex science/math without pre-injected step-by-step solutions, and NotebookLM physics trials needed curated reference-frame rules to avoid fictitious-force errors. Ground every response in the uploaded CTS/module key or a deterministic Python/SymPy verifier. Third, speak first: because students rarely recognize when to seek help, adopt Brilliant/Koji's proactive intervention whenever the student pauses too long or triggers a diagnostic error.   

7. Visual and Interactive Teaching
Visual media improve JEE learning only when aligned with human working-memory constraints. Decorative illustrations produce zero-to-negative learning effects (d < 0.00), whereas explanatory diagrams integrated with text yield d > 0.50.   

Animation vs. Static Diagrams
Meta-analyses report a modest average advantage for instructional animations over static pictures: Höffler and Leutner (2007; 26 studies, 76 comparisons) found d = 0.37 (95% CI [0.25, 0.49]), and Berney and Bétrancourt (2016; 61 experiments) found g = 0.226 (95% CI [0.12, 0.33]). Yet Tversky, Morrison, and Bétrancourt (2002) demonstrated that animations routinely fail when they violate the Apprehension Principle—moving too fast or altering too many features at once—and noted that many apparent animation wins lacked informational equivalence with the static comparison. Sweller's Transient Information Principle explains why: continuous animations vanish before working memory can integrate multi-step relations, whereas permanent static diagrams permit effortless visual re-inspection. Consequently, use static, spatially integrated diagrams (d = 0.48) as the permanent workspace for FBDs, circuit loops, and organic mechanisms, and reserve animations strictly for time-dependent motion or 3D reorientation (e.g., SHM phase, wave superposition, SN2 inversion, magnetic flux change) with mandatory pause, scrub, and replay controls.   

PhET Simulation Evidence and Highest-Yield Interactive Formats
Interactive simulations carry strong evidence in physics and growing support in mathematics: Banda and Nzabahimana's (2021) review of 31 studies documented robust conceptual gains from PhET, their 2023 RCT on oscillations and waves yielded d = 1.14, a recent PhET meta-analysis reported d = 0.83, and a 2026 quasi-experimental study (N = 84) confirmed significant mastery gains on mathematical functions. However, PhET think-aloud interviews show that passive watching without manipulation breeds superficial reasoning, and students in "performance mode" (assuming they already know the concept) explore poorly without structured prompts.   

The four highest-yield interactive formats for your AI tutor are:

Predict-Then-Reveal (Predict–Observe–Explain, POE): Force a concrete prediction before playing a simulation or revealing a curve shift. Pre-questions before narrated animations yielded d = 0.83 on transfer in Mayer, Dow, & Mayer (2003), and failed predictions trigger hypercorrection.   

Covariational Sliders: Best for coupled continuous JEE laws—projectile range/angle, RLC resonance, titration curves, conic parameters, and secant-to-tangent limits—paired with synchronized vector/graph readouts.   

Constraint-Validated Drag-and-Drop: Ideal for structural assembly—snapping agent-labeled FBD vectors, wiring PhET circuits, or dragging electron pairs from nucleophile to electrophile with instant octet/valence rejection (as in the Mechanisms app).   

Step-Through Segmented Derivations: Break multi-line JEE derivations into learner-paced signaled chunks (d = 1.36 segmenting, d = 0.74 signaling) culminating in backward-faded fill-in steps.   

8. Metrics, Mastery Estimation, and Adaptivity
A raw percentage score cannot distinguish an improving beginner from a lucky guesser or a student who mastered material yesterday and forgot it today. Implement a dual estimation engine pairing BKT + IRT for within-session mastery with FSRS-6 for cross-day retention.   

Mastery Estimation (BKT + IRT) and Spaced Scheduling (FSRS)
Bayesian Knowledge Tracing (BKT) models each micro-skill as a binary latent mastery state L_t ∈ {0, 1} updated after every unassisted attempt using four interpretable parameters: prior p(L0), learning transition p(T), slip p(S), and guess p(G) (requiring G + S < 1 for identifiability). On a correct response (C_t = 1), posterior mastery updates via:   

P
(
L
t
∣
C
t
=
1
)
=
P
(
L
t
)
(
1
−
p
(
S
)
)
P
(
L
t
)
(
1
−
p
(
S
)
)
+
(
1
−
P
(
L
t
)
)
p
(
G
)
P(L 
t
​
 ∣C 
t
​
 =1)= 
P(L 
t
​
 )(1−p(S))+(1−P(L 
t
​
 ))p(G)
P(L 
t
​
 )(1−p(S))
​
 
P
(
L
t
+
1
)
=
P
(
L
t
∣
obs
)
+
(
1
−
P
(
L
t
∣
obs
)
)
p
(
T
)
P(L 
t+1
​
 )=P(L 
t
​
 ∣obs)+(1−P(L 
t
​
 ∣obs))p(T)
Calibrate p(G) to JEE item structure (domain-calibrated priors): 0.25 for 4-option single-correct MCQs (1/4), 0.07 for 4-option MSQs (1/15 across non-empty subsets without partial guessing), and 0.01 for integer-type items so lucky MCQ hits cannot fake mastery. Advance sub-skills at the canonical BKT threshold P(L_t) ≥ 0.95, tightening to 0.98 for critical prerequisites (e.g., Vectors, Mole Concept, Basic Calculus), as a 2025 Educational Data Mining analysis of foundational math found 0.98 significantly improved subsequent-lesson learning while smart stopping rules avoid up to 58% over-practice. Layer Item Response Theory (IRT) difficulty—or item-conditioned slip/guess (multigs BKT)—so missing an outlier JEE Advanced problem penalizes P(L_t) less severely than missing a foundational Concept Application item.   

Because canonical BKT assumes zero forgetting (P(L_{t+1} = 0 | L_t = 1) = 0), hand off mastered skills and logged mistakes to FSRS-6. Unlike SuperMemo's 1987 SM-2 algorithm—which traps hard items in "ease hell" and exhibits ~13–15% recall prediction RMSE—FSRS models Difficulty (D, 1–10), Stability (S, days for recall to fall from 100% to 90%), and Retrievability (R) via a 21-parameter power-law forgetting curve:   

R
(
t
,
S
)
=
(
1
+
factor
⋅
t
S
)
−
w
20
,
factor
=
0.9
−
1
/
w
20
−
1
R(t,S)=(1+factor⋅ 
S
t
​
 ) 
−w 
20
​
 
 ,factor=0.9 
−1/w 
20
​
 
 −1
Across ~350 million to 1.7 billion Anki review logs, FSRS-6 outperformed SM-2 on log loss for 99.5% of collections (~4% RMSE). Note that the widely cited claim of 20–30% fewer reviews at equal retention derives from FSRS developer simulations rather than a controlled human RCT. Set desired retention between 0.85 and 0.90; pushing above 0.90–0.97 causes daily review volume to escalate rapidly.   

Behavioral Telemetry & Move-On vs. Reteach Rules
Track four continuous signals alongside binary accuracy:

Error-Tag Distribution: Classify every miss into the 7 JEE error tags (Conceptual, Application/Trigger, Formula/Memory, Calculation, Reading, Strategy/Time, Silly). Update concept BKT only on Conceptual/Application/Formula outcomes while routing Calculation/Reading slips to checklist drills.   

Solve Latency: Record response time per item (AT). Using an engineering heuristic, treat correct solves exceeding 2.5× target JEE pace (e.g., >5 minutes on a 2-minute Main item) as lacking automaticity, and ultra-fast errors (<15 seconds) as impulsive reading slips.   

Confidence Calibration: Collect a 1-tap confidence rating (Guess / Unsure / Certain) pre-feedback; flag high-confidence errors for hypercorrection refutation and low-confidence correct answers for immediate twin verification.   

Unassisted vs. Assisted Accuracy: Exclude any hint-assisted problem from BKT mastery credit.   

Move-On vs. Reteach Thresholds: Advance when unassisted P(L_t) ≥ 0.95 (0.98 for prerequisites) and median latency is within 1.5× target exam pace (heuristic). Trigger micro-reteaching (switching representation to a dual-coded diagram/POE simulation or dropping back to a backward-faded example) if the student misses 2 consecutive near-transfer items, repeats the same misconception_id, or stalls below P(L_t) = 0.70 after 4 attempts (heuristic).   

9. Operational Tutor Algorithm (System-Prompt Ready)
Encode these prioritized rules into your orchestrator and system prompt (higher-priority rules override lower ones; heuristic thresholds are marked so you can tune them on user telemetry).

RULE 1 — Grounding & Verification Gate: BEFORE outputting any solution step or explanation, retrieve the verified solution from the uploaded module/CTS key or compute and check it with a symbolic/numeric solver. NEVER improvise unverified multi-step JEE solutions; if missing from sources, state "Not verified in uploaded material".   

RULE 2 — Anti-Crutch & Attempt Gate: IF the student asks for an answer, full solution, or next step without showing an attempt, THEN withhold the solution and require (a) their work so far, (b) the exact step where they are stuck, and (c) a confidence rating (Guess/Unsure/Certain) before issuing a minimal hint.   

RULE 3 — Diagnostic Entry & Expertise-Reversal Gate: AT chapter start, administer 3 unassisted diagnostic items (2 prerequisites + 1 concept pretest). IF score < 60% (heuristic), THEN enter Novice Mode (explain first via dual-coded diagram + 1 annotated Illustration → 1 backward-faded example → Try-It). IF score ≥ 60%, THEN enter Intermediate Mode (skip basic theory, run a 3-min Productive Failure prompt, consolidate, and jump to Level-2 CTS/PYQs).   

RULE 4 — Subject-Specific Framing Gate: IF Physics, THEN require system boundary + agent-labeled FBD before equations. IF Organic Chemistry, THEN require identifying nucleophile/electrophile and checking octet/charge conservation while routing reagent/IUPAC conventions to FSRS recall. IF Physical/Inorganic Chemistry, THEN separate macroscopic, sub-microscopic, and symbolic representations before integrating. IF Maths, THEN require explicit domain/edge-case checks (a ≠ 0, log/trig bounds) and a graph/sketch check alongside algebra.   

RULE 5 — Proactive "Speak First" Trigger: IF the student is idle > 90 seconds (heuristic) OR misses 2 consecutive items on the same skill, THEN intervene proactively with one concise guiding question pointing to the key diagram or constraint—never dump a wall of text.   

RULE 6 — Error Diagnosis & Hypercorrection Loop: WHEN an answer is wrong AND confidence was High, THEN explicitly refute the flawed assumption, ask why they expected that step to hold, explain the rule, and assign 1 fresh near-transfer twin. WHEN error is tagged Calculation/Silly/Reading on a known concept, THEN withhold conceptual reteaching and prompt a self-check of units, signs, and constraints. WHEN the same misconception_id repeats twice, THEN drop one scaffold level to a backward-faded item or Predict–Observe–Explain visual.   

RULE 7 — Scaffolding Fade & Exam-Ladder Lock: UPDATE unassisted BKT P(L_t) after each item (p(G) = 0.25 MCQ, 0.07 MSQ, 0.01 Integer; hint-assisted items award 0 mastery credit). IF P(L_t) ≥ 0.85 (heuristic), THEN suppress worked examples. IF P(L_t) ≥ 0.90 (heuristic), THEN enter Exam Ladder Mode (Main PYQ → Advanced MSQ/Integer → 1–2 interleaved prior-chapter items) with hints locked off and a 2-minute skip timer.   

RULE 8 — Mastery Advancement & FSRS Handoff: ADVANCE to the next chunk only when unassisted P(L_t) ≥ 0.95 (0.98 for core prerequisites) and solve latency is ≤ 1.5× target pace. At session end, capture a 1-line trigger rule for every unresolved mistake and push failed/low-stability items into FSRS-6 at desired_retention = 0.85–0.90 (with cold re-attempts at 1 week and 1 month).   

One-Page Executive Summary: JEE AI Tutor Blueprint
Core Architectural Mandate: Never ship an unguarded chatbot (-17% unassisted exam drop in Bastani et al., 2025). Build a stateful pedagogical orchestrator grounded in pre-extracted module/CTS solution keys that requires a student attempt before hinting and cleanly separates assisted learning from unassisted exam transfer.   

Highest-Yield Cognitive Engines:

Worked Examples + Backward Fading (g = 0.48): Start novices with 1 annotated Illustration, fade the final steps first with brief principle prompts, and drop examples as expertise grows to prevent expertise reversal.   

Spaced Retrieval (g = 0.61 retrieval; d = 0.85 spacing; g = 1.01 combined): Because math retrieval evidence is less consistent than verbal, pair every recall check with corrective feedback (d = 0.70–0.73) and schedule reviews via FSRS-6 (0.85–0.90 desired retention).   

CLT, Dual Coding & Interactive Visuals (d = 0.48–1.66): Chunk explanations (10–14 min, d = 1.36), integrate text directly on diagrams (d = 0.48), eliminate fluff (d = 0.9–1.66), and use user-controlled PhET-style simulations (d = 0.83–1.14) via Predict–Observe–Explain.   

Error-Driven Hypercorrection & Self-Explanation (g = 0.55): Capture pre-grading confidence; high-confidence errors respond strongly to targeted refutation and interactive questioning (b = 0.17/hr).   

Myths Excluded: Ban learning-style matching (r = 0.075), passive rereading/highlighting, unguided novice discovery (d = -0.38), rigid expanding-interval dogma, and empty ego praise.   

75-Minute Single-Session Clock: 0–7 min Diagnostic Pretest (routes Novice vs. Intermediate) → 7–33 min Chunk 1 (explain-first if Novice, ask-first if Intermediate) + Annotated Illustration + Backward-Faded Variant + Unassisted Try-It → 33–55 min Chunk 2 + Faded Loop → 55–70 min Unassisted Exam Ladder (Main PYQ → Advanced MSQ/Integer → Interleaved prior-chapter item, hints off, 2-min timer) → 70–75 min Trigger Error Log + FSRS Queue.   

Subject Gates: Physics enforces system boundary → separate motion map → agent-labeled FBD → laws → dimensional/limiting checks while hunting FCI impetus/force traps. Chemistry sequences Johnstone's Macro/Sub-micro/Symbolic corners; Organic drives nucleophile→electrophile arrows and octet/charge checks plus FSRS for IUPAC/reagents; Physical/Inorganic pair faded numericals with structure-grounded NCERT recall. Maths requires blocked fluency before interleaved trigger discrimination, graphical checks, and domain/edge-case verification.   

Metrics & Content Pipeline: Advance strictly on unassisted BKT P(L_t) ≥ 0.95 (0.98 for prerequisites), track 7 error tags, solve latency, confidence calibration, and hint-free accuracy. Generate MCQs under Haladyna's rules (no "All/None of the above") using computed misconception paths for distractors, and resolve mistake-log entries only when a fresh similar problem is solved cold at 1 week and 1 month. 