(function () {
  const params = new URLSearchParams(window.location.search);
  const reason = params.get("reason");
  const privateTarget = document.getElementById("privateBetaMessage");
  const inviteTarget = document.getElementById("inviteAccessMessage");

  if (privateTarget && reason === "expired") {
    privateTarget.querySelector("h1").textContent = "Your invite access has expired.";
    privateTarget.querySelector("p").textContent = "Request a fresh access code through Contact/Support if you were expecting continued access.";
  }

  if (!inviteTarget) return;
  if (reason === "expired") {
    inviteTarget.querySelector("h1").textContent = "Your invite access has expired.";
    inviteTarget.querySelector("p").textContent = "Apply a fresh access code or request access through Contact/Support if you were expecting continued access.";
  } else if (["service_unavailable", "table_missing", "unavailable"].includes(reason)) {
    inviteTarget.querySelector("h1").textContent = "Invite access could not be verified.";
    inviteTarget.querySelector("p").textContent = "Try again shortly, or contact support if this keeps happening.";
  }
})();
