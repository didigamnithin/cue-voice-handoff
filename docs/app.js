import { sessions, route } from "./sessions.js";
import { startCapture } from "./audio.js";

const byId = (id) => document.getElementById(id);
const state = { active: null, pending: [], seen: {}, language: "en" };
let sound = true;
let localSpeech = false;
let finishCapture;
let micTimer;
let busy = false;
let engineReady = false;
const browserRecognizer =
  window.SpeechRecognition || window.webkitSpeechRecognition;

function element(tag, text, className) {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  if (className) item.className = className;
  return item;
}
for (let i = 0; i < 37; i++) {
  const bar = element("i");
  bar.style.height =
    6 + Math.abs(Math.sin(i * 1.8) * Math.sin((i / 36) * Math.PI)) * 38 + "px";
  bar.style.animationDelay = (i % 5) * -0.13 + "s";
  byId("wave").append(bar);
}
function paintSessions() {
  byId("sessions").replaceChildren();
  for (const session of sessions) {
    const card = element("button", undefined, "session");
    card.dataset.id = session.id;
    card.classList.toggle(
      "failed",
      session.events.some((e) => e.kind === "fail"),
    );
    card.classList.toggle("candidate", state.pending.includes(session.id));
    card.classList.toggle("selected", session.id === state.active);
    card.setAttribute("aria-pressed", String(session.id === state.active));
    card.append(
      element("strong", session.name),
      element("small", session.agent + " · " + session.task),
      element("span", session.state, "badge"),
    );
    card.onclick = () => handle("open " + session.name);
    byId("sessions").append(card);
  }
}
function showEvidence(session, focus, opened) {
  const detail = byId("detail");
  detail.replaceChildren(
    element("span", opened ? "OPEN SESSION" : "SESSION EVIDENCE", "eyebrow"),
    element("h3", session.name + " · " + session.task),
  );
  session.events.forEach((event, index) => {
    const line = element(
      "div",
      undefined,
      "event" + (index === focus ? " focus" : ""),
    );
    line.append(element("time", event.at), element("span", event.text));
    detail.append(line);
  });
}
function speak(message) {
  if (!window.speechSynthesis || !sound) return;
  window.speechSynthesis.cancel();
  const speech = new SpeechSynthesisUtterance(message);
  speech.lang = state.language === "hi" ? "hi-IN" : "en-IN";
  window.speechSynthesis.speak(speech);
}
function handle(text) {
  if (!text.trim()) return;
  byId("question").value = text;
  const result = route(text, state);
  state.pending = result.choices || [];
  if (result.clear) {
    state.active = null;
    byId("detail").replaceChildren(
      element("span", "SESSION EVIDENCE", "eyebrow"),
      element("p", "Select a session to inspect its events."),
    );
  }
  if (result.id) {
    state.active = result.id;
    if (result.read !== undefined) state.seen[result.id] = result.read;
    showEvidence(
      sessions.find((s) => s.id === result.id),
      result.focus,
      result.open,
    );
  }
  byId("choices").replaceChildren();
  for (const id of state.pending) {
    const name = sessions.find((s) => s.id === id).name;
    const button = element("button", name);
    button.onclick = () => handle(name);
    byId("choices").append(button);
  }
  paintSessions();
  byId("answer").textContent = result.message;
  speak(result.message);
}
byId("language").onchange = (e) => {
  state.language = e.target.value;
};
byId("speaker").onclick = () => {
  sound = !sound;
  byId("speaker").textContent = sound ? "Sound on" : "Sound off";
  byId("speaker").setAttribute("aria-pressed", String(sound));
  if (!sound) window.speechSynthesis?.cancel();
};
byId("ask").onsubmit = (e) => {
  e.preventDefault();
  handle(byId("question").value);
};
function micState(recording, status) {
  document.body.classList.toggle("recording", recording);
  byId("status").textContent = status;
  byId("talk").lastElementChild.textContent = recording
    ? "Finish recording"
    : "Talk to Cue";
  byId("talk").setAttribute("aria-pressed", String(recording));
}
function reportError(error) {
  micState(
    false,
    error.name === "NotAllowedError"
      ? "Microphone blocked. Allow it or type below."
      : error.message || "Speech unavailable. Type your question below.",
  );
}
async function stopLocal() {
  if (!finishCapture) return;
  clearTimeout(micTimer);
  const finish = finishCapture;
  finishCapture = null;
  busy = true;
  byId("talk").disabled = true;
  micState(false, "Transcribing on this device…");
  try {
    const audio = await finish();
    const response = await fetch("./api/transcribe", {
      method: "POST",
      headers: {
        "Content-Type": "audio/wav",
        "X-Cue-Language": state.language,
      },
      body: audio,
    });
    const result = await response.json();
    if (!response.ok) throw Error(result.error || "Speech unavailable.");
    if (!result.transcript)
      throw Error("No clear speech. Try again or type below.");
    handle(result.transcript);
    micState(false, "Ready for your next question");
  } catch (error) {
    reportError(error);
  } finally {
    busy = false;
    byId("talk").disabled = false;
  }
}
let browserSpeech;
function startBrowser() {
  if (!browserRecognizer)
    throw Error(
      "Use Chrome for browser speech, run the Docker version, or type below.",
    );
  const speech = new browserRecognizer();
  browserSpeech = speech;
  speech.lang = state.language === "hi" ? "hi-IN" : "en-IN";
  speech.interimResults = true;
  let result = false;
  let issue = false;
  speech.onresult = (event) => {
    const item = event.results[event.resultIndex];
    byId("question").value = item[0].transcript;
    if (item.isFinal && !result) {
      result = true;
      handle(item[0].transcript);
    }
  };
  speech.onerror = (e) => {
    issue = true;
    reportError(
      Error(
        e.error === "not-allowed"
          ? "Microphone blocked. Allow it or type below."
          : "No clear speech. Retry, use Docker for local speech, or type below.",
      ),
    );
  };
  speech.onend = () => {
    browserSpeech = null;
    if (!issue)
      micState(
        false,
        result ? "Ready for your next question" : "No speech heard. Try again.",
      );
  };
  speech.start();
  micState(true, "Listening…");
}
byId("talk").onclick = async () => {
  if (!engineReady || busy) return;
  if (finishCapture) return stopLocal();
  if (browserSpeech) {
    browserSpeech.stop();
    return;
  }
  window.speechSynthesis?.cancel();
  try {
    if (localSpeech) {
      busy = true;
      micState(false, "Opening microphone…");
      finishCapture = await startCapture();
      micState(true, "Listening…");
      micTimer = setTimeout(stopLocal, 18000);
    } else startBrowser();
  } catch (error) {
    browserSpeech = null;
    reportError(error);
  } finally {
    busy = false;
  }
};
paintSessions();
try {
  const r = await fetch("./api/status");
  if (r.ok && r.headers.get("content-type")?.includes("application/json"))
    localSpeech = (await r.json()).localSpeech === true;
} catch {
  /* Static hosting uses browser recognition. */
}
engineReady = true;
byId("engine").textContent = localSpeech
  ? "Speech: local Whisper · no API keys"
  : "Speech: browser recognition";
byId("mode").textContent = localSpeech
  ? "Tap to record up to 18 seconds. Tap again to finish."
  : "Browser speech may use its online service. Tap to speak.";
