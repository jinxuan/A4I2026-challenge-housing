import { CASES, DEPLOYED_AGENT, stepsFor, appUrl, claimIssueUrl, bugIssueUrl, trackerUrl } from "./cases.js";

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const GROUPS = {
  README: "README use case: one session, run in order (R0 first)",
  Scenarios: "Scenarios A–F from PLAN.md: each one a new case",
  Page: "The page itself",
};

$("tracker").href = trackerUrl();
$("agent").value = new URLSearchParams(location.search).get("agent") || DEPLOYED_AGENT;

function render() {
  const agent = $("agent").value.trim() || DEPLOYED_AGENT;
  $("cases").innerHTML = Object.entries(GROUPS).map(([g, title]) => `<h2>${esc(title)}</h2>` +
    CASES.filter((c) => c.group === g).map((c) => `
    <div class="case" id="${c.id}">
      <h3><span class="id">${c.id}</span>${esc(c.title)}</h3>
      <pre>${esc(c.input)}${c.followUp ? `\n→ then: ${esc(c.followUp)}` : ""}</pre>
      <div class="cols">
        <div><b>Steps</b><ol>${stepsFor(c).map((s) => `<li>${esc(s)}</li>`).join("")}</ol></div>
        <div><b>Expected</b><ul>${c.expected.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
      </div>
      <div class="actions">
        <a class="btn primary" href="${esc(appUrl(c, agent))}" target="_blank" rel="noopener">Open in app</a>
        <button class="btn" data-copy="${esc(c.input)}">Copy input</button>
        <a class="btn" href="${esc(claimIssueUrl(c))}" target="_blank" rel="noopener">Claim (new issue)</a>
        <a class="btn" href="${esc(bugIssueUrl(c))}" target="_blank" rel="noopener">Report a bug</a>
      </div>
    </div>`).join("")).join("");
}

$("agent").addEventListener("input", render);
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-copy]");
  if (!b) return;
  await navigator.clipboard.writeText(b.dataset.copy);
  b.textContent = "Copied";
  setTimeout(() => (b.textContent = "Copy input"), 1200);
});
render();
