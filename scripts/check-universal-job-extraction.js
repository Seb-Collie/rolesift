#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const rootDir = path.resolve(__dirname, "..");
const sharedSource = fs.readFileSync(path.join(rootDir, "src", "lib", "shared.js"), "utf8");
const domainPolicySource = fs.readFileSync(path.join(rootDir, "src", "lib", "domainPolicy.js"), "utf8");
const jobMetadataSource = fs.readFileSync(path.join(rootDir, "src", "lib", "jobMetadata.js"), "utf8");
const scanContextSource = fs.readFileSync(path.join(rootDir, "src", "lib", "scanContext.js"), "utf8");
const contentIndexSource = fs.readFileSync(path.join(rootDir, "src", "content", "index.js"), "utf8");
const genericJobBoardsSource = fs.readFileSync(path.join(rootDir, "src", "content", "extractors", "genericJobBoards.js"), "utf8");
const linkedInSource = fs.readFileSync(path.join(rootDir, "src", "content", "extractors", "linkedinJobs.js"), "utf8");
const universalSource = fs.readFileSync(path.join(rootDir, "src", "content", "extractors", "universalJobPosting.js"), "utf8");

main();

function main() {
  assertExistingSupportedSiteStillWorks();
  assertLinkedInJobHeaderBeatsNotificationChrome();
  assertLinkedInListingShellRejected();
  assertJsonLdJobPostingExtracts();
  assertGreenhouseVisibleGlobalHeaderLocationExtracts();
  assertWorkdayBrandBeatsLegalEntityName();
  assertMultipleJsonLdSelectsActiveJobIdentity();
  assertMultipleJsonLdWithoutUrlsUsesUniqueActiveTitle();
  assertGenericCompanyDomExtracts();
  assertAriaSelectedDetailRootBeatsLongerStaleAndRecommendedContent();
  assertAmbiguousActiveDetailRootsFailClosed();
  assertLegacyRetryCandidatesAreIdentityBound();
  assertListingPageRejected();
  assertNonJobPageRejected();
  assertLongUniversalPostingPreparedSafely();
  assertLegacyFallbackPrivacyFilters();

  console.log("PASS universal job extraction checks");
}

function assertLinkedInJobHeaderBeatsNotificationChrome() {
  const document = fakeDocument({
    url: "https://www.linkedin.com/jobs/view/123",
    title: "0 notifications | LinkedIn",
    body: el("body", {}, [
      el("nav", {}, [el("h1", {}, [], "0 notifications")]),
      el("main", {}, [
        el("h1", { class: "job-details-jobs-unified-top-card__job-title" }, [], "Graduate Product Analyst"),
        el("a", { href: "/company/example-analytics" }, [], "Example Analytics"),
        el("section", { class: "jobs-description-content__text" }, [], validLinkedInDescription())
      ])
    ])
  });
  const sandbox = loadExtractorSandbox(document, document.location.href, [linkedInSource]);
  const job = sandbox.RoleSiftExtractors.extractLinkedInJob();
  assert.equal(job.title, "Graduate Product Analyst");
  assert.equal(job.company, "Example Analytics");
  assert.notEqual(job.title, "0 notifications");
}

function assertLinkedInListingShellRejected() {
  const document = fakeDocument({
    url: "https://www.linkedin.com/jobs/search/?keywords=analyst",
    title: "Jobs & opportunities | LinkedIn",
    body: el("body", {}, [
      el("main", {}, [
        el("h1", {}, [], "Jobs & opportunities"),
        el("p", {}, [], "0 notifications"),
        el("article", { class: "job-card" }, [], "Graduate Analyst\nLondon\nApply")
      ])
    ])
  });
  const sandbox = loadExtractorSandbox(document, document.location.href, [linkedInSource]);
  assert.equal(sandbox.RoleSiftExtractors.extractLinkedInJob(), null);
}

