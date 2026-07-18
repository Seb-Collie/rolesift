#!/usr/bin/env node

const assert = require("node:assert/strict");
const DomainPolicy = require("../src/lib/domainPolicy");
const HostPermissions = require("../src/lib/hostPermissions");

async function main() {
  await assertFirstSupportedGrantAndSameHostReuse();
  await assertSupportedProviderScopes();
  await assertEmbeddedAtsScopesStayExactAndReusable();
  await assertGenericDomainsUseExactPersistentGrants();
  await assertDeniedPermissionDoesNotPersist();
  await assertRevokedPermissionRequiresAReplacementGrant();
  await assertBrowserPermissionSurvivesControllerRestart();
  await assertBrowserPermissionSurvivesExtensionUpdate();
  await assertUnsupportedSchemesNeverCallPermissionsApi();
  console.log("PASS host permission flow checks");
}

async function assertFirstSupportedGrantAndSameHostReuse() {
  const store = new MockPermissionStore();
  const firstTab = store.createApi("first-tab");
  const first = descriptor("https://www.linkedin.com/jobs/view/101");

  assert.equal(first.provider, "linkedin");
  assert.equal(first.supportedProvider, true);
  assert.equal(first.scope, "supported_provider");
  assert.deepEqual(first.requestPatterns, [
    "https://linkedin.com/*",
    "https://www.linkedin.com/*"
  ]);

  const firstGrant = await HostPermissions.requestPersistentAccess(firstTab, first);
  assert.deepEqual(resultShape(firstGrant), {
    granted: true,
    requested: true,
    alreadyGranted: false
  });
  assertCallCounts(firstTab, { contains: 1, request: 1 });
  assert.deepEqual(firstTab.calls.contains[0], { origins: first.requestPatterns });
  assert.deepEqual(firstTab.calls.request[0], { origins: first.requestPatterns });

  const repeatUrl = descriptor("https://www.linkedin.com/jobs/view/202?trackingId=repeat");
  const repeatGrant = await HostPermissions.requestPersistentAccess(firstTab, repeatUrl);
  assert.deepEqual(resultShape(repeatGrant), {
    granted: true,
    requested: false,
    alreadyGranted: true
  });
  assertCallCounts(firstTab, { contains: 2, request: 1 });

  const newTab = store.createApi("new-tab-same-host");
  const newTabGrant = await HostPermissions.requestPersistentAccess(
    newTab,
    descriptor("https://www.linkedin.com/jobs/view/303")
  );
  assert.deepEqual(resultShape(newTabGrant), {
    granted: true,
    requested: false,
    alreadyGranted: true
  });
  assertCallCounts(newTab, { contains: 1, request: 0 });
  assert.equal(store.totalCalls("request"), 1, "a new tab on the granted LinkedIn host must not request again");
  assert.equal(store.totalCalls("contains"), 3);
}

