#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { __test: authRouteTest } = require("../api/auth-routes");

const root = path.resolve(__dirname, "..");
const files = {
  app: path.join(root, "site", "app.js"),
  index: path.join(root, "site", "index.html"),
  dashboard: path.join(root, "site", "dashboard.html"),
  settings: path.join(root, "site", "settings.html"),
  css: path.join(root, "site", "site.css"),
  supabaseClient: path.join(root, "site", "supabase-client.js"),
  server: path.join(root, "server.js"),
  vercel: path.join(root, "vercel.json")
};
const source = Object.fromEntries(
  Object.entries(files).map(([key, file]) => [key, fs.readFileSync(file, "utf8")])
);

main().catch((error) => {
  console.error(`FAIL site auth flow checks: ${error.message || error}`);
  process.exitCode = 1;
});

async function main() {
  await assertSiteSignOutPostsLogoutAndClearsSession();
  await assertSiteSignOutClearsLocalSessionOnServerFailure();
  await assertExpiredLogoutTokenStillClearsLocalSession();
  await assertPasswordRecoveryUsesLocalAuthBroker();
  await assertRequireAuthRedirectsWhenSignedOut();
  assertDashboardLogoutMarkupAndAccessibility();
  assertSiteLogoutClearsUserBoundLocalData();
  assertSettingsRouteAndAccountCta();
  assertHomeKeepsPublicLandingShell();
  assertTopNavigationExposureControls();
  assertPasswordRecoveryMarkupAndRoutes();
  assertAuthErrorsAreSanitized();
  console.log("PASS site auth flow checks");
}

function assertAuthErrorsAreSanitized() {
  const internal = new Error("connect ECONNREFUSED internal-database:5432");
  assert.equal(authRouteTest.authErrorStatusCode(internal), 500);
  assert.equal(authRouteTest.authErrorCode(internal, 500), "AUTH_SERVICE_ERROR");
  assert.doesNotMatch(authRouteTest.authErrorMessage(internal, 500), /ECONNREFUSED|internal-database/);

  const invalid = new Error("Request body must be valid JSON.");
  invalid.statusCode = 400;
  assert.equal(authRouteTest.authErrorStatusCode(invalid), 400);
  assert.equal(authRouteTest.authErrorMessage(invalid, 400), invalid.message);

  const previousRecoverySecret = process.env.AUTH_RECOVERY_STATE_SECRET;
  try {
    process.env.AUTH_RECOVERY_STATE_SECRET = "local-test-password-recovery-secret-32-chars";
    const proof = authRouteTest.createPasswordRecoveryState("student@example.test", 1_000_000);
    assert.equal(authRouteTest.verifyPasswordRecoveryState(proof, "student@example.test", 1_001_000).email, "student@example.test");
    assert.throws(() => authRouteTest.verifyPasswordRecoveryState(proof, "attacker@example.test", 1_001_000), /invalid or expired/i);
    assert.throws(() => authRouteTest.verifyPasswordRecoveryState(`${proof}tampered`, "student@example.test", 1_001_000), /invalid or expired/i);
    assert.throws(() => authRouteTest.verifyPasswordRecoveryState(proof, "student@example.test", 3_000_000), /invalid or expired/i);
  } finally {
    if (previousRecoverySecret === undefined) delete process.env.AUTH_RECOVERY_STATE_SECRET;
    else process.env.AUTH_RECOVERY_STATE_SECRET = previousRecoverySecret;
  }
}

async function assertPasswordRecoveryUsesLocalAuthBroker() {
  const calls = [];
  const { auth } = runSupabaseClient({
    fetch: async (url, options = {}) => {
      calls.push({ url, options });
      return jsonResponse(200, { ok: true });
    },
    storage: createLocalStorage()
  });
  await auth.requestPasswordRecovery("student@example.test");
  await auth.resetPassword("recovery-token", "new-password-123", "signed-recovery-state");
  assert.equal(calls[0].url, "https://rolesift.test/api/auth/recover");
  assert.match(calls[0].options.body, /login\.html\?mode=reset/);
  assert.equal(calls[1].url, "https://rolesift.test/api/auth/reset-password");
  assert.equal(calls[1].options.headers.Authorization, "Bearer recovery-token");
  assert.match(calls[1].options.body, /"recovery_state":"signed-recovery-state"/);

  await assert.rejects(
    () => auth.resetPassword("ordinary-session-token", "new-password-123", ""),
    /secure recovery proof/i,
    "an ordinary bearer token must not be enough to change a password through the recovery route"
  );
}