function assertExistingSupportedSiteStillWorks() {
  const document = fakeDocument({
    url: "https://www.targetjobs.co.uk/jobs/audit-graduate-scheme-123",
    title: "Audit Graduate Scheme | targetjobs",
    body: el("body", {}, [
      el("main", {}, [
        el("h1", {}, [], "Audit Graduate Scheme"),
        el("div", { class: "employer-name" }, [], "Example LLP"),
        el("div", { class: "location" }, [], "London, hybrid"),
        el("article", { class: "vacancy-description" }, [], [
          "About the role",
          "Responsibilities include audit fieldwork, client communication, and analytical review.",
          "Requirements include strong communication, numerical reasoning, and willingness to study for a qualification.",
          "Benefits include study support, mentoring, and hybrid working.",
          "Apply by 30 June 2026."
        ].join("\n"))
      ])
    ])
  });
  const sandbox = loadExtractorSandbox(document, document.location.href, [genericJobBoardsSource]);
  const job = sandbox.RoleSiftExtractors.extractGenericJobBoard();
  assert.equal(job.title, "Audit Graduate Scheme");
  assert.equal(job.company, "Example LLP");
  assert.match(job.description, /Responsibilities include audit fieldwork/i);
}

function assertJsonLdJobPostingExtracts() {
  const document = fakeDocument({
    url: "https://boards.greenhouse.io/example/jobs/123",
    title: "Graduate Product Analyst",
    scripts: [
      {
        type: "application/ld+json",
        text: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "JobPosting",
          title: "Graduate Product Analyst",
          hiringOrganization: { "@type": "Organization", name: "Example Analytics" },
          jobLocation: {
            "@type": "Place",
            address: {
              addressLocality: "Manchester",
              addressCountry: "United Kingdom"
            }
          },
          baseSalary: {
            currency: "GBP",
            value: { minValue: 30000, maxValue: 34000, unitText: "YEAR" }
          },
          employmentType: "FULL_TIME",
          validThrough: "2026-06-30",
          description: [
            "<p>About the role</p>",
            "<p>You will analyse product usage, build weekly insight reports, and communicate findings to stakeholders.</p>",
            "<p>Responsibilities include dashboard maintenance, customer research, and experiment reporting.</p>",
            "<p>Requirements include analytical thinking, clear written communication, and willingness to learn SQL.</p>",
            "<p>Benefits include mentoring, hybrid working, pension, and a graduate development programme.</p>"
          ].join("")
        })
      }
    ],
    body: el("body", {}, [el("main", {}, [], "Graduate Product Analyst")])
  });
  const sandbox = loadExtractorSandbox(document, document.location.href, [universalSource]);
  const job = sandbox.RoleSiftExtractors.extractJsonLdJobPosting();
  assert.equal(job.title, "Graduate Product Analyst");
  assert.equal(job.company, "Example Analytics");
  assert.equal(job.extractionSource, "jsonld");
  assert.match(job.description, /willingness to learn SQL/i);
}

function assertGreenhouseVisibleGlobalHeaderLocationExtracts() {
  const title = "Integration Developer - Business Systems Analyst";
  const description = [
    "About the role",
    "Design and support enterprise integration solutions that connect cloud and on-premises applications across the business.",
    "Responsibilities include building secure APIs, data transformations, and integration workflows using Boomi, Workato, and AWS.",
    "Requirements include five years of enterprise integration experience, JavaScript or Python, troubleshooting, and communication.",
    "Benefits include hybrid collaboration, training, annual leave, and health support."
  ].join("\n");
  const document = fakeDocument({
    url: "https://job-boards.greenhouse.io/diligentcorporation/jobs/6109099004",
    title: `Job Application for ${title} at Diligent Corporation`,
    body: el("body", {}, [
      el("main", {}, [
        el("h1", {}, [], title),
        el("p", {}, [], "Bengaluru, Karnataka, India"),
        el("section", { class: "job-description" }, [], description)
      ])
    ])
  });
  const sandbox = loadExtractorSandbox(document, document.location.href, [universalSource]);
  const job = sandbox.RoleSiftExtractors.extractUniversalDomJob();
  assert.equal(job?.location, "Bengaluru, Karnataka, India");
}

