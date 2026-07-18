#!/usr/bin/env node

const fs = require("node:fs");

const DEFAULT_PORT = 9222;
const POPUP_PATH = "/src/popup/popup.html";
const PRODUCTION_DISPOSABLE_RUN_ID = "production_release_acceptance_0_1_37_20260718";

main().catch((error) => {
  console.error(error?.message || error);
  process.exitCode = 1;
});

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const command = args._[0] || "inspect";

  if (command === "site-login-disposable") {
    await siteLoginDisposable(args);
    return;
  }

  const target = await findRoleSiftSidePanel(args.port, args.targetId);
  const cdp = await connectCdp(target.webSocketDebuggerUrl);

  try {
    if (command === "inspect") {
      const state = await evaluate(cdp, `(() => ({
        title: document.title,
        version: [...document.querySelectorAll('*')].map((el) => el.textContent?.trim()).find((text) => /^v0\\.1\\.\\d+$/.test(text || '')) || '',
        status: document.querySelector('#status')?.textContent?.trim() || '',
        authStatus: document.querySelector('#authStatus')?.textContent?.trim() || '',
        account: {
          state: document.querySelector('#accountState')?.textContent?.trim() || '',
          creditsRemaining: document.querySelector('#creditsRemaining')?.textContent?.trim() || '',
          creditsPlan: document.querySelector('#creditsPlan')?.textContent?.trim() || ''
        },
        currentJob: {
          status: document.querySelector('#privateScanStatus')?.textContent?.trim() || '',
          pastedTextLength: document.querySelector('#manualJobText')?.value?.length || 0
        },
        scanButton: {
          text: document.querySelector('#scanButton')?.textContent?.trim() || '',
          disabled: Boolean(document.querySelector('#scanButton')?.disabled)
        },
        tiers: [...document.querySelectorAll('[data-scan]')].map((el) => ({
          type: el.dataset.scan,
          selected: el.getAttribute('aria-checked') === 'true',
          disabled: Boolean(el.disabled),
          text: el.textContent.replace(/\\s+/g, ' ').trim()
        })),
        resultVisible: !document.querySelector('#manualResultPanel')?.hidden,
        scannerDebug: {
          enabled: document.querySelector('#scannerDebugToggle')?.getAttribute('aria-pressed') === 'true',
          json: document.querySelector('.scanner-debug-json')?.value || ''
        },
        resultSummary: (() => {
          const panel = document.querySelector('#manualResultPanel');
          if (!panel || panel.hidden) return '';
          return panel.textContent.replace(/\\s+/g, ' ').trim().slice(0, 800);
        })()
      }))()`);
      console.log(JSON.stringify({ targetId: target.id, ...state }, null, 2));
      return;
    }

    if (command === "auth-summary") {
      const result = await evaluate(cdp, `(async () => {
        const data = await chrome.storage.local.get('rolesift_auth_session');
        const session = data?.rolesift_auth_session || {};
        let claims = {};
        try {
          const payload = String(session.access_token || '').split('.')[1] || '';
          claims = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
        } catch {}
        return {
          authenticated: Boolean(session.access_token),
          userId: session.user?.id || session.user_id || claims.sub || '',
          email: session.user?.email || session.email || claims.email || '',
          issuerHost: (() => {
            try { return new URL(claims.iss || '').hostname; } catch { return ''; }
          })(),
          audience: claims.aud || ''
          ,sessionId: claims.session_id || ''
          ,issuedAt: Number(claims.iat || 0)
          ,expiresAt: Number(claims.exp || session.expires_at || 0)
        };
      })()`, true);
      console.log(JSON.stringify(result, null, 2));
      return;
    }

    if (command === "login-disposable-direct") {
      const credential = readProductionDisposableCredential(args);
      const backend = normalizeBackendUrl(args.backend || "https://rolesift.com");
      const config = await fetchJson(backend + "/api/supabase-config");
      const response = await fetch(config.supabaseUrl + "/auth/v1/token?grant_type=password", {
        method: "POST",
        headers: {
          apikey: config.supabaseAnonKey,
          Accept: "application/json",
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ email: credential.email, password: credential.password })
      });
      const session = await response.json().catch(() => ({}));
      if (!response.ok || !session?.access_token || !session?.refresh_token || !session?.user?.id) {
        throw new Error(`Disposable authentication failed (${response.status}).`);
      }
      const claims = decodeJwtClaims(session.access_token);
      const issuerHost = (() => {
        try { return new URL(claims.iss || "").hostname; } catch { return ""; }
      })();
      if (session.user.id !== credential.userId || claims.sub !== credential.userId ||
          String(session.user.email || claims.email || "").toLowerCase() !== credential.email ||
          issuerHost !== new URL(config.supabaseUrl).hostname) {
        throw new Error("Disposable session identity or production issuer mismatch.");
      }
      await storeBrowserSession(cdp, session, { authSource: "production_disposable_acceptance" });
      console.log(JSON.stringify({
        authenticated: true,
        account: credential.accountLabel,
        userId: credential.userId,
        email: credential.email,
        issuerHost,
        expiresAt: Number(session.expires_at || 0)
      }, null, 2));
      return;
    }

    if (command === "backend-summary") {
      const result = await evaluate(cdp, `(async () => {
        const data = await chrome.storage.local.get('rolesift_profile');
        const profile = data?.rolesift_profile || {};
        return {
          backendUrl: String(profile.backendUrl || ''),
          backendUrlMode: String(profile.backendUrlMode || '')
        };
      })()`, true);
      console.log(JSON.stringify(result, null, 2));
      return;
    }

    if (command === "package-summary") {
      const result = await evaluate(cdp, `(() => {
        const manifest = chrome.runtime.getManifest();
        const build = self.RoleSiftBuildInfo || {};
        const developerBackendControls = Boolean(self.RoleSiftShared?.extensionAllowsDeveloperBackendControls?.(manifest));
        return {
          extensionId: chrome.runtime.id,
          manifest: {
            version: String(manifest.version || ''),
            keyPresent: Boolean(manifest.key),
            hostPermissions: Array.isArray(manifest.host_permissions) ? manifest.host_permissions : [],
            optionalHostPermissions: Array.isArray(manifest.optional_host_permissions) ? manifest.optional_host_permissions : [],
            contentScriptMatches: (manifest.content_scripts || []).flatMap((entry) => Array.isArray(entry?.matches) ? entry.matches : [])
          },
          build: {
            packageVersion: String(build.packageVersion || ''),
            buildName: String(build.buildName || ''),
            buildId: String(build.buildId || ''),
            buildTimestamp: String(build.buildTimestamp || ''),
            popupBundleVersion: String(build.popupBundleVersion || ''),
            debugDiagnosticsEnabled: build.debugDiagnosticsEnabled === true
          },
          runtime: {
            productionAppUrl: String(self.RoleSiftShared?.PRODUCTION_APP_URL || ''),
            developerBackendControls,
            scannerDebugPanelPresent: Boolean(document.querySelector('#scannerDebugPanel')),
            scannerDebugTogglePresent: Boolean(document.querySelector('#scannerDebugToggle')),
            scannerDebugStateEnabled: Boolean(self.__ROLESIFT_SCANNER_DEBUG_STATE__?.enabled)
          }
        };
      })()`);
      console.log(JSON.stringify(result, null, 2));
      return;
    }

    if (command === "set-isolated-acceptance-backend") {
      const backend = normalizeBackendUrl(args.backend || "https://rolecheck-seven.vercel.app");
      if (backend !== "https://rolecheck-seven.vercel.app") {
        throw new Error("set-isolated-acceptance-backend is restricted to the RoleSift isolated acceptance origin");
      }
      const result = await evaluate(cdp, `(async () => {
        const manifest = chrome.runtime.getManifest();
        const hostPattern = ${JSON.stringify(backend + "/*")};
        const developerBuild = Boolean(self.RoleSiftShared?.extensionAllowsDeveloperBackendControls?.(manifest));
        if (!developerBuild || !(manifest.host_permissions || []).includes(hostPattern)) {
          throw new Error('Loaded extension is not the isolated private QA build');
        }
        const data = await chrome.storage.local.get('rolesift_profile');
        const profile = data?.rolesift_profile || {};
        const next = { ...profile, backendUrl: ${JSON.stringify(backend)}, backendUrlMode: 'custom' };
        await chrome.storage.local.set({ rolesift_profile: next });
        return { backendUrl: next.backendUrl, backendUrlMode: next.backendUrlMode };
      })()`, true);
      console.log(JSON.stringify(result, null, 2));
      return;
    }

    if (command === "refresh-session") {
      const backend = normalizeBackendUrl(args.backend || "https://rolesift.com");
      const refreshed = await refreshBrowserSession(cdp, backend);
      console.log(JSON.stringify(refreshed, null, 2));
      return;
    }

    if (command === "site-auth-summary") {
      const site = normalizeBackendUrl(args.site || "https://rolesift.com");
      const session = await readSiteSession(cdp, site);
      const claims = session?.access_token ? decodeJwtClaims(session.access_token) : {};
      console.log(JSON.stringify({
        site,
        authenticated: Boolean(session?.access_token),
        userId: claims.sub || session?.user?.id || "",
        email: claims.email || session?.user?.email || "",
        issuerHost: (() => {
          try { return new URL(claims.iss || "").hostname; } catch { return ""; }
        })(),
        sessionId: claims.session_id || "",
        issuedAt: Number(claims.iat || 0),
        expiresAt: Number(session?.expires_at || 0)
      }, null, 2));
      return;
    }

    if (command === "site-storage-summary") {
      const site = normalizeBackendUrl(args.site || "https://rolesift.com");
      const result = await inspectSiteStorage(cdp, site);
      console.log(JSON.stringify({ site, ...result }, null, 2));
      return;
    }

    if (command === "recover-site-session") {
      const site = normalizeBackendUrl(args.site || "https://rolesift.com");
      const backend = normalizeBackendUrl(args.backend || site);
      const expectedUserId = String(args.expectedUserId || "").trim();
      const expectedEmail = String(args.expectedEmail || "").trim().toLowerCase();
      if (!expectedUserId || !expectedEmail) throw new Error("recover-site-session requires --expected-user-id and --expected-email");
      const config = await fetchJson(backend + "/api/supabase-config");
      const expectedIssuerHost = new URL(config.supabaseUrl).hostname;
      const session = await readSiteSession(cdp, site);
      if (!session?.access_token || !session?.refresh_token) throw new Error("The site does not have a complete stored session");
      const claims = decodeJwtClaims(session.access_token);
      const issuerHost = (() => {
        try { return new URL(claims.iss || "").hostname; } catch { return ""; }
      })();
      if (issuerHost !== expectedIssuerHost || claims.sub !== expectedUserId || String(claims.email || "").toLowerCase() !== expectedEmail) {
        throw new Error("Stored site session does not match the explicitly expected isolated account and project");
      }
      await storeBrowserSession(cdp, session);
      let result = { backend, site, userId: claims.sub, email: claims.email, issuerHost, expiresAt: Number(session.expires_at || 0) };
      if (result.expiresAt && Date.now() >= result.expiresAt * 1000 - 60_000) {
        result = await refreshBrowserSession(cdp, backend);
      }
      console.log(JSON.stringify({ recovered: true, ...result }, null, 2));
      return;
    }

    if (command === "profile-summary") {
      const backend = normalizeBackendUrl(args.backend || "https://rolesift.com");
      const token = await browserAccessToken(cdp);
      const config = await fetchJson(backend + "/api/supabase-config");
      const userId = decodeJwtClaims(token).sub || "";
      const url = new URL(config.supabaseUrl + "/rest/v1/profiles");
      url.searchParams.set("user_id", "eq." + userId);
      url.searchParams.set("select", "user_id,email");
      url.searchParams.set("limit", "1");
      const response = await fetch(url, {
        headers: { apikey: config.supabaseAnonKey, Authorization: "Bearer " + token, Accept: "application/json" }
      });
      const result = {
        backend,
        supabaseHost: new URL(config.supabaseUrl).hostname,
        status: response.status,
        rows: await response.json().catch(() => [])
      };
      console.log(JSON.stringify(result, null, 2));
      return;
    }

    if (command === "account-status-summary") {
      const backend = normalizeBackendUrl(args.backend || "https://rolesift.com");
      const token = await browserAccessToken(cdp);
      const publicConfig = await fetchJson(backend + "/api/supabase-config");
      const authResponse = await fetch(publicConfig.supabaseUrl.replace(/\/$/, "") + "/auth/v1/user", {
        headers: { apikey: publicConfig.supabaseAnonKey, Authorization: "Bearer " + token, Accept: "application/json" }
      });
      const response = await fetch(backend + "/api/account-status", {
        headers: { Accept: "application/json", Authorization: "Bearer " + token }
      });
      const data = await response.json().catch(() => ({}));
      console.log(JSON.stringify({
        backend,
        supabaseUserStatus: authResponse.status,
        status: response.status,
        ok: response.ok,
        code: String(data.error || data.code || ""),
        plan: String(data.plan || data.current_plan || data.allowance?.currentPlan || ""),
        privateBetaApproved: data.private_beta_approved ?? data.allowance?.privateBetaApproved ?? null,
        creditsRemaining: data.credits_remaining ?? data.allowance?.creditsRemaining ?? null,
        allowedScanTypes: data.allowed_scan_types || data.allowance?.allowedScanTypes || []
      }, null, 2));
      return;
    }

    if (command === "setup-disposable-profile") {
      const backend = normalizeBackendUrl(args.backend || "https://rolesift.com");
      if (backend !== "https://rolesift.com") throw new Error("Disposable profile setup is restricted to production RoleSift");
      const token = await browserAccessToken(cdp);
      const claims = decodeJwtClaims(token);
      const email = String(claims.email || "").toLowerCase();
      if (!/^sebcolliedog\+rolesift-production-disposable-[abc]-20260718@gmail\.com$/.test(email)) {
        throw new Error("Authenticated account is not an approved production disposable user");
      }
      const response = await fetch(backend + "/api/job-fit-profile", {
        method: "POST",
        headers: { Accept: "application/json", Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({
          consent_confirmed: true,
          consent_version: "2026-05-05",
          source_context: "production_release_acceptance_0_1_37_20260718",
          source: "manual",
          profile_json: {
            education_level: "Bachelor's degree",
            degree_subject: "Computer Science",
            graduation_year: 2026,
            education_summary: ["Synthetic BSc Computer Science acceptance profile."],
            experience_summary: ["Built and tested a small web application in a student team."],
            skills: ["JavaScript", "TypeScript", "SQL", "React", "Testing", "Communication"],
            tools_platforms: ["Git", "GitHub", "Excel"],
            project_experience: ["Designed, implemented, and documented a synthetic software project."],
            leadership_examples: ["Coordinated tasks and peer reviews for a student project."],
            seniority_level: "recent_graduate",
            profile_completeness: "high",
            job_preferences: {
              target_roles: ["Graduate Software Engineer", "Data Analyst"],
              target_industries: ["Technology", "Software", "Data"],
              target_locations: ["London, UK", "Remote, UK"],
              work_authorisation_summary: "Authorised to work in the United Kingdom.",
              preferred_work_style: { remote: true, hybrid: true, onsite: false },
              role_preferences: { graduate_scheme: true, internship: false, entry_level: true, placement: false },
              start_availability_type: "available_immediately",
              preferred_start_window: "immediately",
              additional_preferences: "Entry-level roles with mentoring and clear development opportunities."
            }
          }
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) throw new Error(`Disposable profile setup failed (${response.status})`);
      console.log(JSON.stringify({
        ok: true,
        backend,
        userId: claims.sub || "",
        email,
        profileId: data.profile?.id || "",
        rawCvStored: data.raw_cv_stored === true,
        consentRecorded: true
      }, null, 2));
      return;
    }

    if (command === "rls-cross-user") {
      const backend = normalizeBackendUrl(args.backend || "https://rolesift.com");
      const otherUserId = cleanUuidArg(args.otherUserId, "--other-user-id");
      const otherResultId = args.otherResultId ? cleanUuidArg(args.otherResultId, "--other-result-id") : "";
      const otherEventId = args.otherEventId ? cleanUuidArg(args.otherEventId, "--other-event-id") : "";
      const token = await browserAccessToken(cdp);
      const currentUserId = cleanUuidArg(decodeJwtClaims(token).sub, "authenticated user id");
      if (currentUserId === otherUserId) throw new Error("--other-user-id must identify a different account");
      const config = await fetchJson(backend + "/api/supabase-config");
      const headers = { apikey: config.supabaseAnonKey, Authorization: "Bearer " + token, Accept: "application/json" };
      const countRows = async (table, filters, select = "id") => {
        const url = new URL(config.supabaseUrl + "/rest/v1/" + table);
        Object.entries(filters).forEach(([key, value]) => url.searchParams.set(key, "eq." + value));
        url.searchParams.set("select", select);
        url.searchParams.set("limit", "20");
        const response = await fetch(url, { headers });
        const rows = await response.json().catch(() => []);
        if (!response.ok) throw new Error(`RLS query failed for ${table} (${response.status})`);
        return Array.isArray(rows) ? rows.length : 0;
      };
      const [ownProfileCount, otherProfileCount, otherScanCount, otherEventCount, otherExactResultCount, otherExactEventCount] = await Promise.all([
        countRows("profiles", { user_id: currentUserId }, "user_id"),
        countRows("profiles", { user_id: otherUserId }, "user_id"),
        countRows("scan_results", { user_id: otherUserId }),
        countRows("scan_credit_events", { user_id: otherUserId }),
        otherResultId ? countRows("scan_results", { id: otherResultId }) : Promise.resolve(null),
        otherEventId ? countRows("scan_credit_events", { id: otherEventId }) : Promise.resolve(null)
      ]);
      console.log(JSON.stringify({
        backend,
        supabaseHost: new URL(config.supabaseUrl).hostname,
        currentUserId,
        otherUserId,
        ownProfileCount,
        otherProfileCount,
        otherScanCount,
        otherEventCount,
        otherExactResultCount,
        otherExactEventCount,
        isolated: ownProfileCount === 1 && otherProfileCount === 0 && otherScanCount === 0 && otherEventCount === 0 &&
          (otherExactResultCount === null || otherExactResultCount === 0) && (otherExactEventCount === null || otherExactEventCount === 0)
      }, null, 2));
      return;
    }

    if (command === "handoff-site-session") {
      const result = await evaluate(cdp, `(async () => {
        const sessionData = await chrome.storage.local.get('rolesift_auth_session');
        const session = sessionData?.rolesift_auth_session || {};
        if (!session.access_token || !session.user?.id) {
          throw new Error('RoleSift extension session is not authenticated');
        }
        const tabs = await chrome.tabs.query({});
        const tab = tabs.find((item) => {
          try {
            return new URL(item.url || '').hostname === 'rolesift.com';
          } catch {
            return false;
          }
        });
        if (!tab?.id) throw new Error('No rolesift.com browser tab is open');
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          world: 'MAIN',
          func: (authSession) => {
            localStorage.setItem('rolesift_supabase_session', JSON.stringify(authSession));
            window.location.assign('/site/dashboard.html');
          },
          args: [{
            access_token: session.access_token,
            refresh_token: session.refresh_token || '',
            expires_at: session.expires_at || 0,
            user: session.user
          }]
        });
        return { authenticated: true, tabId: tab.id, destination: 'https://rolesift.com/site/dashboard.html' };
      })()`, true);
      console.log(JSON.stringify(result, null, 2));
      return;
    }

    if (command === "click") {
      const selector = String(args.selector || "");
      if (!selector) throw new Error("click requires --selector");
      const clicked = await trustedClick(cdp, selector);
      console.log(JSON.stringify(clicked, null, 2));
      return;
    }

    if (command === "cached-replay") {
      const scanType = String(args.scanType || "quick").toLowerCase();
      if (!new Set(["quick", "full", "deep"]).has(scanType)) {
        throw new Error("cached-replay --scan-type must be quick, full, or deep");
      }
      const started = await evaluate(cdp, `(async () => {
        if (typeof startCurrentJobScan !== 'function') throw new Error('Current-job scan function is unavailable');
        await startCurrentJobScan(${JSON.stringify(scanType)}, { allowCachedReplay: true });
        return true;
      })()`, true);
      console.log(JSON.stringify({ started: Boolean(started), scanType }, null, 2));
      return;
    }

    if (command === "context-stability") {
      const result = await evaluate(cdp, `(async () => {
        const tab = await getActiveWebTab();
        if (!tab?.id) throw new Error('No active browser tab');
        const first = await tryExtractActiveJobWithTemporaryAccess(tab.id, tab.url || '');
        if (!first?.ok || !first.job) return { tab: { id: tab.id, url: tab.url || '' }, firstOk: false, code: first?.code || '' };
        const expected = RoleSiftScanContext.create({
          tabId: tab.id,
          frameId: Number(first.job.selectedFrameId || first.readiness?.selectedFrameId || 0),
          url: first.job.sourceUrl || tab.url || '',
          sourceRoute: 'popup_current_job',
          requestId: 'acceptance_context_probe',
          job: first.job
        });
        const second = await tryExtractActiveJobWithTemporaryAccess(tab.id, tab.url || '');
        const current = second?.ok && second.job ? RoleSiftScanContext.create({
          tabId: tab.id,
          frameId: Number(second.job.selectedFrameId || second.readiness?.selectedFrameId || 0),
          url: second.job.sourceUrl || tab.url || '',
          sourceRoute: 'popup_current_job',
          requestId: expected.requestId,
          job: second.job
        }) : null;
        return {
          tab: { id: tab.id, title: tab.title || '', url: tab.url || '' },
          firstOk: true,
          secondOk: Boolean(second?.ok && second?.job),
          expected,
          current,
          matches: Boolean(current && RoleSiftScanContext.matches(expected, current)),
          pageMatches: Boolean(current && RoleSiftScanContext.pageMatches(expected, current)),
          explicitRevalidation: await revalidateCurrentJobScanContext(expected),
          firstSummary: {
            title: first.job.title || '', company: first.job.company || '', location: first.job.location || '',
            descriptionLength: String(first.job.description || first.job.rawText || '').length,
            selectedFrameId: Number(first.job.selectedFrameId || first.readiness?.selectedFrameId || 0)
          },
          secondSummary: second?.job ? {
            title: second.job.title || '', company: second.job.company || '', location: second.job.location || '',
            descriptionLength: String(second.job.description || second.job.rawText || '').length,
            selectedFrameId: Number(second.job.selectedFrameId || second.readiness?.selectedFrameId || 0)
          } : { code: second?.code || '' }
        };
      })()`, true);
      console.log(JSON.stringify(result, null, 2));
      return;
    }

    if (command === "saved-handoffs") {
      const result = await evaluate(cdp, `(async () => {
        const stored = await chrome.storage.local.get('rolesift_saved_scan_handoffs');
        const storageQueue = Array.isArray(stored?.rolesift_saved_scan_handoffs)
          ? stored.rolesift_saved_scan_handoffs
          : [];
        return {
          storageQueue,
          popupQueue: typeof savedScanHandoffs === 'undefined' ? null : savedScanHandoffs,
          popupCurrent: typeof savedScanHandoffState === 'undefined' ? null : savedScanHandoffState,
          resultVisible: Boolean(document.querySelector('#manualResultPanel') && !document.querySelector('#manualResultPanel').hidden),
          resultText: document.querySelector('#manualResultPanel')?.textContent?.replace(/\\s+/g, ' ').trim().slice(0, 800) || ''
        };
      })()`, true);
      console.log(JSON.stringify(result, null, 2));
      return;
    }

    if (command === "scan-response-probe") {
      const scanType = String(args.scanType || "full").toLowerCase();
      if (!new Set(["quick", "full", "deep"]).has(scanType)) {
        throw new Error("scan-response-probe --scan-type must be quick, full, or deep");
      }
      const result = await evaluate(cdp, `(async () => {
        const tab = await getActiveWebTab();
        if (!tab?.id) throw new Error('No active browser tab');
        const extracted = await tryExtractActiveJobWithTemporaryAccess(tab.id, tab.url || '');
        if (!extracted?.ok || !extracted.job) return { extracted: false, code: extracted?.code || '' };
        const requestId = 'acceptance_probe_' + Date.now().toString(36);
        const job = {
          ...extracted.job,
          sourceUrl: extracted.job.sourceUrl || tab.url || '',
          applicationUrl: extracted.job.sourceUrl || tab.url || '',
          sourceMode: RoleSiftDomainPolicy.SOURCE_MODES.userInitiatedExpandedCurrentJobScan,
          scanUserInitiated: true
        };
        const scanContext = RoleSiftScanContext.create({
          tabId: tab.id,
          frameId: Number(job.selectedFrameId || extracted.readiness?.selectedFrameId || 0),
          url: job.sourceUrl,
          sourceRoute: 'popup_current_job',
          requestId,
          job
        });
        const startedAt = Date.now();
        const response = await chrome.runtime.sendMessage({
          type: 'SCAN_JOB', scanContext, job, scanType: ${JSON.stringify(scanType)}, requestId
        });
        const popupRevalidation = await revalidateCurrentJobScanContext(scanContext);
        const meta = response?.result?.roleSiftMeta || response?.result?.roleCheckMeta || {};
        return {
          extracted: true,
          elapsedMs: Date.now() - startedAt,
          deliveryState: response?.deliveryState || '',
          ok: Boolean(response?.ok),
          code: response?.code || '',
          cached: Boolean(response?.cached),
          cost: Number(response?.cost || 0),
          responseContextMatches: RoleSiftScanContext.matches(scanContext, response?.scanContext || {}),
          popupRevalidation,
          expected: scanContext,
          responseContext: response?.scanContext || null,
          resultMeta: {
            scanResultId: meta.scanResultId || meta.scan_result_id || '',
            requestId: meta.requestId || meta.request_id || '',
            settlementState: meta.settlementState || meta.settlement_state || ''
          },
          savedResultHandoff: response?.savedResultHandoff || null
        };
      })()`, true);
      console.log(JSON.stringify(result, null, 2));
      return;
    }

    if (command === "permission-status") {
      const origin = normalizeOriginPattern(args.origin);
      const granted = await evaluate(cdp, `chrome.permissions.contains({ origins: [${JSON.stringify(origin)}] })`, true);
      console.log(JSON.stringify({ origin, granted: Boolean(granted) }));
      return;
    }

    if (command === "extract" || command === "extract-summary") {
      const result = await evaluate(cdp, `(async () => {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab?.id) throw new Error('No active browser tab');
        await chrome.scripting.executeScript({
          target: { tabId: tab.id, allFrames: true },
          files: [
            'src/lib/domainPolicy.js',
            'src/lib/jobMetadata.js',
            'src/lib/shared.js',
            'src/lib/scanContext.js',
            'src/content/currentJobScan.js'
          ]
        });
        const frames = await chrome.scripting.executeScript({
          target: { tabId: tab.id, allFrames: true },
          func: async (targetUrl) => {
            const api = window.RoleSiftCurrentJobScan;
            const response = api?.extractCurrentJobForScanWithReadinessWait
              ? await api.extractCurrentJobForScanWithReadinessWait({ url: targetUrl })
              : { ok: false, code: 'FRAME_HELPER_UNAVAILABLE' };
            return {
              isTopFrame: window.top === window,
              frameUrl: String(window.location.href || ''),
              bodyTextLength: String(document.body?.innerText || '').length,
              response
            };
          },
          args: [tab.url || '']
        });
        return {
          tab: { id: tab.id, title: tab.title || '', url: tab.url || '' },
          frames: frames.map((frame) => ({ frameId: frame.frameId, ...(frame.result || {}) }))
        };
      })()`, true);
      if (command === "extract-summary") {
        const summary = {
          tab: result.tab,
          frames: result.frames.map((frame) => ({
            frameId: frame.frameId,
            isTopFrame: frame.isTopFrame,
            frameUrl: frame.frameUrl,
            bodyTextLength: frame.bodyTextLength,
            ok: Boolean(frame.response?.ok),
            code: frame.response?.code || "",
            title: frame.response?.job?.title || frame.response?.readiness?.title || "",
            company: frame.response?.job?.company || frame.response?.readiness?.company || "",
            location: frame.response?.job?.location || frame.response?.readiness?.location || "",
            provider: frame.response?.job?.provider || frame.response?.readiness?.provider || "",
            descriptionLength: Number(frame.response?.job?.description?.length || frame.response?.readiness?.descriptionLength || 0),
            confidence: frame.response?.job?.confidence || frame.response?.readiness?.confidence || "",
            containerSelector: frame.response?.readiness?.containerSelector || ""
          }))
        };
        console.log(JSON.stringify(summary, null, 2));
      } else {
        console.log(JSON.stringify(result, null, 2));
      }
      return;
    }

    if (command === "page-links") {
      const contains = String(args.contains || "").toLowerCase();
      const limit = Math.max(1, Math.min(200, Number(args.limit || 50)));
      const result = await evaluate(cdp, `(async () => {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab?.id) throw new Error('No active browser tab');
        const [frame] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: (needle, maxItems) => ({
            title: document.title,
            url: location.href,
            links: [...document.querySelectorAll('a[href]')]
              .map((anchor) => ({
                text: String(anchor.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 180),
                href: String(anchor.href || '')
              }))
              .filter((item) => !needle || (item.text + ' ' + item.href).toLowerCase().includes(needle))
              .filter((item, index, items) => item.href && items.findIndex((candidate) => candidate.href === item.href) === index)
              .slice(0, maxItems)
          }),
          args: [${JSON.stringify(contains)}, ${JSON.stringify(limit)}]
        });
        return frame?.result || { title: tab.title || '', url: tab.url || '', links: [] };
      })()`, true);
      console.log(JSON.stringify(result, null, 2));
      return;
    }

    if (command === "page-text") {
      const maxLength = Math.max(200, Math.min(20_000, Number(args.maxLength || 4000)));
      const result = await evaluate(cdp, `(async () => {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab?.id) throw new Error('No active browser tab');
        const [frame] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: (limit) => ({
            title: document.title,
            url: location.href,
            text: String(document.body?.innerText || '').replace(/\\n{3,}/g, '\\n\\n').trim().slice(0, limit)
          }),
          args: [${JSON.stringify(maxLength)}]
        });
        return frame?.result || { title: tab.title || '', url: tab.url || '', text: '' };
      })()`, true);
      console.log(JSON.stringify(result, null, 2));
      return;
    }

    if (command === "ledger") {
      const backend = normalizeBackendUrl(args.backend || "https://rolesift.com");
      const since = new Date(String(args.since || Date.now() - 60 * 60 * 1000));
      if (!Number.isFinite(since.getTime())) throw new Error("ledger --since must be an ISO timestamp");
      const accessToken = await browserAccessToken(cdp);
      const config = await fetchJson(backend + "/api/supabase-config");
      const headers = {
        apikey: config.supabaseAnonKey,
        Authorization: "Bearer " + accessToken,
        Accept: "application/json"
      };
      const eventsUrl = new URL(config.supabaseUrl + "/rest/v1/scan_credit_events");
      eventsUrl.searchParams.set("created_at", "gte." + since.toISOString());
      eventsUrl.searchParams.set("select", "id,event_type,scan_type,credits_delta,scan_result_id,request_id,related_event_id,source,created_at");
      eventsUrl.searchParams.set("order", "created_at.asc");
      const resultsUrl = new URL(config.supabaseUrl + "/rest/v1/scan_results");
      resultsUrl.searchParams.set("created_at", "gte." + since.toISOString());
      resultsUrl.searchParams.set("select", "id,scan_type,job_url,job_title,company,credits_charged,reservation_event_id,created_at,expires_at");
      resultsUrl.searchParams.set("order", "created_at.asc");
      const [eventsResponse, resultsResponse] = await Promise.all([
        fetch(eventsUrl, { headers }),
        fetch(resultsUrl, { headers })
      ]);
      if (!eventsResponse.ok || !resultsResponse.ok) {
        const eventsError = eventsResponse.ok ? null : await eventsResponse.json().catch(() => ({}));
        const resultsError = resultsResponse.ok ? null : await resultsResponse.json().catch(() => ({}));
        throw new Error(`Ledger query failed (${eventsResponse.status}/${resultsResponse.status}): ${String(eventsError?.message || resultsError?.message || "unknown query error").slice(0, 240)}`);
      }
      const state = {
        backend,
        supabaseHost: new URL(config.supabaseUrl).hostname,
        since: since.toISOString(),
        events: await eventsResponse.json(),
        results: await resultsResponse.json()
      };
      console.log(JSON.stringify(state, null, 2));
      return;
    }

    if (command === "result-summary") {
      const backend = normalizeBackendUrl(args.backend || "https://rolesift.com");
      const resultId = String(args.resultId || "").trim().toLowerCase();
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(resultId)) {
        throw new Error("result-summary requires --result-id <uuid>");
      }
      const accessToken = await browserAccessToken(cdp);
      const config = await fetchJson(backend + "/api/supabase-config");
      const url = new URL(config.supabaseUrl + "/rest/v1/scan_results");
      url.searchParams.set("id", "eq." + resultId);
      url.searchParams.set("select", "id,user_id,scan_type,job_title,company,credits_charged,result_json,created_at");
      url.searchParams.set("limit", "1");
      const response = await fetch(url, {
        headers: { apikey: config.supabaseAnonKey, Authorization: "Bearer " + accessToken, Accept: "application/json" }
      });
      const rows = await response.json().catch(() => []);
      if (!response.ok) throw new Error(`Result query failed (${response.status})`);
      const row = Array.isArray(rows) ? rows[0] : null;
      console.log(JSON.stringify({
        backend,
        supabaseHost: new URL(config.supabaseUrl).hostname,
        found: Boolean(row),
        result: row ? {
          id: row.id,
          user_id: row.user_id,
          scan_type: row.scan_type,
          job_title: row.job_title,
          company: row.company,
          credits_charged: row.credits_charged,
          created_at: row.created_at,
          ...summarizePrivateResultJson(row.result_json)
        } : null
      }, null, 2));
      return;
    }

    if (command === "grant-test-credits") {
      const backend = normalizeBackendUrl(args.backend || "https://rolesift.com");
      const accessToken = await browserAccessToken(cdp);
      const response = await fetch(backend + "/api/admin/grant-test-credits", {
        method: "POST",
        headers: { Accept: "application/json", Authorization: "Bearer " + accessToken }
      });
      const result = {
        backend,
        status: response.status,
        ok: response.ok,
        payload: await response.json().catch(() => ({}))
      };
      console.log(JSON.stringify(result, null, 2));
      return;
    }

    if (command === "permission-remove") {
      const origin = normalizeOriginPattern(args.origin);
      const removed = await evaluate(cdp, `chrome.permissions.remove({ origins: [${JSON.stringify(origin)}] })`, true);
      console.log(JSON.stringify({ origin, removed: Boolean(removed) }));
      return;
    }

    if (command === "reload-extension") {
      await evaluate(cdp, `(() => { chrome.runtime.reload(); return true; })()`);
      console.log(JSON.stringify({ reloadRequested: true }));
      return;
    }

    if (command === "reload-page") {
      await cdp.send("Page.reload", { ignoreCache: true });
      console.log(JSON.stringify({ targetId: target.id, reloadRequested: true }));
      return;
    }

    if (command === "open-sidepanel") {
      const urlContains = String(args.tabUrlContains || "");
      if (!urlContains) throw new Error("open-sidepanel requires --tab-url-contains");
      const selector = "#rolesift-acceptance-open-sidepanel";
      await evaluate(cdp, `(() => {
        document.querySelector(${JSON.stringify(selector)})?.remove();
        const button = document.createElement('button');
        button.id = ${JSON.stringify(selector.slice(1))};
        button.textContent = 'Open acceptance side panel';
        button.style.cssText = 'position:fixed;left:20px;top:20px;z-index:2147483647;padding:16px';
        button.onclick = async () => {
          const tabs = await chrome.tabs.query({});
          const tab = tabs.find((item) => String(item.url || '').includes(${JSON.stringify(urlContains)}));
          if (!tab?.id) throw new Error('Acceptance target tab not found');
          await chrome.tabs.update(tab.id, { active: true });
          await chrome.sidePanel.open({ tabId: tab.id });
        };
        document.body.appendChild(button);
        return true;
      })()`);
      const clicked = await trustedClick(cdp, selector);
      console.log(JSON.stringify({ ...clicked, sidePanelOpenRequested: true }, null, 2));
      return;
    }

    if (command === "activate-tab") {
      const urlContains = String(args.tabUrlContains || "");
      if (!urlContains) throw new Error("activate-tab requires --tab-url-contains");
      const activated = await evaluate(cdp, `(async () => {
        const tabs = await chrome.tabs.query({});
        const tab = tabs.find((item) => String(item.url || '').includes(${JSON.stringify(urlContains)}));
        if (!tab?.id) throw new Error('Acceptance target tab not found');
        await chrome.tabs.update(tab.id, { active: true });
        if (tab.windowId) await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
        return { id: tab.id, title: tab.title || '', url: tab.url || '' };
      })()`, true);
      console.log(JSON.stringify(activated, null, 2));
      return;
    }

    if (command === "open-tab") {
      const url = new URL(String(args.url || ""));
      if (url.protocol !== "https:" || url.username || url.password) throw new Error("open-tab requires a public HTTPS URL");
      const opened = await evaluate(cdp, `(async () => {
        const tab = await chrome.tabs.create({ url: ${JSON.stringify(url.toString())}, active: true });
        if (tab.windowId) await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
        return { id: tab.id, title: tab.title || '', url: tab.url || '' };
      })()`, true);
      console.log(JSON.stringify(opened, null, 2));
      return;
    }

    if (command === "close-tabs") {
      const urlContains = String(args.tabUrlContains || "");
      if (!urlContains) throw new Error("close-tabs requires --tab-url-contains");
      const closed = await evaluate(cdp, `(async () => {
        const tabs = await chrome.tabs.query({});
        const matches = tabs.filter((item) => String(item.url || '').includes(${JSON.stringify(urlContains)}));
        if (matches.length) await chrome.tabs.remove(matches.map((item) => item.id));
        return matches.map((item) => ({ id: item.id, title: item.title || '', url: item.url || '' }));
      })()`, true);
      console.log(JSON.stringify({ closed }, null, 2));
      return;
    }

    if (command === "wait") {
      const selector = String(args.selector || "#scanButton");
      const contains = String(args.contains || "");
      const timeoutMs = Math.max(100, Number(args.timeout || 60_000));
      const deadline = Date.now() + timeoutMs;
      let last = null;
      while (Date.now() < deadline) {
        last = await evaluate(cdp, `(() => {
          const el = document.querySelector(${JSON.stringify(selector)});
          return el ? { text: el.textContent.replace(/\\s+/g, ' ').trim(), hidden: Boolean(el.hidden), disabled: Boolean(el.disabled) } : null;
        })()`);
        if (last && (!contains || last.text.includes(contains))) {
          console.log(JSON.stringify({ matched: true, selector, ...last }));
          return;
        }
        await delay(250);
      }
      throw new Error(`Timed out waiting for ${selector}${contains ? ` to contain ${JSON.stringify(contains)}` : ""}; last=${JSON.stringify(last)}`);
    }

    throw new Error(`Unknown command: ${command}`);
  } finally {
    cdp.close();
  }
}

async function siteLoginDisposable(args) {
  const credentialsFile = String(args.credentialsFile || "").trim();
  const accountLabel = String(args.account || "").trim().toLowerCase();
  if (!credentialsFile.startsWith("/private/tmp/") || !new Set(["a", "b", "c"]).has(accountLabel)) {
    throw new Error("site-login-disposable requires --credentials-file under /private/tmp and --account a, b, or c");
  }
  const stat = fs.statSync(credentialsFile);
  if ((stat.mode & 0o077) !== 0) throw new Error("Disposable credential file permissions must be 0600");
  const stored = JSON.parse(fs.readFileSync(credentialsFile, "utf8"));
  if (stored.runId !== PRODUCTION_DISPOSABLE_RUN_ID || !Array.isArray(stored.accounts)) {
    throw new Error("Credential file does not belong to the expected production acceptance run");
  }
  const suffix = `-disposable-${accountLabel}-20260718@gmail.com`;
  const credential = stored.accounts.find((entry) => String(entry.email || "").endsWith(suffix));
  if (!credential?.password || !credential?.userId || !credential?.email) {
    throw new Error(`Disposable account ${accountLabel} is missing from the credential file`);
  }

  const targets = await fetch(`http://127.0.0.1:${args.port}/json/list`).then((response) => response.json());
  let loginTarget = targets.find((target) => {
    try {
      const url = new URL(target.url || "");
      return target.type === "page" && url.hostname === "rolesift.com" && url.pathname === "/site/login.html" && target.webSocketDebuggerUrl;
    } catch {
      return false;
    }
  });
  if (!loginTarget && args.siteOnly) {
    loginTarget = targets.find((target) => {
      try {
        return target.type === "page" && new URL(target.url || "").hostname === "rolesift.com" && target.webSocketDebuggerUrl;
      } catch {
        return false;
      }
    });
  }
  if (!loginTarget) throw new Error("The production RoleSift login tab is not open");

  const loginCdp = await connectCdp(loginTarget.webSocketDebuggerUrl);
  try {
    if (args.siteOnly && !String(loginTarget.url || "").includes("/site/login.html")) {
      await loginCdp.send("Page.navigate", { url: "https://rolesift.com/site/login.html" });
    }
    const readyDeadline = Date.now() + 15_000;
    let ready = false;
    while (Date.now() < readyDeadline) {
      ready = await evaluate(loginCdp, `(() => Boolean(document.querySelector('#rolesiftLoginForm') && document.querySelector('#loginSubmitButton')))()`);
      if (ready) break;
      await delay(100);
    }
    if (!ready) throw new Error("Production login form is not ready");
    if (args.siteOnly) {
      await evaluate(loginCdp, `(() => {
        localStorage.removeItem('rolesift_supabase_session');
        return true;
      })()`);
    }
    await evaluate(loginCdp, `(() => {
      const assign = (selector, value) => {
        const input = document.querySelector(selector);
        if (!input) throw new Error('Login input unavailable');
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        setter.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      };
      assign('#loginEmail', ${JSON.stringify(credential.email)});
      assign('#loginPassword', ${JSON.stringify(credential.password)});
      return true;
    })()`);
    await trustedClick(loginCdp, "#loginSubmitButton");
    if (args.siteOnly) {
      const deadline = Date.now() + Math.max(5_000, Number(args.timeout || 45_000));
      let summary = null;
      while (Date.now() < deadline) {
        summary = await evaluate(loginCdp, `(() => {
          try {
            const session = JSON.parse(localStorage.getItem('rolesift_supabase_session') || 'null') || {};
            return { authenticated: Boolean(session.access_token), userId: session.user?.id || '', email: session.user?.email || '' };
          } catch { return null; }
        })()`);
        if (summary?.authenticated && summary.userId === credential.userId && String(summary.email || "").toLowerCase() === credential.email) {
          console.log(JSON.stringify({
            authenticated: true,
            siteOnly: true,
            account: accountLabel,
            userId: summary.userId,
            email: summary.email,
            site: "https://rolesift.com"
          }, null, 2));
          return;
        }
        await delay(250);
      }
      throw new Error(`Timed out waiting for production site authentication; last=${JSON.stringify(summary)}`);
    }
  } finally {
    loginCdp.close();
  }

  const sidePanelTarget = await findRoleSiftSidePanel(args.port, args.targetId);
  const sidePanelCdp = await connectCdp(sidePanelTarget.webSocketDebuggerUrl);
  try {
    const deadline = Date.now() + Math.max(5_000, Number(args.timeout || 45_000));
    let summary = null;
    while (Date.now() < deadline) {
      summary = await evaluate(sidePanelCdp, `(async () => {
        const data = await chrome.storage.local.get('rolesift_auth_session');
        const session = data?.rolesift_auth_session || {};
        return {
          authenticated: Boolean(session.access_token),
          userId: session.user?.id || session.user_id || '',
          email: session.user?.email || session.email || ''
        };
      })()`, true);
      if (summary?.authenticated && summary.userId === credential.userId && String(summary.email || "").toLowerCase() === credential.email) {
        console.log(JSON.stringify({
          authenticated: true,
          account: accountLabel,
          userId: summary.userId,
          email: summary.email,
          site: "https://rolesift.com",
          extensionId: new URL(sidePanelTarget.url).hostname
        }, null, 2));
        return;
      }
      await delay(250);
    }
    throw new Error(`Timed out waiting for production extension authentication; last=${JSON.stringify(summary)}`);
  } finally {
    sidePanelCdp.close();
  }
}

function readProductionDisposableCredential(args) {
  const credentialsFile = String(args.credentialsFile || "").trim();
  const accountLabel = String(args.account || "").trim().toLowerCase();
  if (!credentialsFile.startsWith("/private/tmp/") || !new Set(["a", "b", "c"]).has(accountLabel)) {
    throw new Error("Disposable login requires --credentials-file under /private/tmp and --account a, b, or c");
  }
  const stat = fs.statSync(credentialsFile);
  if ((stat.mode & 0o077) !== 0) throw new Error("Disposable credential file permissions must be 0600");
  const stored = JSON.parse(fs.readFileSync(credentialsFile, "utf8"));
  if (stored.runId !== PRODUCTION_DISPOSABLE_RUN_ID || !Array.isArray(stored.accounts)) {
    throw new Error("Credential file does not belong to the expected production acceptance run");
  }
  const suffix = `-disposable-${accountLabel}-20260718@gmail.com`;
  const credential = stored.accounts.find((entry) => String(entry.email || "").endsWith(suffix));
  if (!credential?.password || !credential?.userId || !credential?.email) {
    throw new Error(`Disposable account ${accountLabel} is missing from the credential file`);
  }
  return { ...credential, email: String(credential.email).toLowerCase(), accountLabel };
}

async function findRoleSiftSidePanel(port, requestedTargetId = "") {
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json());
  const candidates = targets.filter((target) =>
    (requestedTargetId ? ["page", "service_worker"].includes(target.type) : target.type === "page") &&
    String(target.url || "").startsWith("chrome-extension://") &&
    (requestedTargetId || String(target.url || "").includes(POPUP_PATH)) &&
    target.webSocketDebuggerUrl &&
    (!requestedTargetId || target.id === requestedTargetId)
  );
  if (requestedTargetId && candidates[0]) return candidates[0];

  for (const target of candidates) {
    const cdp = await connectCdp(target.webSocketDebuggerUrl);
    try {
      const marker = await evaluate(cdp, `document.body?.innerText?.includes('Scan opened job description') || false`);
      if (marker) return target;
    } finally {
      cdp.close();
    }
  }
  throw new Error(`Could not find an open RoleSift side-panel target${requestedTargetId ? ` ${requestedTargetId}` : ""} on CDP port ${port}`);
}

