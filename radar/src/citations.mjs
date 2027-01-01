// Only public bibliographic fields travel to Word. Never attach local notes,
// abstracts, AI text, cookies, host names or paths.
const clean = (s) =>
  String(s ?? "")
    .replace(/[\u0000-\u001f\u007f\s]+/gu, " ")
    .trim();
const sentence = (s) => (s && !/[.!?。！？]$/u.test(s) ? s + "." : s);

// Stable identifier for a Word document variable, built from an accession,
// independent of sorting, browser, and the user's library.
function paperId(value) {
  let a = 0x811c9dc5,
    b = 0x9e3779b9;
  for (const c of value) {
    a = Math.imul(a ^ c.codePointAt(0), 16777619);
    b = Math.imul(b ^ c.codePointAt(0), 1597334677);
  }
  return [a, b].map((n) => (n >>> 0).toString(16).padStart(8, "0")).join("");
}
export const citeTag = "PaperRadar.Cite.";
export const bibTag = "PaperRadar.Bib.1";
export const validId = (s) => /^[0-9a-f]{16}$/.test(s);
export function citation(p) {
  const title = clean(p.title),
    journal = clean(p.journal),
    authors = clean(p.authors);
  const year = clean(p.pubYear||p.date).match(/^\d{4}/)?.[0] || "";
  const doi = clean(p.doi).replace(
    /^(?:doi:\s*|https?:\/\/(?:dx\.)?doi\.org\/)/i,
    "",
  );
  const pmid = /^\d+$/.test(clean(p.pmid)) ? clean(p.pmid) : "";
  const source = /^https:\/\/europepmc\.org\/article\/[a-z]+\/[\w.-]+$/i.test(
    p.url,
  )
    ? p.url
    : "";
  const ident = doi
    ? "doi:" + doi.toLowerCase()
    : pmid
      ? "pmid:" + pmid
      : source || clean(p.uid) || [title, authors, year, journal].join("|");
  const id = paperId(ident);
  const volume = clean(p.volume),
    issue = clean(p.issue),
    pages = clean(p.pages);
  const loc =
    volume +
    (issue ? "(" + issue + ")" : "") +
    (pages ? (volume || issue ? ":" : "") + pages : "");
  const names = authors.replace(/\.$/, "").split(/,\s*/);
  const byline =
    names.length > 6 ? names.slice(0, 6).join(", ") + ", et al." : authors;
  const short = (names[0] || journal || "Paper")
    .replace(/\s+\p{Lu}{1,5}$/u, "")
    .slice(0, 36);
  const label = clean(short + " " + year).replace(/[|\[\]]/g, " ");
  const ref = [
    sentence(byline),
    sentence(title),
    sentence(journal),
    sentence([year, loc].filter(Boolean).join(";")),
    doi ? "doi:" + doi : pmid ? "PMID " + pmid : source,
  ]
    .filter(Boolean)
    .join(" ");
  if (
    !title ||
    ref.length > 12000 ||
    ref.includes("]]") ||
    ref.includes("[[PR:")
  )
    throw Error(
      "書誌情報を引用に使用できません。タイトルと長さを確認してください。",
    );
  const prefix = "[[PR:" + label,
    info = "|" + id + "|" + ref + "|PR";
  const escape = (s) =>
    s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return {
    id,
    label,
    ref,
    text: prefix + info + "]]",
    // Keep a readable author/year in Word when rich text is supported.
    // A plain-text drop retains all of the reference if formatting is stripped.
    html:
      "<span>" +
      escape(prefix) +
      '<span style="mso-hide:all">' +
      escape(info) +
      "</span>]]</span>",
  };
}
export function parseMarkers(text) {
  const result = [];
  let start = 0;
  while ((start = text.indexOf("[[PR:", start)) >= 0) {
    const end = text.indexOf("]]", start + 5);
    const match =
      end === -1
        ? null
        : text
            .slice(start + 5, end)
            .match(/^([^|\r\n]+)\|([0-9a-f]{16})\|([^\r\n]+)\|PR$/u);
    if (
      !match ||
      match[3].length > 12000 ||
      match[1].includes("[[PR:") ||
      match[3].includes("[[PR:")
    )
      throw Error(
        "途中で切れた引用があります。該当箇所を削除し、Paper Radarから貼り直してください。",
      );
    result.push({ start, end: end + 2, id: match[2], ref: match[3] });
    start = end + 2;
  }
  return result;
}
export function numbered(items, stored = new Map()) {
  const refs = new Map();
  const sequence = items.map(({ id, ref }) => {
    if (!validId(id)) throw Error("引用の識別子を確認できません。");
    if (!refs.has(id)) {
      const line = stored.get(id) || ref;
      if (!line)
        throw Error(
          "保存された書誌情報がありません。該当する文献を貼り直してください。",
        );
      refs.set(id, { id, ref: line, number: refs.size + 1 });
    }
    return refs.get(id);
  });
  return { sequence, refs: [...refs.values()] };
}