function assertWorkdayBrandBeatsLegalEntityName() {
  const description = [
    "G-Research is a leading quantitative research and technology firm.",
    "The Insight Analyst will lead end-to-end analytics projects, build trusted data products, and communicate findings to senior stakeholders.",
    "Requirements include practical business analytics experience, statistical modelling, SQL, Python, systems thinking, and strong communication.",
    "Benefits include pension, healthcare, annual leave, training, and hybrid working in London."
  ].join(" ");
  const document = fakeDocument({
    url: "https://gresearch.wd103.myworkdayjobs.com/g-research/job/London-UK/Insight-Analyst_R2570",
    title: "Insight Analyst",
    scripts: [{
      type: "application/ld+json",
      text: JSON.stringify({
        "@context": "https://schema.org",
        "@type": "JobPosting",
        title: "Insight Analyst",
        hiringOrganization: { name: "Alastair LLP" },
        jobLocation: { address: { addressLocality: "London", addressCountry: "United Kingdom" } },
        description
      })
    }],
    body: el("body", {}, [
      el("img", { alt: " careers home" }),
      el("img", { alt: "G-Research" }),
      el("main", {}, [el("h1", {}, [], "Insight Analyst")])
    ])
  });
  const sandbox = loadExtractorSandbox(document, document.location.href, [universalSource]);
  const job = sandbox.RoleSiftExtractors.extractJsonLdJobPosting();
  assert.equal(job?.company, "G-Research", "Workday's visible employer brand must beat an opaque legal entity in JobPosting JSON-LD");
}

function assertMultipleJsonLdSelectsActiveJobIdentity() {
  const activeDescription = Array.from({ length: 8 }, (_, index) => `Responsibility ${index + 1} includes analysing active-role data and reporting distinct evidence to stakeholders.`).join(" ");
  const recommendedDescription = Array.from({ length: 20 }, (_, index) => `Recommended responsibility ${index + 1} includes leading recommended-role strategy, requirements, benefits, and global delivery.`).join(" ");
  const activeUrl = "https://boards.example.com/jobs/active-123";
  const document = fakeDocument({
    url: activeUrl,
    title: "Graduate Active Analyst | Example Analytics",
    scripts: [{
      type: "application/ld+json",
      text: JSON.stringify({
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "JobPosting",
            title: "Recommended Senior Strategist",
            url: "https://boards.example.com/jobs/recommended-999",
            hiringOrganization: { name: "Other Company" },
            description: recommendedDescription
          },
          {
            "@type": "JobPosting",
            title: "Graduate Active Analyst",
            url: activeUrl,
            hiringOrganization: { name: "Example Analytics" },
            description: activeDescription
          }
        ]
      })
    }],
    body: el("body", {}, [
      el("main", {}, [
        el("h1", {}, [], "Graduate Active Analyst"),
        el("section", {}, [], "Current job details"),
        el("aside", {}, [], "Recommended jobs and similar jobs")
      ])
    ])
  });
  const sandbox = loadExtractorSandbox(document, activeUrl, [universalSource]);
  const job = sandbox.RoleSiftExtractors.extractJsonLdJobPosting();
  assert.ok(job, "an active JobPosting match should survive recommended/listing signals");
  assert.equal(job.title, "Graduate Active Analyst", "active URL/title identity must beat a richer recommended JobPosting");
  assert.equal(job.applicationUrl, activeUrl);
  assert.doesNotMatch(job.description, /recommended-role strategy/i);
}