async function assertEmbeddedAtsScopesStayExactAndReusable() {
  const store = new MockPermissionStore();
  const api = store.createApi("embedded-ats");
  const permission = HostPermissions.permissionDescriptorForUrl(
    "https://www.ccof.org/about/careers/?gh_jid=5317103008",
    DomainPolicy,
    {
      additionalOrigins: [
        "https://job-boards.greenhouse.io",
        "https://job-boards.greenhouse.io/embed/job_app?for=ccof&token=5317103008",
        "https://www.google.com/recaptcha/api2/anchor",
        "https://ads.example.test/frame",
        "data:text/html,ignored"
      ]
    }
  );

  assert.equal(permission.provider, "generic");
  assert.equal(permission.scope, "embedded_supported_provider");
  assert.equal(permission.providerLabel, "www.ccof.org and Greenhouse");
  assert.deepEqual(permission.requestPatterns, [
    "https://www.ccof.org/*",
    "https://job-boards.greenhouse.io/*"
  ]);
  assert.deepEqual(permission.embeddedOriginPatterns, ["https://job-boards.greenhouse.io/*"]);
  assert.deepEqual(permission.embeddedProviders, ["greenhouse"]);

  const firstGrant = await HostPermissions.requestPersistentAccess(api, permission);
  assert.deepEqual(resultShape(firstGrant), { granted: true, requested: true, alreadyGranted: false });
  assert.deepEqual(api.calls.request[0], { origins: permission.requestPatterns });

  const repeated = await HostPermissions.requestPersistentAccess(api, HostPermissions.permissionDescriptorForUrl(
    "https://www.ccof.org/about/careers/?gh_jid=5317103009",
    DomainPolicy,
    { additionalOrigins: ["https://job-boards.greenhouse.io"] }
  ));
  assert.deepEqual(resultShape(repeated), { granted: true, requested: false, alreadyGranted: true });

  store.revoke(["https://job-boards.greenhouse.io/*"]);
  assert.equal(await HostPermissions.containsCurrentOrigin(api, permission), true, "outer employer access should remain granted");
  assert.equal(await HostPermissions.containsRequestedAccess(api, permission), false, "missing embedded ATS access must be detected");
  const replacement = await HostPermissions.requestPersistentAccess(api, permission);
  assert.deepEqual(resultShape(replacement), { granted: true, requested: true, alreadyGranted: false });
  assert.deepEqual(api.calls.request[1], { origins: permission.requestPatterns });
}

async function assertSupportedProviderScopes() {
  const store = new MockPermissionStore();
  const api = store.createApi("supported-providers");
  const cases = [
    {
      url: "https://www.linkedin.com/jobs/view/1",
      provider: "linkedin",
      scope: "supported_provider",
      patterns: ["https://linkedin.com/*", "https://www.linkedin.com/*"],
      requested: true
    },
    {
      url: "https://uk.indeed.com/viewjob?jk=indeed-1",
      provider: "indeed",
      scope: "exact_origin",
      patterns: ["https://uk.indeed.com/*"],
      requested: true
    },
    {
      url: "https://boards.greenhouse.io/example/jobs/greenhouse-1",
      provider: "greenhouse",
      scope: "exact_origin",
      patterns: ["https://boards.greenhouse.io/*"],
      requested: true
    },
    {
      url: "https://jobs.lever.co/example/lever-1",
      provider: "lever",
      scope: "exact_origin",
      patterns: ["https://jobs.lever.co/*"],
      requested: true
    },
    {
      url: "https://acme.wd3.myworkdayjobs.com/en-US/Careers/job/workday-1",
      provider: "workday",
      scope: "supported_provider",
      patterns: ["https://*.myworkdayjobs.com/*"],
      requested: true
    },
    {
      url: "https://example.wd5.myworkdayjobs.com/en-US/Jobs/job/workday-2",
      provider: "workday",
      scope: "supported_provider",
      patterns: ["https://*.myworkdayjobs.com/*"],
      requested: false
    }
  ];

  for (const testCase of cases) {
    const permission = descriptor(testCase.url);
    assert.equal(permission.provider, testCase.provider, testCase.url);
    assert.equal(permission.supportedProvider, true, testCase.url);
    assert.equal(permission.scope, testCase.scope, testCase.url);
    assert.deepEqual(permission.requestPatterns, testCase.patterns, testCase.url);
    const outcome = await HostPermissions.requestPersistentAccess(api, permission);
    assert.equal(outcome.granted, true, testCase.url);
    assert.equal(outcome.requested, testCase.requested, testCase.url);
    assert.equal(outcome.alreadyGranted, !testCase.requested, testCase.url);
  }

  assertCallCounts(api, { contains: cases.length, request: 5 });
  assert.equal(
    api.calls.request.filter((call) => call.origins.includes("https://*.myworkdayjobs.com/*")).length,
    1,
    "two Workday tenant hosts should share one provider-scoped persistent grant"
  );
}

