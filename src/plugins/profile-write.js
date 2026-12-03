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

 Saved data fields:
   phase, response_text, response_chars, response_words,
   ai_available, ai_used, ai_num_user_msgs, ai_chat_json,
   connect_ms, error_code, ai_real_errors, rt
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

      const refresh = () => {
        const len = answer.value.trim().length;
        count.textContent = len + " characters";
        submit.disabled = answer.disabled || len < trial.min_chars;
      };
      answer.addEventListener("input", refresh);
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
      const addBubble = (role, text) => {
        const div = document.createElement("div");
        div.className = "bubble " + role;
        if (role === "assistant") div.innerHTML = formatAssistant(text);
        else div.textContent = text;
        chat.appendChild(div);
        chat.scrollTop = chat.scrollHeight;
      };

      const doSend = async () => {
        const text = input.value.trim();
        if (!text || send.disabled) return;
        input.value = "";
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
        done = true;
        clearToasts();
        const response_text = answer.value.trim();
        const n_user_msgs = log.filter(m => m.role === "user").length;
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
