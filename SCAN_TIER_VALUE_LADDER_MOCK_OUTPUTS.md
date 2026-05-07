# Scan Tier Value Ladder Mock Outputs

These examples use the same mock role/profile so Starter, Plus, and Pro can be compared without spending OpenAI credits.

## Shared Example

Role: Graduate Sales Development Representative  
Profile: final-year business student with retail/customer-facing experience, society leadership, Excel, and no visible CRM/Salesforce evidence.

## Starter / Level 1 / Quick Fit Check

```json
{
  "scanType": "quick",
  "starterDecisionLabel": "High Potential",
  "overallScore": 82,
  "summary": "This role looks worth a closer look because it appears to reward client communication, resilience, and commercial curiosity, which line up with the profile's customer-facing evidence. The main uncertainty is whether the CV shows enough direct sales-process or CRM readiness for an SDR screen.",
  "topReasons": [
    "The role asks for client communication and resilience, which align with customer-facing experience.",
    "The role appears graduate-friendly and commercially focused."
  ],
  "biggestBlocker": "Limited visible CRM experience.",
  "briefTailoringPlan": [
    "Lead with customer-facing experience and examples of handling objections or difficult conversations.",
    "Make any CRM, pipeline, outreach, or target-tracking exposure visible if accurate.",
    "Use one measurable example of communication, sales, or stakeholder follow-up."
  ],
  "recommendedNextStep": "Apply, but tailor around client-facing evidence.",
  "estimatedTimeSaved": { "range": "25-45 mins if skipped" },
  "lockedPreviews": [
    { "title": "Recruiter Red Flags", "teaser": "Plus can show what a recruiter may question." },
    { "title": "Application ROI", "teaser": "Plus can estimate whether the effort is likely worth it." }
  ]
}
```

## Plus / Level 2 / Fit + Risk Analysis

```json
{
  "scanType": "full",
  "plusAnalysis": {
    "recruiterRedFlags": [
      "Limited CRM/Salesforce evidence.",
      "Sales motivation needs to be shown through proof, not enthusiasm."
    ],
    "biggestRejectionRisk": {
      "risk": "Limited direct sales evidence",
      "reasoning": "The role appears outbound and target-led, while the profile mainly shows retail/customer-facing evidence.",
      "severity": "medium"
    },
    "effortRecommendation": {
      "level": "Medium",
      "recommended_time_investment": "25-40 minutes",
      "reasoning": "The fit is plausible, but the CV needs focused commercial evidence."
    },
    "applicationRoi": {
      "score": 7,
      "reasoning": "Good graduate relevance and manageable effort, with one clear gap to address."
    },
    "roleStyleMatch": {
      "tags": ["KPI-heavy", "client-facing", "structured"],
      "summary": "The role appears target-led and communication-heavy."
    },
    "whatToEmphasise": [
      { "point": "Client-facing experience", "reason": "The role rewards stakeholder communication and resilience." },
      { "point": "Society leadership", "reason": "Useful as evidence of ownership and outreach if framed commercially." }
    ]
  }
}
```

## Pro / Level 3 / Full Application Strategy

```json
{
  "scanType": "deep",
  "proStrategy": {
    "hiddenRoleReality": "The role likely involves repeated outreach, rejection handling, CRM discipline, and hitting activity targets.",
    "recruiterPriorities": [
      "Can this candidate handle outbound sales activity?",
      "Can they communicate clearly with prospects?",
      "Will they learn CRM and sales process quickly?"
    ],
    "shortlistReasons": [
      "Customer-facing experience supports communication and resilience.",
      "Graduate-friendly role lowers seniority risk."
    ],
    "rejectionReasons": [
      "No visible CRM/Salesforce evidence.",
      "Direct outbound sales proof is limited."
    ],
    "tailoringPriorityHeatmap": [
      { "area": "Customer-facing outcomes", "priority": "Critical", "reason": "This is the strongest transferable evidence." },
      { "area": "CRM/process evidence", "priority": "Important", "reason": "The role likely screens for sales-process readiness." }
    ],
    "mostImportantMissingCvLine": "Add one line proving sales/process discipline if accurate, such as tracked outreach, CRM, targets, or conversion outcomes.",
    "applicationStrategy": {
      "positioningAngle": "Position as a commercially curious graduate with proven customer communication and fast process learning.",
      "cvBulletIdeas": [
        "Handled customer objections and resolved issues in a high-volume environment.",
        "Led society outreach or sponsorship activity with measurable engagement.",
        "Used Excel/reporting to track activity or outcomes."
      ],
      "linkedinMessageAngle": "Ask whether retail/customer-facing experience is considered relevant for graduate SDR applicants."
    },
    "finalDecision": {
      "decision": "Apply With Tailoring",
      "confidence": "Medium",
      "reasoning": "The opportunity is plausible, but CRM/sales-process evidence should be strengthened before applying."
    }
  }
}
```

Starter must stay materially shorter than Plus and Pro. Plus/Pro fields must not appear in Starter results except as locked teaser cards.