async function assertGenericDomainsUseExactPersistentGrants() {
  const store = new MockPermissionStore();
  const api = store.createApi("generic-domains");
  const first = descriptor("https://careers.example.test/jobs/graduate-analyst");
  assert.equal(first.provider, "generic");
  assert.equal(first.supportedProvider, false);
  assert.equal(first.scope, "exact_origin");
  assert.deepEqual(first.requestPatterns, ["https://careers.example.test/*"]);

  const granted = await HostPermissions.requestPersistentAccess(api, first);
  assert.equal(granted.requested, true);
  const repeat = await HostPermissions.requestPersistentAccess(
    api,
    descriptor("https://careers.example.test/jobs/another-role")
  );
  assert.equal(repeat.requested, false);
  assert.equal(repeat.alreadyGranted, true);

  const newDomain = descriptor("https://jobs.another-example.test/openings/1");
  assert.deepEqual(newDomain.requestPatterns, ["https://jobs.another-example.test/*"]);
  const newDomainGrant = await HostPermissions.requestPersistentAccess(api, newDomain);
  assert.equal(newDomainGrant.requested, true);
  assertCallCounts(api, { contains: 3, request: 2 });
  assert.deepEqual(api.calls.request.map((call) => call.origins), [
    ["https://careers.example.test/*"],
    ["https://jobs.another-example.test/*"]
  ]);
}

async function assertDeniedPermissionDoesNotPersist() {
  const store = new MockPermissionStore();
  store.queueRequestResult(false);
  const api = store.createApi("denied");
  const permission = descriptor("https://careers.denied.test/jobs/1");
  const outcome = await HostPermissions.requestPersistentAccess(api, permission);

  assert.deepEqual(resultShape(outcome), {
    granted: false,
    requested: true,
    alreadyGranted: false
  });
  assert.equal(store.covers(permission.originPattern), false);
  assertCallCounts(api, { contains: 1, request: 1 });
}

async function assertRevokedPermissionRequiresAReplacementGrant() {
  const store = new MockPermissionStore();
  const api = store.createApi("revoked");
  const permission = descriptor("https://jobs.lever.co/example/role-1");

  assert.equal((await HostPermissions.requestPersistentAccess(api, permission)).requested, true);
  assert.equal(store.covers(permission.originPattern), true);
  store.revoke(permission.requestPatterns);
  assert.equal(store.covers(permission.originPattern), false);

  const replacement = await HostPermissions.requestPersistentAccess(api, permission);
  assert.deepEqual(resultShape(replacement), {
    granted: true,
    requested: true,
    alreadyGranted: false
  });
  assertCallCounts(api, { contains: 2, request: 2 });
}

async function assertBrowserPermissionSurvivesControllerRestart() {
  const store = new MockPermissionStore();
  const beforeRestart = store.createApi("before-restart");
  const permission = descriptor("https://uk.indeed.com/viewjob?jk=restart-1");
  await HostPermissions.requestPersistentAccess(beforeRestart, permission);

  const afterRestart = store.createApi("after-restart");
  const outcome = await HostPermissions.requestPersistentAccess(
    afterRestart,
    descriptor("https://uk.indeed.com/viewjob?jk=restart-2")
  );
  assert.equal(outcome.alreadyGranted, true);
  assert.equal(outcome.requested, false);
  assertCallCounts(beforeRestart, { contains: 1, request: 1 });
  assertCallCounts(afterRestart, { contains: 1, request: 0 });
  assert.equal(store.totalCalls("contains"), 2);
  assert.equal(store.totalCalls("request"), 1);
}

async function assertBrowserPermissionSurvivesExtensionUpdate() {
  const store = new MockPermissionStore();
  const oldVersion = store.createApi("extension-v1");
  const permission = descriptor("https://boards.greenhouse.io/example/jobs/old-version");
  await HostPermissions.requestPersistentAccess(oldVersion, permission);

  const updatedVersion = store.createApi("extension-v2");
  const outcome = await HostPermissions.requestPersistentAccess(
    updatedVersion,
    descriptor("https://boards.greenhouse.io/example/jobs/new-version")
  );
  assert.equal(outcome.alreadyGranted, true);
  assert.equal(outcome.requested, false);
  assertCallCounts(oldVersion, { contains: 1, request: 1 });
  assertCallCounts(updatedVersion, { contains: 1, request: 0 });
  assert.equal(store.totalCalls("contains"), 2);
  assert.equal(store.totalCalls("request"), 1);
}

