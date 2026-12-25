# Meadow Tutor: the plan

A next gen study app: you hand it your chapter PDFs, it teaches one idea at a time,
talks with you, checks your maths, and schedules review so nothing fades.

Shipped so far

- Study desk: lesson slides, question cards, mistakes, spaced review
- Voice: talk to the teacher, interrupt it, Hinglish-aware hearing (Saaras STT + Bulbul TTS)
- 21 feature cards on the desk: voice revision, photo-of-notes quiz, ELI5 ladder,
  audio flashcards, daily 5-min revision audio, exam countdown, panic mode and more
- Exam mode, mistake diary, marking-scheme simulator
- Everything runs keyless today; one env var flips the mock provider to the real
  Sarvam models (sarvam-105b, Saaras, Bulbul, Document AI/Vision, Mayura translate)

Next (build week)

1. Flip the provider to live Sarvam models and verify every card end to end
2. Faster voice turns: shorter waits, cleaner mic states, natural interruptions
3. 3D visuals for geometry and physics topics on the desk
4. Short animated video lessons per concept
5. Mobile-friendly desk
6. Demo video + live link
