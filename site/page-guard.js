(function () {
  const DEV_SESSION_KEY = "rolesift_dev_session";

  document.addEventListener("DOMContentLoaded", async () => {
    if (!document.body?.hasAttribute("data-auth-required")) return;
    if (hasDeveloperSession()) {
      document.body.classList.add("auth-ready", "developer-auth-ready");
      return;
    }

    if (!window.RoleSiftAuth) return;

    const loginPath = document.body.dataset.loginPath || "login.html";
    const user = await window.RoleSiftAuth.requireAuth(loginPath);
    if (!user) return;

    const accessState = await privateBetaState();
    if (accessState?.blocked && !isInviteAccessPage()) {
      window.location.href = `invite-access.html?reason=${encodeURIComponent(accessState.reason || "not_approved")}`;
      return;
    }

    document.body.classList.add("auth-ready");
  });

  function hasDeveloperSession() {
    try {
      const session = JSON.parse(localStorage.getItem(DEV_SESSION_KEY) || "null");
      return session?.role === "developer";
    } catch {
      return false;
    }
  }

  async function privateBetaState() {
    try {
      const token = await window.RoleSiftAuth.getAccessToken();
      if (!token) return { blocked: true, reason: "service_unavailable" };
      const response = await fetch("/api/account-status", {
        headers: {
          "Accept": "application/json",
          "Authorization": `Bearer ${token}`
        }
      });
      const account = await response.json().catch(() => null);
      if (!account?.ok) return { blocked: true, reason: "service_unavailable" };
      if (account.private_beta_blocked) {
        return {
          blocked: true,
          reason: account.private_beta_status || "not_approved"
        };
      }
    } catch {
      return { blocked: true, reason: "service_unavailable" };
    }
    return { blocked: false };
  }

  function isInviteAccessPage() {
    return /(?:^|\/)(?:invite-access|private-beta)\.html$/i.test(window.location.pathname || "");
  }
})();
