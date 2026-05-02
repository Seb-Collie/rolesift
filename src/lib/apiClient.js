(function () {
  const root = typeof window !== "undefined" ? window : self;
  async function analyzeJob(job, profile, scanType, accessToken = "") {
    const backendUrl = String(profile.backendUrl || "").replace(/\/$/, "");
    if (!backendUrl) {
      return root.RoleCheckShared.createMockAnalysis(job, profile, scanType);
    }

    const payload = buildAnalysisPayload(job, profile, scanType);
    const response = await fetch(`${backendUrl}/api/analyze-job`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken ? { "Authorization": `Bearer ${accessToken}` } : {})
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      throw new Error(`Analysis API failed with ${response.status}`);
    }

    const data = await response.json();
    return data.result || data;
  }

  function buildAnalysisPayload(job = {}, profile = {}, scanType = "full") {
    const jobDescription = root.RoleCheckShared.cleanText(job.description || job.rawText || [
      job.title,
      job.company,
      job.location,
      job.salaryRange,
      job.contractType,
      job.remoteSignal,
      Array.isArray(job.requiredSkills) ? job.requiredSkills.join(", ") : "",
      Array.isArray(job.benefits) ? job.benefits.join(", ") : ""
    ].filter(Boolean).join("\n"));
    const shouldSendCv = ["full", "deep"].includes(scanType);

    return {
      jobDescription,
      cvText: shouldSendCv ? root.RoleCheckShared.cleanText(profile.cvText || "") : "",
      scanType,
      jobMetadata: {
        title: root.RoleCheckShared.cleanText(job.title || ""),
        company: root.RoleCheckShared.cleanText(job.company || ""),
        location: root.RoleCheckShared.cleanText(job.location || ""),
        salaryRange: root.RoleCheckShared.cleanText(job.salaryRange || ""),
        contractType: root.RoleCheckShared.cleanText(job.contractType || ""),
        remoteSignal: root.RoleCheckShared.cleanText(job.remoteSignal || ""),
        sourceUrl: root.RoleCheckShared.cleanText(job.sourceUrl || job.applicationUrl || "")
      },
      preferences: {
        targetSalary: root.RoleCheckShared.cleanText(profile.targetSalary || ""),
        salaryCurrency: root.RoleCheckShared.cleanText(profile.salaryCurrency || "GBP"),
        location: root.RoleCheckShared.cleanText(profile.location || ""),
        maxCommuteMinutes: Number(profile.maxCommuteMinutes || 0),
        remotePreference: root.RoleCheckShared.cleanText(profile.remotePreference || ""),
        preferredContractType: root.RoleCheckShared.cleanText(profile.preferredContractType || ""),
        currentSeniority: root.RoleCheckShared.cleanText(profile.currentSeniority || ""),
        skills: Array.isArray(profile.skills) ? profile.skills.map(root.RoleCheckShared.cleanText).filter(Boolean) : [],
        dealbreakers: Array.isArray(profile.dealbreakers) ? profile.dealbreakers.map(root.RoleCheckShared.cleanText).filter(Boolean) : [],
        careerGoals: root.RoleCheckShared.cleanText(profile.careerGoals || "")
      }
    };
  }

  root.RoleCheckApiClient = { analyzeJob, buildAnalysisPayload };
})();
