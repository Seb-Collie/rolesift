(function () {
  const root = typeof window !== "undefined" ? window : self;
  async function analyzeJob(job, profile, scanType) {
    const backendUrl = String(profile.backendUrl || "").replace(/\/$/, "");
    if (!backendUrl) {
      return root.RoleCheckShared.createMockAnalysis(job, profile, scanType);
    }

    const response = await fetch(`${backendUrl}/api/analyze-job`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ job, profile, scanType })
    });

    if (!response.ok) {
      throw new Error(`Analysis API failed with ${response.status}`);
    }

    return response.json();
  }

  root.RoleCheckApiClient = { analyzeJob };
})();
