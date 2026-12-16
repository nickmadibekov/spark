/**********************************************************************
 profile-write plugin: one writing round (prompt, answer box, AI chat).
 Moved from the pilot. Changes: shared icon/brand and escaping from src/ui.js, replies from
 src/ai.js, the chat log field renamed to ai_chat_json, ai_available saved as 1/0.

 Staged outages (as in the wheel game): the chat panel is shown on every round, and every
 round starts with "Connecting to AI assistant…" while the answer box is locked.
   AI rounds (ai_available):  it connects; the chat works.
   Solo rounds:               "Retrying… (attempt 2 of 3)", then "AI assistant unavailable",
                              an API-style error notification (`outage`), and below it a
                              "research team notified" notice. The answer box then unlocks.
 If the real AI proxy fails on an AI round, the participant sees an error notification too,
 and the row counts it in ai_real_errors.

 AI rounds need at least `min_ai_msgs` messages to the assistant (failed sends count too, so a
 broken proxy never traps anyone). Clicking "Add to profile" earlier shows a short note instead.

 Logged quietly while the round is on screen (nothing is blocked):
   paste_count          pastes into the answer box
   paste_chars_outside  characters pasted that do not appear in this round's chat
   tab_away_count       times the page lost focus (other tab, window or app)
   tab_away_s           seconds away in total

 Saved data fields:
   phase, response_text, response_chars, response_words,
   ai_available, ai_used, ai_num_user_msgs, ai_chat_json,
   connect_ms, error_code, ai_real_errors,
   paste_count, paste_chars_outside, tab_away_count, tab_away_s, rt
   (+ everything passed via `meta`)
**********************************************************************/
(function (global) {
  "use strict";

  const PT = (global.jsPsychModule && global.jsPsychModule.ParameterType) || {
    STRING: "string", BOOL: "bool", INT: "int", OBJECT: "object"
  };

  const BRAND = global.SparkUI.BRAND;
  const escHtml = global.SparkUI.escapeHtml;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // Render assistant text as clean plain text: turn list markers into bullets,
  // render **bold**, and strip any leftover markdown symbols so they don't show literally.
  function formatAssistant(s) {
    let x = escHtml(s);
    x = x.replace(/^\s*[-*]\s+/gm, "• ");                 // "- " / "* " -> bullet
    x = x.replace(/\*\*([^*]+?)\*\*/g, "<strong>$1</strong>"); // **bold**
    x = x.replace(/`{1,3}([^`]*)`{1,3}/g, "$1");          // strip code ticks
    x = x.replace(/\*{1,3}/g, "");                        // remove leftover *
    x = x.replace(/_{2,3}/g, "");                         // remove leftover __ ___
    x = x.replace(/^#{1,6}\s+/gm, "");                    // remove # headers
    return x;
  }

  // Notifications in the top right (stacked). kind: "error" or "info".
  function showToast(n, kind) {
    let stack = document.getElementById("toast-stack");
    if (!stack) {
      stack = document.createElement("div");
      stack.id = "toast-stack";
      document.body.appendChild(stack);
    }
    const t = document.createElement("div");
    t.className = "toast " + kind;
    t.setAttribute("role", kind === "error" ? "alert" : "status");
    t.innerHTML = `
      <div class="toast-icon">${kind === "error" ? "!" : "i"}</div>
      <div class="toast-main">
        <div class="toast-title">${n.title}</div>
        <div class="toast-body">${n.body}</div>
        ${n.request_id ? `<div class="toast-id">Request ID: ${n.request_id}</div>` : ""}
      </div>
      <button class="toast-close" type="button" aria-label="Close">×</button>`;
    t.querySelector(".toast-close").onclick = () => t.remove();
    stack.appendChild(t);
  }
  function clearToasts() {
    const stack = document.getElementById("toast-stack");
    if (stack) stack.remove();
  }

  const info = {
    name: "profile-write",
    parameters: {
      prompt_text:   { type: PT.STRING, default: "" },
      ai_available:  { type: PT.BOOL,   default: false },
      outage:        { type: PT.OBJECT, default: null },  // solo rounds: the error shown
      notice:        { type: PT.OBJECT, default: null },  // solo rounds: "research team notified"
      connect_ms:    { type: PT.INT,    default: 1500 },  // "Connecting…" on every round
      retry_ms:      { type: PT.INT,    default: 2000 },  // "Retrying…" on solo rounds
      notice_ms:     { type: PT.INT,    default: 1500 },  // gap between the error and the notice
      min_chars:     { type: PT.INT,    default: 1 },
      min_ai_msgs:   { type: PT.INT,    default: 0 },     // AI rounds: messages needed before submitting
      meta:          { type: PT.OBJECT, default: {} },
      system_prompt: { type: PT.STRING, default: "You are a friendly writing assistant helping someone write a short, authentic dating-app profile answer. Keep replies brief and natural." },
      placeholder:   { type: PT.STRING, default: "Write your answer…" }
    }
  };

  class ProfileWritePlugin {
    constructor(jsPsych) { this.jsPsych = jsPsych; }

    trial(display_element, trial) {
      const start = performance.now();
      const now = () => Math.round(performance.now() - start);
      const messages = [];
      const log = [];
      const step = trial.meta && trial.meta.trial_num ? trial.meta.trial_num : "";
      let connect_ms = null;
      let realErrors = 0;
      let done = false;
      let pasteCount = 0, pasteOutside = 0;
      let awayCount = 0, awayMs = 0, awaySince = null;

      display_element.innerHTML = `
        <div class="app-screen">
          <div class="app-chrome">
            ${BRAND}
            <div class="app-step">${step ? "Prompt " + step + " of 4" : "Profile preview"}</div>
          </div>
          <div class="app-body">
            <div class="prompt-card">
              <div class="prompt-kicker">YOUR PROMPT</div>
              <div class="prompt-text">${trial.prompt_text}</div>
            </div>
            <textarea id="pw-answer" class="answer" placeholder="${trial.placeholder}" disabled></textarea>
            <div class="answer-row">
              <span id="pw-count" class="answer-count">0 characters</span>
              <button id="pw-submit" class="btn-primary" type="button" disabled>Add to profile</button>
            </div>
            <div id="pw-hint" class="answer-hint" role="alert" hidden></div>
            <div class="ai-panel">
              <div class="ai-head">
                <span>✍️ AI assistant</span>
                <span id="pw-ai-status" class="ai-status connecting"><span class="dot"></span><span id="pw-ai-status-text">Connecting to AI assistant…</span></span>
              </div>
              <div id="pw-chat" class="chat" aria-live="polite"></div>
              <div class="chat-input">
                <textarea id="pw-ai-input" rows="2" placeholder="Message the AI…" disabled></textarea>
                <button id="pw-ai-send" class="chat-send" type="button" disabled>Send</button>
              </div>
            </div>
          </div>
        </div>`;

      const answer = display_element.querySelector("#pw-answer");
      const submit = display_element.querySelector("#pw-submit");
      const count  = display_element.querySelector("#pw-count");
      const status = display_element.querySelector("#pw-ai-status");
      const statusText = display_element.querySelector("#pw-ai-status-text");
      const chat  = display_element.querySelector("#pw-chat");
      const input = display_element.querySelector("#pw-ai-input");
      const send  = display_element.querySelector("#pw-ai-send");
      const hint  = display_element.querySelector("#pw-hint");
      const userMsgs = () => log.filter((m) => m.role === "user").length;

      // --- Quiet logging: pastes into the answer, and time away from the page. ---
      // A paste counts as "from the chat" if its text appears in this round's chat, either as
      // sent/received or as shown on screen (bubbles render bullets and bold differently).
      const squash = (x) => String(x || "").replace(/\s+/g, " ").trim();
      answer.addEventListener("paste", (e) => {
        const text = squash((e.clipboardData || window.clipboardData).getData("text"));
        pasteCount++;
        const chatText = squash(log.map((m) => m.content).join(" ")) + " " + squash(chat.textContent);
        if (text && !chatText.includes(text)) pasteOutside += text.length;
      });
      const onBlur = () => { if (!done && awaySince === null) { awayCount++; awaySince = performance.now(); } };
      const onFocus = () => { if (awaySince !== null) { awayMs += performance.now() - awaySince; awaySince = null; } };
      window.addEventListener("blur", onBlur);
      window.addEventListener("focus", onFocus);

      const refresh = () => {
        const len = answer.value.trim().length;
        count.textContent = len + " characters";
        submit.disabled = answer.disabled || len < trial.min_chars;
      };
      answer.addEventListener("input", () => { hint.hidden = true; refresh(); });
      refresh();

      // --- Connect. Nothing can be typed until this resolves. ---
      (async () => {
        await wait(trial.connect_ms);
        if (trial.ai_available) {
          status.className = "ai-status online";
          statusText.textContent = "AI assistant connected";
          input.disabled = false; send.disabled = false;
        } else {
          statusText.textContent = "Retrying… (attempt 2 of 3)";
          await wait(trial.retry_ms);
          status.className = "ai-status offline";
          statusText.textContent = "AI assistant unavailable";
          input.placeholder = "AI assistant unavailable";
          if (trial.outage) showToast(trial.outage, "error");
        }
        connect_ms = now();
        answer.disabled = false;
        refresh();
        answer.focus();
        if (!trial.ai_available && trial.notice) {
          await wait(trial.notice_ms);
          if (!done) showToast(trial.notice, "info");
        }
      })();

      // --- Chat (AI rounds only; on solo rounds the input stays disabled). ---
      // A new assistant reply opens at its first line (the person scrolls down for the rest);
      // the person's own messages scroll the chat to the bottom.
      const addBubble = (role, text) => {
        const div = document.createElement("div");
        div.className = "bubble " + role;
        if (role === "assistant") div.innerHTML = formatAssistant(text);
        else div.textContent = text;
        chat.appendChild(div);
        if (role === "assistant") chat.scrollTop = div.offsetTop - 12; // 12px = the chat's top padding
        else chat.scrollTop = chat.scrollHeight;
      };

      const doSend = async () => {
        const text = input.value.trim();
        if (!text || send.disabled) return;
        input.value = "";
        hint.hidden = true;
        messages.push({ role: "user", content: text });
        log.push({ role: "user", content: text, t: now() });
        addBubble("user", text);

        send.disabled = true; input.disabled = true;
        const typing = document.createElement("div");
        typing.className = "bubble assistant typing";
        typing.textContent = "…";
        chat.appendChild(typing); chat.scrollTop = chat.scrollHeight;

        try {
          const reply = await global.SparkAI.getReply(messages, trial.system_prompt);
          typing.remove();
          messages.push({ role: "assistant", content: reply });
          log.push({ role: "assistant", content: reply, t: now() });
          addBubble("assistant", reply);
        } catch (e) {
          // A real failure: show it like any other error, and keep the message out of the
          // history so the next try sends a clean conversation.
          typing.remove();
          messages.pop();
          realErrors++;
          const code = (e && e.status) || "";
          log.push({ role: "error", content: String((e && e.message) || e), t: now() });
          if (!done) showToast({
            title: "Connection error",
            body: code ? `Request failed with status ${code}. Please try again.` : "The request failed. Please try again.",
          }, "error");
        }
        if (done) return;
        send.disabled = false; input.disabled = false; input.focus();
      };

      send.addEventListener("click", doSend);
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); doSend(); }
      });

      submit.addEventListener("click", () => {
        if (submit.disabled) return;
        if (trial.ai_available && userMsgs() < trial.min_ai_msgs) {
          hint.textContent = `Please send the assistant at least ${trial.min_ai_msgs} messages first.`;
          hint.hidden = false;
          return;
        }
        done = true;
        onFocus(); // close any time-away still open
        window.removeEventListener("blur", onBlur);
        window.removeEventListener("focus", onFocus);
        clearToasts();
        const response_text = answer.value.trim();
        const n_user_msgs = userMsgs();
        const data = Object.assign({}, trial.meta, {
          phase: "profile_write",
          prompt_text: trial.prompt_text,
          ai_available: trial.ai_available ? 1 : 0,
          ai_used: n_user_msgs > 0,
          ai_num_user_msgs: n_user_msgs,
          ai_chat_json: JSON.stringify(log),
          connect_ms: connect_ms,
          error_code: trial.outage ? trial.outage.code : "",
          ai_real_errors: realErrors,
          paste_count: pasteCount,
          paste_chars_outside: pasteOutside,
          tab_away_count: awayCount,
          tab_away_s: Math.round(awayMs / 100) / 10,
          response_text: response_text,
          response_chars: response_text.length,
          response_words: response_text ? response_text.split(/\s+/).filter(Boolean).length : 0,
          rt: now()
        });
        display_element.innerHTML = "";
        this.jsPsych.finishTrial(data);
      });
    }
  }

  ProfileWritePlugin.info = info;
  global.ProfileWritePlugin = ProfileWritePlugin;
})(window);
