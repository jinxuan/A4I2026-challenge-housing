// Shared markup for brief blocks. Each design styles these classes its own way.
(() => {
  const P = window.POC;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const H = {};

  H.slots = (list) =>
    `<div class="slots">${list
      .map(
        (s) => `<div class="slot ${s.state}"><span class="slot-dot"></span><span class="slot-k">${esc(s.label)}</span><span class="slot-v">${esc(s.value)}</span></div>`
      )
      .join("")}</div>`;

  H.strength = () => `
    <div class="strength">
      <div class="strength-head"><span class="badge strong">Strong</span><span class="muted">evidence strength · rule-decided</span></div>
      <div class="strength-meter"><i style="width:100%"></i></div>
      <div class="strength-facts"><div><b>11</b><span>same block</span></div><div><b>15</b><span>same tract</span></div><div><b>0.45</b><span>best distance</span></div></div>
    </div>`;

  H.funnel = () => {
    const f = P.funnel;
    const row = (n, label, w, cls = "") => `<div class="fun-row ${cls}"><div class="fun-bar" style="width:${w}%"><b>${n}</b></div><span>${label}</span></div>`;
    return `<div class="funnel">
      ${row(f.candidates, "candidates from vector search", 100)}
      ${row(f.eligible, "residential · open · not closed", 82)}
      ${row(f.near, "on this block or tract", 38)}
      ${row(f.sameBlock, "on the same block", 28, "hot")}
      <div class="fun-out">Thrown back: <b>${f.decoys}</b> planted decoys · <b>${f.far}</b> outside the tract</div>
    </div>`;
  };

  const distBar = (d) => {
    const w = Math.max(6, Math.round((1 - d) * 100 / 0.6)); // 0.4 -> 100, 1.0 -> 0
    return `<span class="dist"><i style="width:${Math.min(100, w)}%"></i></span><span class="mono dnum">${d.toFixed(2)}</span>`;
  };

  H.evidence = (n = 6) =>
    `<div class="ev-list">${P.evidence
      .slice(0, n)
      .map(
        (e) => `<div class="ev">
        <div class="ev-main"><span class="mono id">${e.id}</span><span class="tag ${e.type.endsWith("C") ? "c" : e.type.endsWith("B") ? "b" : "a"}">${e.type}</span>${e.same ? '<span class="tag same">same block</span>' : '<span class="tag">same tract</span>'}</div>
        <div class="ev-sub"><span>${e.block} · Open</span>${distBar(e.dist)}</div>
      </div>`
      )
      .join("")}</div>
      <p class="fine">Block-level records: conditions reported on the block, not verified in the tenant's unit.</p>`;

  H.excluded = (onlyDecoys = false) =>
    `<div class="ex-list">${P.excluded
      .filter((x) => !onlyDecoys || x.kind !== "far")
      .map(
        (x) => `<div class="ex ${x.kind}">
          <div class="ex-head"><span class="mono id">${x.id}</span><span class="tag x">${x.kind === "commercial" ? "Commercial" : x.kind === "closed" ? "Closed" : "Out of area"}</span><span class="mono dnum">${x.dist.toFixed(2)}</span></div>
          <div class="ex-reason">${esc(x.reason)}</div>
          ${x.text ? `<div class="ex-text">“${esc(x.text)}”</div>` : ""}
        </div>`
      )
      .join("")}</div>`;

  H.statutes = () =>
    `<div class="law-list">${P.statutes
      .map(
        (s) => `<div class="law">
        <div class="law-head"><span class="mono id">${s.id}</span><span class="law-cite">${esc(s.cite)}</span></div>
        <div class="law-title">${esc(s.title)}</div>
        <div class="law-text">${esc(s.protection)}</div>
        ${s.flag ? `<div class="flag">⚠ ${esc(s.flag)}</div>` : ""}
      </div>`
      )
      .join("")}</div>`;

  H.funds = (phase = "after") =>
    `<div class="fund-list">${P.funds
      .map((f, i) => {
        const st = f[phase];
        return `<div class="fund ${st}">
        <div class="fund-top"><span class="rank">${i + 1}</span><span class="mono id">${f.id}</span><span class="badge ${st}">${P.statusLabel[st]}</span></div>
        <div class="fund-name">${esc(f.name)}</div>
        <div class="fund-meta"><span class="amt">up to ${P.money(f.max)}</span><span class="muted">${f.open ? "needs open case ✓ found" : "no open case needed"}</span></div>
        <div class="fund-why">${st === "pending_income" ? "Waiting on income. Rule: ≤200% FPL." : esc(f.why)}</div>
      </div>`;
      })
      .join("")}</div><p class="fine">Status is decided by rules in code, not by the model.</p>`;

  H.tract = () => {
    const t = P.tract;
    return `<div class="tract">
      <div class="tract-stats">
        <div><b>${P.pct(t.burden)}</b><span>severe rent burden</span></div>
        <div><b>${Math.round(t.pctile * 100)}<small>th</small></b><span>percentile in NYC</span></div>
        <div><b>${t.filings}</b><span>filings / yr <em>modeled</em></span></div>
        <div><b>${t.open311}</b><span>open residential 311</span></div>
      </div>
      <div class="pbar"><i style="left:${t.pctile * 100}%"></i><span>lower burden</span><span>higher burden</span></div>
      <p class="fine">Tract <span class="mono">${t.geoid}</span> · ${t.borough}. Eviction filings are modeled from county baselines, not this family's case.</p>
    </div>`;
  };

  H.boundary = () => `<div class="boundary"><b>What this cannot prove</b>${esc(P.boundary)}</div>`;

  H.memo = () =>
    `<div class="memo"><div class="memo-bar"><span class="draft">DRAFT for paralegal review</span><button class="copy" onclick="navigator.clipboard.writeText(POC.memo)">Copy</button></div><pre>${esc(P.memo)}</pre></div>`;

  H.answer = (key) => {
    switch (key) {
      case "why":
        return `<p>I didn't drop it for being far away. Two near matches were <b>planted decoys</b> that the eligibility filter removes, even though they rank high on plain-language search:</p>${H.excluded(true)}<p class="fine">Filter: property_type = Residential AND closed_date IS NULL AND status Open*. The DECOY- prefix is not used to decide.</p>`;
      case "law":
        return `<p>Three statutes in the data apply. Summaries come from <span class="mono">raw_statute_text</span> only.</p>${H.statutes()}`;
      case "fund":
        return `<p>All four pass the rules now. Two of them (<span class="mono">BUL-NY-02</span>, <span class="mono">BUL-NY-04</span>) need an open habitability case, and 11 open same-block records satisfy that.</p>${H.funds("after")}`;
      case "tract":
        return `<p>Tract <span class="mono">36005040502</span> is in the top quarter of NYC for severe rent burden.</p>${H.tract()}`;
      case "equity":
        return `<div class="equity"><div class="eq-bars"><div><span>311-gated top 20</span><i style="width:56%"></i><b>28.3%</b></div><div><span>Need-ranked top 20</span><i style="width:83%" class="hi"></i><b>41.5%</b></div></div><p>${esc(P.equity)}</p><p class="fine">Silent tracts (no open 311) are a reason to look harder, not proof that nothing is wrong.</p></div>`;
      case "memo":
        return H.memo();
    }
    return "";
  };

  P.html = H;
  P.esc = esc;
})();
