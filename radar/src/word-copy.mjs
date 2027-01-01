import { unzipSync, zipSync, strFromU8, strToU8 } from "fflate";
import {
  parseMarkers,
  numbered,
  citeTag,
  bibTag,
  validId,
} from "./citations.mjs";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const all = (p, k) => Array.from(p.getElementsByTagNameNS(W, k));
const one = (p, k) => p.getElementsByTagNameNS(W, k)[0];
const type = (n, k) => n?.namespaceURI === W && n.localName === k;
const attr = (n, k = "val") => n?.getAttributeNS(W, k);
const put = (n, k, v) => n.setAttributeNS(W, "w:" + k, String(v));
const textOf = (r) =>
  all(r, "t")
    .map((n) => n.textContent)
    .join("");
const tag = (cc) => attr(one(cc, "tag")) || "";
const problem = (s) => {
  throw new Error(s);
};
const invalid =
  "Wordの標準形式（.docx）のコピーを選んでください。暗号化・署名・マクロ付き文書は対象外です。";
const edits =
  "変更履歴または保護があります。編集可能で変更履歴のないコピーをお使いください。";
const manual =
  "Paper Radarの参考文献欄に変更があります。手入力の文章は枠の外に移してから更新してください。";
const unsupported =
  "引用の一部がフィールドや図、別の枠と重なっています。本文にテキストとして貼り直してください。";
const packLim = 96 * 1024 * 1024;
function read(bytes) {
  if (bytes.length > 32 * 1024 * 1024)
    problem("32 MB以下の原稿を選んでください。");
  let size = 0,
    count = 0,
    files;
  const seen = new Set();
  try {
    files = unzipSync(bytes, {
      filter: (e) => {
        size += e.originalSize;
        if (
          !Number.isSafeInteger(size) ||
          size > packLim ||
          ++count > 3000 ||
          e.name.startsWith("/") ||
          /(^|[\\/])\.\.([\\/]|$)|\\|^_xmlsignatures\/|vbaproject\.bin$/i.test(
            e.name,
          ) ||
          seen.has(e.name) ||
          e.name === "__proto__"
        )
          problem(invalid);
        seen.add(e.name);
        return true;
      },
    });
  } catch {
    problem(invalid);
  }
  const xml = (key) => {
    if (!files[key] || files[key].length > 16 * 1024 * 1024) problem(invalid);
    const str = strFromU8(files[key]);
    if (/<!DOCTYPE|<!ENTITY/i.test(str)) problem(invalid);
    const doc = new DOMParser().parseFromString(str, "application/xml");
    if (doc.getElementsByTagName("parsererror").length) problem(invalid);
    return doc;
  };
  if (
    !files["[Content_Types].xml"] ||
    !strFromU8(files["[Content_Types].xml"]).includes(
      "wordprocessingml.document.main+xml",
    )
  )
    problem(invalid);
  const doc = xml("word/document.xml"),
    settings = xml("word/settings.xml");
  if (
    !type(doc.documentElement, "document") ||
    !type(settings.documentElement, "settings") ||
    !one(doc, "body")
  )
    problem(invalid);
  if (
    ["ins", "del", "moveFrom", "moveTo", "pPrChange", "rPrChange"].some((k) =>
      one(doc, k),
    ) ||
    ["trackRevisions", "documentProtection", "writeProtection"].some((k) => {
      const n = one(settings, k);
      return (
        n &&
        !["0", "false", "off"].includes(
          attr(n, k === "documentProtection" ? "enforcement" : "val"),
        )
      );
    })
  )
    problem(edits);
  return { files, doc, settings };
}
function make(doc, k, attrs = {}, kids = []) {
  const n = doc.createElementNS(W, "w:" + k);
  for (const [a, v] of Object.entries(attrs)) put(n, a, v);
  n.append(...kids);
  return n;
}
function run(doc, text, style) {
  const t = make(doc, "t");
  t.setAttributeNS(
    "http://www.w3.org/XML/1998/namespace",
    "xml:space",
    "preserve",
  );
  t.textContent = text;
  return make(doc, "r", {}, style ? [style.cloneNode(true), t] : [t]);
}

