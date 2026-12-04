// Qualification names alone do not establish achievement. Keep the status
// separate from name matching so extraction and scan matching use the same rule.
function qualificationStatus(text = "") {
  const value = String(text).replace(/[’]/g, "'");
  if (/\[(?:not attained|status unclear)\]/i.test(value)) return "not attained";
  if (/\[not current\]/i.test(value)) return "not current";
  if (/\[in progress\]/i.test(value)) return "in progress";
  if (/\[planned\]/i.test(value)) return "planned";
  if (/\b(?:expired|lapsed|revoked|suspended|no longer valid)\b/i.test(value)) return "not current";
  if (/\b(?:failed|did not pass|has not passed|have not passed|not yet passed|not passed|not (?:yet )?(?:awarded|earned|completed|certified)|never (?:held|earned|completed)|(?:do|does) not (?:hold|have)|without (?:a |the )?(?:certificate|certification|licen[cs]e))\b/i.test(value)) return "not attained";
  if (/\b(?:studying (?:towards|toward|for)|working (?:towards|toward)|in progress|awaiting (?:results|assessment|examination|certification)|exam pending|pending (?:assessment|results|examination|certification))\b/i.test(value)) return "in progress";
  if (/\b(?:plan(?:s|ning)? to|intend(?:s|ing)? to|hope(?:s)? to|interested in|considering|aim(?:s|ing)? to)\b/i.test(value)) return "planned";
  return "";
}

function qualificationContexts(name, sourceText, supports) {
  const clauses = String(sourceText).split(/;\s*|(?<=[.!?])\s+|\n+/).map(x => x.trim()).filter(Boolean);
  return clauses.flatMap((clause, index) => {
    if (!supports(name, clause)) return [];
    // An immediately following exam-status clause can refer to this credential.
    const next = clauses[index + 1] || "";
    const continuation = /^(?:(?:I |he |she |they )?(?:has|have|had) not passed|(?:the |its |my )?(?:exam(?:ination)?|result|award)\b|not yet (?:passed|awarded|completed))/i.test(next) ? next : "";
    const lower = clause.toLowerCase(), at = lower.indexOf(name.toLowerCase());
    let local = clause;
    if (at >= 0) {
      const before = clause.slice(0, at).split(/\b(?:and|but)\b|,/i).at(-1);
      const after = clause.slice(at + name.length).split(/\b(?:and|but)\b|,/i)[0];
      local = `${before} ${name} ${after}`;
    }
    const status = qualificationStatus(`${local}; ${continuation}`);
    if (status) return [status];
    // Explicit local achievement takes precedence over another credential's
    // status in a conjunction. Otherwise shared status stays conservative.
    if (/\b(?:passed|earned|awarded|achieved|completed|holds?|certified)\b/i.test(local)) return [""];
    return [qualificationStatus(`${clause}; ${continuation}`)];
  });
}

// UK honours classifications are ordered qualification facts, not decimal
// quantities. Unknown or predicted grades must not satisfy an achieved minimum.
function degreeClassificationRank(text = "", { required = false } = {}) {
  const value = String(text);
  if (!required && /\b(?:predicted|expected|target|aiming|hoping|on track)\b/i.test(value)) return 0;
  const ranks = [];
  if (/\b(?:first[- ]class|1st[- ]class)\b/i.test(value)) ranks.push(4);
  if (/\b2\s*[:.]\s*1\b|\bupper[- ]second(?:[- ]class)?\b/i.test(value)) ranks.push(3);
  if (/\b2\s*[:.]\s*2\b|\blower[- ]second(?:[- ]class)?\b/i.test(value)) ranks.push(2);
  if (/\b(?:third[- ]class|3rd[- ]class)\b/i.test(value)) ranks.push(1);
  if (!ranks.length) return 0;
  // Multiple grades in a candidate sentence may refer to different awards.
  // Do not choose the favourable grade without a source-scoped association.
  if (!required && new Set(ranks).size > 1) return 0;
  return Math.min(...ranks);
}

module.exports = { qualificationStatus, qualificationContexts, degreeClassificationRank };
