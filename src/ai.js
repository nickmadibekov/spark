/*
 * The AI writing assistant shown on AI rounds, and the AI rating behind the appeal score.
 *
 * Two modes (set in experiment.js):
 *   "proxy": POST {model, system, messages} to the Cloudflare worker, which holds the API key.
 *   "mock":  canned replies and ratings, no network. Used automatically in test runs (?emulator=1).
 * The pilot's "direct" mode (API key in the browser) was removed.
 *
 * Dec 2026: the assistant is told the round's profile prompt and not to give scores, and every
 * submitted answer gets a 0-100 appeal rating (rateAnswer) that sets where the shown score lands
 * inside its preset band (see src/trials.js).
 */
(function () {
  "use strict";

  // The assistant's instructions: the pilot's prompt, plus the round's profile prompt and a rule
  // against giving scores (so it never contradicts the app's appeal score).
  function assistantPrompt(promptText) {
    return "You are a friendly writing assistant helping someone write a short, authentic dating-app profile answer " +
      `to this prompt: "${promptText}". ` +
      "You can offer a couple of short options and brief feedback. Keep replies concise and conversational. " +
      "Don't give scores, ratings or predictions of how well an answer will do; you can't see the app's appeal score. " +
      "Write in plain text only — do NOT use Markdown: no **bold**, no headers (#), no backticks, no asterisks for bullets. " +
      "If you give options, write them as short numbered lines or plain sentences.";
  }

  // Instructions for the appeal rating of a submitted answer.
  const RATING_PROMPT =
    "You rate dating-profile answers. Given a profile prompt and someone's answer, rate how appealing the answer " +
    "would be to a typical person browsing a dating app, from 0 (very unappealing) to 100 (extremely appealing). " +
    "A typical answer is around 50. Reply with only the number.";

  // mockRating (test runs only): undefined = a rating from the answer's length; a number = always
  // that rating; "fail" = the call fails; "slow" = no answer for 20 s (past the 8 s limit).
  let config = { mode: "mock", endpoint: "", model: "", mockRating: undefined };

  function configure(c) {
    config = Object.assign({}, config, c);
  }

  async function post(body, signal) {
    const res = await fetch(config.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.assign({ model: config.model }, body)),
      signal,
    });
    if (!res.ok) {
      const err = new Error("AI proxy returned status " + res.status);
      err.status = res.status;
      throw err;
    }
    return res.json();
  }

  // messages: [{role: "user"|"assistant", content}], as in the Anthropic Messages API.
  async function getReply(messages, systemPrompt) {
    if (config.mode === "mock") {
      await new Promise((r) => setTimeout(r, 550));
      return mockReply(messages);
    }
    const data = await post({ system: systemPrompt, messages });
    return data.text ?? (data.content && data.content[0] && data.content[0].text) ?? "(No response.)";
  }

  // The appeal rating of one answer: resolves to a number from 0 to 100, or throws (proxy error,
  // no reply within timeoutMs, or a reply that isn't a number from 0 to 100).
  async function rateAnswer(promptText, answer, timeoutMs) {
    let text;
    if (config.mode === "mock") {
      text = await mockRating(answer);
    } else {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const data = await post({
          system: RATING_PROMPT,
          messages: [{ role: "user", content: `Prompt: "${promptText}"\nAnswer: "${answer}"` }],
        }, ctrl.signal);
        text = String(data.text ?? "");
      } finally {
        clearTimeout(timer);
      }
    }
    const m = String(text).match(/\d+(\.\d+)?/);
    const rating = m ? Number(m[0]) : NaN;
    if (!(rating >= 0 && rating <= 100)) {
      throw new Error("rating reply is not a number from 0 to 100: " + String(text).slice(0, 40));
    }
    return rating;
  }

  // Canned helper from the pilot, for testing without the proxy.
  function mockReply(messages) {
    const userTurns = messages.filter((m) => m.role === "user").length;
    if (userTurns <= 1) {
      return "Happy to help! Two quick directions:\n" +
             "• Lead with one specific, true detail (skip generic lists).\n" +
             "• End with a small hook so it's easy to reply to.\n\n" +
             "Tell me one real detail about you and I'll draft a version.";
    }
    return "Here's a tightened version you could use:\n\n" +
           "“[a short, specific, lightly playful take on your detail]”\n\n" +
           "Want it warmer, funnier, or shorter?";
  }

  async function mockRating(answer) {
    const r = config.mockRating;
    await new Promise((res) => setTimeout(res, r === "slow" ? 20000 : 300));
    if (r === "fail") throw new Error("AI proxy returned status 500");
    if (typeof r === "number") return String(r);
    return String(Math.min(95, 30 + String(answer).trim().length));
  }

  window.SparkAI = { RATING_PROMPT, assistantPrompt, configure, getReply, rateAnswer };
})();
