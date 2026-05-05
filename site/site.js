const examples = [
  {
    title: "Graduate Data Analyst",
    company: "Retail Group · Manchester, Hybrid",
    verdict: "High Potential",
    score: 84,
    tone: "fit",
    summary: "Worth prioritising. Salary is visible, tools are realistic, and the role gives clear evidence to tailor your CV.",
    timeSaved: "0-15 min saved by confirming priority",
    scores: { "CV Match": 86, Salary: 81, Safety: 95, "Career Value": 83, Clarity: 75 },
    flags: ["Ask how much training is structured versus self-led"],
    positives: ["Salary listed", "Hybrid days specified", "SQL and Excel match the profile"],
    questions: ["What does the analyst training pathway look like?", "How many graduates are hired into the team?"]
  },
  {
    title: "Entry-Level Marketing Executive",
    company: "Confidential Agency · Remote",
    verdict: "Needs Review",
    score: 32,
    tone: "caution",
    summary: "Worth considering only if you verify pay and employer identity first. The listing looks like a mass-hiring funnel.",
    timeSaved: "20-40 min saved by clarifying blockers",
    scores: { "CV Match": 64, Salary: 10, Safety: 26, "Career Value": 39, Clarity: 25 },
    flags: ["No salary listed", "Employer identity is unclear", "Possible commission-only wording"],
    positives: [],
    questions: ["What is the guaranteed base salary?", "Can you share the official company domain?", "Is this role employee or self-employed?"]
  },
  {
    title: "Junior Product Designer",
    company: "Fintech Studio · London, On-site",
    verdict: "Low Potential",
    score: 45,
    tone: "miss",
    summary: "Likely lower priority for now. Junior title, but the requirements read closer to mid-level.",
    timeSaved: "45-75 min saved if deprioritised",
    scores: { "CV Match": 46, Salary: 55, Safety: 88, "Career Value": 58, Clarity: 64 },
    flags: ["Asks for 3+ shipped products", "No remote flexibility", "Portfolio task likely before interview"],
    positives: ["Salary band shown", "Responsibilities are mostly clear"],
    questions: ["Is the 3+ products requirement flexible for graduates?", "How long is the design task expected to take?"]
  }
];

const grid = document.getElementById("exampleGrid");
if (grid) {
  grid.innerHTML = examples.map(renderExample).join("");
}

document.querySelectorAll("[data-tabs]").forEach((tabs) => {
  tabs.querySelectorAll("[data-tab]").forEach((button) => {
    button.addEventListener("click", () => {
      const name = button.dataset.tab;
      tabs.querySelectorAll("[data-tab]").forEach((item) => item.classList.toggle("active", item === button));
      tabs.querySelectorAll("[data-panel]").forEach((panel) => panel.classList.toggle("active", panel.dataset.panel === name));
    });
  });
});

function renderExample(example) {
  return `
    <article class="example-card">
      <div class="example-bar">
        <span>RoleCheck</span>
        <span>1 scan</span>
      </div>
      <div class="example-body">
        <h3>${escapeHtml(example.title)}</h3>
        <p>${escapeHtml(example.company)}</p>
        <div class="verdict-box ${example.tone === "fit" ? "" : example.tone}">
          <div>
            <strong>${escapeHtml(example.verdict)}</strong>
            <p>${escapeHtml(example.summary)}</p>
            <small>${escapeHtml(example.timeSaved)}</small>
          </div>
          <b>${example.score}<small>/100</small></b>
        </div>
        ${Object.entries(example.scores).map(([label, value]) => `
          <div class="score-row">
            <span>${escapeHtml(label)}</span>
            <i><span style="width:${value}%; background:${barColor(value)}"></span></i>
            <b>${value}</b>
          </div>
        `).join("")}
        <div class="flag-list">
          ${example.flags.map((flag) => `<span>${example.tone === "fit" ? "Note" : "Flag"}: ${escapeHtml(flag)}</span>`).join("")}
          ${example.positives.map((positive) => `<span>Positive: ${escapeHtml(positive)}</span>`).join("")}
        </div>
        <div class="question-list">
          ${example.questions.map((question) => `<span>Ask: ${escapeHtml(question)}</span>`).join("")}
        </div>
      </div>
    </article>
  `;
}

function barColor(value) {
  if (value >= 78) return "#54b883";
  if (value >= 55) return "#f4c64f";
  return "#ef6b6b";
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