function docVars(settings) {
  const root = settings.documentElement;
  let ns = one(settings, "docVars");
  if (!ns) {
    ns = make(settings, "docVars");
    const after = [
      "rsids",
      "mathPr",
      "attachedSchema",
      "themeFontLang",
      "clrSchemeMapping",
      "doNotIncludeSubdocsInStats",
      "forceUpgrade",
      "captions",
      "readModeInkLockDown",
      "smartTagType",
      "schemaLibrary",
      "shapeDefaults",
      "decimalSymbol",
      "listSeparator",
    ];
    root.insertBefore(
      ns,
      Array.from(root.children).find((n) => after.includes(n.localName)) ||
        null,
    );
  }
  const list = new Map(),
    stored = new Map();
  for (const item of all(ns, "docVar")) {
    const name = attr(item, "name") || "";
    if (!/^PR1_(Order|[a-f0-9]{16})$/.test(name)) continue;
    if (list.has(name)) problem(manual);
    list.set(name, item);
    if (name !== "PR1_Order") stored.set(name.slice(4), attr(item));
  }
  const prev = attr(list.get("PR1_Order")) || "";
  const ids = prev ? prev.split(",") : [];
  if (
    ids.some((id) => !validId(id) || !stored.get(id)) ||
    new Set(ids).size !== ids.length
  )
    problem(manual);
  return {
    ids,
    stored,
    write(refs) {
      for (const id of ids) list.get("PR1_" + id)?.remove();
      list.get("PR1_Order")?.remove();
      for (const { id, ref } of refs) {
        if (!ids.includes(id) && list.has("PR1_" + id)) problem(manual);
        ns.append(make(settings, "docVar", { name: "PR1_" + id, val: ref }));
      }
      if (refs.length)
        ns.append(
          make(settings, "docVar", {
            name: "PR1_Order",
            val: refs.map((r) => r.id).join(","),
          }),
        );
      if (!ns.children.length) ns.remove();
    },
  };
}

