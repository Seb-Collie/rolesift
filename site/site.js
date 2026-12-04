const examples = [
  {
    title: "Graduate Data Analyst",
    company: "Retail Group · Manchester, Hybrid",
    verdict: "High Potential",
    score: 84,
    tone: "fit",
    summary: "Looks worth a closer look based on the active job posting text and saved profile signals.",
    blocker: "SQL is requested but not clearly evidenced yet.",
    timeWorthiness: "Confirm the SQL requirement before tailoring",
    nextAction: "Prioritise, then tailor around reporting, retail, and project evidence.",
    signals: ["Salary listed", "Hybrid pattern clear", "Excel/reporting evidence helps"]
  },
  {
    title: "Entry-Level Marketing Executive",
    company: "Confidential Agency · Remote",
    verdict: "Needs Review",
    score: 58,
    tone: "caution",
    summary: "Could be relevant, but pay, employer identity, and commission wording need checking first.",
    blocker: "No clear salary or official company domain visible.",
    timeWorthiness: "Check the role details before tailoring",
    nextAction: "Ask for base salary and employee status before tailoring.",
    signals: ["Remote role", "Marketing interest fits", "Risk details are missing"]
  },
  {
    title: "Junior Product Designer",
    company: "Fintech Studio · London, On-site",
    verdict: "Low Potential",
    score: 45,
    tone: "miss",
    summary: "May not be the best use of application time unless the seniority requirement is flexible.",
    blocker: "The listing asks for 3+ shipped products despite the junior title.",
    timeWorthiness: "Clarify seniority before investing application time",
    nextAction: "Clarify whether graduates are considered before starting a design task.",
    signals: ["Salary band shown", "Responsibilities clear", "Seniority likely too high"]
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

const deepScanDemo = document.querySelector(".deep-scan-demo");
if (deepScanDemo) {
  const deepTabs = [...deepScanDemo.querySelectorAll("[data-deep-tab]")];
  const deepPanels = [...deepScanDemo.querySelectorAll("[data-deep-panel]")];

  deepTabs.forEach((button) => {
    button.addEventListener("click", () => activateDeepScanTab(button.dataset.deepTab, true));
  });

  activateDeepScanTab(deepTabs.find((button) => button.classList.contains("is-active"))?.dataset.deepTab || deepTabs[0]?.dataset.deepTab, false);

  function activateDeepScanTab(tabName, shouldFocusPanel) {
    if (!tabName) return;
    deepTabs.forEach((button) => {
      const active = button.dataset.deepTab === tabName;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
      button.setAttribute("aria-selected", active ? "true" : "false");
    });
    deepPanels.forEach((panel) => {
      const active = panel.dataset.deepPanel === tabName;
      panel.classList.toggle("is-tab-focus", active);
      panel.setAttribute("aria-current", active ? "true" : "false");
      if (active && shouldFocusPanel) {
        panel.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
        panel.focus({ preventScroll: true });
      }
    });
  }
}

function renderExample(example) {
  return `
    <article class="example-card">
      <div class="example-bar">
        <span>${escapeHtml(example.verdict)}</span>
        <span>${example.score}/100</span>
      </div>
      <div class="example-body">
        <h3>${escapeHtml(example.title)}</h3>
        <p>${escapeHtml(example.company)}</p>
        <div class="verdict-box ${example.tone === "fit" ? "" : example.tone}">
          <div>
            <strong>Verdict</strong>
            <p>${escapeHtml(example.summary)}</p>
            <small>${escapeHtml(example.timeWorthiness)}</small>
          </div>
          <b>${example.score}<small>/100</small></b>
        </div>
        <div class="result-summary-list">
          <div><span>Biggest blocker</span><p>${escapeHtml(example.blocker)}</p></div>
          <div><span>Suggested next action</span><p>${escapeHtml(example.nextAction)}</p></div>
        </div>
        <div class="flag-list">
          ${example.signals.map((signal) => `<span>${escapeHtml(signal)}</span>`).join("")}
        </div>
      </div>
    </article>
  `;
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

const animatedItems = document.querySelectorAll("[data-animate]");
if (animatedItems.length) {
  document.documentElement.classList.add("motion-ready");
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.16 });
    animatedItems.forEach((item) => observer.observe(item));
  } else {
    animatedItems.forEach((item) => item.classList.add("is-visible"));
  }
}