function assertMultipleJsonLdWithoutUrlsUsesUniqueActiveTitle() {
  const activeTitle = "Graduate Evidence Analyst";
  const document = fakeDocument({
    url: "https://jobs.example.com/current-role",
    title: `${activeTitle} | Example Analytics`,
    scripts: [{
      type: "application/ld+json",
      text: JSON.stringify({
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "JobPosting",
            title: "Recommended Strategy Director",
            hiringOrganization: { name: "Other Company" },
            description: Array.from({ length: 20 }, (_, index) => `Recommended duty ${index + 1} covers unrelated strategy and leadership requirements.`).join(" ")
          },
          {
            "@type": "JobPosting",
            title: activeTitle,
            hiringOrganization: { name: "Example Analytics" },
            description: Array.from({ length: 8 }, (_, index) => `Active duty ${index + 1} covers evidence analysis, reporting, communication, and requirements.`).join(" ")
          }
        ]
      })
    }],
    body: el("body", {}, [el("main", {}, [el("h1", {}, [], activeTitle), el("aside", {}, [], "Recommended jobs")])])
  });
  const sandbox = loadExtractorSandbox(document, document.location.href, [universalSource]);
  const job = sandbox.RoleSiftExtractors.extractJsonLdJobPosting();
  assert.equal(job?.title, activeTitle, "unique active title must win when JSON-LD candidates omit URLs");
}

function assertGenericCompanyDomExtracts() {
  const text = [
    "About the role",
    "You will support customer onboarding, analyse operational data, and improve internal processes.",
    "Responsibilities",
    "Own weekly reporting, work with product and sales teams, and communicate findings clearly.",
    "Requirements",
    "Strong analytical thinking, Excel skills, communication, and interest in SaaS operations.",
    "Benefits",
    "Salary GBP 32,000, mentoring, hybrid working, pension, and 25 days holiday.",
    "Application process",
    "Apply now with your CV and a short answer about why this role interests you."
  ].join("\n");
  const document = fakeDocument({
    url: "https://example.com/careers/graduate-operations-analyst",
    title: "Graduate Operations Analyst - ExampleCloud Careers",
    body: el("body", {}, [
      el("main", { class: "job-posting" }, [
        el("h1", {}, [], "Graduate Operations Analyst"),
        el("div", { class: "company-name" }, [], "ExampleCloud Ltd"),
        el("div", { class: "job-location" }, [], "Bristol, hybrid"),
        el("section", { class: "job-description" }, [], text),
        el("a", { href: "/careers/graduate-operations-analyst/apply" }, [], "Apply now")
      ])
    ])
  });
  const sandbox = loadExtractorSandbox(document, document.location.href, [universalSource]);
  const job = sandbox.RoleSiftExtractors.extractUniversalDomJob();
  assert.equal(job.title, "Graduate Operations Analyst");
  assert.equal(job.company, "ExampleCloud Ltd");
  assert.equal(job.location, "Bristol, hybrid");
  assert.equal(job.extractionSource, "universal-dom");
  assert.match(job.description, /Responsibilities/i);
}

