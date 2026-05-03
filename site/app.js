(function () {
  const STORAGE_KEYS = {
    session: "rolecheck_site_session",
    devSession: "rolecheck_dev_session",
    planOverrides: "rolecheck_plan_overrides"
  };

  // Prototype-only developer gate. Replace with server-side authorization before production.
  const DEVELOPER_ACCOUNT = {
    name: "SebCollie",
    password: "Seb30rol"
  };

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
      price: "£0",
      allowance: "4 free Quick scans",
      equivalent: "8 lifetime credits",
      weeklyCredits: 0,
      monthlyCredits: 8,
      note: "Confirm email first. Upgrade when your free scans are used.",
      featured: false
    },
    {
      key: "starter",
      name: "Starter",
      price: "£4.99/mo",
      allowance: "20 credits weekly",
      equivalent: "Up to 10 Quick scans / 4 Full + CV / no Deep",
      weeklyCredits: 20,
      monthlyCredits: 87,
      note: "For light weekly application screening without Deep scans.",
      featured: false
    },
    {
      key: "pro",
      name: "Pro",
      price: "£8.99/mo",
      allowance: "50 credits weekly",
      equivalent: "Up to 25 Quick scans / 10 Full + CV / 2 Deep weekly",
      weeklyCredits: 50,
      monthlyCredits: 217,
      note: "For active graduate scheme shortlists with capped Deep scans.",
      featured: true
    },
    {
      key: "sprint",
      name: "Sprint",
      price: "£14.99/mo",
      allowance: "100 credits weekly",
      equivalent: "Up to 50 Quick scans / 20 Full + CV / 10 Deep",
      weeklyCredits: 100,
      monthlyCredits: 435,
      note: "For heavy application weeks.",
      featured: false
    }
  ];

  const PLAN_ORDER = {
    free: 0,
    starter: 1,
    pro: 2,
    sprint: 3
  };

  let pricingAccountState = {
    status: "loading",
    authenticated: false,
    currentPlan: "free",
    account: null
  };

  const mockJobs = [
    { title: "Graduate Data Analyst", category: "Data", status: "apply", risk: "low", salary: 82, contract: "Permanent", cvFit: 86, scanType: "full", application: "planned" },
    { title: "Junior Software Engineer", category: "Tech", status: "apply", risk: "low", salary: 78, contract: "Permanent", cvFit: 91, scanType: "deep", application: "completed" },
    { title: "Entry-Level Marketing Executive", category: "Marketing", status: "risky", risk: "high", salary: 12, contract: "Unclear", cvFit: 64, scanType: "quick", application: "skipped" },
    { title: "Graduate Operations Associate", category: "Operations", status: "skip", risk: "medium", salary: 44, contract: "Fixed-term", cvFit: 49, scanType: "full", application: "skipped" },
    { title: "Junior Product Designer", category: "Design", status: "skip", risk: "low", salary: 55, contract: "Permanent", cvFit: 46, scanType: "deep", application: "planned" },
    { title: "Finance Graduate Scheme", category: "Finance", status: "apply", risk: "low", salary: 74, contract: "Permanent", cvFit: 79, scanType: "full", application: "completed" },
    { title: "Remote Sales Trainee", category: "Sales", status: "risky", risk: "high", salary: 18, contract: "Commission", cvFit: 58, scanType: "quick", application: "skipped" },
    { title: "Research Assistant Internship", category: "Research", status: "apply", risk: "low", salary: 61, contract: "Internship", cvFit: 82, scanType: "full", application: "planned" }
  ];

  document.addEventListener("DOMContentLoaded", async () => {
    renderTopNavigation();
    initDropdowns();
    renderPlanCards();
    renderCostMath();
    initCheckoutButtons();
    await initLogin();
    await initCreateAccount();
    initConfirmEmailPage();
    await initPricingAccess();
    initProfileSetup();
    initAccountSettings();
    await renderUserDashboard();
    renderDeveloperDashboard();
    await renderProfileMenu();
  });

  function calculateCost(inputTokens, outputTokens) {
    return (inputTokens / 1000000) * API_PRICING.inputPerMillion + (outputTokens / 1000000) * API_PRICING.outputPerMillion;
  }

  function getPlans() {
    const overrides = readJson(STORAGE_KEYS.planOverrides, {});
    return DEFAULT_PLANS.map((plan) => ({ ...plan, ...(overrides[plan.key] || {}) }));
  }

  function renderPlanCards() {
    document.querySelectorAll("[data-plan-cards]").forEach((target) => {
      const showInternalStats = target.hasAttribute("data-show-plan-stats");
      target.innerHTML = getPlans().map((plan) => {
        const estimatedMonthlyScans = Math.max(1, Math.round((plan.monthlyCredits || 0) / 5));
        const monthlyCost = estimatedMonthlyScans * AVG_SCAN_COST;
        const fourX = monthlyCost * 4;
        const actionState = showInternalStats ? null : getPlanActionState(plan);
        const cardClass = actionState?.cardClass ? ` ${actionState.cardClass}` : "";
        return `
          <article class="${plan.featured ? "featured" : ""}${cardClass}" data-plan-card="${escapeHtml(plan.key)}">
            <small>${plan.allowance}</small>
            <h3>${escapeHtml(plan.name)}</h3>
            <strong>${escapeHtml(plan.price)}</strong>
            <span>${escapeHtml(plan.equivalent || "")}</span>
            <span>${escapeHtml(plan.note)}</span>
            ${!showInternalStats ? renderPlanAction(plan, actionState) : ""}
            ${showInternalStats ? `<em>API est. ${formatUsd(monthlyCost)} / mo at roughly ${estimatedMonthlyScans} blended scans · 4x API floor ${formatUsd(fourX)}</em>` : ""}
          </article>
        `;
      }).join("");
    });
  }

  function renderPlanAction(plan, actionState = getPlanActionState(plan)) {
    if (actionState.type === "checkout") {
      return `<button type="button" class="button primary plan-action" data-checkout-plan="${escapeHtml(plan.key)}">${escapeHtml(actionState.label)}</button>`;
    }
    if (actionState.type === "link") {
      return `<a class="button ${escapeHtml(actionState.buttonClass)} plan-action" href="${escapeHtml(actionState.href)}">${escapeHtml(actionState.label)}</a>`;
    }
    return `<button type="button" class="button ${escapeHtml(actionState.buttonClass)} plan-action" disabled aria-disabled="true">${escapeHtml(actionState.label)}</button>`;
  }

  function getPlanActionState(plan) {
    const routes = getNavRoutes();
    const key = normalizeSitePlan(plan.key);

    if (pricingAccountState.status === "loading") {
      return disabledPlanAction("Checking account...", "");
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
    const planRank = PLAN_ORDER[key] ?? 0;
    const currentRank = PLAN_ORDER[currentPlan] ?? 0;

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
      label: currentPlan === "free" ? `Choose ${plan.name}` : `Upgrade to ${plan.name}`,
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

    if (!window.RoleCheckAuth) {
      pricingAccountState = {
        status: "unavailable",
        authenticated: false,
        currentPlan: "free",
        account: null
      };
      renderPlanCards();
      showCheckoutStatus("Sign in or refresh account status to choose a plan.", true);
      return;
    }

    const token = await window.RoleCheckAuth.getAccessToken();
    if (!token) {
      pricingAccountState = {
        status: "logged_out",
        authenticated: false,
        currentPlan: "free",
        account: null
      };
      renderPlanCards();
      showCheckoutStatus("Log in or create an account to choose a paid plan.");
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
    showCheckoutStatus(pricingStatusMessage(account));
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
    const cleanPlan = String(plan || "").trim().toLowerCase();
    if (!["starter", "pro", "sprint"].includes(cleanPlan)) {
      showCheckoutStatus("Choose Starter, Pro, or Sprint.", true);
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

    if (!window.RoleCheckAuth) {
      showCheckoutStatus(authHelperMissingMessage(), true);
      return;
    }

    const token = await window.RoleCheckAuth.getAccessToken();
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
    const requestedRank = PLAN_ORDER[requestedPlan] ?? 0;
    const currentRank = PLAN_ORDER[currentPlan] ?? 0;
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
      return "Open RoleCheck through http://127.0.0.1:4173/site/index.html before checkout.";
    }
    return "Auth helper did not load. Refresh the page and check that supabase-client.js is available.";
  }

  function renderTopNavigation() {
    const nav = document.querySelector(".main-menu");
    if (!nav) return;
    const routes = getNavRoutes();
    nav.innerHTML = `
      <a class="nav-link ${isHomeSection() ? "active" : ""}" href="${routes.home}">Home</a>
      <div class="nav-group" data-dropdown>
        <button class="nav-link nav-trigger ${isRolecheckerSection() ? "active" : ""}" type="button" aria-haspopup="true" aria-expanded="false">Rolechecker</button>
        <div class="nav-dropdown" role="menu">
          <a class="${isCurrentPage("features.html") ? "active-sub" : ""}" href="${routes.features}" role="menuitem">Features</a>
          <a class="${isCurrentPage("trust-security.html") ? "active-sub" : ""}" href="${routes.trust}" role="menuitem">Trust and Security</a>
          <a class="${isPricingSection() ? "active-sub" : ""}" href="${routes.pricing}" role="menuitem">Pricing</a>
        </div>
      </div>
      <div class="nav-group profile-menu" data-dropdown data-profile-menu>
        <button class="nav-login nav-trigger profile-trigger ${isProfileSection() ? "active" : ""}" type="button" aria-haspopup="true" aria-expanded="false">
          <span data-profile-label>Log in</span>
        </button>
        <div class="nav-dropdown profile-dropdown" role="menu">
          ${profileMenuMarkup({ authenticated: false })}
        </div>
      </div>
    `;
  }

  function initDropdowns() {
    const nav = document.querySelector(".main-menu");
    if (!nav) return;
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
    if (!menu) return;

    const developerSession = readJson(STORAGE_KEYS.devSession, null);
    if (developerSession?.role === "developer") {
      setProfileMenuState({
        label: "Profile",
        email: developerSession.name || "Developer preview",
        plan: "Developer preview",
        allowance: "All local preview pages unlocked",
        authenticated: true
      });
      return;
    }

    if (!window.RoleCheckAuth) {
      setProfileMenuState({
        label: "Log in",
        email: "Not signed in",
        plan: "No active account",
        allowance: "Log in to view plan and scans",
        authenticated: false
      });
      return;
    }

    const user = await window.RoleCheckAuth.getUser();
    if (!user) {
      setProfileMenuState({
        label: "Log in",
        email: "Not signed in",
        plan: "Free account available",
        allowance: "Create an account to start scanning",
        authenticated: false
      });
      return;
    }

    const token = await window.RoleCheckAuth.getAccessToken();
    const allowance = token ? await fetchScanAllowance(token) : null;
    setProfileMenuState({
      label: "Profile",
      email: user.email || "Signed in",
      plan: allowance ? `${formatPlanName(allowance.currentPlan)} plan` : "Plan unavailable",
      allowance: allowance ? accountAllowanceLabel(allowance) : "Could not load scan allowance",
      authenticated: true
    });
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

  function setProfileMenuState(state) {
    const menu = document.querySelector("[data-profile-menu]");
    if (!menu) return;
    const dropdown = menu.querySelector(".profile-dropdown");
    menu.querySelector("[data-profile-label]").textContent = state.label;
    dropdown.innerHTML = profileMenuMarkup(state);
    dropdown.querySelector("[data-profile-logout]")?.addEventListener("click", async () => {
      if (window.RoleCheckAuth) await window.RoleCheckAuth.signOut();
      localStorage.removeItem(STORAGE_KEYS.session);
      localStorage.removeItem(STORAGE_KEYS.devSession);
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
        <a class="${isCurrentPage("create-account.html") ? "active-sub" : ""}" href="${routes.createAccount}" role="menuitem">Create account</a>
        <a class="${isPricingSection() ? "active-sub" : ""}" href="${routes.pricing}" role="menuitem">Pricing</a>
      `;
    }
    return `
      ${summary}
      <a class="${isCurrentPage("dashboard.html") ? "active-sub" : ""}" href="${routes.dashboard}" role="menuitem">Dashboard</a>
      <a class="${isCurrentPage("settings.html") ? "active-sub" : ""}" href="${routes.settings}" role="menuitem">Settings</a>
      <a class="${isCurrentPage("extension-options.html") ? "active-sub" : ""}" href="${routes.extensionOptions}" role="menuitem">Extension Options</a>
      <button type="button" role="menuitem" data-profile-logout>Log out</button>
    `;
  }

  function accountAllowanceLabel(allowance) {
    if (allowance.currentPlan === "free") {
      const remaining = remainingCredits(allowance);
      if (remaining === 0) return "No free scans remaining";
      const quickScans = Math.floor(remaining / 2);
      return `${quickScans} free Quick ${quickScans === 1 ? "scan" : "scans"} remaining`;
    }
    return `${remainingCredits(allowance)} of ${allowance.creditsAllowed ?? allowance.scansAllowed} weekly credits remaining`;
  }

  function remainingCredits(allowance) {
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
    const names = { free: "Free", starter: "Starter", pro: "Pro", sprint: "Sprint" };
    return names[normalizeSitePlan(plan)] || "Free";
  }

  function normalizeSitePlan(plan) {
    const cleanPlan = String(plan || "free").trim().toLowerCase();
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
    if (currentPlan === "free") {
      return "You are on Free. Starter, Pro, and Sprint are available when you are ready to upgrade.";
    }
    if (currentPlan === "sprint") {
      return "Sprint is your current plan. Lower or duplicate checkout is disabled from this page.";
    }
    const nextPlan = currentPlan === "starter" ? "Pro or Sprint" : "Sprint";
    return `${formatPlanName(currentPlan)} is your current plan. You can upgrade to ${nextPlan}; lower or duplicate checkout is disabled.`;
  }

  function formatAllowedScanTypes(types = []) {
    if (!Array.isArray(types) || !types.length) return "--";
    const names = {
      quick: "Quick",
      full: "Full + CV",
      full_cv: "Full + CV",
      deep: "Deep"
    };
    return types.map((type) => names[String(type).toLowerCase()] || type).join(", ");
  }

  function deepScanStatusLabel(account) {
    if (!account?.ok) return "--";
    if (!Array.isArray(account.allowed_scan_types) || !account.allowed_scan_types.includes("deep")) return "Not included";
    if (normalizeSitePlan(account.plan) === "sprint") return "Within credits";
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
    return normalizeSitePlan(account?.plan) === "free" ? "Lifetime" : "Weekly";
  }

  function getNavRoutes() {
    const siteRoutes = rootSiteRoutes();
    if (window.location.protocol !== "file:") return siteRoutes;

    if (window.location.pathname.includes("/preview/")) {
      return {
        home: "../site/index.html",
        features: "../site/features.html",
        trust: "../site/trust-security.html",
        preview: "index.html",
        pricing: "../site/pricing.html",
        download: "../site/download-extension.html",
        dashboard: "../site/dashboard.html",
        settings: "../site/settings.html",
        setup: "../site/setup.html",
        options: "../src/options/options.html",
        extensionOptions: "../site/extension-options.html",
        login: "../site/login.html",
        createAccount: "../site/create-account.html"
      };
    }
    if (window.location.pathname.includes("/src/options/")) {
      return {
        home: "../../site/index.html",
        features: "../../site/features.html",
        trust: "../../site/trust-security.html",
        preview: "../../preview/index.html",
        pricing: "../../site/pricing.html",
        download: "../../site/download-extension.html",
        dashboard: "../../site/dashboard.html",
        settings: "../../site/settings.html",
        setup: "../../site/setup.html",
        options: "options.html",
        extensionOptions: "../../site/extension-options.html",
        login: "../../site/login.html",
        createAccount: "../../site/create-account.html"
      };
    }
    return {
      home: "index.html",
      features: "features.html",
      trust: "trust-security.html",
      preview: "../preview/index.html",
      pricing: "pricing.html",
      download: "download-extension.html",
      dashboard: "dashboard.html",
      settings: "settings.html",
      setup: "setup.html",
      options: "../src/options/options.html",
      extensionOptions: "extension-options.html",
      login: "login.html",
      createAccount: "create-account.html"
    };
  }

  function rootSiteRoutes() {
    return {
      home: "/site/index.html",
      features: "/site/features.html",
      trust: "/site/trust-security.html",
      preview: "/preview/index.html",
      pricing: "/site/pricing.html",
      download: "/site/download-extension.html",
      dashboard: "/site/dashboard.html",
      settings: "/site/settings.html",
      setup: "/site/setup.html",
      options: "/src/options/options.html",
      extensionOptions: "/site/extension-options.html",
      login: "/site/login.html",
      createAccount: "/site/create-account.html"
    };
  }

  function isCurrentPage(file) {
    const current = currentFileName();
    return current === file;
  }

  function currentFileName() {
    const pathname = window.location.pathname.replace(/\/+$/, "");
    if (!pathname || pathname === "/") return "index.html";
    return pathname.split("/").pop() || "index.html";
  }

  function isHomeSection() {
    return !isCurrentPreview() && !isCurrentOptions() && currentFileName() === "index.html" && !isPricingSection();
  }

  function isCurrentPreview() {
    return window.location.pathname.includes("/preview/");
  }

  function isCurrentOptions() {
    return window.location.pathname.includes("/src/options/");
  }

  function isPricingSection() {
    return isCurrentPage("pricing.html") || (isCurrentPage("index.html") && window.location.hash === "#pricing");
  }

  function isRolecheckerSection() {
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
        <div><strong>Quick scan</strong><span>2k input + 500 output = ${formatUsd(SCAN_COSTS.quick)} estimated API cost.</span></div>
        <div><strong>Full scan</strong><span>6k input + 1.2k output = ${formatUsd(SCAN_COSTS.full)} estimated API cost.</span></div>
        <div><strong>Deep scan</strong><span>12k input + 2.5k output = ${formatUsd(SCAN_COSTS.deep)} estimated API cost.</span></div>
        <div><strong>Average mix</strong><span>50% quick, 35% full, 15% deep = ${formatUsd(AVG_SCAN_COST)} per scan before SaaS overhead.</span></div>
        <div><strong>GBP pricing</strong><span>Subscriptions are converted and rounded into GBP for UK students; API estimates remain USD.</span></div>
        <div><strong>Pricing rule</strong><span>2x API cost is too low for support, payment fees, storage, and margin, so plans use a 4x+ SaaS floor.</span></div>
      `;
    });
  }

  async function initLogin() {
    initLoginModeToggle();

    const loginForm = document.getElementById("mockLoginForm");
    if (loginForm) {
      loginForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const email = document.getElementById("loginEmail").value.trim();
        const password = document.getElementById("loginPassword").value;
        await handleSupabaseAuth("login", () => window.RoleCheckAuth.signIn(email, password));
      });
    }

    const signupButton = document.getElementById("signupButton");
    if (signupButton) {
      signupButton.addEventListener("click", () => {
        const email = document.getElementById("loginEmail")?.value.trim();
        const suffix = email ? `?email=${encodeURIComponent(email)}` : "";
        window.location.href = `create-account.html${suffix}`;
      });
    }

    const devForm = document.getElementById("devLoginForm");
    if (devForm) {
      devForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const status = document.getElementById("devLoginStatus");
        if (isValidDeveloperLogin(document.getElementById("devName").value, document.getElementById("devPassword").value)) {
          localStorage.setItem(STORAGE_KEYS.devSession, JSON.stringify({ role: "developer", name: DEVELOPER_ACCOUNT.name, createdAt: Date.now() }));
          window.location.href = developerRedirectTarget();
          return;
        }
        status.textContent = "Invalid developer details for this local prototype.";
      });
    }

    document.querySelectorAll("[data-logout]").forEach((button) => {
      button.addEventListener("click", async () => {
        if (window.RoleCheckAuth) await window.RoleCheckAuth.signOut();
        localStorage.removeItem(STORAGE_KEYS.session);
        localStorage.removeItem(STORAGE_KEYS.devSession);
        window.location.href = "login.html";
      });
    });
  }

  async function initCreateAccount() {
    const form = document.getElementById("createAccountForm");
    if (!form) return;

    const emailInput = document.getElementById("signupEmail");
    const passwordInput = document.getElementById("signupPassword");
    const params = new URLSearchParams(window.location.search);
    if (params.get("email") && emailInput) emailInput.value = params.get("email");

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const status = document.getElementById("signupStatus");
      if (!window.RoleCheckAuth) {
        if (status) status.textContent = "Auth helper did not load. Start the API-capable local server.";
        return;
      }

      try {
        setSignupLoading(true);
        if (status) status.textContent = "Creating account...";
        const result = await window.RoleCheckAuth.signUp(emailInput.value.trim(), passwordInput.value);
        const confirmationNeeded = !result?.access_token || result?.profileStatus?.reason === "email_confirmation_required_profile_pending";
        if (confirmationNeeded) {
          window.location.href = `confirm-email.html?email=${encodeURIComponent(emailInput.value.trim())}`;
          return;
        }
        if (status) status.textContent = "Account created. Opening setup...";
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
    [button, emailInput, passwordInput].forEach((element) => {
      if (element) element.disabled = isLoading;
    });
    if (button) button.textContent = isLoading ? "Creating account..." : "Create account";
  }

  function initConfirmEmailPage() {
    const panel = document.getElementById("confirmEmailPanel");
    if (!panel) return;

    const params = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const email = params.get("email") || "";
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
      status.textContent = "Email confirmed. You can now return to RoleCheck and log in.";
      status.classList.add("success");
    }

    resendButton?.addEventListener("click", async () => {
      if (!window.RoleCheckAuth) {
        status.textContent = "Auth helper did not load. Start the RoleCheck dev server.";
        status.classList.add("error");
        return;
      }
      try {
        resendButton.disabled = true;
        status.classList.remove("error", "success");
        status.textContent = "Sending confirmation email...";
        await window.RoleCheckAuth.resendConfirmation(emailInput.value.trim());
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

  function initProfileSetup() {
    const setup = document.querySelector("[data-profile-setup]");
    if (!setup) return;

    const state = {
      step: 1,
      total: 4,
      saved: false,
      data: readJson("rolecheck_profile_setup", {})
    };

    fillSetupForm(state.data);
    renderSetupStep(state);

    setup.querySelectorAll("[data-setup-next]").forEach((button) => {
      button.addEventListener("click", () => {
        if (!saveSetupDraft(state)) return;
        if (state.step < state.total) {
          state.step += 1;
          renderSetupStep(state);
        }
      });
    });

    setup.querySelectorAll("[data-setup-back]").forEach((button) => {
      button.addEventListener("click", () => {
        saveSetupDraft(state);
        if (state.step > 1) {
          state.step -= 1;
          renderSetupStep(state);
        }
      });
    });

    setup.querySelector("[data-setup-save]")?.addEventListener("click", () => {
      saveSetupDraft(state, true);
    });
  }

  function fillSetupForm(data) {
    document.querySelectorAll("[data-profile-field]").forEach((field) => {
      const key = field.dataset.profileField;
      if (Object.prototype.hasOwnProperty.call(data, key)) field.value = data[key];
    });
  }

  function saveSetupDraft(state, explicit = false) {
    try {
      const data = {};
      document.querySelectorAll("[data-profile-field]").forEach((field) => {
        data[field.dataset.profileField] = field.value.trim();
      });
      const payload = {
        ...data,
        savedAt: Date.now(),
        storage: "local-prototype"
      };
      localStorage.setItem("rolecheck_profile_setup", JSON.stringify(payload));
      state.data = payload;
      state.saved = true;
      renderSetupStatus(explicit
        ? "Profile saved locally for this prototype. CV and preferences are not written to Supabase until encrypted backend persistence is added."
        : "Saved just now.");
      return true;
    } catch {
      state.saved = false;
      renderSetupStatus("Could not save profile setup in this browser. Check storage permissions and try again.", true);
      return false;
    }
  }

  function renderSetupStep(state) {
    document.querySelectorAll("[data-setup-step]").forEach((panel) => {
      panel.hidden = Number(panel.dataset.setupStep) !== state.step;
    });
    document.querySelectorAll("[data-step-indicator]").forEach((indicator) => {
      const step = Number(indicator.dataset.stepIndicator);
      indicator.classList.toggle("active", step === state.step);
      indicator.classList.toggle("complete", step < state.step);
    });
    const focusTarget = document.querySelector(`[data-setup-step="${state.step}"] input, [data-setup-step="${state.step}"] textarea, [data-setup-step="${state.step}"] select`);
    focusTarget?.focus({ preventScroll: true });
  }

  function renderSetupStatus(message, isError = false) {
    const status = document.getElementById("setupSaveStatus");
    if (!status) return;
    status.textContent = message;
    status.classList.toggle("error", Boolean(isError));
    status.classList.toggle("success", !isError);
  }

  async function initAccountSettings() {
    const form = document.getElementById("accountSettingsForm");
    if (!form) return;

    const saved = readJson("rolecheck_account_settings", {});
    form.querySelectorAll("[data-settings-field]").forEach((field) => {
      if (Object.prototype.hasOwnProperty.call(saved, field.dataset.settingsField)) {
        field.value = saved[field.dataset.settingsField];
      }
    });

    const token = window.RoleCheckAuth ? await window.RoleCheckAuth.getAccessToken() : "";
    const user = window.RoleCheckAuth ? await window.RoleCheckAuth.getUser() : null;
    const account = token ? await fetchAccountStatus(token) : null;
    renderSettingsAccountState(user, account);

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const payload = {};
      form.querySelectorAll("[data-settings-field]").forEach((field) => {
        payload[field.dataset.settingsField] = field.value.trim();
      });
      payload.savedAt = Date.now();
      payload.storage = "local-prototype";
      try {
        localStorage.setItem("rolecheck_account_settings", JSON.stringify(payload));
        renderSettingsStatus("Settings saved locally. Backend persistence needs a profile/preferences migration before production.");
      } catch {
        renderSettingsStatus("Save failed. Check browser storage permissions and try again.", true);
      }
    });
  }

  function renderSettingsAccountState(user, account) {
    const target = document.getElementById("settingsAccountState");
    if (!target) return;
    if (!user) {
      target.innerHTML = `
        <article><span>Not signed in</span><small>Log in to view account and credit state.</small></article>
      `;
      return;
    }
    target.innerHTML = `
      <article><span>${escapeHtml(user.email || "Signed in")}</span><small>Signed-in account</small></article>
      <article><span>${escapeHtml(formatPlanName(account?.plan))}</span><small>Current plan</small></article>
      <article><span>${account?.credits_remaining ?? "--"} / ${account?.weekly_credit_allowance ?? "--"}</span><small>${accountCreditWindowLabel(account)} credits</small></article>
      <article><span>${escapeHtml(formatAllowedScanTypes(account?.allowed_scan_types))}</span><small>Included scan types</small></article>
      <article><span>${escapeHtml(deepScanStatusLabel(account))}</span><small>Deep scan allowance</small></article>
      <article><span>${escapeHtml(emailConfirmationLabel(account))}</span><small>Email confirmation</small></article>
      <article><span>${escapeHtml(account?.subscription_status || "none")}</span><small>Subscription status</small></article>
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
    if (!window.RoleCheckAuth) {
      if (status) status.textContent = "Auth helper did not load. Start the API-capable local server.";
      return;
    }
    try {
      setAuthLoading(true, action);
      if (status) status.textContent = action === "signup" ? "Creating account..." : "Checking account...";
      const result = await successMessage();
      const authenticated = Boolean(result?.access_token || window.RoleCheckAuth.getSession()?.access_token);
      if (status) status.textContent = authSuccessMessage(action, result);
      if (!authenticated) return;
      const params = new URLSearchParams(window.location.search);
      window.location.href = params.get("from") || "dashboard.html";
    } catch (error) {
      if (status) status.textContent = error.message || "Authentication failed.";
    } finally {
      setAuthLoading(false, action);
    }
  }

  async function getSiteUser() {
    const developerSession = readJson(STORAGE_KEYS.devSession, null);
    if (developerSession?.role === "developer") {
      return {
        email: `${developerSession.name || "developer"}@rolecheck.dev`,
        role: "developer",
        id: "developer-preview"
      };
    }

    if (!window.RoleCheckAuth) return readJson(STORAGE_KEYS.session, null);
    const user = await window.RoleCheckAuth.getUser();
    return user ? { email: user.email || "student", role: "student", id: user.id } : null;
  }

  async function renderUserDashboard() {
    const dashboard = document.getElementById("userDashboard");
    if (!dashboard) return;
    const routes = getNavRoutes();

    const session = await getSiteUser();
    if (!session) {
      dashboard.innerHTML = `
        <section class="auth-wall">
          <span class="eyebrow">Protected account area</span>
          <h1>Log in to view your job-search dashboard.</h1>
          <p>Dashboard, account, and scan pages require a Supabase session before sensitive job or CV data can be used.</p>
          <div class="hero-actions">
            <a class="button primary dark" href="${routes.login}">Go to login</a>
          </div>
        </section>
      `;
      return;
    }

    const token = window.RoleCheckAuth ? await window.RoleCheckAuth.getAccessToken() : "";
    const account = token ? await fetchAccountStatus(token) : null;
    const planName = account?.ok ? formatPlanName(account.plan) : "Unavailable";
    const allowance = account?.ok ? account.weekly_credit_allowance : null;
    const creditsRemaining = account?.ok ? account.credits_remaining : null;
    const creditWindow = accountCreditWindowLabel(account).toLowerCase();
    const allowedScans = account?.ok ? formatAllowedScanTypes(account.allowed_scan_types) : "--";
    const emailStatus = account?.ok ? emailConfirmationLabel(account) : "--";
    const deepStatus = account?.ok ? deepScanStatusLabel(account) : "--";
    const metrics = buildUserMetrics();
    dashboard.innerHTML = `
      <section class="dashboard-head">
        <div>
          <span class="eyebrow">Student dashboard</span>
          <h1>Welcome back, ${escapeHtml(String(session.email || "student").split("@")[0])}</h1>
          <p>${account?.ok ? `Account connected · ${escapeHtml(planName)} plan · ${escapeHtml(String(account.subscription_status || "none"))} subscription state.` : "Account state unavailable. Log in again or restart the RoleCheck dev server."}</p>
        </div>
        <button class="button secondary light" data-logout>Log out</button>
        <a class="button secondary light" href="${routes.download}">Download Extension</a>
      </section>

      <section class="metric-grid">
        <article><span>${escapeHtml(planName)}</span><small>Current plan</small></article>
        <article><span>${creditsRemaining ?? "--"} / ${allowance ?? "--"}</span><small>${escapeHtml(creditWindow)} credits</small></article>
        <article><span>${escapeHtml(allowedScans)}</span><small>Included scan types</small></article>
        <article><span>${escapeHtml(deepStatus)}</span><small>Deep scan allowance</small></article>
        <article><span>${escapeHtml(emailStatus)}</span><small>Email confirmation</small></article>
        <article><span>${metrics.total}</span><small>Total jobs scanned</small></article>
        <article><span>${metrics.apply}</span><small>Worth applying</small></article>
        <article><span>${metrics.skipped}</span><small>Skipped early</small></article>
        <article><span>${metrics.risky}</span><small>Risky listings</small></article>
        <article><span>${metrics.planned}</span><small>Applications planned</small></article>
        <article><span>${metrics.completed}</span><small>Applications completed</small></article>
      </section>

      <section class="dashboard-grid">
        <article class="dashboard-card wide">
          <h2>Job decisions</h2>
          <div class="decision-list">
            ${mockJobs.map((job) => `
              <div>
                <strong>${escapeHtml(job.title)}</strong>
                <span>${escapeHtml(job.category)} · ${escapeHtml(job.contract)} · ${escapeHtml(statusLabel(job.status))}</span>
                <b class="${job.status}">${escapeHtml(job.status)}</b>
              </div>
            `).join("")}
          </div>
        </article>
        <article class="dashboard-card">
          <h2>Account status</h2>
          <div class="stack-list">
            <div><span>Email</span><b>${escapeHtml(session.email || "Signed in")}</b></div>
            <div><span>Plan</span><b>${escapeHtml(planName)}</b></div>
            <div><span>Credits</span><b>${creditsRemaining ?? "--"} / ${allowance ?? "--"}</b></div>
          </div>
          <div class="hero-actions">
            <a class="button secondary light" href="${routes.settings}">Settings</a>
            <a class="button primary dark" href="${routes.pricing}">Upgrade plan</a>
          </div>
        </article>
        <article class="dashboard-card">
          <h2>Recent scan status</h2>
          <ul class="insight-list">
            <li>Recent scan history is not persisted yet.</li>
            <li>Production history should read from encrypted job_scans rows owned by the signed-in user.</li>
            <li>Usage events already drive server-side credit allowance.</li>
          </ul>
        </article>
        <article class="dashboard-card">
          <h2>Common red flags</h2>
          <ul class="insight-list">
            <li>No salary or only “competitive” salary.</li>
            <li>Entry-level title with mid-level requirements.</li>
            <li>Commission-only or unclear contract setup.</li>
            <li>Large unpaid task before interview.</li>
          </ul>
        </article>
        <article class="dashboard-card">
          <h2>Salary realism trend</h2>
          <div class="mini-chart" aria-label="Salary realism trend">
            ${[58, 64, 49, 72, 78, 69, 82].map((value) => `<span style="height:${value}%"></span>`).join("")}
          </div>
          <p>Average salary realism: <strong>${metrics.avgSalary}%</strong></p>
        </article>
        <article class="dashboard-card">
          <h2>Contract breakdown</h2>
          <div class="stack-list">
            ${contractBreakdown().map((item) => `<div><span>${escapeHtml(item.label)}</span><b>${item.count}</b></div>`).join("")}
          </div>
        </article>
        <article class="dashboard-card">
          <h2>CV fit average</h2>
          <div class="score-ring">${metrics.avgCvFit}<small>/100</small></div>
          <p>Your strongest current matches are data, software, and research roles.</p>
        </article>
        <article class="dashboard-card wide">
          <h2>Suggested next actions</h2>
          <div class="action-list">
            <label><input type="checkbox"> Apply to Graduate Data Analyst and Finance Graduate Scheme first.</label>
            <label><input type="checkbox"> Ask salary and contract questions before any marketing/sales applications.</label>
            <label><input type="checkbox"> Add quantified project examples to improve CV fit for analyst roles.</label>
            <label><input type="checkbox"> Avoid unpaid tasks longer than two hours unless salary and employer identity are clear.</label>
          </div>
        </article>
      </section>
    `;
    await initLogin();
  }

  function renderDeveloperDashboard() {
    const dashboard = document.getElementById("developerDashboard");
    if (!dashboard) return;
    const routes = getNavRoutes();

    const session = readJson(STORAGE_KEYS.devSession, null);
    if (!session) {
      dashboard.innerHTML = `
        <section class="auth-wall">
          <span class="eyebrow">Developer preview access</span>
          <h1>Sub-login required for prototype data dashboards.</h1>
          <p>This does not protect real data. It is a local preview gate for editing mock plan settings and inspecting fake aggregate metrics. Production would require server-side authorization before showing internal data.</p>
          <form id="inlineDevLoginForm" class="inline-login">
            <label>Developer name
              <input id="inlineDevName" placeholder="Developer name">
            </label>
            <label>Developer password
              <input id="inlineDevPassword" type="password" placeholder="Developer password">
            </label>
            <button type="submit">Unlock dashboard</button>
          </form>
          <p id="inlineDevStatus" class="status-line"></p>
          <div class="hero-actions">
            <a class="button secondary light" href="${routes.login}">Use login page</a>
            <a class="button secondary light" href="${routes.options}">Open extension options</a>
          </div>
        </section>
      `;
      document.getElementById("inlineDevLoginForm").addEventListener("submit", (event) => {
        event.preventDefault();
        if (isValidDeveloperLogin(document.getElementById("inlineDevName").value, document.getElementById("inlineDevPassword").value)) {
          localStorage.setItem(STORAGE_KEYS.devSession, JSON.stringify({ role: "developer", name: DEVELOPER_ACCOUNT.name, createdAt: Date.now() }));
          const target = developerRedirectTarget();
          if (target !== "developer-dashboard.html") {
            window.location.href = target;
            return;
          }
          renderDeveloperDashboard();
        } else {
          document.getElementById("inlineDevStatus").textContent = "Invalid developer details for this local build.";
        }
      });
      return;
    }

    const plans = getPlans();
    const devMetrics = buildDeveloperMetrics(plans);
    dashboard.innerHTML = `
      <section class="dashboard-head">
        <div>
          <span class="eyebrow">Developer dashboard</span>
          <h1>Preview-build insights and controls</h1>
          <p>All numbers are mocked for local development. Production needs server-side auth, audit logs, encrypted storage, and backend-validated entitlements.</p>
        </div>
        <button class="button secondary light" data-logout>Log out</button>
      </section>

      <section class="metric-grid">
        <article><span>${devMetrics.visits}</span><small>Visits</small></article>
        <article><span>${devMetrics.signups}</span><small>Signups</small></article>
        <article><span>${devMetrics.scansStarted}</span><small>Scans started</small></article>
        <article><span>${devMetrics.deepScans}</span><small>Deep scans</small></article>
        <article><span>${devMetrics.applications}</span><small>Applications tracked</small></article>
        <article><span>${formatUsd(devMetrics.avgCost)}</span><small>Avg API cost / scan</small></article>
        <article><span>${formatGbp(devMetrics.revenue)}</span><small>Estimated MRR</small></article>
        <article><span>${devMetrics.margin}%</span><small>Gross margin est.</small></article>
      </section>

      <section class="dashboard-grid">
        <article class="dashboard-card wide">
          <h2>Conversion funnel</h2>
          <div class="funnel">
            ${[
              ["Visits", devMetrics.visits],
              ["Signups", devMetrics.signups],
              ["Scans started", devMetrics.scansStarted],
              ["Deep scans", devMetrics.deepScans],
              ["Applications tracked", devMetrics.applications]
            ].map(([label, value]) => `<div><span style="width:${Math.max(12, value / devMetrics.visits * 100)}%"></span><strong>${escapeHtml(label)}</strong><b>${value}</b></div>`).join("")}
          </div>
        </article>
        <article class="dashboard-card">
          <h2>Scan type mix</h2>
          <div class="stack-list">
            <div><span>Quick</span><b>50%</b></div>
            <div><span>Full + CV</span><b>35%</b></div>
            <div><span>Deep</span><b>15%</b></div>
          </div>
        </article>
        <article class="dashboard-card">
          <h2>Plans selected</h2>
          <div class="stack-list">
            <div><span>Free</span><b>41%</b></div>
            <div><span>Starter</span><b>28%</b></div>
            <div><span>Pro</span><b>21%</b></div>
            <div><span>Sprint</span><b>10%</b></div>
          </div>
        </article>
        <article class="dashboard-card">
          <h2>Common categories</h2>
          <ul class="insight-list">
            <li>Data analyst graduate roles</li>
            <li>Software engineering internships</li>
            <li>Marketing and sales trainee roles</li>
            <li>Finance graduate schemes</li>
          </ul>
        </article>
        <article class="dashboard-card">
          <h2>Risk signals</h2>
          <ul class="insight-list">
            <li>No salary range</li>
            <li>Commission-only ambiguity</li>
            <li>WhatsApp or unofficial contact route</li>
            <li>Unpaid task before salary confirmed</li>
          </ul>
        </article>
        <article class="dashboard-card wide">
          <h2>Internal pricing statistics</h2>
          <p>Consumer-facing prices are GBP. API estimates stay USD-denominated because current model pricing is quoted in USD. These assumptions should stay inside developer/admin views until a production billing model is approved.</p>
          <div class="pricing-grid plan-grid internal-plan-grid" data-plan-cards data-show-plan-stats="true"></div>
          <div class="unit-economics" data-cost-math></div>
        </article>
        <article class="dashboard-card">
          <h2>Domain strategy</h2>
          <ul class="insight-list">
            <li>Preferred direction: applyproof.co for a short student-friendly brand.</li>
            <li>Keep rolecheckpro.com as a continuity option if the current name is retained.</li>
            <li>Re-check domain availability before purchase; public availability can change.</li>
          </ul>
        </article>
        <article class="dashboard-card">
          <h2>Internal QA checklist</h2>
          <div class="action-list">
            <label><input type="checkbox"> Validate public nav has no developer dashboard link.</label>
            <label><input type="checkbox"> Confirm pricing stats only render after developer sub-login.</label>
            <label><input type="checkbox"> Check extension preview and options links after every nav edit.</label>
          </div>
        </article>
        <article class="dashboard-card wide">
          <h2>Edit mock plan settings</h2>
          <form id="planEditor" class="plan-editor">
            ${plans.map((plan) => `
              <fieldset>
                <legend>${escapeHtml(plan.name)}</legend>
                <label>Price <input name="${plan.key}:price" value="${escapeHtml(plan.price)}"></label>
                <label>Allowance <input name="${plan.key}:allowance" value="${escapeHtml(plan.allowance)}"></label>
                <label>Note <input name="${plan.key}:note" value="${escapeHtml(plan.note)}"></label>
              </fieldset>
            `).join("")}
            <button type="submit">Save mock plan edits</button>
            <button type="button" class="secondary-control" id="resetPlanEditor">Reset plans</button>
          </form>
          <p id="planEditorStatus" class="status-line"></p>
        </article>
      </section>
    `;
    renderPlanCards();
    renderCostMath();
    initLogin();
    initPlanEditor();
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
    if (signupButton) signupButton.textContent = isLoading && action === "signup" ? "Creating..." : "Create account";
  }

  function authSuccessMessage(action, result) {
    if (result?.profileStatus?.reason === "email_confirmation_required_profile_pending") return "Account created. Check your email, then log in so RoleCheck can finish creating your profile.";
    if (result?.profileStatus?.reason === "profiles_table_missing") return "Account ready. TODO: apply the Supabase profiles migration.";
    if (result?.profileStatus?.reason === "profile_rls_rejected") return `Account ready. Profile row was blocked by RLS: ${result.profileStatus.minimalFix}`;
    if (result?.profileStatus?.reason === "profile_create_failed") return `Account ready. Profile row was not created: ${result.profileStatus.minimalFix}`;
    if (action === "signup" && !result?.access_token) return "Account created. Check your email to confirm it, then log in.";
    if (action === "signup") return "Account created. Opening your dashboard...";
    return "Logged in. Opening your dashboard...";
  }

  function isValidDeveloperLogin(name, password) {
    return String(name || "").trim().toLowerCase() === DEVELOPER_ACCOUNT.name.toLowerCase() &&
      String(password || "") === DEVELOPER_ACCOUNT.password;
  }

  function developerRedirectTarget() {
    const params = new URLSearchParams(window.location.search);
    const from = params.get("from");
    return safeLocalRedirect(from) || "developer-dashboard.html";
  }

  function safeLocalRedirect(path) {
    if (!path || typeof path !== "string") return "";
    if (/^[a-z][a-z0-9+.-]*:/i.test(path) || path.startsWith("//")) return "";
    if (!path.startsWith("/") && !path.startsWith("./") && !path.startsWith("../")) return "";
    return path;
  }

  function buildUserMetrics() {
    const total = mockJobs.length;
    const apply = mockJobs.filter((job) => job.status === "apply").length;
    const skipped = mockJobs.filter((job) => job.status === "skip" || job.application === "skipped").length;
    const risky = mockJobs.filter((job) => job.status === "risky").length;
    const planned = mockJobs.filter((job) => job.application === "planned").length;
    const completed = mockJobs.filter((job) => job.application === "completed").length;
    const avgSalary = Math.round(mockJobs.reduce((sum, job) => sum + job.salary, 0) / total);
    const avgCvFit = Math.round(mockJobs.reduce((sum, job) => sum + job.cvFit, 0) / total);
    return { total, apply, skipped, risky, planned, completed, avgSalary, avgCvFit };
  }

  function buildDeveloperMetrics(plans) {
    const visits = 1840;
    const signups = 286;
    const scansStarted = 4210;
    const deepScans = 631;
    const applications = 744;
    const revenue = plans.reduce((sum, plan) => {
      const price = Number(String(plan.price).replace(/[^0-9.]/g, "")) || 0;
      const seats = { free: 0, starter: 84, pro: 61, sprint: 28 }[plan.key] || 0;
      return sum + price * seats;
    }, 0);
    const apiCost = scansStarted * AVG_SCAN_COST;
    const margin = Math.round(((revenue - apiCost) / revenue) * 100);
    return { visits, signups, scansStarted, deepScans, applications, revenue, avgCost: AVG_SCAN_COST, margin };
  }

  function contractBreakdown() {
    const map = new Map();
    mockJobs.forEach((job) => map.set(job.contract, (map.get(job.contract) || 0) + 1));
    return Array.from(map.entries()).map(([label, count]) => ({ label, count }));
  }

  function statusLabel(status) {
    return {
      apply: "worth applying",
      skip: "skip",
      risky: "check first"
    }[status] || status;
  }

  function readJson(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key) || "null") || fallback;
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
