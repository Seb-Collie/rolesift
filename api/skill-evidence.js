'use strict';

// Narrow mappings for general capabilities. Named tools, credentials, languages,
// seniority and duration requirements continue through their stricter checks.
function genericSkillLabel(requirement) {
  return String(requirement || '').toLowerCase().trim()
    .replace(/^(?:essential|required|mandatory|minimum)(?:\s+(?:skills|criteria|requirements))?\s*:\s*/, '')
    .replace(/\s+(?:is|are)\s+(?:required|essential|mandatory|desirable|preferred|optional)\.?$/, '')
    .replace(/^(?:evidence of|experience (?:in|of)|experience|ability to|producing)\s+/, '')
    .replace(/^(?:producing\s+)?(?:clear|strong|good|excellent|effective|demonstrable|proven)\s+/, '')
    .replace(/\s+(?:skills?|experience|proficiency)\.?$/, '').replace(/[.;]$/, '').trim();
}

function isGenericSkillRequirement(requirement) {
  const label = genericSkillLabel(requirement);
  return ['written communication', 'written documentation', 'report writing', 'communication', 'customer communication', 'analytical communication', 'analytical problem solving', 'qualitative research', 'research', 'scheduling', 'coordinating a project', 'project coordination'].includes(label) ||
    /^spreadsheets?(?: use)?$/.test(label) || /^(?:coding|programming)(?: experience)? in any language$/.test(label);
}

function genericSkillEvidenceMatch(requirement, evidence) {
  const label = genericSkillLabel(requirement);
  const text = String(evidence || '');
  const written = /\b(?:wrote|written|drafted|authored|documented|prepared)\b[^.;]{0,100}\b(?:emails?|reports?|documentation|briefing notes|research summaries|social media posts|instructions|process(?:es)?)\b/i.test(text) ||
    /\b(?:coordinated|managed|handled)\b[^.;]{0,100}\bemails?\b/i.test(text);
  const customer = /\b(?:responded|responding|answered|handled|communicated|liaised|explained)\b[^.;]{0,90}\b(?:customers?|clients?|suppliers?|stakeholders?|users?|students?)\b/i.test(text);
  const communication = written || customer || /\b(?:presented|explained|communicated)\b[^.;]{0,90}\b(?:findings|trends|results|insights|research|recommendations)\b/i.test(text);
  const analytical = /\b(?:analysed|analyzed|categorised|categorized|investigated|diagnosed)\b[^.;]{0,100}\b(?:data|feedback|surveys?|responses|measurements|problems?|defects|trends|patterns)\b/i.test(text);
  if (/^spreadsheets?(?: use)?$/.test(label)) return /\b(?:excel|google sheets|libreoffice calc|spreadsheets?)\b/i.test(text);
  if (['written communication', 'written documentation', 'report writing'].includes(label)) return written;
  if (label === 'communication') return communication;
  if (label === 'customer communication') return customer;
  if (label === 'analytical communication') return analytical && communication;
  if (label === 'qualitative research') return /\b(?:conducted|carried out)\b[^.;]{0,80}\binterviews\b/i.test(text) && /\b(?:coded|analysed|analyzed)\b[^.;]{0,80}\b(?:responses|interviews|themes|transcripts)\b/i.test(text);
  if (label === 'analytical problem solving') return analytical && /\b(?:identified|resolved|diagnosed|solved)\b[^.;]{0,90}\b(?:defects?|problems?|patterns?|issues?|causes?)\b/i.test(text);
  if (/^(?:coding|programming)(?: experience)? in any language$/.test(label)) return /\b(?:wrote|coded|built|developed|programmed)\b[^.;]{0,90}\b(?:python|javascript|typescript|java|ruby|rust|c\+\+|c#|[rc])\b[^.;]{0,70}\b(?:scripts?|programs?|code|applications?|projects?)\b/i.test(text);
  if (/^(?:coordinating a project|project coordination)$/.test(label)) return /\b(?:coordinated|organised|organized|managed)\b[^.;]{0,90}\b(?:projects?|events?)\b/i.test(text);
  return false;
}

module.exports = { genericSkillEvidenceMatch, isGenericSkillRequirement };
