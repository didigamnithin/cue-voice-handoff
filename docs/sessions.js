export const sessions = [
  {
    id: "store",
    name: "Storefront",
    task: "Checkout fix",
    agent: "Claude Code",
    state: "Needs attention",
    aliases: [
      "storefront",
      "store front",
      "स्टोरफ्रंट",
      "स्टोर फ्रंट",
      "दुकान",
    ],
    events: [
      { at: "10:41", text: "Checkout patch applied.", kind: "change" },
      { at: "10:42", text: "Cart and payment tests passed.", kind: "pass" },
      {
        at: "10:43",
        text: "Refund test failed: expected 200, received 409.",
        kind: "fail",
      },
    ],
  },
  {
    id: "payments",
    name: "Payments API",
    task: "Checkout retry",
    agent: "Codex",
    state: "Ready for review",
    aliases: ["payments", "payment api", "पेमेंट्स", "पेमेंट", "भुगतान"],
    events: [
      { at: "10:39", text: "Added a retry guard to checkout.", kind: "change" },
      { at: "10:44", text: "All four retry tests passed.", kind: "pass" },
    ],
  },
  {
    id: "mobile",
    name: "Mobile",
    task: "Login flow",
    agent: "Claude Code",
    state: "In progress",
    aliases: ["mobile", "login", "मोबाइल", "लॉगिन"],
    events: [
      {
        at: "10:40",
        text: "Updated the login form validation.",
        kind: "change",
      },
      {
        at: "10:45",
        text: "The login accessibility test is running.",
        kind: "running",
      },
    ],
  },
];

function normalize(text) {
  return text
    .toLocaleLowerCase()
    .normalize("NFKC")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}

export function route(text, state) {
  const query = normalize(text);
  const language = state.language;
  const hi = language === "hi";
  const reply = (message, extra = {}) => ({ message, ...extra });
  if (/\b(cancel|stop|never mind)\b|रद्द|रहने दो/.test(query)) {
    return reply(
      hi ? "ठीक है। कोई सेशन नहीं खोला।" : "Cancelled. No session opened.",
      { clear: true },
    );
  }
  let matches = sessions.filter((s) =>
    s.aliases.some((a) => query.includes(a)),
  );
  if (!matches.length && /check\s*out|चेक\s*आउट/.test(query))
    matches = sessions.slice(0, 2);
  if (
    !matches.length &&
    state.pending.length &&
    /first|पहला|दूसरा|second/.test(query)
  ) {
    const n = /second|दूसरा/.test(query) ? 1 : 0;
    matches = [sessions.find((s) => s.id === state.pending[n])].filter(Boolean);
  }
  if (matches.length > 1) {
    return reply(
      hi
        ? "Storefront वाला checkout या Payments API वाला?"
        : "Which checkout do you mean: Storefront or Payments API?",
      { choices: matches.map((s) => s.id) },
    );
  }
  const open = /\b(open|show|take me)\b|खोल|खोलो|दिखा|kholo|dikhao/.test(query);
  const update =
    /what (has )?changed|any update|anything new|क्या बदला|नया क्या|kya badla/.test(
      query,
    );
  if (
    !matches.length &&
    state.active &&
    (open || update) &&
    !state.pending.length
  ) {
    matches = sessions.filter((s) => s.id === state.active);
  }
  if (!matches.length) {
    const names = state.pending.length
      ? state.pending
      : sessions.map((s) => s.id);
    return reply(
      hi
        ? "प्रोजेक्ट का नाम फिर से बोलिए।"
        : "I missed the project name. Say its name or choose it below.",
      { choices: names },
    );
  }
  const session = matches[0];
  const focus = session.events.findIndex((event) => event.kind === "fail");
  if (open)
    return reply(
      hi ? session.name + " का सेशन खोल दिया।" : "Opened " + session.name + ".",
      { id: session.id, open: true, focus },
    );
  const seen = state.seen[session.id] ?? 0;
  const events = update ? session.events.slice(seen) : session.events;
  let message;
  if (!events.length)
    message = hi
      ? "पिछले अपडेट के बाद कोई नई घटना नहीं है।"
      : "No new events since your last update.";
  else if (hi && !update) {
    message = {
      store:
        "Cart और payment टेस्ट पास हुए। Refund टेस्ट फेल हुआ: 200 की जगह 409 मिला।",
      payments: "Checkout में retry guard जोड़ा। चारों retry टेस्ट पास हुए।",
      mobile: "Login validation बदला। Accessibility टेस्ट अभी चल रहा है।",
    }[session.id];
  } else message = events.map((e) => e.text).join(" ");
  return reply(session.name + ": " + message, {
    id: session.id,
    read: session.events.length,
    focus,
  });
}
