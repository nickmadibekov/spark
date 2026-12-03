// Copies the pinned browser builds of jsPsych and its plugins from node_modules into lib/,
// so the study never depends on a CDN. Run `npm run vendor` after changing a jsPsych version
// in package.json. Versions match the pilot (jsPsych 8.2.2, plugins 2.1.0).
// Adapted from psych251/experiment-template (MIT License, (c) 2026 psych251).
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const lib = path.join(root, "lib");
fs.mkdirSync(lib, { recursive: true });

const copies = [
  ["jspsych/dist/index.browser.min.js", "jspsych.js"],
  ["jspsych/css/jspsych.css", "jspsych.css"],
  ["@jspsych/plugin-html-keyboard-response/dist/index.browser.min.js", "plugin-html-keyboard-response.js"],
  ["@jspsych/plugin-html-button-response/dist/index.browser.min.js", "plugin-html-button-response.js"],
  ["@jspsych/plugin-instructions/dist/index.browser.min.js", "plugin-instructions.js"],
  ["@jspsych/plugin-survey-html-form/dist/index.browser.min.js", "plugin-survey-html-form.js"],
  ["@jspsych/plugin-survey-multi-choice/dist/index.browser.min.js", "plugin-survey-multi-choice.js"],
];

const versions = {};
for (const [from, to] of copies) {
  const src = path.join(root, "node_modules", from);
  // Drop sourceMappingURL comments: the .map files are not vendored and would 404.
  const text = fs.readFileSync(src, "utf8").replace(/^\s*\/\/# sourceMappingURL=.*$/gm, "");
  fs.writeFileSync(path.join(lib, to), text);
  const pkgName = from.startsWith("@") ? from.split("/").slice(0, 2).join("/") : from.split("/")[0];
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "node_modules", pkgName, "package.json"), "utf8"));
  versions[pkgName] = pkg.version;
}
const fb = JSON.parse(fs.readFileSync(path.join(root, "node_modules", "firebase", "package.json"), "utf8"));
versions["firebase"] = fb.version;
fs.writeFileSync(path.join(lib, "VERSIONS.json"), JSON.stringify(versions, null, 2) + "\n");
console.log("Vendored:", versions);
