/* His prayer list, as he says it (Dec 12, Dec 30): who, and why. Talk and the dump read it the same way. */
const norm = (t: string) => t.replace(/[‘’‛]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();

/** "Pray for X", "prayer request: X", "add X to my prayer list" → the prayer, and any specifics after a colon or dash. */
export function prayerOf(said: string): { text: string; notes?: string } | null {
  const t = norm(said).replace(/[.!]+$/, "");
  const m =
    /^(?:please\s+)?(?:add\s+(?:a\s+)?)?prayer(?:\s+request(?:\s+for)?\s*[:\-–—]?|\s+for|\s*[:\-–—])\s*(.+)$/i.exec(t) ?? // not "prayer meeting Thursday"
    /^(?:i\s+(?:need|want|have|got)\s+to\s+|(?:please\s+)?remember\s+to\s+|remind\s+me\s+to\s+|let'?s\s+|please\s+)?pray\s+(?:for|about|over)\s+(.+)$/i.exec(t) ??
    /^(?:add|put)\s+(.+?)\s+(?:to|on)\s+(?:my|the|our)\s+prayer\s+list$/i.exec(t) ??
    /^(?:add|put)\s+(?:to|on)\s+(?:my|the|our)\s+prayer\s+list\s*[:,]?\s+(.+)$/i.exec(t) ??
    /^(.+?)\s+(?:goes\s+)?on\s+(?:my|the)\s+prayer\s+list$/i.exec(t);
  const why = m ? null : /^(?:add|put)\s+(.+?)\s+(?:to|on)\s+(?:my|the|our)\s+prayer\s+list\s*[,.]?\s+(.+)$/i.exec(t); // "add Dave to my prayer list, he lost his job"
  if (why) { const n = why[2].replace(/^(?:because|cuz|since)\s+/i, "").trim(); return { text: why[1].trim(), notes: n.charAt(0).toUpperCase() + n.slice(1) }; }
  if (!m) return null;
  const all = m[1].trim();
  // Who, then why: "Thomas, he's having surgery Thursday" is Thomas, and that goes in his notes (Dec 30: it was all the name).
  const cut = /\s*(?::|—|–|\s-\s|\.\s+)\s*|,?\s+(?:because|cuz|'?cause|since)\s+|,?\s+(?=(?:he|she|they|it|there)(?:'s|'re|'ve|'ll|\s+(?:is|are|was|were|has|have|had|just|needs?|got|gets?|lost|starts?|goes|will|wants?|broke|hurt|fell|found|can't|isn't|hasn't|passed)\b)|(?:his|her|their)\s+(?:[\w']+\s+){1,3}?(?:is|are|was|were|has|had|got|died|starts?|comes?|[a-z]{2,}ed)\b)/i.exec(all);
  const text = (cut ? all.slice(0, cut.index) : all).replace(/(?:[,;]|\s+(?:and|but))+$/i, "").trim();
  const notes = cut ? all.slice(cut.index + cut[0].length).trim() : "";
  if (!text) return null;
  return notes ? { text, notes: notes.charAt(0).toUpperCase() + notes.slice(1) } : { text };
}