function assertPasswordRecoveryMarkupAndRoutes() {
  const login = fs.readFileSync(path.join(root, "site", "login.html"), "utf8");
  assert.match(login, /id="passwordRecoveryForm"/);
  assert.match(login, /id="passwordResetForm"/);
  assert.match(login, /data-login-view="recovery-expired"/);
  assert.match(source.server, /recover\|reset-password/);
  assert.match(source.app, /function passwordRecoveryStateFromUrl/);
  assert.match(source.app, /window\.__rolesiftPasswordRecoveryToken/);
  assert.match(source.app, /window\.__rolesiftPasswordRecoveryState/);
  assert.match(source.app, /searchParams\.delete\("recovery_state"\)/, "the browser URL must discard the signed recovery proof after capture");
}

async function assertSiteSignOutPostsLogoutAndClearsSession() {
  const calls = [];
  const { auth, storage } = runSupabaseClient({
    fetch: async (url, options = {}) => {
      calls.push({ url, options });
      return jsonResponse(200, { ok: true });
    },
    storage: authStorage()
  });

  const result = await auth.signOut({ requireServerLogout: true });
  assert.equal(result.ok, true, "server logout should report success");
  assert.equal(calls.length, 1, "logout should call auth route once");
  assert.equal(calls[0].url, "https://rolesift.test/api/auth/logout", "logout should use local auth proxy");
  assert.equal(calls[0].options.method, "POST", "logout request should be POST");
  assert.equal(calls[0].options.headers.Authorization, "Bearer site-access-token", "logout should authorize with the current access token");
  assert.equal(calls[0].options.body, "{}", "logout should not send user or token data in the body");
  assertStorageCleared(storage);
}

async function assertSiteSignOutClearsLocalSessionOnServerFailure() {
  const { auth, storage } = runSupabaseClient({
    fetch: async () => {
      throw new Error("network down");
    },
    storage: authStorage()
  });

  await assert.rejects(
    () => auth.signOut({ requireServerLogout: true }),
    (error) => {
      assert.equal(error.localSessionCleared, true, "failure should report that local session was cleared");
      assert.equal(error.serverLogoutFailed, true, "failure should report server logout failure");
      assert.match(error.message, /browser session has been cleared/i);
      return true;
    }
  );
  assertStorageCleared(storage);
}

async function assertExpiredLogoutTokenStillClearsLocalSession() {
  const calls = [];
  const { auth, storage } = runSupabaseClient({
    fetch: async (url, options = {}) => {
      calls.push({ url, options });
      return jsonResponse(401, { error: "invalid token" });
    },
    storage: authStorage()
  });

  const result = await auth.signOut({ requireServerLogout: true });
  assert.equal(result.ok, true, "expired tokens should not block local logout");
  assert.equal(calls.length, 1, "expired-token logout should still call the server once");
  assertStorageCleared(storage);
}

async function assertRequireAuthRedirectsWhenSignedOut() {
  const storage = createLocalStorage();
  const { auth, sandbox } = runSupabaseClient({
    fetch: async () => jsonResponse(200, {}),
    storage,
    location: {
      origin: "https://rolesift.test",
      pathname: "/site/dashboard.html",
      search: "?tab=account",
      hash: "#billing",
      href: "https://rolesift.test/site/dashboard.html?tab=account#billing"
    }
  });

  const user = await auth.requireAuth("login.html");
  assert.equal(user, null, "requireAuth should return null when signed out");
  assert.equal(
    sandbox.window.location.href,
    "login.html?from=%2Fsite%2Fdashboard.html%3Ftab%3Daccount%23billing",
    "requireAuth should redirect back to the original protected dashboard URL"
  );
}

