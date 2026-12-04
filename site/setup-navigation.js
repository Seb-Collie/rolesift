(function (root) {
  function navigateToInvalidStep(state, failingStep, renderStep, showError, validation = {}) {
    state.step = failingStep;
    renderStep(state);
    showError(failingStep, validation.message, validation.control);
    return false;
  }

  function focusActiveStep(panel) {
    if (!panel || panel.hidden) return null;
    const control = panel.querySelector("input:not([type='hidden']):not([disabled]), textarea:not([disabled]), select:not([disabled])");
    const fallback = panel.querySelector(".setup-step-title, [role='alert'], [role='status'], a[href], button:not([disabled])");
    const target = control || fallback;
    if (!target) return null;
    if (!control && !target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
    return target;
  }

  const api = Object.freeze({ navigateToInvalidStep, focusActiveStep });
  root.RoleSiftSetupNavigation = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
