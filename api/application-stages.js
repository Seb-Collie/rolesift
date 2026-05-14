const APPLICATION_STAGES = [
  { value: "applied", label: "Applied", tone: "blue" },
  { value: "online_tests", label: "Online Tests", tone: "amber" },
  { value: "assessment_centre", label: "Assessment Centre", tone: "purple" },
  { value: "interview_1", label: "1st Interview", tone: "indigo" },
  { value: "interview_2", label: "2nd Interview", tone: "indigo" },
  { value: "interview_3", label: "3rd Interview", tone: "indigo" },
  { value: "interview_4", label: "4th Interview", tone: "indigo" },
  { value: "offer", label: "Offer", tone: "green" },
  { value: "rejected", label: "Rejected", tone: "red" },
  { value: "withdrawn", label: "Withdrawn", tone: "slate" }
];

const APPLICATION_STAGE_VALUES = new Set(APPLICATION_STAGES.map((stage) => stage.value));
const APPLICATION_STATUS_VALUES = new Set(["active", "successful", "rejected", "withdrawn", "archived"]);

function normalizeApplicationStage(value) {
  const stage = String(value || "").trim().toLowerCase();
  return APPLICATION_STAGE_VALUES.has(stage) ? stage : "";
}

function getApplicationStageLabel(value) {
  const stage = APPLICATION_STAGES.find((item) => item.value === normalizeApplicationStage(value));
  return stage?.label || "Applied";
}

function getApplicationStageTone(value) {
  const stage = APPLICATION_STAGES.find((item) => item.value === normalizeApplicationStage(value));
  return stage?.tone || "blue";
}

function getApplicationStatusFromStage(value) {
  const stage = normalizeApplicationStage(value);
  if (stage === "offer") return "successful";
  if (stage === "rejected") return "rejected";
  if (stage === "withdrawn") return "withdrawn";
  return "active";
}

function normalizeApplicationStatus(value) {
  const status = String(value || "").trim().toLowerCase();
  return APPLICATION_STATUS_VALUES.has(status) ? status : "";
}

module.exports = {
  APPLICATION_STAGES,
  APPLICATION_STAGE_VALUES,
  APPLICATION_STATUS_VALUES,
  getApplicationStageLabel,
  getApplicationStageTone,
  getApplicationStatusFromStage,
  normalizeApplicationStage,
  normalizeApplicationStatus
};