function assertAriaSelectedDetailRootBeatsLongerStaleAndRecommendedContent() {
  const staleText = repeated("Stale recommended director responsibilities include global strategy, leadership, budgets, requirements, and benefits.", 30);
  const activeText = [
    "About the role",
    "You will analyse customer usage, prepare weekly reports, and communicate findings to product stakeholders.",
    "Responsibilities include dashboard maintenance, customer research, data-quality checks, and experiment reporting.",
    "Requirements include analytical thinking, clear written communication, Excel, teamwork, and willingness to learn SQL.",
    "Benefits include mentoring, hybrid working, pension, and a graduate development programme."
  ].join("\n");
  const activeRoot = el("section", {
    class: "job-detail active-job-detail",
    "aria-selected": "true",
    "data-job-id": "active-222"
  }, [
    el("h1", {}, [], "Graduate Product Analyst"),
    el("div", { class: "company-name" }, [], "Active Analytics"),
    el("div", { class: "job-location" }, [], "Bristol, hybrid"),
    el("article", { class: "job-description" }, [], activeText)
  ]);
  const document = fakeDocument({
    url: "https://www.targetjobs.co.uk/jobs/product-analyst-active-222",
    title: "Graduate jobs | targetjobs",
    body: el("body", {}, [
      el("section", { class: "job-detail stale-recommended" }, [
        el("h1", {}, [], "Recommended Strategy Director"),
        el("div", { class: "company-name" }, [], "Stale Holdings"),
        el("article", { class: "job-description" }, [], staleText)
      ]),
      activeRoot,
      el("aside", { class: "recommended-jobs" }, [], repeated("More recommended jobs", 20))
    ])
  });
  const sandbox = loadExtractorSandbox(document, document.location.href, [genericJobBoardsSource, universalSource]);
  const resolved = sandbox.RoleSiftExtractors.resolveCurrentJobSelection(document, document.location.href);
  assert.equal(resolved.ambiguous, false);
  assert.equal(resolved.providerJobId, "active-222");
  assert.equal(resolved.root, activeRoot);

  const generic = sandbox.RoleSiftExtractors.extractGenericJobBoard({ resolvedSelection: resolved });
  assert.equal(generic?.title, "Graduate Product Analyst");
  assert.equal(generic?.company, "Active Analytics");
  assert.equal(generic?.providerJobId, "active-222");
  assert.match(generic?.description || "", /dashboard maintenance/i);
  assert.doesNotMatch(generic?.description || "", /recommended director|global strategy/i);

  const universal = sandbox.RoleSiftExtractors.extractUniversalDomJob({ resolvedSelection: resolved });
  assert.equal(universal?.title, "Graduate Product Analyst");
  assert.equal(universal?.company, "Active Analytics");
  assert.equal(universal?.providerJobId, "active-222");
  assert.match(universal?.description || "", /dashboard maintenance/i);
  assert.doesNotMatch(universal?.description || "", /recommended director|global strategy/i);
}

function assertAmbiguousActiveDetailRootsFailClosed() {
  const roleText = validLinkedInDescription();
  const document = fakeDocument({
    url: "https://example.com/jobs/search",
    title: "Jobs",
    body: el("body", {}, [
      el("section", { class: "job-detail active-job-detail", "aria-selected": "true", "data-job-id": "job-a" }, [
        el("h1", {}, [], "Graduate Analyst"),
        el("div", { class: "company-name" }, [], "Alpha Ltd"),
        el("article", { class: "job-description" }, [], roleText)
      ]),
      el("section", { class: "job-detail active-job-detail", "aria-selected": "true", "data-job-id": "job-b" }, [
        el("h1", {}, [], "Graduate Engineer"),
        el("div", { class: "company-name" }, [], "Beta Ltd"),
        el("article", { class: "job-description" }, [], roleText)
      ])
    ])
  });
  const sandbox = loadExtractorSandbox(document, document.location.href, [genericJobBoardsSource, universalSource]);
  const resolved = sandbox.RoleSiftExtractors.resolveCurrentJobSelection(document, document.location.href);
  assert.equal(resolved.ambiguous, true);
  assert.equal(sandbox.RoleSiftExtractors.extractUniversalDomJob({ resolvedSelection: resolved }), null);
  assert.equal(sandbox.RoleSiftExtractors.getUniversalJobPostingRejection()?.code, "WEAK_EXTRACTION");
}

function assertLegacyRetryCandidatesAreIdentityBound() {
  assert.match(contentIndexSource, /const expectedContext = state\.activeScanContext[\s\S]*RoleSiftScanContext\.resultPageMatches\(expectedContext, candidateContext\)/, "legacy scan retries must remain bound to the initially selected job identity");
  assert.match(contentIndexSource, /code:\s*"ACTIVE_JOB_CHANGED"[\s\S]*selected job changed while RoleSift was reading it/i, "an identity-changing retry must fail clearly instead of choosing the longest candidate");
  const retrySource = contentIndexSource.slice(
    contentIndexSource.indexOf("async function prepareCurrentJobForScan"),
    contentIndexSource.indexOf("function prepareJobObjectForScan")
  );
  assert.ok(
    retrySource.indexOf("resultPageMatches(expectedContext, candidateContext)") < retrySource.indexOf("if (candidateLength > bestLength)"),
    "retry identity validation must precede content-length comparison"
  );
}