async function trustedClick(cdp, selector) {
  await evaluate(cdp, `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    return true;
  })()`);
  await delay(50);
  const target = await evaluate(cdp, `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      width: rect.width,
      height: rect.height,
      disabled: Boolean(el.disabled),
      text: el.textContent.replace(/\\s+/g, ' ').trim().slice(0, 200)
    };
  })()`);
  if (!target) throw new Error(`Selector not found: ${selector}`);
  if (target.disabled) throw new Error(`Selector is disabled: ${selector}`);
  if (target.width <= 0 || target.height <= 0) throw new Error(`Selector is not visibly clickable: ${selector}`);

  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: target.x,
    y: target.y,
    button: "none",
    pointerType: "mouse"
  });
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: target.x,
    y: target.y,
    button: "left",
    buttons: 1,
    clickCount: 1,
    pointerType: "mouse"
  });
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: target.x,
    y: target.y,
    button: "left",
    buttons: 0,
    clickCount: 1,
    pointerType: "mouse"
  });
  return { selector, text: target.text, x: Math.round(target.x), y: Math.round(target.y) };
}

function connectCdp(url) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    const pending = new Map();
    let requestId = 0;
    const timeout = setTimeout(() => reject(new Error(`Timed out connecting to ${url}`)), 5000);

    socket.addEventListener("open", () => {
      clearTimeout(timeout);
      resolve({
        send(method, params = {}) {
          return new Promise((resolveRequest, rejectRequest) => {
            const id = ++requestId;
            pending.set(id, { resolve: resolveRequest, reject: rejectRequest });
            socket.send(JSON.stringify({ id, method, params }));
          });
        },
        close() {
          socket.close();
        }
      });
    });
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data || "{}"));
      if (!message.id || !pending.has(message.id)) return;
      const request = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) request.reject(new Error(`${message.error.message || "CDP error"} (${message.error.code || ""})`));
      else request.resolve(message.result || {});
    });
    socket.addEventListener("error", () => reject(new Error(`CDP WebSocket error for ${url}`)));
  });
}