function assertDashboardLogoutMarkupAndAccessibility() {
  assert.match(source.dashboard, /<body class="dashboard-page"[^>]*data-auth-required/, "dashboard should remain auth-gated");
  assertScriptOrder(source.dashboard, ["supabase-client.js", "page-guard.js", "app.js"]);
  assert.match(source.app, /function handleDashboardLogout/, "dashboard should use a dedicated logout handler");
  assert.match(source.app, /button\.addEventListener\("click", \(\) => handleDashboardLogout\(button\)\)/, "logout buttons should bind to the handler");
  assert.match(source.app, /type="button" data-logout aria-describedby="dashboardLogoutStatus">Log out<\/button>/, "dashboard logout should be a semantic button with visible text");
  assert.match(source.app, /role="status" aria-live="polite" data-logout-status/, "dashboard logout should expose live status feedback");
  assert.match(source.app, /button\.disabled = Boolean\(isLoading\)/, "logout button should disable while processing");
  assert.match(source.app, /button\.textContent = "Logging out\.\.\."/,
    "logout button should expose a loading label");
  assert.match(source.app, /handlePostLogout\(\{\s*notice:/, "logout should route through the shared post-logout cleanup");
  assert.match(source.app, /await renderUserDashboard\(options\)/, "dashboard logout should still re-render dashboard state after clearing session");
  const dashboardRenderer = source.app.match(/async function renderUserDashboard\(options = \{\}\) \{[\s\S]*?\n  function renderDashboardUpcomingDeadlines/)?.[0] || "";
  assert.doesNotMatch(dashboardRenderer, /fetchAdminValidationSummary|renderAdminHomeDashboard/, "authorised internal accounts should still receive the standard account dashboard");
  assert.match(dashboardRenderer, /fetchDashboardSummary\(token\)/, "every authenticated account should use the standard dashboard data flow");
  assert.match(source.css, /button:focus-visible/, "site should retain visible button focus styles");
  assert.match(source.css, /\.dashboard-logout-button:disabled/, "dashboard logout disabled state should be styled");
}

function assertSiteLogoutClearsUserBoundLocalData() {
  const userBoundKeys = source.app.match(/const SITE_USER_BOUND_STORAGE_KEYS = \[[\s\S]*?\n  \];/)?.[0] || "";
  assert.match(userBoundKeys, /\.\.\.Object\.values\(STORAGE_KEYS\)/, "site logout should clear every current site storage key");
  assert.match(userBoundKeys, /\.\.\.Object\.values\(LEGACY_STORAGE_KEYS\)/, "site logout should clear every legacy site storage key");
  assert.match(userBoundKeys, /rolesift_supabase_session/, "site logout should clear the current Supabase session even if the auth helper is unavailable");
  assert.match(userBoundKeys, /rolesift_profile_status/, "site logout should clear the current profile-status cache");
  assert.match(userBoundKeys, /check_supabase_session/, "site logout should clear the legacy Supabase session");
  assert.match(userBoundKeys, /check_profile_status/, "site logout should clear the legacy profile-status cache");
  assert.match(userBoundKeys, /rolesift_internal_dev_name/, "site logout should clear stored internal-user names");
  assert.match(userBoundKeys, /rolesift_internal_dev_password/, "site logout should clear stored internal-user passwords");

  const clearAuthState = source.app.match(/function clearSiteAuthState\(\) \{[\s\S]*?\n  \}/)?.[0] || "";
  assert.match(clearAuthState, /clearSiteUserBoundLocalData\(\)/, "every site logout path should clear local profile, draft, and legacy data");
  assert.match(source.app, /function clearSiteUserBoundLocalData\(\)[\s\S]*SITE_USER_BOUND_STORAGE_KEYS[\s\S]*localStorage\.removeItem\(key\)/, "site logout cleanup should remove the complete user-bound key set");
  assert.match(source.app, /window\.RoleSiftAuth\?\.clearSession\?\.\(\);[\s\S]*clearSiteUserBoundLocalData\(\);[\s\S]*account=deleted/, "account deletion should reuse complete local user-data cleanup");
  assert.doesNotMatch(userBoundKeys, /rolesift_cookie_prefs_v1/, "logout should preserve non-user cookie preferences");
}

function assertSettingsRouteAndAccountCta() {
  assert.match(source.settings, /<body class="dashboard-page"[^>]*data-auth-required[^>]*data-login-path="\/site\/login\.html"/, "settings should remain auth-gated and use a root-safe login path");
  assertScriptOrder(source.settings, ["/site/supabase-client.js", "/site/page-guard.js", "/site/app.js"]);
  assert.match(source.settings, /<h1>Settings<\/h1>/, "settings page should have a distinct Settings heading");
  assert.match(source.settings, /href="\/site\/setup\.html\?updateCv=1"/, "settings should link to CV management with a root-safe URL");
  assert.match(source.settings, /id="manageBillingButton"[^>]*>Manage billing<\/button>/, "settings should expose the billing portal control even when payment recovery is needed");
  assert.match(source.app, /querySelectorAll\("\[data-manage-billing\]"\)[\s\S]*create-billing-portal-session/, "visible Manage billing controls should open the authenticated Stripe portal route");
  assert.match(source.app, /past_due:\s*\{\s*label:\s*"Payment needs attention"[\s\S]*Paid access is paused/, "past-due billing should use a clear human-readable state and truthful access copy");
  assert.match(source.app, /unpaid:\s*\{\s*label:\s*"Payment needs attention"/, "unpaid billing should never expose a raw underscored status");
  assert.match(source.app, /billingAwarePlanName[\s\S]*billing_plan[\s\S]*payment needs attention/, "a past-due paid customer should retain a truthful paid-plan label with payment-attention context");
  assert.match(source.app, /data-manage-billing>Manage billing<\/button>/, "the plan dashboard should offer an accessible billing recovery action");
  assert.match(source.app, /settings:\s*(?:dev\s*\?\s*"\/site\/dev-settings\.html"\s*:\s*)?"\/settings"/, "site navigation should expose the distinct settings route");
  assert.match(source.app, /nav_settings_clicked">Settings<\/a>/, "authenticated top nav should label the settings route distinctly");
  assert.match(source.app, /Account settings/, "dashboard account area should expose a clear Account settings CTA");
  assert.match(source.app, /pathname === "\/settings" \|\| pathname === "\/account\/settings"/, "settings aliases should resolve as the settings page for active navigation");
  assert.match(source.app, /\[A-Za-z0-9\]\[A-Za-z0-9\._-\]\*\\\.html/, "safe redirects should allow local html return targets such as settings.html");
  assert.match(source.server, /url\.pathname === "\/settings"[\s\S]*serveStatic\("\/site\/settings\.html"/, "local server should serve /settings as settings.html");
  assert.match(source.server, /url\.pathname === "\/account\/settings"/, "local server should serve /account/settings as settings.html");
  assert.match(source.vercel, /"src": "\/settings\/\?"/, "Vercel routes should include /settings");
  assert.match(source.vercel, /"src": "\/account\/settings\/\?"/, "Vercel routes should include /account/settings");
}

function assertHomeKeepsPublicLandingShell() {
  assert.match(source.index, /class="top-nav"/, "home should keep the public top navigation shell");
  assert.match(source.index, /rolesift-navbar-production-polish-v1/, "home should keep the navbar marker used by the static build check");
  assert.match(source.index, /AI job-fit scanner for students and graduates/, "home should keep the student and graduate scanner positioning");
  assert.match(source.index, /Know if a graduate job is worth your[\s\S]*effort[\s\S]*before you apply/, "home should use the public landing hero");
  assert.match(source.index, /id="how-it-works"/, "home should keep the how-it-works anchor for the secondary CTA");
  assert.match(source.index, /id="scan-types"/, "home should keep a scan-types compatibility anchor");
  assert.match(source.index, /id="pricing"/, "home should keep a pricing compatibility anchor");
  assert.match(source.index, /href="\/site\/pricing\.html#scan-types"/, "home nav should keep the scan types link");
  assert.match(source.index, /href="\/site\/terms\.html"/, "home footer should keep the Terms link");
  assert.match(source.index, /quick-fit-replica/, "home should show a product-led quick fit scan preview");
  assert.match(source.index, /High Potential[\s\S]*FIT SCORE[\s\S]*78/, "home product preview should show a concrete example result");
  assert.match(source.index, /Before RoleSift[\s\S]*After RoleSift/, "home should explain the before/after application workflow");
  assert.match(source.index, /No hiring guarantees[\s\S]*Privacy controls/, "home should keep trust and privacy limit messaging");
  assert.doesNotMatch(source.index, /fetch\(|RoleSiftAuth|getUser|scanHistoryDashboard|applicationsDashboard/, "home product preview should not fetch protected user data");
  assert.doesNotMatch(source.index, /A cleaner way to scan jobs and track applications/, "home should no longer use the dashboard-shell copy");
  assert.doesNotMatch(source.app, /"dashboard\.html",\s*"index\.html",\s*"scan-history\.html"/, "home should not be wrapped by the dashboard sidebar shell");
}

function assertTopNavigationExposureControls() {
  assert.match(source.app, /header\.classList\.toggle\("is-authenticated", Boolean\(state\?\.authenticated\)\)/, "top navigation should expose its authenticated layout state");
  assert.match(source.css, /\.top-nav\.is-authenticated \{[\s\S]*grid-template-columns: minmax\(240px, \.7fr\) auto minmax\(550px, 1\.3fr\)/, "wide signed-in navigation should reserve enough space for product links");
  assert.match(source.css, /max-width: 1180px[\s\S]*\.top-nav\.is-authenticated \.nav-center \{[\s\S]*display: none/, "compact desktop signed-in navigation should hide secondary marketing links instead of overlapping product links");
  assert.match(source.app, /data-mobile-nav-panel hidden inert aria-hidden="true"/, "JS-rendered mobile nav should start hidden and inert");
  assert.match(source.app, /setInactiveElement\(desktopNav, isMobile, \{ useHidden: true \}\)/, "desktop nav should be hidden from mobile accessibility exposure");
  assert.match(source.app, /setInactiveElement\(panel, !nextOpen, \{ useHidden: true \}\)/, "closed mobile nav should be hidden from accessibility exposure");
  assert.match(source.app, /event\.key === "Escape" && nav\.classList\.contains\("is-mobile-open"\)/, "Escape should close the open mobile nav only");
  assert.match(source.app, /event\.target\.closest\("a"\)\) setOpen\(false\)/, "clicking a mobile nav link should close the menu");
  assert.match(source.css, /\.nav-desktop\[hidden\],[\s\S]*\.mobile-menu-toggle\[hidden\],[\s\S]*\.mobile-nav-panel\[hidden\]/, "hidden nav variants should not be displayed by author CSS");
  const dashboardShellFunction = source.app.match(/function isDashboardShellPage\(\) \{[\s\S]*?\n  \}/)?.[0] || "";
  assert.doesNotMatch(dashboardShellFunction, /"pricing\.html"/, "pricing should keep the public top navigation instead of the dashboard shell");
  assert.doesNotMatch(dashboardShellFunction, /"extension-options\.html"/, "extension options guide should keep the public top navigation instead of the dashboard shell");

  const siteDir = path.join(root, "site");
  const headerPages = fs.readdirSync(siteDir)
    .filter((file) => file.endsWith(".html"))
    .filter((file) => fs.readFileSync(path.join(siteDir, file), "utf8").includes('class="main-menu"'));
  assert.ok(headerPages.length > 0, "public pages with the shared header should be discovered");
  headerPages.forEach((file) => {
    const html = fs.readFileSync(path.join(siteDir, file), "utf8");
    assert.match(html, /data-mobile-nav-panel hidden inert aria-hidden="true"/, `${file} should keep the static mobile nav hidden until opened`);
  });
}

function runSupabaseClient({ fetch, storage, location = defaultLocation() }) {
  const sandbox = {
    console: silentConsole(),
    fetch,
    localStorage: storage,
    window: {
      location
    },
    Date,
    Error,
    JSON,
    URL
  };
  sandbox.window.window = sandbox.window;
  sandbox.window.localStorage = storage;
  sandbox.window.fetch = fetch;
  vm.runInNewContext(source.supabaseClient, sandbox, { filename: "site/supabase-client.js" });
  return {
    auth: sandbox.window.RoleSiftAuth,
    sandbox,
    storage
  };
}

function authStorage() {
  return createLocalStorage({
    rolesift_supabase_session: JSON.stringify({
      access_token: "site-access-token",
      refresh_token: "site-refresh-token",
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: { id: "site-user-1", email: "student@example.test" }
    }),
    rolesift_profile_status: JSON.stringify({ ok: true }),
    rolecheck_supabase_session: JSON.stringify({ access_token: "legacy-token" }),
    rolecheck_profile_status: JSON.stringify({ ok: true })
  });
}

function assertStorageCleared(storage) {
  const snapshot = storage.snapshot();
  assert.equal(snapshot.rolesift_supabase_session, undefined, "current site session should be cleared");
  assert.equal(snapshot.rolesift_profile_status, undefined, "current profile status cache should be cleared");
  assert.equal(snapshot.rolecheck_supabase_session, undefined, "legacy site session should be cleared");
  assert.equal(snapshot.rolecheck_profile_status, undefined, "legacy profile status cache should be cleared");
}

function createLocalStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      values.set(key, String(value));
    },
    removeItem(key) {
      values.delete(key);
    },
    snapshot() {
      return Object.fromEntries(values.entries());
    }
  };
}

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return body;
    }
  };
}

function assertScriptOrder(html, expected) {
  const positions = expected.map((script) => html.indexOf(`src="${script}"`));
  positions.forEach((position, index) => {
    assert.notEqual(position, -1, `${expected[index]} should be loaded by dashboard.html`);
    if (index > 0) {
      assert.ok(position > positions[index - 1], `${expected[index]} should load after ${expected[index - 1]}`);
    }
  });
}

function defaultLocation() {
  return {
    origin: "https://rolesift.test",
    pathname: "/site/dashboard.html",
    search: "",
    hash: "",
    href: "https://rolesift.test/site/dashboard.html"
  };
}

function silentConsole() {
  return {
    log() {},
    warn() {},
    error() {},
    info() {}
  };
}
