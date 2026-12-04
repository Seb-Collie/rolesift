const SCAN_ANALYSIS_PIPELINE_VERSION = "rolesift_scan_pipeline_v19";

const MAX_PROMPT_JOB_DESCRIPTION_CHARS = Object.freeze({
  quick: 8_000,
  full: 16_000,
  deep: 22_000
});

const OMISSION_MARKER = "[RoleSift note: lower-priority listing text omitted for this scan tier.]";
const BLOCK_CHARS = 900;

const CATEGORY_PRIORITY = Object.freeze({
  critical: 5,
  requirements: 4,
  responsibilities: 3,
  facts: 2,
  general: 1
});

const CATEGORY_PATTERNS = Object.freeze({
  critical: /\b(?:right to work|work authori[sz]ation|work permit|visa|sponsor(?:ship|ed|ing)?|security clearance|background check|mandatory (?:licen[cs]e|certification|language)|relocat(?:e|ion)|must be based|location requirement|start date|application deadline)\b/i,
  requirements: /\b(?:requirements?|qualifications?|essential criteria|person specification|must[- ]have|required|you(?:'|’)?ll need|what you(?:'|’)?ll bring|experience required|skills required|candidate profile)\b/i,
  responsibilities: /\b(?:responsibilit(?:y|ies)|duties|day[- ]to[- ]day|accountabilit(?:y|ies)|what you(?:'|’)?ll do|about the role|role overview|key activities|the role)\b/i,
  facts: /\b(?:salary|compensation|contract|working pattern|working hours|hybrid|remote|onsite|benefits|application process|interview process)\b/i
});

function budgetJobDescriptionForPrompt(value, scanType = "full") {
  const text = cleanPromptText(value);
  const normalizedScanType = normalizeBudgetScanType(scanType);
  const maxChars = MAX_PROMPT_JOB_DESCRIPTION_CHARS[normalizedScanType];
  if (!text || text.length <= maxChars) return text;

  const blocks = promptBlocks(text);
  if (!blocks.length) return text.slice(0, maxChars).trim();

  const selected = new Set();
  const tryAdd = (index) => {
    if (!Number.isInteger(index) || index < 0 || index >= blocks.length || selected.has(index)) return false;
    const candidate = new Set(selected);
    candidate.add(index);
    if (renderSelectedBlocks(blocks, candidate).length > maxChars) return false;
    selected.add(index);
    return true;
  };

  tryAdd(0);
  for (const category of ["critical", "requirements", "responsibilities", "facts"]) {
    tryAdd(blocks.findIndex((block) => block.category === category));
  }
  tryAdd(blocks.length - 1);

  for (const category of ["critical", "requirements", "responsibilities", "facts", "general"]) {
    for (let index = 0; index < blocks.length; index += 1) {
      if (blocks[index].category === category) tryAdd(index);
    }
  }

  const rendered = renderSelectedBlocks(blocks, selected);
  return rendered.length <= maxChars ? rendered : rendered.slice(0, maxChars).trim();
}

function promptBlocks(text) {
  const blocks = [];
  let inheritedCategory = "general";
  const lines = String(text || "").split("\n");

  for (const rawLine of lines) {
    const line = cleanInlineText(rawLine);
    if (!line) continue;
    const directCategory = classifyPromptBlock(line);
    if (looksLikeSectionHeading(line)) {
      inheritedCategory = directCategory === "general" ? "general" : directCategory;
    }
    for (const part of splitPromptBlock(line, BLOCK_CHARS)) {
      const partCategory = classifyPromptBlock(part);
      const category = higherPriorityCategory(partCategory, inheritedCategory);
      blocks.push({ text: part, category });
    }
  }
  return blocks;
}

function splitPromptBlock(text, maxChars) {
  const clean = cleanInlineText(text);
  if (clean.length <= maxChars) return [clean];
  const sentences = clean.split(/(?<=[.!?;:])\s+(?=[A-Z0-9•*-])/u).filter(Boolean);
  const parts = [];
  let current = "";
  for (const sentence of sentences.length > 1 ? sentences : [clean]) {
    if (sentence.length > maxChars) {
      if (current) {
        parts.push(current);
        current = "";
      }
      for (let offset = 0; offset < sentence.length; offset += maxChars) {
        parts.push(sentence.slice(offset, offset + maxChars).trim());
      }
      continue;
    }
    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length > maxChars) {
      parts.push(current);
      current = sentence;
    } else {
      current = candidate;
    }
  }
  if (current) parts.push(current);
  return parts.filter(Boolean);
}

function renderSelectedBlocks(blocks, selected) {
  const indexes = Array.from(selected).sort((a, b) => a - b);
  const parts = [];
  let previous = -1;
  for (const index of indexes) {
    if (previous >= 0 && index > previous + 1) parts.push(OMISSION_MARKER);
    parts.push(blocks[index].text);
    previous = index;
  }
  return parts.join("\n\n").trim();
}

function classifyPromptBlock(text) {
  let best = "general";
  for (const category of ["critical", "requirements", "responsibilities", "facts"]) {
    if (CATEGORY_PATTERNS[category].test(text) && CATEGORY_PRIORITY[category] > CATEGORY_PRIORITY[best]) {
      best = category;
    }
  }
  return best;
}

function higherPriorityCategory(left, right) {
  return CATEGORY_PRIORITY[left] >= CATEGORY_PRIORITY[right] ? left : right;
}

function looksLikeSectionHeading(text) {
  const clean = cleanInlineText(text);
  if (!clean || clean.length > 120) return false;
  if (Object.values(CATEGORY_PATTERNS).some((pattern) => pattern.test(clean))) return true;
  return /:$/.test(clean) || (/^[A-Z0-9 &/+-]+$/.test(clean) && clean.length >= 4);
}

function normalizeBudgetScanType(scanType) {
  const clean = String(scanType || "full").trim().toLowerCase();
  if (clean === "quick") return "quick";
  if (clean === "deep") return "deep";
  return "full";
}

function cleanPromptText(value) {
  return String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function cleanInlineText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

module.exports = {
  MAX_PROMPT_JOB_DESCRIPTION_CHARS,
  OMISSION_MARKER,
  SCAN_ANALYSIS_PIPELINE_VERSION,
  budgetJobDescriptionForPrompt
};
