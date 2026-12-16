/*
 * Device check, before consent (Dec 2026). The study needs a computer: on a phone or tablet the
 * page says so and stops there. The Prolific study is also set to desktop only; this catches
 * anyone who gets through. Saved on the participant document: device_mobile (1/0), screen_w,
 * screen_h. Test runs can pretend to be a phone with ?device=mobile.
 */
(function () {
  "use strict";
  const BRAND = window.SparkUI.BRAND;

  function isPhoneOrTablet() {
    const ua = navigator.userAgent || "";
    if (navigator.userAgentData && navigator.userAgentData.mobile) return true;
    if (/Android|iPhone|iPad|iPod|Mobile|Silk|Kindle|BlackBerry|IEMobile|Opera Mini/i.test(ua)) return true;
    return /Macintosh/.test(ua) && navigator.maxTouchPoints > 1; // iPads report themselves as Macs
  }

  // Returns a timeline node that shows the stop screen only on phones and tablets.
  function deviceCheck(saver, opts) {
    const mobile = (opts && opts.force_mobile) || isPhoneOrTablet();
    saver.updateParticipant({ device_mobile: mobile ? 1 : 0, screen_w: screen.width, screen_h: screen.height });
    return {
      timeline: [{
        type: jsPsychHtmlKeyboardResponse,
        choices: "NO_KEYS",          // no way forward: the study stops here
        stimulus: `
          <div class="app-screen">
            <div class="app-chrome">${BRAND}<div class="app-step">Getting started</div></div>
            <div class="app-body" style="text-align:center;">
              <div class="instr-title" id="device-blocked">Please use a computer</div>
              <div class="instr-text"><p>This study only works on a laptop or desktop computer. Please open the study link on a computer to take part.</p></div>
            </div>
          </div>`,
      }],
      conditional_function: () => mobile,
    };
  }

  window.SparkContent = window.SparkContent || {};
  window.SparkContent.deviceCheck = deviceCheck;
})();