function assertListingPageRejected() {
  const cards = Array.from({ length: 12 }, (_, index) =>
    el("article", { class: "job-card" }, [
      el("a", { href: `/jobs/graduate-analyst-${index}` }, [], `Graduate Analyst ${index}`),
      el("span", {}, [], "London"),
      el("button", {}, [], "Apply")
    ])
  );
  const document = fakeDocument({
    url: "https://example.com/jobs?q=analyst",
    title: "Jobs search",
    body: el("body", {}, [
      el("main", {}, [
        el("h1", {}, [], "Jobs"),
        el("p", {}, [], "124 jobs found"),
        ...cards
      ])
    ])
  });
  const sandbox = loadExtractorSandbox(document, document.location.href, [universalSource]);
  assert.equal(sandbox.RoleSiftExtractors.extractUniversalDomJob(), null);
  assert.equal(sandbox.RoleSiftExtractors.getUniversalJobPostingRejection().code, "LISTING_PAGE");
}

function assertNonJobPageRejected() {
  const document = fakeDocument({
    url: "https://example.com/about",
    title: "About Example",
    body: el("body", {}, [
      el("main", {}, [
        el("h1", {}, [], "About Example"),
        el("p", {}, [], repeated("We build useful software for customers and publish occasional company updates.", 20))
      ])
    ])
  });
  const sandbox = loadExtractorSandbox(document, document.location.href, [universalSource]);
  assert.equal(sandbox.RoleSiftExtractors.extractUniversalDomJob(), null);
  assert.equal(sandbox.RoleSiftExtractors.getUniversalJobPostingRejection().code, "NON_JOB_PAGE");
}

function assertLongUniversalPostingPreparedSafely() {
  const repeatedRequirement = repeated("Requirements include analytical thinking, written communication, and willingness to learn SQL.", 300);
  const document = fakeDocument({
    url: "https://example.com/roles/graduate-data-analyst",
    title: "Graduate Data Analyst",
    body: el("body", {}, [
      el("main", { class: "posting" }, [
        el("h1", {}, [], "Graduate Data Analyst"),
        el("div", { class: "company-name" }, [], "Example Data Ltd"),
        el("div", { class: "location" }, [], "London, hybrid"),
        el("section", { class: "description" }, [], [
          "About the role",
          "You will analyse customer data, build reports, and present insights.",
          "Requirements",
          repeatedRequirement,
          "Responsibilities",
          repeated("Analyse data, improve dashboards, and communicate findings.", 160),
          "Benefits",
          "Salary GBP 31,000, mentoring, hybrid working, pension."
        ].join("\n"))
      ])
    ])
  });
  const sandbox = loadExtractorSandbox(document, document.location.href, [universalSource]);
  const job = sandbox.RoleSiftExtractors.extractUniversalDomJob();
  const prepared = sandbox.RoleSiftShared.prepareJobTextForScan(job);
  assert.ok(prepared.text.length <= 28_000, "prepared scan text should stay under shared cap");
  assert.ok(prepared.text.length >= 300, "prepared scan text should retain useful role details");
  assert.match(prepared.text, /Graduate Data Analyst/i);
  const occurrences = (prepared.text.match(/Requirements include analytical thinking/g) || []).length;
  assert.ok(occurrences < 20, "duplicate repeated lines should be removed before backend submission");
}

function assertLegacyFallbackPrivacyFilters() {
  const requiredFilters = [
    "\"input\"",
    "\"textarea\"",
    "\"select\"",
    "\"[hidden]\"",
    "\"[aria-hidden='true']\"",
    "\"[class*='cookie' i]\"",
    "\"[class*='recommend' i]\""
  ];
  for (const filter of requiredFilters) {
    assert.ok(contentIndexSource.includes(filter), `legacy page fallback should strip ${filter}`);
  }
}

