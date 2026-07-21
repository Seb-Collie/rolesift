#!/usr/bin/env node

const assert = require("node:assert/strict");
const DomainPolicy = require("../src/lib/domainPolicy");
const HostPermissions = require("../src/lib/hostPermissions");

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

async function main() {
  await assertRestrictedUnknownAndMalformedNeverRequestAccess();
  await assertApprovedOriginsUseExactReusableAccess();
  await assertRevokedApprovedAccessRequiresAReplacementGrant();
  console.log("PASS host permission flow checks");
}

async function assertRestrictedUnknownAndMalformedNeverRequestAccess() {
  const api = createPermissionApi();
  for (const url of [
    "https://www.linkedin.com/jobs/view/101",
    "https://jobs.linkedin.com/view/202",
    "https://linkedin.com.evil.example/jobs/303",
    "https://careers.example.test/jobs/graduate-analyst",
    "chrome://extensions/",
    "file:///tmp/job.html",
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
  }
  assert.equal(api.calls.contains.length, 0);
  assert.equal(api.calls.request.length, 0);
}

async function assertApprovedOriginsUseExactReusableAccess() {
  const api = createPermissionApi();
  const first = descriptor("https://rolesift.com/preview/index.html");
  assert.equal(first.hostname, "rolesift.com");
  assert.equal(first.scope, "exact_origin");
  assert.deepEqual(first.requestPatterns, ["https://rolesift.com/*"]);

  const granted = await HostPermissions.requestPersistentAccess(api, first);
  assert.deepEqual(resultShape(granted), { granted: true, requested: true, alreadyGranted: false });

  const repeated = await HostPermissions.requestPersistentAccess(api, descriptor("https://rolesift.com/jobs/another"));
  assert.deepEqual(resultShape(repeated), { granted: true, requested: false, alreadyGranted: true });

  const local = descriptor("http://127.0.0.1:4173/preview/index.html");
  assert.deepEqual(local.requestPatterns, ["http://127.0.0.1/*"]);
  const localGrant = await HostPermissions.requestPersistentAccess(api, local);
  assert.deepEqual(resultShape(localGrant), { granted: true, requested: true, alreadyGranted: false });
  assert.deepEqual(api.calls.request, [
    { origins: ["https://rolesift.com/*"] },
    { origins: ["http://127.0.0.1/*"] }
  ]);
}

async function assertRevokedApprovedAccessRequiresAReplacementGrant() {
  const api = createPermissionApi();
  const permission = descriptor("https://www.rolesift.com/employer/jobs/1");
  await HostPermissions.requestPersistentAccess(api, permission);
  api.granted.clear();
  const replacement = await HostPermissions.requestPersistentAccess(api, permission);
  assert.deepEqual(resultShape(replacement), { granted: true, requested: true, alreadyGranted: false });
  assert.equal(api.calls.request.length, 2);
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

function createPermissionApi() {
  const granted = new Set();
  const calls = { contains: [], request: [] };
  return {
    granted,
    calls,
    contains: async (query) => {
      const snapshot = { origins: [...(query.origins || [])] };
      calls.contains.push(snapshot);
      return snapshot.origins.length > 0 && snapshot.origins.every((origin) => granted.has(origin));
    },
    request: async (query) => {
      const snapshot = { origins: [...(query.origins || [])] };
      calls.request.push(snapshot);
      snapshot.origins.forEach((origin) => granted.add(origin));
      return true;
    }
  };
}