async function evaluate(cdp, expression, awaitPromise = false) {
  const response = await cdp.send("Runtime.evaluate", {
    expression,
    awaitPromise,
    returnByValue: true,
    userGesture: false
  });
  if (response.exceptionDetails) {
    throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text || "Runtime evaluation failed");
  }
  return response.result?.value;
}

function normalizeOriginPattern(value) {
  const raw = String(value || "").trim();
  if (!raw) throw new Error("Permission command requires --origin");
  const parsed = new URL(raw.replace(/\/\*$/, "/"));
  if (!/^https?:$/.test(parsed.protocol)) throw new Error("Permission origin must use http or https");
  return `${parsed.protocol}//${parsed.hostname}/*`;
}

function normalizeBackendUrl(value) {
  const parsed = new URL(String(value || "").trim());
  if (!/^https?:$/.test(parsed.protocol)) throw new Error("Backend URL must use http or https");
  return parsed.origin;
}

async function browserAccessToken(cdp) {
  const token = await evaluate(cdp, `(async () => {
    const sessionData = await chrome.storage.local.get('rolesift_auth_session');
    return sessionData?.rolesift_auth_session?.access_token || '';
  })()`, true);
  if (!token) throw new Error("RoleSift session is not authenticated");
  return token;
}

async function refreshBrowserSession(cdp, backend) {
  const session = await evaluate(cdp, `(async () => {
    const sessionData = await chrome.storage.local.get('rolesift_auth_session');
    const stored = sessionData?.rolesift_auth_session || {};
    return {
      refresh_token: stored.refresh_token || '',
      authSource: stored.authSource || ''
    };
  })()`, true);
  if (!session?.refresh_token) throw new Error("RoleSift refresh token is unavailable; log in again");
  const response = await fetch(backend + "/api/auth/refresh", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ refresh_token: session.refresh_token })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.access_token || !data?.refresh_token || !data?.user?.id) {
    throw new Error(`Session refresh failed (${response.status}): ${String(data?.message || data?.error_description || data?.error || "unknown error").slice(0, 200)}`);
  }
  await storeBrowserSession(cdp, data, session.authSource ? { authSource: session.authSource } : {});
  const claims = decodeJwtClaims(data.access_token);
  return {
    backend,
    userId: claims.sub || data.user.id,
    email: claims.email || data.user.email || "",
    issuerHost: (() => {
      try { return new URL(claims.iss || "").hostname; } catch { return ""; }
    })(),
    expiresAt: Number(data.expires_at || Math.floor(Date.now() / 1000) + Number(data.expires_in || 0))
  };
}

