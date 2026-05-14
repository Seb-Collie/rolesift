#!/usr/bin/env node

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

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
  await assertRequireAuthRedirectsWhenSignedOut();
  assertDashboardLogoutMarkupAndAccessibility();
  assertSettingsRouteAndAccountCta();
  assertHomeKeepsPublicLandingShell();
  assertTopNavigationExposureControls();
  console.log("PASS site auth flow checks");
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
  assert.match(source.css, /button:focus-visible/, "site should retain visible button focus styles");
  assert.match(source.css, /\.dashboard-logout-button:disabled/, "dashboard logout disabled state should be styled");
}

function assertSettingsRouteAndAccountCta() {
  assert.match(source.settings, /<body class="dashboard-page"[^>]*data-auth-required[^>]*data-login-path="\/site\/login\.html"/, "settings should remain auth-gated and use a root-safe login path");
  assertScriptOrder(source.settings, ["/site/supabase-client.js", "/site/page-guard.js", "/site/app.js"]);
  assert.match(source.settings, /<h1>Settings<\/h1>/, "settings page should have a distinct Settings heading");
  assert.match(source.settings, /href="\/site\/setup\.html\?updateCv=1"/, "settings should link to CV management with a root-safe URL");
  assert.match(source.app, /settings: "\/settings"/, "site navigation should expose the distinct settings route");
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
  assert.match(source.index, /Know if a graduate job is worth your effort before you tailor/, "home should use the sharper public landing hero");
  assert.match(source.index, /id="how-it-works"/, "home should keep the how-it-works anchor for the secondary CTA");
  assert.match(source.index, /id="scan-types"/, "home should keep a scan-types compatibility anchor");
  assert.match(source.index, /id="pricing"/, "home should keep a pricing compatibility anchor");
  assert.match(source.index, /href="\/site\/pricing\.html#scan-types"/, "home nav should keep the scan types link");
  assert.match(source.index, /href="\/site\/terms\.html"/, "home footer should keep the Terms link");
  assert.match(source.index, /scan-history-demo-table/, "home should show a product-led scan history table preview");
  assert.match(source.index, /Job[\s\S]*Company[\s\S]*Fit Score[\s\S]*Verdict[\s\S]*Biggest Blocker[\s\S]*Scan Depth[\s\S]*Status[\s\S]*Next Action/, "home scan history preview should keep the required demo columns");
  assert.match(source.index, /Add to application tracker/, "home should show a clear add-to-tracker action");
  assert.match(source.index, /Saved[\s\S]*Applied[\s\S]*Interview[\s\S]*Assessment[\s\S]*Offer[\s\S]*Rejected/, "home should preview the application tracker stages");
  assert.match(source.index, /Example data only/, "home product preview should clearly label demo data");
  assert.doesNotMatch(source.index, /fetch\(|RoleSiftAuth|getUser|scanHistoryDashboard|applicationsDashboard/, "home product preview should not fetch protected user data");
  assert.doesNotMatch(source.index, /A cleaner way to scan jobs and track applications/, "home should no longer use the dashboard-shell copy");
  assert.doesNotMatch(source.app, /"dashboard\.html",\s*"index\.html",\s*"scan-history\.html"/, "home should not be wrapped by the dashboard sidebar shell");
}

function assertTopNavigationExposureControls() {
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
