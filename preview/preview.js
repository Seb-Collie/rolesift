const previewJobs = [
  {
    slug: "senior-frontend-engineer-techflow-solutions",
    mark: "TF",
    title: "Senior Frontend Engineer",
    company: "TechFlow Solutions",
    location: "London, UK (Hybrid)",
    salaryRange: "GBP 70,000 - 90,000",
    contractType: "full-time",
    remoteSignal: "hybrid",
    postingAge: "2 days ago",
    applicants: "142 applicants",
    requiredSkills: ["React", "TypeScript", "Next.js", "GraphQL", "Remote-friendly"],
    description: `We are looking for a Senior Frontend Engineer to join our product team and help shape the future of our SaaS platform.

You will work closely with design, product, and backend teams to build fast, accessible, and beautiful user experiences.

Responsibilities:
- Lead the development of new features across our React-based web application
- Collaborate with designers to implement polished UI components
- Mentor junior engineers and conduct code reviews
- Drive technical decisions around performance, accessibility, and scalability

Requirements:
- 5+ years of experience in frontend development
- Expert-level React, TypeScript, and modern CSS
- Experience with testing frameworks such as Jest or Playwright
- Strong understanding of web performance and Core Web Vitals

Benefits:
- Flexible working hours
- GBP 1,000 annual learning budget
- Private health insurance
- 25 days holiday plus bank holidays
- Equity options`
  },
  {
    slug: "staff-engineer-platform-monzo",
    mark: "M",
    title: "Staff Engineer - Platform",
    company: "Monzo",
    location: "London (Hybrid)",
    salaryRange: "GBP 100,000 - 130,000",
    contractType: "full-time",
    remoteSignal: "hybrid",
    postingAge: "1 day ago",
    applicants: "87 applicants",
    requiredSkills: ["Platform", "Kubernetes", "AWS", "Leadership", "Mentoring"],
    description: `We are hiring a Staff Engineer to guide platform reliability, developer experience, and technical strategy.

The role involves senior technical leadership, mentoring, architecture reviews, and hands-on delivery across core platform services.

Requirements:
- 8+ years of software engineering experience
- Strong distributed systems knowledge
- Experience with cloud infrastructure, observability, CI/CD, and incident response
- Ability to influence without direct authority

Benefits include transparent salary, hybrid working, learning budget, and strong engineering progression paths.`
  },
  {
    slug: "frontend-engineer-startup-xyz",
    mark: "SX",
    title: "Frontend Engineer",
    company: "Startup XYZ",
    location: "Remote",
    salaryRange: "",
    contractType: "unknown",
    remoteSignal: "remote",
    postingAge: "3 days ago",
    applicants: "312 applicants",
    requiredSkills: ["React", "JavaScript"],
    description: `Fast-growing startup seeks a rockstar frontend engineer. Must be comfortable with ambiguity and wearing many hats.

No salary listed. We move fast and expect urgent hiring availability. Contact us on WhatsApp for the next step.

Responsibilities are flexible and will change often. Candidates may be asked to complete a practical test before interviews.`
  },
  {
    slug: "react-developer-accenture",
    mark: "A",
    title: "React Developer",
    company: "Accenture",
    location: "Manchester",
    salaryRange: "GBP 55,000 - 65,000",
    contractType: "full-time",
    remoteSignal: "on-site",
    postingAge: "5 days ago",
    applicants: "203 applicants",
    requiredSkills: ["React", "JavaScript", "Agile", "Testing"],
    description: `Join a delivery team building customer-facing web applications for enterprise clients.

The role is mostly on-site in Manchester and involves React development, testing, agile delivery, and stakeholder collaboration.

Clear responsibilities, known employer, and salary range are provided, though flexibility may not match remote-first candidates.`
  }
];

let currentIndex = 0;

window.RoleSiftPreview = {
  getCurrentJob() {
    // This curated fixture is already the selected job; do not enrich it with
    // text from the surrounding multi-job demo page during scan preparation.
    return { ...previewJobs[currentIndex], extractorId: "resolved-current-job" };
  }
};

renderPreview();

function renderPreview() {
  renderList();
  renderJob();
}

function renderList() {
  const list = document.getElementById("jobList");
  list.innerHTML = previewJobs.map((job, index) => `
    <button class="job-row ${index === currentIndex ? "active" : ""}" data-index="${index}">
      <strong>${escapeHtml(job.title)}</strong>
      <span>${escapeHtml(job.company)}</span>
      <span>${escapeHtml(job.location)}</span>
      <span class="salary">${escapeHtml(job.salaryRange || "Not specified")}</span>
      <small>${escapeHtml(job.postingAge)} · ${escapeHtml(job.applicants)}</small>
    </button>
  `).join("");

  list.querySelectorAll("[data-index]").forEach((button) => {
    button.addEventListener("click", () => {
      currentIndex = Number(button.dataset.index);
      renderPreview();
      window.dispatchEvent(new CustomEvent("rolesift-preview-job-change"));
    });
  });
}

function renderJob() {
  const job = previewJobs[currentIndex];
  document.getElementById("fakeSlug").textContent = job.slug;
  document.getElementById("companyMark").textContent = job.mark;
  document.getElementById("jobTitle").textContent = job.title;
  document.getElementById("companyName").textContent = job.company;
  document.getElementById("jobMeta").textContent = `${job.location} · ${job.postingAge} · ${job.applicants}`;
  document.getElementById("jobChips").innerHTML = [
    job.contractType,
    job.salaryRange,
    "51-200 employees",
    ...job.requiredSkills
  ].filter(Boolean).map((chip) => `<span>${escapeHtml(chip)}</span>`).join("");
  document.getElementById("jobDescription").textContent = job.description;
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
