# Live voice tutor: WebSocket protocol

One socket per voice session: `ws://127.0.0.1:8787/api/voice/live?doc=<chapter doc id>`.
The backend (FastAPI) runs the teacher turn with agy/Gemini; a separate local voice process (`voice/`, its own
venv, started on demand, stopped after 5 idle minutes) does speech-to-text and text-to-speech.

## Client → server
- Binary frames: microphone audio, PCM16 little-endian, mono, 16 000 Hz, 20–60 ms per frame. Sent while the mic is on
  (also while the teacher speaks, so the server can notice you talking over it).
- `{"type":"hello","voice":"<voice id or null>","tts":"<model id or null>","rate":1.0}`: first message; settings.
- `{"type":"settings","voice":...,"tts":...,"rate":...}`: change voice/model/speed mid-session.
- `{"type":"interrupt"}`: the student started talking over the teacher (client-side detection); stop speaking now.
- `{"type":"text","text":"..."}`: a typed message, handled like a spoken one.
- `{"type":"mute","on":true}`: mic paused (no audio frames will come).

## Server → client (all JSON text frames)
- `{"type":"ready","tts":"<model>","voices":[{"id","label"}],"models":[{"id","label"}]}`: voice process is up.
- `{"type":"state","state":"listening|thinking|speaking|loading"}`.
- `{"type":"partial","text":"..."}`: live transcript of what the student is saying.
- `{"type":"final","text":"...","signals":{"pause_before_s":1.8,"fillers":2,"restarts":1,"words_per_min":110,"duration_s":4.2}}`:
  end of the student's turn (semantic end-of-turn, not just silence). The server then runs a teacher turn.
- `{"type":"backchannel","audio":"<base64 PCM16>","sampleRate":24000}`: an instant short "mm-hm"/"okay, so…" while Gemini thinks
  (pre-rendered once per voice and cached).
- `{"type":"teacher_text","delta":"..."}`: the teacher's turn text as it streams (Markdown, maths, ```ui blocks, cues),
  exactly what Stage renders. The turn is saved as a normal chat message too.
- `{"type":"say","id":7,"text":"<one spoken sentence, plain words>","audio":"<base64 PCM16>","sampleRate":24000,
  "words":[{"w":"Equilibrium","start":0.00,"end":0.48}, ...]}`: one sentence of speech, in order. `words` times are seconds from
  the start of this clip (from the TTS if it gives timings, else estimated from character lengths).
- `{"type":"cue","kind":"open|focus|animate|pause|step|highlight","arg":"..."}`: a stage cue, sent when the sentence it precedes
  starts (the client plays `say` clips in order and fires the cues it was given just before each clip).
- `{"type":"turn_end"}`: the teacher finished; listening again.
- `{"type":"stopped"}`: speech was cut off after an interrupt; any `say` clips not yet played must be dropped.
- `{"type":"error","message":"..."}`.
