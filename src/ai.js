/*
 * The AI writing assistant shown on AI rounds.
 *
 * Two modes (set in experiment.js):
 *   "proxy": POST {model, system, messages} to the Cloudflare worker, which holds the API key.
 *   "mock":  canned replies, no network. Used automatically in test runs (?emulator=1).
 * The pilot's "direct" mode (API key in the browser) was removed.
 */
(function () {
  "use strict";

  // System prompt, unchanged from the pilot.
  const SYSTEM_PROMPT =
    "You are a friendly writing assistant helping someone write a short, authentic dating-app profile answer. " +
    "You can offer a couple of short options and brief feedback. Keep replies concise and conversational. " +
    "Write in plain text only — do NOT use Markdown: no **bold**, no headers (#), no backticks, no asterisks for bullets. " +
    "If you give options, write them as short numbered lines or plain sentences.";

  let config = { mode: "mock", endpoint: "", model: "" };

  function configure(c) {
    config = Object.assign({}, config, c);
  }

  // messages: [{role: "user"|"assistant", content}], as in the Anthropic Messages API.
  async function getReply(messages, systemPrompt) {
    if (config.mode === "mock") {
      await new Promise((r) => setTimeout(r, 550));
      return mockReply(messages);
    }
    const res = await fetch(config.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: config.model, system: systemPrompt, messages }),
    });
    if (!res.ok) {
      const err = new Error("AI proxy returned status " + res.status);
      err.status = res.status;
      throw err;
    }
    const data = await res.json();
    return data.text ?? (data.content && data.content[0] && data.content[0].text) ?? "(No response.)";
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

  window.SparkAI = { SYSTEM_PROMPT, configure, getReply };
})();
