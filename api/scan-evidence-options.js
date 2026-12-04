'use strict';

// Exact, bounded source choices for model-selected advice. These are excerpts,
// not generated summaries or inferred skills. Long sources retain distributed
// coverage instead of filling the schema with their first paragraphs only.
function sourceExcerptOptions(sources, limit = 96) {
  const candidates = [];
  const add = value => {
    const text = String(value || '').trim();
    if (/^(?:about the role|role context|responsibilities|benefits|minimum qualifications|essential requirements|desirable(?: skills)?|preferred(?: skills)?|requirements|qualifications)[:.]?$/i.test(text)) return;
    if (text.length >= 4 && text.length <= 160 && !/[«»\r\n]/.test(text)) candidates.push(text);
  };
  for (const source of sources) {
    for (const sentence of String(source || '').split(/(?<=[.!?])\s+|[\r\n;]+/)) {
      add(sentence);
      // Do not split noun pairs such as "customer and operational decisions".
      const clauses = sentence.split(/,\s+|\s+(?:and|but)\s+(?=(?:a |an |no |not |cannot |must |can |will |[A-Z]))/);
      for (const clause of clauses) add(clause);
      if (sentence.length > 160 && !clauses.some(clause => clause.trim().length >= 4 && clause.trim().length <= 160)) {
        let start = 0;
        while (start < sentence.length) {
          let end = Math.min(start + 160, sentence.length);
          if (end < sentence.length && /\S/.test(sentence[end])) {
            const boundary = sentence.lastIndexOf(' ', end);
            if (boundary <= start) { start = sentence.indexOf(' ', end); if (start < 0) break; continue; }
            end = boundary;
          }
          add(sentence.slice(start, end));
          start = end;
          while (/\s/.test(sentence[start] || '') && start < sentence.length) start++;
        }
      }
    }
  }
  const unique = [...new Set(candidates)];
  if (unique.length <= limit) return unique;
  return Array.from({ length: limit }, (_, index) => unique[Math.floor(index * (unique.length - 1) / (limit - 1))]);
}

module.exports = { sourceExcerptOptions };