function loadExtractorSandbox(document, href, sources) {
  const sandbox = {
    window: null,
    document,
    location: new URL(href),
    URL,
    JSON,
    console,
    setTimeout,
    clearTimeout
  };
  sandbox.window = sandbox;
  sandbox.window.location = sandbox.location;
  sandbox.window.CSS = {
    escape(value) {
      return String(value).replace(/"/g, '\\"');
    }
  };
  sandbox.window.getComputedStyle = () => ({ display: "block", visibility: "visible" });
  document.location = sandbox.location;
  document.defaultView = sandbox.window;
  vm.runInNewContext(sharedSource, sandbox, { filename: "shared.js" });
  vm.runInNewContext(domainPolicySource, sandbox, { filename: "domainPolicy.js" });
  vm.runInNewContext(scanContextSource, sandbox, { filename: "scanContext.js" });
  vm.runInNewContext(jobMetadataSource, sandbox, { filename: "jobMetadata.js" });
  for (const source of sources) {
    vm.runInNewContext(source, sandbox, { filename: "extractor.js" });
  }
  return sandbox;
}

function validLinkedInDescription() {
  return [
    "About the job",
    "You will analyse product usage, build weekly insight reports, and communicate findings to stakeholders.",
    "Responsibilities include dashboard maintenance, customer research, and experiment reporting.",
    "Requirements include analytical thinking, clear written communication, and willingness to learn SQL.",
    "Benefits include mentoring, hybrid working, pension, and a graduate development programme.",
    "Apply by 30 June 2026."
  ].join("\n");
}

function fakeDocument({ url, title, body, scripts = [], metas = [] }) {
  const scriptNodes = scripts.map((script) => el("script", { type: script.type }, [], script.text));
  const metaNodes = metas.map((meta) => el("meta", meta, [], ""));
  const documentElement = el("html", {}, [body, ...scriptNodes, ...metaNodes]);
  const location = new URL(url);
  const document = {
    title,
    body,
    documentElement,
    location,
    defaultView: null,
    createElement(tagName) {
      return el(tagName);
    },
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    },
    querySelectorAll(selector) {
      return queryAll(documentElement, selector, true);
    }
  };
  return document;
}

function el(tagName, attrs = {}, children = [], text = "") {
  const node = {
    tagName: String(tagName || "div").toUpperCase(),
    nodeType: 1,
    attrs: { ...attrs },
    children: Array.isArray(children) ? children : [],
    parentNode: null,
    removed: false,
    hidden: Boolean(attrs.hidden),
    dataset: {},
    _text: String(text || ""),
    get id() {
      return this.attrs.id || "";
    },
    get className() {
      return this.attrs.class || "";
    },
    get textContent() {
      return nodeText(this);
    },
    set textContent(value) {
      this._text = String(value || "");
    },
    get innerText() {
      return nodeText(this);
    },
    set innerText(value) {
      this._text = String(value || "");
    },
    set innerHTML(value) {
      this._text = String(value || "").replace(/<[^>]+>/g, " ");
      this.children = [];
    },
    get innerHTML() {
      return this._text;
    },
    getAttribute(name) {
      return this.attrs[name] || "";
    },
    setAttribute(name, value) {
      this.attrs[name] = String(value);
    },
    remove() {
      this.removed = true;
    },
    cloneNode(deep) {
      return el(this.tagName.toLowerCase(), { ...this.attrs }, deep ? this.children.map((child) => child.cloneNode(true)) : [], this._text);
    },
    closest(selector) {
      let current = this;
      while (current) {
        if (matchesAny(current, selector)) return current;
        current = current.parentNode;
      }
      return null;
    },
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    },
    querySelectorAll(selector) {
      return queryAll(this, selector, false);
    }
  };
  node.children.forEach((child) => {
    child.parentNode = node;
  });
  if (attrs.dataset) node.dataset = attrs.dataset;
  return node;
}