export function wordCopy(input) {
  const { files, doc, settings } = read(input);
  const body = one(doc, "body"),
    vars = docVars(settings),
    ids = new Set(all(body, "id").map((n) => attr(n)));
  let next = 10000001;
  function control(t, label, nodes) {
    while (ids.has(String(next))) next++;
    return make(doc, "sdt", {}, [
      make(doc, "sdtPr", {}, [
        make(doc, "alias", { val: label }),
        make(doc, "tag", { val: t }),
        make(doc, "id", { val: next++ }),
      ]),
      make(doc, "sdtContent", {}, nodes),
    ]);
  }
  let old = null;
  const existing = new Set();
  for (const cc of all(body, "sdt")) {
    const props = Array.from(cc.children).find((n) => type(n, "sdtPr"));
    const t = props ? tag(props) : "";
    if (t !== bibTag && !t.startsWith(citeTag)) continue;
    if (
      one(props, "lock") ||
      one(props, "dataBinding") ||
      one(props, "showingPlcHdr") ||
      [
        "drawing",
        "object",
        "fldChar",
        "fldSimple",
        "sdt",
        "tab",
        "br",
        "hyperlink",
        "pict",
        "tbl",
        "footnoteReference",
        "commentReference",
      ].some((k) => one(cc, k))
    )
      problem(manual);
    if (t === bibTag) {
      if (old || cc.parentNode !== body) problem(manual);
      old = cc;
    } else {
      if (
        !type(cc.parentNode, "p") ||
        !/^\[\d+\]$/.test(textOf(cc)) ||
        !vars.stored.get(t.slice(citeTag.length))
      )
        problem(
          "本文の引用番号が変更されたか、対応する書誌情報がありません。元の引用を確認してください。",
        );
      existing.add(cc);
    }
  }
  if (old && !vars.ids.length) problem(manual);
  if (!old && vars.ids.length && existing.size) problem(manual);
  if (old) {
    const actual = all(old, "p").map(textOf);
    const expected = [
      "References",
      ...vars.ids.map((id, i) => "[" + (i + 1) + "] " + vars.stored.get(id)),
    ];
    if (
      actual.length !== expected.length ||
      actual.some((s, i) => s !== expected[i])
    )
      problem(manual);
    old.remove();
  }
  const events = [],
    jobs = [];
  let raw = 0,
    found = 0;
  for (const para of all(body, "p")) {
    raw += (textOf(para).match(/\[\[PR:/g) || []).length;
    if (!(type(para.parentNode, "body") || type(para.parentNode, "tc")))
      continue;
    let group = [],
      start = 0;
    function flush() {
      if (!group.length) return;
      const text = group.map((x) => x.text).join("");
      if (text.includes("[[PR:")) {
        const items = parseMarkers(text);
        found += items.length;
        events.push(...items);
        jobs.push({ group, items });
      }
      group = [];
      start = 0;
    }
    for (const node of para.children) {
      if (type(node, "proofErr")) continue;
      if (
        type(node, "r") &&
        one(node, "t") &&
        Array.from(node.children).every((n) => type(n, "t") || type(n, "rPr"))
      ) {
        const text = textOf(node);
        group.push({ node, text, start, end: start + text.length });
        start += text.length;
      } else {
        flush();
        if (existing.has(node)) {
          existing.delete(node);
          events.push({ id: tag(node).slice(citeTag.length), node });
        }
      }
    }
    flush();
  }
  if (raw !== found || existing.size) problem(unsupported);
  if (!events.length && !old)
    problem(
      "本文にPaper Radarの引用がありません。引用をドラッグして保存した原稿を選んでください。",
    );
  const { sequence, refs } = numbered(events, vars.stored);
  events.forEach((event, i) => {
    const num = "[" + sequence[i].number + "]";
    event.num = num;
    if (event.node && textOf(event.node) !== num) {
      const texts = all(event.node, "t");
      texts.forEach((n, j) => {
        n.textContent = j ? "" : num;
      });
    }
  });
  // Only split runs actually touched by a marker. Preserve all neighboring
  // formatting, bookmarks, unrelated fields, images and package parts.
  for (const { group, items } of jobs) {
    for (const { node, text, start, end } of group) {
      const matches = items.filter((v) => v.start < end && v.end > start);
      if (!matches.length) continue;
      let pos = start;
      const part = (to) => {
        if (pos < to)
          node.before(
            run(doc, text.slice(pos - start, to - start), one(node, "rPr")),
          );
      };
      for (const v of matches) {
        part(v.start);
        if (v.start >= start)
          node.before(
            control(citeTag + v.id, "Paper Radar", [run(doc, v.num)]),
          );
        pos = Math.max(pos, v.end);
      }
      part(end);
      node.remove();
    }
  }
  vars.write(refs);
  if (refs.length) {
    const lines = [
      "References",
      ...refs.map((v) => "[" + v.number + "] " + v.ref),
    ];
    const block = control(
      bibTag,
      "Paper Radar References",
      lines.map((s, i) => {
        const props = make(doc, "pPr", {}, [
          make(doc, "spacing", { before: i ? 80 : 240, after: 80 }),
        ]);
        if (!i) props.prepend(make(doc, "keepNext"));
        return make(doc, "p", {}, [
          props,
          run(doc, s, i ? null : make(doc, "rPr", {}, [make(doc, "b")])),
        ]);
      }),
    );
    body.insertBefore(
      block,
      Array.from(body.children).find((n) => type(n, "sectPr")) || null,
    );
  }
  const xml = new XMLSerializer();
  files["word/document.xml"] = strToU8(xml.serializeToString(doc));
  files["word/settings.xml"] = strToU8(xml.serializeToString(settings));
  return { data: zipSync(files, { level: 4 }), count: events.length, refs };
}
