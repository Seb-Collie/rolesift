(function () {
  const DEV_SESSION_KEY = "rolecheck_dev_session";

  document.addEventListener("DOMContentLoaded", async () => {
    if (!document.body?.hasAttribute("data-auth-required")) return;
    if (hasDeveloperSession()) {
      document.body.classList.add("auth-ready", "developer-auth-ready");
      return;
    }

    if (!window.RoleCheckAuth) return;

    const loginPath = document.body.dataset.loginPath || "login.html";
    const user = await window.RoleCheckAuth.requireAuth(loginPath);
    if (user) document.body.classList.add("auth-ready");
  });

  function hasDeveloperSession() {
    try {
      const session = JSON.parse(localStorage.getItem(DEV_SESSION_KEY) || "null");
      return session?.role === "developer";
    } catch {
      return false;
    }
  }
})();