function queryAll(root, selector, includeRoot) {
  const selectors = splitSelectors(selector);
  const nodes = includeRoot ? [root, ...descendants(root)] : descendants(root);
  return nodes.filter((node) => selectors.some((item) => matchesSimple(node, item)));
}

function descendants(node) {
  return (node.children || []).flatMap((child) => [child, ...descendants(child)]);
}

function matchesAny(node, selector) {
  return splitSelectors(selector).some((item) => matchesSimple(node, item));
}

function matchesSimple(node, selector) {
  const clean = String(selector || "").trim();
  if (!clean || node.removed) return false;
  const tag = node.tagName.toLowerCase();
  const className = String(node.attrs.class || "").toLowerCase();
  const id = String(node.attrs.id || "").toLowerCase();
  const role = String(node.attrs.role || "").toLowerCase();
  const href = String(node.attrs.href || "");
  const type = String(node.attrs.type || "");
  const dataTestId = String(node.attrs["data-testid"] || "").toLowerCase();

  if (clean === "*") return true;
  if (/^[a-z]+$/i.test(clean)) return tag === clean.toLowerCase();
  if (clean === "h1" || clean === "h2" || clean === "h3") return tag === clean;
  if (clean === "h1, h2") return tag === "h1" || tag === "h2";
  if (clean === "a[href]") return tag === "a" && Boolean(href);
  if (clean === "img[alt]") return tag === "img" && Boolean(node.attrs.alt);
  if (clean === "button") return tag === "button";
  if (clean === "[role='button']") return role === "button";
  if (clean === "[role='main']") return role === "main";
  if (clean === "script[type='application/ld+json']") return tag === "script" && type === "application/ld+json";
  if (clean.startsWith("meta[")) {
    const expected = clean.match(/(?:name|property)="([^"]+)"/)?.[1] || "";
    return tag === "meta" && (node.attrs.name === expected || node.attrs.property === expected);
  }
  if (clean.startsWith(".")) return className.split(/\s+/).includes(clean.slice(1).toLowerCase());
  if (clean.startsWith("#")) return id === clean.slice(1).toLowerCase();
  const attributeClauses = [...clean.matchAll(/\[([\w-]+)(?:([*]?=)['"]?([^'"\]]+)['"]?)?\s*(?:i)?\]/gi)];
  if (attributeClauses.length) {
    const tagPrefix = clean.match(/^([a-z][\w-]*)/i)?.[1]?.toLowerCase() || "";
    if (tagPrefix && tag !== tagPrefix) return false;
    return attributeClauses.every((match) => {
      const name = match[1];
      const operator = match[2] || "";
      const expected = String(match[3] || "").trim().toLowerCase();
      const actual = String(node.attrs[name] || "").toLowerCase();
      if (!operator) return Object.prototype.hasOwnProperty.call(node.attrs, name);
      if (operator === "*=") return actual.includes(expected);
      return actual === expected;
    });
  }
  if (clean.includes("[class*='")) {
    const needle = clean.match(/\[class\*='([^']+)'/i)?.[1]?.toLowerCase() || "";
    return Boolean(needle && className.includes(needle));
  }
  if (clean.includes("[id*='")) {
    const needle = clean.match(/\[id\*='([^']+)'/i)?.[1]?.toLowerCase() || "";
    return Boolean(needle && id.includes(needle));
  }
  if (clean.includes("[data-testid*='")) {
    const needle = clean.match(/\[data-testid\*='([^']+)'/i)?.[1]?.toLowerCase() || "";
    return Boolean(needle && dataTestId.includes(needle));
  }
  if (clean.includes("[href*='")) {
    const needle = clean.match(/\[href\*='([^']+)'/i)?.[1] || "";
    return tag === "a" && href.includes(needle);
  }
  return false;
}

function splitSelectors(selector) {
  return String(selector || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function nodeText(node) {
  if (!node || node.removed) return "";
  return [node._text, ...(node.children || []).map(nodeText)].filter(Boolean).join("\n");
}

function repeated(value, count) {
  return Array.from({ length: count }, () => value).join("\n");
}
