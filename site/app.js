(function () {
  const STORAGE_KEYS = {
    session: "rolesift_site_session",
    devSession: "rolesift_dev_session",
    planOverrides: "rolesift_plan_overrides",
    localCvDraft: "rolesift_local_cv_draft",
    jobFitProfile: "rolesift_job_fit_profile"
  };
  const LEGACY_STORAGE_KEYS = {
    [STORAGE_KEYS.session]: "role" + "check_site_session",
    [STORAGE_KEYS.devSession]: "role" + "check_dev_session",
    [STORAGE_KEYS.planOverrides]: "role" + "check_plan_overrides",
    [STORAGE_KEYS.localCvDraft]: "role" + "check_local_cv_draft",
    [STORAGE_KEYS.jobFitProfile]: "role" + "check_job_fit_profile"
  };
  const SITE_USER_BOUND_STORAGE_KEYS = [
    ...Object.values(STORAGE_KEYS),
    ...Object.values(LEGACY_STORAGE_KEYS),
    "rolesift_supabase_session",
    "rolesift_profile_status",
    "role" + "check_supabase_session",
    "role" + "check_profile_status",
    "rolesift_internal_dev_name",
    "rolesift_internal_dev_password"
  ];

  const PUBLIC_DEVELOPER_ACCESS_ENABLED = false;
  const MAX_CV_UPLOAD_BYTES = 5 * 1024 * 1024;
  const SUPPORTED_CV_UPLOAD_EXTENSIONS = [".pdf", ".docx", ".txt"];
  const PRIVATE_BETA_CHECKOUT_MESSAGE = "RoleSift is currently invite-only. Paid checkout will open after limited testing.";
  const SetupNavigation = window.RoleSiftSetupNavigation;
  const PAID_CHECKOUT_UNAVAILABLE_MESSAGE = PRIVATE_BETA_CHECKOUT_MESSAGE;
  const CHROME_WEB_STORE_URL = "https://chromewebstore.google.com/detail/rolesift/bcfdfkgonaljdogklcbopkpfflbicdol";
  const ROLESIFT_EXTENSION_ID = "bcfdfkgonaljdogklcbopkpfflbicdol";
  const ROLESIFT_PRIVATE_TEST_EXTENSION_ID = "acbejamelfjgaknicnlfpdnlbffggfgi";
  const ROLESIFT_EXTENSION_IDS = [ROLESIFT_EXTENSION_ID, ROLESIFT_PRIVATE_TEST_EXTENSION_ID];
  const ROLESIFT_EXTENSION_AUTH_PATH = "/auth-callback";
  const ROLESIFT_EXTENSION_REDIRECT_URI = `https://${ROLESIFT_EXTENSION_ID}.chromiumapp.org${ROLESIFT_EXTENSION_AUTH_PATH}`;
  const TARGET_ROLE_OPTIONS = {
    "Marketing": ["Marketing Assistant", "Digital Marketing Executive", "Content Marketing Assistant", "Social Media Executive", "Brand Assistant", "Other", "Not sure yet"],
    "Finance": ["Finance Analyst", "Investment Banking Analyst", "Audit Associate", "Tax Associate", "Risk Analyst", "Other", "Not sure yet"],
    "Consulting": ["Consulting Analyst", "Strategy Analyst", "Business Analyst", "Associate Consultant", "Implementation Consultant", "Other", "Not sure yet"],
    "Technology": ["Software Engineer", "Product Analyst", "Technical Support Specialist", "QA Tester", "Solutions Consultant", "Other", "Not sure yet"],
    "Data & Analytics": ["Data Analyst", "Business Analyst", "Reporting Analyst", "Insights Analyst", "Analytics Consultant", "Other", "Not sure yet"],
    "Sales": ["Sales Development Representative", "Business Development Representative", "Account Executive", "Customer Success Associate", "Other", "Not sure yet"],
    "Operations": ["Operations Analyst", "Operations Associate", "Supply Chain Analyst", "Project Coordinator", "Business Operations Associate", "Other", "Not sure yet"],
    "Human Resources": ["HR Assistant", "People Operations Associate", "Recruitment Coordinator", "Talent Acquisition Associate", "Learning and Development Assistant", "Other", "Not sure yet"],
    "Product": ["Product Analyst", "Associate Product Manager", "Product Operations Associate", "Product Marketing Assistant", "Other", "Not sure yet"],
    "Design": ["UX Designer", "UI Designer", "Graphic Designer", "Product Designer", "Design Research Assistant", "Other", "Not sure yet"],
    "Engineering": ["Graduate Engineer", "Mechanical Engineer", "Civil Engineer", "Electrical Engineer", "Process Engineer", "Other", "Not sure yet"],
    "Law": ["Trainee Solicitor", "Paralegal", "Legal Assistant", "Compliance Analyst", "Legal Operations Assistant", "Other", "Not sure yet"],
    "Healthcare": ["Healthcare Assistant", "Clinical Administrator", "Public Health Assistant", "Healthcare Analyst", "Other", "Not sure yet"],
    "Education": ["Teaching Assistant", "Education Coordinator", "Tutor", "Learning Support Assistant", "Graduate Teaching Programme", "Other", "Not sure yet"],
    "Public Sector": ["Policy Assistant", "Civil Service Fast Stream", "Public Affairs Assistant", "Research Officer", "Programme Assistant", "Other", "Not sure yet"],
    "Sustainability": ["Sustainability Analyst", "ESG Analyst", "Environmental Consultant", "Climate Research Assistant", "Sustainability Coordinator", "Other", "Not sure yet"],
    "Media & Communications": ["Communications Assistant", "PR Assistant", "Editorial Assistant", "Content Producer", "Media Planner", "Other", "Not sure yet"],
    "Other": ["Other", "Not sure yet"],
    "Not sure yet": ["Not sure yet"]
  };
  const TARGET_INDUSTRIES = Object.keys(TARGET_ROLE_OPTIONS);
  const TARGET_COUNTRIES = [
    "Remote / no fixed country", "United Kingdom", "United States", "Canada", "Australia", "Ireland", "Germany", "France", "Netherlands",
    "Afghanistan", "Albania", "Algeria", "Andorra", "Angola", "Antigua and Barbuda", "Argentina", "Armenia", "Austria", "Azerbaijan",
    "Bahamas", "Bahrain", "Bangladesh", "Barbados", "Belarus", "Belgium", "Belize", "Benin", "Bhutan", "Bolivia", "Bosnia and Herzegovina",
    "Botswana", "Brazil", "Brunei", "Bulgaria", "Burkina Faso", "Burundi", "Cabo Verde", "Cambodia", "Cameroon", "Central African Republic",
    "Chad", "Chile", "China", "Colombia", "Comoros", "Congo", "Costa Rica", "Cote d'Ivoire", "Croatia", "Cuba", "Cyprus", "Czechia",
    "Democratic Republic of the Congo", "Denmark", "Djibouti", "Dominica", "Dominican Republic", "Ecuador", "Egypt", "El Salvador",
    "Equatorial Guinea", "Eritrea", "Estonia", "Eswatini", "Ethiopia", "Fiji", "Finland", "Gabon", "Gambia", "Georgia", "Ghana",
    "Greece", "Grenada", "Guatemala", "Guinea", "Guinea-Bissau", "Guyana", "Haiti", "Honduras", "Hungary", "Iceland", "India",
    "Indonesia", "Iran", "Iraq", "Israel", "Italy", "Jamaica", "Japan", "Jordan", "Kazakhstan", "Kenya", "Kiribati", "Kuwait",
    "Kyrgyzstan", "Laos", "Latvia", "Lebanon", "Lesotho", "Liberia", "Libya", "Liechtenstein", "Lithuania", "Luxembourg",
    "Madagascar", "Malawi", "Malaysia", "Maldives", "Mali", "Malta", "Marshall Islands", "Mauritania", "Mauritius", "Mexico",
    "Micronesia", "Moldova", "Monaco", "Mongolia", "Montenegro", "Morocco", "Mozambique", "Myanmar", "Namibia", "Nauru", "Nepal",
    "New Zealand", "Nicaragua", "Niger", "Nigeria", "North Korea", "North Macedonia", "Norway", "Oman", "Pakistan", "Palau",
    "Palestine", "Panama", "Papua New Guinea", "Paraguay", "Peru", "Philippines", "Poland", "Portugal", "Qatar", "Romania",
    "Russia", "Rwanda", "Saint Kitts and Nevis", "Saint Lucia", "Saint Vincent and the Grenadines", "Samoa", "San Marino",
    "Sao Tome and Principe", "Saudi Arabia", "Senegal", "Serbia", "Seychelles", "Sierra Leone", "Singapore", "Slovakia", "Slovenia",
    "Solomon Islands", "Somalia", "South Africa", "South Korea", "South Sudan", "Spain", "Sri Lanka", "Sudan", "Suriname",
    "Sweden", "Switzerland", "Syria", "Taiwan", "Tajikistan", "Tanzania", "Thailand", "Timor-Leste", "Togo", "Tonga",
    "Trinidad and Tobago", "Tunisia", "Turkey", "Turkmenistan", "Tuvalu", "Uganda", "Ukraine", "United Arab Emirates", "Uruguay",
    "Uzbekistan", "Vanuatu", "Vatican City", "Venezuela", "Vietnam", "Yemen", "Zambia", "Zimbabwe"
  ];
  const START_AVAILABILITY_LABELS = {
    available_immediately: "Available immediately",
    specific_date: "Available from a specific date",
    after_graduation: "Available after graduation",
    flexible: "Flexible / depends on role",
    not_sure: "Not sure yet"
  };
  const START_WINDOW_LABELS = {
    immediately: "Immediately",
    within_1_month: "Within 1 month",
    "1_3_months": "1-3 months",
    "3_6_months": "3-6 months",
    "6_plus_months": "6+ months",
    graduate_scheme_intake: "Graduate scheme intake",
    flexible: "Flexible"
  };
  const START_AVAILABILITY_VALUES = new Set(Object.keys(START_AVAILABILITY_LABELS));
  const START_WINDOW_VALUES = new Set(Object.keys(START_WINDOW_LABELS));
  const MAX_START_DATE_NOTES_CHARS = 500;
  const CV_REPLACE_WARNING_TEXT = "This will replace the CV used for future scans. Previous scan results will not be automatically recalculated.";
  const CV_UPDATE_SUCCESS_TEXT = "CV updated successfully. Future scans will use this version.";
  ensureFavicon();

  const API_PRICING = {
    model: "GPT-5.4 mini",
    inputPerMillion: 0.75,
    outputPerMillion: 4.5,
    source: "https://openai.com/api/pricing/"
  };

  const SCAN_COSTS = {
    quick: calculateCost(2000, 500),
    full: calculateCost(6000, 1200),
    deep: calculateCost(12000, 2500)
  };

  const AVG_SCAN_COST = (
    SCAN_COSTS.quick * 0.5 +
    SCAN_COSTS.full * 0.35 +
    SCAN_COSTS.deep * 0.15
  );

  const DEFAULT_PLANS = [
    {
      key: "free",
      name: "Free",
      outcome: "Try RoleSift",
      price: "£0",
      allowance: "4 free Quick Check scans",
      equivalent: "8 lifetime credits",
      weeklyCredits: 0,
      monthlyCredits: 8,
      decision: "See whether RoleSift changes how you shortlist before paying.",
      bestFor: "Students testing the decision workflow.",
      exampleUsage: "Example: 4 Quick Checks.",
      unlocked: ["Quick Check"],
      locked: ["Profile Match", "Application Strategy"],
      note: "Confirm email first. Upgrade when your free scans are used.",
      featured: false
    },
    {
      key: "pro",
      name: "Pro",
      outcome: "Go deeper when a role is worth it",
      price: "£7.99/mo",
      allowance: "200 scans per monthly billing period",
      equivalent: "One shared allowance across all three analysis depths",
      weeklyCredits: 100,
      monthlyCredits: 435,
      decision: "Start with Quick Check, then choose optional deeper analysis after your result.",
      bestFor: "Applicants who want profile comparisons and application guidance.",
      exampleUsage: "Quick Check, Profile Match or Application Strategy: 1 scan each.",
      unlocked: ["Quick Check", "Profile Match", "Application Strategy"],
      locked: [],
      note: "Each completed analysis counts as one scan, including optional deeper analyses. Failed scans and cached replays do not use quota. Existing subscriptions keep their current terms.",
      featured: true
    }
  ];

  const PLAN_ORDER = {
    free: 0,
    beta: 0,
    starter: 1,
    beta_pro: 2,
    plus: 2,
    pro: 3
  };

  let pricingAccountState = {
    status: "loading",
    authenticated: false,
    currentPlan: "free",
    account: null
  };
  let publicPaidCheckoutEnabled = false;
  let publicAcquisitionConfig = {
    mode: "private_beta",
    configured: false,
    signupEnabled: false,
    inviteRequired: true,
    rolePathEnabled: false,
    supportEmail: "",
    privacyControllerName: "",
    privacyControllerAddress: ""
  };

  function rolePathUiEnabled() {
    return publicAcquisitionConfig.rolePathEnabled === true || currentFileName().startsWith("dev-");
  }

  function initCookieSettingsModal() {
    const STORAGE_KEY = "rolesift_cookie_prefs_v1";
    const defaults = { necessary: true, analytics: false, marketing: false };

    const readPrefs = () => {
      try {
        JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
        return Object.assign({}, defaults);
      } catch (e) {
        return Object.assign({}, defaults);
      }
    };

    const savePrefs = (prefs) => {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs)); } catch (e) {}
    };

    let modalEl = null;

    const buildModal = () => {
      const el = document.createElement("div");
      el.className = "cookie-modal";
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-modal", "true");
      el.setAttribute("aria-labelledby", "cookieSettingsTitle");
      el.innerHTML = `
        <div class="cookie-modal-backdrop" data-cookie-close></div>
        <div class="cookie-modal-panel">
          <div class="cookie-modal-head">
            <h2 id="cookieSettingsTitle"><span aria-hidden="true">🍪</span> Cookie Settings</h2>
            <button type="button" class="cookie-modal-back" data-cookie-close>Back</button>
          </div>
          <div class="cookie-modal-body">
            <div class="cookie-row">
              <div class="cookie-row-info">
                <strong>Necessary</strong>
                <span>Required for core site functionality.</span>
              </div>
              <label class="cookie-toggle is-locked" aria-label="Necessary cookies are always on">
                <input type="checkbox" checked disabled>
                <span class="cookie-toggle-track"></span>
              </label>
            </div>
            <div class="cookie-row">
              <div class="cookie-row-info">
                <strong>Analytics — not in use</strong>
                <span>RoleSift does not currently set optional analytics cookies.</span>
              </div>
              <label class="cookie-toggle is-locked" aria-label="Analytics cookies are not in use">
                <input type="checkbox" data-cookie-pref="analytics" disabled>
                <span class="cookie-toggle-track"></span>
              </label>
            </div>
            <div class="cookie-row">
              <div class="cookie-row-info">
                <strong>Marketing — not in use</strong>
                <span>RoleSift does not currently set advertising or marketing cookies.</span>
              </div>
              <label class="cookie-toggle is-locked" aria-label="Marketing cookies are not in use">
                <input type="checkbox" data-cookie-pref="marketing" disabled>
                <span class="cookie-toggle-track"></span>
              </label>
            </div>
          </div>
          <div class="cookie-modal-actions">
            <button type="button" class="cookie-btn cookie-btn-primary" data-cookie-save>Close settings</button>
          </div>
        </div>
      `;
      document.body.appendChild(el);
      return el;
    };

    const setToggles = (prefs) => {
      if (!modalEl) return;
      modalEl.querySelectorAll("[data-cookie-pref]").forEach((input) => {
        const key = input.getAttribute("data-cookie-pref");
        input.checked = !!prefs[key];
      });
    };

    const open = () => {
      if (!modalEl) {
        modalEl = buildModal();
        modalEl.addEventListener("click", (e) => {
          const t = e.target;
          if (t.matches("[data-cookie-close]")) close();
          else if (t.matches("[data-cookie-save]")) {
            savePrefs({ necessary: true, analytics: false, marketing: false });
            close();
          }
        });
        document.addEventListener("keydown", (e) => {
          if (e.key === "Escape" && modalEl?.classList.contains("is-open")) close();
        });
      }
      setToggles(readPrefs());
      modalEl.classList.add("is-open");
      document.body.style.overflow = "hidden";
    };

    const close = () => {
      if (!modalEl) return;
      modalEl.classList.remove("is-open");
      document.body.style.overflow = "";
    };

    document.addEventListener("click", (event) => {
      const link = event.target.closest("a[data-cookie-settings]");
      if (!link) return;
      event.preventDefault();
      open();
    });
  }

  function initBackToTop() {
    const btn = document.querySelector("[data-back-to-top]");
    if (!btn) return;
    const update = () => {
      if (window.scrollY > 400) btn.classList.add("is-visible");
      else btn.classList.remove("is-visible");
    };
    btn.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    update();
    window.addEventListener("scroll", update, { passive: true });
  }

  function initScrolledNav() {
    const targets = Array.from(document.querySelectorAll(".top-nav, .dashboard-mobile-bar"));
    if (!targets.length) return;
    const update = () => {
      const scrolled = window.scrollY > 8;
      targets.forEach((el) => el.classList.toggle("is-scrolled", scrolled));
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
  }

  function initDecisionTimeline() {
    const timelines = Array.from(document.querySelectorAll(".decision-timeline"));
    if (!timelines.length) return;

    const setups = timelines.map((timeline) => {
      const steps = Array.from(timeline.querySelectorAll(".timeline-step"));
      timeline.style.setProperty("--timeline-progress", "0");
      return { timeline, steps };
    });

    const updateOne = ({ timeline, steps }) => {
      const rect = timeline.getBoundingClientRect();
      const vh = window.innerHeight;
      const start = vh * 0.8;
      const end = vh * 0.3;
      const raw = (start - rect.top) / (start - end);
      const progress = Math.max(0, Math.min(1, raw));
      timeline.style.setProperty("--timeline-progress", String(progress));
      steps.forEach((step, i) => {
        const threshold = (i + 1) / steps.length * 0.85;
        if (progress >= threshold) step.classList.add("is-lit");
        else step.classList.remove("is-lit");
      });
    };

    const updateAll = () => setups.forEach(updateOne);
    updateAll();
    window.addEventListener("scroll", updateAll, { passive: true });
    window.addEventListener("resize", updateAll);
  }

  function initTrackerDemoFilters() {
    const rail = document.querySelector(".tracker-filter-rail");
    const tbody = document.querySelector("[data-tracker-tbody]");
    if (!rail || !tbody) return;
    const rows = Array.from(tbody.querySelectorAll("[data-tracker-row]"));
    const buttons = Array.from(rail.querySelectorAll("[data-tracker-filter]"));
    buttons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.getAttribute("data-tracker-filter");
        buttons.forEach((b) => {
          b.classList.toggle("is-active", b === btn);
          b.setAttribute("aria-selected", b === btn ? "true" : "false");
        });
        rows.forEach((row) => {
          const cats = (row.getAttribute("data-tracker-cat") || "").split(/\s+/);
          const matches = key === "all" || cats.includes(key);
          row.style.display = matches ? "" : "none";
        });
      });
    });
  }

  function initFloatOnScroll() {
    const els = Array.from(document.querySelectorAll(".quick-fit-replica, .credit-budget-card"));
    if (!els.length) return;
    const startOffset = 120;
    const update = () => {
      const vh = window.innerHeight;
      els.forEach((el) => {
        const rect = el.getBoundingClientRect();
        const fromBottom = vh - rect.top;
        const revealRange = vh * 0.5;
        const progress = Math.max(0, Math.min(1, fromBottom / revealRange));
        const offset = startOffset * (1 - progress);
        el.style.transform = `translateY(${offset}px)`;
        el.style.opacity = String(progress);
      });
    };
    els.forEach((el) => { el.style.willChange = "transform, opacity"; });
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
  }

  function initLegalDocToc() {
    const tocLinks = Array.from(document.querySelectorAll(".legal-doc-toc-list a[href^='#']"));
    if (!tocLinks.length) return;
    const sections = tocLinks
      .map((link) => document.getElementById(link.getAttribute("href").slice(1)))
      .filter(Boolean);
    if (!sections.length) return;
    const update = () => {
      const offset = 140;
      let activeId = sections[0].id;
      for (const sec of sections) {
        const rect = sec.getBoundingClientRect();
        if (rect.top - offset <= 0) activeId = sec.id;
      }
      tocLinks.forEach((link) => {
        link.classList.toggle("is-active", link.getAttribute("href") === "#" + activeId);
      });
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    tocLinks.forEach((link) => {
      link.addEventListener("click", (e) => {
        const id = link.getAttribute("href").slice(1);
        const target = document.getElementById(id);
        if (!target) return;
        e.preventDefault();
        const top = target.getBoundingClientRect().top + window.pageYOffset - 96;
        window.scrollTo({ top, behavior: "smooth" });
        history.replaceState(null, "", "#" + id);
      });
    });
  }

  function initScrollTypewriter() {
    const containers = document.querySelectorAll("[data-typewriter]");
    if (!containers.length) return;
    containers.forEach((container) => {
      // Split each text node into word spans, preserving inline elements like <strong>
      const wordSpans = [];
      const walk = (node) => {
        if (node.nodeType === Node.TEXT_NODE) {
          const text = node.textContent;
          if (!text.trim()) return;
          const frag = document.createDocumentFragment();
          const tokens = text.split(/(\s+)/);
          tokens.forEach((tok) => {
            if (!tok) return;
            if (/^\s+$/.test(tok)) {
              frag.appendChild(document.createTextNode(tok));
            } else {
              const span = document.createElement("span");
              span.className = "tw-word";
              span.textContent = tok;
              frag.appendChild(span);
              wordSpans.push(span);
            }
          });
          node.parentNode.replaceChild(frag, node);
        } else if (node.nodeType === Node.ELEMENT_NODE) {
          Array.from(node.childNodes).forEach(walk);
        }
      };
      Array.from(container.childNodes).forEach(walk);
      container._twWords = wordSpans;
    });

    const reveal = () => {
      const vh = window.innerHeight;
      containers.forEach((container) => {
        const words = container._twWords;
        if (!words || !words.length) return;
        const rect = container.getBoundingClientRect();
        // Progress: 0 when bottom of container is at bottom of viewport,
        // 1 when top of container is at top of viewport.
        const start = vh * 0.85; // start revealing when container enters 85% down
        const end = vh * 0.15;   // fully revealed when its top hits 15% from top
        const progress = Math.max(0, Math.min(1, (start - rect.top) / (start - end)));
        const count = Math.floor(progress * words.length);
        words.forEach((w, i) => {
          if (i < count) w.classList.add("tw-revealed");
          else w.classList.remove("tw-revealed");
        });
      });
    };

    reveal();
    window.addEventListener("scroll", reveal, { passive: true });
    window.addEventListener("resize", reveal);
  }

  document.addEventListener("DOMContentLoaded", async () => {
    initLightweightAnalyticsHooks();
    renderTopNavigation();
    initScrolledNav();
    initBackToTop();
    initCookieSettingsModal();
    initScrollTypewriter();
    initFloatOnScroll();
    initDecisionTimeline();
    initTrackerDemoFilters();
    initLegalDocToc();
    hydrateChromeStoreLinks();
    initDropdowns();
    syncTopNavigationActiveState();
    initDashboardShell();
    initScrolledNav();
    renderInitialLoadingStates();
    window.addEventListener("hashchange", syncTopNavigationActiveState);
    await refreshPublicCheckoutConfig();
    applyPublicAcquisitionState();
    renderPlanCards();
    initPricingCalculator();
    renderCostMath();
    initCheckoutButtons();
    await initLogin();
    await initCreateAccount();
    initConfirmEmailPage();
    initInviteAccessPage();
    upgradeDashboardBanners();
    await initPricingAccess();
    await initProfileSetup();
    await initAccountSettings();
    initPrivacyControls();
    initBillingPortalButton();
    await renderUserDashboard();
    await renderScanHistoryDashboard();
    await renderPriorityPlanDashboard();
    await renderApplicationsDashboard();
    await renderApplicationRolePathDashboard();
    await renderPlansDashboard();
    await renderAdminValidationDashboard();
    renderDeveloperDashboard();
    // Marketing pages should render immediately; account/nav enrichment can finish after paint.
    renderProfileMenu().catch(() => {
      setMarketingNavAuthState({
        label: "Log in",
        email: "Not signed in",
        plan: "Free account available",
        allowance: "Create an account to start scanning",
        authenticated: false
      });
    });
  });

  function initLightweightAnalyticsHooks() {
    document.addEventListener("click", (event) => {
      const target = event.target.closest("[data-analytics-event]");
      if (!target) return;
      trackRoleSiftEvent(target.dataset.analyticsEvent, {
        target: target.getAttribute("href") || target.dataset.checkoutPlan || target.textContent?.trim() || ""
      });
    });
  }

  function renderInitialLoadingStates() {
    const dashboard = document.getElementById("userDashboard");
    if (dashboard && !dashboard.children.length) {
      renderDashboardLoadingSkeleton(dashboard, "Loading your dashboard.", {
        metricCount: 16,
        panelCount: 8,
        widePanels: [0, 7]
      });
    }

    const priorityPlan = document.getElementById("priorityPlanDashboard");
    if (priorityPlan && !priorityPlan.children.length) {
      renderDashboardLoadingSkeleton(priorityPlan, "Loading your Priority Plan.", {
        metricCount: 3,
        panelCount: 5,
        widePanels: [0, 1]
      });
    }

    const adminDashboard = document.getElementById("adminValidationDashboard");
    if (adminDashboard && !adminDashboard.children.length) {
      renderDashboardLoadingSkeleton(adminDashboard, "Loading validation dashboard.", {
        metricCount: 10,
        panelCount: 6,
        widePanels: [0, 5]
      });
    }

    renderSettingsLoadingSkeletons();
  }

  function renderDashboardLoadingSkeleton(target, label, options = {}) {
    const metricCount = Math.max(4, Number(options.metricCount || 16));
    const panelCount = Math.max(1, Number(options.panelCount || 8));
    const widePanels = Array.isArray(options.widePanels) ? options.widePanels : [0, 7];
    const metrics = Array.from({ length: metricCount }, () => `<span class="skeleton-card"></span>`).join("");
    const panels = Array.from({ length: panelCount }, (_, index) => {
      const wide = widePanels.includes(index) ? " wide" : "";
      return `<span class="skeleton-panel${wide}"></span>`;
    }).join("");
    target.innerHTML = `
      <section class="dashboard-loading-shell" role="status" aria-live="polite" aria-busy="true">
        <span class="visually-hidden">${escapeHtml(label)}</span>
        <div class="dashboard-loading-head" aria-hidden="true">
          <div class="skeleton-stack">
            <span class="skeleton-line skeleton-kicker"></span>
            <span class="skeleton-line skeleton-title"></span>
            <span class="skeleton-line skeleton-copy"></span>
          </div>
          <div class="skeleton-actions">
            <span class="skeleton-button"></span>
            <span class="skeleton-button"></span>
          </div>
        </div>
        <div class="skeleton-metric-grid" aria-hidden="true">${metrics}</div>
        <div class="skeleton-dashboard-grid" aria-hidden="true">${panels}</div>
      </section>
    `;
  }

  function renderDashboardErrorState(options = {}) {
    const title = options.title || "This section could not load";
    const message = options.message || "Check your connection and try again.";
    const retryLabel = options.retryLabel || "Retry now";
    return `
      <section class="dashboard-state-card dashboard-state-error" role="alert">
        <span class="dashboard-state-icon" aria-hidden="true">!</span>
        <div>
          <p class="eyebrow">Temporarily unavailable</p>
          <h1>${escapeHtml(title)}</h1>
          <p>${escapeHtml(message)}</p>
          <p class="dashboard-retry-note" data-dashboard-retry-note>Retrying automatically in 10 seconds.</p>
          <div class="hero-actions">
            <button class="button primary dark" type="button" data-dashboard-retry>${escapeHtml(retryLabel)}</button>
            ${options.secondaryHref ? `<a class="button secondary light" href="${escapeHtml(options.secondaryHref)}">${escapeHtml(options.secondaryLabel || "Back")}</a>` : ""}
          </div>
        </div>
      </section>`;
  }

  function bindDashboardRetry(target, retry) {
    if (!target || typeof retry !== "function") return;
    let completed = false;
    const run = () => {
      if (completed || !target.isConnected) return;
      completed = true;
      retry();
    };
    target.querySelector("[data-dashboard-retry]")?.addEventListener("click", run);
    window.setTimeout(run, 10_000);
  }

  function requestConfirmation(options = {}) {
    return new Promise((resolve) => {
      const previousFocus = document.activeElement;
      const overlay = document.createElement("div");
      overlay.className = "confirmation-overlay";
      overlay.innerHTML = `
        <section class="confirmation-dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirmationTitle" aria-describedby="confirmationDescription">
          <span class="confirmation-dialog-icon" aria-hidden="true">!</span>
          <h2 id="confirmationTitle">${escapeHtml(options.title || "Confirm this action")}</h2>
          <p id="confirmationDescription">${escapeHtml(options.message || "This action cannot be undone.")}</p>
          <div class="confirmation-dialog-actions">
            <button class="button secondary light" type="button" data-confirm-cancel>${escapeHtml(options.cancelLabel || "Cancel")}</button>
            <button class="button danger" type="button" data-confirm-accept>${escapeHtml(options.confirmLabel || "Confirm")}</button>
          </div>
        </section>`;
      const finish = (confirmed) => {
        document.removeEventListener("keydown", onKeydown, true);
        overlay.remove();
        previousFocus?.focus?.({ preventScroll: true });
        resolve(confirmed);
      };
      const onKeydown = (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          finish(false);
        }
      };
      overlay.addEventListener("click", (event) => {
        if (event.target === overlay || event.target.closest("[data-confirm-cancel]")) finish(false);
        if (event.target.closest("[data-confirm-accept]")) finish(true);
      });
      document.addEventListener("keydown", onKeydown, true);
      document.body.appendChild(overlay);
      overlay.querySelector("[data-confirm-cancel]")?.focus();
    });
  }

  function renderSettingsLoadingSkeletons() {
    const accountState = document.getElementById("settingsAccountState");
    if (accountState && /loading/i.test(accountState.textContent || "")) {
      accountState.setAttribute("role", "status");
      accountState.setAttribute("aria-live", "polite");
      accountState.setAttribute("aria-busy", "true");
      accountState.innerHTML = `
        <article class="settings-loading-card" aria-hidden="true"><span class="skeleton-line skeleton-stat"></span><small class="skeleton-line skeleton-caption"></small></article>
        <article class="settings-loading-card" aria-hidden="true"><span class="skeleton-line skeleton-stat"></span><small class="skeleton-line skeleton-caption"></small></article>
        <span class="visually-hidden">Loading account status.</span>
      `;
    }

    const cvState = document.getElementById("settingsCvProfileState");
    if (cvState && /loading cv status/i.test(cvState.textContent || "")) {
      cvState.innerHTML = `
        <div aria-hidden="true">
          <span class="skeleton-line skeleton-kicker"></span>
          <span class="skeleton-line skeleton-heading"></span>
          <span class="skeleton-line skeleton-copy"></span>
        </div>
        <span class="skeleton-button" aria-hidden="true"></span>
        <span class="visually-hidden">Loading CV status.</span>
      `;
    }

    const status = document.getElementById("settingsSaveStatus");
    if (status && /loading saved settings/i.test(status.textContent || "")) {
      status.innerHTML = `<span class="visually-hidden">Loading saved settings.</span>`;
    }
  }

  function hydrateChromeStoreLinks() {
    const support = getChromeInstallSupport();
    document.documentElement.dataset.extensionInstallTarget = support.canInstall ? "chrome-desktop" : support.mobile ? "mobile" : "non-chrome";
    document.querySelectorAll('a[href*="chromewebstore.google.com/detail/rolesift"]').forEach((link) => {
      link.setAttribute("href", CHROME_WEB_STORE_URL);
      link.setAttribute("target", "_blank");
      link.setAttribute("rel", "noopener noreferrer");
      if (!support.canInstall) replaceChromeInstallLink(link, support);
    });
  }

  function getChromeInstallSupport() {
    const mobile = isMobileBrowser();
    return {
      canInstall: !mobile && isGoogleChromeBrowser(),
      mobile,
      guidance: mobile
        ? "RoleSift currently supports Google Chrome on desktop. Open this page on desktop Chrome to install the extension."
        : "RoleSift currently supports Google Chrome. Open this page in Chrome on desktop to install the extension."
    };
  }

  function isGoogleChromeBrowser() {
    const ua = navigator.userAgent || "";
    if (navigator.brave) return false;
    const brands = Array.isArray(navigator.userAgentData?.brands) ? navigator.userAgentData.brands : [];
    if (brands.length) {
      const brandNames = brands.map((brand) => brand.brand);
      return brandNames.includes("Google Chrome") && !brandNames.some((brand) => /Microsoft Edge|Opera|Brave/i.test(brand));
    }
    return /\bChrome\//.test(ua) && !/\b(Edg|OPR|Opera|Brave|SamsungBrowser|CriOS|FxiOS)\//.test(ua);
  }

  function isMobileBrowser() {
    const ua = navigator.userAgent || "";
    const platform = navigator.platform || "";
    return Boolean(navigator.userAgentData?.mobile) ||
      /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua) ||
      (platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }

  function replaceChromeInstallLink(link, support) {
    const note = document.createElement("span");
    note.className = chromeInstallNoteClass(link);
    note.setAttribute("role", "note");
    note.textContent = chromeInstallGuidance(link, support);
    link.replaceWith(note);
  }

  function chromeInstallNoteClass(link) {
    if (link.classList.contains("mobile-sticky-cta")) return "mobile-sticky-browser-support";
    if (link.classList.contains("nav-cta")) return "nav-browser-support";
    if (link.classList.contains("button")) return "browser-support-message";
    return "browser-support-inline";
  }

  function chromeInstallGuidance(link, support = getChromeInstallSupport()) {
    const compact = link.classList.contains("nav-cta") || link.classList.contains("mobile-sticky-cta") || link.closest("footer");
    if (compact) return support.mobile ? "Desktop Chrome needed" : "Available for Google Chrome.";
    return support.guidance;
  }

  function chromeInstallCtaMarkup(className, analyticsEvent, label = "Add RoleSift to Chrome") {
    const support = getChromeInstallSupport();
    if (support.canInstall) {
      return `<a class="${className}" href="${CHROME_WEB_STORE_URL}" target="_blank" rel="noopener noreferrer" aria-label="Add RoleSift to Chrome from the Chrome Web Store" data-analytics-event="${analyticsEvent}">${label}</a>`;
    }
    const noteClass = className.includes("nav-cta") ? "nav-browser-support" : "browser-support-message";
    const guidance = className.includes("nav-cta") ? (support.mobile ? "Desktop Chrome needed" : "Available for Google Chrome.") : support.guidance;
    return `<span class="${noteClass}" role="note">${guidance}</span>`;
  }

  function trackRoleSiftEvent(name, detail = {}) {
    if (!name) return;
    window.dispatchEvent(new CustomEvent("rolesift:analytics", {
      detail: { name, detail, created_at: new Date().toISOString() }
    }));
  }

  function calculateCost(inputTokens, outputTokens) {
    return (inputTokens / 1000000) * API_PRICING.inputPerMillion + (outputTokens / 1000000) * API_PRICING.outputPerMillion;
  }

  function getPlans() {
    return DEFAULT_PLANS.map((plan) => ({ ...plan }));
  }

  function renderPlanCards() {
    document.querySelectorAll("[data-plan-cards]").forEach((target) => {
      const showInternalStats = target.hasAttribute("data-show-plan-stats");
      const requestedSet = target.dataset.planCards || "all";
      const plans = getPlans().filter((plan) => requestedSet !== "paid" || plan.key !== "free");
      target.innerHTML = plans.map((plan) => {
        const estimatedMonthlyScans = Math.max(1, Math.round((plan.monthlyCredits || 0) / 5));
        const monthlyCost = estimatedMonthlyScans * AVG_SCAN_COST;
        const fourX = monthlyCost * 4;
        const actionState = showInternalStats ? null : getPlanActionState(plan);
        const cardClass = actionState?.cardClass ? ` ${actionState.cardClass}` : "";
        return `
          <article class="${plan.featured ? "featured" : ""}${cardClass}" data-plan-card="${escapeHtml(plan.key)}">
            <small>${escapeHtml(plan.name)}</small>
            <h3>${escapeHtml(plan.outcome || plan.name)}</h3>
            <strong>${escapeHtml(plan.price)}</strong>
            <span class="plan-allowance">${escapeHtml(plan.allowance)}</span>
            <p class="plan-decision">${escapeHtml(plan.decision || plan.note || "")}</p>
            <span class="plan-best">${escapeHtml(plan.bestFor || "")}</span>
            <p class="plan-example">${escapeHtml(plan.exampleUsage || plan.equivalent || "")}</p>
            ${renderPlanDepthList(plan)}
            <details class="credit-note-details">
              <summary>Credits and limits</summary>
              <p>${escapeHtml(plan.allowance)} · ${escapeHtml(plan.equivalent || "")}</p>
              <p>${escapeHtml(plan.note)}</p>
            </details>
            ${!showInternalStats ? renderPlanAction(plan, actionState) : ""}
            ${showInternalStats ? `<em>API est. ${formatUsd(monthlyCost)} / mo at roughly ${estimatedMonthlyScans} blended scans · 4x API floor ${formatUsd(fourX)}</em>` : ""}
          </article>
        `;
      }).join("");
    });
  }

  function initPricingCalculator() {
    const form = document.querySelector("[data-pricing-calculator]");
    if (!form || form.dataset.bound === "true") return;
    form.dataset.bound = "true";
    const update = () => {
      const quick = Math.max(0, Number(form.elements.quick?.value || 0));
      const full = Math.max(0, Number(form.elements.full?.value || 0));
      const deep = Math.max(0, Number(form.elements.deep?.value || 0));
      const scans = quick + full + deep;
      const output = form.querySelector("[data-pricing-calculator-output]");
      if (output) {
        output.innerHTML = `<strong>${escapeHtml(String(scans))} scans in this mix</strong><span>Pro includes 200 completed scans per monthly billing period, shared across all depths. Optional deeper analyses each count as another scan.</span>`;
      }
    };
    form.addEventListener("input", update);
    update();
  }

  function renderPlanDepthList(plan) {
    const unlocked = Array.isArray(plan.unlocked) ? plan.unlocked : [];
    const locked = Array.isArray(plan.locked) ? plan.locked : [];
    return `
      <div class="plan-depth-list" aria-label="${escapeHtml(plan.name)} scan depth access">
        ${unlocked.map((item) => `<span class="unlocked">${escapeHtml(item)}</span>`).join("")}
        ${locked.map((item) => `<span class="locked">${escapeHtml(item)}</span>`).join("")}
      </div>
    `;
  }

  function renderPlanAction(plan, actionState = getPlanActionState(plan)) {
    if (actionState.type === "checkout") {
      return `<button type="button" class="button primary plan-action" data-checkout-plan="${escapeHtml(plan.key)}" data-analytics-event="pricing_cta_clicked">${escapeHtml(actionState.label)}</button>`;
    }
    if (actionState.type === "link") {
      return `<a class="button ${escapeHtml(actionState.buttonClass)} plan-action" href="${escapeHtml(actionState.href)}">${escapeHtml(actionState.label)}</a>`;
    }
    return `<button type="button" class="button ${escapeHtml(actionState.buttonClass)} plan-action" disabled aria-disabled="true">${escapeHtml(actionState.label)}</button>`;
  }

  function getPlanActionState(plan) {
    const routes = getNavRoutes();
    const key = normalizeSitePlan(plan.key);
    if (key === "pro" && pricingAccountState.status === "ready" && ["starter", "plus", "pro"].includes(normalizeSitePlan(pricingAccountState.currentPlan))) {
      return { type: "link", label: "Manage existing subscription", href: "/site/settings.html", buttonClass: "secondary light" };
    }

    if (pricingAccountState.status === "loading") {
      return disabledPlanAction("Checking account...", "");
    }

    if (!isPaidCheckoutLive()) {
      if (key === "free" && publicAcquisitionConfig.mode === "public_free" && publicAcquisitionConfig.signupEnabled) {
        if (pricingAccountState.status === "logged_out") {
          return {
            type: "link",
            label: "Create free account",
            href: routes.createAccount,
            buttonClass: "primary"
          };
        }
        return disabledPlanAction("Current free plan", "current-plan-card");
      }
      if (key === "free") {
        return disabledPlanAction(publicAcquisitionConfig.inviteRequired ? "Access code required" : "Signup unavailable", "blocked-plan-card");
      }
      return disabledPlanAction("Checkout opens after testing", "blocked-plan-card");
    }

    if (pricingAccountState.status === "logged_out") {
      if (key === "free") {
        return {
          type: "link",
          label: "Create account",
          href: routes.createAccount,
          buttonClass: "secondary light"
        };
      }
      return {
        type: "link",
        label: "Log in to choose plan",
        href: loginUrlForCurrentPage(),
        buttonClass: "primary"
      };
    }

    if (pricingAccountState.status === "unavailable") {
      return disabledPlanAction("Account status unavailable", "");
    }

    const currentPlan = normalizeSitePlan(pricingAccountState.currentPlan);
    const comparisonPlan = checkoutComparablePlan(currentPlan);
    const planRank = PLAN_ORDER[key] ?? 0;
    const currentRank = PLAN_ORDER[comparisonPlan] ?? 0;

    if (planRank === currentRank) {
      return disabledPlanAction(key === "free" ? "Current free plan" : "Current plan", "current-plan-card");
    }

    if (planRank < currentRank) {
      return disabledPlanAction("Included below current plan", "blocked-plan-card");
    }

    if (key === "free") {
      return disabledPlanAction("Included in every account", "blocked-plan-card");
    }

    return {
      type: "checkout",
      label: comparisonPlan === "free" ? `Choose ${plan.name}` : `Upgrade to ${plan.name}`,
      buttonClass: "primary",
      cardClass: "upgrade-plan-card"
    };
  }

  function disabledPlanAction(label, cardClass) {
    return {
      type: "disabled",
      label,
      buttonClass: "secondary light disabled",
      cardClass
    };
  }

  async function initPricingAccess() {
    if (!document.querySelector("[data-plan-cards]:not([data-show-plan-stats])")) return;

    await refreshPublicCheckoutConfig();

    if (!window.RoleSiftAuth) {
      pricingAccountState = {
        status: "unavailable",
        authenticated: false,
        currentPlan: "free",
        account: null
      };
      renderPlanCards();
      renderDashboardSidebarAccountState({
        authenticated: false,
        email: "Not signed in",
        plan: "Account unavailable",
        allowance: "Refresh once auth loads"
      });
      showCheckoutStatus("Sign in or refresh account status to choose a plan.", true);
      return;
    }

    const token = await window.RoleSiftAuth.getAccessToken();
    if (!token) {
      pricingAccountState = {
        status: "logged_out",
        authenticated: false,
        currentPlan: "free",
        account: null
      };
      renderPlanCards();
      renderDashboardSidebarAccountState({
        authenticated: false,
        email: "Not signed in",
        plan: "Free account",
        allowance: "Log in to view plan and credits"
      });
      showCheckoutStatus(isPaidCheckoutLive() ? "Log in or create an account to choose a paid plan." : paidCheckoutUnavailableMessage());
      return;
    }

    const account = await fetchAccountStatus(token);
    if (!account?.ok) {
      pricingAccountState = {
        status: "unavailable",
        authenticated: true,
        currentPlan: "free",
        account: null
      };
      renderPlanCards();
      renderDashboardSidebarAccountState({
        authenticated: true,
        email: "Signed in",
        plan: "Plan unavailable",
        allowance: "Could not load credits"
      });
      showCheckoutStatus("Sign in or refresh account status to choose a plan.", true);
      return;
    }

    pricingAccountState = {
      status: "ready",
      authenticated: true,
      currentPlan: normalizeSitePlan(account.plan),
      account
    };
    renderPlanCards();
    const user = await window.RoleSiftAuth.getUser().catch(() => null);
    renderDashboardSidebarAccountFromAccount(user, account);
    showCheckoutStatus(pricingStatusMessage(account));
  }

  async function refreshPublicCheckoutConfig() {
    publicPaidCheckoutEnabled = false;
    publicAcquisitionConfig = {
      mode: "private_beta",
      configured: false,
      signupEnabled: false,
      inviteRequired: true,
      rolePathEnabled: false,
      supportEmail: "",
      privacyControllerName: "",
      privacyControllerAddress: ""
    };
    try {
      if (window.RoleSiftAuth?.getConfig) {
        const config = await window.RoleSiftAuth.getConfig();
        publicPaidCheckoutEnabled = Boolean(config?.paidCheckoutEnabled);
        publicAcquisitionConfig = {
          mode: String(config?.acquisitionMode || "private_beta"),
          configured: Boolean(config?.acquisitionConfigured),
          signupEnabled: Boolean(config?.signupEnabled),
          inviteRequired: config?.inviteRequired !== false,
          rolePathEnabled: Boolean(config?.rolePathEnabled),
          supportEmail: String(config?.supportEmail || ""),
          privacyControllerName: String(config?.privacyControllerName || ""),
          privacyControllerAddress: String(config?.privacyControllerAddress || "")
        };
      }
    } catch {
      publicPaidCheckoutEnabled = false;
    }
  }

  function applyPublicAcquisitionState() {
    document.documentElement.dataset.acquisitionMode = publicAcquisitionConfig.mode;
    document.documentElement.dataset.rolePathEnabled = String(rolePathUiEnabled());
    document.querySelectorAll("[data-privacy-controller-name]").forEach((element) => {
      element.textContent = publicAcquisitionConfig.privacyControllerName ||
        "Privacy controller legal name not configured; beta signup remains disabled.";
    });
    document.querySelectorAll("[data-privacy-controller-address]").forEach((element) => {
      element.textContent = publicAcquisitionConfig.privacyControllerAddress ||
        "Privacy controller postal address not configured; beta signup remains disabled.";
    });
    document.querySelectorAll("[data-rolepath-entry]").forEach((element) => {
      element.hidden = !rolePathUiEnabled();
    });
    document.querySelectorAll("[data-support-email]").forEach((element) => {
      const email = publicAcquisitionConfig.supportEmail;
      if (!email) {
        element.textContent = "Support email is not configured in this environment; public launch remains disabled.";
        if (element.tagName === "A") element.removeAttribute("href");
        element.setAttribute("aria-disabled", "true");
        return;
      }
      element.textContent = email;
      element.removeAttribute("aria-disabled");
      if (element.tagName === "A") {
        const subject = element.dataset.supportSubject ? `?subject=${encodeURIComponent(element.dataset.supportSubject)}` : "";
        element.setAttribute("href", `mailto:${email}${subject}`);
      }
    });
    document.querySelectorAll("[data-support-mailto]").forEach((element) => {
      const email = publicAcquisitionConfig.supportEmail;
      if (!email) {
        element.hidden = true;
        element.setAttribute("aria-disabled", "true");
        return;
      }
      element.hidden = false;
      element.removeAttribute("aria-disabled");
      if (element.tagName !== "A") return;
      const subject = element.dataset.supportSubject ? `?subject=${encodeURIComponent(element.dataset.supportSubject)}` : "";
      element.setAttribute("href", `mailto:${email}${subject}`);
    });
    document.querySelectorAll("[data-private-beta-only]").forEach((element) => {
      const supportUnavailable = element.hasAttribute("data-support-mailto") && !publicAcquisitionConfig.supportEmail;
      element.hidden = !publicAcquisitionConfig.inviteRequired || supportUnavailable;
    });
    document.querySelectorAll("[data-public-access-only]").forEach((element) => {
      element.hidden = publicAcquisitionConfig.inviteRequired;
    });
    const loginSignupLink = document.getElementById("signupButton");
    if (loginSignupLink) loginSignupLink.textContent = publicAcquisitionConfig.inviteRequired ? "Join with an access code." : "Create a free account.";
  }

  function initCheckoutButtons() {
    document.addEventListener("click", async (event) => {
      const button = event.target.closest("[data-checkout-plan]");
      if (!button) return;
      event.preventDefault();
      await startCheckout(button.dataset.checkoutPlan, button);
    });
  }

  async function startCheckout(plan, button) {
    if (!isPaidCheckoutLive()) {
      showCheckoutStatus(paidCheckoutUnavailableMessage(), true);
      return;
    }
    const cleanPlan = String(plan || "").trim().toLowerCase();
    if (cleanPlan !== "pro") {
      showCheckoutStatus("Choose Pro for a new subscription.", true);
      return;
    }

    const gate = checkoutGateForPlan(cleanPlan);
    if (!gate.allowed) {
      if (gate.redirectTo) {
        window.location.href = gate.redirectTo;
        return;
      }
      showCheckoutStatus(gate.message, true);
      return;
    }

    if (!window.RoleSiftAuth) {
      showCheckoutStatus(authHelperMissingMessage(), true);
      return;
    }

    const token = await window.RoleSiftAuth.getAccessToken();
    if (!token) {
      window.location.href = `login.html?from=${encodeURIComponent("pricing.html")}`;
      return;
    }

    try {
      button.disabled = true;
      button.textContent = "Opening Checkout...";
      showCheckoutStatus("Creating a secure Stripe Checkout session...");
      const response = await fetch("/api/create-checkout-session", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ plan: cleanPlan })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.url) {
        if (data.error === "CHECKOUT_DISABLED_FOR_LIMITED_ACCESS") {
          publicPaidCheckoutEnabled = false;
        }
        throw new Error(data.message || "Could not create checkout session.");
      }
      window.location.href = data.url;
    } catch (error) {
      showCheckoutStatus(error.message || "Could not open Stripe Checkout.", true);
      button.disabled = false;
      renderPlanCards();
    }
  }

  function checkoutGateForPlan(plan) {
    if (!isPaidCheckoutLive()) {
      return {
        allowed: false,
        message: paidCheckoutUnavailableMessage()
      };
    }
    if (pricingAccountState.status === "logged_out") {
      return {
        allowed: false,
        redirectTo: loginUrlForCurrentPage(),
        message: "Log in to choose a plan."
      };
    }
    if (pricingAccountState.status !== "ready") {
      return {
        allowed: false,
        message: "Sign in or refresh account status to choose a plan."
      };
    }

    const requestedPlan = normalizeSitePlan(plan);
    const currentPlan = normalizeSitePlan(pricingAccountState.currentPlan);
    const comparisonPlan = checkoutComparablePlan(currentPlan);
    const requestedRank = PLAN_ORDER[requestedPlan] ?? 0;
    const currentRank = PLAN_ORDER[comparisonPlan] ?? 0;
    if (requestedRank === currentRank) {
      return { allowed: false, message: "You are already on this plan." };
    }
    if (requestedRank < currentRank) {
      return { allowed: false, message: "You cannot checkout for a lower plan from here. Manage your subscription instead." };
    }
    return { allowed: true };
  }

  function authHelperMissingMessage() {
    if (window.location.protocol === "file:") {
      return "Open RoleSift through http://127.0.0.1:4173/site/index.html before checkout.";
    }
    return "Auth helper did not load. Refresh the page and check that supabase-client.js is available.";
  }

  function renderTopNavigation() {
    const nav = document.querySelector(".main-menu");
    if (!nav) return;
    const routes = getNavRoutes();
    nav.innerHTML = `
      <!-- rolesift-navbar-production-polish-v1 rolesift-navbar-production-polish-v2 -->
      <button class="mobile-menu-toggle" type="button" aria-controls="mobileNavMenu" aria-expanded="false" aria-label="Open navigation menu" data-mobile-menu-toggle>
        <svg class="menu-icon menu-icon-open" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg>
        <svg class="menu-icon menu-icon-close" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
      </button>
      <div class="nav-desktop" aria-label="Primary navigation">
        <div class="nav-center">
          <a class="nav-link ${isCurrentPage("features.html") ? "active" : ""}" href="${routes.features}" data-analytics-event="nav_features_clicked">Features</a>
          <a class="nav-link ${isPricingSection() ? "active" : ""}" href="${routes.pricing}" data-analytics-event="nav_pricing_clicked">Pricing</a>
          <a class="nav-link ${isCurrentPage("our-story.html") ? "active" : ""}" href="${routes.story}" data-analytics-event="nav_story_clicked">Our Story</a>
        </div>
        <div class="nav-actions" data-auth-nav>
          ${navAuthLinksMarkup({ authenticated: false })}
        </div>
      </div>
      <div class="mobile-header-actions" data-mobile-header-actions>
        <a class="mobile-header-login" href="${routes.login}" data-analytics-event="nav_login_clicked">Log in</a>
        <a class="mobile-header-signup" href="${routes.createAccount}" data-analytics-event="nav_signup_clicked">Sign up</a>
      </div>
      <div class="mobile-nav-panel" id="mobileNavMenu" data-mobile-nav-panel hidden inert aria-hidden="true">
        <a class="nav-link ${isCurrentPage("features.html") ? "active" : ""}" href="${routes.features}" data-analytics-event="nav_features_clicked">Features</a>
        <a class="nav-link ${isPricingSection() ? "active" : ""}" href="${routes.pricing}" data-analytics-event="nav_pricing_clicked">Pricing</a>
        <a class="nav-link ${isCurrentPage("our-story.html") ? "active" : ""}" href="${routes.story}" data-analytics-event="nav_story_clicked">Our Story</a>
        <div class="mobile-nav-bottom-actions">
          <a class="mobile-nav-bottom-signup" href="${routes.createAccount}" data-analytics-event="nav_signup_clicked">Sign up</a>
          <a class="mobile-nav-bottom-login" href="${routes.login}" data-analytics-event="nav_login_clicked">Log in</a>
        </div>
      </div>
    `;
  }

  function syncTopNavigationActiveState() {
    document.querySelectorAll('.main-menu [data-analytics-event="nav_features_clicked"]').forEach((link) => {
      link.classList.toggle("active", isCurrentPage("features.html"));
    });
    document.querySelectorAll('.main-menu [data-analytics-event="nav_scan_types_clicked"]').forEach((link) => {
      link.classList.toggle("active", isScanTypesSection());
    });
    document.querySelectorAll('.main-menu [data-analytics-event="nav_pricing_clicked"]').forEach((link) => {
      link.classList.toggle("active", isPricingSection());
    });
    document.querySelectorAll('.main-menu [data-analytics-event="nav_login_clicked"]').forEach((link) => {
      link.classList.toggle("active", isCurrentPage("login.html"));
    });
    document.querySelectorAll('.main-menu [data-analytics-event="nav_story_clicked"]').forEach((link) => {
      link.classList.toggle("active", isCurrentPage("our-story.html"));
    });
  }

  function initDropdowns() {
    const nav = document.querySelector(".main-menu");
    if (!nav) return;
    initMobileNavigation(nav);
    const groups = Array.from(nav.querySelectorAll("[data-dropdown]"));
    groups.forEach((group) => {
      const trigger = group.querySelector(".nav-trigger");
      const open = () => openDropdown(group);
      const close = () => closeDropdown(group);
      group.addEventListener("mouseenter", () => {
        if (supportsHover()) open();
      });
      group.addEventListener("mouseleave", () => {
        if (supportsHover()) close();
      });
      group.addEventListener("pointerenter", (event) => {
        if (isHoverPointer(event)) open();
      });
      group.addEventListener("pointerleave", (event) => {
        if (isHoverPointer(event)) close();
      });
      group.addEventListener("focusin", open);
      group.addEventListener("focusout", () => {
        window.setTimeout(() => {
          if (!group.contains(document.activeElement)) closeDropdown(group);
        }, 0);
      });
      trigger?.addEventListener("focus", open);
      trigger?.addEventListener("click", (event) => {
        event.preventDefault();
        if (group.classList.contains("is-open")) {
          closeDropdown(group);
        } else {
          openDropdown(group);
        }
      });
      trigger?.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          closeDropdown(group);
          trigger.focus();
        }
        if (event.key === "ArrowDown") {
          event.preventDefault();
          openDropdown(group);
          group.querySelector(".nav-dropdown a, .nav-dropdown button")?.focus();
        }
      });
      group.querySelectorAll(".nav-dropdown a, .nav-dropdown button").forEach((item) => {
        item.addEventListener("click", () => closeAllDropdowns());
      });
    });
    document.addEventListener("pointerdown", (event) => {
      if (!nav.contains(event.target)) closeAllDropdowns();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeAllDropdowns();
    });
  }

  function initMobileNavigation(nav) {
    const toggle = nav.querySelector("[data-mobile-menu-toggle]");
    const panel = nav.querySelector("[data-mobile-nav-panel]");
    const desktopNav = nav.querySelector(".nav-desktop");
    if (!toggle || !panel) return;

    const mobileViewport = window.matchMedia?.("(max-width: 860px)");
    const isMobileViewport = () => mobileViewport ? mobileViewport.matches : window.innerWidth <= 860;
    const setInactiveElement = (element, isInactive, { useHidden = false } = {}) => {
      if (!element) return;
      element.toggleAttribute("inert", isInactive);
      if (isInactive) {
        element.setAttribute("aria-hidden", "true");
      } else {
        element.removeAttribute("aria-hidden");
      }
      if (useHidden) element.hidden = Boolean(isInactive);
    };
    const lockScroll = () => {
      if (document.body.dataset.mobileNavScrollLock) return;
      const y = window.scrollY || window.pageYOffset || 0;
      document.body.dataset.mobileNavScrollLock = String(y);
      document.body.style.position = "fixed";
      document.body.style.top = `-${y}px`;
      document.body.style.left = "0";
      document.body.style.right = "0";
      document.body.style.width = "100%";
    };
    const unlockScroll = () => {
      const stored = document.body.dataset.mobileNavScrollLock;
      if (stored === undefined) return;
      const y = parseInt(stored, 10) || 0;
      document.body.style.position = "";
      document.body.style.top = "";
      document.body.style.left = "";
      document.body.style.right = "";
      document.body.style.width = "";
      delete document.body.dataset.mobileNavScrollLock;
      window.scrollTo(0, y);
    };
    const setOpen = (isOpen) => {
      const isMobile = isMobileViewport();
      const nextOpen = Boolean(isOpen && isMobile);
      const wasOpen = nav.classList.contains("is-mobile-open");
      nav.classList.toggle("is-mobile-open", nextOpen);
      toggle.hidden = !isMobile;
      toggle.setAttribute("aria-expanded", String(nextOpen));
      toggle.setAttribute("aria-label", nextOpen ? "Close navigation menu" : "Open navigation menu");
      setInactiveElement(toggle, !isMobile);
      setInactiveElement(desktopNav, isMobile, { useHidden: true });
      setInactiveElement(panel, !nextOpen, { useHidden: true });
      if (nextOpen && !wasOpen) lockScroll();
      else if (!nextOpen && wasOpen) unlockScroll();
    };
    toggle.addEventListener("click", () => {
      setOpen(!nav.classList.contains("is-mobile-open"));
    });
    panel.addEventListener("click", (event) => {
      if (event.target.closest("a")) setOpen(false);
    });
    document.addEventListener("pointerdown", (event) => {
      if (!nav.contains(event.target)) setOpen(false);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && nav.classList.contains("is-mobile-open")) {
        setOpen(false);
        toggle.focus();
      }
    });
    mobileViewport?.addEventListener?.("change", () => setOpen(nav.classList.contains("is-mobile-open")));
    window.addEventListener("resize", () => setOpen(nav.classList.contains("is-mobile-open")));
    setOpen(false);
  }

  function initDashboardShell() {
    if (!isDashboardShellPage()) return;
    const main = document.querySelector("main");
    if (!main || document.querySelector("[data-dashboard-sidebar]")) return;

    const layout = document.createElement("div");
    layout.className = "dashboard-app-layout";
    layout.dataset.dashboardAppLayout = "true";

    const sidebar = document.createElement("aside");
    sidebar.id = "dashboardSidebar";
    sidebar.className = "dashboard-sidebar";
    sidebar.dataset.dashboardSidebar = "true";
    sidebar.innerHTML = dashboardSidebarMarkup();

    const backdrop = document.createElement("button");
    backdrop.className = "dashboard-sidebar-backdrop";
    backdrop.type = "button";
    backdrop.dataset.dashboardSidebarClose = "true";
    backdrop.setAttribute("aria-label", "Close dashboard navigation");

    const content = document.createElement("div");
    content.className = "dashboard-app-content";

    const mobileBar = document.createElement("div");
    mobileBar.className = "dashboard-mobile-bar";
    mobileBar.innerHTML = dashboardMobileBarMarkup();

    const bottomNav = document.createElement("nav");
    bottomNav.className = "dashboard-bottom-nav";
    bottomNav.setAttribute("aria-label", "Primary mobile navigation");
    bottomNav.innerHTML = dashboardBottomNavMarkup();

    document.body.classList.add("dashboard-app-page");
    main.classList.add("dashboard-app-main");
    main.parentNode.insertBefore(layout, main);
    layout.append(sidebar, backdrop, content, bottomNav);
    content.append(mobileBar, main);

    bindDashboardShellControls(layout);
    renderDashboardSidebarAccountState({
      authenticated: false,
      status: "loading",
      email: "Checking account",
      plan: "Loading plan",
      allowance: "Loading credits"
    });
    hydrateDashboardSidebarAccount().catch(() => {
      renderDashboardSidebarAccountState({
        authenticated: false,
        email: "Not signed in",
        plan: "Free account available",
        allowance: "Log in to view plan and credits"
      });
    });
  }

  function isDashboardShellPage() {
    const page = currentFileName();
    return [
      "dashboard.html",
      "scan-history.html",
      "applications.html",
      "priority-plan.html",
      "playbook.html",
      "settings.html",
      "setup.html",
      "plans.html",
      "feedback.html",
      "dev-dashboard.html",
      "dev-scan-history.html",
      "dev-applications.html",
      "dev-priority-plan.html",
      "dev-playbook.html",
      "dev-settings.html",
      "dev-plans.html",
      "dev-setup.html",
      "dev-feedback.html"
    ].includes(page);
  }

  async function redirectAuthenticatedHomeToDashboard() {
    if (currentFileName() !== "index.html") return;
    if (!window.RoleSiftAuth?.getUser) return;
    try {
      const user = await window.RoleSiftAuth.getUser();
      if (user) window.location.replace(getNavRoutes().dashboard);
    } catch {
      // Public landing page should stay available when auth state cannot be confirmed.
    }
  }

  function dashboardSidebarMarkup() {
    const routes = getNavRoutes();
    return `
      <div class="dashboard-sidebar-inner">
        <a class="dashboard-sidebar-brand" href="${routes.home}" aria-label="RoleSift home">
          <img src="/site/assets/brand/rolesift-logo-dark.png" alt="RoleSift">
        </a>
        <nav class="dashboard-sidebar-nav" aria-label="Dashboard navigation">
          ${dashboardSidebarItems().map(dashboardSidebarItemMarkup).join("")}
        </nav>
        <div class="dashboard-sidebar-spacer"></div>
        <div class="dashboard-sidebar-account" data-dashboard-sidebar-account>
          <div class="dashboard-account-strip is-loading">
            <div class="dashboard-account-avatar">·</div>
            <div class="dashboard-account-meta">
              <strong>Loading…</strong>
              <span>Checking plan</span>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function dashboardMobileBarMarkup() {
    return `
      <button class="dashboard-mobile-menu-button" type="button" aria-controls="dashboardSidebar" aria-expanded="false" aria-label="Open menu" data-dashboard-sidebar-toggle>
        <svg class="menu-icon menu-icon-open" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg>
        <svg class="menu-icon menu-icon-close" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
      </button>
      <a class="dashboard-mobile-brand" href="${getNavRoutes().home}" aria-label="RoleSift home">
        <img src="/site/assets/brand/rolesift-logo-dark.png" alt="RoleSift">
      </a>
    `;
  }

  function dashboardBottomNavMarkup() {
    const routes = getNavRoutes();
    const items = [
      { label: "Home", href: routes.dashboard, match: "dashboard.html", icon: SIDEBAR_ICONS.dashboard },
      { label: "Scans", href: routes.scanHistory, match: "scan-history.html", icon: SIDEBAR_ICONS.history },
      { label: "Plan", href: routes.priorityPlan, match: "priority-plan.html", icon: SIDEBAR_ICONS.priorityPlan },
      { label: "Applications", href: routes.applications, match: "applications.html", icon: SIDEBAR_ICONS.applications }
    ];
    return `${items.map((item) => {
      const active = isCurrentPage(item.match);
      return `<a href="${item.href}" ${active ? 'aria-current="page" class="active"' : ""}><span>${item.icon}</span><small>${escapeHtml(item.label)}</small></a>`;
    }).join("")}
      <button type="button" data-dashboard-sidebar-toggle aria-controls="dashboardSidebar" aria-expanded="false"><span>${SIDEBAR_ICONS.settings}</span><small>More</small></button>`;
  }

  const SIDEBAR_ICONS = {
    dashboard: `<svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1.5" y="1.5" width="4.5" height="4.5" rx="1"/><rect x="9" y="1.5" width="4.5" height="4.5" rx="1"/><rect x="1.5" y="9" width="4.5" height="4.5" rx="1"/><rect x="9" y="9" width="4.5" height="4.5" rx="1"/></svg>`,
    history: `<svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6.5" cy="6.5" r="4"/><line x1="9.5" y1="9.5" x2="13" y2="13"/></svg>`,
    applications: `<svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4.5" width="11" height="8.5" rx="1.5"/><path d="M5 4.5V3.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1"/><line x1="4.5" y1="8" x2="10.5" y2="8"/><line x1="4.5" y1="10.5" x2="7.5" y2="10.5"/></svg>`,
    priorityPlan: `<svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3.5h11M2 7.5h8M2 11.5h5"/><circle cx="12" cy="7.5" r="1.5"/><circle cx="9" cy="11.5" r="1.5"/></svg>`,
    playbook: `<svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 2.5h6.5A2.5 2.5 0 0 1 12 5v7.5H4.5A1.5 1.5 0 0 1 3 11V2.5z"/><path d="M3 10.5h7.5"/><path d="M5 5h4"/><path d="M5 7.2h3"/></svg>`,
    profile: `<svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7.5" cy="5" r="2.5"/><path d="M2 13.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5"/></svg>`,
    pricing: `<svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1" y="3.5" width="13" height="8" rx="1.5" stroke="currentColor"/><rect x="1" y="6" width="13" height="2" fill="currentColor" stroke="none"/><rect x="3" y="9.5" width="3" height="1" rx="0.5" fill="currentColor" stroke="none"/></svg>`,
    settings: `<svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.15 1.14L8.85 1.14L9.05 2.75L10.85 3.79L12.33 3.15L13.68 5.49L12.39 6.46L12.39 8.54L13.68 9.51L12.33 11.85L10.85 11.22L9.05 12.26L8.85 13.86L6.15 13.86L5.96 12.26L4.16 11.22L2.67 11.85L1.32 9.51L2.61 8.54L2.61 6.46L1.32 5.49L2.67 3.15L4.16 3.79L5.96 2.75Z"/><circle cx="7.5" cy="7.5" r="2.2"/></svg>`,
    helpSupport: `<svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 5a2.5 2.5 0 0 1 5 0c0 1.5-2.5 2-2.5 3.5"/><circle cx="7.5" cy="12" r="1" fill="currentColor" stroke="none"/></svg>`,
    extension: `<svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 1.5H3.5A1.5 1.5 0 0 0 2 3v9A1.5 1.5 0 0 0 3.5 13.5h8A1.5 1.5 0 0 0 13 12V6L9 1.5z"/><polyline points="9,1.5 9,6 13,6"/></svg>`,
    feedback: `<svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 9.5a1.5 1.5 0 0 1-1.5 1.5H4.5L2 13.5V3A1.5 1.5 0 0 1 3.5 1.5h8A1.5 1.5 0 0 1 13 3V9.5z"/></svg>`
  };

  function withTitleIconGradient(svg, id) {
    const defs = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="15" y2="15" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#22d3ee"/><stop offset="50%" stop-color="#6366f1"/><stop offset="100%" stop-color="#a855f7"/></linearGradient></defs>`;
    return svg
      .replace(/stroke="currentColor"/g, `stroke="url(#${id})"`)
      .replace(/fill="currentColor"/g, `fill="url(#${id})"`)
      .replace(/(<svg[^>]*>)/, `$1${defs}`);
  }

  function dashboardSidebarItems() {
    const routes = getNavRoutes();
    return [
      { label: "Dashboard", href: routes.dashboard, match: "dashboard.html", icon: SIDEBAR_ICONS.dashboard },
      { label: "Scan History", href: routes.scanHistory, match: "scan-history.html", icon: SIDEBAR_ICONS.history },
      { label: "Priority Plan", href: routes.priorityPlan, match: "priority-plan.html", icon: SIDEBAR_ICONS.priorityPlan },
      { label: "Applications", href: routes.applications, match: "applications.html", icon: SIDEBAR_ICONS.applications },
      { label: "RolePath", href: routes.playbook, match: "playbook.html", icon: SIDEBAR_ICONS.playbook, rolePath: true },
      { label: "Profile", href: routes.setup, match: "setup.html", icon: SIDEBAR_ICONS.profile },
      { label: "Plans", href: routes.plans, match: "plans.html", icon: SIDEBAR_ICONS.pricing },
      { label: "Settings", href: routes.settings, match: "settings.html", icon: SIDEBAR_ICONS.settings },
      { label: "Help & Support", href: routes.extensionOptions, match: "extension-options.html", icon: SIDEBAR_ICONS.helpSupport },
      { label: "Feedback", href: routes.feedback, match: "feedback.html", icon: SIDEBAR_ICONS.feedback }
    ];
  }

  function dashboardSidebarItemMarkup(item) {
    const active = isCurrentPage(item.match) || isCurrentPage("dev-" + item.match);
    const rolePathAttributes = item.rolePath
      ? ` data-rolepath-entry${rolePathUiEnabled() ? "" : " hidden"}`
      : "";
    return `
      <a class="dashboard-sidebar-link ${active ? "active" : ""}" href="${item.href}" ${active ? 'aria-current="page"' : ""}${rolePathAttributes}>
        <span class="dashboard-sidebar-link-icon">${item.icon || ""}</span>
        <span>${escapeHtml(item.label)}</span>
      </a>
    `;
  }

  function bindDashboardShellControls(layout) {
    const toggles = layout.querySelectorAll("[data-dashboard-sidebar-toggle]");
    const closeTargets = layout.querySelectorAll("[data-dashboard-sidebar-close]");
    const close = () => setDashboardSidebarOpen(false);
    toggles.forEach((toggle) => toggle.addEventListener("click", () => {
      setDashboardSidebarOpen(!document.body.classList.contains("dashboard-sidebar-open"));
    }));
    closeTargets.forEach((target) => target.addEventListener("click", close));
    layout.querySelectorAll(".dashboard-sidebar-link").forEach((link) => {
      link.addEventListener("click", close);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") close();
    });
    window.addEventListener("resize", () => {
      if (window.matchMedia?.("(min-width: 981px)").matches) close();
    });
  }

  function setDashboardSidebarOpen(isOpen) {
    document.body.classList.toggle("dashboard-sidebar-open", Boolean(isOpen));
    document.querySelectorAll("[data-dashboard-sidebar-toggle]").forEach((button) => {
      button.setAttribute("aria-expanded", String(Boolean(isOpen)));
    });
  }

  async function hydrateDashboardSidebarAccount() {
    if (!document.querySelector("[data-dashboard-sidebar-account]")) return;
    if (!window.RoleSiftAuth) {
      renderDashboardSidebarAccountState({
        authenticated: false,
        email: "Not signed in",
        plan: "Account unavailable",
        allowance: "Refresh once auth loads"
      });
      return;
    }
    const user = await window.RoleSiftAuth.getUser();
    if (!user) {
      renderDashboardSidebarAccountState({
        authenticated: false,
        email: "Not signed in",
        plan: "Free account available",
        allowance: "Create an account to start scanning"
      });
      return;
    }
    const token = await window.RoleSiftAuth.getAccessToken();
    const allowance = token ? await fetchScanAllowance(token) : null;
    renderDashboardSidebarAccountState({
      authenticated: true,
      email: user.email || "Signed in",
      plan: allowance ? `${formatPlanName(allowance.currentPlan)} plan` : "Plan unavailable",
      allowance: allowance ? accountAllowanceLabel(allowance) : "Could not load scan allowance"
    });
  }

  function renderDashboardSidebarAccountState(state = {}) {
    const target = document.querySelector("[data-dashboard-sidebar-account]");
    if (!target) return;
    const routes = getNavRoutes();
    if (state.status === "loading") {
      target.innerHTML = `
        <div class="dashboard-account-strip is-loading">
          <div class="dashboard-account-avatar">·</div>
          <div class="dashboard-account-meta">
            <strong>Loading…</strong>
            <span>Checking plan</span>
          </div>
        </div>
      `;
      return;
    }
    if (!state.authenticated) {
      target.innerHTML = `
        <div class="dashboard-sidebar-actions">
          <a class="dashboard-sidebar-button primary" href="${routes.login}">Log in</a>
          <a class="dashboard-sidebar-button" href="${routes.createAccount}">${publicAcquisitionConfig.inviteRequired ? "Join with access code" : "Create free account"}</a>
        </div>
      `;
      return;
    }
    const initial = (state.email || "?").charAt(0).toUpperCase();
    target.innerHTML = `
      <div class="dashboard-account-popup" data-account-popup hidden>
        <a class="dashboard-account-popup-item" href="${routes.settings}">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>
          Account settings
        </a>
        <a class="dashboard-account-popup-item" href="${routes.pricing}">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>
          Billing
        </a>
        <button class="dashboard-account-popup-item danger" type="button" data-logout aria-describedby="dashboardSidebarLogoutStatus">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
          Sign out
        </button>
      </div>
      <button class="dashboard-account-strip" type="button" aria-haspopup="true" data-account-popup-toggle>
        <div class="dashboard-account-avatar">${escapeHtml(initial)}</div>
        <div class="dashboard-account-meta">
          <strong title="${escapeHtml(state.email || "Signed in")}">${escapeHtml(state.email || "Signed in")}</strong>
          <span>${escapeHtml(state.plan || "Current plan")}</span>
        </div>
        <svg class="dashboard-account-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><polyline points="18 15 12 9 6 15"/></svg>
      </button>
      <p id="dashboardSidebarLogoutStatus" class="dashboard-logout-status sidebar" role="status" aria-live="polite" data-logout-status hidden></p>
    `;
    initLogoutButtons(target);
    const toggle = target.querySelector("[data-account-popup-toggle]");
    const popup = target.querySelector("[data-account-popup]");
    if (toggle && popup) {
      toggle.addEventListener("click", (e) => {
        e.stopPropagation();
        const willOpen = popup.hidden;
        popup.hidden = !willOpen;
        toggle.setAttribute("aria-expanded", String(willOpen));
      });
      document.addEventListener("click", (e) => {
        if (toggle.contains(e.target) || popup.contains(e.target)) return;
        popup.hidden = true;
        toggle.setAttribute("aria-expanded", "false");
      });
    }
  }

  function renderDashboardSidebarAccountFromAccount(user = {}, account = {}) {
    renderDashboardSidebarAccountState({
      authenticated: Boolean(user),
      email: user?.email || "Signed in",
      plan: billingAwarePlanName(account),
      allowance: account ? `${dashboardCreditsLabel(account)} ${dashboardCreditWindowLabel(account).toLowerCase()} ${account?.scanQuota ? "scans" : "credits"}` : "Credits unavailable"
    });
  }

  function navAuthLinksMarkup(state = {}, mobile = false) {
    const routes = getNavRoutes();
    if (state.authenticated) {
      return `
        <a class="nav-login ${isCurrentPage("dashboard.html") ? "active" : ""}" href="${routes.dashboard}" data-analytics-event="nav_dashboard_clicked">Dashboard</a>
        <a class="nav-login ${isCurrentPage("scan-history.html") ? "active" : ""}" href="${routes.scanHistory}" data-analytics-event="nav_scan_history_clicked">Scan History</a>
        ${rolePathUiEnabled() ? `<a class="nav-login ${isCurrentPage("playbook.html") ? "active" : ""}" href="${routes.playbook}" data-analytics-event="nav_playbook_clicked">RolePath</a>` : ""}
        <a class="nav-login ${isCurrentPage("settings.html") ? "active" : ""}" href="${routes.settings}" data-analytics-event="nav_settings_clicked">Settings</a>
        ${chromeInstallCtaMarkup(`nav-cta ${mobile ? "mobile-primary" : ""}`, "nav_add_to_chrome_clicked", "Add to Chrome")}
      `;
    }
    return `
      <a class="nav-login ${isCurrentPage("login.html") ? "active" : ""}" href="${routes.login}" data-analytics-event="nav_login_clicked">Log in</a>
      ${chromeInstallCtaMarkup(`nav-cta ${mobile ? "mobile-primary" : ""}`, "nav_add_to_chrome_clicked", "Add to Chrome")}
    `;
  }

  function setMarketingNavAuthState(state) {
    document.querySelectorAll(".top-nav").forEach((header) => {
      header.classList.toggle("is-authenticated", Boolean(state?.authenticated));
    });
    document.querySelectorAll("[data-auth-nav]").forEach((target) => {
      target.innerHTML = navAuthLinksMarkup(state, false);
    });
    document.querySelectorAll("[data-mobile-auth-nav]").forEach((target) => {
      target.innerHTML = navAuthLinksMarkup(state, true);
    });
    renderDashboardSidebarAccountState(state);
    syncTopNavigationActiveState();
  }

  function openDropdown(targetGroup) {
    document.querySelectorAll(".nav-group.is-open").forEach((group) => {
      if (group !== targetGroup) closeDropdown(group);
    });
    targetGroup.classList.add("is-open");
    targetGroup.querySelector(".nav-trigger")?.setAttribute("aria-expanded", "true");
  }

  function closeDropdown(group) {
    group.classList.remove("is-open");
    group.querySelector(".nav-trigger")?.setAttribute("aria-expanded", "false");
  }

  function closeAllDropdowns() {
    document.querySelectorAll(".nav-group.is-open").forEach(closeDropdown);
  }

  function isHoverPointer(event) {
    if (event.pointerType && event.pointerType !== "mouse") return false;
    return supportsHover();
  }

  function supportsHover() {
    const hoverQuery = window.matchMedia ? window.matchMedia("(hover: hover)") : null;
    return hoverQuery ? hoverQuery.matches : true;
  }

  async function renderProfileMenu() {
    const menu = document.querySelector("[data-profile-menu]");

    if (!window.RoleSiftAuth) {
      const state = {
        label: "Log in",
        email: "Not signed in",
        plan: "No active account",
        allowance: "Log in to view plan and scans",
        authenticated: false
      };
      setMarketingNavAuthState(state);
      if (menu) setProfileMenuState(state);
      return;
    }

    const user = await window.RoleSiftAuth.getUser();
    if (!user) {
      const state = {
        label: "Log in",
        email: "Not signed in",
        plan: "Free account available",
        allowance: "Create an account to start scanning",
        authenticated: false
      };
      setMarketingNavAuthState(state);
      if (menu) setProfileMenuState(state);
      return;
    }

    const token = await window.RoleSiftAuth.getAccessToken();
    const allowance = token ? await fetchScanAllowance(token) : null;
    const state = {
      label: "Profile",
      email: user.email || "Signed in",
      plan: allowance ? `${formatPlanName(allowance.currentPlan)} plan` : "Plan unavailable",
      allowance: allowance ? accountAllowanceLabel(allowance) : "Could not load scan allowance",
      authenticated: true
    };
    setMarketingNavAuthState(state);
    if (menu) setProfileMenuState(state);
  }

  async function fetchScanAllowance(token) {
    try {
      const response = await fetch("/api/scan-allowance", {
        headers: {
          "Accept": "application/json",
          "Authorization": `Bearer ${token}`
        }
      });
      if (!response.ok) return null;
      return response.json();
    } catch {
      return null;
    }
  }

  async function fetchAccountStatus(token) {
    if (!token) return null;
    try {
      const response = await fetch("/api/account-status", {
        headers: {
          "Accept": "application/json",
          "Authorization": `Bearer ${token}`
        }
      });
      if (!response.ok) return null;
      return response.json();
    } catch {
      return null;
    }
  }

  async function fetchDashboardSummary(token) {
    if (!token) {
      return {
        ok: false,
        error: "AUTHENTICATION_REQUIRED",
        message: "Log in to view dashboard data."
      };
    }
    try {
      const response = await fetch("/api/dashboard-summary", {
        headers: {
          "Accept": "application/json",
          "Authorization": `Bearer ${token}`
        }
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        return payload || {
          ok: false,
          error: "DASHBOARD_SUMMARY_ERROR",
          message: "Could not load dashboard data."
        };
      }
      return payload;
    } catch {
      return {
        ok: false,
        error: "BACKEND_UNAVAILABLE",
        message: "Could not reach the RoleSift backend. Start the dev server or check the deployed API."
      };
    }
  }

  async function fetchScanHistory(token, options = {}) {
    if (!token) {
      return {
        ok: false,
        error: "AUTHENTICATION_REQUIRED",
        message: "Log in to view scan history."
      };
    }
    const params = new URLSearchParams();
    if (options.id) params.set("id", options.id);
    if (options.limit) params.set("limit", String(options.limit));
    if (options.offset) params.set("offset", String(options.offset));
    const suffix = params.toString() ? `?${params.toString()}` : "";
    try {
      const response = await fetch(`/api/scan-history${suffix}`, {
        headers: {
          "Accept": "application/json",
          "Authorization": `Bearer ${token}`
        }
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        return payload || {
          ok: false,
          error: "SCAN_HISTORY_ERROR",
          message: "Could not load scan history."
        };
      }
      return payload;
    } catch {
      return {
        ok: false,
        error: "BACKEND_UNAVAILABLE",
        message: "Could not reach the RoleSift backend."
      };
    }
  }

  async function deleteScanHistoryItem(token, scanId) {
    if (!token) {
      return {
        ok: false,
        error: "AUTHENTICATION_REQUIRED",
        message: "Log in before deleting scan history."
      };
    }
    try {
      const response = await fetch(`/api/scan-history?id=${encodeURIComponent(scanId)}`, {
        method: "DELETE",
        headers: {
          "Accept": "application/json",
          "Authorization": `Bearer ${token}`
        }
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        return payload || {
          ok: false,
          error: "SCAN_HISTORY_DELETE_ERROR",
          message: "Could not delete this scan."
        };
      }
      return payload;
    } catch {
      return {
        ok: false,
        error: "BACKEND_UNAVAILABLE",
        message: "Could not reach the RoleSift backend."
      };
    }
  }

  async function fetchApplications(token, options = {}) {
    if (!token) {
      return {
        ok: false,
        error: "AUTHENTICATION_REQUIRED",
        message: "Log in to view applications."
      };
    }
    const params = new URLSearchParams();
    if (options.limit) params.set("limit", String(options.limit));
    if (options.offset) params.set("offset", String(options.offset));
    const suffix = params.toString() ? `?${params.toString()}` : "";
    try {
      const response = await fetch(`/api/applications${suffix}`, {
        headers: {
          "Accept": "application/json",
          "Authorization": `Bearer ${token}`
        }
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        return payload || {
          ok: false,
          error: "APPLICATIONS_ERROR",
          message: "Could not load applications."
        };
      }
      return payload;
    } catch {
      return {
        ok: false,
        error: "BACKEND_UNAVAILABLE",
        message: "Could not reach the RoleSift backend."
      };
    }
  }

  async function fetchApplicationRolePathContext(token, contextType, contextId) {
    if (!token) {
      return {
        ok: false,
        error: "AUTHENTICATION_REQUIRED",
        message: "Log in to open a RolePath."
      };
    }
    const params = new URLSearchParams({
      contextType: String(contextType || ""),
      contextId: String(contextId || "")
    });
    try {
      const response = await fetch(`/api/application-playbook?${params.toString()}`, {
        headers: {
          "Accept": "application/json",
          "Authorization": `Bearer ${token}`
        }
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        return payload || {
          ok: false,
          error: "APPLICATION_PLAYBOOK_ERROR",
          message: "Could not load the RolePath."
        };
      }
      return payload;
    } catch {
      return {
        ok: false,
        error: "BACKEND_UNAVAILABLE",
        message: "Could not reach the RoleSift backend."
      };
    }
  }

  const fetchApplicationPlaybookContext = fetchApplicationRolePathContext;

  async function updateApplicationRolePathStep(token, contextType, contextId, stepKey, status) {
    if (!token) {
      return {
        ok: false,
        error: "AUTHENTICATION_REQUIRED",
        message: "Log in before saving playbook progress."
      };
    }
    try {
      const response = await fetch("/api/application-playbook", {
        method: "PATCH",
        headers: {
          "Accept": "application/json",
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          contextType,
          contextId,
          stepKey,
          status
        })
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        return payload || {
          ok: false,
          error: "APPLICATION_PLAYBOOK_UPDATE_ERROR",
          message: "Could not save playbook progress."
        };
      }
      return payload;
    } catch {
      return {
        ok: false,
        error: "BACKEND_UNAVAILABLE",
        message: "Could not reach the RoleSift backend."
      };
    }
  }

  const updateApplicationPlaybookStep = updateApplicationRolePathStep;

  async function createApplicationFromScan(token, scanId) {
    if (!token) {
      return {
        ok: false,
        error: "AUTHENTICATION_REQUIRED",
        message: "Log in before adding applications."
      };
    }
    try {
      const response = await fetch("/api/applications", {
        method: "POST",
        headers: {
          "Accept": "application/json",
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ scan_result_id: scanId })
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        return payload || {
          ok: false,
          error: "APPLICATION_CREATE_ERROR",
          message: "Could not add this scan to Applications."
        };
      }
      return payload;
    } catch {
      return {
        ok: false,
        error: "BACKEND_UNAVAILABLE",
        message: "Could not reach the RoleSift backend."
      };
    }
  }

  async function createManualApplication(token, application = {}) {
    if (!token) {
      return {
        ok: false,
        error: "AUTHENTICATION_REQUIRED",
        message: "Log in before adding applications."
      };
    }
    try {
      const response = await fetch("/api/applications", {
        method: "POST",
        headers: {
          "Accept": "application/json",
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(application || {})
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        return payload || {
          ok: false,
          error: "APPLICATION_CREATE_ERROR",
          message: "Could not add this application."
        };
      }
      return payload;
    } catch {
      return {
        ok: false,
        error: "BACKEND_UNAVAILABLE",
        message: "Could not reach the RoleSift backend."
      };
    }
  }

  async function updateApplication(token, applicationId, patch) {
    if (!token) {
      return {
        ok: false,
        error: "AUTHENTICATION_REQUIRED",
        message: "Log in before updating applications."
      };
    }
    try {
      const response = await fetch(`/api/applications?id=${encodeURIComponent(applicationId)}`, {
        method: "PATCH",
        headers: {
          "Accept": "application/json",
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(patch || {})
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        return payload || {
          ok: false,
          error: "APPLICATION_UPDATE_ERROR",
          message: "Could not update this application."
        };
      }
      return payload;
    } catch {
      return {
        ok: false,
        error: "BACKEND_UNAVAILABLE",
        message: "Could not reach the RoleSift backend."
      };
    }
  }

  async function deleteApplication(token, applicationId) {
    if (!token) {
      return {
        ok: false,
        error: "AUTHENTICATION_REQUIRED",
        message: "Log in before archiving applications."
      };
    }
    try {
      const response = await fetch(`/api/applications?id=${encodeURIComponent(applicationId)}`, {
        method: "DELETE",
        headers: {
          "Accept": "application/json",
          "Authorization": `Bearer ${token}`
        }
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        return payload || {
          ok: false,
          error: "APPLICATION_DELETE_ERROR",
          message: "Could not archive this application."
        };
      }
      return payload;
    } catch {
      return {
        ok: false,
        error: "BACKEND_UNAVAILABLE",
        message: "Could not reach the RoleSift backend."
      };
    }
  }

  async function fetchAdminValidationSummary(token) {
    if (!token) {
      return {
        ok: false,
        status: 401,
        error: "AUTHENTICATION_REQUIRED",
        message: "Log in before opening the internal validation dashboard."
      };
    }
    try {
      const response = await fetch("/api/admin/validation-summary", {
        headers: {
          "Accept": "application/json",
          "Authorization": `Bearer ${token}`
        }
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        return {
          ok: false,
          status: response.status,
          ...(payload || {}),
          message: payload?.message || "Could not load admin validation data."
        };
      }
      return payload;
    } catch {
      return {
        ok: false,
        status: 0,
        error: "BACKEND_UNAVAILABLE",
        message: "Could not reach the RoleSift backend. Start the dev server or check the deployed API."
      };
    }
  }

  async function fetchProfileSettings(token) {
    if (!token) {
      return {
        ok: false,
        error: "AUTHENTICATION_REQUIRED",
        message: "Log in to load profile settings."
      };
    }
    try {
      const response = await fetch("/api/profile-settings", {
        headers: {
          "Accept": "application/json",
          "Authorization": `Bearer ${token}`
        }
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        return payload || {
          ok: false,
          error: "PROFILE_SETTINGS_ERROR",
          message: "Could not load profile settings."
        };
      }
      return payload;
    } catch {
      return {
        ok: false,
        error: "BACKEND_UNAVAILABLE",
        message: "Could not reach the RoleSift backend."
      };
    }
  }

  async function saveProfileSettings(token, settings) {
    if (!token) {
      return {
        ok: false,
        error: "AUTHENTICATION_REQUIRED",
        message: "Log in to save profile settings."
      };
    }
    try {
      const response = await fetch("/api/profile-settings", {
        method: "POST",
        headers: {
          "Accept": "application/json",
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(settings)
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        return payload || {
          ok: false,
          error: "PROFILE_SETTINGS_ERROR",
          message: "Could not save profile settings."
        };
      }
      return payload;
    } catch {
      return {
        ok: false,
        error: "BACKEND_UNAVAILABLE",
        message: "Could not reach the RoleSift backend."
      };
    }
  }

  async function extractJobFitProfile(token, cvText, filePayload = null) {
    if (!token) return { ok: false, message: "Log in before extracting a job-fit profile." };
    try {
      const body = {
        processing_consent: true,
        privacy_notice_version_presented: "2026-07-31"
      };
      if (filePayload) {
        body.file = filePayload;
      } else {
        body.cv_text = cvText;
      }
      const response = await fetch("/api/profile/extract", {
        method: "POST",
        headers: {
          "Accept": "application/json",
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(body)
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) return payload || { ok: false, message: "Could not extract a job-fit profile." };
      return payload;
    } catch {
      return { ok: false, error: "BACKEND_UNAVAILABLE", message: "Could not reach the profile extraction backend." };
    }
  }

  async function fetchJobFitProfile(token) {
    if (!token) return { ok: false, message: "Log in to load a saved job-fit profile." };
    try {
      const response = await fetch("/api/job-fit-profile", {
        headers: {
          "Accept": "application/json",
          "Authorization": `Bearer ${token}`
        }
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) return payload || { ok: false, message: "Could not load saved job-fit profile." };
      return payload;
    } catch {
      return { ok: false, error: "BACKEND_UNAVAILABLE", message: "Could not reach the job-fit profile backend." };
    }
  }

  async function saveJobFitProfile(token, profileJson) {
    if (!token) return { ok: false, message: "Log in before saving a job-fit profile." };
    try {
      const response = await fetch("/api/profile/save", {
        method: "POST",
        headers: {
          "Accept": "application/json",
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          consent_confirmed: true,
          privacy_notice_version_presented: "2026-07-31",
          source: "cv_extraction",
          profile_json: profileJson
        })
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) return payload || { ok: false, message: "Could not save job-fit profile." };
      return payload;
    } catch {
      return { ok: false, error: "BACKEND_UNAVAILABLE", message: "Could not reach the job-fit profile backend." };
    }
  }

  async function requestPrivacyControl(token, path, method = "GET", body) {
    if (!token) {
      return {
        ok: false,
        error: "AUTHENTICATION_REQUIRED",
        message: "Log in to use privacy controls."
      };
    }
    try {
      const headers = {
        "Accept": "application/json",
        "Authorization": `Bearer ${token}`
      };
      if (body !== undefined) headers["Content-Type"] = "application/json";
      const response = await fetch(path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body)
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        return payload || {
          ok: false,
          error: "PRIVACY_CONTROL_ERROR",
          message: "Privacy control failed."
        };
      }
      return payload;
    } catch {
      return {
        ok: false,
        error: "BACKEND_UNAVAILABLE",
        message: "Could not reach the RoleSift backend."
      };
    }
  }

  function setProfileMenuState(state) {
    const menu = document.querySelector("[data-profile-menu]");
    if (!menu) return;
    const dropdown = menu.querySelector(".profile-dropdown");
    menu.querySelector("[data-profile-label]").textContent = state.label;
    dropdown.innerHTML = profileMenuMarkup(state);
    dropdown.querySelector("[data-profile-logout]")?.addEventListener("click", async () => {
      if (window.RoleSiftAuth) await window.RoleSiftAuth.signOut();
      clearSiteAuthState();
      closeAllDropdowns();
      window.location.href = getNavRoutes().login;
    });
  }

  function profileMenuMarkup(state) {
    const routes = getNavRoutes();
    const summary = `
      <div class="account-summary">
        <strong>${escapeHtml(state.email || "Not signed in")}</strong>
        <span>${escapeHtml(state.plan || "No active account")}</span>
        <small>${escapeHtml(state.allowance || "Log in to view plan and scans")}</small>
      </div>
    `;
    if (!state.authenticated) {
      return `
        <a class="${isCurrentPage("login.html") ? "active-sub" : ""}" href="${routes.login}" role="menuitem">Log in</a>
        <a class="${isCurrentPage("create-account.html") ? "active-sub" : ""}" href="${routes.createAccount}" role="menuitem">${publicAcquisitionConfig.inviteRequired ? "Join with access code" : "Create free account"}</a>
      `;
    }
    return `
      ${summary}
      <a class="${isCurrentPage("dashboard.html") ? "active-sub" : ""}" href="${routes.dashboard}" role="menuitem">Dashboard</a>
      <a class="${isCurrentPage("scan-history.html") ? "active-sub" : ""}" href="${routes.scanHistory}" role="menuitem">Scan History</a>
      <a class="${isCurrentPage("applications.html") ? "active-sub" : ""}" href="${routes.applications}" role="menuitem">Applications</a>
      <a class="${isCurrentPage("setup.html") ? "active-sub" : ""}" href="${routes.setup}" role="menuitem">Complete profile</a>
      <a class="${isCurrentPage("feedback.html") ? "active-sub" : ""}" href="${routes.feedback}" role="menuitem">Feedback</a>
      <a class="${isCurrentPage("settings.html") ? "active-sub" : ""}" href="${routes.settings}" role="menuitem">Settings</a>
      <a class="${isCurrentPage("extension-options.html") ? "active-sub" : ""}" href="${routes.extensionOptions}" role="menuitem">Extension Options</a>
      <button type="button" role="menuitem" data-profile-logout>Log out</button>
    `;
  }

  function accountAllowanceLabel(allowance) {
    if (allowance.scanQuota) return `${allowance.scanQuota.remaining} of 200 scans remaining this billing period`;
    if (allowance.privateBetaBlocked || allowance.private_beta_blocked) {
      return allowance.privateBetaStatus === "expired" || allowance.private_beta_status === "expired"
        ? "Invite access expired"
        : "Access code required";
    }
    if (allowance.currentPlan === "beta") {
      const remaining = remainingCredits(allowance);
      return `${remaining} invite-access ${remaining === 1 ? "credit" : "credits"} remaining`;
    }
    if (allowance.currentPlan === "free") {
      const remaining = remainingCredits(allowance);
      if (remaining === 0) return "No free scans remaining";
      const quickScans = Math.floor(remaining / 2);
      return `${quickScans} free Quick ${quickScans === 1 ? "scan" : "scans"} remaining`;
    }
    return `${remainingCredits(allowance)} of ${allowance.creditsAllowed ?? allowance.scansAllowed} weekly credits remaining`;
  }

  function remainingCredits(allowance) {
    if (allowance.scanQuota) return allowance.scanQuota.remaining;
    if (Number.isFinite(allowance.creditsRemaining)) return Math.max(0, allowance.creditsRemaining);
    if (Number.isFinite(allowance.creditsAllowed) && Number.isFinite(allowance.creditsUsed)) {
      return Math.max(0, allowance.creditsAllowed - allowance.creditsUsed);
    }
    if (Number.isFinite(allowance.scansRemaining)) return Math.max(0, allowance.scansRemaining);
    if (Number.isFinite(allowance.scansAllowed) && Number.isFinite(allowance.scansUsed)) {
      return Math.max(0, allowance.scansAllowed - allowance.scansUsed);
    }
    return 0;
  }

  function formatPlanName(plan) {
    const names = { free: "Free", beta: "Invite Access", starter: "Starter", beta_pro: "Early Access Pro", plus: "Plus", pro: "Pro", sprint: "Pro" };
    return names[normalizeSitePlan(plan)] || "Free";
  }

  function billingAwarePlanName(account) {
    const effectiveName = account?.planDisplayName || account?.plan_label || formatPlanName(account?.planKey || account?.plan);
    const status = String(account?.subscription_status || "none").trim().toLowerCase();
    const billingPlan = normalizeSitePlan(account?.billing_plan || "free");
    if (["past_due", "unpaid", "incomplete", "paused"].includes(status) && PLAN_ORDER[billingPlan] > 0) {
      return `${account?.billing_plan_label || formatPlanName(billingPlan)} — payment needs attention`;
    }
    return effectiveName;
  }

  function normalizeSitePlan(plan) {
    const cleanPlan = String(plan || "free").trim().toLowerCase();
    if (cleanPlan === "sprint") return "pro";
    return Object.prototype.hasOwnProperty.call(PLAN_ORDER, cleanPlan) ? cleanPlan : "free";
  }

  function loginUrlForCurrentPage() {
    const routes = getNavRoutes();
    const current = currentFileName();
    const from = isPricingSection() ? "pricing.html" : current || "pricing.html";
    return `${routes.login}?from=${encodeURIComponent(from)}`;
  }

  function pricingStatusMessage(account) {
    const currentPlan = normalizeSitePlan(account?.plan);
    const subscription = subscriptionStatusPresentation(account?.subscription_status, account);
    if (["past_due", "unpaid", "incomplete", "paused"].includes(subscription.status)) {
      return subscription.message;
    }
    if (!isPaidCheckoutLive()) {
      return paidCheckoutUnavailableMessage();
    }
    if (currentPlan === "beta") {
      return "Invite Access is active. Paid plans are not needed during limited access.";
    }
    if (currentPlan === "beta_pro") {
      return "Early Access Pro is active. It includes Pro-level early access credits without automatic billing; you can choose a paid plan when you are ready.";
    }
    if (currentPlan === "free") {
      return "You are on Free. Pro is the only new paid subscription.";
    }
    if (currentPlan === "pro") {
      return "Pro is your current plan. Lower or duplicate checkout is disabled from this page.";
    }
    return `${formatPlanName(currentPlan)} is your existing plan. Your price, credits and renewal terms are unchanged. Manage billing in Settings.`;
  }

  function checkoutComparablePlan(plan) {
    const normalized = normalizeSitePlan(plan);
    return normalized === "beta_pro" || normalized === "beta" ? "free" : normalized;
  }

  function isPaidCheckoutLive() {
    return Boolean(publicPaidCheckoutEnabled);
  }

  function paidCheckoutUnavailableMessage() {
    if (!publicAcquisitionConfig.configured) return "Purchasing is unavailable while launch configuration is being verified.";
    if (publicAcquisitionConfig.mode === "public_free") return "Free accounts are open. Paid checkout is disabled for the monitored launch.";
    return PRIVATE_BETA_CHECKOUT_MESSAGE;
  }

  function formatAllowedScanTypes(types = []) {
    if (!Array.isArray(types) || !types.length) return "--";
    const names = {
      quick: "Quick Check",
      full: "Profile Match",
      full_cv: "Profile Match",
      deep: "Application Strategy"
    };
    return types.map((type) => names[String(type).toLowerCase()] || type).join(", ");
  }

  function deepScanStatusLabel(account) {
    if (!account?.ok) return "--";
    if (!Array.isArray(account.allowed_scan_types) || !account.allowed_scan_types.includes("deep")) return "Not included";
    if (account?.scanQuota) return "Shared 200-scan allowance";
    if (normalizeSitePlan(account.plan) === "pro") return "Within credits";
    if (Number.isFinite(Number(account.deep_scans_remaining_if_applicable))) {
      return `${Number(account.deep_scans_remaining_if_applicable)} remaining this week`;
    }
    return "Within credits";
  }

  function emailConfirmationLabel(account) {
    if (!account?.ok) return "--";
    return "Checked during scan";
  }

  function accountCreditWindowLabel(account) {
    if (account?.scanQuota) return "Billing period";
    if (normalizeSitePlan(account?.plan) === "beta") return "Invite access";
    return normalizeSitePlan(account?.plan) === "free" ? "Lifetime" : "Weekly";
  }

  function getNavRoutes() {
    const siteRoutes = rootSiteRoutes();
    if (window.location.protocol !== "file:") return siteRoutes;

    if (window.location.pathname.includes("/preview/")) {
      return {
        home: "../site/index.html",
        features: "../site/features.html",
        story: "../site/our-story.html",
        trust: "../site/trust-security.html",
        preview: "index.html",
        pricing: "../site/pricing.html",
        plans: "../site/plans.html",
        download: "../site/download-extension.html",
        dashboard: "../site/dashboard.html",
        scanHistory: "../site/scan-history.html",
        priorityPlan: "../site/priority-plan.html",
        applications: "../site/applications.html",
        playbook: "../site/playbook.html",
        developer: "../site/developer-dashboard.html",
        settings: "../site/settings.html",
        setup: "../site/setup.html",
        feedback: "../site/feedback.html",
        options: "../src/options/options.html",
        extensionOptions: "../site/extension-options.html",
        contact: "../site/contact-support.html",
        privacy: "../site/privacy-policy.html",
        login: "../site/login.html",
        createAccount: "../site/create-account.html"
      };
    }
    if (window.location.pathname.includes("/src/options/")) {
      return {
        home: "../../site/index.html",
        features: "../../site/features.html",
        story: "../../site/our-story.html",
        trust: "../../site/trust-security.html",
        preview: "../../preview/index.html",
        pricing: "../../site/pricing.html",
        plans: "../../site/plans.html",
        download: "../../site/download-extension.html",
        dashboard: "../../site/dashboard.html",
        scanHistory: "../../site/scan-history.html",
        priorityPlan: "../../site/priority-plan.html",
        applications: "../../site/applications.html",
        playbook: "../../site/playbook.html",
        developer: "../../site/developer-dashboard.html",
        settings: "../../site/settings.html",
        setup: "../../site/setup.html",
        feedback: "../../site/feedback.html",
        options: "options.html",
        extensionOptions: "../../site/extension-options.html",
        contact: "../../site/contact-support.html",
        privacy: "../../site/privacy-policy.html",
        login: "../../site/login.html",
        createAccount: "../../site/create-account.html"
      };
    }
    return {
      home: "index.html",
      features: "features.html",
      story: "our-story.html",
      trust: "trust-security.html",
      preview: "../preview/index.html",
      pricing: "pricing.html",
      plans: "plans.html",
      download: "download-extension.html",
      dashboard: "dashboard.html",
      scanHistory: "scan-history.html",
      priorityPlan: "priority-plan.html",
      applications: "applications.html",
      playbook: "playbook.html",
      developer: "developer-dashboard.html",
      settings: "settings.html",
      setup: "setup.html",
      feedback: "feedback.html",
      options: "../src/options/options.html",
      extensionOptions: "extension-options.html",
      contact: "contact-support.html",
      privacy: "privacy-policy.html",
      login: "login.html",
      createAccount: "create-account.html"
    };
  }

  function rootSiteRoutes() {
    const dev = currentFileName().startsWith("dev-");
    const routes = {
      home: "/site/index.html",
      features: "/site/features.html",
      story: "/site/our-story.html",
      trust: "/site/trust-security.html",
      preview: "/preview/index.html",
      pricing: "/site/pricing.html",
      plans: "/site/plans.html",
      download: "/site/download-extension.html",
      dashboard: dev ? "/site/dev-dashboard.html" : "/site/dashboard.html",
      scanHistory: dev ? "/site/dev-scan-history.html" : "/dashboard/scans",
      priorityPlan: "/dashboard/priority-plan",
      applications: dev ? "/site/dev-applications.html" : "/dashboard/applications",
      playbook: dev ? "/site/dev-playbook.html" : "/dashboard/playbook",
      developer: "/site/developer-dashboard.html",
      settings: "/settings",
      setup: dev ? "/site/dev-setup.html" : "/site/setup.html",
      feedback: dev ? "/site/dev-feedback.html" : "/site/feedback.html",
      options: "/src/options/options.html",
      extensionOptions: dev ? "/site/dev-extension-options.html" : "/site/extension-options.html",
      contact: "/site/contact-support.html",
      privacy: "/site/privacy-policy.html",
      login: "/site/login.html",
      createAccount: "/site/create-account.html"
    };
    if (dev) routes.settings = "/site/dev-settings.html";
    if (!dev) return routes;
    return {
      ...routes,
      pricing: "/site/dev-pricing.html",
      plans: "/site/dev-plans.html",
      dashboard: "/site/dev-dashboard.html",
      scanHistory: "/site/dev-scan-history.html",
      priorityPlan: "/dashboard/priority-plan",
      applications: "/site/dev-applications.html",
      playbook: "/site/dev-playbook.html",
      settings: "/site/dev-settings.html",
      setup: "/site/dev-setup.html",
      feedback: "/site/dev-feedback.html",
      extensionOptions: "/site/dev-extension-options.html"
    };
  }

  function isCurrentPage(file) {
    const current = currentFileName();
    return current === file;
  }

  function currentFileName() {
    const pathname = window.location.pathname.replace(/\/+$/, "");
    if (!pathname || pathname === "/") return "index.html";
    if (pathname === "/settings" || pathname === "/account/settings") return "settings.html";
    if (pathname === "/dashboard/scans") return "scan-history.html";
    if (pathname === "/dashboard/priority-plan") return "priority-plan.html";
    if (pathname === "/dashboard/applications") return "applications.html";
    if (pathname === "/dashboard/playbook") return "playbook.html";
    return pathname.split("/").pop() || "index.html";
  }

  function isHomeSection() {
    return !isCurrentPreview() && !isCurrentOptions() && currentFileName() === "index.html" && !isPricingSection();
  }

  function isScanTypesSection() {
    return (currentFileName() === "pricing.html" || currentFileName() === "index.html") && window.location.hash === "#scan-types";
  }

  function isCurrentPreview() {
    return window.location.pathname.includes("/preview/");
  }

  function isCurrentOptions() {
    return window.location.pathname.includes("/src/options/");
  }

  function isPricingSection() {
    return (isCurrentPage("pricing.html") && window.location.hash !== "#scan-types") ||
      (isCurrentPage("index.html") && window.location.hash === "#pricing");
  }

  function isRoleSiftSection() {
    return isCurrentPage("features.html") ||
      isCurrentPage("trust-security.html") ||
      isPricingSection();
  }

  function isProfileSection() {
    return isCurrentOptions() ||
      isCurrentPage("login.html") ||
      isCurrentPage("create-account.html") ||
      isCurrentPage("confirm-email.html") ||
      isCurrentPage("dashboard.html") ||
      isCurrentPage("playbook.html") ||
      isCurrentPage("feedback.html") ||
      isCurrentPage("settings.html") ||
      isCurrentPage("extension-options.html");
  }

  function showCheckoutStatus(message, isError = false) {
    const target = document.querySelector("[data-checkout-status]") || document.querySelector(".price-note");
    if (!target) return;
    target.textContent = message;
    target.classList.toggle("error", Boolean(isError));
  }

  function renderCostMath() {
    document.querySelectorAll("[data-cost-math]").forEach((target) => {
      target.innerHTML = `
        <h4>API usage assumptions</h4>
        <div><strong>Model</strong><span>${API_PRICING.model}: $${API_PRICING.inputPerMillion.toFixed(2)} input / $${API_PRICING.outputPerMillion.toFixed(2)} output per 1M tokens.</span></div>
        <div><strong>Quick Check</strong><span>2k input + 500 output = ${formatUsd(SCAN_COSTS.quick)} estimated API cost.</span></div>
        <div><strong>Profile Match</strong><span>6k input + 1.2k output = ${formatUsd(SCAN_COSTS.full)} estimated API cost.</span></div>
        <div><strong>Application Strategy</strong><span>12k input + 2.5k output = ${formatUsd(SCAN_COSTS.deep)} estimated API cost.</span></div>
        <div><strong>Average mix</strong><span>50% quick, 35% full, 15% deep = ${formatUsd(AVG_SCAN_COST)} per scan before SaaS overhead.</span></div>
        <div><strong>GBP pricing</strong><span>Subscriptions are converted and rounded into GBP for UK students; API estimates remain USD.</span></div>
        <div><strong>Pricing rule</strong><span>2x API cost is too low for support, payment fees, storage, and margin, so plans use a 4x+ SaaS floor.</span></div>
      `;
    });
  }

  async function initLogin() {
    initLoginModeToggle();
    const extensionAuthRequest = extensionAuthRequestFromUrl();
    const loginStatus = document.getElementById("loginStatus");
    if (extensionAuthRequest && loginStatus) {
      loginStatus.textContent = "Secure login opened by the RoleSift extension.";
    }

    const loginForm = document.getElementById("rolesiftLoginForm");
    if (loginForm) {
      loginForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const email = document.getElementById("loginEmail").value.trim();
        const password = document.getElementById("loginPassword").value;
        await handleSupabaseAuth("login", () => window.RoleSiftAuth.signIn(email, password));
      });
    }

    const loginPanel = document.getElementById("studentLoginPanel");
    const showLoginView = (name) => {
      loginPanel?.querySelectorAll("[data-login-view]").forEach((view) => {
        view.hidden = view.dataset.loginView !== name;
      });
      loginPanel?.querySelector(`[data-login-view="${CSS.escape(name)}"] h1`)?.focus?.({ preventScroll: true });
    };
    loginPanel?.querySelectorAll("[data-login-view] h1").forEach((heading) => heading.setAttribute("tabindex", "-1"));
    loginPanel?.addEventListener("click", (event) => {
      const recover = event.target.closest("[data-password-recovery-open]");
      const viewButton = event.target.closest("[data-login-view-open]");
      if (!recover && !viewButton) return;
      const view = recover ? "recover" : viewButton.dataset.loginViewOpen;
      if (view === "recover") {
        const recoveryEmail = document.getElementById("recoveryEmail");
        const loginEmail = document.getElementById("loginEmail");
        if (recoveryEmail && !recoveryEmail.value) recoveryEmail.value = loginEmail?.value || "";
      }
      showLoginView(view || "signin");
    });

    const recoveryState = passwordRecoveryStateFromUrl();
    if (recoveryState.token) {
      window.__rolesiftPasswordRecoveryToken = recoveryState.token;
      window.__rolesiftPasswordRecoveryState = recoveryState.proof;
      showLoginView("reset");
    } else if (recoveryState.expired || new URL(window.location.href).searchParams.get("mode") === "reset") {
      showLoginView("recovery-expired");
    }

    document.getElementById("passwordRecoveryForm")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const submit = form.querySelector('button[type="submit"]');
      const status = document.getElementById("recoveryStatus");
      try {
        submit.disabled = true;
        submit.textContent = "Sending…";
        status.textContent = "";
        await window.RoleSiftAuth.requestPasswordRecovery(document.getElementById("recoveryEmail").value);
        trackRoleSiftEvent("password_recovery_requested");
        showLoginView("recovery-sent");
      } catch (error) {
        status.textContent = error.message || "Could not send a reset link. Try again.";
        status.classList.add("error");
      } finally {
        submit.disabled = false;
        submit.textContent = "Send reset link";
      }
    });

    document.getElementById("passwordResetForm")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const submit = form.querySelector('button[type="submit"]');
      const status = document.getElementById("resetStatus");
      const password = document.getElementById("resetPassword").value;
      const confirmation = document.getElementById("resetPasswordConfirm").value;
      if (password !== confirmation) {
        status.textContent = "Passwords do not match.";
        status.classList.add("error");
        return;
      }
      try {
        submit.disabled = true;
        submit.textContent = "Saving…";
        await window.RoleSiftAuth.resetPassword(window.__rolesiftPasswordRecoveryToken || "", password, window.__rolesiftPasswordRecoveryState || "");
        window.__rolesiftPasswordRecoveryToken = "";
        window.__rolesiftPasswordRecoveryState = "";
        status.classList.remove("error");
        status.textContent = "Password updated. You can now log in.";
        document.getElementById("loginStatus").textContent = "Password updated. Log in with your new password.";
        trackRoleSiftEvent("password_recovery_completed");
        window.setTimeout(() => showLoginView("signin"), 900);
      } catch (error) {
        status.textContent = error.message || "This link is invalid or expired. Request a new one.";
        status.classList.add("error");
        if ([401, 403].includes(Number(error.statusCode || 0))) showLoginView("recovery-expired");
      } finally {
        submit.disabled = false;
        submit.textContent = "Save new password";
      }
    });

    const signupButton = document.getElementById("signupButton");
    if (signupButton) {
      signupButton.addEventListener("click", () => {
        const email = document.getElementById("loginEmail")?.value.trim();
        window.location.href = extensionAuthForwardUrl("create-account.html", email ? { email } : {});
      });
    }

    if (extensionAuthRequest) await completeExtensionAuthIfRequested(loginStatus, { existingSessionOnly: true });

    const devForm = document.getElementById("devLoginForm");
    if (devForm) {
      devForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const status = document.getElementById("devLoginStatus");
        if (isValidDeveloperLogin(document.getElementById("devName").value, document.getElementById("devPassword").value)) {
          localStorage.setItem(STORAGE_KEYS.devSession, JSON.stringify({ role: "developer", name: "Internal reviewer", createdAt: Date.now() }));
          window.location.href = developerRedirectTarget();
          return;
        }
        status.textContent = "Internal access is unavailable on the public site.";
      });
    }

    initLogoutButtons();
  }

  function passwordRecoveryStateFromUrl() {
    const hash = new URLSearchParams(String(window.location.hash || "").replace(/^#/, ""));
    const query = new URL(window.location.href).searchParams;
    const type = hash.get("type") || query.get("type") || "";
    const token = type === "recovery" ? hash.get("access_token") || "" : "";
    const proof = query.get("recovery_state") || "";
    const errorCode = hash.get("error_code") || query.get("error_code") || hash.get("error") || query.get("error") || "";
    if (window.location.hash) {
      const clean = new URL(window.location.href);
      clean.hash = "";
      clean.searchParams.delete("recovery_state");
      window.history.replaceState({}, "", `${clean.pathname}${clean.search}`);
    }
    return {
      token,
      proof,
      expired: /expired|invalid|access_denied/i.test(errorCode)
    };
  }

  function initLogoutButtons(root = document) {
    root.querySelectorAll("[data-logout]").forEach((button) => {
      if (button.dataset.logoutBound === "true") return;
      button.dataset.logoutBound = "true";
      button.addEventListener("click", () => handleDashboardLogout(button));
    });
  }

  async function handleDashboardLogout(button) {
    const status = dashboardLogoutStatusFor(button);
    const defaultText = button?.dataset.defaultText || button?.textContent || "Log out";
    if (button) button.dataset.defaultText = defaultText;

    try {
      setDashboardLogoutLoading(button, true);
      setDashboardLogoutStatus(status, "Logging out...", false);
      if (!window.RoleSiftAuth?.signOut) {
        throw new Error("Auth helper did not load. Refresh the page and try again.");
      }

      await window.RoleSiftAuth.signOut({ requireServerLogout: true });
      clearSiteAuthState();
      clearPrivateDashboardState();
      setSignedOutNavState();
      await handlePostLogout({
        notice: {
          message: "Logged out. Your account data has been cleared from this page.",
          isError: false
        }
      });
      renderProfileMenu().catch(() => setSignedOutNavState());
    } catch (error) {
      const message = error?.message || "Could not log out. Check your connection and try again.";
      if (error?.localSessionCleared) {
        clearSiteAuthState();
        clearPrivateDashboardState();
        setSignedOutNavState();
        await handlePostLogout({
          notice: {
            message,
            isError: true
          }
        });
        renderProfileMenu().catch(() => setSignedOutNavState());
        return;
      }
      setDashboardLogoutStatus(status, message, true);
    } finally {
      if (button && document.contains(button)) setDashboardLogoutLoading(button, false);
    }
  }

  async function handlePostLogout(options = {}) {
    const dashboard = document.getElementById("userDashboard");
    if (dashboard) {
      await renderUserDashboard(options);
      return;
    }
    window.location.href = getNavRoutes().login;
  }

  function setDashboardLogoutLoading(button, isLoading) {
    if (!button) return;
    const defaultText = button.dataset.defaultText || "Log out";
    button.disabled = Boolean(isLoading);
    if (isLoading) {
      button.setAttribute("aria-busy", "true");
      button.textContent = "Logging out...";
    } else {
      button.removeAttribute("aria-busy");
      button.textContent = defaultText;
    }
  }

  function dashboardLogoutStatusFor(button) {
    const describedBy = button?.getAttribute("aria-describedby") || "";
    const id = describedBy.split(/\s+/).find(Boolean);
    return id ? document.getElementById(id) : document.querySelector("[data-logout-status]");
  }

  function setDashboardLogoutStatus(status, message, isError) {
    if (!status) return;
    status.hidden = !message;
    status.textContent = message || "";
    status.classList.toggle("error", Boolean(isError));
    status.classList.toggle("success", Boolean(message && !isError));
  }

  function clearSiteAuthState() {
    if (window.RoleSiftAuth?.clearSession) window.RoleSiftAuth.clearSession();
    clearSiteUserBoundLocalData();
    pricingAccountState = {
      status: "logged_out",
      authenticated: false,
      currentPlan: "free",
      account: null
    };
  }

  function clearSiteUserBoundLocalData() {
    [...new Set(SITE_USER_BOUND_STORAGE_KEYS)].forEach((key) => localStorage.removeItem(key));
  }

  function setSignedOutNavState() {
    setMarketingNavAuthState({
      label: "Log in",
      email: "Not signed in",
      plan: publicAcquisitionConfig.inviteRequired ? "Invite-only access" : "Free account available",
      allowance: publicAcquisitionConfig.inviteRequired ? "Access code required to join" : "Create an account to start scanning",
      authenticated: false
    });
  }

  async function initCreateAccount() {
    const form = document.getElementById("createAccountForm");
    if (!form) return;

    const emailInput = document.getElementById("signupEmail");
    const passwordInput = document.getElementById("signupPassword");
    const inviteCodeInput = document.getElementById("signupInviteCode");
    const termsAcceptedInput = document.getElementById("signupTermsAccepted");
    const ageConfirmedInput = document.getElementById("signupAgeConfirmed");
    const inviteCodeField = document.getElementById("signupInviteCodeField");
    const signupIntro = document.getElementById("signupAcquisitionIntro");
    if (inviteCodeInput) {
      inviteCodeInput.required = publicAcquisitionConfig.inviteRequired;
      inviteCodeInput.disabled = !publicAcquisitionConfig.inviteRequired;
    }
    if (inviteCodeField) inviteCodeField.hidden = !publicAcquisitionConfig.inviteRequired;
    if (signupIntro) {
      signupIntro.textContent = publicAcquisitionConfig.inviteRequired
        ? "Access is currently invite-only. Use an email you can access, create a RoleSift-only password, and enter the access code you were given."
        : "Create a free RoleSift account with an email you can access. Confirm your email before using the free scan allowance.";
    }
    if (!publicAcquisitionConfig.configured || !publicAcquisitionConfig.signupEnabled) {
      [emailInput, passwordInput, inviteCodeInput, termsAcceptedInput, ageConfirmedInput, document.getElementById("createAccountButton")].forEach((element) => {
        if (element) element.disabled = true;
      });
      const unavailableButton = document.getElementById("createAccountButton");
      if (unavailableButton) unavailableButton.textContent = "Signup unavailable";
      const unavailableStatus = document.getElementById("signupStatus");
      if (unavailableStatus) unavailableStatus.textContent = "Account creation is temporarily unavailable because launch configuration could not be verified.";
      return;
    }
    const params = new URLSearchParams(window.location.search);
    if (params.get("email") && emailInput) emailInput.value = params.get("email");
    if (params.get("code") && inviteCodeInput) inviteCodeInput.value = params.get("code");
    const extensionAuthRequest = extensionAuthRequestFromUrl();
    const loginLink = document.querySelector('.auth-switch a[href="login.html"]');
    if (loginLink) loginLink.setAttribute("href", extensionAuthForwardUrl("login.html"));
    if (extensionAuthRequest) {
      const status = document.getElementById("signupStatus");
      if (status) status.textContent = "Create your account to connect the RoleSift extension.";
      await completeExtensionAuthIfRequested(status, { existingSessionOnly: true });
    }

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const status = document.getElementById("signupStatus");
      if (!window.RoleSiftAuth) {
        if (status) status.textContent = "Auth helper did not load. Start the API-capable local server.";
        return;
      }

      try {
        setSignupLoading(true);
        const accessCode = String(inviteCodeInput?.value || "").replace(/\s+/g, "").trim();
        if (publicAcquisitionConfig.inviteRequired && !accessCode) {
          if (status) status.textContent = "Enter your access code to create a RoleSift account.";
          inviteCodeInput?.focus();
          return;
        }
        if (status) status.textContent = "Creating account...";
        const result = await window.RoleSiftAuth.signUp(
          emailInput.value.trim(),
          passwordInput.value,
          publicAcquisitionConfig.inviteRequired ? accessCode : "",
          {
            termsAccepted: termsAcceptedInput?.checked === true,
            ageConfirmed: ageConfirmedInput?.checked === true
          }
        );
        const inviteStatus = result?.inviteCodeStatus || null;
        const confirmationNeeded = !result?.access_token || result?.profileStatus?.reason === "email_confirmation_required_profile_pending";
        if (confirmationNeeded) {
          const inviteParam = publicAcquisitionConfig.inviteRequired && inviteStatus?.status ? `&invite=${encodeURIComponent(inviteStatus.status)}` : "";
          window.location.href = `confirm-email.html?email=${encodeURIComponent(emailInput.value.trim())}${inviteParam}`;
          return;
        }
        if (!inviteStatus?.ok) {
          if (status) status.textContent = `Account created. ${inviteStatus?.message || "Apply your access code again to continue."}`;
          window.location.href = `invite-access.html?reason=${encodeURIComponent(inviteStatus?.status || "not_applied")}`;
          return;
        }
        if (await completeExtensionAuthIfRequested(status)) return;
        if (status) status.textContent = inviteStatus?.ok
          ? `Account created. ${inviteStatus.message} Opening setup...`
          : inviteStatus?.message
            ? `Account created. ${inviteStatus.message} Opening setup...`
            : "Account created. Opening setup...";
        window.location.href = "setup.html";
      } catch (error) {
        if (status) status.textContent = error.message || "Could not create account.";
      } finally {
        setSignupLoading(false);
      }
    });
  }

  function setSignupLoading(isLoading) {
    const button = document.getElementById("createAccountButton");
    const emailInput = document.getElementById("signupEmail");
    const passwordInput = document.getElementById("signupPassword");
    const inviteCodeInput = document.getElementById("signupInviteCode");
    const termsAcceptedInput = document.getElementById("signupTermsAccepted");
    const ageConfirmedInput = document.getElementById("signupAgeConfirmed");
    [button, emailInput, passwordInput, termsAcceptedInput, ageConfirmedInput].forEach((element) => {
      if (element) element.disabled = isLoading;
    });
    if (inviteCodeInput) inviteCodeInput.disabled = isLoading || !publicAcquisitionConfig.inviteRequired;
    if (button) button.textContent = isLoading ? "Creating account..." : "Create account";
  }

  function initConfirmEmailPage() {
    const panel = document.getElementById("confirmEmailPanel");
    if (!panel) return;

    const params = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const email = params.get("email") || "";
    const inviteStatus = params.get("invite") || "";
    const confirmed = params.get("confirmed") === "true" || hashParams.get("type") === "signup";
    const error = params.get("error_description") || params.get("error") || hashParams.get("error_description") || hashParams.get("error");
    const status = document.getElementById("confirmEmailStatus");
    const resendButton = document.getElementById("resendConfirmationButton");
    const emailInput = document.getElementById("confirmationEmail");

    if (emailInput && email) emailInput.value = email;
    if (status && error) {
      status.textContent = "Email confirmation link failed or expired. Request a new confirmation email, then try again.";
      status.classList.add("error");
    } else if (status && confirmed) {
      status.textContent = "Email confirmed. You can now return to RoleSift and log in.";
      status.classList.add("success");
    } else if (status && inviteStatus === "redeemed") {
      status.textContent = "Account created. Your access code was accepted; confirm your email, then log in.";
      status.classList.add("success");
    } else if (status && inviteStatus) {
      status.textContent = "Account created, but the access code could not be applied. Confirm your email, log in, then apply the code again.";
      status.classList.add("error");
    }

    resendButton?.addEventListener("click", async () => {
      if (!window.RoleSiftAuth) {
        status.textContent = "Auth helper did not load. Start the RoleSift dev server.";
        status.classList.add("error");
        return;
      }
      try {
        resendButton.disabled = true;
        status.classList.remove("error", "success");
        status.textContent = "Sending confirmation email...";
        await window.RoleSiftAuth.resendConfirmation(emailInput.value.trim());
        status.textContent = "Confirmation email sent. Check your inbox.";
        status.classList.add("success");
      } catch (resendError) {
        status.textContent = resendError.message || "Could not resend confirmation email.";
        status.classList.add("error");
      } finally {
        resendButton.disabled = false;
      }
    });
  }

  function initInviteAccessPage() {
    const form = document.getElementById("redeemInviteCodeForm");
    if (!form) return;
    const input = document.getElementById("redeemInviteCode");
    const button = document.getElementById("redeemInviteCodeButton");
    const status = document.getElementById("redeemInviteCodeStatus");

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!window.RoleSiftAuth) {
        if (status) status.textContent = "Auth helper did not load. Start the RoleSift dev server.";
        return;
      }

      const accessCode = String(input?.value || "").replace(/\s+/g, "").trim();
      if (!accessCode) {
        if (status) status.textContent = "Enter your access code.";
        input?.focus();
        return;
      }

      try {
        if (button) {
          button.disabled = true;
          button.textContent = "Checking...";
        }
        if (status) status.textContent = "Checking access code...";
        await window.RoleSiftAuth.redeemInviteCode(accessCode);
        const token = await window.RoleSiftAuth.getAccessToken();
        const account = token ? await fetchAccountStatus(token) : null;
        if (!account?.ok || account.private_beta_blocked) {
          if (status) status.textContent = account?.private_beta_message || "Access code accepted. Refreshing account access...";
          window.setTimeout(() => window.location.reload(), 800);
          return;
        }
        if (status) status.textContent = "Access code accepted. Opening setup...";
        window.location.href = "setup.html";
      } catch (error) {
        if (status) status.textContent = error.message || "Could not apply that access code.";
      } finally {
        if (button) {
          button.disabled = false;
          button.textContent = "Apply access code";
        }
      }
    });
  }

  function upgradeDashboardBanners() {
    const fn = currentFileName();
    const pages = [
      {
        test: () => fn.endsWith("settings.html"),
        selector: ".dashboard-shell",
        title: "Settings",
        desc: "Manage your profile, CV, job preferences, billing, and privacy controls.",
        icon: "settings", id: "ig-settings"
      },
      {
        test: () => fn.endsWith("feedback.html"),
        selector: ".dashboard-shell",
        title: "Feedback",
        desc: "Share what worked, what felt wrong, and whether RoleSift changed how you approach applications.",
        icon: "feedback", id: "ig-feedback"
      },
      {
        test: () => fn.endsWith("extension-options.html"),
        selector: ".guide-shell",
        title: "Help & Support",
        desc: "Connect the RoleSift extension to your account and troubleshoot common issues.",
        icon: "helpSupport", id: "ig-help"
      },
    ];

    for (const page of pages) {
      if (!page.test()) continue;
      const container = document.querySelector(page.selector);
      if (!container) continue;
      const banner = document.createElement("section");
      banner.className = "dashboard-head";
      banner.innerHTML = `
        <div>
          <h1 class="dashboard-head-title-with-icon">
            <span class="dashboard-head-title-icon">${withTitleIconGradient(SIDEBAR_ICONS[page.icon], page.id)}</span>
            ${escapeHtml(page.title)}
          </h1>
          <p>${escapeHtml(page.desc)}</p>
        </div>`;
      const existing = container.querySelector(".dashboard-head");
      if (existing) {
        existing.replaceWith(banner);
      } else {
        container.insertBefore(banner, container.firstChild);
      }
    }
  }

  async function initProfileSetup() {
    const setup = document.querySelector("[data-profile-setup]");
    if (!setup) return;

    // Inject banner before the step progress indicator
    const progress = setup.querySelector(".setup-progress");
    if (progress && !setup.querySelector(".dashboard-head")) {
      const banner = document.createElement("section");
      banner.className = "dashboard-head";
      banner.innerHTML = `
        <div>
          <h1 class="dashboard-head-title-with-icon">
            <span class="dashboard-head-title-icon">${withTitleIconGradient(SIDEBAR_ICONS.profile, "ig-profile")}</span>
            Profile
          </h1>
          <p>Set up your profile and upload your CV so RoleSift can match you accurately to roles.</p>
        </div>`;
      setup.insertBefore(banner, progress);
    }

    const state = {
      step: 1,
      total: 5,
      saved: false,
      token: window.RoleSiftAuth ? await window.RoleSiftAuth.getAccessToken() : "",
      data: {},
      cvFacts: null,
      jobPreferences: null,
      hasSavedJobFitProfile: false,
      savedJobFitProfileUpdatedAt: "",
      cvReplaceMode: new URLSearchParams(window.location.search).get("updateCv") === "1",
      lastCvSaveWasReplacement: false,
      extractionRequestId: 0
    };

    initProfilePreferenceControls(setup);

    if (!state.token) {
      renderSetupStatus("Log in to load and save your profile.", true);
    } else {
      const loaded = await fetchProfileSettings(state.token);
      if (loaded?.ok) {
        state.data = loaded.settings || {};
        renderSetupStatus(loaded.settings?.updated_at
          ? `Loaded saved profile. CV text is not stored here. Last updated ${formatDateTime(loaded.settings.updated_at)}.`
          : "Loaded profile. CV text is not stored here.");
      } else {
        renderSetupStatus(loaded?.message || "Could not load profile preferences.", true);
      }
      const savedJobFit = await fetchJobFitProfile(state.token);
      if (savedJobFit?.ok && savedJobFit.profile?.profile_json) {
        state.hasSavedJobFitProfile = true;
        state.savedJobFitProfileUpdatedAt = savedJobFit.profile.updated_at || "";
        state.jobFitProfile = normalizeJobFitProfileShape(savedJobFit.profile.profile_json);
        state.cvFacts = cvFactsFromProfile(state.jobFitProfile);
        state.jobPreferences = jobPreferencesFromProfile(state.jobFitProfile);
        writeSavedJobFitProfileForCurrentUser(savedJobFit.profile);
        fillJobPreferencesForm(state.jobPreferences);
        if (state.cvReplaceMode) state.step = 2;
      }
    }

    state.data = {
      ...state.data,
      cvText: ""
    };
    clearLocalCvDraft();
    fillSetupForm(state.data);
    fillJobPreferencesForm(state.jobPreferences || state.data || {});
    renderSetupStep(state);

    function validateSetupStep(step, state) {
      if (step === 1) {
        const nameInput = document.querySelector("[data-profile-field='display_name']");
        const name = nameInput?.value?.trim();
        if (!name) return { valid: false, message: "Please enter your first name before continuing.", control: nameInput };
        clearSetupFieldError(nameInput);
      }
      if (step === 2) {
        const reviewVisible = !document.getElementById("jobFitProfileReview")?.hidden;
        if (!reviewVisible) {
          return {
            valid: false,
            message: "Please upload or paste your CV and extract your profile details before continuing.",
            control: document.querySelector("[data-extract-job-fit-profile]")
          };
        }
      }
      if (step === 4) {
        const consent = document.getElementById("jobFitProfileConsent");
        if (!consent?.checked) return { valid: false, message: "Please check the consent box before saving your profile.", control: consent };
        clearSetupFieldError(consent);
      }
      return { valid: true };
    }

    function showStepValidationError(step, message, control) {
      if (step === 2) {
        renderJobFitProfileStatus(message, true);
        markSetupFieldError(control, "jobFitProfileStatus");
      } else {
        showSetupFieldError(control, message);
      }
    }

    setup.querySelectorAll("[data-step-indicator]").forEach((button) => {
      button.addEventListener("click", () => {
        const nextStep = Number(button.dataset.stepIndicator);
        if (!nextStep || nextStep === state.step) return;
        if (nextStep === state.total && !state.profileSaved) {
          renderSetupStatus("Complete your profile setup first to access this step.", true);
          return;
        }
        if (nextStep > state.step) {
          for (let s = state.step; s < nextStep; s++) {
            if (s === 2 && state.hasSavedJobFitProfile) continue;
            const check = validateSetupStep(s, state);
            if (!check.valid) {
              captureCurrentSetupStepState(state);
              SetupNavigation.navigateToInvalidStep(state, s, renderSetupStep, showStepValidationError, check);
              return;
            }
          }
        }
        captureCurrentSetupStepState(state);
        state.step = Math.max(1, Math.min(state.total, nextStep));
        renderSetupStep(state);
      });
    });

    setup.querySelectorAll("[data-setup-next]").forEach((button) => {
      button.addEventListener("click", async () => {
        const check = validateSetupStep(state.step, state);
        if (!check.valid) {
          showStepValidationError(state.step, check.message, check.control);
          return;
        }
        if (!await saveSetupDraft(state)) return;
        if (state.step === 2 && !document.getElementById("jobFitProfileReview")?.hidden) {
          state.cvFacts = collectJobFitProfileReview();
        }
        if (state.step === 3) {
          state.jobPreferences = collectJobPreferences();
        }
        if (state.step < state.total - 1) {
          state.step += 1;
          renderSetupStep(state);
        }
      });
    });

    setup.querySelectorAll("[data-setup-back]").forEach((button) => {
      button.addEventListener("click", async () => {
        await saveSetupDraft(state);
        if (state.step > 1) {
          state.step -= 1;
          renderSetupStep(state);
        }
      });
    });

    setup.querySelector("[data-setup-save]")?.addEventListener("click", async () => {
      await saveSetupDraft(state, true);
    });

    setup.querySelector("[data-extract-job-fit-profile]")?.addEventListener("click", async () => {
      await handleExtractJobFitProfile(state);
    });

    setup.querySelector("[data-extract-cv-paste]")?.addEventListener("click", async () => {
      showCvPastePanel();
      await handleExtractJobFitProfile(state, { forcePaste: true });
    });

    setup.querySelector("[data-show-cv-paste]")?.addEventListener("click", () => {
      focusCvPasteField();
      renderCvUploadStatus("");
    });

    setup.querySelector("[data-continue-preferences]")?.addEventListener("click", async () => {
      state.cvFacts = collectJobFitProfileReview();
      state.jobPreferences = collectJobPreferences();
      state.jobFitProfile = buildCombinedJobFitProfile(state.cvFacts, state.jobPreferences);
      state.step = 3;
      renderSetupStep(state);
    });

    setup.querySelectorAll("[data-trigger-cv-file]").forEach((button) => {
      button.addEventListener("click", () => {
        document.getElementById("cvUploadFile")?.click();
      });
    });

    setup.addEventListener("click", (e) => {
      if (e.target.closest("[data-hide-cv-paste]")) {
        const panel = document.querySelector("[data-cv-paste-panel]");
        if (panel) panel.hidden = true;
      }
    });

    const clearResolvedSetupError = (event) => {
      if (event.target?.getAttribute?.("aria-invalid") === "true") clearSetupFieldError(event.target);
    };
    setup.addEventListener("input", clearResolvedSetupError);
    setup.addEventListener("change", clearResolvedSetupError);

    const dropZone = setup.querySelector("[data-cv-drop-zone]");
    const fileInput = document.getElementById("cvUploadFile");
    if (dropZone && fileInput) {
      dropZone.addEventListener("dragover", (e) => {
        e.preventDefault();
        dropZone.classList.add("drag-over");
      });
      dropZone.addEventListener("dragleave", (e) => {
        if (!dropZone.contains(e.relatedTarget)) dropZone.classList.remove("drag-over");
      });
      dropZone.addEventListener("drop", (e) => {
        e.preventDefault();
        dropZone.classList.remove("drag-over");
        const file = e.dataTransfer?.files?.[0];
        if (!file) return;
        const dt = new DataTransfer();
        dt.items.add(file);
        fileInput.files = dt.files;
        fileInput.dispatchEvent(new Event("change", { bubbles: true }));
      });
    }

    fileInput?.addEventListener("change", (event) => {
      resetExtractedProfileState(state);
      renderCvExtractionFallbackActions(false);
      renderCvUploadState(event.target.files?.[0] || null);
    });

    setup.querySelector("[data-remove-cv-file]")?.addEventListener("click", () => {
      resetExtractedProfileState(state);
      clearSelectedCvFile();
      renderCvExtractionFallbackActions(false);
      renderCvUploadStatus("File removed. You can choose another CV file or paste text instead.");
    });

    setup.querySelector("[data-save-job-fit-profile]")?.addEventListener("click", async () => {
      await handleSaveJobFitProfile(state);
    });

    setup.querySelector("[data-cancel-job-fit-profile]")?.addEventListener("click", () => {
      resetExtractedProfileState(state);
      const review = document.getElementById("jobFitProfileReview");
      if (review) review.hidden = true;
      renderJobFitProfileStatus("Extraction cancelled. No extracted profile was saved.");
    });

    setup.querySelectorAll("[data-retry-cv-paste]").forEach((button) => {
      button.addEventListener("click", () => {
        resetExtractedProfileState(state);
        clearSelectedCvFile();
        renderCvExtractionFallbackActions(false);
        renderCvUploadState(null);
        focusCvPasteField();
        renderJobFitProfileStatus("Paste your CV text, then extract again. No extracted profile was saved.");
      });
    });

    setup.querySelector("[data-clear-local-cv]")?.addEventListener("click", () => {
      resetExtractedProfileState(state);
      clearLocalCvDraft();
      const cvField = setup.querySelector('[data-profile-field="cvText"]');
      if (cvField) cvField.value = "";
      const fileField = setup.querySelector("#cvUploadFile");
      if (fileField) fileField.value = "";
      renderCvUploadState(null);
      renderJobFitProfileStatus("Pasted/uploaded CV input discarded from this browser. Saved structured profile remains available if you saved it.");
    });

    setup.querySelectorAll("[data-start-cv-replace]").forEach((button) => {
      button.addEventListener("click", () => {
        state.cvReplaceMode = true;
        state.step = 2;
        renderSetupStep(state);
        renderJobFitProfileStatus(CV_REPLACE_WARNING_TEXT);
        document.querySelector("[data-trigger-cv-file]")?.focus({ preventScroll: true });
      });
    });

    setup.querySelector("[data-edit-job-fit-profile]")?.addEventListener("click", () => {
      state.step = 2;
      renderSetupStep(state);
    });
  }

  function initProfilePreferenceControls(setup) {
    populateSelect(setup.querySelector("[data-target-industry-select]"), TARGET_INDUSTRIES, "Choose an industry");
    populateSelect(setup.querySelector("[data-target-country-select]"), TARGET_COUNTRIES, "Choose a target country");
    populateTargetRoleSelect(setup.querySelector("[data-target-role-select]"), "", "");
    initStartDatePreferenceControls(setup);
    initPreferenceToggleCards(setup);
    const industrySelect = setup.querySelector("[data-target-industry-select]");
    const industryOtherField = setup.querySelector("[data-industry-other-field]");
    const industryOtherInput = setup.querySelector("[data-industry-other-input]");
    const roleSelect = setup.querySelector("[data-target-role-select]");
    const roleOtherField = setup.querySelector("[data-role-other-field]");
    const roleOtherInput = setup.querySelector("[data-role-other-input]");
    industrySelect?.addEventListener("change", (event) => {
      const val = event.target.value;
      populateTargetRoleSelect(roleSelect, val, "");
      if (industryOtherField) industryOtherField.hidden = val !== "Other";
      if (val === "Other" && industryOtherInput) industryOtherInput.focus();
      if (roleOtherField) roleOtherField.hidden = true;
    });
    roleSelect?.addEventListener("change", () => {
      const isOther = roleSelect.value === "Other";
      if (roleOtherField) roleOtherField.hidden = !isOther;
      if (isOther && roleOtherInput) roleOtherInput.focus();
    });
  }

  function initPreferenceToggleCards(root = document) {
    root.querySelectorAll(".preference-toggle-input").forEach((input) => {
      if (input.dataset.preferenceToggleReady === "true") return;
      input.dataset.preferenceToggleReady = "true";
      input.addEventListener("keydown", (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        input.checked = !input.checked;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      });
    });
  }

  function initStartDatePreferenceControls(root = document) {
    root.querySelectorAll("[data-start-availability-type]").forEach((field) => {
      field.addEventListener("change", () => updateStartDateConditionalFields(root));
    });
    updateStartDateConditionalFields(root);
  }

  function updateStartDateConditionalFields(root = document) {
    root.querySelectorAll("[data-start-availability-type]").forEach((select) => {
      const container = select.closest("form, [data-profile-setup], .setup-card, body") || root;
      const specificDateField = container.querySelector("[data-specific-start-date-field]");
      const dateInput = specificDateField?.querySelector("[data-earliest-start-date]");
      const requiresSpecificDate = select.value === "specific_date";
      if (specificDateField) specificDateField.hidden = !requiresSpecificDate;
      if (dateInput) dateInput.required = requiresSpecificDate;
    });
  }

  function populateSelect(select, values = [], placeholder = "Choose") {
    if (!select) return;
    select.innerHTML = [
      `<option value="">${escapeHtml(placeholder)}</option>`,
      ...values.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`)
    ].join("");
  }

  function populateTargetRoleSelect(select, industry = "", selectedRole = "") {
    if (!select) return;
    const roles = TARGET_ROLE_OPTIONS[industry] || TARGET_ROLE_OPTIONS["Other"];
    populateSelect(select, roles, industry ? "Choose a role" : "Choose an industry first");
    if (selectedRole) setSelectValueWithFallback(select, selectedRole);
  }

  function setSelectValueWithFallback(select, value = "") {
    if (!select) return;
    const cleanValue = String(value || "").trim();
    if (!cleanValue) {
      select.value = "";
      return;
    }
    const exists = Array.from(select.options).some((option) => option.value === cleanValue);
    if (!exists) {
      const option = document.createElement("option");
      option.value = cleanValue;
      option.textContent = `${cleanValue} (saved)`;
      select.appendChild(option);
    }
    select.value = cleanValue;
  }

  function firstListValue(value) {
    if (Array.isArray(value)) return String(value[0] || "").trim();
    return String(value || "").split(/[,;\n]/).map((item) => item.trim()).filter(Boolean)[0] || "";
  }

  function captureCurrentSetupStepState(state) {
    if (state.step === 2 && !document.getElementById("jobFitProfileReview")?.hidden) {
      state.cvFacts = collectJobFitProfileReview();
    }
    state.jobPreferences = collectJobPreferences();
  }

  function fillSetupForm(data) {
    document.querySelectorAll("[data-profile-field]").forEach((field) => {
      const key = field.dataset.profileField;
      if (Object.prototype.hasOwnProperty.call(data, key)) field.value = data[key];
    });
  }

  async function saveSetupDraft(state, explicit = false) {
    if (!state.token) {
      renderSetupStatus("Log in to save your profile.", true);
      return false;
    }
    const payload = collectFields("[data-profile-field]");
    delete payload.cvText;
    if (state.step >= 3) {
      const preferences = collectJobPreferences();
      const validationMessage = validateStartDatePreferences(preferences);
      if (validationMessage) {
        showSetupFieldError(startDateValidationControl(preferences), validationMessage);
        return false;
      }
      Object.assign(payload, profileSettingsFromJobPreferences(preferences));
    }
    renderSetupStatus("Saving profile...");
    const saved = await saveProfileSettings(state.token, payload);
    if (saved?.ok) {
      state.data = saved.settings || payload;
      state.saved = true;
      renderSetupStatus(explicit
        ? "Profile saved. Raw CV text was not saved."
        : "Saved just now. Raw CV text remains unsaved.");
      return true;
    }
    state.saved = false;
    renderSetupStatus(saved?.message || "Could not save profile.", true);
    return false;
  }

  async function handleExtractJobFitProfile(state, options = {}) {
    if (!state.token) {
      renderJobFitProfileStatus("Log in before extracting a job-fit profile.", true);
      return;
    }
    const processingConsent = document.getElementById("cvProcessingConsent");
    if (!processingConsent?.checked) {
      renderJobFitProfileStatus("Please confirm you understand how your CV/profile text will be processed before continuing.", true);
      markSetupFieldError(processingConsent, "jobFitProfileStatus");
      return;
    }
    clearSetupFieldError(processingConsent);
    const file = options.forcePaste ? null : document.getElementById("cvUploadFile")?.files?.[0] || null;
    const selectedFile = document.getElementById("cvUploadFile")?.files?.[0] || null;
    const cvText = document.querySelector('[data-profile-field="cvText"]')?.value || "";
    let filePayload = null;
    const requestId = startExtractionRequest(state);
    if (file) {
      try {
        renderCvExtractionFallbackActions(false);
        renderCvUploadStatus(isPdfUploadFile(file) ? `Reading PDF from ${file.name}...` : `Reading ${file.name}...`);
        filePayload = await buildCvFilePayload(file);
        if (!isLatestExtractionRequest(state, requestId)) return;
      } catch (error) {
        if (!isLatestExtractionRequest(state, requestId)) return;
        renderCvUploadStatus(error.message || "Could not read that CV file.", true);
        renderJobFitProfileStatus(error.message || "Could not read that CV file.", true);
        return;
      }
    } else if (String(cvText).trim().length < 80) {
      if (selectedFile && isPdfUploadFile(selectedFile)) renderCvExtractionFallbackActions(true);
      renderJobFitProfileStatus("Paste at least a short redacted CV/profile summary before extracting.", true);
      focusCvPasteField();
      return;
    }
    if (filePayload) renderCvUploadStatus(`Extracting profile from ${file.name}...`);
    renderJobFitProfileStatus(filePayload ? "Extracting factual CV details from uploaded CV..." : "Extracting factual CV details...");
    const extracted = await extractJobFitProfile(state.token, cvText, filePayload);
    if (!isLatestExtractionRequest(state, requestId)) return;
    renderCvExtractionDebugPanel(extracted);
    if (!extracted?.ok) {
      const extractionMessage = cvExtractionErrorMessage(extracted, file);
      const showPasteFallback = shouldShowCvPasteFallback(extracted, file);
      renderCvExtractionFallbackActions(showPasteFallback);
      if (filePayload) {
        renderCvUploadStatus(
          extractionMessage,
          true
        );
      }
      renderJobFitProfileStatus(extractionMessage, true);
      if (showPasteFallback) focusCvPasteField();
      return;
    }
    state.cvFacts = cvFactsFromProfile(extracted.profile || {});
    state.jobPreferences = {
      ...collectJobPreferences(),
      ...jobPreferencesFromProfile(extracted.profile || {})
    };
    state.jobFitProfile = buildCombinedJobFitProfile(state.cvFacts, state.jobPreferences);
    renderCvExtractionFallbackActions(false);
    renderJobFitProfileReview(state.cvFacts, extracted.warnings || extracted.quality?.warnings || [], {
      lowQuality: Boolean(extracted.profile_quality?.lowQuality || extracted.quality?.status === "low" || extracted.extraction_text_quality?.status === "partial")
    });
    if (extracted.upload) {
      renderCvUploadStatus("Extraction successful: CV file processed.", false);
    } else if (options.forcePaste && selectedFile) {
      renderCvUploadStatus("Using pasted CV text instead of the failed upload. The failed file was not saved.", false);
    }
    const engineLabel = extracted.extraction_engine === "openai" ? "AI extraction" : "local extraction";
    const partialText = extracted.extraction_text_quality?.status === "partial";
    renderJobFitProfileStatus(extracted.upload
      ? partialText
        ? `We could only read part of this CV. Profile extracted using ${engineLabel}; review carefully or paste your CV text manually for better accuracy.`
        : `Profile extracted from uploaded CV using ${engineLabel}.`
      : `Profile extracted using ${engineLabel}.`);
  }

  function startExtractionRequest(state) {
    state.extractionRequestId = (Number(state.extractionRequestId || 0) + 1);
    state.jobFitProfile = null;
    state.cvFacts = null;
    renderCvExtractionFallbackActions(false);
    renderCvExtractionDebugPanel(null);
    const review = document.getElementById("jobFitProfileReview");
    if (review) review.hidden = true;
    const warningTarget = document.getElementById("jobFitProfileWarnings");
    if (warningTarget) {
      warningTarget.textContent = "";
      warningTarget.classList.remove("error", "success");
    }
    return state.extractionRequestId;
  }

  function resetExtractedProfileState(state) {
    state.extractionRequestId = (Number(state.extractionRequestId || 0) + 1);
    state.jobFitProfile = null;
    state.cvFacts = null;
    renderCvExtractionDebugPanel(null);
    const review = document.getElementById("jobFitProfileReview");
    if (review) review.hidden = true;
    const consent = document.getElementById("jobFitProfileConsent");
    if (consent) consent.checked = false;
  }

  function isLatestExtractionRequest(state, requestId) {
    return Number(state.extractionRequestId || 0) === Number(requestId);
  }

  async function buildCvFilePayload(file) {
    validateCvUploadFile(file);
    const dataBase64 = await readFileAsBase64(file);
    return {
      name: file.name,
      type: file.type || fileTypeFromName(file.name),
      size: file.size,
      data_base64: dataBase64
    };
  }

  function validateCvUploadFile(file) {
    if (!file) throw new Error("Choose a PDF, DOCX, or TXT CV file first.");
    if (file.size === 0) throw new Error("That CV file appears to be empty. Choose another file or paste the CV text.");
    if (file.size > MAX_CV_UPLOAD_BYTES) throw new Error("CV upload must be 5MB or smaller.");
    if (!isSupportedCvUploadFile(file)) throw new Error("Upload a PDF, DOCX, or TXT CV file.");
  }

  function isSupportedCvUploadFile(file) {
    const name = String(file?.name || "").toLowerCase();
    const type = String(file?.type || "").toLowerCase();
    return SUPPORTED_CV_UPLOAD_EXTENSIONS.some((extension) => name.endsWith(extension)) ||
      ["application/pdf", "text/plain", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"].includes(type);
  }

  function isPdfUploadFile(file) {
    const name = String(file?.name || "").toLowerCase();
    const type = String(file?.type || "").toLowerCase();
    return name.endsWith(".pdf") || type === "application/pdf";
  }

  function fileTypeFromName(name = "") {
    const cleanName = String(name).toLowerCase();
    if (cleanName.endsWith(".pdf")) return "application/pdf";
    if (cleanName.endsWith(".docx")) return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    if (cleanName.endsWith(".txt")) return "text/plain";
    return "";
  }

  function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || "");
        resolve(result.includes(",") ? result.split(",").pop() : result);
      };
      reader.onerror = () => reject(new Error("Could not read that CV file."));
      reader.readAsDataURL(file);
    });
  }

  function cvExtractionErrorMessage(payload = {}, file = null) {
    const message = payload?.message || "Could not extract job-fit profile.";
    if (payload?.error === "CV_FILE_UNREADABLE" && file && isPdfUploadFile(file)) {
      const diagnostics = payload.extraction_diagnostics || {};
      const fileErrorCode = String(payload.errorCode || payload.cv_file_error_code || payload.frontendErrorCode || "");
      const attempts = Array.isArray(diagnostics.parserAttempts) ? diagnostics.parserAttempts : [];
      const parserUnavailable = attempts.length > 0 && attempts.every((attempt) => /parser_unavailable|module|import|cannot find|not found/i.test(String(attempt.failureReason || "")) && !attempt.success);
      if (parserUnavailable) {
        return "RoleSift could not start the PDF text parser on this backend. Paste your CV text below for the most reliable extraction.";
      }
      if (fileErrorCode === "pdf_text_fragmented" || fileErrorCode === "pdf_text_unreadable") {
        return "This PDF could not be read clearly. Paste your CV text below for the most reliable extraction.";
      }
      if (diagnostics.failureReason === "too_little_readable_text") {
        return "This PDF could not be read clearly. Paste your CV text below for the most reliable extraction.";
      }
      if (diagnostics.failureReason === "binary_or_corrupt_text" || diagnostics.failureReason === "fragmented_text_noise") {
        return "This PDF could not be read clearly. Paste your CV text below for the most reliable extraction.";
      }
      return "This PDF could not be read clearly. Paste your CV text below for the most reliable extraction.";
    }
    if (payload?.error === "CV_TEXT_TOO_LONG") {
      return message;
    }
    if (payload?.error === "UNSUPPORTED_CV_FILE_TYPE") {
      return "Unsupported file type. Upload a PDF, DOCX, or TXT CV, or paste your CV text manually.";
    }
    if (payload?.error === "CV_FILE_TOO_LARGE" || payload?.error === "CV_UPLOAD_PAYLOAD_TOO_LARGE") {
      return "That CV file is too large. Upload a file up to 5MB or paste a shorter CV/profile summary.";
    }
    return message;
  }

  function shouldShowCvPasteFallback(payload = {}, file = null) {
    if (!file || !isPdfUploadFile(file)) return false;
    if (payload?.fallback === "paste_cv_text") return true;
    if (payload?.error === "CV_FILE_UNREADABLE") return true;
    const code = String(payload?.errorCode || payload?.cv_file_error_code || payload?.frontendErrorCode || "");
    return ["pdf_text_unreadable", "pdf_text_fragmented", "failed_fragmented", "failed_corrupt", "failed_unreadable"].includes(code);
  }

  function focusCvPasteField() {
    showCvPastePanel();
    const field = document.querySelector('[data-profile-field="cvText"]');
    if (!field) return;
    field.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(() => field.focus(), 250);
  }

  function showCvPastePanel(options = {}) {
    const panel = document.querySelector("[data-cv-paste-panel]");
    if (!panel) return;
    panel.hidden = false;
    if (options.focus) {
      const field = panel.querySelector('[data-profile-field="cvText"]');
      field?.focus({ preventScroll: true });
    }
  }

  function renderCvExtractionFallbackActions(show = false) {
    if (show) showCvPastePanel();
    document.querySelectorAll("[data-cv-fallback-actions]").forEach((target) => {
      target.hidden = !show;
    });
  }

  function renderCvExtractionDebugPanel(payload = null) {
    let panel = document.getElementById("cvExtractionDebugPanel");
    if (!payload || !shouldShowCvExtractionDebug(payload)) {
      if (panel) panel.hidden = true;
      return;
    }
    if (!panel) {
      panel = document.createElement("div");
      panel.id = "cvExtractionDebugPanel";
      panel.className = "notice";
      panel.setAttribute("aria-live", "polite");
      panel.style.marginTop = "12px";
      panel.style.fontSize = "12px";
      panel.style.lineHeight = "1.5";
      const anchor = document.getElementById("jobFitProfileStatus") || document.getElementById("cvUploadStatus");
      anchor?.parentElement?.insertBefore(panel, anchor.nextSibling);
    }
    const debug = payload.extraction_debug || payload.extractionDebug || payload;
    const row = (label, value) => `<div><strong>${escapeHtml(label)}:</strong> ${escapeHtml(formatCvDebugValue(value))}</div>`;
    panel.hidden = false;
    panel.innerHTML = [
      "<strong>CV extraction diagnostics</strong>",
      row("routeVersion", debug.routeVersion || payload.routeVersion),
      row("debugStage", debug.debugStage || payload.debugStage),
      row("parserAttemptsCount", debug.parserAttemptsCount),
      row("attemptedParsers", debug.attemptedParsers),
      row("selectedParser", debug.selectedParser),
      row("qualityStatus", debug.qualityStatus),
      row("qualityScore", debug.qualityScore),
      row("failureReason", debug.failureReason),
      row("wordCount", debug.wordCount),
      row("normalisedLength", debug.normalisedLength),
      row("sectionHintsFound", debug.sectionHintsFound),
      row("final error code", debug.frontendErrorCode || payload.frontendErrorCode || payload.error)
    ].join("");
  }

  function shouldShowCvExtractionDebug(payload = {}) {
    if (!payload?.routeVersion && !payload?.extraction_debug?.routeVersion) return false;
    if (payload.debug_enabled || payload.debugEnabled) return true;
    try {
      const params = new URLSearchParams(window.location.search || "");
      if (params.get("debugCvExtraction") === "1") return true;
      return localStorage.getItem("rolesiftDebugCvExtraction") === "true";
    } catch {
      return false;
    }
  }

  function formatCvDebugValue(value) {
    if (Array.isArray(value)) return value.length ? value.join(", ") : "[]";
    if (value === null || value === undefined || value === "") return "none";
    return String(value);
  }

  function renderCvUploadState(file) {
    const removeButton = document.querySelector("[data-remove-cv-file]");
    if (removeButton) removeButton.hidden = !file;
    const dropZone = document.querySelector("[data-cv-drop-zone]");
    if (dropZone) {
      dropZone.classList.toggle("has-file", Boolean(file));
      const fileNameEl = dropZone.querySelector(".drop-zone-file-name");
      if (file) {
        if (!fileNameEl) {
          const span = document.createElement("span");
          span.className = "drop-zone-file-name";
          dropZone.appendChild(span);
        }
        dropZone.querySelector(".drop-zone-file-name").textContent = file.name;
      } else if (fileNameEl) {
        fileNameEl.remove();
      }
    }
    if (!file) {
      renderCvUploadStatus("No file selected.");
      return;
    }
    const hasError = file.size === 0 || file.size > MAX_CV_UPLOAD_BYTES || !isSupportedCvUploadFile(file);
    renderCvUploadStatus(selectedCvFileStatus(file), hasError);
  }

  function selectedCvFileStatus(file) {
    if (!file) return "No file selected.";
    if (file.size === 0) return "Selected file is empty. Choose another file or paste the CV text.";
    if (file.size > MAX_CV_UPLOAD_BYTES) return "File is too large. Upload a CV file up to 5MB.";
    if (!isSupportedCvUploadFile(file)) return "Unsupported file type. Upload a PDF, DOCX, or TXT CV.";
    return `Selected: ${file.name} (${formatFileSize(file.size)}).`;
  }

  function renderCvUploadStatus(message, isError = false) {
    const target = document.getElementById("cvUploadStatus");
    if (!target) return;
    target.textContent = message;
    target.classList.toggle("error", Boolean(isError));
    target.classList.toggle("success", !isError && !/^No file selected/i.test(String(message || "")));
  }

  function formatFileSize(bytes) {
    const value = Number(bytes || 0);
    if (value >= 1024 * 1024) return `${Math.round((value / (1024 * 1024)) * 10) / 10}MB`;
    if (value >= 1024) return `${Math.round(value / 1024)}KB`;
    return `${value} bytes`;
  }

  async function handleSaveJobFitProfile(state) {
    if (!state.token) {
      renderSetupStatus("Log in before saving a job-fit profile.", true);
      return;
    }
    const consent = document.getElementById("jobFitProfileConsent");
    if (!consent?.checked) {
      showSetupFieldError(consent, "Please confirm you agree to save your reviewed structured profile before continuing.");
      return;
    }
    clearSetupFieldError(consent);
    const cvFacts = state.cvFacts || collectJobFitProfileReview();
    const jobPreferences = collectJobPreferences();
    const validationMessage = validateStartDatePreferences(jobPreferences);
    if (validationMessage) {
      renderSetupStatus(validationMessage, true);
      return;
    }
    const profileJson = buildCombinedJobFitProfile(cvFacts, jobPreferences);
    const replacingExistingCv = Boolean(state.hasSavedJobFitProfile);
    const saveButton = document.querySelector("[data-save-job-fit-profile]");
    const originalButtonText = saveButton?.textContent || "";
    if (saveButton) {
      saveButton.disabled = true;
      saveButton.textContent = replacingExistingCv ? "Updating CV..." : "Saving profile...";
    }
    renderSetupStatus(replacingExistingCv ? "Updating saved CV profile..." : "Saving structured job-fit profile...");
    const saved = await saveJobFitProfile(state.token, profileJson);
    if (!saved?.ok) {
      if (saveButton) {
        saveButton.disabled = false;
        saveButton.textContent = originalButtonText || "Finish profile setup";
      }
      renderSetupStatus(replacingExistingCv
        ? "Could not update CV. Your previous saved profile is still active."
        : saved?.message || "Could not save job-fit profile.", true);
      return;
    }
    state.jobFitProfile = normalizeJobFitProfileShape(saved.profile?.profile_json || profileJson);
    state.cvFacts = cvFactsFromProfile(state.jobFitProfile);
    state.jobPreferences = jobPreferencesFromProfile(state.jobFitProfile);
    state.hasSavedJobFitProfile = true;
    state.profileSaved = true;
    state.savedJobFitProfileUpdatedAt = saved.profile?.updated_at || new Date().toISOString();
    state.cvReplaceMode = false;
    state.lastCvSaveWasReplacement = replacingExistingCv;
    writeSavedJobFitProfileForCurrentUser(saved.profile || {
      profile_json: state.jobFitProfile,
      updated_at: state.savedJobFitProfileUpdatedAt
    });
    clearLocalCvDraft();
    const cvField = document.querySelector('[data-profile-field="cvText"]');
    if (cvField) cvField.value = "";
    clearSelectedCvFile();
    renderCvUploadState(null);
    renderJobFitProfileReview(state.cvFacts, [], { saved: true });
    if (saveButton) {
      saveButton.disabled = false;
      saveButton.textContent = originalButtonText || "Finish profile setup";
    }
    renderSetupStatus(replacingExistingCv
      ? CV_UPDATE_SUCCESS_TEXT
      : "Profile setup complete. Your structured profile is saved.", false);
    state.step = state.total;
    renderSetupStep(state);
  }

  function renderJobFitProfileReview(profile = {}, warnings = [], options = {}) {
    const card = document.getElementById("jobFitProfileReview");
    if (!card) return;
    card.hidden = false;
    fillJobFitProfileReview(profile);
    const consent = document.getElementById("jobFitProfileConsent");
    if (consent) consent.checked = false;
    const warningTarget = document.getElementById("jobFitProfileWarnings");
    if (warningTarget) {
      const warningText = warnings.length
        ? warnings.join(" ")
        : options.lowQuality
          ? "Some fields may need editing. The original CV was not saved."
          : "";
      warningTarget.textContent = warningText
        ? warningText
          : options.saved
          ? "Saved structured profile loaded. Scans use this structured profile, not your original CV."
          : "";
      warningTarget.classList.toggle("error", Boolean(warningText));
      warningTarget.classList.toggle("success", !warningText && Boolean(options.saved));
    }
  }

  function fillJobFitProfileReview(profile = {}) {
    document.querySelectorAll("[data-job-fit-field]").forEach((field) => {
      const key = field.dataset.jobFitField;
      const value = profile[key];
      if (Array.isArray(value)) {
        field.value = arrayToTextarea(value, field);
      } else {
        field.value = value ?? "";
      }
    });
    const preferences = profile.role_preferences || {};
    document.querySelectorAll("[data-job-fit-preference]").forEach((field) => {
      field.checked = Boolean(preferences[field.dataset.jobFitPreference]);
    });
  }

  function collectJobFitProfileReview() {
    const profile = {};
    const arrayFields = new Set([
      "education_summary",
      "skills",
      "experience_summary",
      "tools_platforms",
      "project_experience",
      "commercial_experience",
      "leadership_examples",
      "certifications",
      "missing_cv_context",
      "missing_context"
    ]);
    document.querySelectorAll("[data-job-fit-field]").forEach((field) => {
      const key = field.dataset.jobFitField;
      const value = field.value.trim();
      profile[key] = arrayFields.has(key)
        ? textareaToArray(value)
        : value;
    });
    profile.profile_completeness = profileCompletenessLabel(profile);
    profile.missing_context = profile.missing_cv_context || [];
    return profile;
  }

  function collectJobPreferences() {
    const preferences = {};
    document.querySelectorAll("[data-job-pref-field]").forEach((field) => {
      const key = field.dataset.jobPrefField;
      const value = field.value.trim();
      preferences[key] = ["target_roles", "target_industries", "target_locations"].includes(key)
        ? textareaToArray(value)
        : value;
    });
    const industryOtherVal = document.querySelector("[data-industry-other-input]")?.value?.trim();
    if (preferences.target_industries?.[0] === "Other" && industryOtherVal) {
      preferences.target_industries = [industryOtherVal];
    }
    const roleOtherVal = document.querySelector("[data-role-other-input]")?.value?.trim();
    if (preferences.target_roles?.[0] === "Other" && roleOtherVal) {
      preferences.target_roles = [roleOtherVal];
    }
    preferences.role_preferences = {};
    document.querySelectorAll("[data-job-pref-role]").forEach((field) => {
      preferences.role_preferences[field.dataset.jobPrefRole] = Boolean(field.checked);
    });
    preferences.preferred_work_style = {};
    document.querySelectorAll("[data-job-pref-style]").forEach((field) => {
      preferences.preferred_work_style[field.dataset.jobPrefStyle] = Boolean(field.checked);
    });
    return normalizeClientStartDatePreferences(preferences);
  }

  function fillJobPreferencesForm(preferences = {}) {
    const prefs = jobPreferencesFromProfile({ job_preferences: preferences });
    document.querySelectorAll("[data-job-pref-field]").forEach((field) => {
      const key = field.dataset.jobPrefField;
      const value = prefs[key];
      if (field.tagName === "SELECT") {
        const cleanValue = firstListValue(value);
        if (field.hasAttribute("data-target-industry-select")) {
          const knownIndustry = TARGET_INDUSTRIES.includes(cleanValue);
          if (cleanValue && !knownIndustry) {
            field.value = "Other";
            const otherInput = document.querySelector("[data-industry-other-input]");
            const otherField = document.querySelector("[data-industry-other-field]");
            if (otherInput) otherInput.value = cleanValue;
            if (otherField) otherField.hidden = false;
            populateTargetRoleSelect(document.querySelector("[data-target-role-select]"), "Other", firstListValue(prefs.target_roles));
          } else {
            setSelectValueWithFallback(field, cleanValue);
            populateTargetRoleSelect(document.querySelector("[data-target-role-select]"), cleanValue, firstListValue(prefs.target_roles));
          }
          return;
        }
        if (field.hasAttribute("data-target-role-select")) {
          const knownRoles = Array.from(field.options).map((o) => o.value);
          if (cleanValue && !knownRoles.includes(cleanValue)) {
            field.value = "Other";
            const otherInput = document.querySelector("[data-role-other-input]");
            const otherField = document.querySelector("[data-role-other-field]");
            if (otherInput) otherInput.value = cleanValue;
            if (otherField) otherField.hidden = false;
          } else {
            setSelectValueWithFallback(field, cleanValue);
          }
          return;
        }
        setSelectValueWithFallback(field, cleanValue);
        return;
      }
      field.value = Array.isArray(value) ? value.join(", ") : value || "";
    });
    document.querySelectorAll("[data-job-pref-role]").forEach((field) => {
      field.checked = Boolean(prefs.role_preferences?.[field.dataset.jobPrefRole]);
    });
    document.querySelectorAll("[data-job-pref-style]").forEach((field) => {
      field.checked = Boolean(prefs.preferred_work_style?.[field.dataset.jobPrefStyle]);
    });
    updateStartDateConditionalFields(document);
  }

  function buildCombinedJobFitProfile(cvFacts = {}, jobPreferences = {}) {
    const facts = cvFactsFromProfile(cvFacts);
    const prefs = jobPreferencesFromProfile({ job_preferences: jobPreferences });
    return {
      cv_facts: facts,
      job_preferences: prefs,
      education_level: facts.education_level || "",
      degree_subject: facts.degree_subject || "",
      graduation_year: facts.graduation_year || "",
      education_summary: facts.education_summary || [],
      experience_summary: facts.experience_summary || [],
      skills: facts.skills || [],
      tools_platforms: facts.tools_platforms || [],
      leadership_examples: facts.leadership_examples || [],
      commercial_experience: facts.commercial_experience || [],
      project_experience: facts.project_experience || [],
      certifications: facts.certifications || [],
      seniority_level: facts.seniority_level || "unknown",
      profile_completeness: profileCompletenessLabel(facts),
      missing_cv_context: facts.missing_cv_context || [],
      missing_context: facts.missing_cv_context || [],
      extraction_warnings: facts.extraction_warnings || [],
      unsupported_fields_removed: facts.unsupported_fields_removed || [],
      field_confidence: facts.field_confidence || {},
      target_roles: prefs.target_roles || [],
      target_industries: prefs.target_industries || [],
      target_locations: prefs.target_locations || [],
      work_authorisation_summary: prefs.work_authorisation_summary || "",
      start_availability_type: prefs.start_availability_type || "",
      earliest_start_date: prefs.earliest_start_date || "",
      preferred_start_window: prefs.preferred_start_window || "",
      graduation_or_course_end_date: prefs.graduation_or_course_end_date || "",
      start_date_notes: prefs.start_date_notes || "",
      role_preferences: {
        ...(prefs.role_preferences || {}),
        remote: Boolean(prefs.preferred_work_style?.remote),
        hybrid: Boolean(prefs.preferred_work_style?.hybrid),
        onsite: Boolean(prefs.preferred_work_style?.onsite)
      },
      availability: prefs.availability || startDatePreferenceSummary(prefs),
      preferences_completeness: preferencesCompletenessLabel(prefs),
      profile_status: profileStatusLabel(facts, prefs),
      source: "mixed",
      updated_at: new Date().toISOString()
    };
  }

  function normalizeJobFitProfileShape(profile = {}) {
    return buildCombinedJobFitProfile(cvFactsFromProfile(profile), jobPreferencesFromProfile(profile));
  }

  function cvFactsFromProfile(profile = {}) {
    const source = profile.cv_facts && typeof profile.cv_facts === "object" ? profile.cv_facts : profile;
    return {
      education_level: source.education_level || "",
      degree_subject: source.degree_subject || "",
      graduation_year: source.graduation_year || "",
      education_summary: arrayValue(source.education_summary),
      experience_summary: arrayValue(source.experience_summary),
      skills: arrayValue(source.skills),
      tools_platforms: arrayValue(source.tools_platforms),
      leadership_examples: arrayValue(source.leadership_examples),
      commercial_experience: arrayValue(source.commercial_experience),
      project_experience: arrayValue(source.project_experience),
      certifications: arrayValue(source.certifications),
      seniority_level: source.seniority_level || "unknown",
      profile_completeness: source.profile_completeness || "medium",
      missing_cv_context: arrayValue(source.missing_cv_context || source.missing_context),
      extraction_warnings: arrayValue(source.extraction_warnings),
      unsupported_fields_removed: arrayValue(source.unsupported_fields_removed),
      field_confidence: source.field_confidence || {}
    };
  }

  function jobPreferencesFromProfile(profile = {}) {
    const source = profile.job_preferences && typeof profile.job_preferences === "object" ? profile.job_preferences : profile;
    const rolePrefs = source.role_preferences || profile.role_preferences || {};
    const workStyle = source.preferred_work_style || {};
    const startDatePreferences = normalizeClientStartDatePreferences({
      start_availability_type: source.start_availability_type || profile.start_availability_type,
      earliest_start_date: source.earliest_start_date || profile.earliest_start_date,
      preferred_start_window: source.preferred_start_window || profile.preferred_start_window,
      graduation_or_course_end_date: source.graduation_or_course_end_date || profile.graduation_or_course_end_date,
      start_date_notes: source.start_date_notes || profile.start_date_notes
    });
    return {
      target_roles: arrayValue(source.target_roles),
      target_industries: arrayValue(source.target_industries),
      target_locations: arrayValue(source.target_locations),
      work_authorisation_summary: source.work_authorisation_summary || "",
      preferred_work_style: {
        remote: Boolean(workStyle.remote ?? rolePrefs.remote),
        hybrid: Boolean(workStyle.hybrid ?? rolePrefs.hybrid),
        onsite: Boolean(workStyle.onsite ?? rolePrefs.onsite)
      },
      role_preferences: {
        graduate_scheme: Boolean(rolePrefs.graduate_scheme),
        internship: Boolean(rolePrefs.internship),
        entry_level: Boolean(rolePrefs.entry_level),
        placement: Boolean(rolePrefs.placement)
      },
      ...startDatePreferences,
      availability: source.availability || startDatePreferenceSummary(startDatePreferences),
      salary_expectation: source.salary_expectation || "",
      additional_preferences: source.additional_preferences || ""
    };
  }

  function normalizeClientStartDatePreferences(preferences = {}) {
    return {
      ...preferences,
      start_availability_type: enumValue(preferences.start_availability_type, START_AVAILABILITY_VALUES),
      earliest_start_date: validDateValue(preferences.earliest_start_date),
      preferred_start_window: enumValue(preferences.preferred_start_window, START_WINDOW_VALUES),
      graduation_or_course_end_date: validDateValue(preferences.graduation_or_course_end_date),
      start_date_notes: String(preferences.start_date_notes || "").trim().slice(0, MAX_START_DATE_NOTES_CHARS)
    };
  }

  function enumValue(value, allowed) {
    const text = String(value || "").trim().toLowerCase();
    return allowed.has(text) ? text : "";
  }

  function validDateValue(value) {
    const text = String(value || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return "";
    const [year, month, day] = text.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
      year < 2000 ||
      year > 2100 ||
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) return "";
    return text;
  }

  function validateStartDatePreferences(preferences = {}) {
    if (preferences.start_availability_type === "specific_date" && !preferences.earliest_start_date) {
      return "Add your earliest available start date, or choose a different availability type.";
    }
    if (String(preferences.start_date_notes || "").length > MAX_START_DATE_NOTES_CHARS) {
      return `Start date notes must be ${MAX_START_DATE_NOTES_CHARS} characters or fewer.`;
    }
    return "";
  }

  function startDateValidationControl(preferences = {}, root = document) {
    if (preferences.start_availability_type === "specific_date" && !preferences.earliest_start_date) {
      return root.querySelector("[data-earliest-start-date]");
    }
    if (String(preferences.start_date_notes || "").length > MAX_START_DATE_NOTES_CHARS) {
      return root.querySelector('[data-job-pref-field="start_date_notes"]');
    }
    return null;
  }

  function profileSettingsFromJobPreferences(preferences = {}) {
    const normalized = normalizeClientStartDatePreferences(preferences);
    return {
      start_availability_type: normalized.start_availability_type,
      earliest_start_date: normalized.earliest_start_date,
      preferred_start_window: normalized.preferred_start_window,
      graduation_or_course_end_date: normalized.graduation_or_course_end_date,
      start_date_notes: normalized.start_date_notes
    };
  }

  function startDatePreferenceSummary(preferences = {}) {
    const type = START_AVAILABILITY_LABELS[preferences.start_availability_type] || "";
    const windowLabel = START_WINDOW_LABELS[preferences.preferred_start_window] || "";
    const parts = [];
    if (type) parts.push(type);
    if (preferences.earliest_start_date) parts.push(`from ${preferences.earliest_start_date}`);
    if (preferences.graduation_or_course_end_date) parts.push(`course ends ${preferences.graduation_or_course_end_date}`);
    if (windowLabel) parts.push(windowLabel);
    if (preferences.start_date_notes) parts.push(preferences.start_date_notes.slice(0, 90));
    return parts.join(" · ");
  }

  function arrayValue(value) {
    return Array.isArray(value) ? value : textareaToArray(value);
  }

  function profileCompletenessLabel(profile) {
    const score = [
      profile.education_level,
      profile.degree_subject,
      profile.skills?.length,
      profile.experience_summary?.length,
      profile.project_experience?.length || profile.commercial_experience?.length
    ].filter(Boolean).length;
    if (score >= 4) return "high";
    if (score >= 2) return "medium";
    return "low";
  }

  function preferencesCompletenessLabel(preferences = {}) {
    const score = [
      preferences.target_roles?.length,
      preferences.target_industries?.length,
      preferences.target_locations?.length,
      preferences.work_authorisation_summary,
      preferences.start_availability_type,
      preferences.preferred_start_window,
      Object.values(preferences.role_preferences || {}).some(Boolean),
      Object.values(preferences.preferred_work_style || {}).some(Boolean)
    ].filter(Boolean).length;
    if (score >= 3) return "complete";
    if (score >= 1) return "partial";
    return "missing";
  }

  function profileStatusLabel(facts = {}, preferences = {}) {
    if (profileCompletenessLabel(facts) === "low") return "incomplete";
    if (preferencesCompletenessLabel(preferences) === "missing") return "needs_preferences";
    return "complete";
  }

  function arrayToTextarea(value, field) {
    const values = Array.isArray(value) ? value : textareaToArray(value);
    return values.join(field?.tagName === "TEXTAREA" ? "\n" : ", ");
  }

  function textareaToArray(value) {
    return Array.from(new Set(String(value || "")
      .split(/[\n,;]/)
      .map((item) => item.replace(/^[•\-–—*]\s*/, "").trim())
      .filter((item) => item && isMeaningfulReviewArrayItem(item))))
      .slice(0, 20);
  }

  function isMeaningfulReviewArrayItem(item) {
    if (item.length === 1) return ["R", "C"].includes(item.toUpperCase());
    if (/^[^\w]+$/.test(item)) return false;
    if (/[A-Za-z0-9+/=_-]{80,}/.test(item.replace(/\s/g, ""))) return false;
    return true;
  }

  function renderJobFitProfileStatus(message, isError = false) {
    const status = document.getElementById("jobFitProfileStatus");
    if (!status) return;
    status.textContent = message;
    status.setAttribute("role", isError ? "alert" : "status");
    status.setAttribute("aria-live", isError ? "assertive" : "polite");
    status.classList.toggle("error", Boolean(isError));
    status.classList.toggle("success", !isError);
  }

  function clearLocalCvDraft() {
    localStorage.removeItem(STORAGE_KEYS.localCvDraft);
    notifyLocalProfileContextChanged();
  }

  function clearSelectedCvFile() {
    const fileField = document.getElementById("cvUploadFile");
    if (fileField) fileField.value = "";
    renderCvUploadState(null);
  }

  function currentSiteUserId() {
    try {
      return window.RoleSiftAuth?.getSession?.()?.user?.id || "";
    } catch {
      return "";
    }
  }

  function writeSavedJobFitProfileForCurrentUser(profile) {
    if (!profile?.profile_json) return;
    localStorage.setItem(STORAGE_KEYS.jobFitProfile, JSON.stringify({
      user_id: currentSiteUserId(),
      profile_json: profile.profile_json,
      updated_at: profile.updated_at || new Date().toISOString()
    }));
    notifyLocalProfileContextChanged();
  }

  function notifyLocalProfileContextChanged() {
    try {
      window.dispatchEvent(new CustomEvent("rolesift-local-profile-context-updated"));
    } catch {
      // Extension sync also polls, so event delivery is only a convenience.
    }
  }

  function renderCvReplacementUi(state) {
    const hasSavedProfile = Boolean(state.hasSavedJobFitProfile);
    const title = document.querySelector("[data-cv-step-title]");
    const description = document.querySelector("[data-cv-step-description]");
    const currentPanel = document.querySelector("[data-current-cv-panel]");
    const currentCopy = document.querySelector("[data-current-cv-copy]");
    const warning = document.querySelector("[data-cv-replace-warning]");
    const saveButtons = document.querySelectorAll("[data-save-job-fit-profile]");
    if (title) title.textContent = "CV"; // targets the <span>, icon in parent h1 is preserved
    if (description) {
      description.textContent = hasSavedProfile
        ? "Upload or paste a new CV, review the extracted details, then save to replace the profile used for future scans. Previous scan results will not be automatically recalculated."
        : "Upload a readable CV file first. If that is not an option, you can choose to paste CV text instead.";
    }
    if (currentPanel) currentPanel.hidden = false;
    const pill = document.querySelector("[data-cv-status-pill]");
    const cardHeading = document.querySelector("[data-cv-card-heading]");
    if (pill) {
      pill.textContent = hasSavedProfile ? "CV profile added" : "Profile Not Added";
      pill.className = hasSavedProfile ? "status-pill success" : "status-pill error";
    }
    if (cardHeading) {
      cardHeading.textContent = hasSavedProfile ? "Current CV profile is active" : "No existing CV profile";
    }
    if (currentCopy) {
      currentCopy.textContent = "Future scans use your saved structured profile.";
    }
    const loadedNote = document.querySelector("[data-cv-loaded-note]");
    if (loadedNote) {
      if (hasSavedProfile) {
        loadedNote.hidden = false;
        loadedNote.textContent = state.savedJobFitProfileUpdatedAt
          ? `Loaded saved profile. CV text is not stored here. Last updated ${formatDateTime(state.savedJobFitProfileUpdatedAt)}.`
          : "Loaded saved profile. CV text is not stored here.";
      } else {
        loadedNote.hidden = true;
      }
    }
    if (warning) warning.hidden = !hasSavedProfile;
    saveButtons.forEach((button) => {
      button.textContent = hasSavedProfile ? "Replace CV profile" : "Finish profile setup";
    });
  }

  function renderSetupStep(state) {
    if (state.step === 4) {
      state.cvFacts = state.cvFacts || collectJobFitProfileReview();
      state.jobPreferences = collectJobPreferences();
      state.jobFitProfile = buildCombinedJobFitProfile(state.cvFacts, state.jobPreferences);
      renderCombinedProfileSummary(state.jobFitProfile);
    }
    renderCvReplacementUi(state);
    document.querySelectorAll("[data-setup-step]").forEach((panel) => {
      panel.hidden = Number(panel.dataset.setupStep) !== state.step;
    });
    document.querySelectorAll("[data-step-indicator]").forEach((indicator) => {
      const step = Number(indicator.dataset.stepIndicator);
      const isComplete = step === state.total;
      const locked = isComplete && !state.profileSaved;
      indicator.classList.toggle("active", step === state.step);
      indicator.classList.toggle("complete", step < state.step);
      indicator.classList.toggle("locked", locked);
      indicator.setAttribute("aria-disabled", locked ? "true" : "false");
      if (step === state.step) {
        indicator.setAttribute("aria-current", "step");
      } else {
        indicator.removeAttribute("aria-current");
      }
    });
    placeSetupStatusInActiveStep(state.step);
    SetupNavigation.focusActiveStep(document.querySelector(`[data-setup-step="${state.step}"]`));
  }

  function placeSetupStatusInActiveStep(step) {
    const status = document.getElementById("setupSaveStatus");
    const panel = document.querySelector(`[data-setup-step="${step}"]`);
    if (!status || !panel || status.parentElement === panel) return;
    const actions = panel.querySelector(":scope > .setup-actions");
    panel.insertBefore(status, actions || null);
  }

  function renderCombinedProfileSummary(profile = {}) {
    const target = document.getElementById("combinedProfileSummary");
    if (!target) return;
    const prefs = jobPreferencesFromProfile(profile);
    const facts = cvFactsFromProfile(profile);
    const rows = [
      ["CV facts", `${profileCompletenessLabel(facts)} completeness`],
      ["Skills", facts.skills.length ? `${facts.skills.length} saved` : "No skills saved yet"],
      ["Experience", facts.experience_summary.length ? `${facts.experience_summary.length} evidence points` : "No experience evidence saved yet"],
      ["Target roles", prefs.target_roles.length ? prefs.target_roles.join(", ") : "Not added"],
      ["Target locations", prefs.target_locations.length ? prefs.target_locations.join(", ") : "Not added"],
      ["Start date", startDatePreferenceSummary(prefs) || "Not added"],
      ["Preferences", preferencesCompletenessLabel(prefs)]
    ];
    target.innerHTML = rows
      .map(([label, value]) => `<div><span>${escapeHtml(label)}</span><b>${escapeHtml(value)}</b></div>`)
      .join("");
  }

  function renderSetupStatus(message, isError = false) {
    const status = document.getElementById("setupSaveStatus");
    if (!status) return;
    status.textContent = message || "";
    status.hidden = !message;
    status.setAttribute("role", isError ? "alert" : "status");
    status.setAttribute("aria-live", isError ? "assertive" : "polite");
    status.classList.toggle("error", Boolean(isError));
    status.classList.toggle("success", Boolean(message && !isError));
  }

  function showSetupFieldError(control, message) {
    renderSetupStatus(message, true);
    markSetupFieldError(control, "setupSaveStatus");
  }

  function markSetupFieldError(control, statusId) {
    if (!control) return;
    const describedBy = new Set(String(control.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean));
    describedBy.add(statusId);
    control.setAttribute("aria-describedby", [...describedBy].join(" "));
    control.setAttribute("aria-invalid", "true");
    control.focus({ preventScroll: true });
  }

  function clearSetupFieldError(control) {
    if (!control) return;
    const statusIds = new Set(["setupSaveStatus", "jobFitProfileStatus"]);
    const describedBy = String(control.getAttribute("aria-describedby") || "")
      .split(/\s+/)
      .filter((id) => id && !statusIds.has(id));
    if (describedBy.length) control.setAttribute("aria-describedby", describedBy.join(" "));
    else control.removeAttribute("aria-describedby");
    control.removeAttribute("aria-invalid");
  }

  function initProfileInfoForm(user) {
    const nameInput = document.getElementById("profileFullName");
    const emailInput = document.getElementById("profileEmail");
    if (nameInput && user) nameInput.value = user.user_metadata?.full_name || user.user_metadata?.name || "";
    if (emailInput && user) emailInput.value = user.email || "";
  }

  async function initAccountSettings() {
    const form = document.getElementById("accountSettingsForm");
    if (!form) return;
    renderSettingsLoadingSkeletons();
    initStartDatePreferenceControls(form);

    const token = window.RoleSiftAuth ? await window.RoleSiftAuth.getAccessToken() : "";
    const user = window.RoleSiftAuth ? await window.RoleSiftAuth.getUser() : null;
    const account = token ? await fetchAccountStatus(token) : null;
    const profileSettings = token ? await fetchProfileSettings(token) : null;
    const jobFitProfile = token ? await fetchJobFitProfile(token) : null;
    initProfileInfoForm(user);
    if (profileSettings?.ok) {
      fillSettingsForm(profileSettings.settings || {});
      renderSettingsStatus(profileSettings.settings?.updated_at
        ? `Loaded saved settings. Last updated ${formatDateTime(profileSettings.settings.updated_at)}.`
        : "Loaded saved settings.");
    } else {
      renderSettingsStatus(profileSettings?.message || "Log in to load saved settings.", true);
    }
    renderSettingsAccountState(user, account);
    renderSettingsCvProfileState(user, jobFitProfile);
    if (user && account?.ok) renderDashboardSidebarAccountFromAccount(user, account);

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      renderSettingsStatus("Saving settings...");

      // Save profile info (name, email, password) alongside preferences
      const profileStatus = document.getElementById("profileInfoStatus");
      const fullName = document.getElementById("profileFullName")?.value.trim() || "";
      const emailVal = document.getElementById("profileEmail")?.value.trim() || "";
      const currentPassword = document.getElementById("profileCurrentPassword")?.value || "";
      const newPw = document.getElementById("profileNewPassword")?.value || "";
      if (newPw && newPw.length < 8) {
        renderSettingsStatus("New password must be at least 8 characters.", true);
        return;
      }
      if ((newPw || emailVal !== (user?.email || "")) && !currentPassword) {
        renderSettingsStatus("Enter your current password to change your email or password.", true);
        return;
      }
      if (window.RoleSiftAuth?.updateUserProfile && token) {
        try {
          await window.RoleSiftAuth.updateUserProfile({
            accessToken: token,
            fullName,
            email: emailVal !== (user?.email || "") ? emailVal : undefined,
            currentPassword: currentPassword || undefined,
            newPassword: newPw || undefined,
          });
          if (profileStatus) { profileStatus.textContent = ""; }
          if (newPw || emailVal !== (user?.email || "")) {
            document.getElementById("profileCurrentPassword").value = "";
            document.getElementById("profileNewPassword").value = "";
          }
        } catch (err) {
          renderSettingsStatus((err.message || "Profile save failed."), true);
          return;
        }
      }

      const payload = collectFields("[data-settings-field]");
      const validationMessage = validateStartDatePreferences(payload);
      if (validationMessage) {
        renderSettingsStatus(validationMessage, true);
        return;
      }
      const saved = await saveProfileSettings(token, payload);
      if (saved?.ok) {
        fillSettingsForm(saved.settings || {});
        renderSettingsStatus("Settings saved.");
        return;
      }
      renderSettingsStatus(saved?.message || "Save failed. Check your session and backend configuration.", true);
    });
  }

  function fillSettingsForm(data) {
    document.querySelectorAll("[data-settings-field]").forEach((field) => {
      field.value = Object.prototype.hasOwnProperty.call(data, field.dataset.settingsField)
        ? data[field.dataset.settingsField] ?? ""
        : "";
    });
    updateStartDateConditionalFields(document);
  }

  function collectFields(selector) {
    const payload = {};
    document.querySelectorAll(selector).forEach((field) => {
      payload[field.dataset.profileField || field.dataset.settingsField] = field.value.trim();
    });
    return payload;
  }

  function initPrivacyControls() {
    const exportButton = document.getElementById("exportDataButton");
    const deleteScanButton = document.getElementById("deleteScanHistoryButton");
    const deleteProfileButton = document.getElementById("deleteProfileDataButton");
    const deleteJobFitProfileButton = document.getElementById("deleteJobFitProfileButton");
    const deleteAccountButton = document.getElementById("deleteAccountButton");
    if (!exportButton && !deleteScanButton && !deleteProfileButton && !deleteJobFitProfileButton && !deleteAccountButton) return;

    exportButton?.addEventListener("click", async () => {
      const token = window.RoleSiftAuth ? await window.RoleSiftAuth.getAccessToken() : "";
      renderPrivacyStatus("Preparing your export...");
      const result = await requestPrivacyControl(token, "/api/export-data", "GET");
      if (!result?.ok) {
        renderPrivacyStatus(result?.message || "Could not export data.", true);
        return;
      }
      downloadJson(result.export, exportFileName(result.export?.exported_at));
      renderPrivacyStatus("Export downloaded. Keep it somewhere private.");
    });

    deleteScanButton?.addEventListener("click", async () => {
      const confirmed = window.confirm("Delete your RoleSift scan history? This removes saved scan results, historical scan rows, and usage events where deletion is allowed. This cannot be undone.");
      if (!confirmed) return;
      const token = window.RoleSiftAuth ? await window.RoleSiftAuth.getAccessToken() : "";
      renderPrivacyStatus("Deleting scan history...");
      const result = await requestPrivacyControl(token, "/api/delete-scan-history", "DELETE");
      if (!result?.ok) {
        renderPrivacyStatus(result?.message || "Could not delete scan history.", true);
        return;
      }
      renderPrivacyStatus(`Scan history deleted. Removed ${privacyDeletedCount(result.deleted)} rows where permitted.`);
    });

    deleteProfileButton?.addEventListener("click", async () => {
      const confirmed = window.confirm("Delete your RoleSift profile preferences, CV records, and consent records? Your account, current plan, and Stripe subscription record are preserved. This cannot be undone.");
      if (!confirmed) return;
      const token = window.RoleSiftAuth ? await window.RoleSiftAuth.getAccessToken() : "";
      renderPrivacyStatus("Deleting profile data...");
      const result = await requestPrivacyControl(token, "/api/delete-profile-data", "DELETE");
      if (!result?.ok) {
        renderPrivacyStatus(result?.message || "Could not delete profile data.", true);
        return;
      }
      fillSettingsForm({});
      localStorage.removeItem(STORAGE_KEYS.jobFitProfile);
      localStorage.removeItem(STORAGE_KEYS.localCvDraft);
      notifyLocalProfileContextChanged();
      renderSettingsCvProfileState(window.RoleSiftAuth ? await window.RoleSiftAuth.getUser() : null, { ok: true, profile: null });
      renderPrivacyStatus(`Profile data deleted. Removed or cleared ${privacyDeletedCount(result.deleted)} rows/records where permitted.`);
      renderSettingsStatus("Profile preferences cleared.");
    });

    deleteJobFitProfileButton?.addEventListener("click", async () => {
      const confirmed = window.confirm("Delete your saved structured job-fit profile? This removes it from future scans but does not delete feedback, aggregate validation metrics, account data, scans, or subscription records. This cannot be undone.");
      if (!confirmed) return;
      const token = window.RoleSiftAuth ? await window.RoleSiftAuth.getAccessToken() : "";
      renderPrivacyStatus("Deleting saved job-fit profile...");
      const result = await requestPrivacyControl(token, "/api/job-fit-profile", "DELETE");
      if (!result?.ok) {
        renderPrivacyStatus(result?.message || "Could not delete saved job-fit profile.", true);
        return;
      }
      localStorage.removeItem(STORAGE_KEYS.jobFitProfile);
      notifyLocalProfileContextChanged();
      renderSettingsCvProfileState(window.RoleSiftAuth ? await window.RoleSiftAuth.getUser() : null, { ok: true, profile: null });
      renderPrivacyStatus("Saved job-fit profile deleted.");
    });

    deleteAccountButton?.addEventListener("click", async () => {
      const currentPassword = document.getElementById("deleteAccountCurrentPassword")?.value || "";
      if (!currentPassword) {
        renderPrivacyStatus("Enter your current password before deleting your account.", true);
        return;
      }
      const confirmation = window.prompt("This permanently deletes your RoleSift account. Type DELETE to continue.");
      if (confirmation !== "DELETE") {
        renderPrivacyStatus("Account deletion cancelled. Type DELETE exactly to confirm.", true);
        return;
      }
      const token = window.RoleSiftAuth ? await window.RoleSiftAuth.getAccessToken() : "";
      renderPrivacyStatus("Closing billing and deleting your account...");
      const result = await requestPrivacyControl(token, "/api/delete-account", "DELETE", {
        confirmation,
        current_password: currentPassword
      });
      if (result?.deletion && result.deletion.completed !== true) {
        const passwordInput = document.getElementById("deleteAccountCurrentPassword");
        if (passwordInput) passwordInput.value = "";
        deleteAccountButton.disabled = true;
        deleteAccountButton.textContent = result.deletion.manual_review_required
          ? "Deletion awaiting support review"
          : "Deletion request accepted";
        renderPrivacyStatus(result.message || "Your deletion request was accepted and is pending completion.");
        return;
      }
      if (!result?.ok) {
        renderPrivacyStatus(result?.message || "Could not delete your account.", true);
        return;
      }
      window.RoleSiftAuth?.clearSession?.();
      clearSiteUserBoundLocalData();
      window.location.href = "/site/index.html?account=deleted";
    });
  }

  function initBillingPortalButton() {
    document.querySelectorAll("[data-manage-billing]").forEach((button) => {
      if (button.dataset.billingHandlerBound === "true") return;
      button.dataset.billingHandlerBound = "true";
      button.addEventListener("click", async () => {
      if (!window.RoleSiftAuth) {
        renderBillingPortalStatus(authHelperMissingMessage(), true);
        return;
      }
      const token = await window.RoleSiftAuth.getAccessToken();
      if (!token) {
        const routes = getNavRoutes();
        const from = `${window.location.pathname}${window.location.search}${window.location.hash}` || routes.settings;
        window.location.href = `${routes.login}?from=${encodeURIComponent(from)}`;
        return;
      }

      const originalText = button.textContent;
      try {
        button.disabled = true;
        button.textContent = "Opening billing...";
        renderBillingPortalStatus("Opening Stripe billing...");
        const response = await fetch("/api/create-billing-portal-session", {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${token}`,
            "Content-Type": "application/json"
          },
          body: "{}"
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.url) {
          throw new Error(data.message || "Could not open billing.");
        }
        window.location.href = data.url;
      } catch (error) {
        renderBillingPortalStatus(error.message || "Could not open billing.", true);
        button.disabled = false;
        button.textContent = originalText;
      }
      });
    });
  }

  function renderBillingPortalStatus(message, isError = false) {
    const status = document.getElementById("billingPortalStatus");
    if (!status) return;
    status.textContent = message || "";
    status.classList.toggle("error", Boolean(isError));
    status.classList.toggle("success", Boolean(message && !isError));
  }

  function renderPrivacyStatus(message, isError = false) {
    const status = document.getElementById("privacyControlStatus");
    if (!status) return;
    status.textContent = message;
    status.classList.toggle("error", Boolean(isError));
    status.classList.toggle("success", !isError);
  }

  function downloadJson(data, fileName) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function exportFileName(exportedAt) {
    const date = exportedAt ? new Date(exportedAt) : new Date();
    const stamp = Number.isNaN(date.getTime()) ? "today" : date.toISOString().slice(0, 10);
    return `rolesift-data-export-${stamp}.json`;
  }

  function privacyDeletedCount(deleted = {}) {
    return Object.values(deleted).reduce((sum, value) => {
      const number = Number(value);
      return Number.isFinite(number) ? sum + number : sum;
    }, 0);
  }

  function renderSettingsAccountState(user, account) {
    const target = document.getElementById("settingsAccountState");
    if (!target) return;
    target.removeAttribute("role");
    target.removeAttribute("aria-live");
    target.removeAttribute("aria-busy");
    if (!user) {
      target.innerHTML = `
        <article><span>Not signed in</span><small>Log in to view account and credit state.</small></article>
      `;
      return;
    }
    target.innerHTML = `
      <article title="${escapeHtml(user.email || "Signed in")}"><span>${escapeHtml(user.email || "Signed in")}</span><small>Signed-in account</small></article>
      <article><span>${escapeHtml(billingAwarePlanName(account))}</span><small>Current plan</small></article>
      <article><span>${dashboardCreditsLabel(account)}</span><small>${accountCreditWindowLabel(account)} ${account?.scanQuota ? "scans" : "credits"}</small></article>
      <article><span>${escapeHtml(deepScanStatusLabel(account))}</span><small>Application Strategy allowance</small></article>
      <article><span>${escapeHtml(emailConfirmationLabel(account))}</span><small>Email confirmation</small></article>
      <article><span>${escapeHtml(subscriptionStatusPresentation(account?.subscription_status, account).label)}</span><small>Subscription status</small></article>
    `;
  }

  function renderSettingsCvProfileState(user, result) {
    const target = document.getElementById("settingsCvProfileState");
    if (!target) return;
    const routes = getNavRoutes();
    if (!user) {
      target.innerHTML = `
        <div>
          <span class="eyebrow">CV used for scans</span>
          <h2>Log in to manage your CV</h2>
          <p>Your CV profile status appears here after you sign in.</p>
        </div>
        <a class="button secondary light" href="${routes.login}">Log in</a>
      `;
      return;
    }
    const profile = result?.ok ? result.profile : null;
    const hasProfile = Boolean(profile?.profile_json);
    const status = hasProfile ? "CV profile added" : "No CV profile saved";
    const title = hasProfile ? "Future scans use your saved CV profile" : "Add a CV profile before deeper scans";
    const copy = hasProfile
      ? `${profile.updated_at ? `Last updated ${formatDateTime(profile.updated_at)}. ` : ""}Update it when your CV changes. Previous scan results will not be automatically recalculated.`
      : "Upload or paste your CV to create the structured profile RoleSift uses for Profile Match and Application Strategy scans.";
    const action = hasProfile ? "Update CV" : "Add CV";
    target.innerHTML = `
      <div>
        <span class="status-pill ${hasProfile ? "success" : ""}">${escapeHtml(status)}</span>
        <h2>${escapeHtml(title)}</h2>
        <p>${escapeHtml(copy)}</p>
      </div>
      <a class="button ${hasProfile ? "secondary light" : "primary dark"}" href="${routes.setup}?updateCv=1">${escapeHtml(action)}</a>
    `;
  }

  function renderSettingsStatus(message, isError = false) {
    const status = document.getElementById("settingsSaveStatus");
    if (!status) return;
    status.textContent = message;
    status.classList.toggle("error", Boolean(isError));
    status.classList.toggle("success", !isError);
  }

  async function handleSupabaseAuth(action, successMessage) {
    const status = document.getElementById("loginStatus");
    if (!window.RoleSiftAuth) {
      if (status) status.textContent = "Auth helper did not load. Start the API-capable local server.";
      return;
    }
    try {
      setAuthLoading(true, action);
      if (status) status.textContent = action === "signup" ? "Creating account..." : "Checking account...";
      const result = await successMessage();
      const authenticated = Boolean(result?.access_token || window.RoleSiftAuth.getSession()?.access_token);
      if (status) status.textContent = authSuccessMessage(action, result);
      if (!authenticated) return;
      if (await completeExtensionAuthIfRequested(status)) return;
      const params = new URLSearchParams(window.location.search);
      window.location.href = safeLocalRedirect(params.get("from")) || "dashboard.html";
    } catch (error) {
      if (status) status.textContent = error.message || "Authentication failed.";
    } finally {
      setAuthLoading(false, action);
    }
  }

  async function getSiteUser() {
    if (!window.RoleSiftAuth) return readJson(STORAGE_KEYS.session, null);
    const user = await window.RoleSiftAuth.getUser();
    return user ? { email: user.email || "student", role: "student", id: user.id } : null;
  }

  async function renderUserDashboard(options = {}) {
    const dashboard = document.getElementById("userDashboard");
    if (!dashboard) return;
    const routes = getNavRoutes();
    const notice = options.notice || null;
    renderDashboardLoadingSkeleton(dashboard, "Loading your dashboard.", {
      metricCount: 16,
      panelCount: 8,
      widePanels: [0, 7]
    });

    const session = await getSiteUser();
    if (!session) {
      dashboard.innerHTML = `
        <section class="auth-wall">
          <span class="eyebrow">Protected account area</span>
          <h1>Log in to view your job-search dashboard.</h1>
          <p>Dashboard, account, and scan pages require a Supabase session before sensitive job or CV data can be used.</p>
          ${dashboardNoticeMarkup(notice)}
          <div class="hero-actions">
            <a class="button primary dark" href="${routes.login}">Go to login</a>
          </div>
        </section>
      `;
      return;
    }

    const token = window.RoleSiftAuth ? await window.RoleSiftAuth.getAccessToken() : "";
    if (!token) {
      dashboard.innerHTML = `
        <section class="auth-wall">
          <span class="eyebrow">Dashboard unavailable</span>
          <h1>No active Supabase user session is loaded.</h1>
          <p>The student dashboard now reads real authenticated data from RoleSift APIs. Use a normal Supabase login to view usage, plan, credits, and scan history.</p>
          <div class="hero-actions">
            <a class="button primary dark" href="${routes.login}">Log in as a user</a>
            <a class="button secondary light" href="${routes.contact}">Contact support</a>
          </div>
        </section>
      `;
      return;
    }

    const [summary, applicationsPayload] = await Promise.all([
      fetchDashboardSummary(token),
      fetchApplications(token, { limit: 5 }).catch(() => null)
    ]);
    if (!summary?.ok) {
      dashboard.innerHTML = `
        <section class="auth-wall">
          <span class="eyebrow">Dashboard data unavailable</span>
          <h1>RoleSift could not load your real dashboard data.</h1>
          <p>${escapeHtml(summary?.message || "Refresh the page, log in again, or check that the RoleSift API server is running.")}</p>
          <div class="hero-actions">
            <a class="button primary dark" href="${routes.login}">Log in again</a>
            <a class="button secondary light" href="${routes.preview}">Open preview</a>
          </div>
        </section>
      `;
      return;
    }

    const account = summary.account || {};
    const metrics = summary.metrics || {};
    const planName = billingAwarePlanName(account);
    const displayName = summary.user?.display_name || "student";
    const creditWindow = dashboardCreditWindowLabel(account).toLowerCase();
    const allowedScans = formatAllowedScanTypes(account.allowed_scan_types);
    const deepStatus = dashboardDeepScanStatus(account);
    const recentScores = (summary.recent_scans || [])
      .map((scan) => Number(scan.overall_score))
      .filter((score) => Number.isFinite(score));
    const averageRecentScore = recentScores.length
      ? Math.round(recentScores.reduce((sum, score) => sum + score, 0) / recentScores.length)
      : null;
    const recentApplications = Array.isArray(applicationsPayload?.applications) ? applicationsPayload.applications : [];
    renderDashboardSidebarAccountFromAccount(session, account);
    dashboard.innerHTML = `
      <section class="dashboard-head">
        <div>
          <h1 class="dashboard-head-title-with-icon"><span class="dashboard-head-title-icon">${withTitleIconGradient(SIDEBAR_ICONS.dashboard, "ig-db")}</span>Welcome back, ${escapeHtml(displayName)}</h1>
          <p>Track recent scans, credits, and the next jobs worth your application time.</p>
        </div>
        <div class="dashboard-head-actions" aria-label="Dashboard actions">
          ${chromeInstallCtaMarkup("button primary blue", "chrome_extension_install_clicked_dashboard_header", "Add to Chrome")}
          <a class="button primary purple" href="${routes.setup}">${profileSetupButtonLabel(summary.job_fit_profile)}</a>
          <a class="button secondary light" href="${routes.settings}">Settings</a>
          <p id="dashboardLogoutStatus" class="dashboard-logout-status" role="status" aria-live="polite" data-logout-status hidden></p>
        </div>
      </section>

      ${renderBetaAccessNotice(account)}

      <section class="metric-grid dashboard-overview-stats">
        ${dashboardMetric(dashboardCreditsLabel(account), `${creditWindow} ${account?.scanQuota ? "scans" : "credits"}`)}
        ${dashboardMetric(metrics.total_scans ?? 0, "Jobs scanned")}
        ${dashboardMetric(averageRecentScore === null ? "--" : `${averageRecentScore}`, "Average recent score")}
        ${dashboardMetric(metrics.applications_prioritised ?? 0, "Roles worth tailoring")}
      </section>

      <article class="dashboard-card wide" style="margin-bottom:16px">
        <h2><span class="dashboard-card-icon">${SIDEBAR_ICONS.profile}</span>Brief summary</h2>
        <div class="dashboard-brief-summary-grid">
          <div class="dashboard-brief-summary-section">
            <h3>Profile snapshot</h3>
            ${renderProfilePreferences(summary.profile || {})}
          </div>
          <div class="dashboard-brief-summary-section">
            <h3>RoleTips</h3>
            ${renderSuggestedActions(summary.suggested_next_actions || [])}
          </div>
          <div class="dashboard-brief-summary-section">
            <h3>Recurring blockers</h3>
            ${renderRiskFlags(summary.common_risk_flags || [])}
          </div>
        </div>
      </article>

      <section class="dashboard-grid">
        <article class="dashboard-card wide">
          <div class="dashboard-card-header">
            <h2><span class="dashboard-card-icon">${SIDEBAR_ICONS.history}</span>Recent scans</h2>
            <a class="button secondary light" href="${routes.scanHistory}">View all scans</a>
          </div>
          ${renderRecentScans(summary.recent_scans || [], summary.history_available)}
        </article>
        <article class="dashboard-card">
          <div class="dashboard-card-header">
            <h2><span class="dashboard-card-icon"><svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="3" width="10" height="11" rx="1.5"/><rect x="5" y="1" width="5" height="3.5" rx="1"/><line x1="5" y1="7.5" x2="10" y2="7.5"/><line x1="5" y1="10" x2="10" y2="10"/></svg></span>Scan type breakdown</h2>
          </div>
          ${renderScanBreakdown(summary.scan_type_breakdown)}
        </article>
        <article class="dashboard-card wide">
          <div class="dashboard-card-header">
            <h2><span class="dashboard-card-icon">${SIDEBAR_ICONS.applications}</span>Recent applications</h2>
            <div class="dashboard-card-actions">
              <a class="button secondary light" href="${routes.applications}">Open Applications</a>
            </div>
          </div>
          ${renderDashboardRecentApplications(recentApplications, routes)}
        </article>
        <article class="dashboard-card">
          <div class="dashboard-card-header">
            <h2><span class="dashboard-card-icon"><svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="3" width="10" height="11" rx="1.5"/><line x1="5" y1="2" x2="5" y2="4.5"/><line x1="10" y1="2" x2="10" y2="4.5"/><line x1="2.5" y1="6" x2="12.5" y2="6"/></svg></span>Upcoming deadlines</h2>
            <div class="dashboard-card-actions">
              <a class="button secondary light" href="${routes.applications}">View all</a>
            </div>
          </div>
          ${renderDashboardUpcomingDeadlines(recentApplications)}
        </article>
        ${rolePathUiEnabled() ? `<article class="dashboard-card wide">
          <div class="dashboard-card-header">
            <h2><span class="dashboard-card-icon">${SIDEBAR_ICONS.playbook}</span>RolePath</h2>
            <div class="dashboard-card-actions">
              <a class="button secondary light" href="${routes.playbook || "/site/playbook.html"}">Open RolePath</a>
            </div>
          </div>
          ${renderDashboardRolePathTable(summary.recent_scans || [], recentApplications, summary.playbook_progress || {})}
        </article>` : ""}
        <article class="dashboard-card">
          <div class="dashboard-card-header">
            <h2><span class="dashboard-card-icon">${SIDEBAR_ICONS.pricing}</span>Plan and credits</h2>
            <a class="button secondary light" href="${routes.plans}">View plans</a>
          </div>
          <div class="stack-list">
            <div><span>Plan</span><b>${escapeHtml(planName)}</b></div>
            <div><span>${account?.scanQuota ? "Scans" : "Credits"}</span><b>${escapeHtml(dashboardCreditsLabel(account))}</b></div>
            <div><span>Included scans</span><b>${escapeHtml(allowedScans)}</b></div>
            <div><span>Application Strategy</span><b>${escapeHtml(deepStatus)}</b></div>
            ${account.beta_status ? `<div><span>Early access</span><b>${escapeHtml(betaTrialStatusLabel(account))}</b></div>` : ""}
            ${account.beta_active ? `<div><span>Application Strategy</span><b>${escapeHtml(applicationStrategyUsageLabel(account))}</b></div>` : ""}
            <div><span>Subscription</span><b>${renderSubscriptionPill(account.subscription_status || "none", account)}</b></div>
          </div>
        </article>
      </section>
    `;
    initLogoutButtons(dashboard);
  }

  function renderDashboardUpcomingDeadlines(applications = []) {
    const now = Date.now();
    const upcoming = (applications || [])
      .filter((app) => app?.deadline)
      .map((app) => ({ app, ts: Date.parse(app.deadline) }))
      .filter((entry) => Number.isFinite(entry.ts) && entry.ts >= now - 24 * 60 * 60 * 1000)
      .sort((a, b) => a.ts - b.ts)
      .slice(0, 5);
    if (!upcoming.length) {
      return `
        <div class="empty-state">
          <strong>No upcoming deadlines.</strong>
          <p>Add a deadline to an application to see it counted down here.</p>
        </div>
      `;
    }
    const dayMs = 24 * 60 * 60 * 1000;
    return `
      <div class="stack-list dashboard-deadlines-list">
        ${upcoming.map(({ app, ts }) => {
          const daysLeft = Math.max(0, Math.ceil((ts - now) / dayMs));
          const tone = daysLeft <= 3 ? "danger" : daysLeft <= 7 ? "warn" : "ok";
          const dueLabel = daysLeft === 0 ? "Due today" : daysLeft === 1 ? "Due tomorrow" : `${daysLeft} days left`;
          return `
            <div class="dashboard-deadline-row">
              <span class="dashboard-deadline-meta">
                <b>${escapeHtml(app.job_title || "Untitled role")}</b>
                <span>${escapeHtml(app.company || "Unknown company")} · ${escapeHtml(formatDate(app.deadline))}</span>
              </span>
              <span class="dashboard-deadline-chip tone-${tone}">${escapeHtml(dueLabel)}</span>
            </div>
          `;
        }).join("")}
      </div>
    `;
  }

  function renderDashboardRolePathTable(scans = [], applications = [], progressMap = {}) {
    if (!Array.isArray(scans) || !scans.length) {
      return `
        <div class="empty-state">
          <strong>No RolePaths yet.</strong>
          <p>Save a scan or add an application to start a RolePath for that role.</p>
        </div>
      `;
    }
    const appByScanId = Object.fromEntries((applications || [])
      .filter((app) => app?.scan_result_id)
      .map((app) => [app.scan_result_id, app]));
    const rows = scans.slice(0, 5).map((scan) => {
      const company = scan.company || "Unknown company";
      const title = getDisplayJobTitle(scan) || "Untitled role";
      const sourcePill = `<span class="playbook-source-pill is-scan">Scan</span>`;
      const recommendation = scan.recommended_action || scan.recommendation || scan.verdict || "";
      const statusLabel = recommendation ? recommendationLabel(recommendation) : "—";
      const recTone = recommendation ? verdictTone(recommendation) : "";
      const statusPill = `<span class="scan-history-recommendation-pill ${recTone ? `tone-${recTone}` : ""}">${escapeHtml(statusLabel)}</span>`;
      const score = scan.overall_score ?? scan.score ?? null;
      const rawScore = Number.isFinite(Number(score)) ? Number(score) : null;
      const scorePill = rawScore != null
        ? `<span class="scan-history-score-pill tone-${scoreTone(rawScore)}">${rawScore}</span>`
        : `<span class="playbook-score-empty">—</span>`;
      const pct = (() => {
        const explicit = progressMap?.[`scan:${scan.id}`];
        if (Number.isFinite(explicit)) return Math.max(0, Math.min(100, Math.round(explicit)));
        // Fall back to the linked application progress if present, else 0.
        const linkedApp = appByScanId[scan.id];
        const appPct = progressMap?.[`application:${linkedApp?.id}`];
        if (Number.isFinite(appPct)) return Math.max(0, Math.min(100, Math.round(appPct)));
        return 0;
      })();
      return `
        <tr>
          <td><div class="playbook-context-role"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(company)}</span></div></td>
          <td>${sourcePill}</td>
          <td>${statusPill}</td>
          <td>${scorePill}</td>
          <td>
            <div class="playbook-context-progress">
              <div class="playbook-context-progress-track"><div class="playbook-context-progress-fill" style="width:${pct}%"></div></div>
              <span class="playbook-context-progress-label">${pct}%</span>
            </div>
          </td>
        </tr>
      `;
    }).join("");
    return `
      <div class="playbook-context-table-wrap">
        <table class="playbook-context-table dashboard-playbook-table">
          <thead>
            <tr>
              <th scope="col">Role</th>
              <th scope="col">Source</th>
              <th scope="col">Status</th>
              <th scope="col">Score</th>
              <th scope="col">Progress</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  }

  function renderDashboardRecentApplications(applications = [], routes = {}) {
    if (!applications.length) {
      return `
        <p class="dashboard-empty-state">No applications tracked yet.</p>
        <div class="hero-actions">
          <a class="button primary dark" href="${routes.applications || "#"}">Open Applications</a>
          <a class="button secondary light" href="${routes.preview || "#"}">Paste job</a>
        </div>
      `;
    }
    const rows = applications.map((app) => {
      const stageTone = applicationStageTone(app.current_stage || "");
      const stageLabel = APPLICATION_STAGE_OPTIONS.find((o) => o.value === app.current_stage)?.label || (app.current_stage || "--");
      const nextStep = app.next_step || (app.deadline ? `Deadline ${formatDate(app.deadline)}` : "--");
      return `
        <tr>
          <td>${escapeHtml(formatDate(app.application_date || app.created_at))}</td>
          <td>
            <span>${escapeHtml(app.company || "--")}</span>
            <strong>${escapeHtml(app.job_title || "Untitled role")}</strong>
          </td>
          <td>${escapeHtml(nextStep)}</td>
          <td><span class="application-stage-pill tone-${escapeHtml(stageTone)}">${escapeHtml(stageLabel)}</span></td>
        </tr>
      `;
    }).join("");
    return `
      <div class="dashboard-table-wrap">
        <table class="dashboard-mini-table">
          <thead><tr><th scope="col">Date</th><th scope="col">Role</th><th scope="col">Next step</th><th scope="col">Stage</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  }

  const APPLICATION_STAGE_OPTIONS = [
    { value: "applied", label: "Applied", tone: "blue" },
    { value: "online_tests", label: "Online Tests", tone: "amber" },
    { value: "assessment_centre", label: "Assessment Centre", tone: "purple" },
    { value: "interview_1", label: "1st Interview", tone: "indigo" },
    { value: "interview_2", label: "2nd Interview", tone: "indigo" },
    { value: "interview_3", label: "3rd Interview", tone: "indigo" },
    { value: "interview_4", label: "4th Interview", tone: "indigo" },
    { value: "offer", label: "Offer", tone: "green" },
    { value: "rejected", label: "Rejected", tone: "red" },
    { value: "withdrawn", label: "Withdrawn", tone: "slate" }
  ];

  async function renderApplicationsDashboard() {
    const dashboard = document.getElementById("applicationsDashboard");
    if (!dashboard) return;
    const routes = getNavRoutes();
    renderDashboardLoadingSkeleton(dashboard, "Loading applications.", {
      metricCount: 4,
      panelCount: 4,
      widePanels: [1]
    });

    const session = await getSiteUser();
    if (!session) {
      dashboard.innerHTML = `
        <section class="auth-wall">
          <span class="eyebrow">Protected account area</span>
          <h1>Log in to view your Applications tracker.</h1>
          <p>Applications are private to your account and only load after a Supabase session is available.</p>
          <div class="hero-actions">
            <a class="button primary dark" href="${routes.login}">Go to login</a>
          </div>
        </section>
      `;
      return;
    }

    const token = window.RoleSiftAuth ? await window.RoleSiftAuth.getAccessToken() : "";
    if (!token) {
      dashboard.innerHTML = `
        <section class="auth-wall">
          <span class="eyebrow">Applications unavailable</span>
          <h1>No active Supabase user session is loaded.</h1>
          <p>Log in again to view private application rows and next steps.</p>
          <div class="hero-actions">
            <a class="button primary dark" href="${routes.login}">Log in as a user</a>
          </div>
        </section>
      `;
      return;
    }

    const pageSize = 20;
    const payload = await fetchApplications(token, { limit: pageSize });
    if (!payload?.ok) {
      dashboard.innerHTML = renderDashboardErrorState({
        title: "Applications could not load",
        message: payload?.message || "Refresh the page, log in again, or check your connection.",
        secondaryHref: routes.dashboard,
        secondaryLabel: "Back to dashboard"
      });
      bindDashboardRetry(dashboard, renderApplicationsDashboard);
      return;
    }

    const applications = Array.isArray(payload.applications) ? payload.applications : [];
    window.__rolesiftApplicationsState = {
      token,
      applications,
      applicationsAvailable: payload.applications_available !== false,
      hasMore: Boolean(payload.has_more),
      nextOffset: Number(payload.next_offset) || applications.length,
      pageSize,
      loadingMore: false,
      selectedApplicationId: "",
      selectedApplicationMode: "",
      activeTab: "all",
      showManualForm: false,
      detailScanCache: {},
      updatingApplicationId: "",
      filters: {
        query: "",
        status: "",
        stageGroup: ""
      }
    };
    dashboard.innerHTML = `
      <section class="dashboard-head">
        <div>
          <h1 class="dashboard-head-title-with-icon"><span class="dashboard-head-title-icon">${withTitleIconGradient(SIDEBAR_ICONS.applications, "ig-app")}</span>Applications</h1>
          <p>Track each application, its current stage, and the next action that keeps it moving.</p>
        </div>
        <div class="dashboard-head-actions" aria-label="Application tracker actions">
          <a class="button applications-add-scan" href="${routes.scanHistory}">Add from Scan History</a>
          <button class="button applications-add-manual" type="button" data-application-manual-toggle>Add manually</button>
        </div>
      </section>

      ${payload.applications_available === false ? `
        <section class="dashboard-note warning applications-migration-note">
          Apply the Applications Supabase migration before using this tracker.
        </section>
      ` : ""}

      ${renderApplicationsSummary(applications)}

      <section class="applications-grid">
        <article class="dashboard-card wide applications-list-card">
          <div class="scan-history-card-head">
            <div>
              <h2><span class="dashboard-card-icon">${SIDEBAR_ICONS.applications}</span>Tracked roles</h2>
            </div>
            <span id="applicationsCount" class="scan-history-count" aria-live="polite"></span>
          </div>
          ${renderApplicationsTabs("all")}
          ${renderApplicationsFilters(applications)}
          <div id="manualApplicationPanel" class="manual-application-panel" hidden></div>
          <p id="applicationsStatus" class="dashboard-note applications-status" role="status" aria-live="polite" hidden></p>
          <div id="applicationsList" class="applications-list" aria-live="polite"></div>
        </article>
      </section>
      <div id="applicationDrawer" class="record-drawer-host"></div>
    `;
    bindApplicationsControls(dashboard);
    refreshApplicationsList();
  }

  function renderApplicationsSummary(applications = []) {
    const total = applications.length;
    const active = applications.filter((a) => a.status === "active" || (a.status !== "rejected" && a.status !== "closed" && a.status !== "offer")).length;
    const interviews = applications.filter((a) => /^interview_/.test(a.current_stage || "")).length;
    const offers = applications.filter((a) => a.current_stage === "offer" || a.status === "offer").length;
    return `
      <section id="applicationsSummary" class="metric-grid applications-overview-stats">
        ${dashboardMetric(total, "Applications loaded")}
        ${dashboardMetric(active, "Active")}
        ${dashboardMetric(interviews, "In interview")}
        ${dashboardMetric(offers, "Offers")}
      </section>
    `;
  }

  function renderApplicationsFilters(applications = []) {
    const years = [...new Set(applications.map((a) => {
      const d = new Date(a.created_at);
      return Number.isFinite(d.getTime()) ? d.getFullYear() : null;
    }).filter(Boolean))].sort((a, b) => b - a);

    const filterIcon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>`;
    const sortIcon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="15" y2="12"/><line x1="3" y1="18" x2="9" y2="18"/></svg>`;

    return `
      <div class="applications-filters" aria-label="Application filters">
        <label class="scan-history-search-label">
          Search
          <input type="search" data-application-filter="query" placeholder="Company or job title">
        </label>
        <div class="scan-history-filter-controls">
          <div class="scan-history-filter-wrap" data-app-filter-wrap>
            <button class="scan-history-icon-btn" type="button" data-app-filter-toggle aria-expanded="false" aria-label="Filter applications" title="Filter">
              ${filterIcon}
            </button>
            <div class="scan-history-dropdown-panel" data-app-filter-panel hidden>
              <div class="scan-dropdown-header">
                <span>Filter</span>
                <button class="scan-filter-reset-btn" type="button" data-app-reset-filter>Reset</button>
              </div>
              ${years.length > 1 ? `
                <div class="scan-filter-group">
                  <strong>Year</strong>
                  ${years.map((y) => `
                    <label class="scan-filter-option">
                      <input type="checkbox" data-application-filter="year" value="${y}">
                      <span>${y}</span>
                    </label>
                  `).join("")}
                </div>
              ` : ""}
              <div class="scan-filter-group">
                <strong>Score</strong>
                <label class="scan-filter-option"><input type="radio" name="app-score-filter" data-application-filter="score" value="" checked><span>All scores</span></label>
                <label class="scan-filter-option"><input type="radio" name="app-score-filter" data-application-filter="score" value="80"><span>80+ strong fits</span></label>
                <label class="scan-filter-option"><input type="radio" name="app-score-filter" data-application-filter="score" value="60"><span>60+ possible fits</span></label>
                <label class="scan-filter-option"><input type="radio" name="app-score-filter" data-application-filter="score" value="0-59"><span>Below 60</span></label>
              </div>
            </div>
          </div>
          <div class="scan-history-filter-wrap" data-app-sort-wrap>
            <button class="scan-history-icon-btn" type="button" data-app-sort-toggle aria-expanded="false" aria-label="Sort applications" title="Sort">
              ${sortIcon}
            </button>
            <div class="scan-history-dropdown-panel" data-app-sort-panel hidden>
              <div class="scan-dropdown-header">
                <span>Sort</span>
                <button class="scan-filter-reset-btn" type="button" data-app-reset-sort>Reset</button>
              </div>
              <div class="scan-filter-group">
                <strong>Sort by</strong>
                <label class="scan-filter-option"><input type="radio" name="app-sort-order" data-application-sort="order" value="date" checked><span>Date</span></label>
                <label class="scan-filter-option"><input type="radio" name="app-sort-order" data-application-sort="order" value="alpha"><span>Alphabetical</span></label>
                <label class="scan-filter-option"><input type="radio" name="app-sort-order" data-application-sort="order" value="score"><span>Score</span></label>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderApplicationsTabs(activeTab = "all") {
    const tabs = [
      { key: "all", label: "All" },
      { key: "active", label: "Active" },
      { key: "tests", label: "Online tests" },
      { key: "interviews", label: "Interviews" },
      { key: "assessments", label: "Assessments" },
      { key: "offers", label: "Offers" },
      { key: "closed", label: "Inactive" }
    ];
    return `
      <div class="applications-tabs" role="tablist" aria-label="Application views">
        ${tabs.map((tab) => `
          <button class="${activeTab === tab.key ? "active" : ""}" type="button" role="tab" aria-selected="${activeTab === tab.key ? "true" : "false"}" data-application-tab="${escapeHtml(tab.key)}">
            ${escapeHtml(tab.label)}
          </button>
        `).join("")}
      </div>
    `;
  }

  function bindApplicationsControls(root) {
    root.querySelectorAll("[data-application-filter],[data-application-sort]").forEach((control) => {
      control.addEventListener("input", refreshApplicationsList);
      control.addEventListener("change", refreshApplicationsList);
    });

    const filterToggle = root.querySelector("[data-app-filter-toggle]");
    const filterPanel = root.querySelector("[data-app-filter-panel]");
    const sortToggle = root.querySelector("[data-app-sort-toggle]");
    const sortPanel = root.querySelector("[data-app-sort-panel]");

    function closeAllAppPanels() {
      if (filterPanel) { filterPanel.hidden = true; filterToggle?.setAttribute("aria-expanded", "false"); }
      if (sortPanel) { sortPanel.hidden = true; sortToggle?.setAttribute("aria-expanded", "false"); }
    }

    filterToggle?.addEventListener("click", (e) => {
      e.stopPropagation();
      const opening = filterPanel.hidden;
      closeAllAppPanels();
      if (opening) { filterPanel.hidden = false; filterToggle.setAttribute("aria-expanded", "true"); }
    });

    sortToggle?.addEventListener("click", (e) => {
      e.stopPropagation();
      const opening = sortPanel.hidden;
      closeAllAppPanels();
      if (opening) { sortPanel.hidden = false; sortToggle.setAttribute("aria-expanded", "true"); }
    });

    filterPanel?.querySelector("[data-app-reset-filter]")?.addEventListener("click", (e) => {
      e.stopPropagation();
      filterPanel.querySelectorAll("input[type='checkbox']").forEach((cb) => { cb.checked = false; });
      const firstRadio = filterPanel.querySelector("input[type='radio'][value='']");
      if (firstRadio) firstRadio.checked = true;
      refreshApplicationsList();
    });

    sortPanel?.querySelector("[data-app-reset-sort]")?.addEventListener("click", (e) => {
      e.stopPropagation();
      const dateRadio = sortPanel.querySelector("input[value='date']");
      if (dateRadio) dateRadio.checked = true;
      refreshApplicationsList();
    });

    document.addEventListener("click", closeAllAppPanels, { capture: false });
    root.addEventListener("change", async (event) => {
      const stageSelect = event.target.closest("[data-application-stage]");
      if (stageSelect) {
        await handleApplicationStageChange(stageSelect.dataset.applicationStage, stageSelect.value, stageSelect);
        return;
      }
      const fieldSelect = event.target.closest("[data-application-field]");
      if (fieldSelect) {
        fieldSelect.dataset.val = fieldSelect.value;
        fieldSelect.classList.toggle("app-select-yes", fieldSelect.value === "yes");
        handleApplicationFieldChange(fieldSelect.dataset.applicationId, fieldSelect.dataset.applicationField, fieldSelect.value);
      }
    });
    root.addEventListener("submit", async (event) => {
      const manualForm = event.target.closest("[data-application-manual-form]");
      if (manualForm) {
        event.preventDefault();
        await handleManualApplicationSubmit(manualForm);
        return;
      }
      const form = event.target.closest("[data-application-edit-form]");
      if (!form) return;
      event.preventDefault();
      await handleApplicationEditSubmit(form.dataset.applicationEditForm, form);
    });
    root.addEventListener("click", async (event) => {
      const drawerClose = event.target.closest("[data-application-drawer-close]");
      if (drawerClose) {
        closeApplicationDetail();
        return;
      }
      const loadMoreButton = event.target.closest("[data-applications-load-more]");
      if (loadMoreButton) {
        await loadMoreApplications(loadMoreButton);
        return;
      }
      const dateCell = event.target.closest(".app-date-cell");
      if (dateCell) {
        const input = dateCell.querySelector(".app-date-input-hidden");
        if (input && typeof input.showPicker === "function") {
          try { input.showPicker(); } catch (e) { input.click(); }
        } else if (input) {
          input.click();
        }
        return;
      }
      const manualToggle = event.target.closest("[data-application-manual-toggle]");
      if (manualToggle) {
        toggleManualApplicationForm();
        return;
      }
      const tabButton = event.target.closest("[data-application-tab]");
      if (tabButton) {
        setApplicationsTab(tabButton.dataset.applicationTab || "all");
        return;
      }
      const editButton = event.target.closest("[data-application-edit]");
      if (editButton) {
        toggleApplicationDetail(editButton.dataset.applicationEdit, "edit");
        return;
      }
      const scanButton = event.target.closest("[data-application-view-scan]");
      if (scanButton) {
        await toggleApplicationDetail(scanButton.dataset.applicationViewScan, "scan");
        return;
      }
      const archiveButton = event.target.closest("[data-application-delete]");
      if (archiveButton) {
        await handleApplicationArchive(archiveButton.dataset.applicationDelete, archiveButton);
        return;
      }
      const exportButton = event.target.closest("[data-export-applications]");
      if (exportButton) {
        await handleExportApplicationsXlsx();
        return;
      }
      const row = event.target.closest("[data-application-row]");
      if (row && !event.target.closest("a, button, input, select, textarea")) {
        toggleApplicationDetail(row.dataset.applicationRow, "edit");
      }
    });
    root.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        closeApplicationDetail();
        return;
      }
      const row = event.target.closest("[data-application-row]");
      if (row && (event.key === "Enter" || event.key === " ")) {
        if (event.target.closest("a, button, input, select, textarea")) return;
        event.preventDefault();
        toggleApplicationDetail(row.dataset.applicationRow, "edit");
      }
    });
  }

  async function handleExportApplicationsXlsx() {
    const state = window.__rolesiftApplicationsState;
    if (!state || !state.applications || !state.applications.length) return;

    const btn = document.querySelector("[data-export-applications]");
    const origText = btn ? btn.innerHTML : "";
    if (btn) { btn.disabled = true; btn.textContent = "Exporting…"; }

    try {
      const rows = state.applications.map((a) => ({
        "Date": a.application_date || a.created_at || "",
        "Company": a.company || "",
        "Job Title": a.job_title || "",
        "Source URL": a.source_url || "",
        "RoleSync Score": a.score != null ? a.score : (a.scan_overall_score != null ? a.scan_overall_score : ""),
        "Location": a.location || "",
        "Start Date": a.start_date || "",
        "Job Type": a.job_type || "",
        "Salary": a.salary || "",
        "Status Date": a.status_date || "",
        "Status": applicationStageLabel(a.current_stage),
        "Status Deadline": a.deadline || "",
        "CV": a.has_cv === "yes" ? "Yes" : "",
        "Cover Letter": a.has_cover_letter === "yes" ? "Yes" : "",
        "Next Step": a.next_step || "",
        "Next Step Date": a.next_step_date || "",
        "Notes": a.notes || "",
      }));

      if (!window.RoleSiftXlsxExport?.download) {
        throw new Error("Local XLSX export helper is unavailable.");
      }
      window.RoleSiftXlsxExport.download(rows, {
        filename: "rolesift-applications.xlsx",
        sheetName: "Applications"
      });
    } catch (err) {
      console.error("XLSX export failed", err);
      alert("Export failed. Please check your connection and try again.");
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = origText; }
    }
  }

  function refreshApplicationsList() {
    const state = window.__rolesiftApplicationsState;
    const list = document.getElementById("applicationsList");
    const count = document.getElementById("applicationsCount");
    const summary = document.getElementById("applicationsSummary");
    if (!state || !list) return;
    const checkedYears = [...document.querySelectorAll('[data-application-filter="year"]:checked')].map((el) => Number(el.value));
    state.filters = {
      query: applicationFilterValue("query"),
      years: checkedYears,
      score: document.querySelector('[data-application-filter="score"]:checked')?.value || ""
    };
    const sortOrder = document.querySelector('[data-application-sort="order"]:checked')?.value || "date";
    let filtered = getFilteredApplications(state.applications, state.filters, state.activeTab);
    if (sortOrder === "alpha") {
      filtered = [...filtered].sort((a, b) => (a.company || a.job_title || "").localeCompare(b.company || b.job_title || ""));
    } else if (sortOrder === "score") {
      filtered = [...filtered].sort((a, b) => Number(b.score ?? b.scan_overall_score ?? 0) - Number(a.score ?? a.scan_overall_score ?? 0));
    }
    syncApplicationsTabs(state.activeTab);
    renderManualApplicationPanel();
    list.innerHTML = renderApplicationsTable(filtered, state.applications.length, state);
    renderApplicationDrawer();
    if (count) count.textContent = `${filtered.length} ${filtered.length === 1 ? "application" : "applications"}`;
    if (summary) summary.outerHTML = renderApplicationsSummary(state.applications);
  }

  async function loadMoreApplications(button) {
    const state = window.__rolesiftApplicationsState;
    if (!state?.token || state.loadingMore || !state.hasMore) return;
    state.loadingMore = true;
    button.disabled = true;
    button.textContent = "Loading…";
    const payload = await fetchApplications(state.token, {
      limit: state.pageSize || 20,
      offset: state.nextOffset || state.applications.length
    });
    state.loadingMore = false;
    if (!payload?.ok) {
      button.disabled = false;
      button.textContent = "Try loading more again";
      showApplicationsStatus(payload?.message || "Could not load more applications.", true);
      return;
    }
    const existingIds = new Set(state.applications.map((application) => application.id));
    const nextApplications = (payload.applications || []).filter((application) => !existingIds.has(application.id));
    state.applications.push(...nextApplications);
    state.hasMore = Boolean(payload.has_more) && nextApplications.length > 0;
    state.nextOffset = Number(payload.next_offset) || state.applications.length;
    refreshApplicationsList();
  }

  function getFilteredApplications(applications = [], filters = {}, activeTab = "all") {
    return applications.filter((application) => {
      const query = filters.query || "";
      if (query) {
        const haystack = `${application.job_title || ""} ${application.company || ""} ${application.source_domain || ""}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      if (!applicationMatchesTab(application, activeTab)) return false;
      if (filters.years?.length) {
        const year = new Date(application.created_at).getFullYear();
        if (!filters.years.includes(year)) return false;
      }
      if (filters.score) {
        const score = Number(application.score ?? application.scan_overall_score ?? 0);
        if (filters.score === "80" && score < 80) return false;
        if (filters.score === "60" && score < 60) return false;
        if (filters.score === "0-59" && score >= 60) return false;
      }
      return true;
    });
  }

  function applicationMatchesTab(application = {}, activeTab = "all") {
    const stage = application.current_stage || "";
    const status = application.status || "";
    if (!activeTab || activeTab === "all") return true;
    if (activeTab === "active") return !["rejected", "withdrawn", "archived"].includes(status) && stage !== "rejected" && stage !== "withdrawn";
    if (activeTab === "tests") return stage === "online_tests";
    if (activeTab === "assessments") return stage === "assessment_centre";
    if (activeTab === "interviews") return /^interview_/.test(stage);
    if (activeTab === "offers") return stage === "offer" || status === "successful";
    if (activeTab === "closed") return status === "rejected" || status === "withdrawn" || status === "archived" || stage === "rejected" || stage === "withdrawn";
    return true;
  }

  function setApplicationsTab(tab) {
    const state = window.__rolesiftApplicationsState;
    if (!state) return;
    state.activeTab = tab || "all";
    refreshApplicationsList();
  }

  function syncApplicationsTabs(activeTab = "all") {
    document.querySelectorAll("[data-application-tab]").forEach((button) => {
      const active = button.dataset.applicationTab === activeTab;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", active ? "true" : "false");
    });
  }

  function toggleManualApplicationForm() {
    const state = window.__rolesiftApplicationsState;
    if (!state) return;
    state.showManualForm = !state.showManualForm;
    renderManualApplicationPanel();
  }

  function renderManualApplicationPanel() {
    const state = window.__rolesiftApplicationsState;
    const panel = document.getElementById("manualApplicationPanel");
    if (!state || !panel) return;
    panel.hidden = !state.showManualForm;
    panel.innerHTML = state.showManualForm ? renderManualApplicationForm() : "";
  }

  function renderManualApplicationForm() {
    return `
      <form class="application-edit-form manual-application-form" data-application-manual-form>
        <div class="application-detail-head">
          <div>
            <h3>Manual add</h3>
            <p>Add an application that was not created from Scan History.</p>
          </div>
        </div>
        <div class="application-edit-grid">
          <label>Job title
            <input name="job_title" maxlength="240" required placeholder="Graduate Analyst">
          </label>
          <label>Company
            <input name="company" maxlength="180" placeholder="Company name">
          </label>
          <label class="wide">Source URL
            <input name="source_url" type="url" maxlength="2000" placeholder="https://...">
          </label>
          <label>Stage
            <select name="current_stage">${renderApplicationStageOptions("applied")}</select>
          </label>
          <label>Application date
            <input name="application_date" type="date">
          </label>
          <label>Deadline
            <input name="deadline" type="date">
          </label>
          <label>Next step date
            <input name="next_step_date" type="date">
          </label>
          <label class="wide">Next step
            <input name="next_step" maxlength="500" placeholder="Follow up, prep online test, book interview slot">
          </label>
          <label class="wide">Notes
            <textarea name="notes" maxlength="4000" rows="3" placeholder="Application notes, prep ideas, follow-up reminders"></textarea>
          </label>
        </div>
        <div class="application-edit-actions">
          <button class="button primary dark" type="submit">Save application</button>
          <button class="button secondary light" type="button" data-application-manual-toggle>Cancel</button>
        </div>
      </form>
    `;
  }

  function applicationFilterValue(name) {
    return String(document.querySelector(`[data-application-filter="${name}"]`)?.value || "").trim().toLowerCase();
  }

  function renderApplicationsTable(applications = [], totalApplications = applications.length, state = {}) {
    if (!Array.isArray(applications) || !applications.length) {
      const routes = getNavRoutes();
      if (!totalApplications) {
        return `
          <div class="empty-state">
            <strong>No applications yet.</strong>
            <p>Add a job from Scan History after you apply, or create a manual row for applications you already have in progress.</p>
            <div class="hero-actions">
              <a class="button primary dark" href="${routes.scanHistory}">Open Scan History</a>
              <button class="button secondary light" type="button" data-application-manual-toggle>Add manually</button>
            </div>
          </div>
        `;
      }
      return `
        <div class="empty-state">
          <strong>No applications match these filters.</strong>
          <p>Try a different status or search term.</p>
        </div>
      `;
    }
    return `
      <div class="applications-table-wrap">
        <table class="applications-table">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Role</th>
              <th scope="col">Stage</th>
              <th scope="col">Next step</th>
              <th scope="col"><span class="visually-hidden">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            ${applications.map((application) => renderApplicationsTableRow(application, state)).join("")}
          </tbody>
        </table>
      </div>
      <div class="responsive-record-cards applications-mobile-cards">
        ${applications.map((application) => renderApplicationMobileCard(application, state)).join("")}
      </div>
      <div class="applications-table-footer">
        <button class="app-export-btn" data-export-applications>
          <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          Export to XLSX
        </button>
        ${state.hasMore ? `<button class="button secondary light" type="button" data-applications-load-more>Load more applications</button>` : ""}
      </div>
    `;
  }

  function renderApplicationsTableRow(application = {}, state = {}, rowNum = "") {
    const id = application.id || "";
    const isOpen = state.selectedApplicationId === id;
    const nextStep = application.next_step || (application.deadline ? `Deadline ${formatScanHistoryDate(application.deadline)}` : "Add a next step");
    return `
      <tr class="${isOpen ? "is-expanded" : ""}" data-application-row="${escapeHtml(id)}" tabindex="0" aria-expanded="${isOpen ? "true" : "false"}">
        <td data-label="Date"><time class="scan-history-date" datetime="${escapeHtml(application.application_date || application.created_at || "")}">${formatScanHistoryDate(application.application_date || application.created_at)}</time></td>
        <td data-label="Role" class="applications-title-cell" title="${escapeHtml(application.job_title || "")}">
          <button class="record-title-button" type="button" data-application-edit="${escapeHtml(id)}">
            <strong>${escapeHtml(application.job_title || "Untitled role")}</strong>
            <span>${escapeHtml(application.company || "Unknown company")}${application.scan_result_id ? " · RoleSift scan" : ""}</span>
          </button>
        </td>
        <td data-label="Stage">
          <select class="application-stage-select tone-${escapeHtml(applicationStageTone(application.current_stage))}" data-application-stage="${escapeHtml(id)}" aria-label="Update stage for ${escapeHtml(application.job_title || "application")}" ${state.updatingApplicationId === id ? "disabled" : ""}>
            ${renderApplicationStageOptions(application.current_stage)}
          </select>
        </td>
        <td data-label="Next step"><span class="record-next-step">${escapeHtml(nextStep)}</span>${application.next_step_date ? `<time datetime="${escapeHtml(application.next_step_date)}">${formatScanHistoryDate(application.next_step_date)}</time>` : ""}</td>
        <td data-label="Actions" class="record-actions-cell">
          ${renderApplicationOverflowMenu(application)}
        </td>
      </tr>
    `;
  }

  function renderApplicationMobileCard(application = {}, state = {}) {
    const id = application.id || "";
    const nextStep = application.next_step || (application.deadline ? `Deadline ${formatScanHistoryDate(application.deadline)}` : "Add a next step");
    return `
      <article class="responsive-record-card ${state.selectedApplicationId === id ? "is-selected" : ""}">
        <div class="responsive-record-card-head">
          <button class="record-title-button" type="button" data-application-edit="${escapeHtml(id)}">
            <strong>${escapeHtml(application.job_title || "Untitled role")}</strong>
            <span>${escapeHtml(application.company || "Unknown company")}</span>
          </button>
          ${renderApplicationOverflowMenu(application)}
        </div>
        <dl>
          <div><dt>Applied</dt><dd>${formatScanHistoryDate(application.application_date || application.created_at)}</dd></div>
          <div><dt>Stage</dt><dd><span class="application-stage-pill tone-${escapeHtml(applicationStageTone(application.current_stage))}">${escapeHtml(applicationStageLabel(application.current_stage))}</span></dd></div>
          <div class="wide"><dt>Next step</dt><dd>${escapeHtml(nextStep)}</dd></div>
        </dl>
        <button class="button secondary light record-card-open" type="button" data-application-edit="${escapeHtml(id)}">View application</button>
      </article>`;
  }

  function renderApplicationOverflowMenu(application = {}) {
    const id = application.id || "";
    return `<details class="record-overflow-menu">
      <summary aria-label="Actions for ${escapeHtml(application.job_title || "application")}"><span aria-hidden="true">•••</span></summary>
      <div class="record-overflow-panel">
        <button type="button" data-application-edit="${escapeHtml(id)}">View and edit</button>
        ${application.scan_result_id ? `<button type="button" data-application-view-scan="${escapeHtml(id)}">View linked scan</button>` : ""}
        ${safeHttpHref(application.source_url) ? `<a href="${escapeHtml(safeHttpHref(application.source_url))}" target="_blank" rel="noopener noreferrer">Open job page</a>` : ""}
        <button class="danger" type="button" data-application-delete="${escapeHtml(id)}">Delete application</button>
      </div>
    </details>`;
  }

  function renderApplicationDrawer() {
    const host = document.getElementById("applicationDrawer");
    const state = window.__rolesiftApplicationsState;
    if (!host || !state) return;
    const application = state.applications.find((item) => item.id === state.selectedApplicationId);
    if (!application) {
      host.innerHTML = "";
      document.body.classList.remove("record-drawer-open");
      return;
    }
    const mode = state.selectedApplicationMode || "edit";
    const content = mode === "scan" ? renderApplicationScanDetailContent(application, state) : renderApplicationEditForm(application);
    host.innerHTML = `
      <div class="record-drawer-overlay" data-application-drawer-close></div>
      <aside class="record-drawer" role="dialog" aria-modal="true" aria-labelledby="applicationDrawerTitle" ${state.detailLoadingApplicationId === application.id ? 'aria-busy="true"' : ""}>
        <header class="record-drawer-header">
          <div><span class="eyebrow">Application details</span><h2 id="applicationDrawerTitle">${escapeHtml(application.job_title || "Untitled role")}</h2></div>
          <button class="record-drawer-close" type="button" data-application-drawer-close aria-label="Close application details">×</button>
        </header>
        <div class="record-drawer-body">${content}</div>
      </aside>`;
    document.body.classList.add("record-drawer-open");
    if (!host.contains(document.activeElement)) requestAnimationFrame(() => host.querySelector(".record-drawer-close")?.focus({ preventScroll: true }));
  }

  function renderApplicationEditForm(application = {}) {
    const isManual = !application.scan_result_id;
    return `
      <form class="application-edit-form" data-application-edit-form="${escapeHtml(application.id || "")}">
        <div class="application-detail-head">
          <div>
            <h3>${escapeHtml(application.job_title || "Untitled role")}</h3>
            <p>${escapeHtml(application.company || "Unknown company")} · ${escapeHtml(applicationStatusLabel(application.status))}</p>
          </div>
          <span class="application-stage-pill tone-${escapeHtml(applicationStageTone(application.current_stage))}">${escapeHtml(applicationStageLabel(application.current_stage))}</span>
        </div>
        <div class="application-edit-grid">
          ${isManual ? `
          <label>Company
            <input name="company" maxlength="200" value="${escapeHtml(application.company || "")}" placeholder="e.g. Goldman Sachs">
          </label>
          <label>Job title
            <input name="job_title" maxlength="200" value="${escapeHtml(application.job_title || "")}" placeholder="e.g. Finance Graduate Scheme">
          </label>
          <label class="wide">Source URL
            <input name="source_url" type="url" maxlength="2000" value="${escapeHtml(application.source_url || "")}" placeholder="https://...">
          </label>
          ` : ""}
          <label>Application date
            <input name="application_date" type="date" value="${escapeHtml(application.application_date || "")}">
          </label>
          <label>Deadline
            <input name="deadline" type="date" value="${escapeHtml(application.deadline || "")}">
          </label>
          <label>Next step date
            <input name="next_step_date" type="date" value="${escapeHtml(application.next_step_date || "")}">
          </label>
          <label class="wide">Next step
            <input name="next_step" maxlength="500" value="${escapeHtml(application.next_step || "")}" placeholder="Follow up, prep test, book interview slot">
          </label>
          <label class="wide">Notes
            <textarea name="notes" maxlength="4000" rows="4" placeholder="Interview notes, prep ideas, follow-up reminders">${escapeHtml(application.notes || "")}</textarea>
          </label>
        </div>
        <div class="application-edit-actions">
          <button class="button primary dark" type="submit">Save details</button>
          <button class="button secondary light" type="button" data-application-edit="${escapeHtml(application.id || "")}">Close</button>
        </div>
      </form>
    `;
  }

  function renderApplicationScanDetailContent(application = {}, state = {}) {
    const cache = state.detailScanCache?.[application.id];
    if (state.detailLoadingApplicationId === application.id) {
      return `<p class="dashboard-note" aria-live="polite">Loading linked scan report...</p>`;
    }
    if (cache?.ok && cache.scan) {
      return renderScanHistoryDetail(cache.scan, {
        applicationScanIds: new Set([cache.scan.id]),
        applicationByScanId: { [cache.scan.id]: application }
      }, { hideDelete: true });
    }
    if (cache && !cache.ok) {
      return `<p class="dashboard-note error">${escapeHtml(cache.message || "Could not load the linked scan report.")}</p>`;
    }
    return `<p class="dashboard-note">Select View scan to load the linked scan report.</p>`;
  }

  async function toggleApplicationDetail(applicationId, mode) {
    const state = window.__rolesiftApplicationsState;
    if (!state || !applicationId) return;
    if (state.selectedApplicationId === applicationId && state.selectedApplicationMode === mode) {
      closeApplicationDetail();
      return;
    }
    state.selectedApplicationId = applicationId;
    state.selectedApplicationMode = mode;
    state.returnFocusApplicationId = applicationId;
    if (mode !== "scan") {
      refreshApplicationsList();
      return;
    }
    const application = state.applications.find((item) => item.id === applicationId);
    if (!application?.scan_result_id || !state.token) {
      state.detailScanCache[applicationId] = {
        ok: false,
        message: "This application is not linked to a saved scan report."
      };
      refreshApplicationsList();
      return;
    }
    if (state.detailScanCache[applicationId]) {
      refreshApplicationsList();
      return;
    }
    state.detailLoadingApplicationId = applicationId;
    refreshApplicationsList();
    const payload = await fetchScanHistory(state.token, { id: application.scan_result_id });
    if (state.selectedApplicationId !== applicationId || state.selectedApplicationMode !== mode) return;
    state.detailLoadingApplicationId = "";
    state.detailScanCache[applicationId] = payload?.ok && payload.scan
      ? { ok: true, scan: payload.scan }
      : { ok: false, message: payload?.message || "Could not load the linked scan report." };
    refreshApplicationsList();
  }

  function closeApplicationDetail() {
    const state = window.__rolesiftApplicationsState;
    if (!state) return;
    const returnFocusId = state.returnFocusApplicationId || state.selectedApplicationId;
    state.selectedApplicationId = "";
    state.selectedApplicationMode = "";
    state.detailLoadingApplicationId = "";
    refreshApplicationsList();
    requestAnimationFrame(() => {
      document.querySelector(`[data-application-edit="${CSS.escape(returnFocusId || "")}"]`)?.focus({ preventScroll: true });
    });
  }

  function handleApplicationFieldChange(applicationId, field, value) {
    const state = window.__rolesiftApplicationsState;
    if (!state?.token || !applicationId || !field) return;
    const previous = state.applications.find((a) => a.id === applicationId);
    if (!previous) return;
    updateApplicationInState({ ...previous, [field]: value || "" });
    refreshApplicationsList();
    updateApplication(state.token, applicationId, { [field]: value || "" })
      .then((payload) => {
        if (!payload?.ok || !payload.application) {
          updateApplicationInState(previous);
          refreshApplicationsList();
          showApplicationsStatus(payload?.message || "Could not update application field.", true);
          return;
        }
        updateApplicationInState(payload.application);
        refreshApplicationsList();
      })
      .catch(() => {
        updateApplicationInState(previous);
        refreshApplicationsList();
        showApplicationsStatus("Could not reach the RoleSift backend.", true);
      });
  }

  async function handleApplicationStageChange(applicationId, nextStage, select) {
    const state = window.__rolesiftApplicationsState;
    if (!state?.token || !applicationId) return;
    const previous = state.applications.find((item) => item.id === applicationId);
    if (!previous) return;
    const previousStage = previous.current_stage;
    state.updatingApplicationId = applicationId;
    updateApplicationInState({
      ...previous,
      current_stage: nextStage,
      stage_label: applicationStageLabel(nextStage),
      stage_tone: applicationStageTone(nextStage),
      status: applicationStatusFromStage(nextStage)
    });
    refreshApplicationsList();
    const payload = await updateApplication(state.token, applicationId, { current_stage: nextStage });
    state.updatingApplicationId = "";
    if (!payload?.ok || !payload.application) {
      updateApplicationInState({ ...previous, current_stage: previousStage });
      refreshApplicationsList();
      showApplicationsStatus(payload?.message || "Could not update stage.", true);
      return;
    }
    updateApplicationInState(payload.application);
    refreshApplicationsList();
    showApplicationsStatus("Application stage updated.");
    if (select) select.value = payload.application.current_stage;
  }

  async function handleApplicationEditSubmit(applicationId, form) {
    const state = window.__rolesiftApplicationsState;
    if (!state?.token || !applicationId || !form) return;
    const data = new FormData(form);
    const patch = { notes: String(data.get("notes") || "").trim() };
    if (data.has("company")) patch.company = String(data.get("company") || "").trim();
    if (data.has("job_title")) patch.job_title = String(data.get("job_title") || "").trim();
    if (data.has("source_url")) patch.source_url = String(data.get("source_url") || "").trim() || null;
    if (data.has("application_date")) patch.application_date = String(data.get("application_date") || "").trim() || null;
    if (data.has("deadline")) patch.deadline = String(data.get("deadline") || "").trim() || null;
    if (data.has("next_step")) patch.next_step = String(data.get("next_step") || "").trim() || null;
    if (data.has("next_step_date")) patch.next_step_date = String(data.get("next_step_date") || "").trim() || null;
    const submit = form.querySelector('button[type="submit"]');
    const originalText = submit?.textContent || "Save details";
    if (submit) {
      submit.disabled = true;
      submit.textContent = "Saving...";
    }
    const payload = await updateApplication(state.token, applicationId, patch);
    if (submit) {
      submit.disabled = false;
      submit.textContent = originalText;
    }
    if (!payload?.ok || !payload.application) {
      showApplicationsStatus(payload?.message || "Could not save details.", true);
      return;
    }
    updateApplicationInState(payload.application);
    refreshApplicationsList();
    showApplicationsStatus("Application details saved.");
  }

  async function handleManualApplicationSubmit(form) {
    const state = window.__rolesiftApplicationsState;
    if (!state?.token || !form) return;
    const data = new FormData(form);
    const application = {
      job_title: String(data.get("job_title") || "").trim(),
      company: String(data.get("company") || "").trim(),
      source_url: String(data.get("source_url") || "").trim() || null,
      current_stage: String(data.get("current_stage") || "applied").trim(),
      application_date: String(data.get("application_date") || "").trim() || null,
      deadline: String(data.get("deadline") || "").trim() || null,
      next_step: String(data.get("next_step") || "").trim() || null,
      next_step_date: String(data.get("next_step_date") || "").trim() || null,
      notes: String(data.get("notes") || "").trim()
    };
    const submit = form.querySelector('button[type="submit"]');
    const originalText = submit?.textContent || "Save application";
    if (submit) {
      submit.disabled = true;
      submit.textContent = "Saving...";
    }
    const payload = await createManualApplication(state.token, application);
    if (submit) {
      submit.disabled = false;
      submit.textContent = originalText;
    }
    if (!payload?.ok || !payload.application) {
      showApplicationsStatus(payload?.message || "Could not save this application.", true);
      return;
    }
    state.applications = [payload.application, ...state.applications.filter((item) => item.id !== payload.application.id)];
    state.showManualForm = false;
    refreshApplicationsList();
    showApplicationsStatus("Application added.");
  }

  async function handleApplicationArchive(applicationId, button) {
    const state = window.__rolesiftApplicationsState;
    if (!state?.token || !applicationId) return;
    const application = state.applications.find((item) => item.id === applicationId);
    const confirmed = await requestConfirmation({
      title: "Delete this application?",
      message: `${application?.job_title || "This application"} will be removed from Applications. Any linked scan will stay in Scan History.`,
      confirmLabel: "Delete application"
    });
    if (!confirmed) return;
    const originalText = button?.textContent || "Archive";
    if (button) {
      button.disabled = true;
      button.textContent = "Archiving...";
    }
    const payload = await deleteApplication(state.token, applicationId);
    if (!payload?.ok) {
      if (button) {
        button.disabled = false;
        button.textContent = originalText;
      }
      showApplicationsStatus(payload?.message || "Could not archive application.", true);
      return;
    }
    state.applications = state.applications.filter((application) => application.id !== applicationId);
    delete state.detailScanCache[applicationId];
    if (state.selectedApplicationId === applicationId) closeApplicationDetail();
    refreshApplicationsList();
    showApplicationsStatus("Application deleted.");
  }

  function updateApplicationInState(application) {
    const state = window.__rolesiftApplicationsState;
    if (!state?.applications || !application?.id) return;
    state.applications = state.applications.map((item) => item.id === application.id ? { ...item, ...application } : item);
  }

  function showApplicationsStatus(message, isError = false) {
    const status = document.getElementById("applicationsStatus");
    if (!status) return;
    status.hidden = false;
    status.textContent = message;
    status.classList.toggle("error", Boolean(isError));
    status.classList.toggle("success", !isError);
    clearTimeout(status._dismissTimer);
    status._dismissTimer = setTimeout(() => { status.hidden = true; }, 3000);
  }

  function renderApplicationStageOptions(selectedStage) {
    return APPLICATION_STAGE_OPTIONS.map((stage) => `
      <option value="${escapeHtml(stage.value)}" ${stage.value === selectedStage ? "selected" : ""}>${escapeHtml(stage.label)}</option>
    `).join("");
  }

  function renderAppDateInput(id, field, value) {
    let display = "--";
    if (value) {
      const d = new Date(value);
      if (!Number.isNaN(d.getTime())) {
        const dayMonth = d.toLocaleDateString(undefined, { day: "2-digit", month: "short" });
        const year = d.toLocaleDateString(undefined, { year: "numeric" });
        display = `<span class="app-date-day">${escapeHtml(dayMonth)}</span><span class="app-date-year">${escapeHtml(year)}</span>`;
      }
    }
    return `<label class="app-date-cell"><span class="app-date-display">${display}</span><input type="date" class="app-date-input-hidden" data-application-field="${escapeHtml(field)}" data-application-id="${escapeHtml(id)}" value="${escapeHtml(value || "")}"></label>`;
  }

  function applicationStageLabel(value) {
    const stage = APPLICATION_STAGE_OPTIONS.find((item) => item.value === value);
    return stage?.label || "Applied";
  }

  function applicationStageTone(value) {
    const stage = APPLICATION_STAGE_OPTIONS.find((item) => item.value === value);
    return stage?.tone || "blue";
  }

  function applicationStatusFromStage(value) {
    if (value === "offer") return "successful";
    if (value === "rejected") return "rejected";
    if (value === "withdrawn") return "withdrawn";
    return "active";
  }

  function applicationStatusLabel(value) {
    return {
      active: "Active",
      successful: "Successful",
      rejected: "Rejected",
      withdrawn: "Withdrawn",
      archived: "Archived"
    }[String(value || "").toLowerCase()] || "Active";
  }

  function applicationScoreMarkup(value) {
    return `<span class="scan-history-score-pill">${escapeHtml(formatScanHistoryScore(value))}</span>`;
  }

  function formatApplicationDate(value) {
    return value ? formatDate(value) : "--";
  }

  function applicationDetailDomId(applicationId) {
    return `application-detail-${String(applicationId || "application").replace(/[^A-Za-z0-9_-]+/g, "-")}`;
  }

  function renderPlanNamePill(name) {
    const key = (name || "").toLowerCase().replace(/\s+/g, "-");
    const colors = {
      free: "plan-pill-free",
      starter: "plan-pill-starter",
      plus: "plan-pill-plus",
      pro: "plan-pill-pro",
    };
    const cls = colors[key] || colors[key.split("-")[0]] || "plan-pill-free";
    return `<span class="plan-name-pill ${cls}">${escapeHtml(name)}</span>`;
  }

  function renderScanTypePills(scansStr) {
    if (!scansStr || scansStr === "—") return `<span>${escapeHtml(scansStr || "—")}</span>`;
    return scansStr.split(",").map(s => {
      const label = s.trim();
      const key = label.toLowerCase().replace(/\s+/g, "-");
      const cls = key.includes("quick") ? "scan-pill-quick" : key.includes("profile") ? "scan-pill-profile" : key.includes("application") ? "scan-pill-app" : "scan-pill-quick";
      return `<span class="scan-type-pill ${cls}">${escapeHtml(label)}</span>`;
    }).join("");
  }

  function renderSubscriptionPill(status, account = null) {
    const presentation = subscriptionStatusPresentation(status, account);
    const cls = presentation.tone === "active" ? "sub-pill-active" : presentation.tone === "inactive" ? "sub-pill-none" : "sub-pill-other";
    return `<span class="subscription-pill ${cls}">${escapeHtml(presentation.label)}</span>`;
  }

  function subscriptionStatusPresentation(statusValue, account = null) {
    const status = account?.billing_review_required ? "billing_review" : String(statusValue || "none").trim().toLowerCase();
    const presentations = {
      active: { label: "Active", tone: "active", message: "Paid access is active." },
      trialing: { label: "Trial period", tone: "active", message: "Paid access is active during your trial." },
      past_due: { label: "Payment needs attention", tone: "attention", message: "Paid access is paused until Stripe confirms payment recovery. Use Manage billing to review your payment method." },
      unpaid: { label: "Payment needs attention", tone: "attention", message: "Paid access is paused. Use Manage billing to resolve the unpaid subscription." },
      incomplete: { label: "Payment pending", tone: "attention", message: "Paid access has not started because payment setup is incomplete." },
      incomplete_expired: { label: "Payment setup expired", tone: "inactive", message: "Paid access did not start because payment setup expired." },
      canceled: { label: "Cancelled", tone: "inactive", message: "Paid access is not active." },
      paused: { label: "Paused", tone: "attention", message: "Paid access is paused." },
      not_found: { label: "Billing record needs review", tone: "attention", message: "Paid access is paused while billing records are reviewed." },
      none: { label: "No paid subscription", tone: "inactive", message: "No paid subscription is active." }
    };
    const fallback = presentations[status] || {
      label: "Billing status needs review",
      tone: "attention",
      message: "Paid access is paused while billing status is reviewed."
    };
    return {
      status,
      label: account?.subscription_status_label || fallback.label,
      tone: account?.subscription_status_tone || fallback.tone,
      message: account?.subscription_access_message || fallback.message
    };
  }

  async function renderPlansDashboard() {
    const dashboard = document.getElementById("plansDashboard");
    if (!dashboard) return;
    const routes = getNavRoutes();
    renderDashboardLoadingSkeleton(dashboard, "Loading your plan.", {
      metricCount: 4,
      panelCount: 3
    });

    const session = await getSiteUser();
    if (!session) {
      dashboard.innerHTML = `
        <section class="auth-wall">
          <span class="eyebrow">Protected account area</span>
          <h1>Log in to view your plan.</h1>
          <div class="hero-actions">
            <a class="button primary dark" href="${routes.login}">Go to login</a>
          </div>
        </section>
      `;
      return;
    }

    const token = window.RoleSiftAuth ? await window.RoleSiftAuth.getAccessToken() : "";
    if (!token) {
      dashboard.innerHTML = `
        <section class="auth-wall">
          <span class="eyebrow">Plans unavailable</span>
          <h1>No active session found.</h1>
          <div class="hero-actions">
            <a class="button primary dark" href="${routes.login}">Log in</a>
          </div>
        </section>
      `;
      return;
    }

    const account = await fetchAccountStatus(token);
    if (!account?.ok) {
      dashboard.innerHTML = `
        <section class="auth-wall">
          <span class="eyebrow">Plans unavailable</span>
          <h1>Could not load your plan details.</h1>
          <p>${escapeHtml(account?.message || "Refresh the page or log in again.")}</p>
          <div class="hero-actions">
            <a class="button primary dark" href="${routes.dashboard}">Back to dashboard</a>
          </div>
        </section>
      `;
      return;
    }

    const planName = billingAwarePlanName(account);
    const creditsLabel = account.scanQuota ? `${account.scanQuota.remaining} scans remaining this billing period` : typeof account.credits_remaining === "number"
      ? `${account.credits_remaining} remaining`
      : "—";
    const allowanceLabel = typeof account.credits_allowance === "number"
      ? `${account.credits_allowance} included`
      : "—";
    const allowedScans = formatAllowedScanTypes(account.allowed_scan_types);
    const statusMessage = pricingStatusMessage(account);

    renderDashboardSidebarAccountFromAccount(session, account);
    dashboard.innerHTML = `
      <section class="dashboard-head">
        <div>
          <h1 class="dashboard-head-title-with-icon"><span class="dashboard-head-title-icon">${withTitleIconGradient(SIDEBAR_ICONS.pricing, "ig-plans")}</span>Plans</h1>
          <p>Your current plan, credit allowance, and scan access.</p>
        </div>
      </section>

      <section class="dashboard-cards">
        <article class="dashboard-card">
          <div class="dashboard-card-header">
            <h2>Current plan</h2>
            <button class="button secondary light" type="button" data-manage-billing>Manage billing</button>
          </div>
          <div class="stack-list">
            <div><span>Plan</span><b>${renderPlanNamePill(planName)}</b></div>
            <div><span>Credits remaining</span><b>${escapeHtml(creditsLabel)}</b></div>
            <div><span>Allowance</span><b>${escapeHtml(allowanceLabel)}</b></div>
            <div><span>Included scans</span><b>${renderScanTypePills(allowedScans)}</b></div>
            <div><span>Subscription</span><b>${renderSubscriptionPill(account.subscription_status || "none", account)}</b></div>
          </div>
          ${statusMessage ? `<p class="dashboard-plan-status-note">${escapeHtml(statusMessage)}</p>` : ""}
        </article>
      </section>

      <section class="dashboard-plan-upgrade-section">
        <h2 class="dashboard-plan-upgrade-title">Upgrade your plan</h2>
        <div class="dashboard-plan-cards">
          ${renderDashboardPlanCards(normalizeSitePlan(account.plan), routes)}
        </div>
      </section>
    `;
    initBillingPortalButton();
  }

  function renderDashboardPlanCards(currentPlanKey, routes) {
    const plans = getPlans();
    const currentRank = PLAN_ORDER[currentPlanKey] ?? 0;
    const checkIcon = `<svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M2 7l3.5 3.5L12 3" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const lockIcon = `<svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><rect x="2" y="5.5" width="8" height="5.5" rx="1.5" stroke="currentColor" stroke-width="1.3"/><path d="M4 5.5V4a2 2 0 1 1 4 0v1.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`;
    return plans.map((plan) => {
      const planRank = PLAN_ORDER[plan.key] ?? 0;
      const isCurrent = planRank === currentRank;
      const isBelow = planRank < currentRank;
      const isFeatured = plan.featured;
      const unlocked = Array.isArray(plan.unlocked) ? plan.unlocked : [];
      const locked = Array.isArray(plan.locked) ? plan.locked : [];
      let btnHtml;
      if (isCurrent) {
        btnHtml = `<button class="dpc-btn dpc-btn-current" disabled aria-disabled="true">Your current plan</button>`;
      } else if (isBelow) {
        btnHtml = `<button class="dpc-btn dpc-btn-disabled" disabled aria-disabled="true">Included in your plan</button>`;
      } else {
        btnHtml = `<a class="dpc-btn dpc-btn-upgrade" href="${escapeHtml(routes.pricing)}">Upgrade to ${escapeHtml(plan.name)}</a>`;
      }
      return `
        <article class="dpc-card${isFeatured ? " dpc-card-featured" : ""}${isCurrent ? " dpc-card-current" : ""}">
          <div class="dpc-card-top">
            <span class="dpc-plan-name">${escapeHtml(plan.name)}</span>
            ${isFeatured ? `<span class="dpc-badge">Popular</span>` : ""}
          </div>
          <div class="dpc-price">${escapeHtml(String(plan.price || "£0").replace(/\/mo$/, ""))}<span class="dpc-price-period">/mo</span></div>
          <p class="dpc-outcome">${escapeHtml(plan.outcome || plan.decision || "")}</p>
          <p class="dpc-allowance">${escapeHtml(plan.allowance || "")}</p>
          ${btnHtml}
          <ul class="dpc-features">
            ${unlocked.map((f) => `<li class="dpc-feature-on">${checkIcon}<span>${escapeHtml(f)}</span></li>`).join("")}
            ${locked.map((f) => `<li class="dpc-feature-off">${lockIcon}<span>${escapeHtml(f)}</span></li>`).join("")}
          </ul>
        </article>
      `;
    }).join("");
  }

  const PLAYBOOK_CONFIG = window.RoleSiftRolePathConfig || window.RoleSiftPlaybookConfig || {};
  const PLAYBOOK_STEPS = Array.isArray(PLAYBOOK_CONFIG.APPLICATION_PLAYBOOK_STEPS)
    ? PLAYBOOK_CONFIG.APPLICATION_PLAYBOOK_STEPS
    : [];
  const PLAYBOOK_CREDIT_COSTS = PLAYBOOK_CONFIG.APPLICATION_PLAYBOOK_CREDIT_COSTS || {};
  const PLAYBOOK_ACTION_LABELS = PLAYBOOK_CONFIG.APPLICATION_PLAYBOOK_ACTION_LABELS || {};
  const PLAYBOOK_STEP_STATUS_LABELS = {
    not_started: "Not Started",
    in_progress: "In Progress",
    done: "Done",
    optional: "Optional"
  };

  function setRolePathState(nextState) {
    window.__rolesiftRolePathState = nextState;
    window.__rolesiftPlaybookState = nextState;
    return nextState;
  }

  async function renderApplicationRolePathDashboard() {
    const dashboard = document.getElementById("applicationRolePathDashboard") || document.getElementById("applicationPlaybookDashboard");
    if (!dashboard) return;
    if (!rolePathUiEnabled()) {
      dashboard.innerHTML = "";
      return;
    }
    const routes = getNavRoutes();
    renderDashboardLoadingSkeleton(dashboard, "Loading RolePath.", {
      metricCount: 4,
      panelCount: 4,
      widePanels: [1, 2]
    });

    // Dev preview: when running on dev-playbook.html with a developer session,
    // skip auth + API calls and render the real RolePath UI with mock data so
    // reviewers can see the production layout end-to-end without a live session.
    const isDevRolePathPreview = document.body?.classList?.contains("developer-auth-ready") && isCurrentPage("dev-playbook.html");
    if (isDevRolePathPreview) {
      const mock = buildDevRolePathMockData();
      const options = playbookContextOptions(mock.scans, mock.applications);
      decorateRolePathOptionsWithProgress(options, mock.payloads);
      setRolePathState({
        token: "dev-mock-token",
        scans: mock.scans,
        applications: mock.applications,
        options,
        selectedValue: "",
        payload: null,
        loadingContext: false,
        playbookAvailable: true,
        statusMessage: "",
        statusError: false,
        devMode: true,
        devPayloads: mock.payloads
      });
      dashboard.innerHTML = `
        <section class="dashboard-head playbook-head">
          <div>
            <h1 class="dashboard-head-title-with-icon"><span class="dashboard-head-title-icon">${withTitleIconGradient(SIDEBAR_ICONS.playbook, "ig-playbook")}</span>RolePath</h1>
            <p>Pick one saved role and turn the scan result into a clear application plan.</p>
          </div>
          <div class="dashboard-head-actions" aria-label="RolePath actions">
            <a class="button primary blue" href="${routes.scanHistory}">Open Scan History</a>
            <a class="button secondary light ghost" href="${routes.applications}">Open RoleTracker</a>
          </div>
        </section>
        <section class="playbook-selector-card dashboard-card" data-playbook-picker-card>
          <div class="playbook-selector-copy">
            <div class="playbook-selector-copy-text">
              <span class="playbook-selected-job-pill">Choose a scan or application</span>
              <p>The guidance below stays tied to one role, so it can tell you what to do next instead of giving generic career advice.</p>
            </div>
            <button type="button" class="playbook-picker-toggle" data-playbook-picker-toggle aria-expanded="true" aria-label="Collapse role picker">
              <span class="playbook-picker-toggle-label">Hide</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
            </button>
          </div>
          <div class="playbook-picker-body" data-playbook-picker-body>
            ${renderRolePathSelector(options, window.__rolesiftRolePathState.selectedValue)}
          </div>
        </section>
        <p id="playbookStatus" class="dashboard-note playbook-status" role="status" aria-live="polite" hidden></p>
        <div id="playbookDetail" class="playbook-detail" aria-live="polite"></div>
      `;
      bindApplicationRolePathControls(dashboard);
      await loadSelectedApplicationRolePath();
      return;
    }

    const session = await getSiteUser();
    if (!session) {
      dashboard.innerHTML = `
        <section class="auth-wall">
          <span class="eyebrow">Protected account area</span>
          <h1>Log in to open your RolePath.</h1>
          <p>RolePaths are built from your saved scans and applications, and only load after a private session is available.</p>
          <div class="hero-actions">
            <a class="button primary dark" href="${routes.login}">Go to Login</a>
          </div>
        </section>
      `;
      return;
    }

    const token = window.RoleSiftAuth ? await window.RoleSiftAuth.getAccessToken() : "";
    if (!token) {
      dashboard.innerHTML = `
        <section class="auth-wall">
          <span class="eyebrow">RolePath unavailable</span>
          <h1>No active Supabase user session is loaded.</h1>
          <p>Log in again to build a playbook from private scan and application records.</p>
          <div class="hero-actions">
            <a class="button primary dark" href="${routes.login}">Log in as a User</a>
          </div>
        </section>
      `;
      return;
    }

    const [scanPayload, applicationPayload] = await Promise.all([
      fetchScanHistory(token, { limit: 100 }),
      fetchApplications(token, { limit: 100 })
    ]);

    if (!scanPayload?.ok && !applicationPayload?.ok) {
      dashboard.innerHTML = `
        <section class="auth-wall">
          <span class="eyebrow">RolePath unavailable</span>
          <h1>RoleSift could not load your saved roles.</h1>
          <p>${escapeHtml(scanPayload?.message || applicationPayload?.message || "Refresh the page, log in again, or check that the RoleSift API server is running.")}</p>
          <div class="hero-actions">
            <a class="button primary dark" href="${routes.dashboard}">Back to Dashboard</a>
            <a class="button secondary light" href="${routes.contact}">Contact Support</a>
          </div>
        </section>
      `;
      return;
    }

    const scans = scanPayload?.ok && Array.isArray(scanPayload.scans) ? scanPayload.scans : [];
    const applications = applicationPayload?.ok && Array.isArray(applicationPayload.applications) ? applicationPayload.applications : [];
    const options = playbookContextOptions(scans, applications);
    setRolePathState({
      token,
      scans,
      applications,
      options,
      selectedValue: options[0]?.value || "",
      payload: null,
      loadingContext: false,
      playbookAvailable: true,
      statusMessage: "",
      statusError: false
    });

    dashboard.innerHTML = `
      <section class="dashboard-head playbook-head">
        <div>
          <h1 class="dashboard-head-title-with-icon"><span class="dashboard-head-title-icon">${withTitleIconGradient(SIDEBAR_ICONS.playbook, "ig-playbook")}</span>RolePath</h1>
          <p>Pick one saved role and turn the scan result into a clear application plan.</p>
        </div>
        <div class="dashboard-head-actions" aria-label="RolePath actions">
          <a class="button primary blue" href="${routes.scanHistory}">Open Scan History</a>
          <a class="button secondary light ghost" href="${routes.applications}">Open RoleTracker</a>
        </div>
      </section>

      <section class="playbook-selector-card dashboard-card" data-playbook-picker-card>
        <div class="playbook-selector-copy">
          <div class="playbook-selector-copy-text">
            <span class="playbook-selected-job-pill">Choose a scan or application</span>
            <p>The guidance below stays tied to one role, so it can tell you what to do next instead of giving generic career advice.</p>
          </div>
          <button type="button" class="playbook-picker-toggle" data-playbook-picker-toggle aria-expanded="true" aria-label="Collapse role picker">
            <span class="playbook-picker-toggle-label">Hide</span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
          </button>
        </div>
        <div class="playbook-picker-body" data-playbook-picker-body>
          ${options.length ? renderRolePathSelector(options, window.__rolesiftRolePathState.selectedValue) : ""}
        </div>
      </section>

      <p id="playbookStatus" class="dashboard-note playbook-status" role="status" aria-live="polite" hidden></p>
      <div id="playbookDetail" class="playbook-detail" aria-live="polite"></div>
    `;

    bindApplicationRolePathControls(dashboard);
    if (!options.length) {
      renderApplicationRolePathEmptyState();
      return;
    }
    await loadSelectedApplicationRolePath();
  }

  async function renderApplicationPlaybookDashboard() {
    return renderApplicationRolePathDashboard();
  }

  function buildDevRolePathMockData() {
    const scans = [
      {
        id: "1",
        job_title: "Finance Graduate Scheme",
        company: "Goldman Sachs",
        source_url: "https://linkedin.com/jobs/1",
        source_domain: "linkedin.com",
        score: 82,
        verdict: "apply",
        recommended_action: "apply",
        recommendation: "apply",
        result_summary: "Strong match for this Finance Graduate Scheme. Your Economics background and analytical profile align well with Goldman Sachs' requirements.",
        biggest_blocker: "",
        key_requirements: ["Financial modelling", "Excel & data analysis", "Stakeholder communication", "Economics degree (2:1+)"],
        matched_skills: ["Financial modelling", "Excel & data analysis", "Stakeholder communication"],
        missing_skills: ["Bloomberg Terminal experience", "Python/VBA scripting"],
        tailoring_advice: [
          "Quantify academic achievements with specific grades or rankings",
          "Highlight any internship or work experience in finance",
          "Reference Goldman Sachs' graduate scheme specifically in your cover letter"
        ]
      },
      {
        id: "2",
        job_title: "Marketing Executive",
        company: "Unilever",
        source_url: "",
        source_domain: "indeed.com",
        score: 61,
        verdict: "tailor",
        recommended_action: "tailor",
        recommendation: "apply_after_tailoring",
        result_summary: "Moderate match — the role is achievable but your profile needs some tailoring to emphasise marketing-specific experience.",
        biggest_blocker: "No direct marketing work experience mentioned.",
        key_requirements: ["Campaign management", "CRM tools", "Consumer insights"],
        matched_skills: ["Analytical thinking", "Written communication"],
        missing_skills: ["Campaign management experience", "CRM tools (Salesforce, HubSpot)", "Consumer insights / market research"],
        tailoring_advice: [
          "Lead with any marketing projects or societies",
          "Mention consumer-facing roles even if part-time",
          "Frame Economics degree around market analysis"
        ]
      },
      {
        id: "3",
        job_title: "Software Engineer",
        company: "Google",
        source_url: "",
        source_domain: "",
        score: 38,
        verdict: "skip",
        recommended_action: "skip",
        recommendation: "skip",
        result_summary: "Weak match — this Software Engineer role requires technical skills that are not reflected in the current profile.",
        biggest_blocker: "No programming languages listed in profile.",
        key_requirements: ["Python / Java / Go proficiency", "Systems design", "API development"],
        matched_skills: ["Problem-solving mindset"],
        missing_skills: ["Python / Java / Go proficiency", "Systems design experience", "API development"],
        tailoring_advice: [
          "Complete a short Python or web dev course before applying to tech roles",
          "Build 1–2 portfolio projects to demonstrate practical coding ability"
        ]
      },
      {
        id: "4",
        job_title: "Data Analyst",
        company: "KPMG",
        source_url: "https://kpmg.com/jobs/4",
        source_domain: "kpmg.com",
        score: 74,
        verdict: "apply",
        recommended_action: "apply",
        recommendation: "apply",
        result_summary: "Good match for this Data Analyst role at KPMG. Strong quantitative background and analytical skills are well-aligned.",
        biggest_blocker: "",
        key_requirements: ["Data analysis & Excel", "SQL", "Report writing"],
        matched_skills: ["Data analysis & Excel", "Economics / quantitative background", "Report writing"],
        missing_skills: ["SQL proficiency", "Power BI or Tableau"],
        tailoring_advice: [
          "Highlight any data-heavy coursework or dissertation",
          "Mention Excel modelling in detail",
          "Reference KPMG's consulting environment in your cover letter"
        ]
      },
      {
        id: "5",
        job_title: "Business Analyst Graduate",
        company: "Deloitte",
        source_url: "",
        source_domain: "deloitte.com",
        score: 55,
        verdict: "tailor",
        recommended_action: "tailor",
        recommendation: "apply_after_tailoring",
        result_summary: "Moderate match for this Deloitte Business Analyst Graduate role. Core consulting skills present but more business context needed.",
        biggest_blocker: "No consulting or business analysis internship mentioned.",
        key_requirements: ["Process mapping", "Requirements gathering", "Agile"],
        matched_skills: ["Analytical mindset", "Written and verbal communication"],
        missing_skills: ["Process mapping experience", "Requirements gathering", "Agile / project management exposure"],
        tailoring_advice: [
          "Emphasise any group projects involving process improvement",
          "Reference Deloitte's industry focus areas (tech, finance, public sector)"
        ]
      }
    ];
    const applications = [];
    const baseStepStatuses = [
      { step_key: "understand_role", status: "done" },
      { step_key: "tailor_cv", status: "done" },
      { step_key: "cover_letter_answers", status: "in_progress" }
    ];
    const payloads = scans.reduce((acc, scan, idx) => {
      acc[`scan:${scan.id}`] = {
        ok: true,
        context: {
          context_type: "scan",
          context_id: scan.id,
          scan,
          application: null
        },
        step_statuses: idx === 0 ? baseStepStatuses : [
          { step_key: "understand_role", status: idx % 2 === 0 ? "done" : "in_progress" }
        ]
      };
      return acc;
    }, {});
    return { scans, applications, payloads };
  }

  function renderDevRolePathPreviewLegacy(dashboard, routes) {
    const checkIcon = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="5 12 10 17 19 8"/></svg>`;
    const playbookIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h10a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4V4z"/><line x1="8" y1="8" x2="14" y2="8"/><line x1="8" y1="11" x2="12" y2="11"/></svg>`;
    dashboard.innerHTML = `
      <section class="dashboard-head playbook-head">
        <div>
          <h1 class="dashboard-head-title-with-icon"><span class="dashboard-head-title-icon">${withTitleIconGradient(SIDEBAR_ICONS.playbook, "ig-playbook")}</span>RolePath</h1>
          <p>Pick one saved role and turn the scan result into a clear application plan.</p>
        </div>
        <div class="dashboard-head-actions" aria-label="RolePath actions">
          <a class="button primary blue" href="${routes.scanHistory}">Open Scan History</a>
          <a class="button secondary light ghost" href="${routes.applications}">Open RoleTracker</a>
        </div>
      </section>
      <section class="playbook-selector-card dashboard-card">
        <div class="playbook-selector-copy">
          <span class="playbook-selected-job-pill">Choose a scan or application</span>
          <p>The guidance below stays tied to one role, so it can tell you what to do next instead of giving generic career advice.</p>
        </div>
        <label class="playbook-selector-label">
          <span>Saved role</span>
          <select disabled>
            <option>Wealth Insights Graduate Programme · Northfield Capital</option>
          </select>
        </label>
      </section>
      <div class="application-playbook-preview product-flow-card playbook-card dashboard-card">
        <div class="playbook-card-head">
          <div class="playbook-title">
            <span class="playbook-icon" aria-hidden="true">${playbookIcon}</span>
            <strong>RolePath</strong>
          </div>
          <span class="playbook-count">3 of 5 steps complete</span>
        </div>
        <div class="playbook-context">
          <span class="playbook-context-label">Building plan for</span>
          <strong class="playbook-context-role">Wealth Insights Graduate Programme · Northfield Capital</strong>
        </div>
        <div class="playbook-progress" aria-hidden="true">
          <span class="playbook-progress-bar"><span class="playbook-progress-fill" style="width: 60%"></span></span>
          <span class="playbook-progress-label">60% complete</span>
        </div>
        <ol class="playbook-step-list" role="list">
          <li class="playbook-step is-complete">
            <span class="playbook-step-marker" aria-hidden="true">${checkIcon}</span>
            <div class="playbook-step-body">
              <strong>Research the role</strong>
              <p>Read the job description, recent news on Northfield Capital, and Glassdoor signals for the graduate scheme.</p>
              <span class="playbook-step-meta">Estimated 20–30 min · Done 22 May</span>
            </div>
          </li>
          <li class="playbook-step is-complete">
            <span class="playbook-step-marker" aria-hidden="true">${checkIcon}</span>
            <div class="playbook-step-body">
              <strong>Sharpen your CV for this role</strong>
              <p>Highlight the two strongest fit signals from the scan — quantitative analysis and stakeholder-facing experience.</p>
              <span class="playbook-step-meta">Estimated 25 min · Done 23 May</span>
            </div>
          </li>
          <li class="playbook-step is-complete">
            <span class="playbook-step-marker" aria-hidden="true">${checkIcon}</span>
            <div class="playbook-step-body">
              <strong>Address the biggest blocker</strong>
              <p>Add a short cover-letter line that closes the "CRM exposure" gap flagged by the scan.</p>
              <span class="playbook-step-meta">Estimated 15 min · Done 23 May</span>
            </div>
          </li>
          <li class="playbook-step is-current">
            <span class="playbook-step-marker" aria-hidden="true">4</span>
            <div class="playbook-step-body">
              <strong>Prepare interview questions</strong>
              <p>Draft three questions about the rotation structure and the team's research output for round one.</p>
              <span class="playbook-step-meta">Estimated 20 min · In progress</span>
            </div>
          </li>
          <li class="playbook-step">
            <span class="playbook-step-marker" aria-hidden="true">5</span>
            <div class="playbook-step-body">
              <strong>Submit &amp; log in RoleTracker</strong>
              <p>Upload the tailored CV, hit apply, and mark the application complete so the deadline appears on your tracker.</p>
              <span class="playbook-step-meta">Estimated 10 min · Up next</span>
            </div>
          </li>
        </ol>
      </div>
    `;
  }

  function computeRolePathProgressPct(stepStatuses) {
    const total = PLAYBOOK_STEPS.length;
    if (!total || !Array.isArray(stepStatuses)) return 0;
    const done = stepStatuses.filter((s) => s?.status === "done").length;
    return Math.round((done / total) * 100);
  }

  function decorateRolePathOptionsWithProgress(options, devPayloads) {
    if (!Array.isArray(options) || !devPayloads) return;
    options.forEach((opt) => {
      const payload = devPayloads[opt.value];
      opt.progress = payload ? computeRolePathProgressPct(payload.step_statuses) : 0;
    });
  }

  function playbookContextOptions(scans = [], applications = []) {
    const applicationOptions = applications
      .filter((application) => application?.id)
      .map((application) => ({
        type: "application",
        id: application.id,
        value: `application:${application.id}`,
        label: `${application.job_title || "Untitled role"}${application.company ? ` - ${application.company}` : ""}`,
        meta: `RoleTracker · ${applicationStageLabel(application.current_stage)}`,
        score: Number.isFinite(Number(application.score ?? application.scan_overall_score))
          ? Number(application.score ?? application.scan_overall_score)
          : null,
        progress: 0
      }));
    const scanOptions = scans
      .filter((scan) => scan?.id)
      .map((scan) => ({
        type: "scan",
        id: scan.id,
        value: `scan:${scan.id}`,
        label: `${getDisplayJobTitle(scan)}${getDisplayCompany(scan) ? ` - ${getDisplayCompany(scan)}` : ""}`,
        meta: `Scan · ${recommendationLabel(scan.recommended_action || scan.recommendation)}`,
        score: Number.isFinite(Number(scan.overall_score ?? scan.score)) ? Number(scan.overall_score ?? scan.score) : null,
        progress: 0
      }));
    return [...applicationOptions, ...scanOptions];
  }

  function renderRolePathSelector(options = [], selectedValue = "") {
    const rows = options.map((option) => {
      const isSelected = option.value === selectedValue;
      const [sourceLabel, statusLabel] = String(option.meta || "").split(" · ").map((part) => part.trim());
      const sourcePill = sourceLabel ? `<span class="playbook-source-pill ${option.type === "application" ? "is-application" : "is-scan"}">${escapeHtml(sourceLabel)}</span>` : "";
      const statusPill = statusLabel ? `<span class="playbook-status-pill">${escapeHtml(statusLabel)}</span>` : "";
      const [roleTitle, companyPart = ""] = String(option.label || "").split(" - ").map((part) => part.trim());
      const rawScore = Number.isFinite(option.score) ? option.score : null;
      return `
        <tr class="playbook-context-row ${isSelected ? "is-selected" : ""}" data-playbook-context-row data-playbook-context-value="${escapeHtml(option.value)}" data-playbook-context-score="${rawScore == null ? "" : String(rawScore)}" tabindex="0" role="row" aria-selected="${isSelected ? "true" : "false"}">
          <td class="playbook-context-cell role-cell">
            <div class="playbook-context-role">
              <strong>${escapeHtml(roleTitle || option.label)}</strong>
              ${companyPart ? `<span>${escapeHtml(companyPart)}</span>` : ""}
            </div>
          </td>
          <td class="playbook-context-cell source-cell">${sourcePill}</td>
          <td class="playbook-context-cell status-cell">${statusPill}</td>
          <td class="playbook-context-cell score-cell">${rawScore != null ? `<span class="scan-history-score-pill tone-${scoreTone(rawScore)}">${rawScore}</span>` : `<span class="playbook-score-empty">—</span>`}</td>
          <td class="playbook-context-cell progress-cell">${(() => {
            const pct = Number.isFinite(option.progress) ? Math.max(0, Math.min(100, Math.round(option.progress))) : 0;
            return `
              <div class="playbook-context-progress" title="${pct}% of RolePath steps done">
                <div class="playbook-context-progress-track"><div class="playbook-context-progress-fill" style="width:${pct}%"></div></div>
                <span class="playbook-context-progress-label">${pct}%</span>
              </div>
            `;
          })()}</td>
          <td class="playbook-context-cell pick-cell">
            <span class="playbook-context-pick" aria-hidden="true">${isSelected ? "Selected" : "Select"}</span>
          </td>
        </tr>
      `;
    }).join("");
    // Hidden native select keeps existing change-event wiring + form semantics intact.
    const hiddenSelect = `<select id="playbookContextSelect" name="playbook_context" data-playbook-context-select autocomplete="off" hidden aria-hidden="true">${options.map((option) => renderRolePathOption(option, selectedValue)).join("")}</select>`;
    const filterIcon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>`;
    return `
      <div class="playbook-context-picker" data-playbook-context-picker>
        <div class="scan-history-filters playbook-context-filters" aria-label="Filter saved roles">
          <label class="scan-history-search-label">
            Search
            <input type="search" data-playbook-context-search placeholder="Company or job title" autocomplete="off">
          </label>
          <div class="scan-history-filter-controls">
            <div class="scan-history-filter-wrap">
              <button class="scan-history-icon-btn" type="button" data-playbook-filter-toggle aria-expanded="false" aria-label="Filter saved roles by score" title="Filter by score">${filterIcon}</button>
              <div class="scan-history-dropdown-panel" data-playbook-filter-panel hidden>
                <div class="scan-dropdown-header">
                  <span>Score</span>
                  <button class="scan-filter-reset-btn" type="button" data-playbook-filter-reset>Reset</button>
                </div>
                <div class="scan-filter-group">
                  <label class="scan-filter-option"><input type="radio" name="playbook-score-filter" data-playbook-score value="" checked><span>All scores</span></label>
                  <label class="scan-filter-option"><input type="radio" name="playbook-score-filter" data-playbook-score value="80"><span>80+ strong fits</span></label>
                  <label class="scan-filter-option"><input type="radio" name="playbook-score-filter" data-playbook-score value="60"><span>60+ possible fits</span></label>
                  <label class="scan-filter-option"><input type="radio" name="playbook-score-filter" data-playbook-score value="0-59"><span>Below 60</span></label>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="playbook-context-table-wrap">
          <table class="playbook-context-table">
            <thead>
              <tr>
                <th scope="col">Role</th>
                <th scope="col">Source</th>
                <th scope="col">Status</th>
                <th scope="col">Score</th>
                <th scope="col">Progress</th>
                <th scope="col"><span class="visually-hidden">Select</span></th>
              </tr>
            </thead>
            <tbody data-playbook-context-tbody>
              ${rows || `<tr class="playbook-context-empty"><td colspan="6">No saved scans or applications yet.</td></tr>`}
            </tbody>
          </table>
        </div>
        ${hiddenSelect}
      </div>
    `;
  }

  function renderRolePathOption(option, selectedValue) {
    return `<option value="${escapeHtml(option.value)}" ${option.value === selectedValue ? "selected" : ""}>${escapeHtml(option.label)} (${escapeHtml(option.meta)})</option>`;
  }

  function bindApplicationRolePathControls(root) {
    root.addEventListener("change", async (event) => {
      const select = event.target.closest("[data-playbook-context-select]");
      if (select) {
        const state = window.__rolesiftRolePathState;
        if (state) state.selectedValue = select.value;
        await loadSelectedApplicationRolePath();
        return;
      }
      const statusSelect = event.target.closest("[data-playbook-status-select]");
      if (statusSelect) {
        await saveApplicationRolePathStepStatus(statusSelect.dataset.playbookStatusSelect, statusSelect.value);
      }
    });

    root.addEventListener("submit", async (event) => {
      const form = event.target.closest("[data-playbook-application-form]");
      if (!form) return;
      event.preventDefault();
      await handleRolePathApplicationFormSubmit(form);
    });

    root.addEventListener("click", async (event) => {
      const pickerToggle = event.target.closest("[data-playbook-picker-toggle]");
      if (pickerToggle) {
        const card = pickerToggle.closest("[data-playbook-picker-card]");
        if (card) {
          const collapsed = card.classList.toggle("is-collapsed");
          pickerToggle.setAttribute("aria-expanded", collapsed ? "false" : "true");
          pickerToggle.setAttribute("aria-label", collapsed ? "Expand role picker" : "Collapse role picker");
          const label = pickerToggle.querySelector(".playbook-picker-toggle-label");
          if (label) label.textContent = collapsed ? "Show" : "Hide";
        }
        return;
      }
      const saveProgressButton = event.target.closest("[data-playbook-save-progress]");
      if (saveProgressButton) {
        const originalText = saveProgressButton.textContent;
        saveProgressButton.disabled = true;
        saveProgressButton.textContent = "Saving…";
        // Step updates persist as they happen; this confirms the latest state.
        await new Promise((r) => setTimeout(r, 300));
        saveProgressButton.disabled = false;
        saveProgressButton.textContent = originalText;
        showRolePathStatus("RolePath progress saved.");
        return;
      }
      const updateButton = event.target.closest("[data-playbook-step-update]");
      if (updateButton) {
        const stepKey = updateButton.dataset.playbookStepUpdate;
        const select = root.querySelector(`[data-playbook-status-select="${stepKey}"]`);
        const status = select?.value || "not_started";
        await saveApplicationRolePathStepStatus(stepKey, status);
        return;
      }
      const statusButton = event.target.closest("[data-playbook-step-status]");
      if (statusButton) {
        await saveApplicationRolePathStepStatus(statusButton.dataset.playbookStepStatus, statusButton.dataset.playbookStatus || "done");
        return;
      }
      const addApplicationButton = event.target.closest("[data-playbook-add-application]");
      if (addApplicationButton) {
        await handleRolePathAddApplication(addApplicationButton.dataset.playbookAddApplication, addApplicationButton);
        return;
      }
      const contextRow = event.target.closest("[data-playbook-context-row]");
      if (contextRow) {
        const value = contextRow.getAttribute("data-playbook-context-value");
        await selectRolePathContextValue(value);
        return;
      }
      const comingSoon = event.target.closest("[data-playbook-generation-action]");
      if (comingSoon) {
        showRolePathStatus("Detailed generation is planned for Phase 2. No credits have been charged.", false);
      }
    });

    root.addEventListener("keydown", async (event) => {
      const row = event.target.closest("[data-playbook-context-row]");
      if (!row) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        await selectRolePathContextValue(row.getAttribute("data-playbook-context-value"));
      }
    });

    root.addEventListener("input", (event) => {
      const search = event.target.closest("[data-playbook-context-search]");
      if (!search) return;
      filterRolePathContextRows(root);
    });

    const filterToggle = root.querySelector("[data-playbook-filter-toggle]");
    const filterPanel = root.querySelector("[data-playbook-filter-panel]");
    if (filterToggle && filterPanel) {
      const closePanel = () => {
        filterPanel.hidden = true;
        filterToggle.setAttribute("aria-expanded", "false");
      };
      filterToggle.addEventListener("click", (event) => {
        event.stopPropagation();
        const opening = filterPanel.hidden;
        closePanel();
        if (opening) {
          filterPanel.hidden = false;
          filterToggle.setAttribute("aria-expanded", "true");
        }
      });
      filterPanel.addEventListener("click", (event) => event.stopPropagation());
      document.addEventListener("click", closePanel);
      filterPanel.addEventListener("change", (event) => {
        if (event.target.closest("[data-playbook-score]")) {
          filterRolePathContextRows(root);
        }
      });
      filterPanel.querySelector("[data-playbook-filter-reset]")?.addEventListener("click", (event) => {
        event.stopPropagation();
        const defaultRadio = filterPanel.querySelector("[data-playbook-score][value='']");
        if (defaultRadio) defaultRadio.checked = true;
        filterRolePathContextRows(root);
      });
    }
  }

  async function selectRolePathContextValue(value) {
    const state = window.__rolesiftRolePathState;
    if (!state || !value || state.selectedValue === value) return;
    state.selectedValue = value;
    const select = document.querySelector("[data-playbook-context-select]");
    if (select) select.value = value;
    document.querySelectorAll("[data-playbook-context-row]").forEach((row) => {
      const isSelected = row.getAttribute("data-playbook-context-value") === value;
      row.classList.toggle("is-selected", isSelected);
      row.setAttribute("aria-selected", isSelected ? "true" : "false");
      const pick = row.querySelector(".playbook-context-pick");
      if (pick) pick.textContent = isSelected ? "Selected" : "Select";
    });
    await loadSelectedApplicationRolePath();
  }

  function filterRolePathContextRows(root) {
    const searchInput = root.querySelector("[data-playbook-context-search]");
    const query = String(searchInput?.value || "").trim().toLowerCase();
    const scoreRadio = root.querySelector("[data-playbook-score]:checked");
    const scoreFilter = scoreRadio?.value || "";
    const rows = root.querySelectorAll("[data-playbook-context-row]");
    rows.forEach((row) => {
      const text = row.textContent.toLowerCase();
      const matchesQuery = !query || text.includes(query);
      let matchesScore = true;
      if (scoreFilter) {
        const raw = row.getAttribute("data-playbook-context-score");
        const score = raw === "" ? null : Number(raw);
        if (scoreFilter === "0-59") matchesScore = Number.isFinite(score) && score < 60;
        else if (scoreFilter === "60") matchesScore = Number.isFinite(score) && score >= 60;
        else if (scoreFilter === "80") matchesScore = Number.isFinite(score) && score >= 80;
      }
      row.hidden = !(matchesQuery && matchesScore);
    });
  }

  function parseRolePathSelectedValue(value = "") {
    const [type, id] = String(value || "").split(":");
    if (!["scan", "application"].includes(type) || !id) return null;
    return { type, id };
  }

  async function loadSelectedApplicationRolePath() {
    const state = window.__rolesiftRolePathState;
    const detail = document.getElementById("playbookDetail");
    if (!state || !detail) return;
    const selected = parseRolePathSelectedValue(state.selectedValue);
    if (!selected) {
      renderApplicationRolePathEmptyState();
      return;
    }
    state.loadingContext = true;
    detail.innerHTML = `<section class="dashboard-note" role="status" aria-live="polite">Loading this RolePath…</section>`;
    const payload = state.devMode && state.devPayloads
      ? state.devPayloads[state.selectedValue] || { ok: false, message: "Mock RolePath not configured for this option." }
      : await fetchApplicationRolePathContext(state.token, selected.type, selected.id);
    state.loadingContext = false;
    if (!payload?.ok) {
      state.payload = null;
      detail.innerHTML = `
        <section class="empty-state">
          <strong>Could not load this playbook.</strong>
          <p>${escapeHtml(payload?.message || "Try another saved role or refresh the page.")}</p>
        </section>
      `;
      return;
    }
    state.payload = payload;
    state.playbookAvailable = payload.playbook_available !== false;
    renderApplicationRolePathDetail();
  }

  function renderApplicationRolePathEmptyState() {
    const detail = document.getElementById("playbookDetail");
    if (!detail) return;
    const routes = getNavRoutes();
    const state = window.__rolesiftRolePathState;
    const hasOptions = Array.isArray(state?.options) && state.options.length > 0;
    if (hasOptions) {
      detail.innerHTML = `
        <section class="empty-state playbook-empty">
          <strong>Pick a role to start a RolePath.</strong>
          <p>Choose a saved scan from the list above and RoleSift will build a step-by-step plan tied to that role.</p>
        </section>
      `;
      return;
    }
    detail.innerHTML = `
      <section class="empty-state playbook-empty">
        <strong>No saved roles yet.</strong>
        <p>Scan a job or add an application first. Then RoleSift can turn that specific role into a practical playbook.</p>
        <div class="hero-actions">
          <a class="button primary blue" href="${routes.scanHistory}">Open Scan History</a>
          <a class="button secondary light" href="${routes.applications}">Open RoleTracker</a>
        </div>
      </section>
    `;
  }

  function renderApplicationRolePathDetail() {
    const state = window.__rolesiftRolePathState;
    const detail = document.getElementById("playbookDetail");
    if (!state?.payload?.context || !detail) return;
    const view = buildRolePathViewModel(state.payload.context);
    const statuses = playbookStatusMap(state.payload.step_statuses);
    const nextStep = getRolePathNextBestStep(view, statuses);
    const totalSteps = PLAYBOOK_STEPS.length;
    const completedSteps = PLAYBOOK_STEPS.reduce((n, step) => n + ((statuses[step.key] || "not_started") === "done" ? 1 : 0), 0);
    const progressPct = totalSteps ? Math.round((completedSteps / totalSteps) * 100) : 0;
    detail.innerHTML = `
      ${state.playbookAvailable ? "" : `
        <section class="dashboard-note warning playbook-migration-note">
          Progress saving is disabled until the RolePath migration is applied. You can still use the guidance below.
        </section>
      `}
      <section class="playbook-top-grid playbook-top-grid-single">
        ${renderRolePathJobSummary(view, { completedSteps, totalSteps, progressPct })}
      </section>
      <section class="playbook-steps-card dashboard-card wide">
        <div class="scan-history-card-head">
          <div>
            <h2><span class="dashboard-card-icon">${SIDEBAR_ICONS.playbook}</span>Guided Steps</h2>
            <p>Open each section when you are ready. The free guidance tells you what to do; detailed draft generation comes later.</p>
          </div>
        </div>
        <div class="playbook-steps">
          ${(() => {
            // Open the next actionable step: prefer the first in-progress one,
            // otherwise the first not-yet-done one, otherwise fall back to step 1.
            // Honour a one-shot override (used by Add To RoleTracker so the
            // Apply step stays open after re-render) before falling back to
            // status-based heuristics.
            const overrideKey = state.forceOpenStepKey;
            if (overrideKey) state.forceOpenStepKey = "";
            const overrideIdx = overrideKey ? PLAYBOOK_STEPS.findIndex((s) => s.key === overrideKey) : -1;
            const inProgressIdx = PLAYBOOK_STEPS.findIndex((s) => (statuses[s.key] || "not_started") === "in_progress");
            const nextOpenIdx = overrideIdx !== -1
              ? overrideIdx
              : inProgressIdx !== -1
              ? inProgressIdx
              : (() => {
                  // If every step is done, leave them all collapsed.
                  return PLAYBOOK_STEPS.findIndex((s) => (statuses[s.key] || "not_started") !== "done");
                })();
            return PLAYBOOK_STEPS.map((step, index) => renderRolePathStep(step, view, statuses[step.key] || "not_started", index === nextOpenIdx, !state.playbookAvailable)).join("");
          })()}
        </div>
      </section>
    `;
  }

  function buildRolePathViewModel(context = {}) {
    const scan = context.scan || null;
    const application = context.application || null;
    const title = application?.job_title || scan?.job_title || "Untitled role";
    const company = application?.company || scan?.company || "Unknown company";
    const score = application?.score ?? scan?.score ?? null;
    const verdict = scan?.verdict || application?.recommendation || "";
    const sourceUrl = application?.source_url || scan?.source_url || scan?.job_url || "";
    const deadline = application?.deadline || null;
    const stage = application?.current_stage || "";
    const status = application?.status || "";
    const requirements = uniqueDisplayList([
      ...(scan?.key_requirements || []),
      ...(scan?.missing_skills || [])
    ]).slice(0, 5);
    const tailoring = uniqueDisplayList([
      ...(scan?.tailoring_advice || []),
      ...(scan?.matched_skills || [])
    ]).slice(0, 6);
    return {
      contextType: context.context_type,
      contextId: context.context_id,
      scan,
      application,
      title,
      company,
      score,
      verdict,
      sourceUrl,
      sourceDomain: application?.source_domain || scan?.source_domain || shortSourceDomain(sourceUrl),
      deadline,
      stage,
      status,
      notes: application?.notes || "",
      nextStep: application?.next_step || "",
      nextStepDate: application?.next_step_date || null,
      summary: scan?.result_summary || "",
      biggestBlocker: scan?.biggest_blocker || "",
      requirements,
      tailoring,
      matchedSkills: scan?.matched_skills || [],
      missingSkills: scan?.missing_skills || []
    };
  }

  function playbookStatusMap(statuses = []) {
    return (Array.isArray(statuses) ? statuses : []).reduce((map, item) => {
      if (item?.step_key && item?.status) map[item.step_key] = item.status;
      return map;
    }, {});
  }

  function renderRolePathJobSummary(view, progress = {}) {
    const routes = getNavRoutes();
    const sourceHref = safeHttpHref(view.sourceUrl);
    const totalSteps = Number(progress.totalSteps) || 0;
    const completedSteps = Number(progress.completedSteps) || 0;
    const progressPct = Number(progress.progressPct) || 0;
    return `
      <article class="dashboard-card playbook-summary-card">
        <div class="dashboard-card-header">
          <span class="playbook-selected-job-pill">Selected Job</span>
          ${view.contextType === "application" ? `<span class="application-stage-pill tone-${escapeHtml(applicationStageTone(view.stage))}">${escapeHtml(applicationStageLabel(view.stage))}</span>` : `<span class="scan-history-mini-badge private">Saved scan</span>`}
        </div>
        <h3>${escapeHtml(view.title)}</h3>
        <p>${escapeHtml(view.company)}${view.sourceDomain ? ` · ${escapeHtml(view.sourceDomain)}` : ""}</p>
        <div class="stack-list playbook-summary-list">
          <div><span>Verdict</span><b>${escapeHtml(view.verdict ? recommendationLabel(view.verdict) : "Not recorded")}</b></div>
          <div><span>Score</span><b><span class="scan-history-score-pill tone-${scoreTone(view.score)}">${escapeHtml(formatScanHistoryScore(view.score))}</span></b></div>
          <div><span>Status</span><b>${escapeHtml(view.application ? applicationStatusLabel(view.status) : "Not in RoleTracker")}</b></div>
          <div><span>Deadline</span><b>${escapeHtml(view.deadline ? formatDate(view.deadline) : "Not saved")}</b></div>
        </div>
        <div class="playbook-card-actions">
          ${sourceHref ? `<a class="button secondary light" href="${escapeHtml(sourceHref)}" target="_blank" rel="noopener noreferrer">Open Job Link</a>` : ""}
          ${view.scan ? `<a class="button secondary light" href="${routes.scanHistory}#scan=${encodeURIComponent(view.scan.id || "")}">Open Report</a>` : ""}
          <button class="button primary blue" type="button" data-playbook-save-progress>Save Progress</button>
        </div>
        ${totalSteps ? `
          <div class="playbook-progress-inline" aria-label="RolePath progress">
            <div class="playbook-progress-head">
              <span class="playbook-progress-label">Progress</span>
              <span class="playbook-progress-count">${completedSteps} of ${totalSteps} steps · ${progressPct}%</span>
            </div>
            <div class="playbook-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progressPct}">
              <div class="playbook-progress-fill" style="width: ${progressPct}%"></div>
            </div>
          </div>
        ` : ""}
      </article>
    `;
  }

  function getRolePathNextBestStep(view, statuses = {}) {
    const score = Number(view.score);
    const verdict = String(view.verdict || "").toLowerCase();
    if ((Number.isFinite(score) && score < 45) || verdict.includes("skip") || verdict.includes("risk")) {
      return {
        stepKey: "understand_role",
        title: "Decide whether this is worth your time",
        why: view.biggestBlocker || "The saved scan suggests there may be a blocker. Check it before tailoring anything.",
        action: "Review the Role Summary"
      };
    }
    if (!view.deadline && view.application) {
      return {
        stepKey: "apply",
        title: "Save the deadline or next step",
        why: "A tracker only helps if the next action is visible before the application gets lost.",
        action: "Update RoleTracker"
      };
    }
    if (statuses.tailor_cv !== "done") {
      return {
        stepKey: "tailor_cv",
        title: "Tailor your CV before applying",
        why: view.biggestBlocker
          ? `The biggest thing to handle is: ${view.biggestBlocker}`
          : "This role needs visible evidence, not a generic CV.",
        action: "Open CV Step"
      };
    }
    if (view.application && !/^interview_|assessment_centre|online_tests|offer/.test(view.stage || "")) {
      return {
        stepKey: "follow_up",
        title: "Plan the follow-up",
        why: "Once the application is submitted, the useful action is tracking timing and preparing for the next stage.",
        action: "Open Follow-Up Step"
      };
    }
    return {
      stepKey: "interview_prep",
      title: "Prepare evidence for the next stage",
      why: "Use the role requirements to plan examples before an interview or assessment arrives.",
      action: "Open Interview Prep"
    };
  }

  function renderRolePathNextBestStep(view, nextStep) {
    return `
      <article class="dashboard-card playbook-next-card">
        <span class="eyebrow">Your next best step</span>
        <h2>${escapeHtml(nextStep.title)}</h2>
        <p>${escapeHtml(nextStep.why)}</p>
        <div class="playbook-next-action">
          <button class="button primary dark" type="button" data-playbook-step-status="${escapeHtml(nextStep.stepKey)}" data-playbook-status="in_progress">Start This Step</button>
        </div>
      </article>
    `;
  }

  function renderRolePathApplicationControls(view) {
    if (!view.application) {
      return `
        <section class="dashboard-card playbook-tracker-card">
          <div>
            <span class="eyebrow">RoleTracker</span>
            <h2>Add this role before applying</h2>
            <p>Saving the role lets you track the deadline, notes, and follow-up without losing the scan context.</p>
          </div>
          ${view.scan?.id ? `<button class="button primary dark" type="button" data-playbook-add-application="${escapeHtml(view.scan.id)}">Add To RoleTracker</button>` : ""}
        </section>
      `;
    }
    return `
      <section class="dashboard-card playbook-tracker-card">
        <div>
          <span class="eyebrow">RoleTracker</span>
          <h2>Update status and next step</h2>
          <p>Keep the playbook action-focused by saving one visible next step.</p>
        </div>
        <form class="playbook-tracker-form" data-playbook-application-form>
          <label>Stage
            <select name="current_stage" autocomplete="off">${renderApplicationStageOptions(view.stage)}</select>
          </label>
          <label>Deadline
            <input name="deadline" type="date" value="${escapeHtml(view.deadline || "")}" autocomplete="off">
          </label>
          <label class="wide">Next step
            <input name="next_step" maxlength="500" value="${escapeHtml(view.nextStep || "")}" placeholder="Tailor CV, submit application, follow up…" autocomplete="off">
          </label>
          <button class="button primary dark" type="submit">Save Tracker Updates</button>
        </form>
      </section>
    `;
  }

  function renderRolePathStep(step, view, status, open, savingDisabled) {
    return `
      <details class="playbook-step" data-playbook-step="${escapeHtml(step.key)}" ${open ? "open" : ""}>
        <summary>
          <span class="playbook-step-title">
            <span class="playbook-step-number" aria-hidden="true">${PLAYBOOK_STEPS.indexOf(step) + 1}</span>
            <span>
              <strong>${escapeHtml(step.title)}</strong>
              <small>${escapeHtml(step.purpose)}</small>
            </span>
          </span>
          <span class="playbook-status-pill tone-${escapeHtml(status)}">${escapeHtml(PLAYBOOK_STEP_STATUS_LABELS[status] || "Not Started")}</span>
        </summary>
        <div class="playbook-step-body">
          ${renderRolePathIncludedGuidance(step.key, view)}
          ${step.key === "tailor_cv" ? renderRolePathCvConsentHook() : ""}
          ${renderRolePathPaidActions(step)}
          <div class="playbook-step-controls">
            <label>Status
              <select data-playbook-status-select="${escapeHtml(step.key)}" autocomplete="off" ${savingDisabled ? "disabled" : ""}>
                ${Object.keys(PLAYBOOK_STEP_STATUS_LABELS).map((value) => `<option value="${escapeHtml(value)}" ${value === status ? "selected" : ""}>${escapeHtml(PLAYBOOK_STEP_STATUS_LABELS[value])}</option>`).join("")}
              </select>
            </label>
            <button class="button secondary light" type="button" data-playbook-step-update="${escapeHtml(step.key)}" ${savingDisabled ? "disabled" : ""}>Update</button>
            <button class="button primary blue" type="button" data-playbook-step-status="${escapeHtml(step.key)}" data-playbook-status="done" ${savingDisabled ? "disabled" : ""}>Mark Done</button>
          </div>
        </div>
      </details>
    `;
  }

  function renderRolePathIncludedGuidance(stepKey, view) {
    if (stepKey === "understand_role") {
      return `
        <div class="playbook-guidance-grid">
          <section>
            <h3>Role Summary</h3>
            <p>${escapeHtml(view.summary || `${view.company} is hiring for ${view.title}. Use the advert and saved scan to check requirements before investing time.`)}</p>
          </section>
          <section>
            <h3>Top Requirements</h3>
            ${renderRolePathList(view.requirements, ["Read the advert for must-have skills.", "Check location, deadline, and right-to-work details.", "Look for evidence the employer asks for repeatedly."])}
          </section>
          <section>
            <h3>Why This Verdict</h3>
            <p>${escapeHtml(view.biggestBlocker || "No single blocker stands out from the saved scan. Still check the requirements before applying.")}</p>
          </section>
        </div>
      `;
    }
    if (stepKey === "tailor_cv") {
      return `
        <div class="playbook-guidance-grid">
          <section>
            <h3>CV Focus Points</h3>
            ${renderRolePathList(view.tailoring, defaultCvFocus(view))}
          </section>
          <section>
            <h3>Evidence This Role Wants</h3>
            ${renderRolePathList(view.requirements, ["Specific examples that match the job requirements.", "Recent coursework, projects, part-time work, volunteering, or society experience.", "Measurable outcomes where you can state them honestly."])}
          </section>
          <section>
            <h3>Things To Avoid</h3>
            ${renderRolePathList(["Do not add experience you cannot evidence.", "Do not rewrite every section if 2-3 targeted changes would do.", "Do not hide eligibility, deadline, or location questions."], [])}
          </section>
        </div>
      `;
    }
    if (stepKey === "cover_letter_answers") {
      return `
        <div class="playbook-guidance-grid">
          <section>
            <h3>Themes To Cover</h3>
            ${renderRolePathList([
              `Why ${view.company} and this role are a sensible fit for your goals.`,
              "1-2 honest examples that match the strongest requirements.",
              "What you have learned from similar work, study, projects, or activities."
            ], [])}
          </section>
          <section>
            <h3>What The Answer Must Prove</h3>
            ${renderRolePathList(view.requirements, ["You understand the role.", "You can back up your claims.", "You have checked practical fit before applying."])}
          </section>
        </div>
      `;
    }
    if (stepKey === "apply") {
      const routesForStep = getNavRoutes();
      const trackerBlock = view.application
        ? `
          <section class="playbook-apply-tracker">
            <h3>RoleTracker</h3>
            <p>This role is already saved in RoleTracker — update its stage and next step from the RoleTracker page.</p>
            <a class="button secondary light" href="${routesForStep.applications}">Open RoleTracker</a>
          </section>
        `
        : `
          <section class="playbook-apply-tracker">
            <h3>Save To RoleTracker</h3>
            <p>Saving the role lets you track the deadline, notes, and follow-up without losing the scan context.</p>
            ${view.scan?.id ? `<button class="button primary blue" type="button" data-playbook-add-application="${escapeHtml(view.scan.id)}">Add To RoleTracker</button>` : ""}
          </section>
        `;
      return `
        <div class="playbook-guidance-grid">
          <section>
            <h3>Readiness Checklist</h3>
            ${renderRolePathList(["CV tailored to the top requirements.", "Written answers prepared and checked.", "Eligibility, location, and deadline checked.", "Job link opened from the original source.", "Application saved in RoleTracker."], [])}
          </section>
          <section>
            <h3>Before You Submit</h3>
            <p>Slow down for one final check. A strong student application is usually specific, honest, and easy for a recruiter to scan.</p>
          </section>
          ${trackerBlock}
        </div>
      `;
    }
    if (stepKey === "optional_outreach") {
      return `
        <div class="playbook-guidance-grid">
          <section>
            <h3>When Outreach Helps</h3>
            ${renderRolePathList(["You have a specific role question not answered in the advert.", "You have a relevant connection or event follow-up.", "The company invites questions from applicants."], [])}
          </section>
          <section>
            <h3>Etiquette</h3>
            ${renderRolePathList(["Keep it short and relevant.", "Do not message lots of employees.", "Do not ask someone to bypass the process.", "Do not scrape contacts or automate messages."], [])}
          </section>
        </div>
      `;
    }
    if (stepKey === "follow_up") {
      return `
        <div class="playbook-guidance-grid">
          <section>
            <h3>Timing</h3>
            <p>If the employer gives no timeline, wait around 7-10 working days after applying before a short follow-up. If they gave a timeline, respect it.</p>
          </section>
          <section>
            <h3>Follow-Up Checklist</h3>
            ${renderRolePathList(["Confirm you applied for the exact role.", "Keep the message polite and brief.", "Ask for timeline clarification, not a guaranteed answer.", "Record the next step in RoleTracker."], [])}
          </section>
        </div>
      `;
    }
    return `
      <div class="playbook-guidance-grid">
        <section>
          <h3>Likely Interview Themes</h3>
          ${renderRolePathList(view.requirements, ["Motivation for the role.", "Examples of teamwork, communication, and problem solving.", "How your experience connects to the role requirements."])}
        </section>
        <section>
          <h3>Prep Checklist</h3>
          ${renderRolePathList(["Pick 3 STAR examples you can explain honestly.", "Prepare one example for a challenge or mistake.", "Write questions about the role, training, and team.", "Review your CV changes before the interview."], [])}
        </section>
      </div>
    `;
  }

  function renderRolePathList(items = [], fallback = []) {
    const clean = uniqueDisplayList(items.length ? items : fallback).slice(0, 6);
    if (!clean.length) return `<p>Use the saved scan and advert to choose the clearest honest evidence.</p>`;
    return `<ul class="insight-list">${clean.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
  }

  function defaultCvFocus(view) {
    return [
      `Move the evidence most relevant to ${view.title} higher on the page.`,
      "Mirror the employer's language where it is accurate.",
      "Show outcomes, not only responsibilities.",
      "Use student-friendly evidence: coursework, projects, societies, volunteering, sport, part-time work, or placements.",
      "Make the strongest 2-3 examples easy to find in the first scan."
    ];
  }

  function renderRolePathCvConsentHook() {
    return `
      <section class="playbook-cv-consent" aria-label="CV consent options for detailed guidance">
        <div>
          <span class="eyebrow">CV consent for Phase 2</span>
          <h3>Detailed CV guidance will need explicit consent</h3>
          <p>Today this RolePath uses saved scan and application context only. When detailed CV generation ships, the default will be one-time use.</p>
        </div>
        <div class="playbook-consent-options">
          <label><input type="radio" name="playbook_cv_mode_preview" checked disabled> Use once for this application. Processed for this request and not saved to your profile.</label>
          <label><input type="radio" name="playbook_cv_mode_preview" disabled> Save to my profile. Used for future scan and coach guidance, with delete/replace controls.</label>
        </div>
      </section>
    `;
  }

  function renderRolePathPaidActions(step = {}) {
    const actions = Array.isArray(step.paidActions) ? step.paidActions : [];
    if (!actions.length) return "";
    return `
      <section class="playbook-paid-actions">
        <h3>Detailed generation</h3>
        <p>Phase 2 will use credits for draft wording or document-aware guidance. These buttons are disabled in this first version.</p>
        <div>
          ${actions.map((action) => `
            <button class="button secondary light playbook-paid-button" type="button" data-playbook-generation-action="${escapeHtml(action)}" disabled aria-disabled="true">
              ${escapeHtml(PLAYBOOK_ACTION_LABELS[action] || titleCase(action.replace(/_/g, " ")))} · ${escapeHtml(PLAYBOOK_CREDIT_COSTS[action] ?? "?")} credits
            </button>
          `).join("")}
        </div>
      </section>
    `;
  }

  async function saveApplicationRolePathStepStatus(stepKey, status) {
    const state = window.__rolesiftRolePathState;
    const selected = parseRolePathSelectedValue(state?.selectedValue);
    if (!state?.token || !selected || !stepKey || !status) return;
    let nextStepStatus;
    if (state.devMode) {
      // Dev preview: skip the network call and update the in-memory mock.
      nextStepStatus = { step_key: stepKey, status };
      const payloadKey = state.selectedValue;
      const devPayload = state.devPayloads?.[payloadKey];
      if (devPayload) {
        const existing = Array.isArray(devPayload.step_statuses) ? devPayload.step_statuses : [];
        devPayload.step_statuses = [...existing.filter((i) => i.step_key !== stepKey), nextStepStatus];
      }
    } else {
      const payload = await updateApplicationRolePathStep(state.token, selected.type, selected.id, stepKey, status);
      if (!payload?.ok || !payload.step_status) {
        showRolePathStatus(payload?.message || "Could not save playbook progress.", true);
        return;
      }
      nextStepStatus = payload.step_status;
    }
    const statuses = Array.isArray(state.payload?.step_statuses) ? state.payload.step_statuses : [];
    state.payload.step_statuses = [
      ...statuses.filter((item) => item.step_key !== stepKey),
      nextStepStatus
    ];
    // Keep the picker's Progress column in sync with the new status.
    const updatedPct = computeRolePathProgressPct(state.payload.step_statuses);
    const matchingOption = (state.options || []).find((o) => o.value === state.selectedValue);
    if (matchingOption) matchingOption.progress = updatedPct;
    const progressRow = document.querySelector(`[data-playbook-context-value="${state.selectedValue}"]`);
    if (progressRow) {
      const fill = progressRow.querySelector(".playbook-context-progress-fill");
      const label = progressRow.querySelector(".playbook-context-progress-label");
      if (fill) fill.style.width = `${updatedPct}%`;
      if (label) label.textContent = `${updatedPct}%`;
    }
    renderApplicationRolePathDetail();
    showRolePathStatus("RolePath progress saved.");
  }

  async function handleRolePathApplicationFormSubmit(form) {
    const state = window.__rolesiftRolePathState;
    const application = state?.payload?.context?.application;
    if (!state?.token || !application?.id) return;
    const data = new FormData(form);
    const patch = {
      current_stage: String(data.get("current_stage") || "").trim(),
      deadline: String(data.get("deadline") || "").trim() || null,
      next_step: String(data.get("next_step") || "").trim() || null
    };
    const submit = form.querySelector('button[type="submit"]');
    const originalText = submit?.textContent || "Save Tracker Updates";
    if (submit) {
      submit.disabled = true;
      submit.textContent = "Saving…";
    }
    const payload = await updateApplication(state.token, application.id, patch);
    if (submit) {
      submit.disabled = false;
      submit.textContent = originalText;
    }
    if (!payload?.ok || !payload.application) {
      showRolePathStatus(payload?.message || "Could not update RoleTracker.", true);
      return;
    }
    state.applications = state.applications.map((item) => item.id === payload.application.id ? payload.application : item);
    state.payload.context.application = payload.application;
    renderApplicationRolePathDetail();
    showRolePathStatus("RoleTracker updated.");
  }

  async function handleRolePathAddApplication(scanId, button) {
    const state = window.__rolesiftRolePathState;
    if (!state?.token || !scanId) return;
    const originalText = button?.textContent || "Add To RoleTracker";
    if (button) {
      button.disabled = true;
      button.textContent = "Adding…";
    }
    let application;
    if (state.devMode) {
      // Dev preview: synthesise an application from the scan.
      const scan = (state.scans || []).find((s) => s.id === scanId);
      application = {
        id: `dev-app-${scanId}`,
        scan_result_id: scanId,
        job_title: scan?.job_title || "Saved role",
        company: scan?.company || "",
        source_url: scan?.source_url || "",
        source_domain: scan?.source_domain || "",
        score: scan?.score ?? null,
        recommendation: scan?.recommendation || scan?.recommended_action || scan?.verdict || "",
        current_stage: "applied",
        status: "active",
        deadline: null,
        next_step: "",
        next_step_date: null,
        notes: ""
      };
      // Mirror the application into the dev payload so re-selecting the row
      // keeps the same RoleTracker state.
      const devPayload = state.devPayloads?.[state.selectedValue];
      if (devPayload?.context) {
        devPayload.context.application = application;
        devPayload.context.context_type = "scan"; // still scan-keyed, but with linked app
      }
    } else {
      const payload = await createApplicationFromScan(state.token, scanId);
      if (button) {
        button.disabled = false;
        button.textContent = originalText;
      }
      if (!payload?.ok || !payload.application) {
        showRolePathStatus(payload?.message || "Could not add this role to RoleTracker.", true);
        return;
      }
      application = payload.application;
    }
    if (button) {
      button.disabled = false;
      button.textContent = originalText;
    }
    state.applications = [application, ...(state.applications || []).filter((item) => item.id !== application.id)];
    if (state.payload?.context) {
      state.payload.context.application = application;
    }
    // Keep the Apply step open after re-render so the user isn't bounced
    // back to whichever step the heuristic would otherwise pick.
    state.forceOpenStepKey = "apply";
    renderApplicationRolePathDetail();
    showRolePathStatus("Role added to RoleTracker.");
  }

  function showRolePathStatus(message, isError = false) {
    const status = document.getElementById("playbookStatus");
    if (!status) return;
    status.hidden = false;
    status.textContent = message;
    status.classList.toggle("error", Boolean(isError));
    status.classList.toggle("success", !isError);
    clearTimeout(status._dismissTimer);
    status._dismissTimer = setTimeout(() => { status.hidden = true; }, 3200);
  }

  function uniqueDisplayList(items = []) {
    const seen = new Set();
    return (Array.isArray(items) ? items : [])
      .map((item) => {
        if (item && typeof item === "object") return item.point || item.label || item.title || item.summary || item.detail || "";
        return String(item || "");
      })
      .map((item) => item.replace(/\s+/g, " ").trim())
      .filter((item) => {
        const key = item.toLowerCase();
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }

  async function renderPriorityPlanDashboard() {
    const dashboard = document.getElementById("priorityPlanDashboard");
    if (!dashboard) return;
    renderDashboardLoadingSkeleton(dashboard, "Loading your Priority Plan.", {
      metricCount: 3,
      panelCount: 5,
      widePanels: [0, 1]
    });
    const session = await getSiteUser();
    if (!session) {
      dashboard.innerHTML = `
        <section class="auth-wall">
          <span class="eyebrow">Protected account area</span>
          <h1>Log in to build your Priority Plan.</h1>
          <p>Your saved roles, verified facts, deadlines, and outcomes stay private to your account.</p>
          <a class="button primary dark" href="${getNavRoutes().login}?from=${encodeURIComponent("/dashboard/priority-plan")}">Log in</a>
        </section>`;
      return;
    }
    const token = await window.RoleSiftAuth?.getAccessToken?.();
    if (!token) {
      renderPriorityPlanFailure(dashboard, "Your session could not be loaded. Log in again and retry.");
      return;
    }
    const state = {
      token,
      payload: null,
      busy: false,
      statusMessage: "",
      statusError: false
    };
    window.__rolesiftPriorityPlanState = state;
    bindPriorityPlanEvents(dashboard, state);
    const payload = await requestPriorityPlan(token);
    if (!payload?.ok || !payload.plan) {
      renderPriorityPlanFailure(dashboard, payload?.message || "Could not load your Priority Plan.", payload?.error === "PRIORITY_PLAN_MIGRATION_REQUIRED");
      return;
    }
    state.payload = payload;
    const pendingScanId = new URL(window.location.href).searchParams.get("add") || "";
    if (/^[0-9a-f-]{36}$/i.test(pendingScanId)) {
      state.busy = true;
      state.statusMessage = "Adding the completed analysis to your plan…";
      renderPriorityPlanView(dashboard, state);
      const added = await requestPriorityPlan(token, "POST", { scan_result_id: pendingScanId });
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete("add");
      history.replaceState({}, "", `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`);
      state.busy = false;
      if (added?.ok && added.plan) {
        state.payload = added;
        state.statusMessage = added.already_exists ? "This role was already in your Priority Plan." : "Role added to your Priority Plan.";
        state.statusError = false;
      } else {
        state.statusMessage = added?.message || "Could not add this completed analysis.";
        state.statusError = true;
      }
    }
    renderPriorityPlanView(dashboard, state);
  }

  function renderPriorityPlanFailure(target, message, migrationRequired = false) {
    target.innerHTML = `
      <section class="priority-plan-error" role="alert">
        <span class="priority-plan-state-icon" aria-hidden="true">!</span>
        <h1>${migrationRequired ? "Priority Plan storage is being prepared" : "Your Priority Plan could not load"}</h1>
        <p>${escapeHtml(message)}</p>
        <div class="priority-plan-state-actions">
          <button class="button primary dark" type="button" data-priority-retry>Retry</button>
          <a class="button secondary light" href="${getNavRoutes().contact}">Contact support</a>
        </div>
      </section>`;
    target.querySelector("[data-priority-retry]")?.addEventListener("click", () => renderPriorityPlanDashboard());
  }

  function renderPriorityPlanView(target, state) {
    const payload = state.payload || {};
    const plan = payload.plan || {};
    const settings = payload.settings || {};
    const activeRoles = Array.isArray(plan.active_roles) ? plan.active_roles : [];
    const completedRoles = Array.isArray(plan.completed_roles) ? plan.completed_roles : [];
    const capacity = Number(settings.weekly_capacity_minutes || plan.capacity_minutes || 300);
    const title = capacity === 300 ? "Your five-hour plan" : `Your ${formatPlanDuration(capacity)} plan`;
    target.innerHTML = `
      <section class="priority-plan-hero">
        <div class="priority-plan-hero-copy">
          <span class="eyebrow">RoleSift Priority Plan</span>
          <h1>Know which applications deserve your time.</h1>
          <p>Turn your saved RoleSift decisions into a ranked week of applications, quick wins, and checks that remove uncertainty.</p>
        </div>
        <a class="button secondary light" href="${getNavRoutes().scanHistory}">Add or analyse a job</a>
      </section>

      <section class="priority-capacity-card" aria-labelledby="priorityCapacityTitle">
        <div>
          <span class="priority-section-kicker">Weekly capacity</span>
          <h2 id="priorityCapacityTitle">How much application time do you have?</h2>
          <p>Verification tasks use their own shorter effort, so a five-minute check is never counted as a full application.</p>
        </div>
        <div class="priority-capacity-controls">
          <div class="priority-capacity-presets" role="group" aria-label="Weekly application time">
            ${[120, 300, 600].map((minutes) => `<button type="button" data-priority-capacity="${minutes}" aria-pressed="${capacity === minutes ? "true" : "false"}" class="${capacity === minutes ? "active" : ""}">${formatPlanDuration(minutes)}</button>`).join("")}
          </div>
          <form class="priority-custom-capacity" data-priority-capacity-form>
            <label for="priorityCustomHours">Custom hours</label>
            <input id="priorityCustomHours" name="hours" type="number" min="0.5" max="40" step="0.5" value="${escapeHtml(formatCapacityHours(capacity))}" inputmode="decimal">
            <button type="submit">Set</button>
          </form>
        </div>
      </section>

      <div class="priority-plan-status ${state.statusError ? "error" : ""}" role="status" aria-live="polite" ${state.statusMessage ? "" : "hidden"}>${escapeHtml(state.statusMessage || "")}</div>

      ${activeRoles.length ? `
        <section class="priority-week-card" aria-labelledby="priorityWeekTitle" ${state.busy ? 'aria-busy="true"' : ""}>
          <div class="priority-week-head">
            <div>
              <span class="priority-section-kicker">This week</span>
              <h2 id="priorityWeekTitle">${escapeHtml(title)}</h2>
            </div>
            <div class="priority-time-summary" aria-label="Weekly time summary">
              <div><strong>${formatPlanDuration(plan.capacity_minutes)}</strong><span>available</span></div>
              <div><strong>${formatPlanDuration(plan.allocated_minutes)}</strong><span>allocated</span></div>
              <div><strong>${formatPlanDuration(plan.remaining_minutes)}</strong><span>remaining</span></div>
            </div>
          </div>
          ${renderPriorityOrderedActions(plan.ordered_actions || [])}
          ${renderPriorityOutsideCapacity(plan.outside_capacity || [])}
        </section>
        ${renderPriorityCategoryGrid(plan.categories || {})}
      ` : renderPriorityEmptyState(completedRoles, payload.candidate_scans || [])}

      ${completedRoles.length ? renderPriorityCompleted(completedRoles) : ""}
    `;
  }

  function renderPriorityOrderedActions(actions = []) {
    if (!actions.length) {
      return `<div class="priority-week-empty"><strong>No work was allocated.</strong><p>The active roles are currently Drop decisions or need updated inputs.</p></div>`;
    }
    return `<ol class="priority-action-list">
      ${actions.map((role, index) => `
        <li>
          <span class="priority-action-number">${index + 1}</span>
          <div class="priority-action-copy">
            <strong>${escapeHtml(priorityActionLead(role))}</strong>
            <span>${escapeHtml(role.job_title)} · ${escapeHtml(role.employer)}</span>
          </div>
          <span class="priority-action-time">${formatPlanDuration(role.action_effort_minutes)}</span>
        </li>`).join("")}
    </ol>`;
  }

  function renderPriorityOutsideCapacity(roles = []) {
    if (!roles.length) return "";
    return `
      <details class="priority-outside-capacity">
        <summary>${roles.length} credible ${roles.length === 1 ? "role falls" : "roles fall"} outside this week’s capacity</summary>
        <ul>${roles.map((role) => `<li><span>${escapeHtml(role.job_title)} · ${escapeHtml(role.employer)}</span><strong>${formatPlanDuration(role.action_effort_minutes)}</strong></li>`).join("")}</ul>
      </details>`;
  }

  function renderPriorityCategoryGrid(categories = {}) {
    const definitions = [
      ["apply_next", "Apply next", "Strong opportunities worth meaningful application effort."],
      ["quick_apply", "Quick apply", "Credible opportunities that should stay lightweight."],
      ["verify_first", "Verify first", "Resolve a material unknown before committing application time."],
      ["drop", "Drop", "Currently a poor use of your application time."]
    ];
    return `<section class="priority-category-section" aria-labelledby="priorityCategoriesTitle">
      <div class="priority-section-heading">
        <span class="priority-section-kicker">Decision groups</span>
        <h2 id="priorityCategoriesTitle">Why each role sits where it does</h2>
      </div>
      <div class="priority-category-grid">
        ${definitions.map(([key, label, description]) => {
          const roles = Array.isArray(categories[key]) ? categories[key] : [];
          return `<section class="priority-category priority-category-${key}" aria-labelledby="priority-${key}-title">
            <header>
              <span class="priority-category-mark" aria-hidden="true"></span>
              <div><h3 id="priority-${key}-title">${label}</h3><p>${description}</p></div>
              <strong aria-label="${roles.length} roles">${roles.length}</strong>
            </header>
            <div class="priority-category-roles">
              ${roles.length ? roles.map(renderPriorityRoleCard).join("") : `<p class="priority-category-empty">No roles in this group.</p>`}
            </div>
          </section>`;
        }).join("")}
      </div>
    </section>`;
  }

  function renderPriorityRoleCard(role = {}) {
    const deadline = formatPriorityDeadline(role.deadline);
    const sourceHref = safeHttpHref(role.source_url);
    const analysisHref = role.source_scan_result_id ? `${getNavRoutes().scanHistory}#scan=${encodeURIComponent(role.source_scan_result_id)}` : "";
    return `<article class="priority-role-card" data-priority-role-card="${escapeHtml(role.id || "")}">
      <div class="priority-role-topline">
        <span class="priority-category-pill tone-${escapeHtml(role.category)}">${escapeHtml(role.category_label)}</span>
        <span class="priority-role-effort">${role.action_effort_minutes ? formatPlanDuration(role.action_effort_minutes) : "No time allocated"}</span>
      </div>
      <div class="priority-role-heading">
        <div><h4>${escapeHtml(role.job_title)}</h4><p>${escapeHtml(role.employer)}${role.location ? ` · ${escapeHtml(role.location)}` : ""}</p></div>
        <span class="priority-deadline tone-${escapeHtml(role.deadline_state || "unknown")}">${escapeHtml(deadline)}</span>
      </div>
      <p class="priority-role-action">${escapeHtml(role.recommended_next_action)}</p>
      <p class="priority-role-reason">${escapeHtml(role.comparison_reason || role.main_reason)}</p>
      <div class="priority-role-links">
        ${analysisHref ? `<a href="${analysisHref}">Open analysis</a>` : `<span title="The source analysis is no longer available">Historical analysis unavailable</span>`}
        ${sourceHref ? `<a href="${escapeHtml(sourceHref)}" target="_blank" rel="noopener noreferrer">Original job</a>` : ""}
      </div>
      <details class="priority-role-details">
        <summary>Evidence, blocker, and controls</summary>
        <div class="priority-evidence-grid">
          <div><span>Strongest evidence of fit</span><p>${escapeHtml(role.strongest_fit_evidence || "Not available")}</p></div>
          <div><span>Most important blocker</span><p>${escapeHtml(role.most_important_blocker || "No material blocker recorded")}</p></div>
          <div><span>What would change this</span><p>${escapeHtml(role.verdict_changer || "New verified evidence")}</p></div>
          <div><span>Analysis</span><p>${escapeHtml(priorityAnalysisLabel(role))} · ${escapeHtml(role.source_capture_type === "manual_paste" ? "Manual paste" : "Automatic capture")}</p></div>
        </div>
        <form class="priority-role-form" data-priority-role-form="${escapeHtml(role.id || "")}">
          <label>Deadline<input type="date" name="deadline" value="${escapeHtml(role.deadline || "")}"></label>
          <label>Application effort (minutes)<input type="number" name="estimated_effort_minutes" min="5" max="480" step="5" value="${escapeHtml(String(role.estimated_effort_minutes || 60))}"></label>
          <label>Eligibility fact<select name="eligibility_override">
            ${[["unknown", "Still unknown"], ["eligible", "Confirmed eligible"], ["ineligible", "Confirmed ineligible"]].map(([value, label]) => `<option value="${value}"${role.eligibility_override === value ? " selected" : ""}>${label}</option>`).join("")}
          </select></label>
          <label>Application status<select name="application_status">
            ${priorityStatusOptions().map(([value, label]) => `<option value="${value}"${role.application_status === value ? " selected" : ""}>${label}</option>`).join("")}
          </select></label>
          <label class="wide">Confirmed fact or note<textarea name="eligibility_note" rows="2" maxlength="500" placeholder="For example: I confirmed that this employer sponsors my visa route.">${escapeHtml(role.eligibility_note || "")}</textarea></label>
          <div class="priority-role-form-actions wide">
            <button class="button primary dark" type="submit">Save and recalculate</button>
            <button class="button secondary light danger" type="button" data-priority-remove="${escapeHtml(role.id || "")}">Remove from plan</button>
          </div>
        </form>
      </details>
    </article>`;
  }

  function renderPriorityEmptyState(completedRoles = [], candidateScans = []) {
    const allComplete = completedRoles.length > 0;
    return `<section class="priority-plan-empty priority-plan-aware-empty">
      <span class="priority-plan-state-icon" aria-hidden="true">${allComplete ? "✓" : "+"}</span>
      <span class="eyebrow">${allComplete ? "Weekly plan complete" : "Build your shortlist"}</span>
      <h2>${allComplete ? "Your active queue is clear." : candidateScans.length ? "Choose a saved role for this week." : "Add your first analysed role."}</h2>
      <p>${allComplete ? "Completed outcomes no longer consume this week’s application time. Add another saved decision when you are ready." : candidateScans.length ? "These recent analyses are eligible for your plan. Nothing is added until you choose it." : "Analyse a job from the extension or paste a restricted listing. Then add the completed decision here."}</p>
      ${candidateScans.length ? `<div class="priority-candidate-list" aria-label="Roles eligible for Priority Plan">
        ${candidateScans.map((scan) => `<article>
          <div><strong>${escapeHtml(scan.job_title || "Untitled role")}</strong><span>${escapeHtml(scan.company || "Unknown company")}</span></div>
          <div class="priority-candidate-decision">${scan.overall_score === null || scan.overall_score === undefined ? "" : `<span class="scan-history-score-pill tone-${scoreTone(scan.overall_score)}">${escapeHtml(formatScanHistoryScore(scan.overall_score))}</span>`}<span>${escapeHtml(recommendationLabel(scan.recommended_action))}</span></div>
          <button class="button secondary light" type="button" data-priority-add-candidate="${escapeHtml(scan.id || "")}">Add to plan</button>
        </article>`).join("")}
      </div>` : ""}
      <a class="button ${candidateScans.length ? "secondary light" : "primary dark"}" href="${getNavRoutes().scanHistory}">${allComplete || candidateScans.length ? "Review Scan History" : "Analyse or paste a job"}</a>
    </section>`;
  }

  function renderPriorityCompleted(roles = []) {
    return `<details class="priority-completed">
      <summary>${roles.length} completed or inactive ${roles.length === 1 ? "role" : "roles"}</summary>
      <div>${roles.map((role) => `<article><div><strong>${escapeHtml(role.job_title)}</strong><span>${escapeHtml(role.employer)}</span></div><span>${escapeHtml(priorityStatusLabel(role.application_status))}</span></article>`).join("")}</div>
    </details>`;
  }

  function bindPriorityPlanEvents(target, state) {
    target.addEventListener("click", async (event) => {
      const candidateButton = event.target.closest("[data-priority-add-candidate]");
      if (candidateButton) {
        const scanId = candidateButton.dataset.priorityAddCandidate || "";
        if (!scanId) return;
        await mutatePriorityPlan(target, state, "POST", { scan_result_id: scanId }, "", "Adding role…", "Role added to your Priority Plan.");
        return;
      }
      const capacityButton = event.target.closest("[data-priority-capacity]");
      if (capacityButton) {
        await savePriorityCapacityFromUi(target, state, Number(capacityButton.dataset.priorityCapacity));
        return;
      }
      const removeButton = event.target.closest("[data-priority-remove]");
      if (removeButton) {
        const roleId = removeButton.dataset.priorityRemove || "";
        if (!roleId) return;
        const confirmed = await requestConfirmation({
          title: "Remove this role from the Weekly Plan?",
          message: "Its saved scan and any Applications history will remain intact.",
          confirmLabel: "Remove from plan"
        });
        if (!confirmed) return;
        await mutatePriorityPlan(target, state, "DELETE", null, roleId, "Removing role…", "Role removed from the active plan.");
      }
    });
    target.addEventListener("submit", async (event) => {
      const capacityForm = event.target.closest("[data-priority-capacity-form]");
      if (capacityForm) {
        event.preventDefault();
        const hours = Number(new FormData(capacityForm).get("hours"));
        await savePriorityCapacityFromUi(target, state, Math.round(hours * 60));
        return;
      }
      const roleForm = event.target.closest("[data-priority-role-form]");
      if (!roleForm) return;
      event.preventDefault();
      const data = new FormData(roleForm);
      await mutatePriorityPlan(target, state, "PATCH", {
        deadline: String(data.get("deadline") || ""),
        estimated_effort_minutes: Number(data.get("estimated_effort_minutes")),
        eligibility_override: String(data.get("eligibility_override") || "unknown"),
        eligibility_note: String(data.get("eligibility_note") || ""),
        application_status: String(data.get("application_status") || "considering")
      }, roleForm.dataset.priorityRoleForm || "", "Saving changes and recalculating…", "Role updated and plan recalculated.");
    });
  }

  async function savePriorityCapacityFromUi(target, state, minutes) {
    if (!Number.isInteger(minutes) || minutes < 30 || minutes > 2400) {
      state.statusMessage = "Choose between 30 minutes and 40 hours.";
      state.statusError = true;
      renderPriorityPlanView(target, state);
      return;
    }
    await mutatePriorityPlan(target, state, "PATCH", { weekly_capacity_minutes: minutes }, "", "Updating weekly capacity…", "Weekly capacity updated.");
  }

  async function mutatePriorityPlan(target, state, method, body, roleId, busyMessage, successMessage) {
    if (state.busy) return;
    state.busy = true;
    state.statusMessage = busyMessage;
    state.statusError = false;
    renderPriorityPlanView(target, state);
    const payload = await requestPriorityPlan(state.token, method, body, roleId);
    state.busy = false;
    if (!payload?.ok) {
      state.statusMessage = payload?.message || "Could not update your Priority Plan.";
      state.statusError = true;
      renderPriorityPlanView(target, state);
      return;
    }
    if (payload.plan) state.payload = payload;
    else {
      const refreshed = await requestPriorityPlan(state.token);
      if (refreshed?.ok) state.payload = refreshed;
    }
    state.statusMessage = successMessage;
    state.statusError = false;
    renderPriorityPlanView(target, state);
  }

  async function requestPriorityPlan(token, method = "GET", body = null, roleId = "") {
    try {
      const response = await fetch(`/api/priority-plan${roleId ? `?id=${encodeURIComponent(roleId)}` : ""}`, {
        method,
        headers: {
          "Accept": "application/json",
          "Authorization": `Bearer ${token}`,
          ...(body ? { "Content-Type": "application/json" } : {})
        },
        ...(body ? { body: JSON.stringify(body) } : {})
      });
      const payload = await response.json().catch(() => null);
      return payload || { ok: false, message: "Priority Plan returned an unreadable response." };
    } catch {
      return { ok: false, message: "Network error. Check your connection and retry." };
    }
  }

  function priorityActionLead(role = {}) {
    if (role.category === "apply_next") return `Apply to ${role.employer}`;
    if (role.category === "quick_apply") return `Quick-apply to ${role.employer}`;
    if (role.category === "verify_first") return `Verify ${role.employer}`;
    return role.recommended_next_action || `Review ${role.employer}`;
  }

  function priorityAnalysisLabel(role = {}) {
    const freshness = { fresh: "Fresh", aging: "Aging", stale: "Stale", unknown: "Unknown freshness" }[role.analysis_freshness] || "Unknown freshness";
    const confidence = `${String(role.analysis_confidence || "medium").replace(/^./, (letter) => letter.toUpperCase())} confidence`;
    return `${freshness}, ${confidence}`;
  }

  function priorityStatusOptions() {
    return [
      ["considering", "Considering"], ["applied", "Applied"], ["skipped", "Skipped"], ["withdrawn", "Withdrawn"],
      ["interview", "Interview"], ["rejected", "Rejected"], ["offer", "Offer"]
    ];
  }

  function priorityStatusLabel(value) {
    return Object.fromEntries(priorityStatusOptions())[value] || "Inactive";
  }

  function formatPlanDuration(value) {
    const minutes = Math.max(0, Math.round(Number(value) || 0));
    const hours = Math.floor(minutes / 60);
    const remainder = minutes % 60;
    if (!hours) return `${remainder} min`;
    if (!remainder) return `${hours} ${hours === 1 ? "hour" : "hours"}`;
    return `${hours}h ${remainder}m`;
  }

  function formatPriorityDeadline(value) {
    if (!value) return "No deadline saved";
    const parsed = new Date(`${value}T12:00:00Z`);
    if (Number.isNaN(parsed.getTime())) return "No deadline saved";
    return new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC"
    }).format(parsed);
  }

  function formatCapacityHours(minutes) {
    const hours = Math.max(0.5, Number(minutes || 300) / 60);
    return Number.isInteger(hours) ? String(hours) : hours.toFixed(1);
  }

  async function renderScanHistoryDashboard() {
    const dashboard = document.getElementById("scanHistoryDashboard");
    if (!dashboard) return;
    const routes = getNavRoutes();
    renderDashboardLoadingSkeleton(dashboard, "Loading scan history.", {
      metricCount: 5,
      panelCount: 4,
      widePanels: [1, 2]
    });

    const session = await getSiteUser();
    if (!session) {
      dashboard.innerHTML = `
        <section class="auth-wall">
          <span class="eyebrow">Protected account area</span>
          <h1>Log in to view your scan history.</h1>
          <p>Scan history is private to your account and only loads after a Supabase session is available.</p>
          <div class="hero-actions">
            <a class="button primary dark" href="${routes.login}">Go to login</a>
          </div>
        </section>
      `;
      return;
    }

    const token = window.RoleSiftAuth ? await window.RoleSiftAuth.getAccessToken() : "";
    if (!token) {
      dashboard.innerHTML = `
        <section class="auth-wall">
          <span class="eyebrow">Scan history unavailable</span>
          <h1>No active Supabase user session is loaded.</h1>
          <p>Log in again to view private scan history and saved scan summaries.</p>
          <div class="hero-actions">
            <a class="button primary dark" href="${routes.login}">Log in as a user</a>
          </div>
        </section>
      `;
      return;
    }

    const pageSize = 20;
    const payload = await fetchScanHistory(token, { limit: pageSize });
    if (!payload?.ok) {
      dashboard.innerHTML = renderDashboardErrorState({
        title: "Scan History could not load",
        message: payload?.message || "Refresh the page, log in again, or check your connection.",
        secondaryHref: routes.dashboard,
        secondaryLabel: "Back to dashboard"
      });
      bindDashboardRetry(dashboard, renderScanHistoryDashboard);
      return;
    }

    const scans = Array.isArray(payload.scans) ? payload.scans : [];
    const [applicationsPayload, priorityPayload] = await Promise.all([
      fetchApplications(token, { limit: 100 }),
      requestPriorityPlan(token)
    ]);
    const existingApplications = applicationsPayload?.ok && Array.isArray(applicationsPayload.applications)
      ? applicationsPayload.applications
      : [];
    const applicationByScanId = Object.fromEntries(existingApplications
      .filter((application) => application.scan_result_id)
      .map((application) => [application.scan_result_id, application]));
    const priorityRoles = priorityPayload?.ok && priorityPayload.plan
      ? [...(priorityPayload.plan.active_roles || []), ...(priorityPayload.plan.completed_roles || [])]
      : [];
    window.__rolesiftScanHistoryState = {
      token,
      scans,
      detailCache: {},
      insights: payload.insights || {},
      historyAvailable: payload.history_available !== false,
      applicationsAvailable: applicationsPayload?.ok ? applicationsPayload.applications_available !== false : false,
      applicationByScanId,
      applicationScanIds: new Set(Object.keys(applicationByScanId)),
      priorityPlanAvailable: Boolean(priorityPayload?.ok),
      priorityPlanScanIds: new Set(priorityRoles.map((role) => role.source_scan_result_id).filter(Boolean)),
      priorityPlanLoadingScanId: "",
      priorityPlanErrorByScanId: {},
      hasMore: Boolean(payload.has_more),
      nextOffset: Number(payload.next_offset) || scans.length,
      pageSize
    };
    dashboard.innerHTML = `
      <section class="dashboard-head">
        <div>
          <h1 class="dashboard-head-title-with-icon"><span class="dashboard-head-title-icon">${withTitleIconGradient(SIDEBAR_ICONS.history, "ig-hist")}</span>Scan History</h1>
          <p>Compare saved decisions, reopen the evidence, and move the strongest roles into your plan.</p>
        </div>
        <div class="dashboard-head-actions" aria-label="Scan history actions">
          <a class="button primary blue" href="${routes.download}">Use extension</a>
          <button class="button secondary light ghost" type="button" data-paste-job-open>Paste job</button>
        </div>
      </section>

      ${renderScanHistoryInsights(payload.insights || {}, scans, existingApplications.length)}
      ${payload.history_available === false ? `
        <section class="dashboard-note warning scan-history-pattern-note">
          Scan history storage is being prepared. New scans may appear here after the database migration is applied.
        </section>
      ` : ""}

      <section class="scan-history-grid">
        <article class="dashboard-card wide scan-history-list-card">
          <div class="dashboard-card-header">
            <h2><span class="dashboard-card-icon">${SIDEBAR_ICONS.history}</span>Scanned jobs</h2>
            <span id="scanHistoryCount" class="scan-history-count" aria-live="polite"></span>
          </div>
          <p class="scan-history-subhead">Newest scans appear first. Use View details to inspect one result at a time.</p>
          ${renderScanHistoryFilters(scans)}
          <div id="scanHistoryList" class="scan-history-list"></div>
        </article>
      </section>
      <div id="scanHistoryDrawer" class="record-drawer-host"></div>
    `;
    bindScanHistoryControls(dashboard);
    refreshScanHistoryList();
    try {
      const hash = String(window.location.hash || "");
      const match = hash.match(/(?:^#|[#&])scan=([^&]+)/);
      const requestedScanId = match ? decodeURIComponent(match[1]) : "";
      if (requestedScanId && scans.some((s) => s.id === requestedScanId)) {
        toggleScanHistoryDetail(requestedScanId);
        // Wait two frames so the selected row has rendered before we measure.
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            const row = dashboard.querySelector(`[data-scan-row="${CSS.escape(requestedScanId)}"]`);
            if (!row) return;
            const rect = row.getBoundingClientRect();
            const headerOffset = 96; // sticky nav allowance
            const target = window.scrollY + rect.top - headerOffset;
            window.scrollTo({ top: target, behavior: "smooth" });
          });
        });
      }
    } catch (err) { /* ignore */ }
  }

  function renderScanHistoryInsights(insights = {}, scans = [], applicationCount = 0) {
    const patternReady = insights.pattern_ready;
    const highest = insights.highest_scoring_scan;
    const patternMetrics = [
      [highest ? `${highest.job_title || "Untitled role"} · ${highest.company || "Unknown company"}` : "--", "Highest-scoring role"],
      [topCountLabel(insights.common_matched_skills), "Most common matched skill"],
      [topCountLabel(insights.common_missing_skills), "Most common missing skill"],
      [topRecommendationLabel(insights.recommendation_counts), "Most frequent recommendation"],
      [topCountLabel(insights.source_patterns), "Top source pattern"]
    ];
    return `
      <section class="metric-grid scan-history-insights">
        ${dashboardMetric(formatScanHistoryScore(insights.average_score), "Average scan score")}
        ${dashboardMetric(scans.length, "Scans loaded")}
        ${dashboardMetric(applicationCount, "Applications linked")}
      </section>
      ${patternReady ? `
        <details class="scan-history-patterns">
          <summary>View job-search patterns</summary>
          <div class="metric-grid">${patternMetrics.map(([value, label]) => dashboardMetric(value, label)).join("")}</div>
        </details>
      ` : ""}
      ${patternReady ? "" : `
        <section class="dashboard-note scan-history-pattern-note">
          ${escapeHtml(insights.pattern_message || "Scan a few more jobs to unlock useful patterns.")}
        </section>
      `}
    `;
  }

  function renderScanHistoryFilters(scans = []) {
    const years = [...new Set(scans.map((s) => {
      const d = new Date(s.created_at);
      return Number.isFinite(d.getTime()) ? d.getFullYear() : null;
    }).filter(Boolean))].sort((a, b) => b - a);

    const filterIcon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>`;
    const sortIcon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="15" y2="12"/><line x1="3" y1="18" x2="9" y2="18"/></svg>`;

    return `
      <div class="scan-history-filters" aria-label="Scan history filters">
        <label class="scan-history-search-label">
          Search
          <input type="search" name="scan-history-search" data-scan-filter="query" placeholder="Company or job title…" autocomplete="off">
        </label>
        <div class="scan-history-filter-controls">
          <div class="scan-history-filter-wrap" data-filter-wrap>
            <button class="scan-history-icon-btn" type="button" data-scan-filter-toggle aria-expanded="false" aria-controls="scanHistoryFilterPanel" aria-haspopup="true" aria-label="Filter scans" title="Filter">
              ${filterIcon}
            </button>
            <div class="scan-history-dropdown-panel" id="scanHistoryFilterPanel" data-scan-filter-panel hidden>
              <div class="scan-dropdown-header">
                <span>Filter</span>
                <button class="scan-filter-reset-btn" type="button" data-reset-filter>Reset</button>
              </div>
              ${years.length > 1 ? `
                <div class="scan-filter-group">
                  <strong>Year</strong>
                  ${years.map((y) => `
                    <label class="scan-filter-option">
                      <input type="checkbox" data-scan-filter="year" value="${y}">
                      <span>${y}</span>
                    </label>
                  `).join("")}
                </div>
              ` : ""}
              <div class="scan-filter-group">
                <strong>Recommendation</strong>
                <label class="scan-filter-option"><input type="checkbox" data-scan-filter="recommendation" value="apply"><span>Apply</span></label>
                <label class="scan-filter-option"><input type="checkbox" data-scan-filter="recommendation" value="apply_after_tailoring"><span>Apply after tailoring</span></label>
                <label class="scan-filter-option"><input type="checkbox" data-scan-filter="recommendation" value="skip"><span>Skip</span></label>
              </div>
              <div class="scan-filter-group">
                <strong>Score</strong>
                <label class="scan-filter-option"><input type="radio" name="scan-score-filter" data-scan-filter="score" value="" checked><span>All scores</span></label>
                <label class="scan-filter-option"><input type="radio" name="scan-score-filter" data-scan-filter="score" value="80"><span>80+ strong fits</span></label>
                <label class="scan-filter-option"><input type="radio" name="scan-score-filter" data-scan-filter="score" value="60"><span>60+ possible fits</span></label>
                <label class="scan-filter-option"><input type="radio" name="scan-score-filter" data-scan-filter="score" value="0-59"><span>Below 60</span></label>
              </div>
            </div>
          </div>
          <div class="scan-history-filter-wrap" data-sort-wrap>
            <button class="scan-history-icon-btn" type="button" data-scan-sort-toggle aria-expanded="false" aria-controls="scanHistorySortPanel" aria-haspopup="true" aria-label="Sort scans" title="Sort">
              ${sortIcon}
            </button>
            <div class="scan-history-dropdown-panel" id="scanHistorySortPanel" data-scan-sort-panel hidden>
              <div class="scan-dropdown-header">
                <span>Sort</span>
                <button class="scan-filter-reset-btn" type="button" data-reset-sort>Reset</button>
              </div>
              <div class="scan-filter-group">
                <strong>Sort by</strong>
                <label class="scan-filter-option"><input type="radio" name="scan-sort-order" data-scan-sort="order" value="date" checked><span>Date</span></label>
                <label class="scan-filter-option"><input type="radio" name="scan-sort-order" data-scan-sort="order" value="alpha"><span>Alphabetical</span></label>
                <label class="scan-filter-option"><input type="radio" name="scan-sort-order" data-scan-sort="order" value="score"><span>Score</span></label>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function bindScanHistoryControls(root) {
    root.querySelectorAll("[data-scan-filter],[data-scan-sort]").forEach((control) => {
      control.addEventListener("input", refreshScanHistoryList);
      control.addEventListener("change", refreshScanHistoryList);
    });

    const filterToggle = root.querySelector("[data-scan-filter-toggle]");
    const filterPanel = root.querySelector("[data-scan-filter-panel]");
    const sortToggle = root.querySelector("[data-scan-sort-toggle]");
    const sortPanel = root.querySelector("[data-scan-sort-panel]");

    function closeAllPanels() {
      if (filterPanel) { filterPanel.hidden = true; filterToggle?.setAttribute("aria-expanded", "false"); }
      if (sortPanel) { sortPanel.hidden = true; sortToggle?.setAttribute("aria-expanded", "false"); }
    }

    filterToggle?.addEventListener("click", (e) => {
      e.stopPropagation();
      const opening = filterPanel.hidden;
      closeAllPanels();
      if (opening) {
        filterPanel.hidden = false;
        filterToggle.setAttribute("aria-expanded", "true");
        filterPanel.querySelector("input, button")?.focus();
      }
    });

    sortToggle?.addEventListener("click", (e) => {
      e.stopPropagation();
      const opening = sortPanel.hidden;
      closeAllPanels();
      if (opening) {
        sortPanel.hidden = false;
        sortToggle.setAttribute("aria-expanded", "true");
        sortPanel.querySelector("input, button")?.focus();
      }
    });

    filterPanel?.querySelector("[data-reset-filter]")?.addEventListener("click", (e) => {
      e.stopPropagation();
      filterPanel.querySelectorAll("input[type='checkbox']").forEach(cb => { cb.checked = false; });
      const defaultScore = filterPanel.querySelector("input[type='radio'][value='']");
      if (defaultScore) { defaultScore.checked = true; }
      refreshScanHistoryList();
    });

    sortPanel?.querySelector("[data-reset-sort]")?.addEventListener("click", (e) => {
      e.stopPropagation();
      const defaultSort = sortPanel.querySelector("input[type='radio'][value='date']");
      if (defaultSort) { defaultSort.checked = true; }
      refreshScanHistoryList();
    });

    document.addEventListener("click", closeAllPanels);
    filterPanel?.addEventListener("click", (e) => e.stopPropagation());
    sortPanel?.addEventListener("click", (e) => e.stopPropagation());
    root.addEventListener("click", async (event) => {
      if (event.target.closest("[data-scan-drawer-close]")) {
        closeScanHistoryDetail();
        return;
      }
      if (event.target.closest("[data-paste-job-open]")) {
        await openPasteJobModal();
        return;
      }
      if (event.target.closest("[data-clear-scan-filters]")) {
        root.querySelectorAll("[data-scan-filter='query']").forEach((input) => { input.value = ""; });
        root.querySelectorAll("[data-scan-filter='year'],[data-scan-filter='recommendation']").forEach((input) => { input.checked = false; });
        const allScores = root.querySelector("[data-scan-filter='score'][value='']");
        if (allScores) allScores.checked = true;
        refreshScanHistoryList();
        root.querySelector("[data-scan-filter='query']")?.focus();
        return;
      }
      const loadMoreButton = event.target.closest("[data-scan-load-more]");
      if (loadMoreButton) {
        await loadMoreScanHistory(loadMoreButton);
        return;
      }
      const viewButton = event.target.closest("[data-scan-view]");
      if (viewButton) {
        await toggleScanHistoryDetail(viewButton.dataset.scanView);
        return;
      }
      const addApplicationButton = event.target.closest("[data-scan-add-application]");
      if (addApplicationButton) {
        await handleScanHistoryAddApplication(addApplicationButton.dataset.scanAddApplication, addApplicationButton);
        return;
      }
      const addPriorityButton = event.target.closest("[data-scan-add-priority]");
      if (addPriorityButton) {
        await handleScanHistoryAddPriority(addPriorityButton.dataset.scanAddPriority, addPriorityButton);
        return;
      }
      const removeApplicationButton = event.target.closest("[data-scan-remove-application]");
      if (removeApplicationButton) {
        await handleScanHistoryRemoveApplication(removeApplicationButton.dataset.scanRemoveApplication, removeApplicationButton);
        return;
      }
      const deleteButton = event.target.closest("[data-scan-delete]");
      if (deleteButton) {
        await handleScanHistoryDelete(deleteButton.dataset.scanDelete, deleteButton);
        return;
      }
    });
    root.addEventListener("keydown", async (event) => {
      if (event.key === "Escape") {
        const openToggle = !filterPanel?.hidden ? filterToggle : !sortPanel?.hidden ? sortToggle : null;
        closeAllPanels();
        openToggle?.focus();
        closeScanHistoryDetail();
      }
    });
  }

  function refreshScanHistoryList() {
    const state = window.__rolesiftScanHistoryState;
    const list = document.getElementById("scanHistoryList");
    const count = document.getElementById("scanHistoryCount");
    if (!state || !list) return;
    const filtered = getFilteredScanHistory(state.scans);
    list.innerHTML = renderScanHistoryTable(filtered, state.scans.length, state);
    renderScanHistoryDrawer();
    if (count) count.textContent = `${filtered.length} ${filtered.length === 1 ? "scan" : "scans"}`;
  }

  async function loadMoreScanHistory(button) {
    const state = window.__rolesiftScanHistoryState;
    if (!state?.token || state.loadingMore || !state.hasMore) return;
    state.loadingMore = true;
    button.disabled = true;
    button.textContent = "Loading…";
    const payload = await fetchScanHistory(state.token, {
      limit: state.pageSize || 50,
      offset: state.nextOffset || state.scans.length
    });
    state.loadingMore = false;
    if (!payload?.ok) {
      button.disabled = false;
      button.textContent = "Try loading older scans again";
      return;
    }
    const existingIds = new Set(state.scans.map((scan) => scan.id));
    const nextScans = (Array.isArray(payload.scans) ? payload.scans : []).filter((scan) => !existingIds.has(scan.id));
    state.scans.push(...nextScans);
    state.hasMore = Boolean(payload.has_more) && nextScans.length > 0;
    state.nextOffset = Number(payload.next_offset) || state.scans.length;
    refreshScanHistoryList();
  }

  function getFilteredScanHistory(scans = []) {
    const query = scanFilterValue("query");
    const recommendations = scanFilterValues("recommendation");
    const years = scanFilterValues("year");
    const score = scanFilterValue("score");
    const sortOrder = scanSortValue();

    const filtered = scans.filter((scan) => {
      if (query) {
        const haystack = `${getDisplayJobTitle(scan)} ${getDisplayCompany(scan)} ${scan.source_domain || ""}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      if (years.length) {
        const d = new Date(scan.created_at);
        const scanYear = Number.isFinite(d.getTime()) ? String(d.getFullYear()) : null;
        if (!scanYear || !years.includes(scanYear)) return false;
      }
      if (recommendations.length) {
        const value = String(scan.recommended_action || scan.decision_verdict || scan.verdict || "").toLowerCase();
        const match = recommendations.some((r) => {
          if (r === "apply") return value === "apply" || value === "strong_apply";
          if (r === "apply_after_tailoring") return value === "apply_after_tailoring" || value.includes("tailoring");
          if (r === "skip") return value === "skip" || value === "high_risk";
          return value === r;
        });
        if (!match) return false;
      }
      if (score) {
        const numeric = Number(scan.overall_score);
        if (!Number.isFinite(numeric)) return false;
        if (score === "80" && numeric < 80) return false;
        if (score === "60" && numeric < 60) return false;
        if (score === "0-59" && numeric >= 60) return false;
      }
      return true;
    });

    if (sortOrder === "alpha") {
      filtered.sort((a, b) => getDisplayJobTitle(a).localeCompare(getDisplayJobTitle(b)));
    } else if (sortOrder === "score") {
      filtered.sort((a, b) => Number(b.overall_score ?? -1) - Number(a.overall_score ?? -1));
    } else {
      filtered.sort((a, b) => {
        const aTime = Date.parse(a.created_at || "");
        const bTime = Date.parse(b.created_at || "");
        return (Number.isFinite(bTime) ? bTime : -1) - (Number.isFinite(aTime) ? aTime : -1);
      });
    }
    return filtered;
  }

  function renderScanHistoryTable(scans = [], totalScans = scans.length, state = {}) {
    if (!Array.isArray(scans) || !scans.length) {
      if (!totalScans) {
        const routes = getNavRoutes();
        return `
          <div class="empty-state">
            <strong>No scans yet.</strong>
            <p>Scans will appear here after you scan a job with the extension or paste a job description.</p>
            <div class="hero-actions">
              <a class="button primary dark" href="${routes.download}">Use extension</a>
              <button class="button secondary light" type="button" data-paste-job-open>Paste a job description</button>
            </div>
          </div>
        `;
      }
      return `
        <div class="empty-state">
          <strong>No scans match these filters.</strong>
          <p>Try a different company, role, year, score, or recommendation.</p>
          <button class="button secondary light" type="button" data-clear-scan-filters>Clear filters</button>
        </div>
      `;
    }
    return `
      <div class="scan-history-table-wrap">
        <table class="scan-history-table">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Role</th>
              <th scope="col">Decision</th>
              <th scope="col">Status</th>
              <th scope="col"><span class="visually-hidden">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            ${scans.map((scan) => renderScanHistoryTableRow(scan, state)).join("")}
          </tbody>
        </table>
      </div>
      <div class="responsive-record-cards scan-history-mobile-cards">
        ${scans.map((scan) => renderScanHistoryMobileCard(scan, state)).join("")}
      </div>
      ${state.hasMore ? `<div class="scan-history-load-more"><button class="button secondary light" type="button" data-scan-load-more>Load older scans</button></div>` : ""}
    `;
  }

  function renderScanHistoryTableRow(scan = {}, state = {}) {
    const recommendation = scan.recommended_action || scan.decision_verdict || scan.verdict || scan.recommendation;
    const title = getDisplayJobTitle(scan);
    const company = getDisplayCompany(scan);
    const sourceHref = safeHttpHref(scan.source_url || scan.job_url);
    const isPrivate = scan.restricted_source || scan.private_to_user;
    const isExpanded = state.selectedScanId === scan.id;
    const tierLabel = scanHistoryTierLabel(scan.scan_type || scan.scan_depth);
    const chargeLabel = scanHistoryChargeLabel(scan);
    return `
      <tr class="${isExpanded ? "is-expanded" : ""}" data-scan-row="${escapeHtml(scan.id)}">
        <td data-label="Date"><time class="scan-history-date" datetime="${escapeHtml(scan.created_at || "")}">${formatScanHistoryDate(scan.created_at)}</time></td>
        <td data-label="Role" title="${escapeHtml(title)}">
          <div class="scan-history-title-cell">
            <button class="record-title-button" type="button" data-scan-view="${escapeHtml(scan.id)}" aria-expanded="${isExpanded ? "true" : "false"}">
              <strong>${escapeHtml(title)}</strong>
              <span>${escapeHtml(company)}</span>
            </button>
            <span class="scan-history-row-meta">
              ${tierLabel ? `<span class="scan-history-mini-badge tier">${escapeHtml(tierLabel)}</span>` : ""}
              ${chargeLabel ? `<span class="scan-history-mini-badge charge">${escapeHtml(chargeLabel)}</span>` : ""}
              ${isPrivate ? `<span class="scan-history-mini-badge private">Private</span>` : ""}
            </span>
          </div>
        </td>
        <td data-label="Decision">
          <div class="record-decision-cell"><span class="scan-history-score-pill tone-${scoreTone(scan.overall_score)}">${escapeHtml(formatScanHistoryScore(scan.overall_score))}</span><span class="scan-history-recommendation-pill tone-${escapeHtml(verdictTone(recommendation))}">${escapeHtml(recommendationLabel(recommendation))}</span></div>
        </td>
        <td data-label="Status">
          <div class="scan-history-table-actions">
            ${renderScanPriorityAction(scan, state, { compact: true })}
            ${renderScanApplicationAction(scan, state, { compact: true })}
          </div>
        </td>
        <td data-label="Actions" class="record-actions-cell">
          ${renderScanOverflowMenu(scan, state, sourceHref)}
        </td>
      </tr>
    `;
  }

  function renderScanHistoryMobileCard(scan = {}, state = {}) {
    const recommendation = scan.recommended_action || scan.decision_verdict || scan.verdict || scan.recommendation;
    const title = getDisplayJobTitle(scan);
    const company = getDisplayCompany(scan);
    const sourceHref = safeHttpHref(scan.source_url || scan.job_url);
    return `<article class="responsive-record-card ${state.selectedScanId === scan.id ? "is-selected" : ""}" data-scan-row="${escapeHtml(scan.id)}">
      <div class="responsive-record-card-head">
        <button class="record-title-button" type="button" data-scan-view="${escapeHtml(scan.id)}">
          <strong>${escapeHtml(title)}</strong><span>${escapeHtml(company)}</span>
        </button>
        ${renderScanOverflowMenu(scan, state, sourceHref)}
      </div>
      <dl>
        <div><dt>Scanned</dt><dd>${formatScanHistoryDate(scan.created_at)}</dd></div>
        <div><dt>Score</dt><dd><span class="scan-history-score-pill tone-${scoreTone(scan.overall_score)}">${escapeHtml(formatScanHistoryScore(scan.overall_score))}</span></dd></div>
        <div class="wide"><dt>Recommendation</dt><dd><span class="scan-history-recommendation-pill tone-${escapeHtml(verdictTone(recommendation))}">${escapeHtml(recommendationLabel(recommendation))}</span></dd></div>
      </dl>
      <div class="responsive-record-card-actions">${renderScanPriorityAction(scan, state, { compact: true })}${renderScanApplicationAction(scan, state, { compact: true })}</div>
      <button class="button secondary light record-card-open" type="button" data-scan-view="${escapeHtml(scan.id)}">View scan details</button>
    </article>`;
  }

  function renderScanOverflowMenu(scan = {}, state = {}, sourceHref = "") {
    const id = scan.id || "";
    return `<details class="record-overflow-menu">
      <summary aria-label="Actions for ${escapeHtml(getDisplayJobTitle(scan))}"><span aria-hidden="true">•••</span></summary>
      <div class="record-overflow-panel">
        <button type="button" data-scan-view="${escapeHtml(id)}">View details</button>
        ${state.priorityPlanScanIds?.has(id) ? `<a href="${getNavRoutes().priorityPlan}">View in Priority Plan</a>` : `<button type="button" data-scan-add-priority="${escapeHtml(id)}">Add to Priority Plan</button>`}
        ${state.applicationScanIds?.has(id) ? `<a href="${getNavRoutes().applications}">View in Applications</a>` : `<button type="button" data-scan-add-application="${escapeHtml(id)}">Add to Applications</button>`}
        ${sourceHref ? `<a href="${escapeHtml(sourceHref)}" target="_blank" rel="noopener noreferrer">Open job page</a>` : ""}
        <button class="danger" type="button" data-scan-delete="${escapeHtml(id)}">Delete scan</button>
      </div>
    </details>`;
  }

  function renderScanHistoryDrawer() {
    const host = document.getElementById("scanHistoryDrawer");
    const state = window.__rolesiftScanHistoryState;
    if (!host || !state) return;
    const scan = state.scans.find((item) => item.id === state.selectedScanId);
    if (!scan) {
      host.innerHTML = "";
      document.body.classList.remove("record-drawer-open");
      return;
    }
    const cache = state.detailCache?.[scan.id];
    const isLoading = state.detailLoadingId === scan.id;
    let content = "";
    if (isLoading) {
      content = `<p class="dashboard-note" aria-live="polite">Loading full scan results...</p>`;
    } else if (cache?.ok && cache.scan) {
      content = renderScanHistoryDetail(cache.scan, state);
    } else if (cache && !cache.ok) {
      content = `
        <div class="dashboard-note error scan-history-detail-error">
          <p>${escapeHtml(cache.message || "Could not load this scan.")}</p>
          <button class="button secondary light" type="button" data-scan-view="${escapeHtml(scan.id)}">Retry</button>
        </div>
      `;
    } else {
      content = `<p class="dashboard-note">Select View to load the full saved scan result.</p>`;
    }
    host.innerHTML = `
      <div class="record-drawer-overlay" data-scan-drawer-close></div>
      <aside class="record-drawer record-drawer-wide" role="dialog" aria-modal="true" aria-labelledby="scanDrawerTitle" ${isLoading ? 'aria-busy="true"' : ""}>
        <header class="record-drawer-header">
          <div><span class="eyebrow">Saved scan</span><h2 id="scanDrawerTitle">${escapeHtml(getDisplayJobTitle(scan))}</h2><p>${escapeHtml(getDisplayCompany(scan))}</p></div>
          <button class="record-drawer-close" type="button" data-scan-drawer-close aria-label="Close scan details">×</button>
        </header>
        <div class="record-drawer-body scan-history-expanded-panel">${content}</div>
      </aside>`;
    document.body.classList.add("record-drawer-open");
    if (!host.contains(document.activeElement)) requestAnimationFrame(() => host.querySelector(".record-drawer-close")?.focus({ preventScroll: true }));
  }

  function renderScanApplicationAction(scan = {}, state = {}, options = {}) {
    const scanId = scan.id || "";
    if (!scanId) return "";
    const isInApplications = state.applicationScanIds?.has(scanId);
    const isLoading = state.applicationLoadingScanId === scanId;
    const applicationsRoute = getNavRoutes().applications;
    if (isInApplications) {
      return options.compact
        ? `<button class="scan-history-action success" type="button" data-scan-remove-application="${escapeHtml(scanId)}">Applied</button>`
        : `<a class="button secondary light" href="${applicationsRoute}">View in Applications</a>`;
    }
    const label = isLoading ? "Adding..." : "Add";
    const classes = options.compact ? "scan-history-action secondary" : "button primary dark";
    return `<button class="${classes}" type="button" data-scan-add-application="${escapeHtml(scanId)}" ${isLoading ? "disabled" : ""} aria-label="Add ${escapeHtml(getDisplayJobTitle(scan))} to Applications">${escapeHtml(label)}</button>`;
  }

  function renderScanPriorityAction(scan = {}, state = {}, options = {}) {
    const scanId = scan.id || "";
    if (!scanId) return "";
    const isInPlan = state.priorityPlanScanIds?.has(scanId);
    const isLoading = state.priorityPlanLoadingScanId === scanId;
    const failed = state.priorityPlanErrorByScanId?.[scanId];
    if (isInPlan) {
      const href = getNavRoutes().priorityPlan;
      return options.compact
        ? `<a class="scan-history-action success" href="${href}" aria-label="View ${escapeHtml(getDisplayJobTitle(scan))} in Priority Plan">In plan</a>`
        : `<a class="button primary dark" href="${href}">View in Priority Plan</a>`;
    }
    const label = isLoading ? "Adding…" : failed ? "Retry plan" : options.compact ? "Plan" : "Add to Priority Plan";
    const classes = options.compact ? "scan-history-action secondary" : "button primary dark";
    return `<button class="${classes}" type="button" data-scan-add-priority="${escapeHtml(scanId)}" ${isLoading ? "disabled" : ""} aria-label="Add ${escapeHtml(getDisplayJobTitle(scan))} to Priority Plan"${failed ? ` title="${escapeHtml(failed)}"` : ""}>${escapeHtml(label)}</button>`;
  }

  function scanHistoryDetailDomId(scanId) {
    return `scan-detail-${String(scanId || "scan").replace(/[^A-Za-z0-9_-]+/g, "-")}`;
  }

  function scanHistoryTierLabel(value = "") {
    return {
      quick: "Quick Check",
      full: "Profile Match",
      full_cv: "Profile Match",
      deep: "Application Strategy"
    }[String(value || "").toLowerCase()] || "";
  }

  function scanHistoryChargeLabel(scan = {}) {
    if (Number.isInteger(scan.scans_charged)) return `${scan.scans_charged} ${scan.scans_charged === 1 ? "scan" : "scans"}${scan.cached_reusable ? " · replay free" : ""}`;
    const cacheState = String(scan.cache_status || scan.cacheStatus || "").toLowerCase();
    const cached = scan.cached_reusable === true || scan.cached === true || /cache|replay/.test(cacheState);
    if (cached) return "Cached · 0 credits";
    const credits = Number(scan.credits_charged ?? scan.creditsCharged);
    return Number.isFinite(credits) ? `${credits} ${credits === 1 ? "credit" : "credits"}` : "";
  }

  async function toggleScanHistoryDetail(scanId) {
    const state = window.__rolesiftScanHistoryState;
    if (!state?.token || !scanId) return;
    if (state.selectedScanId === scanId && state.detailCache?.[scanId]?.ok !== false) {
      closeScanHistoryDetail(scanId);
      return;
    }
    state.selectedScanId = scanId;
    state.detailCache = {};
    state.detailLoadingId = scanId;
    refreshScanHistoryList();
    focusScanHistoryViewButton(scanId);
    const payload = await fetchScanHistory(state.token, { id: scanId });
    if (state.selectedScanId !== scanId) return;
    if (state.detailLoadingId === scanId) state.detailLoadingId = "";
    if (!payload?.ok || !payload.scan) {
      state.detailCache[scanId] = {
        ok: false,
        message: payload?.message || "Could not load this scan."
      };
      refreshScanHistoryList();
      focusScanHistoryViewButton(scanId);
      return;
    }
    state.detailCache[scanId] = {
      ok: true,
      scan: payload.scan
    };
    refreshScanHistoryList();
    focusScanHistoryViewButton(scanId);
  }

  function focusScanHistoryViewButton(scanId) {
    requestAnimationFrame(() => {
      document.querySelector(`[data-scan-view="${CSS.escape(scanId)}"]`)?.focus({ preventScroll: true });
    });
  }

  function closeScanHistoryDetail(focusScanId = "") {
    const state = window.__rolesiftScanHistoryState;
    if (state) {
      const previousScanId = focusScanId || state.selectedScanId || "";
      state.selectedScanId = "";
      state.detailLoadingId = "";
      state.detailCache = {};
      refreshScanHistoryList();
      if (previousScanId) focusScanHistoryViewButton(previousScanId);
    }
  }

  function clearPrivateDashboardState() {
    const state = window.__rolesiftScanHistoryState;
    if (state) {
      state.token = "";
      state.scans = [];
      state.selectedScanId = "";
      state.detailLoadingId = "";
      state.detailCache = {};
      state.applicationByScanId = {};
      state.applicationScanIds = new Set();
      state.priorityPlanScanIds = new Set();
      state.priorityPlanErrorByScanId = {};
    }
    if (window.__rolesiftApplicationsState) {
      window.__rolesiftApplicationsState.token = "";
      window.__rolesiftApplicationsState.applications = [];
      window.__rolesiftApplicationsState.detailScanCache = {};
      window.__rolesiftApplicationsState.selectedApplicationId = "";
    }
    if (window.__rolesiftPriorityPlanState) {
      window.__rolesiftPriorityPlanState.token = "";
      window.__rolesiftPriorityPlanState.payload = null;
      window.__rolesiftPriorityPlanState.expandedRoleId = "";
    }
    if (window.__rolesiftRolePathState) {
      window.__rolesiftRolePathState.token = "";
      window.__rolesiftRolePathState.scans = [];
      window.__rolesiftRolePathState.applications = [];
      window.__rolesiftRolePathState.options = [];
      window.__rolesiftRolePathState.payload = null;
      window.__rolesiftRolePathState.selectedValue = "";
    }
    if (window.__rolesiftPlaybookState) {
      window.__rolesiftPlaybookState.token = "";
      window.__rolesiftPlaybookState.scans = [];
      window.__rolesiftPlaybookState.applications = [];
      window.__rolesiftPlaybookState.options = [];
      window.__rolesiftPlaybookState.payload = null;
      window.__rolesiftPlaybookState.selectedValue = "";
    }
  }

  async function handleScanHistoryAddApplication(scanId, button) {
    const state = window.__rolesiftScanHistoryState;
    if (!state?.token || !scanId || state.applicationScanIds?.has(scanId)) return;
    if (state.applicationsAvailable === false) {
      state.detailCache[scanId] = {
        ok: false,
        message: "Apply the Applications database migration before adding scanned jobs."
      };
      state.selectedScanId = scanId;
      refreshScanHistoryList();
      return;
    }
    const originalText = button?.textContent || "";
    if (button) {
      button.disabled = true;
      button.textContent = "Adding...";
    }
    state.applicationLoadingScanId = scanId;
    refreshScanHistoryList();
    const payload = await createApplicationFromScan(state.token, scanId);
    state.applicationLoadingScanId = "";
    if (!payload?.ok || !payload.application) {
      if (button) {
        button.disabled = false;
        button.textContent = originalText || "Add";
      }
      state.detailCache[scanId] = {
        ok: false,
        message: payload?.message || "Could not add this scan to Applications."
      };
      state.selectedScanId = scanId;
      refreshScanHistoryList();
      return;
    }
    state.applicationByScanId = {
      ...(state.applicationByScanId || {}),
      [scanId]: payload.application
    };
    state.applicationScanIds = new Set([...(state.applicationScanIds || []), scanId]);
    state.applicationsAvailable = true;
    refreshScanHistoryList();
  }

  async function handleScanHistoryAddPriority(scanId, button) {
    const state = window.__rolesiftScanHistoryState;
    if (!state?.token || !scanId || state.priorityPlanScanIds?.has(scanId)) return;
    state.priorityPlanLoadingScanId = scanId;
    if (state.priorityPlanErrorByScanId) delete state.priorityPlanErrorByScanId[scanId];
    refreshScanHistoryList();
    const payload = await requestPriorityPlan(state.token, "POST", { scan_result_id: scanId });
    state.priorityPlanLoadingScanId = "";
    if (!payload?.ok) {
      state.priorityPlanErrorByScanId = {
        ...(state.priorityPlanErrorByScanId || {}),
        [scanId]: payload?.message || "Could not add this role to the Priority Plan."
      };
      refreshScanHistoryList();
      return;
    }
    const roles = [...(payload.plan?.active_roles || []), ...(payload.plan?.completed_roles || [])];
    state.priorityPlanScanIds = new Set(roles.map((role) => role.source_scan_result_id).filter(Boolean));
    state.priorityPlanAvailable = true;
    refreshScanHistoryList();
  }

  async function handleScanHistoryRemoveApplication(scanId, button) {
    const state = window.__rolesiftScanHistoryState;
    if (!state?.token || !scanId) return;
    const application = state.applicationByScanId?.[scanId];
    if (!application?.id) return;
    const scan = state.scans.find((item) => item.id === scanId);
    const confirmed = await requestConfirmation({
      title: "Remove from Applications?",
      message: `${getDisplayJobTitle(scan || {})} will leave Applications, but its saved scan will remain available here.`,
      confirmLabel: "Remove application"
    });
    if (!confirmed) return;
    if (button) { button.disabled = true; button.textContent = "Removing..."; }
    const payload = await deleteApplication(state.token, application.id);
    if (!payload?.ok) {
      if (button) { button.disabled = false; button.textContent = "Applied"; }
      return;
    }
    state.applicationScanIds?.delete(scanId);
    if (state.applicationByScanId) delete state.applicationByScanId[scanId];
    refreshScanHistoryList();
  }

  async function handleScanHistoryDelete(scanId, button) {
    const state = window.__rolesiftScanHistoryState;
    if (!state?.token || !scanId) return;
    const scan = state.scans.find((item) => item.id === scanId);
    const confirmed = await requestConfirmation({
      title: "Delete this saved scan?",
      message: `${getDisplayJobTitle(scan || {})} will be removed from Scan History. Linked application records remain intact.`,
      confirmLabel: "Delete scan"
    });
    if (!confirmed) return;
    button.disabled = true;
    button.textContent = "Deleting...";
    const payload = await deleteScanHistoryItem(state.token, scanId);
    if (!payload?.ok) {
      button.disabled = false;
      button.textContent = "Delete";
      state.detailCache[scanId] = {
        ok: false,
        message: payload?.message || "Could not delete this scan."
      };
      state.selectedScanId = scanId;
      refreshScanHistoryList();
      return;
    }
    state.scans = state.scans.filter((scan) => scan.id !== scanId);
    delete state.detailCache[scanId];
    if (state.selectedScanId === scanId) {
      closeScanHistoryDetail();
      return;
    }
    refreshScanHistoryList();
  }

  async function openPasteJobModal() {
    const state = window.__rolesiftScanHistoryState;
    if (!state?.token) return;
    const allowance = await fetchScanAllowance(state.token);
    const unit = allowance?.scanQuota ? "scan" : "credits";
    const quick = pasteScanOption(allowance, "quick");
    const full = pasteScanOption(allowance, "full");
    const deep = pasteScanOption(allowance, "deep");
    const firstAllowed = [quick, full, deep].find((option) => option.allowed)?.value || "";
    const allowanceUnavailable = !allowance?.ok;
    const modal = document.createElement("div");
    modal.className = "paste-job-overlay";
    modal.setAttribute("data-paste-job-overlay", "");
    modal.innerHTML = `
      <div class="paste-job-modal" role="dialog" aria-modal="true" aria-label="Paste a job">
        <div class="paste-job-modal-header">
          <h2>Paste a job</h2>
          <button class="paste-job-modal-close" type="button" aria-label="Close" data-paste-job-close>&#x2715;</button>
        </div>
        <form class="paste-job-modal-form" data-paste-job-form novalidate>
          <div class="paste-job-row">
            <div class="paste-job-field">
              <label>Job title</label>
              <input name="job_title" type="text" placeholder="Graduate Finance Analyst" maxlength="240" autocomplete="off">
            </div>
            <div class="paste-job-field">
              <label>Company</label>
              <input name="company" type="text" placeholder="Goldman Sachs" maxlength="240" autocomplete="off">
            </div>
          </div>
          <div class="paste-job-field">
            <label>Source URL <span class="paste-job-label-note">optional</span></label>
            <input name="source_url" type="url" placeholder="https://..." maxlength="2000" autocomplete="off">
          </div>
          <div class="paste-job-field">
            <label>Job description <span class="paste-job-label-note">required</span></label>
            <textarea name="job_text" placeholder="Paste the full job description here…" rows="8" maxlength="50000"></textarea>
          </div>
          <div class="paste-job-depth-section">
            <p class="paste-job-depth-label">Scan depth</p>
            <div class="paste-job-depth-options">
              ${[
                { value: "quick", label: "Quick Check", sub: "Verdict, blocker, next action", cost: quick.cost, allowed: quick.allowed },
                { value: "full", label: "Profile Match", sub: "Fit, evidence, and risk", cost: full.cost, allowed: full.allowed },
                { value: "deep", label: "Application Strategy", sub: "Prioritised application plan", cost: deep.cost, allowed: deep.allowed }
              ].map(({ value, label, sub, cost, allowed }) => `
                <label class="paste-job-depth-option${!allowed ? " disabled" : ""}">
                  <input type="radio" name="scan_type" value="${escapeHtml(value)}"${value === firstAllowed ? " checked" : ""}${!allowed ? " disabled" : ""}>
                  <span class="paste-job-depth-card">
                    <strong>${escapeHtml(label)}</strong>
                    <span>${escapeHtml(sub)}</span>
                    <span class="paste-job-credits">${escapeHtml(String(cost))} ${unit}</span>
                  </span>
                </label>
              `).join("")}
            </div>
          </div>
          <p class="paste-job-error" data-paste-job-error${allowanceUnavailable ? "" : " hidden"}>${allowanceUnavailable ? "Scan allowance could not be loaded. Close this window and try again." : ""}</p>
          <button class="paste-job-submit" type="submit"${firstAllowed ? "" : " disabled"}>${firstAllowed ? `Scan this job — ${escapeHtml(String(([quick, full, deep].find((option) => option.value === firstAllowed) || quick).cost))} ${unit}` : "Scanning unavailable"}</button>
        </form>
      </div>
    `;
    document.body.appendChild(modal);
    modal.querySelector("textarea[name='job_text']")?.focus();

    // Update submit label when depth changes
    const form = modal.querySelector("[data-paste-job-form]");
    const submitBtn = modal.querySelector(".paste-job-submit");
    const depthOptions = { quick, full, deep };
    form?.querySelectorAll("input[name='scan_type']").forEach((radio) => {
      radio.addEventListener("change", () => {
        const cost = depthOptions[radio.value]?.cost ?? "?";
        if (submitBtn) submitBtn.textContent = `Scan this job — ${cost} ${unit}`;
        form.querySelectorAll(".paste-job-depth-option").forEach((opt) => opt.classList.remove("selected"));
        radio.closest(".paste-job-depth-option")?.classList.add("selected");
      });
    });
    // Mark initial selected
    form?.querySelector(`input[name='scan_type']:checked`)?.closest(".paste-job-depth-option")?.classList.add("selected");

    modal.addEventListener("click", (e) => {
      if (e.target === modal || e.target.closest("[data-paste-job-close]")) closePasteJobModal();
    });
    document.addEventListener("keydown", pasteJobEscHandler);
    form?.addEventListener("submit", handlePasteJobSubmit);
  }

  function pasteScanOption(allowance, scanType) {
    const normalizedType = scanType === "full" ? "full_cv" : scanType;
    const allowedTypes = new Set(Array.isArray(allowance?.allowedScanTypes) ? allowance.allowedScanTypes : []);
    const costs = allowance?.scanCreditCosts && typeof allowance.scanCreditCosts === "object"
      ? allowance.scanCreditCosts
      : {};
    const fallbackCosts = { quick: 2, full_cv: 5, deep: 10 };
    const cost = allowance?.scanQuota ? 1 : Math.max(0, Number(costs[normalizedType] ?? fallbackCosts[normalizedType]));
    const creditsRemaining = Number(allowance?.creditsRemaining);
    const hasCredits = allowance?.scanQuota ? allowance.scanQuota.remaining >= 1 : allowance?.creditsRemaining === null || (Number.isFinite(creditsRemaining) && creditsRemaining >= cost);
    const deepRemaining = allowance?.deepScansRemaining;
    const hasDeepAllowance = scanType !== "deep" || deepRemaining === null || Number(deepRemaining) > 0;
    return {
      value: scanType,
      cost,
      allowed: Boolean(
        allowance?.ok &&
        !allowance.privateBetaBlocked &&
        allowedTypes.has(normalizedType) &&
        hasCredits &&
        hasDeepAllowance
      )
    };
  }

  function pasteJobEscHandler(e) {
    if (e.key === "Escape") closePasteJobModal();
  }

  function closePasteJobModal() {
    document.querySelector("[data-paste-job-overlay]")?.remove();
    document.removeEventListener("keydown", pasteJobEscHandler);
  }

  async function handlePasteJobSubmit(e) {
    e.preventDefault();
    const state = window.__rolesiftScanHistoryState;
    if (!state?.token) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    const jobText = String(data.get("job_text") || "").trim();
    const errorEl = form.querySelector("[data-paste-job-error]");
    if (!jobText) {
      if (errorEl) { errorEl.textContent = "Please paste a job description."; errorEl.hidden = false; }
      form.querySelector("textarea[name='job_text']")?.focus();
      return;
    }
    const submitBtn = form.querySelector(".paste-job-submit");
    const originalLabel = submitBtn?.textContent || "Scan this job";
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "Scanning…"; }
    if (errorEl) errorEl.hidden = true;
    const requestId = form.dataset.scanRequestId || createSiteScanRequestId();
    form.dataset.scanRequestId = requestId;
    try {
      const response = await fetch("/api/analyze-job", {
        method: "POST",
        headers: {
          "Accept": "application/json",
          "Authorization": `Bearer ${state.token}`,
          "Content-Type": "application/json",
          "X-RoleSift-Request-Id": requestId
        },
        body: JSON.stringify({
          request_id: requestId,
          job_text: jobText,
          job_title: String(data.get("job_title") || "").trim(),
          company: String(data.get("company") || "").trim(),
          source_url: String(data.get("source_url") || "").trim(),
          scan_type: data.get("scan_type") || "quick",
          source_mode: "manual_paste",
          description_state: "manual_paste",
          scan_quality: "manual_paste",
          extraction_method: "manual_paste",
          restricted_source: true
        })
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) {
        if (["SCAN_RESERVATION_EXPIRED", "SCAN_RESULT_UNAVAILABLE"].includes(payload?.error)) {
          form.dataset.scanRequestId = "";
        }
        const msg = payload?.message || "Scan failed. Please try again.";
        if (errorEl) { errorEl.textContent = msg; errorEl.hidden = false; }
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = originalLabel; }
        return;
      }
      closePasteJobModal();
      // Reload scan history to show the new result
      const fresh = await fetchScanHistory(state.token);
      if (fresh?.ok) {
        state.scans = Array.isArray(fresh.scans) ? fresh.scans : state.scans;
        state.insights = fresh.insights || state.insights;
      }
      refreshScanHistoryList();
      if (payload.scan_result_id && state.scans.some((scan) => scan.id === payload.scan_result_id)) {
        await toggleScanHistoryDetail(payload.scan_result_id);
      }
    } catch {
      if (errorEl) { errorEl.textContent = "Network error. Please try again."; errorEl.hidden = false; }
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = originalLabel; }
    }
  }

  function createSiteScanRequestId() {
    const randomPart = globalThis.crypto?.randomUUID
      ? globalThis.crypto.randomUUID().replace(/-/g, "")
      : Math.random().toString(36).slice(2, 14);
    return `web_scan_${Date.now().toString(36)}_${randomPart}`.slice(0, 120);
  }

  function renderScanHistoryDetail(scan = {}, state = window.__rolesiftScanHistoryState || {}, options = {}) {
    const recommendation = scan.recommended_action || scan.decision_verdict || scan.verdict || scan.recommendation;
    const sourceHref = safeHttpHref(scan.source_url || scan.job_url);
    const privateCopy = scan.restricted_source || scan.private_to_user
      ? `<p class="dashboard-note">This scan is private to your account.${sourceHref ? " The original job link is kept as a private reference." : ""}</p>`
      : "";
    const qualityWarning = renderScanHistoryQualityWarning(scan);
    return `
      <div class="scan-history-detail-head">
        <div>
          <h2>${escapeHtml(getDisplayJobTitle(scan))}</h2>
          <p>${escapeHtml(getDisplayCompany(scan))} · ${escapeHtml(formatDateTime(scan.created_at))}</p>
        </div>
        <div class="scan-history-detail-actions">
          ${renderScanPriorityAction(scan, state, { compact: false })}
          ${renderScanApplicationAction(scan, state, { compact: false })}
          ${sourceHref
            ? `<a class="button secondary light scan-detail-open-job" href="${escapeHtml(sourceHref)}" target="_blank" rel="noopener noreferrer">Open original job</a>`
            : `<button class="button secondary light scan-detail-open-job" type="button" disabled title="No job URL saved for this scan">Open original job</button>`}
          ${options.hideDelete ? "" : `<button class="button secondary light danger" type="button" data-scan-delete="${escapeHtml(scan.id)}">Delete</button>`}
        </div>
      </div>
      <div class="stack-list">
        <div><span><svg width="13" height="13" viewBox="0 0 15 15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7.5" cy="7.5" r="6"/><circle cx="7.5" cy="7.5" r="3"/><circle cx="7.5" cy="7.5" r="0.8" fill="currentColor" stroke="none"/></svg>Score</span><span class="scan-history-score-pill tone-${scoreTone(scan.overall_score)}">${escapeHtml(formatScanHistoryScore(scan.overall_score))}</span></div>
        <div><span><svg width="13" height="13" viewBox="0 0 15 15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="2,8 5.5,11.5 13,4"/></svg>Recommendation</span><span class="scan-history-recommendation-pill tone-${escapeHtml(verdictTone(recommendation))}">${escapeHtml(recommendationLabel(recommendation))}</span></div>
        <div><span><svg width="13" height="13" viewBox="0 0 15 15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 8.5a3.5 3.5 0 0 0 4.95 0l2-2a3.5 3.5 0 0 0-4.95-4.95l-1 1"/><path d="M8.5 6.5a3.5 3.5 0 0 0-4.95 0l-2 2a3.5 3.5 0 0 0 4.95 4.95l1-1"/></svg>Source</span><b>${escapeHtml(scan.source_domain || "--")}</b></div>
        <div><span><svg width="13" height="13" viewBox="0 0 15 15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.5 1.5l1.6 3.3 3.6.5-2.6 2.5.6 3.6L7.5 9.7l-3.2 1.7.6-3.6L2.3 5.3l3.6-.5z"/></svg>Scan quality</span><b class="scan-quality-text tone-${scanQualityTone(scan.scan_quality)}">${escapeHtml(scanQualityLabel(scan.scan_quality))}</b></div>
      </div>
      ${(() => {
        if (!scan.result_summary) return "";
        const tone = verdictTone(recommendation);
        return `<p class="scan-history-summary large tone-${escapeHtml(tone)}">${escapeHtml(scan.result_summary)}</p>`;
      })()}
      ${privateCopy}
      ${qualityWarning}
      ${renderFullScanResult(scan.full_scan_result, scan)}
    `;
  }

  function renderScanHistoryQualityWarning(scan = {}) {
    const quality = String(scan.scan_quality || scan.description_state || "").toLowerCase();
    const isIncomplete = /partial|uncertain|incomplete|missing|truncated/.test(quality);
    return isIncomplete
      ? `<p class="dashboard-note warning scan-history-warning">This scan may be based on an incomplete job description.</p>`
      : "";
  }

  function renderFullScanResult(result, scan = {}) {
    if (!result || typeof result !== "object" || !Object.keys(result).length) {
      return renderScanHistoryFallbackDetail(scan);
    }
    const view = scanHistoryResultView(result, scan);
    return `
      <section class="scan-full-result scan-decision-product" aria-label="Saved scan decision">
        <div class="scan-decision-hero tone-${escapeHtml(view.tone)}">
          <div>
            <span>Saved decision</span>
            <h3>${escapeHtml(view.decision)}</h3>
            ${view.confidence ? `<p>${escapeHtml(view.confidence)} confidence</p>` : ""}
          </div>
          ${view.score ? `<strong><span>${escapeHtml(view.score)}</span><small>/100</small></strong>` : ""}
        </div>
        <div class="scan-decision-sections">
          ${view.nextAction ? renderScanHistoryDecisionCard("Next action", [view.nextAction], "action") : ""}
          ${view.blockers.length ? renderScanHistoryDecisionCard("Blockers & gaps", view.blockers, "warning") : ""}
          ${view.reasons.length ? renderScanHistoryDecisionCard("Why this decision", view.reasons, "evidence") : ""}
          ${view.strengths.length ? renderScanHistoryDecisionCard("Confirmed strengths", view.strengths, "positive") : ""}
          ${view.requirements.length ? renderScanHistoryDecisionCard("Role requirements", view.requirements, "neutral") : ""}
        </div>
        <details class="scan-result-details">
          <summary>View complete saved analysis</summary>
          <div class="scan-result-tree">
            <p>Saved from the original RoleSift analysis, with private job text excluded.</p>
            ${renderFullResultValue(result, "scan_result", 0)}
          </div>
        </details>
      </section>
    `;
  }

  function scanHistoryResultView(result = {}, scan = {}) {
    const overall = result.overall_assessment || result.overallAssessment || {};
    const recommendation = scan.recommended_action || scan.decision_verdict || scan.verdict || scan.recommendation || overall.verdict || result.decisionLabel || result.decision;
    const numericScore = Number(scan.overall_score ?? overall.score ?? result.overallScore ?? result.fitScore ?? result.score);
    const confidence = cleanDisplayText(overall.confidence || result.confidenceLevel || result.confidence || "");
    const blocker = cleanDisplayText(result.biggestBlocker || result.biggest_blocker || scan.biggest_blocker || "");
    const strengths = uniqueDisplayList([
      ...(Array.isArray(result.matched_skills) ? result.matched_skills : []),
      ...(Array.isArray(result.matchedSkills) ? result.matchedSkills : []),
      ...(Array.isArray(result.positiveSignals) ? result.positiveSignals : []),
      ...(Array.isArray(scan.matched_skills) ? scan.matched_skills : [])
    ]).slice(0, 6);
    const blockers = uniqueDisplayList([
      ...(blocker ? [blocker] : []),
      ...(Array.isArray(result.red_flags) ? result.red_flags : []),
      ...(Array.isArray(result.redFlags) ? result.redFlags : []),
      ...(Array.isArray(result.missing_skills) ? result.missing_skills : []),
      ...(Array.isArray(result.missingSkills) ? result.missingSkills : []),
      ...(Array.isArray(result.missingInformation) ? result.missingInformation : []),
      ...(Array.isArray(scan.missing_skills) ? scan.missing_skills : [])
    ]).slice(0, 6);
    const reasons = uniqueDisplayList([
      ...(Array.isArray(result.topReasons) ? result.topReasons : []),
      result.summary,
      result.verdictExplanation,
      result.final_decision?.reasoning,
      result.shouldApply?.reasoning
    ]).slice(0, 5);
    const actions = uniqueDisplayList([
      result.recommendedNextStep,
      ...(Array.isArray(result.tailoring_suggestions) ? result.tailoring_suggestions : []),
      ...(Array.isArray(result.howToImproveFit) ? result.howToImproveFit : []),
      ...(Array.isArray(scan.tailoring_suggestions) ? scan.tailoring_suggestions : [])
    ]);
    const requirementsObject = result.role_requirements || result.roleRequirements || {};
    const requirements = Object.entries(requirementsObject)
      .filter(([, value]) => value !== null && value !== undefined && value !== "")
      .slice(0, 6)
      .map(([key, value]) => `${scanResultFieldLabel(key)}: ${formatFullResultPrimitive(value)}`);
    return {
      decision: recommendationLabel(recommendation || overall.verdict),
      tone: verdictTone(recommendation || overall.verdict),
      score: Number.isFinite(numericScore) ? String(Math.round(numericScore)) : "",
      confidence,
      nextAction: actions[0] || "Review the strongest evidence and blocker before deciding whether to apply.",
      blockers,
      reasons,
      strengths,
      requirements
    };
  }

  function renderScanHistoryDecisionCard(title, items = [], tone = "neutral") {
    const cleanItems = uniqueDisplayList(items).slice(0, 6);
    if (!cleanItems.length) return "";
    return `
      <article class="scan-decision-card tone-${escapeHtml(tone)}">
        <h4>${escapeHtml(title)}</h4>
        ${cleanItems.length === 1 ? `<p>${escapeHtml(cleanItems[0])}</p>` : `<ul>${cleanItems.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`}
      </article>
    `;
  }

  function renderScanHistoryFallbackDetail(scan = {}) {
    return `
      <section class="scan-full-result" aria-label="Saved scan overview">
        <div class="scan-result-tree">
          <div class="scan-result-tree-head">
            <h3>Saved scan overview</h3>
            <p>This older scan only has summary fields available.</p>
          </div>
          ${scan.result_summary ? `<p class="scan-history-summary large">${escapeHtml(scan.result_summary)}</p>` : ""}
          ${renderScanHistoryTextList("Matched skills", scan.matched_skills)}
          ${renderScanHistoryTextList("Missing skills", scan.missing_skills)}
          ${renderScanHistoryFlags(scan.red_flags)}
          ${renderScanHistoryTextList("Tailoring suggestions", scan.tailoring_suggestions)}
        </div>
      </section>
    `;
  }

  function renderFullResultValue(value, key = "", depth = 0) {
    if (value === null || value === undefined || value === "") return "";
    if (Array.isArray(value)) {
      if (!value.length) return "";
      return `
        <ul class="scan-result-list">
          ${value.map((item) => `<li>${renderFullResultValue(item, key, depth + 1)}</li>`).join("")}
        </ul>
      `;
    }
    if (typeof value === "object") {
      const entries = Object.entries(value).filter(([, item]) => item !== null && item !== undefined && item !== "");
      if (!entries.length) return "";
      return `
        <div class="scan-result-object depth-${Math.min(depth, 4)}">
          ${entries.map(([childKey, item]) => renderFullResultField(childKey, item, depth)).join("")}
        </div>
      `;
    }
    return `<span class="scan-result-primitive">${escapeHtml(formatFullResultPrimitive(value))}</span>`;
  }

  function renderFullResultField(key, value, depth = 0) {
    const label = scanResultFieldLabel(key);
    const nested = value && typeof value === "object";
    if (nested) {
      const icon = scanResultFieldIcon(key);
      return `
        <section class="scan-result-block depth-${Math.min(depth, 4)}">
          <h4><span class="scan-result-icon" aria-hidden="true">${icon}</span>${escapeHtml(label)}</h4>
          ${renderFullResultValue(value, key, depth + 1)}
        </section>
      `;
    }
    return `
      <div class="scan-result-line">
        <span>${escapeHtml(label)}</span>
        <b>${escapeHtml(formatFullResultPrimitive(value))}</b>
      </div>
    `;
  }

  function formatFullResultPrimitive(value) {
    if (typeof value === "boolean") return value ? "Yes" : "No";
    if (typeof value === "number") return Number.isInteger(value) ? String(value) : value.toFixed(1);
    return String(value || "");
  }

  function scanResultFieldLabel(key) {
    const clean = String(key || "")
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .replace(/[_.$-]+/g, " ")
      .trim();
    return clean ? titleCase(clean) : "Detail";
  }

  function scanResultFieldIcon(key) {
    const clean = String(key || "").toLowerCase();
    if (clean.includes("risk") || clean.includes("flag") || clean.includes("block"))
      return `<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="#dc2626" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="7" r="6"/><line x1="7" y1="4.5" x2="7" y2="7.5"/><circle cx="7" cy="9.8" r="0.7" fill="#dc2626" stroke="none"/></svg>`;
    if (clean.includes("missing") || clean.includes("gap"))
      return `<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="#d97706" stroke-width="1.8" stroke-linecap="round"><circle cx="7" cy="7" r="6"/><line x1="4.5" y1="7" x2="9.5" y2="7"/></svg>`;
    if (clean.includes("match") || clean.includes("skill"))
      return `<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="#16a34a" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="7" r="6"/><path d="M4.5 7.2l2 2 3-3.5"/></svg>`;
    if (clean.includes("tailor") || clean.includes("suggest"))
      return `<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="#8b5cf6" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 1.5l3 3L5 12H2V9L9.5 1.5z"/><line x1="7.5" y1="3.5" x2="10.5" y2="6.5"/></svg>`;
    if (clean.includes("require") || clean.includes("criteria"))
      return `<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="#2952c4" stroke-width="1.8" stroke-linecap="round"><line x1="5" y1="4" x2="12" y2="4"/><line x1="5" y1="7" x2="12" y2="7"/><line x1="5" y1="10" x2="12" y2="10"/><circle cx="2.5" cy="4" r="0.8" fill="#2952c4" stroke="none"/><circle cx="2.5" cy="7" r="0.8" fill="#2952c4" stroke="none"/><circle cx="2.5" cy="10" r="0.8" fill="#2952c4" stroke="none"/></svg>`;
    if (clean.includes("overall") || clean.includes("assessment") || clean.includes("summary"))
      return `<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="#2952c4" stroke-width="1.8" stroke-linecap="round"><circle cx="7" cy="7" r="5.5"/><circle cx="7" cy="7" r="2.5"/></svg>`;
    if (clean.includes("recommend") || clean.includes("decision") || clean.includes("apply"))
      return `<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="#2952c4" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 7h10M8 3l4 4-4 4"/></svg>`;
    return `<svg width="14" height="14" viewBox="0 0 14 14" fill="#94a3b8"><circle cx="7" cy="7" r="2.5"/></svg>`;
  }

  function getDisplayJobTitle(scan = {}) {
    const candidates = [
      scan.display_job_title,
      scan.job_title,
      scan.jobTitle,
      scan.jobMetadata?.title,
      scan.metadata?.title
    ];
    const title = candidates.map(cleanDisplayText).find(isUsefulDisplayJobTitle);
    return title || "Untitled scan";
  }

  function getDisplayCompany(scan = {}) {
    const candidates = [
      scan.display_company,
      scan.company,
      scan.companyName,
      scan.jobMetadata?.company,
      scan.metadata?.company
    ];
    const company = candidates.map(cleanDisplayText).find(isUsefulDisplayCompany);
    return company || "Unknown company";
  }

  function cleanDisplayText(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  function isUsefulDisplayJobTitle(value) {
    const text = cleanDisplayText(value);
    if (!text) return false;
    const lower = text.toLowerCase();
    if ([
      "unknown role",
      "current job",
      "detected job",
      "pasted job description",
      "untitled role",
      "untitled scan",
      "jobs",
      "job",
      "jobs & opportunities",
      "jobs and opportunities",
      "careers",
      "open positions",
      "search results",
      "job search",
      "home",
      "feed",
      "messages",
      "notifications",
      "manual paste",
      "open original"
    ].includes(lower)) return false;
    if (/^\d+\s+notifications?$/i.test(text)) return false;
    if (/^(?:job alerts?|recommended jobs|similar jobs|new jobs for you)$/i.test(text)) return false;
    if (text.length > 180) return false;
    return !(/\b(?:responsibilities|requirements|qualifications|benefits|salary|about the role|job description)\b/i.test(text) && text.length > 90);
  }

  function isUsefulDisplayCompany(value) {
    const text = cleanDisplayText(value);
    if (!text) return false;
    if (["unknown company", "unknown employer", "company", "notifications", "messages", "search", "home", "feed"].includes(text.toLowerCase())) return false;
    if (/^\d+\s+notifications?$/i.test(text)) return false;
    return text.length <= 140;
  }

  function renderScanHistoryTextList(title, items = []) {
    const clean = Array.isArray(items) ? items.filter(Boolean).slice(0, 8) : [];
    if (!clean.length) return "";
    return `
      <section class="scan-history-detail-section">
        <h3>${escapeHtml(title)}</h3>
        <ul class="insight-list">
          ${clean.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
        </ul>
      </section>
    `;
  }

  function renderScanHistoryFlags(flags = []) {
    const clean = Array.isArray(flags) ? flags.filter(Boolean).slice(0, 8) : [];
    if (!clean.length) return "";
    return `
      <section class="scan-history-detail-section">
        <h3>Red flags</h3>
        <ul class="scan-history-flag-list">
          ${clean.map((flag) => `
            <li>
              <strong>${escapeHtml(flag.title || flag.category || "Flag")}</strong>
              ${flag.detail ? `<span>${escapeHtml(flag.detail)}</span>` : ""}
            </li>
          `).join("")}
        </ul>
      </section>
    `;
  }

  function scanFilterValue(name) {
    const el = document.querySelector(`[data-scan-filter="${name}"]:not([type="checkbox"]):not([type="radio"])`);
    if (el) return String(el.value || "").trim().toLowerCase();
    const checked = document.querySelector(`[data-scan-filter="${name}"][type="radio"]:checked`);
    return checked ? String(checked.value || "").trim().toLowerCase() : "";
  }

  function scanFilterValues(name) {
    return Array.from(document.querySelectorAll(`[data-scan-filter="${name}"][type="checkbox"]:checked`))
      .map((el) => String(el.value || "").trim().toLowerCase())
      .filter(Boolean);
  }

  function scanSortValue() {
    return document.querySelector('[data-scan-sort="order"]:checked')?.value || "date";
  }

  function uniqueScanValues(values = []) {
    return Array.from(new Set(values.map((value) => String(value || "").trim().toLowerCase()).filter(Boolean))).sort();
  }

  function topCountLabel(values = []) {
    const top = Array.isArray(values) ? values[0] : null;
    return top ? `${top.label} (${top.count})` : "--";
  }

  function topRecommendationLabel(values = []) {
    const top = Array.isArray(values) ? values[0] : null;
    return top ? `${recommendationLabel(top.label)} (${top.count})` : "--";
  }

  function formatScanHistoryScore(value) {
    const number = Number(value);
    return Number.isFinite(number) ? `${Math.round(number)}` : "--";
  }

  function recommendationLabel(value) {
    return {
      strong_apply: "Strong apply",
      apply: "Apply",
      apply_after_tailoring: "Apply after tailoring",
      maybe: "Review before applying",
      skip: "Skip",
      high_risk: "Skip"
    }[String(value || "").toLowerCase()] || titleCase(value || "Not recorded");
  }

  function scanQualityLabel(value) {
    return {
      full: "Complete",
      expanded_current_job: "Expanded job",
      partial_or_uncertain: "Partial",
      manual_paste: "Manual paste"
    }[String(value || "").toLowerCase()] || "Unknown";
  }

  function scanQualityTone(value) {
    const v = String(value || "").toLowerCase();
    if (v === "full" || v === "expanded_current_job") return "green";
    if (v === "partial_or_uncertain" || v === "manual_paste") return "amber";
    return "red";
  }

  function safeHttpHref(value) {
    try {
      const url = new URL(value);
      return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
    } catch {
      return "";
    }
  }

  function shortSourceDomain(value) {
    const text = cleanDisplayText(value);
    if (!text) return "";
    try {
      return new URL(text).hostname.replace(/^www\./, "").slice(0, 38);
    } catch {
      return text.replace(/^www\./, "").slice(0, 38);
    }
  }

  function dashboardLogoutButtonMarkup() {
    return `<button class="button secondary light dashboard-logout-button" type="button" data-logout aria-describedby="dashboardLogoutStatus">Log out</button>`;
  }

  function dashboardNoticeMarkup(notice) {
    if (!notice?.message) return "";
    return `<p class="dashboard-logout-status ${notice.isError ? "error" : "success"}" role="status" aria-live="polite">${escapeHtml(notice.message)}</p>`;
  }

  function renderBetaAccessNotice(account = {}) {
    if (normalizeSitePlan(account.plan) !== "beta") return "";
    if (Number(account.credits_remaining || 0) > 0) {
      return `
        <section class="dashboard-card wide">
          <h2>Invite access is active</h2>
          <p>You have ${escapeHtml(account.credits_remaining)} invite-access ${Number(account.credits_remaining) === 1 ? "credit" : "credits"} remaining. Paid plans are not live during limited access.</p>
        </section>
      `;
    }
    return `
      <section class="dashboard-card wide">
        <h2>You have used your invite-access credits</h2>
        <p>Please submit feedback or contact support for more access. Your account and dashboard remain available.</p>
        <div class="hero-actions">
          <a class="button primary dark" href="${getNavRoutes().feedback}">Submit feedback</a>
          <a class="button secondary light" href="${getNavRoutes().contact}">Contact support</a>
        </div>
      </section>
    `;
  }

  function renderAdminHomeDashboard(dashboard, { session, token, adminSummary, account }) {
    const routes = getNavRoutes();
    const metrics = adminSummary.metrics || {};
    const betaMetrics = adminSummary.beta_feedback_metrics || {};
    const accountReady = account?.ok;
    dashboard.innerHTML = `
      <section class="dashboard-head">
        <div>
          <span class="eyebrow">Admin dashboard</span>
          <h1>RoleSift internal control room</h1>
          <p>This account is authorised for internal MVP validation, testing credits, and operational checks. Student users still see the normal dashboard.</p>
        </div>
        <div class="admin-meta">
          <span>Signed in as ${escapeHtml(session.email || "admin")}</span>
          <span>Admin gate: ${escapeHtml(adminSummary.admin?.method || "server")}</span>
          ${dashboardLogoutButtonMarkup()}
          <p id="dashboardLogoutStatus" class="dashboard-logout-status" role="status" aria-live="polite" data-logout-status hidden></p>
        </div>
      </section>

      <section class="metric-grid">
        ${dashboardMetric(metrics.total_scans ?? 0, "Participant scans")}
        ${dashboardMetric(metrics.unique_participants ?? 0, "Unique participants")}
        ${dashboardMetric(formatPercent(metrics.decision_changed_percentage), "Decisions changed")}
        ${dashboardMetric(formatScore(metrics.average_usefulness_score), "Avg usefulness")}
        ${dashboardMetric(formatScore(metrics.average_trust_score), "Avg trust")}
        ${dashboardMetric(betaMetrics.total_feedback ?? 0, "Feedback forms")}
        ${dashboardMetric(formatScore(betaMetrics.average_likelihood_to_use_again), "Likelihood to reuse")}
        ${dashboardMetric(accountReady ? dashboardCreditsLabel({
          credits_remaining: account.credits_remaining,
          credit_allowance: account.credit_allowance
        }) : "-- / --", "Admin credits")}
        ${dashboardMetric(accountReady ? Number(account.testing_credit_grant || 0) : "--", "Testing credits granted")}
      </section>

      <section class="dashboard-grid">
        <article class="dashboard-card wide">
          <h2>Validation dashboard</h2>
          <p>Review High Potential / Needs Review / Low Potential outcomes, before/after decision changes, scan usefulness, and general early-access feedback.</p>
          <div class="hero-actions">
            <a class="button primary dark" href="/admin/validation">Open validation dashboard</a>
            <a class="button secondary light" href="${routes.dashboard}">Refresh admin dashboard</a>
          </div>
        </article>

        <article class="dashboard-card">
          <h2>Admin account credits</h2>
          <div class="stack-list">
            <div><span>Plan</span><b>${escapeHtml(account?.planDisplayName || account?.plan_label || formatPlanName(account?.planKey || account?.plan))}</b></div>
            <div><span>Credits</span><b>${escapeHtml(accountReady ? `${account.credits_remaining} / ${account.credit_allowance}` : "-- / --")}</b></div>
            <div><span>Testing grant</span><b>${escapeHtml(accountReady ? Number(account.testing_credit_grant || 0) : "--")}</b></div>
            <div><span>Ledger</span><b>${escapeHtml(account?.credit_ledger_status || "unknown")}</b></div>
          </div>
          <div class="hero-actions">
            <button class="button primary dark" type="button" data-admin-grant-test-credits>Grant 1000 test credits</button>
          </div>
          <p id="adminCreditGrantStatus" class="status-line" aria-live="polite"></p>
        </article>

        <article class="dashboard-card">
          <h2>Scan and credit system</h2>
          <div class="stack-list">
            <div><span>Credit ledger</span><b>${escapeHtml(account?.credit_ledger_status || "unknown")}</b></div>
            <div><span>Allowed scan types</span><b>${escapeHtml(formatAllowedScanTypes(account?.allowed_scan_types))}</b></div>
            <div><span>Email status</span><b>${escapeHtml(account?.email_confirmed ? "Confirmed" : "Needs confirmation")}</b></div>
            <div><span>Application Strategy</span><b>${escapeHtml(deepScanStatusLabel(account))}</b></div>
          </div>
        </article>

        <article class="dashboard-card">
          <h2>Stripe and webhook checks</h2>
          <ul class="insight-list">
            <li>Verify checkout blocks logged-out, same-plan, and lower-plan requests.</li>
            <li>Verify webhooks update subscriptions and profile plan fallback.</li>
            <li>Verify account-status reflects paid plan credits after payment.</li>
          </ul>
          <div class="hero-actions">
            <a class="button secondary light" href="${routes.pricing}">Open pricing</a>
          </div>
        </article>

        <article class="dashboard-card">
          <h2>Supabase readiness</h2>
          <ul class="insight-list">
            <li>profiles and subscriptions RLS enabled.</li>
            <li>scan_results cache migration applied.</li>
            <li>scan_credit_events ledger migration applied.</li>
            <li>scan_validation_events feedback migration applied.</li>
            <li>General feedback survey migration applied.</li>
          </ul>
        </article>

        <article class="dashboard-card">
          <h2>Privacy and safety links</h2>
          <div class="guide-links">
            <a href="${routes.privacy}">Privacy</a>
            <a href="${routes.trust}">Trust & Security</a>
            <a href="${routes.contact}">Contact</a>
            <a href="${routes.settings}">Settings</a>
          </div>
        </article>

        <article class="dashboard-card wide">
          <h2>Recent validation feedback</h2>
          ${renderAdminFeedbackList(adminSummary.recent_feedback || [])}
        </article>
      </section>
    `;
    initLogoutButtons(dashboard);
    bindAdminHomeControls(token);
  }

  function bindAdminHomeControls(token) {
    const button = document.querySelector("[data-admin-grant-test-credits]");
    if (!button) return;
    button.addEventListener("click", async () => {
      const status = document.getElementById("adminCreditGrantStatus");
      const confirmed = await requestConfirmation({
        title: "Grant 1,000 testing credits?",
        message: "This one-time admin grant changes the configured test account credit ledger. The API will reject duplicate grants.",
        confirmLabel: "Grant 1,000 credits"
      });
      if (!confirmed) return;
      button.disabled = true;
      if (status) {
        status.textContent = "Granting testing credits...";
        status.classList.remove("success", "error");
      }
      try {
        const response = await fetch("/api/admin/grant-test-credits", {
          method: "POST",
          headers: {
            "Accept": "application/json",
            "Authorization": `Bearer ${token}`
          }
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || !payload.ok) {
          throw new Error(payload.message || "Could not grant testing credits.");
        }
        if (status) {
          status.textContent = payload.already_granted
            ? "Testing credits were already granted for this account."
            : "1000 testing credits granted. Refresh account status to see the updated balance.";
          status.classList.add("success");
        }
      } catch (error) {
        if (status) {
          status.textContent = error.message || "Could not grant testing credits.";
          status.classList.add("error");
        }
        button.disabled = false;
      }
    });
  }

  async function renderAdminValidationDashboard() {
    const dashboard = document.getElementById("adminValidationDashboard");
    if (!dashboard) return;
    const routes = getNavRoutes();
    renderDashboardLoadingSkeleton(dashboard, "Loading validation dashboard.", {
      metricCount: 10,
      panelCount: 6,
      widePanels: [0, 5]
    });

    const session = await getSiteUser();
    const token = window.RoleSiftAuth ? await window.RoleSiftAuth.getAccessToken() : "";
    if (!session || !token) {
      dashboard.innerHTML = `
        <section class="auth-wall">
          <span class="eyebrow">Auth required</span>
          <h1>Log in before opening the validation dashboard.</h1>
          <p>This internal page is for reviewing limited-release participant outcomes. It only loads data after server-side authorization.</p>
          <div class="hero-actions">
            <a class="button primary dark" href="${routes.login}">Go to login</a>
            <a class="button secondary light" href="${routes.home}">Return home</a>
          </div>
        </section>
      `;
      return;
    }

    const summary = await fetchAdminValidationSummary(token);
    if (!summary?.ok) {
      const isForbidden = Number(summary?.status) === 403 || summary?.error === "NOT_AUTHORISED";
      dashboard.innerHTML = `
        <section class="auth-wall">
          <span class="eyebrow">${isForbidden ? "Not authorised" : "Dashboard unavailable"}</span>
          <h1>${isForbidden ? "This account cannot view internal validation data." : "RoleSift could not load validation data."}</h1>
          <p>${escapeHtml(summary?.message || "Refresh the page, log in again, or check that the RoleSift API server is running.")}</p>
          <div class="hero-actions">
            <a class="button primary dark" href="${routes.dashboard}">Student dashboard</a>
            <a class="button secondary light" href="${routes.login}">Log in again</a>
          </div>
        </section>
      `;
      return;
    }

    window.__rolesiftAdminValidationData = summary;
    const metrics = summary.metrics || {};
    const betaMetrics = summary.beta_feedback_metrics || {};
    const rows = Array.isArray(summary.rows) ? summary.rows : [];
    const feedback = Array.isArray(summary.recent_feedback) ? summary.recent_feedback : [];
    const betaFeedback = Array.isArray(summary.recent_beta_feedback) ? summary.recent_beta_feedback : [];
    dashboard.innerHTML = `
      <section class="dashboard-head">
        <div>
          <span class="eyebrow">Internal validation dashboard</span>
          <h1>Do students change their application decision?</h1>
          <p>Admin-only view of scan outcomes, before/after decision changes, lightweight result usefulness, and general early-access feedback. This dashboard is for validation metrics only; raw CV/profile text and full job descriptions should not be shown here.</p>
        </div>
        <div class="admin-meta">
          <span>Admin gate: ${escapeHtml(summary.admin?.method || "server")}</span>
          <span>Generated ${escapeHtml(formatDateTime(summary.generated_at))}</span>
          ${summary.internal_data_exclusion?.enabled ? `<span>${escapeHtml(summary.internal_data_exclusion.note || "Internal participant data is excluded.")}</span>` : ""}
        </div>
      </section>

      <section class="metric-grid admin-primary-metrics" aria-label="Primary validation metrics">
        ${dashboardMetric(metrics.total_scans ?? 0, "Total scans")}
        ${dashboardMetric(metrics.unique_participants ?? 0, "Unique participants")}
        ${dashboardMetric(`${metrics.decision_changed_count ?? 0} (${formatPercent(metrics.decision_changed_percentage)})`, "Decision changed")}
        ${dashboardMetric(formatScore(metrics.average_usefulness_score), "Avg usefulness")}
      </section>

      <details class="admin-secondary-metrics dashboard-card">
        <summary>View supporting metrics</summary>
        <section class="metric-grid">
          ${dashboardMetric(metrics.completed_scans ?? 0, "Completed scans")}
          ${dashboardMetric(formatScore(metrics.average_trust_score), "Avg trust")}
          ${dashboardMetric(betaMetrics.total_feedback ?? 0, "Feedback forms")}
          ${dashboardMetric(formatScore(betaMetrics.average_overall_usefulness), "Early access usefulness")}
          ${dashboardMetric(formatScore(betaMetrics.average_likelihood_to_use_again), "Reuse intent")}
        </section>
      </details>

      <section class="dashboard-grid">
        <article class="dashboard-card">
          <h2>Verdict distribution</h2>
          ${renderAdminVerdictDistribution(summary.verdict_distribution)}
        </article>
        <article class="dashboard-card">
          <h2>Decision changes</h2>
          ${renderAdminDecisionChanges(summary.decision_changes)}
        </article>
        <article class="dashboard-card">
          <h2>Scan-specific feedback</h2>
          ${renderAdminFeedbackDistribution(summary.feedback_distribution)}
        </article>
        <article class="dashboard-card">
          <h2>General early-access feedback</h2>
          ${renderAdminBetaFeedbackDistribution(summary.beta_feedback_distribution)}
        </article>
        <article class="dashboard-card wide">
          <h2>Filters and export</h2>
          ${renderAdminFilters()}
        </article>
        <article class="dashboard-card wide admin-wide-table">
          <h2>Recent scan outcomes</h2>
          <div id="adminOutcomeTable">${renderAdminOutcomeTable(rows)}</div>
        </article>
        <article class="dashboard-card wide">
          <h2>Recent scan decision notes</h2>
          <div id="adminFeedbackList">${renderAdminFeedbackList(feedback)}</div>
        </article>
        <article class="dashboard-card wide">
          <h2>Recent early-access feedback</h2>
          ${renderAdminBetaFeedbackList(betaFeedback)}
        </article>
        <article class="dashboard-card wide">
          <h2>Privacy note</h2>
          <p>${escapeHtml(summary.privacy_note || "This dashboard excludes raw CV/profile text and raw job descriptions. Review outcomes and feedback without exposing original CV content.")}</p>
        </article>
      </section>
    `;
    bindAdminValidationControls();
  }

  function renderAdminVerdictDistribution(distribution = {}) {
    const items = [
      ["apply", "High Potential", distribution.apply],
      ["maybe", "Needs Review", distribution.maybe],
      ["skip", "Low Potential", distribution.skip]
    ];
    if (!Number(distribution.total || 0)) {
      return `<p class="dashboard-note">No scan verdicts yet.</p>`;
    }
    return `
      <div class="admin-distribution">
        ${items.map(([key, label, item = {}]) => `
          <div>
            <span><b class="admin-badge ${escapeHtml(key)}">${escapeHtml(label)}</b><strong>${Number(item.count || 0)}</strong></span>
            <meter min="0" max="100" value="${Number(item.percentage || 0)}"></meter>
            <small>${escapeHtml(formatPercent(item.percentage))}</small>
          </div>
        `).join("")}
      </div>
    `;
  }

  function renderAdminDecisionChanges(changes = {}) {
    if (!Number(changes.total_with_both_decisions || 0)) {
      return `<p class="dashboard-note">No scans have both before and after decisions yet.</p>`;
    }
    return `
      <div class="stack-list">
        <div><span>Recorded before/after</span><b>${Number(changes.total_with_both_decisions || 0)}</b></div>
        <div><span>Changed decision</span><b>${Number(changes.changed_count || 0)} (${escapeHtml(formatPercent(changes.changed_percentage))})</b></div>
        <div><span>Yes -> Consider/Deprioritise</span><b>${Number(changes.yes_to_maybe_or_skip || 0)}</b></div>
        <div><span>Maybe -> Prioritise/Deprioritise</span><b>${Number(changes.maybe_to_apply_or_skip || 0)}</b></div>
        <div><span>No -> Consider/Prioritise</span><b>${Number(changes.no_to_maybe_or_apply || 0)}</b></div>
      </div>
    `;
  }

  function renderAdminFeedbackDistribution(distribution = {}) {
    const resultUseful = distribution.result_useful || {};
    return `
      <div class="stack-list">
        <div><span>Useful: yes</span><b>${Number(resultUseful.yes || 0)}</b></div>
        <div><span>Useful: somewhat</span><b>${Number(resultUseful.somewhat || 0)}</b></div>
        <div><span>Useful: no</span><b>${Number(resultUseful.no || 0)}</b></div>
      </div>
    `;
  }

  function renderAdminBetaFeedbackDistribution(distribution = {}) {
    const willingness = distribution.willingness_to_pay || {};
    const decision = distribution.changed_application_decision || {};
    return `
      <div class="stack-list">
        <div><span>Changed decision</span><b>${Number(decision.changed_decision || 0)}</b></div>
        <div><span>Confirmed existing view</span><b>${Number(decision.confirmed_thought || 0)}</b></div>
        <div><span>Made less sure</span><b>${Number(decision.made_less_sure || 0)}</b></div>
        <div><span>Would pay: yes</span><b>${Number(willingness.yes || 0)}</b></div>
        <div><span>Would pay: maybe</span><b>${Number(willingness.maybe || 0)}</b></div>
        <div><span>Would pay: no</span><b>${Number(willingness.no || 0)}</b></div>
      </div>
    `;
  }

  function renderAdminFilters() {
    return `
      <div class="admin-filter-grid">
        <label>Verdict
          <select data-admin-filter="verdict">
            <option value="">All verdicts</option>
            <option value="apply">High Potential</option>
            <option value="maybe">Needs Review</option>
            <option value="skip">Low Potential</option>
          </select>
        </label>
        <label>Decision changed
          <select data-admin-filter="decision">
            <option value="">All decisions</option>
            <option value="yes">Changed</option>
            <option value="no">Not changed</option>
          </select>
        </label>
        <label>From
          <input type="date" data-admin-filter="from">
        </label>
        <label>To
          <input type="date" data-admin-filter="to">
        </label>
      </div>
      <div class="admin-csv-actions">
        <p id="adminFilterStatus" class="dashboard-note">Showing the latest authorised validation rows.</p>
        <button class="button primary dark" type="button" data-admin-export-csv>Export CSV</button>
      </div>
    `;
  }

  function renderAdminOutcomeTable(rows = []) {
    if (!Array.isArray(rows) || !rows.length) {
      return `
        <div class="empty-state">
          <strong>No validation rows yet.</strong>
          <p>Run scans with participant feedback to populate scan outcomes, decision changes, and usefulness/trust scores.</p>
        </div>
      `;
    }
    return `
      <div class="admin-table-wrap">
        <table class="admin-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Participant</th>
              <th>Role</th>
              <th>Verdict</th>
              <th>Before -> after</th>
              <th>Useful</th>
              <th>Trust</th>
              <th>Safe summary</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((row) => `
              <tr>
                <td>${escapeHtml(formatDateTime(row.created_at))}</td>
                <td><strong>${escapeHtml(row.user_label || row.user_id || "participant")}</strong><small>${escapeHtml(row.user_email || row.user_id || "")}</small></td>
                <td><strong>${escapeHtml(row.role_title || "Untitled role")}</strong><small>${escapeHtml(row.company || "Unknown company")} · ${escapeHtml(scanTypeLabel(row.scan_type))}</small></td>
                <td><b class="admin-badge ${escapeHtml(row.verdict || "maybe")}">${escapeHtml(verdictLabel(row.verdict))}</b></td>
                <td>${renderDecisionChangeCell(row)}</td>
                <td>${escapeHtml(formatScore(row.usefulness_score))}</td>
                <td>${escapeHtml(formatScore(row.trust_score))}</td>
                <td>${renderAdminScanDetails(row)}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderDecisionChangeCell(row) {
    const before = beforeDecisionLabel(row.decision_before);
    const after = afterDecisionLabel(row.decision_after);
    const changed = row.decision_changed ? "Changed" : "Same";
    const badgeClass = row.decision_changed ? "changed" : "same";
    return `
      <span>${escapeHtml(before)} -> ${escapeHtml(after)}</span>
      <b class="admin-badge ${escapeHtml(badgeClass)}">${escapeHtml(changed)}</b>
    `;
  }

  function renderAdminScanDetails(row) {
    const reasons = Array.isArray(row.top_reasons) ? row.top_reasons.filter(Boolean).slice(0, 3) : [];
    if (!row.summary && !reasons.length && !row.biggest_blocker) return `<span class="muted-cell">No summary</span>`;
    return `
      <details class="admin-summary-details">
        <summary>View summary</summary>
        ${row.summary ? `<p>${escapeHtml(row.summary)}</p>` : ""}
        ${reasons.length ? `<ul>${reasons.map((reason) => `<li>${escapeHtml(reason)}</li>`).join("")}</ul>` : ""}
        ${row.biggest_blocker ? `<p><strong>Blocker:</strong> ${escapeHtml(row.biggest_blocker)}</p>` : ""}
      </details>
    `;
  }

  function renderAdminFeedbackList(feedback = []) {
    if (!Array.isArray(feedback) || !feedback.length) {
      return `<p class="dashboard-note">Scan-specific notes are no longer requested in the extension. Use general feedback for longer comments.</p>`;
    }
    return `
      <ul class="admin-feedback-list">
        ${feedback.map((item) => `
          <li>
            <div>
              <strong>${escapeHtml(item.user_label || "participant")} · ${escapeHtml(verdictLabel(item.verdict))}</strong>
              <span>${escapeHtml(item.role_title || "Untitled role")} · ${escapeHtml(item.company || "Unknown company")} · ${escapeHtml(formatDateTime(item.created_at))}</span>
            </div>
            <p><b>Useful:</b> ${escapeHtml(formatScore(item.usefulness_score))} · <b>Trust:</b> ${escapeHtml(formatScore(item.trust_score))}</p>
            ${item.most_useful_part ? `<p><b>Most useful:</b> ${escapeHtml(item.most_useful_part)}</p>` : ""}
            ${item.wrong_vague_missing ? `<p><b>Wrong, vague, or missing:</b> ${escapeHtml(item.wrong_vague_missing)}</p>` : ""}
          </li>
        `).join("")}
      </ul>
    `;
  }

  function renderAdminBetaFeedbackList(feedback = []) {
    if (!Array.isArray(feedback) || !feedback.length) {
      return `<p class="dashboard-note">General early-access feedback will appear here after participants submit the dedicated feedback form.</p>`;
    }
    return `
      <ul class="admin-feedback-list">
        ${feedback.map((item) => `
          <li>
            <div>
              <strong>${escapeHtml(item.user_label || "participant")} · overall ${escapeHtml(formatScore(item.overall_usefulness))}</strong>
              <span>${escapeHtml(item.user_email || "")} · ${escapeHtml(formatDateTime(item.created_at))}</span>
            </div>
            <p><b>Trust:</b> ${escapeHtml(formatScore(item.trust_score))} · <b>Reuse:</b> ${escapeHtml(formatScore(item.likelihood_to_use_again))} · <b>Pay:</b> ${escapeHtml(titleCase(item.willingness_to_pay || "--"))}</p>
            ${item.parts_used?.length ? `<p><b>Used:</b> ${escapeHtml(item.parts_used.map(titleCase).join(", "))}</p>` : ""}
            ${item.most_useful_part ? `<p><b>Most useful:</b> ${escapeHtml(item.most_useful_part)}</p>` : ""}
            ${item.confusing_or_wrong ? `<p><b>Wrong or vague:</b> ${escapeHtml(item.confusing_or_wrong)}</p>` : ""}
            ${item.worth_paying_for ? `<p><b>Worth paying if:</b> ${escapeHtml(item.worth_paying_for)}</p>` : ""}
            ${item.additional_comments ? `<p><b>Other:</b> ${escapeHtml(item.additional_comments)}</p>` : ""}
          </li>
        `).join("")}
      </ul>
    `;
  }

  function bindAdminValidationControls() {
    const data = window.__rolesiftAdminValidationData;
    if (!data) return;
    document.querySelectorAll("[data-admin-filter]").forEach((control) => {
      control.addEventListener("input", refreshAdminValidationRows);
      control.addEventListener("change", refreshAdminValidationRows);
    });
    const exportButton = document.querySelector("[data-admin-export-csv]");
    if (exportButton) {
      exportButton.addEventListener("click", () => exportAdminValidationCsv(getAdminFilteredRows()));
    }
    refreshAdminValidationRows();
  }

  function refreshAdminValidationRows() {
    const rows = getAdminFilteredRows();
    const table = document.getElementById("adminOutcomeTable");
    if (table) table.innerHTML = renderAdminOutcomeTable(rows);
    const feedbackList = document.getElementById("adminFeedbackList");
    if (feedbackList) {
      const scanIds = new Set(rows.map((row) => row.scan_id).filter(Boolean));
      const feedback = (window.__rolesiftAdminValidationData?.recent_feedback || []).filter((item) => {
        if (!scanIds.size) return true;
        return !item.scan_id || scanIds.has(item.scan_id);
      });
      feedbackList.innerHTML = renderAdminFeedbackList(feedback);
    }
    const status = document.getElementById("adminFilterStatus");
    if (status) status.textContent = `Showing ${rows.length} validation ${rows.length === 1 ? "row" : "rows"}.`;
  }

  function getAdminFilteredRows() {
    const data = window.__rolesiftAdminValidationData;
    const rows = Array.isArray(data?.rows) ? data.rows : [];
    const filters = {
      verdict: filterValue("verdict"),
      decision: filterValue("decision"),
      from: filterValue("from"),
      to: filterValue("to")
    };
    const fromTime = filters.from ? new Date(`${filters.from}T00:00:00`).getTime() : null;
    const toTime = filters.to ? new Date(`${filters.to}T23:59:59`).getTime() : null;
    return rows.filter((row) => {
      if (filters.verdict && row.verdict !== filters.verdict) return false;
      if (filters.decision === "yes" && !row.decision_changed) return false;
      if (filters.decision === "no" && row.decision_changed) return false;
      const rowTime = row.created_at ? new Date(row.created_at).getTime() : null;
      if (fromTime && rowTime && rowTime < fromTime) return false;
      if (toTime && rowTime && rowTime > toTime) return false;
      return true;
    });
  }

  function filterValue(name) {
    return String(document.querySelector(`[data-admin-filter="${name}"]`)?.value || "").trim().toLowerCase();
  }

  function exportAdminValidationCsv(rows) {
    const fields = [
      "scan_id",
      "created_at",
      "user_id",
      "user_email",
      "verdict_value",
      "verdict_label",
      "decision_before",
      "decision_after",
      "decision_changed",
      "usefulness_score",
      "trust_score",
      "role_title",
      "company"
    ];
    const csv = [
      fields.join(","),
      ...rows.map((row) => fields.map((field) => {
        if (field === "verdict_value") return csvCell(row.verdict);
        if (field === "verdict_label") return csvCell(verdictLabel(row.verdict));
        return csvCell(row[field]);
      }).join(","))
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `rolesift-validation-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function csvCell(value) {
    const text = Array.isArray(value) ? value.join("; ") : String(value ?? "");
    return `"${text.replace(/"/g, "\"\"")}"`;
  }

  function titleCase(value) {
    const clean = String(value || "").replace(/_/g, " ").trim();
    if (!clean) return "--";
    return clean.charAt(0).toUpperCase() + clean.slice(1);
  }

  function dashboardMetric(value, label) {
    return `<article><small>${escapeHtml(label)}</small><span>${escapeHtml(value ?? "--")}</span></article>`;
  }

  function formatPercent(value) {
    const number = Number(value);
    return Number.isFinite(number) ? `${Math.round(number)}%` : "--";
  }

  function formatScore(value) {
    const number = Number(value);
    return Number.isFinite(number) ? `${number}/10` : "--";
  }

  function dashboardCreditWindowLabel(account) {
    if (account?.scanQuota) return "Billing period";
    const windowName = String(account?.credit_window || "").toLowerCase();
    if (windowName === "private_beta") return "Invite access";
    if (windowName === "lifetime") return "Lifetime";
    if (windowName === "weekly") return "Weekly";
    return normalizeSitePlan(account?.plan) === "free" ? "Lifetime" : "Weekly";
  }

  function dashboardCreditsLabel(account) {
    if (account?.scanQuota) return `${account.scanQuota.remaining} / ${account.scanQuota.limit}`;
    const remaining = Number.isFinite(Number(account?.credits_remaining)) ? Number(account.credits_remaining) : null;
    const allowance = Number.isFinite(Number(account?.credit_allowance)) ? Number(account.credit_allowance) : null;
    if (remaining === null || allowance === null) return "-- / --";
    return `${remaining} / ${allowance}`;
  }

  function dashboardDeepScanStatus(account) {
    if (account?.scanQuota) return "Shared 200-scan allowance";
    const allowedTypes = Array.isArray(account?.allowed_scan_types) ? account.allowed_scan_types : [];
    if (!allowedTypes.includes("deep")) return "Not included";
    if (normalizeSitePlan(account?.plan) === "pro") return "Within credits";
    if (Number.isFinite(Number(account?.deep_scans_remaining))) {
      return `${Number(account.deep_scans_remaining)} remaining this week`;
    }
    return "Within credits";
  }

  function betaTrialStatusLabel(account) {
    if (account?.beta_active) {
      const days = Number(account.beta_days_remaining || 0);
      return days <= 1 ? "Ends today" : `Ends in ${days} days`;
    }
    if (account?.beta_expired || account?.beta_status === "expired") return "Ended";
    if (account?.beta_status === "revoked") return "Revoked";
    return "Not active";
  }

  function applicationStrategyUsageLabel(account) {
    if (account?.scanQuota) return `${account.scanQuota.used} of 200 scans completed across all depths`;
    const used = Number(account?.deep_scans_used ?? 0);
    const allowed = account?.deep_scans_allowed === null ? null : Number(account?.deep_scans_allowed ?? 0);
    if (!Number.isFinite(allowed) || allowed <= 0) return "Not capped";
    return `${Math.max(0, used)} of ${allowed} used`;
  }

  function renderRecentScans(scans, historyAvailable) {
    if (!historyAvailable) {
      return `
        <div class="empty-state">
          <strong>Scan history table not available yet.</strong>
          <p>Apply the scan_results Supabase migration to show cached scan results here.</p>
        </div>
      `;
    }
    if (!Array.isArray(scans) || !scans.length) {
      return `
        <div class="empty-state">
          <strong>No scans yet.</strong>
          <p>Run a Quick Check from the extension to start building real dashboard insights.</p>
        </div>
      `;
    }
    const rows = scans.slice(0, 5);
    return `
      <div class="dashboard-table-wrap">
        <table class="dashboard-mini-table">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Role</th>
              <th scope="col">Score</th>
              <th scope="col">Recommendation</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((scan) => {
          const decision = scan.decision_verdict || scan.verdict;
          const label = verdictLabel(decision);
          const tone = verdictTone(decision);
          const rawScore = Number(scan.overall_score);
          const score = Number.isFinite(rawScore) ? formatScanHistoryScore(scan.overall_score) : "--";
          const scoreToneClass = Number.isFinite(rawScore) ? `tone-${scoreTone(rawScore)}` : "";
          return `
              <tr>
                <td>${escapeHtml(formatDate(scan.created_at))}</td>
                <td>
                  <span>${escapeHtml(scan.company || "Unknown company")} · ${escapeHtml(scanTypeLabel(scan.scan_type))}</span>
                  <strong>${escapeHtml(scan.job_title || "Untitled role")}</strong>
                </td>
                <td><span class="scan-history-score-pill ${scoreToneClass}">${escapeHtml(score)}</span></td>
                <td><span class="scan-history-recommendation-pill tone-${escapeHtml(tone)}">${escapeHtml(label)}</span></td>
              </tr>
          `;
        }).join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderScanBreakdown(breakdown = {}) {
    return `
      <div class="stack-list">
        <div><span>Quick Check</span><b>${Number(breakdown.quick || 0)}</b></div>
        <div><span>Profile Match</span><b>${Number(breakdown.full_cv || 0)}</b></div>
        <div><span>Application Strategy</span><b>${Number(breakdown.deep || 0)}</b></div>
      </div>
    `;
  }

  function renderRiskFlags(flags) {
    if (!flags.length) {
      return `<p class="dashboard-note">No repeated risk flags found yet.</p>`;
    }
    return `
      <ul class="insight-list">
        ${flags.map((flag) => `<li><strong>${escapeHtml(flag.label)}</strong> · ${Number(flag.count || 0)} ${Number(flag.count || 0) === 1 ? "time" : "times"} · ${escapeHtml(flag.severity || "medium")}</li>`).join("")}
      </ul>
    `;
  }

  function renderProfileSetupCta(status = {}, routes = getNavRoutes()) {
    const saved = Boolean(status?.saved);
    const ready = saved && String(status.profile_completeness || "").toLowerCase() === "high";
    const title = ready ? "Your job-fit profile is ready" : saved ? "Improve your job-fit profile" : "Complete your job-fit profile";
    const body = ready
      ? "RoleSift can use your saved structured profile for Profile Match and Application Strategy scans. Keep it current as your CV changes."
      : "Add your CV details and job preferences so scans can compare roles against your real evidence and application goals.";
    const meta = ready || saved
      ? `${escapeHtml(status.label || "Profile saved")}${status.updated_at ? ` · Updated ${escapeHtml(formatDate(status.updated_at))}` : ""}`
      : "Takes around 1 minute. You can review what gets saved.";
    return `
      <section class="profile-setup-callout">
        <div>
          <h2>${escapeHtml(title)}</h2>
          <p>${escapeHtml(body)}</p>
          <small>${meta}</small>
        </div>
        <a class="button primary dark" href="${routes.setup}">${profileSetupButtonLabel(status)}</a>
      </section>
    `;
  }

  function profileSetupButtonLabel(status = {}) {
    return "Profile";
  }

  function renderProfilePreferences(profile) {
    const startSummary = startDatePreferenceSummary(jobPreferencesFromProfile(profile || {}));
    const rows = [
      ["Target roles", profile.target_roles],
      ["Location", profile.location],
      ["Remote", profile.remote_preference],
      ["Contract", profile.contract_preference],
      ["Target salary", profile.target_salary ? `£${Number(profile.target_salary).toLocaleString()}` : ""],
      ["Start date", startSummary]
    ].filter(([, value]) => value !== null && value !== undefined && String(value).trim());

    if (!rows.length) {
      return `<p class="dashboard-note">No saved profile preferences yet. Add them from Settings or Profile Setup.</p>`;
    }
    return `
      <div class="stack-list">
        ${rows.map(([label, value]) => `<div><span>${escapeHtml(label)}</span><b>${escapeHtml(value)}</b></div>`).join("")}
      </div>
    `;
  }

  function renderTrend(values) {
    if (!Array.isArray(values) || !values.length) {
      return `<p class="dashboard-note">Salary realism trend will appear after scans with salary data.</p>`;
    }
    const average = Math.round(values.reduce((sum, value) => sum + Number(value || 0), 0) / values.length);
    return `
      <div class="mini-chart" aria-label="Salary realism trend">
        ${values.map((value) => `<span style="height:${Math.max(6, Math.min(100, Number(value) || 0))}%"></span>`).join("")}
      </div>
      <p>Average salary realism: <strong>${average}%</strong></p>
    `;
  }

  function renderCvFitAverage(value) {
    if (!Number.isFinite(Number(value))) {
      return `<p class="dashboard-note">CV fit average will appear after Profile Match or Application Strategy scans.</p>`;
    }
    const score = Math.max(0, Math.min(100, Number(value)));
    return `
      <div class="score-ring" style="--score:${score}%">${Math.round(score)}<small>/100</small></div>
      <p>Average CV fit from recent saved scan summaries.</p>
    `;
  }

  function renderSuggestedActions(actions) {
    const safeActions = Array.isArray(actions) && actions.length ? actions : ["Run a scan to generate personalised next actions."];
    return `
      <ul class="insight-list">
        ${safeActions.map((action) => `<li>${escapeHtml(action)}</li>`).join("")}
      </ul>
    `;
  }

  function renderValidationMetrics(metrics = {}, recentFeedback = []) {
    const routes = getNavRoutes();
    const hasFeedback = Number(metrics.validation_events || 0) > 0;
    if (!hasFeedback) {
      return `
        <div class="empty-state">
          <strong>No scan decision feedback yet.</strong>
          <p>Run a test scan and answer the before/after decision prompts in the extension.</p>
          <div class="hero-actions">
            <a class="button secondary light" href="${routes.feedback}">Give feedback</a>
          </div>
        </div>
      `;
    }
    return `
      <div class="stack-list">
        <div><span>Decision changes</span><b>${escapeHtml(metrics.decision_changed_count ?? 0)} (${escapeHtml(formatPercent(metrics.decision_changed_percentage))})</b></div>
        <div><span>Usefulness</span><b>${escapeHtml(formatScore(metrics.average_usefulness_score))}</b></div>
        <div><span>Trust</span><b>${escapeHtml(formatScore(metrics.average_trust_score))}</b></div>
      </div>
      <p class="dashboard-note">Full participant survey responses live in the dedicated feedback form, not on every scan result.</p>
      <div class="hero-actions">
        <a class="button secondary light" href="${routes.feedback}">Give feedback</a>
      </div>
    `;
  }

  function renderRecentFeedback(feedback = []) {
    if (!Array.isArray(feedback) || !feedback.length) return `<p class="dashboard-note">Short feedback comments will appear here after participants submit them.</p>`;
    return `
      <ul class="insight-list">
        ${feedback.slice(0, 4).map((item) => `
          <li>
            <strong>${escapeHtml(verdictLabel(item.verdict))} · usefulness ${escapeHtml(formatScore(item.usefulness_score))}</strong>
            ${item.most_useful ? `<br>${escapeHtml(item.most_useful)}` : ""}
            ${item.wrong_vague_missing ? `<br><span>Missing: ${escapeHtml(item.wrong_vague_missing)}</span>` : ""}
          </li>
        `).join("")}
      </ul>
    `;
  }

  function scanTypeLabel(scanType) {
    return {
      quick: "Quick Check",
      full: "Profile Match",
      full_cv: "Profile Match",
      deep: "Application Strategy"
    }[String(scanType || "").toLowerCase()] || "Scan";
  }

  function verdictLabel(verdict) {
    return {
      apply: "High Potential",
      maybe: "Needs Review",
      skip: "Low Potential",
      high_risk: "Low Potential",
      strong_fit: "High Potential",
      partial_fit: "Needs Review",
      poor_fit: "Low Potential",
      high_potential: "High Potential",
      needs_review: "Needs Review",
      low_potential: "Low Potential"
    }[String(verdict || "").toLowerCase()] || "Needs Review";
  }

  function verdictTone(verdict) {
    const key = String(verdict || "").toLowerCase();
    if (["apply", "strong_apply", "strong_fit", "high_potential", "strong_match", "good_match"].includes(key)) return "green";
    if (["skip", "high_risk", "poor_fit", "low_potential", "weak_match"].includes(key)) return "red";
    return "amber";
  }

  function scoreTone(score) {
    const n = Number(score);
    if (!Number.isFinite(n)) return "neutral";
    if (n >= 70) return "green";
    if (n >= 45) return "amber";
    return "red";
  }

  function beforeDecisionLabel(value) {
    return {
      yes: "Yes",
      maybe: "Maybe",
      no: "No",
      apply: "Yes",
      skip: "No"
    }[String(value || "").toLowerCase()] || "--";
  }

  function afterDecisionLabel(value) {
    return {
      apply: "Prioritise",
      maybe: "Consider",
      skip: "Deprioritise",
      yes: "Prioritise",
      no: "Deprioritise"
    }[String(value || "").toLowerCase()] || "--";
  }

  function formatDate(value) {
    if (!value) return "recent";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "recent";
    return date.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
  }

  function formatScanHistoryDate(value) {
    if (!value) return "recent";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "recent";
    const dayMonth = date.toLocaleDateString(undefined, { day: "2-digit", month: "short" });
    const year = date.toLocaleDateString(undefined, { year: "numeric" });
    return `${escapeHtml(dayMonth)}<br><span class="scan-history-date-year">${escapeHtml(year)}</span>`;
  }

  function formatDateTime(value) {
    if (!value) return "just now";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "just now";
    return date.toLocaleString(undefined, {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  function renderDeveloperDashboard() {
    const dashboard = document.getElementById("developerDashboard");
    if (!dashboard) return;
    const routes = getNavRoutes();
    dashboard.innerHTML = `
      <section class="dashboard-head">
        <div>
          <span class="eyebrow">Restricted</span>
          <h1>Internal dashboards are not available on the public site.</h1>
          <p>RoleSift internal analytics, pricing assumptions, and test controls must be protected by server-side authorization before exposure. Use the student dashboard for private MVP testing.</p>
        </div>
        <div class="hero-actions">
          <a class="button primary" href="${routes.home}">Return home</a>
          <a class="button secondary light" href="${routes.dashboard}">Student dashboard</a>
          <a class="button secondary light" href="${routes.login}">Log in</a>
        </div>
      </section>
    `;
  }

  function initPlanEditor() {
    const form = document.getElementById("planEditor");
    if (!form) return;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const data = new FormData(form);
      const next = {};
      DEFAULT_PLANS.forEach((plan) => {
        next[plan.key] = {
          price: data.get(`${plan.key}:price`),
          allowance: data.get(`${plan.key}:allowance`),
          note: data.get(`${plan.key}:note`)
        };
      });
      localStorage.setItem(STORAGE_KEYS.planOverrides, JSON.stringify(next));
      document.getElementById("planEditorStatus").textContent = "Mock plan settings saved locally.";
      renderPlanCards();
    });
    document.getElementById("resetPlanEditor").addEventListener("click", () => {
      localStorage.removeItem(STORAGE_KEYS.planOverrides);
      renderDeveloperDashboard();
    });
  }

  function initLoginModeToggle() {
    const studentPanel = document.getElementById("studentLoginPanel");
    const developerPanel = document.getElementById("developerLoginPanel");
    const developerButton = document.getElementById("developerAccessButton");
    const backButton = document.getElementById("backToStudentLogin");
    if (!studentPanel || !developerPanel || !developerButton) return;

    if (!PUBLIC_DEVELOPER_ACCESS_ENABLED) {
      developerPanel.remove();
      developerButton.remove();
      return;
    }

    developerButton.addEventListener("click", () => {
      studentPanel.hidden = true;
      developerPanel.hidden = false;
      developerButton.hidden = true;
      document.getElementById("devName")?.focus();
    });

    backButton?.addEventListener("click", () => {
      developerPanel.hidden = true;
      studentPanel.hidden = false;
      developerButton.hidden = false;
      document.getElementById("loginEmail")?.focus();
    });
  }

  function setAuthLoading(isLoading, action) {
    const loginButton = document.getElementById("loginSubmitButton");
    const signupButton = document.getElementById("signupButton");
    const emailInput = document.getElementById("loginEmail");
    const passwordInput = document.getElementById("loginPassword");
    [loginButton, signupButton, emailInput, passwordInput].forEach((element) => {
      if (element) element.disabled = isLoading;
    });
    if (loginButton) loginButton.textContent = isLoading && action === "login" ? "Logging in..." : "Log in";
    if (signupButton) signupButton.textContent = isLoading && action === "signup"
      ? "Creating..."
      : publicAcquisitionConfig.inviteRequired ? "Join with an access code." : "Create a free account.";
  }

  function authSuccessMessage(action, result) {
    if (result?.profileStatus?.reason === "email_confirmation_required_profile_pending") return "Account created. Check your email, then log in so RoleSift can finish creating your profile.";
    if (result?.profileStatus?.reason === "profiles_table_missing") return "Account ready. TODO: apply the Supabase profiles migration.";
    if (result?.profileStatus?.reason === "profile_rls_rejected") return `Account ready. Profile row was blocked by RLS: ${result.profileStatus.minimalFix}`;
    if (result?.profileStatus?.reason === "profile_create_failed") return `Account ready. Profile row was not created: ${result.profileStatus.minimalFix}`;
    if (action === "signup" && !result?.access_token) return "Account created. Check your email to confirm it, then log in.";
    if (action === "signup") return "Account created. Opening your dashboard...";
    return "Logged in. Opening your dashboard...";
  }

  function isValidDeveloperLogin(name, password) {
    if (!PUBLIC_DEVELOPER_ACCESS_ENABLED) return false;
    const expectedName = window.localStorage.getItem("rolesift_internal_dev_name") || "";
    const expectedPassword = window.localStorage.getItem("rolesift_internal_dev_password") || "";
    return Boolean(expectedName && expectedPassword) &&
      String(name || "").trim().toLowerCase() === expectedName.trim().toLowerCase() &&
      String(password || "") === expectedPassword;
  }

  function developerRedirectTarget() {
    const params = new URLSearchParams(window.location.search);
    const from = params.get("from");
    return safeLocalRedirect(from) || "developer-dashboard.html";
  }

  function safeLocalRedirect(path) {
    if (!path || typeof path !== "string") return "";
    if (/^[a-z][a-z0-9+.-]*:/i.test(path) || path.startsWith("//")) return "";
    if (/^[A-Za-z0-9][A-Za-z0-9._-]*\.html(?:[?#][^\s]*)?$/.test(path)) return path;
    if (!path.startsWith("/") && !path.startsWith("./") && !path.startsWith("../")) return "";
    return path;
  }

  function extensionAuthRequestFromUrl() {
    const params = new URLSearchParams(window.location.search);
    if (params.get("source") !== "extension" && !params.get("extension_redirect_uri")) return null;
    const redirectUri = normalizeSafeExtensionRedirectUri(params.get("extension_redirect_uri") || "");
    const state = params.get("extension_state") || "";
    if (!redirectUri || !isSafeExtensionState(state)) return null;
    return { redirectUri, state };
  }

  function hasInvalidExtensionAuthRequest() {
    const params = new URLSearchParams(window.location.search);
    const attempted = params.get("source") === "extension" || params.has("extension_redirect_uri") || params.has("extension_state");
    return attempted && !extensionAuthRequestFromUrl();
  }

  function normalizeSafeExtensionRedirectUri(value) {
    try {
      const url = new URL(value);
      if (url.protocol !== "https:") return "";
      if (url.username || url.password || url.port || url.search || url.hash) return "";
      const extensionId = extensionIdFromChromiumAppHost(url.hostname);
      if (!ROLESIFT_EXTENSION_IDS.includes(extensionId)) return "";
      if (url.pathname !== ROLESIFT_EXTENSION_AUTH_PATH) return "";
      return `https://${extensionId}.chromiumapp.org${ROLESIFT_EXTENSION_AUTH_PATH}`;
    } catch {
      return "";
    }
  }

  function extensionIdFromChromiumAppHost(hostname) {
    const cleanHostname = String(hostname || "").trim().toLowerCase();
    const suffix = ".chromiumapp.org";
    if (!cleanHostname.endsWith(suffix)) return "";
    return cleanHostname.slice(0, -suffix.length);
  }

  function isSafeExtensionState(value) {
    return /^[A-Za-z0-9._~-]{24,160}$/.test(String(value || ""));
  }

  function extensionAuthForwardUrl(target, extra = {}) {
    const url = new URL(target, window.location.href);
    Object.entries(extra || {}).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
    });
    const request = extensionAuthRequestFromUrl();
    if (request) {
      url.searchParams.set("source", "extension");
      url.searchParams.set("extension_redirect_uri", request.redirectUri);
      url.searchParams.set("extension_state", request.state);
    }
    return `${url.pathname.split("/").pop()}${url.search}${url.hash}`;
  }

  async function completeExtensionAuthIfRequested(status, options = {}) {
    const request = extensionAuthRequestFromUrl();
    if (!request && hasInvalidExtensionAuthRequest()) {
      throw new Error("This RoleSift extension build is not approved for secure login. Reload the private-test extension and try again.");
    }
    if (!request || !window.RoleSiftAuth) return false;
    const sessionBeforeRefresh = window.RoleSiftAuth.getSession?.();
    if (options.existingSessionOnly && !sessionBeforeRefresh?.access_token) return false;

    const accessToken = await window.RoleSiftAuth.getAccessToken();
    const session = window.RoleSiftAuth.getSession?.();
    if (!accessToken || !session?.user?.id) return false;

    if (status) status.textContent = "Returning to the RoleSift extension...";
    const code = await createExtensionAuthCodeForCallback(request, session, accessToken);
    const redirectUrl = new URL(request.redirectUri);
    redirectUrl.searchParams.set("state", request.state);
    redirectUrl.searchParams.set("code", code);
    window.location.replace(redirectUrl.toString());
    return true;
  }

  async function createExtensionAuthCodeForCallback(request, session, accessToken) {
    const expiresAt = Number(session.expires_at || 0) || Math.floor(Date.now() / 1000) + 3600;
    const response = await fetch("/api/auth/extension-code", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${accessToken}`
      },
      body: JSON.stringify({
        state: request.state,
        redirect_uri: request.redirectUri,
        refresh_token: session.refresh_token || "",
        expires_at: expiresAt,
        expires_in: Math.max(60, expiresAt - Math.floor(Date.now() / 1000))
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data?.ok || !data?.code) {
      throw new Error(data?.message || data?.error || "Could not complete extension login.");
    }
    return data.code;
  }

  function buildDeveloperMetrics(plans) {
    const visits = 1840;
    const signups = 286;
    const scansStarted = 4210;
    const deepScans = 631;
    const applications = 744;
    const revenue = plans.reduce((sum, plan) => {
      const price = Number(String(plan.price).replace(/[^0-9.]/g, "")) || 0;
      const seats = { free: 0, starter: 84, plus: 61, pro: 28 }[plan.key] || 0;
      return sum + price * seats;
    }, 0);
    const apiCost = scansStarted * AVG_SCAN_COST;
    const margin = Math.round(((revenue - apiCost) / revenue) * 100);
    return { visits, signups, scansStarted, deepScans, applications, revenue, avgCost: AVG_SCAN_COST, margin };
  }

  function ensureFavicon() {
    if (typeof document === "undefined") return;
    if (document.querySelector("link[rel~='icon']")) return;
    const links = [
      { rel: "icon", type: "image/png", sizes: "48x48", href: "/favicons/rolesift-icon-v2-48.png" },
      { rel: "icon", type: "image/png", sizes: "96x96", href: "/favicons/rolesift-icon-v2-96.png" },
      { rel: "icon", type: "image/png", sizes: "192x192", href: "/favicons/rolesift-icon-v2-192.png" },
      { rel: "icon", type: "image/png", sizes: "512x512", href: "/favicons/rolesift-icon-v2-512.png" },
      { rel: "shortcut icon", href: "/favicon.ico" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "manifest", href: "/site.webmanifest" }
    ];
    links.forEach((attrs) => {
      const link = document.createElement("link");
      Object.entries(attrs).forEach(([key, value]) => {
        link.setAttribute(key, value);
      });
      document.head.appendChild(link);
    });
  }

  function readJson(key, fallback) {
    try {
      const current = JSON.parse(localStorage.getItem(key) || "null");
      if (current) return current;
      const legacyKey = LEGACY_STORAGE_KEYS[key] || "";
      const legacy = legacyKey ? JSON.parse(localStorage.getItem(legacyKey) || "null") : null;
      if (legacy && legacyKey) {
        localStorage.setItem(key, JSON.stringify(legacy));
        localStorage.removeItem(legacyKey);
      }
      return legacy || fallback;
    } catch (error) {
      return fallback;
    }
  }

  function formatUsd(value) {
    if (value < 0.01) return `$${value.toFixed(4)}`;
    return `$${value.toFixed(2)}`;
  }

  function formatGbp(value) {
    return `£${value.toFixed(2)}`;
  }

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }
})();
