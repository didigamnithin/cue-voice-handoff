"""Serve Cue and transcribe short microphone clips locally using whisper.cpp."""
from array import array
import io
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
from threading import BoundedSemaphore
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent / "docs"
MODEL = os.environ.get("CUE_MODEL", "/opt/cue/ggml-small-q5_1.bin")
LIMIT = 32_000 * 20 + 128
SLOTS = BoundedSemaphore(2)
ASSETS = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/index.html": ("index.html", "text/html; charset=utf-8"),
    "/style.css": ("style.css", "text/css"),
    "/app.js": ("app.js", "text/javascript"),
    "/audio.js": ("audio.js", "text/javascript"),
    "/sessions.js": ("sessions.js", "text/javascript"),
    "/cue.svg": ("cue.svg", "image/svg+xml"),
}

class Handler(BaseHTTPRequestHandler):
    def reply(self, status, body, mime="application/json"):
        if isinstance(body, dict):
            body = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/api/status":
            self.reply(200, {"localSpeech": Path(MODEL).is_file()})
        elif path in ASSETS:
            name, mime = ASSETS[path]
            self.reply(200, (ROOT / name).read_bytes(), mime)
        else:
            self.reply(404, {"error": "Unknown path."})

    def do_POST(self):
        if urlsplit(self.path).path != "/api/transcribe":
            return self.reply(404, {"error": "Unknown path."})
        if self.headers.get_content_type() != "audio/wav":
            return self.reply(415, {"error": "Send a WAV recording."})
        language = self.headers.get("X-Cue-Language", "en")
        if language not in ("en", "hi"):
            return self.reply(400, {"error": "Unsupported speech language."})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 44 < length <= LIMIT:
                return self.reply(413, {"error": "Use a clip of up to 20 seconds."})
            self.connection.settimeout(25)
            data = self.rfile.read(length)
            with wave.open(io.BytesIO(data)) as clip:
                frames = clip.getnframes()
                if (clip.getnchannels(), clip.getsampwidth(), clip.getframerate()) != (1, 2, 16000):
                    raise ValueError()
                samples = array("h", clip.readframes(frames))
                if not 4000 <= frames <= 320000 or len(samples) != frames:
                    raise ValueError()
                if max(abs(value) for value in samples) < 180:
                    return self.reply(200, {"transcript": ""})
        except (ValueError, wave.Error, EOFError, TimeoutError):
            return self.reply(400, {"error": "That clip was too short or unreadable. Try again."})
        if not SLOTS.acquire(blocking=False):
            return self.reply(429, {"error": "Cue is processing another clip. Try again in a moment."})
        try:
            with tempfile.TemporaryDirectory() as directory:
                wav = Path(directory) / "speech.wav"
                wav.write_bytes(data)
                output = Path(directory) / "result"
                subprocess.run(["whisper-cli", "-m", MODEL, "-f", str(wav), "-l", language,
                                "--prompt", ("प्रोजेक्ट: Storefront, Payments API, Mobile. चेकआउट, पेमेंट, खोलो, क्या हुआ।" if language == "hi" else "Storefront, Payments API, Mobile. Checkout, refund test, open session."),
                                "-t", "2", "-nt", "-otxt", "-of", str(output)],
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=55, check=True)
                transcript = output.with_suffix(".txt").read_text().strip()
                transcript = re.sub(r"\[(?:blank_audio|silence|music)\]", "", transcript, flags=re.I).strip()
                self.reply(200, {"transcript": transcript})
        except (OSError, subprocess.SubprocessError):
            self.reply(503, {"error": "Local speech is unavailable. Retry or type your question."})
        finally:
            SLOTS.release()

if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", "3000"))), Handler).serve_forever()