async function storeBrowserSession(cdp, session, metadata = {}) {
  await evaluate(cdp, `(async () => {
    const value = { ...${JSON.stringify(session)}, ...${JSON.stringify(metadata)} };
    if (!value.expires_at) value.expires_at = Math.floor(Date.now() / 1000) + Number(value.expires_in || 3600);
    await chrome.storage.local.set({ rolesift_auth_session: value });
    await chrome.storage.local.remove('role' + 'check_auth_session');
  })()`, true);
}

async function readSiteSession(cdp, site) {
  return evaluate(cdp, `(async () => {
    let tabs = await chrome.tabs.query({});
    let tab = tabs.find((item) => {
      try { return new URL(item.url || '').origin === ${JSON.stringify(site)}; } catch { return false; }
    });
    if (!tab?.id) tab = await chrome.tabs.create({ url: ${JSON.stringify(site + "/site/dashboard.html")}, active: false });
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      const current = await chrome.tabs.get(tab.id);
      if (current.status === 'complete') break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'MAIN',
      func: () => {
        try { return JSON.parse(localStorage.getItem('rolesift_supabase_session') || 'null'); } catch { return null; }
      }
    });
    return result?.result || null;
  })()`, true);
}

async function inspectSiteStorage(cdp, site) {
  return evaluate(cdp, `(async () => {
    let tabs = await chrome.tabs.query({});
    let tab = tabs.find((item) => {
      try { return new URL(item.url || '').origin === ${JSON.stringify(site)}; } catch { return false; }
    });
    if (!tab?.id) tab = await chrome.tabs.create({ url: ${JSON.stringify(site + "/site/dashboard.html")}, active: false });
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'MAIN',
      func: () => ({
        local: Object.keys(localStorage).sort().map((key) => {
          let shape = [];
          try {
            const parsed = JSON.parse(localStorage.getItem(key) || 'null');
            shape = parsed && typeof parsed === 'object' ? Object.keys(parsed).sort() : [];
          } catch {}
          return { key, shape };
        }),
        session: Object.keys(sessionStorage).sort().map((key) => ({ key }))
      })
    });
    return result?.result || { local: [], session: [] };
  })()`, true);
}

