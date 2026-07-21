(function () {
  const form = document.getElementById("betaFeedbackForm");
  const status = document.getElementById("betaFeedbackStatus");
  const button = document.getElementById("betaFeedbackSubmit");
  const successActions = document.getElementById("betaFeedbackSuccessActions");
  if (!form || !status || !button || !successActions) return;

  dispatchFeedbackEvent("beta_feedback_opened", {});

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!window.RoleSiftAuth) {
      setStatus("Log in before submitting feedback.", true);
      return;
    }
    const token = await window.RoleSiftAuth.getAccessToken();
    if (!token) {
      setStatus("Log in before submitting feedback.", true);
      return;
    }

    button.disabled = true;
    button.textContent = "Submitting feedback...";
    setStatus("Submitting feedback...", false);

    const formData = new FormData(form);
    const payload = {
      overall_usefulness: Number(formData.get("overall_usefulness")),
      trust_score: Number(formData.get("trust_score")),
      likelihood_to_use_again: Number(formData.get("likelihood_to_use_again")),
      changed_application_decision: String(formData.get("changed_application_decision") || ""),
      most_useful_part: String(formData.get("most_useful_part") || ""),
      confusing_or_wrong: String(formData.get("confusing_or_wrong") || ""),
      parts_used: formData.getAll("parts_used").map(String),
      willingness_to_pay: String(formData.get("willingness_to_pay") || ""),
      worth_paying_for: String(formData.get("worth_paying_for") || ""),
      additional_comments: String(formData.get("additional_comments") || "")
    };

    try {
      const response = await fetch("/api/beta-feedback", {
        method: "POST",
        headers: {
          "Accept": "application/json",
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) throw new Error(data.message || "Could not submit feedback.");
      form.hidden = true;
      successActions.hidden = false;
      setStatus("Thanks — your feedback was submitted.", false, true);
      dispatchFeedbackEvent("beta_feedback_submitted", {
        partsUsed: payload.parts_used,
        changedApplicationDecision: payload.changed_application_decision,
        willingnessToPay: payload.willingness_to_pay || "not_answered"
      });
    } catch (error) {
      button.disabled = false;
      button.textContent = "Submit feedback";
      setStatus(error.message || "Could not submit feedback.", true);
    }
  });

  function setStatus(message, isError, isSuccess) {
    status.textContent = message;
    status.classList.toggle("error", Boolean(isError));
    status.classList.toggle("success", Boolean(isSuccess));
  }

  function dispatchFeedbackEvent(name, detail) {
    window.dispatchEvent(new CustomEvent("rolesift:analytics", { detail: { event: name, ...detail } }));
  }
})();