async function assertUnsupportedSchemesNeverCallPermissionsApi() {
  const store = new MockPermissionStore();
  const api = store.createApi("unsupported-schemes");
  for (const url of [
    "chrome://extensions/",
    "chrome-extension://abcdefghijklmnop/popup.html",
    "file:///tmp/job.html",
    "data:text/plain,job",
    "about:blank",
    "not a url"
  ]) {
    const permission = descriptor(url);
    assert.equal(permission.scope, "none", url);
    assert.equal(permission.originPattern, "", url);
    assert.deepEqual(permission.requestPatterns, [], url);
    const outcome = await HostPermissions.requestPersistentAccess(api, permission);
    assert.deepEqual(resultShape(outcome), {
      granted: false,
      requested: false,
      alreadyGranted: false
    }, url);
    assert.equal(outcome.reason, "permissions_api_unavailable", url);
  }
  assertCallCounts(api, { contains: 0, request: 0 });
}

function descriptor(url) {
  return HostPermissions.permissionDescriptorForUrl(url, DomainPolicy);
}

function resultShape(result) {
  return {
    granted: Boolean(result?.granted),
    requested: Boolean(result?.requested),
    alreadyGranted: Boolean(result?.alreadyGranted)
  };
}

function assertCallCounts(api, expected) {
  assert.equal(api.calls.contains.length, expected.contains, `${api.label} contains call count`);
  assert.equal(api.calls.request.length, expected.request, `${api.label} request call count`);
}

class MockPermissionStore {
  constructor() {
    this.granted = new Set();
    this.requestResults = [];
    this.apis = [];
  }

  createApi(label) {
    const calls = { contains: [], request: [] };
    const api = {
      label,
      calls,
      contains: async (query) => {
        const snapshot = cloneQuery(query);
        calls.contains.push(snapshot);
        return snapshot.origins.length > 0 && snapshot.origins.every((origin) => this.covers(origin));
      },
      request: async (query) => {
        const snapshot = cloneQuery(query);
        calls.request.push(snapshot);
        const granted = this.requestResults.length ? Boolean(this.requestResults.shift()) : true;
        if (granted) snapshot.origins.forEach((origin) => this.granted.add(origin));
        return granted;
      }
    };
    this.apis.push(api);
    return api;
  }

  queueRequestResult(granted) {
    this.requestResults.push(Boolean(granted));
  }

  revoke(patterns) {
    for (const pattern of patterns || []) this.granted.delete(pattern);
  }

  totalCalls(method) {
    return this.apis.reduce((total, api) => total + api.calls[method].length, 0);
  }

  covers(requestedPattern) {
    return [...this.granted].some((grantedPattern) => matchPatternCovers(grantedPattern, requestedPattern));
  }
}

function cloneQuery(query = {}) {
  return { origins: [...(query.origins || [])] };
}

function matchPatternCovers(grantedPattern, requestedPattern) {
  if (grantedPattern === requestedPattern) return true;
  const granted = parseMatchPattern(grantedPattern);
  const requested = parseMatchPattern(requestedPattern);
  if (!granted || !requested || granted.protocol !== requested.protocol) return false;
  if (granted.host.startsWith("*.")) {
    const base = granted.host.slice(2);
    return requested.host === base || requested.host.endsWith(`.${base}`);
  }
  return granted.host === requested.host;
}

function parseMatchPattern(pattern = "") {
  const match = String(pattern).match(/^(https?):\/\/([^/]+)\/\*$/);
  return match ? { protocol: `${match[1]}:`, host: match[2].toLowerCase() } : null;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