function decodeJwtClaims(token) {
  const payload = String(token || "").split(".")[1] || "";
  return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
}

function cleanUuidArg(value, label) {
  const text = String(value || "").trim().toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(text)) {
    throw new Error(`${label} must be a UUID`);
  }
  return text;
}

function summarizePrivateResultJson(value) {
  const root = value && typeof value === "object" ? value : {};
  const arrayCounts = {};
  const objectKeys = {};
  const scalarSignals = {};
  const strategicSamples = {};
  const eligibilitySamples = {};
  walk(root, "", 0);
  const selectedArrayCounts = Object.fromEntries(Object.entries(arrayCounts).filter(([currentPath]) =>
    /^(?:applicationStrategy|applicationStrategyPlan\.(?:steps|recruiter_questions)|cvPositioningBullets|positiveSignals|proStrategy\.(?:recruiterPriorities|rejectionReasons|shortlistReasons|tailoringPriorityHeatmap)|questionsToAsk|screeningRisks|structuredScanAnalysis\.strategic_insights\.(?:cv_emphasis|hidden_role_reality|positioning_priorities|recruiter_questions|screening_risks))$/.test(currentPath)
  ));
  const selectedObjectKeys = Object.fromEntries(Object.entries(objectKeys).filter(([currentPath]) =>
    /^(?:applicationStrategyPlan|plusAnalysis|proStrategy|proStrategy\.applicationStrategy|proStrategy\.finalDecision|structuredScanAnalysis|structuredScanAnalysis\.strategic_insights)$/.test(currentPath)
  ));
  return {
    top_level_keys: Object.keys(root).sort(),
    selected_object_keys: selectedObjectKeys,
    selected_array_counts: selectedArrayCounts,
    scalar_signals: scalarSignals,
    strategic_samples: strategicSamples,
    eligibility_samples: eligibilitySamples
  };

  function walk(node, currentPath, depth) {
    if (depth > 5 || node === null || node === undefined) return;
    if (Array.isArray(node)) {
      arrayCounts[currentPath || "$"] = node.length;
      if (/^(?:applicationStrategyPlan\.recruiter_questions|structuredScanAnalysis\.strategic_insights\.(?:screening_risks|cv_emphasis|hidden_role_reality|positioning_priorities|recruiter_questions))$/.test(currentPath)) {
        strategicSamples[currentPath] = node.slice(0, 3).map((item) => {
          if (typeof item === "string") return item.slice(0, 240);
          if (!item || typeof item !== "object") return String(item || "").slice(0, 120);
          return {
            insight: String(item.insight || item.question || item.summary || "").slice(0, 240),
            job_evidence_count: Array.isArray(item.job_evidence) ? item.job_evidence.length : 0,
            profile_evidence_count: Array.isArray(item.profile_evidence) ? item.profile_evidence.length : 0
          };
        });
      }
      if (/^structuredScanAnalysis\.(?:hard_blockers|soft_risks|uncertainty_flags)$/.test(currentPath)) {
        eligibilitySamples[currentPath] = node.slice(0, 5).map((item) =>
          typeof item === "string" ? item.slice(0, 320) : JSON.stringify(item || {}).slice(0, 320)
        );
      }
      node.slice(0, 5).forEach((item, index) => walk(item, `${currentPath}[${index}]`, depth + 1));
      return;
    }
    if (typeof node !== "object") {
      const key = currentPath.split(".").at(-1) || "";
      if (/^(?:score|fitScore|overallScore|riskScore|fit_score|overall_fit_score|overall_score|match_score|application_roi_score|recommended_action|recommendation|scanType|scan_type|pipelineVersion|pipeline_version|schema_version|application_roi|level)$/i.test(key)) {
        scalarSignals[currentPath] = typeof node === "string" ? node.slice(0, 240) : node;
      }
      if (/^(?:biggestBlocker|recommendedNextStep|summary)$/.test(currentPath)) {
        eligibilitySamples[currentPath] = String(node || "").slice(0, 500);
      }
      return;
    }
    const keys = Object.keys(node).sort();
    if (currentPath && depth <= 3) objectKeys[currentPath] = keys;
    keys.forEach((key) => walk(node[key], currentPath ? `${currentPath}.${key}` : key, depth + 1));
  }
}

async function fetchJson(url) {
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`Request failed (${response.status}) for ${url}`);
  return response.json();
}

function parseArgs(argv) {
  const args = { _: [], port: DEFAULT_PORT };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (!value.startsWith("--")) {
      args._.push(value);
      continue;
    }
    const key = value.slice(2).replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
    const next = argv[index + 1];
    if (next && !next.startsWith("--")) {
      args[key] = next;
      index += 1;
    } else {
      args[key] = true;
    }
  }
  args.port = Number(args.port || DEFAULT_PORT);
  return args;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
