# Cue · Session desk

A voice-first session handoff for Hindi- and English-speaking freelance developers in India. Ask about a checkout fix, resolve an ambiguous project name by voice, hear the recorded test outcome, then say “open that session” to see the evidence.

## Run

Install Docker with Compose, then run `docker compose up --build`. Open **http://localhost:3000** in Chrome or Edge and allow the microphone. The first build downloads and verifies a 181 MiB quantized multilingual Whisper model and compiles whisper.cpp. No account, .env file, API key or runtime model download is needed. Tap **Talk to Cue**, speak, then tap **Finish recording**. The spoken response uses your browser's available voices; everything is also on screen.

**[Try the hosted session desk](https://didigamnithin.github.io/cue-voice-handoff/)**. The static edition uses browser speech recognition where available. Your browser may send audio to its speech provider. Docker uses local inference instead. If a browser lacks speech recognition, the transcript field and project selection remain usable.

## Try this handoff

1. Say **“What happened with checkout?”** Cue asks which of the two checkout projects you mean.
2. Say **“Storefront.”** Hear the cart and payment tests passed and the refund test failed. The timeline shows the expected and actual response codes.
3. Say **“Open that session.”** The read-only session view focuses the failed event.
4. Say **“What changed?”** Cue reports whether new events have appeared since your last read.
5. Switch the language selector to Hindi. Try **“चेकआउट का क्या हुआ?”** and **“पेमेंट वाला”**. Use **“वह सेशन खोलो”** to open it. Mixed-language recognition quality varies by voice and microphone; correct a transcript, choose the matching project, or cancel at any time.

## Scope and privacy

Three explicitly labelled sample sessions and timestamped test events make the workflow reproducible. Responses are grounded in those logs. The prototype neither connects to private developer tools nor runs code or commands on a user's behalf. The Docker server accepts only short, mono 16 kHz WAV clips and discards its temporary transcription directory after each request. It does not log transcripts or store audio. Typed questions follow the same intent routing as speech.

## Checks

`node --test tests/routing.test.mjs` checks clarification, correction, Hindi routing, read state and cancellation. The GitHub Actions workflow builds and starts the **submitted Docker Compose file** on a clean Ubuntu runner, loads the app and transcribes generated speech through the running service.

Built for Scaler × Wispr Flow, India Runs on Voice · Round 2. Track: Livelihoods and small business.

