import { ask, save } from "./ui";
export const colorWords = [
  ["オレンジ|橙|orange", "#eb8a32"],
  ["紫|purple", "#8655bc"],
  ["みどり|緑|green", "#229566"],
  ["水色|skyblue", "#58bddb"],
  ["紺|navy", "#243c81"],
  ["青|blue", "#216ad0"],
  ["赤|red", "#d9404a"],
  ["黒|black", "#172338"],
  ["灰色|グレー|gray", "#8993a6"],
  ["黄|yellow", "#d6af21"],
  ["ピンク|pink", "#e9649b"],
];
export function extractColor(q) {
  return (
    q.match(/#[0-9a-f]{6}\b/i)?.[0] ||
    colorWords.find(([k]) => new RegExp(k, "i").test(q))?.[1] ||
    ""
  );
}
export function containsName(q, v) {
  if (!v) return false;
  const s = q.toLowerCase(),
    target = String(v).toLowerCase();
  const word = (c) => Boolean(c && /[a-z0-9_]/i.test(c));
  for (let i = s.indexOf(target); i >= 0; i = s.indexOf(target, i + 1)) {
    if (
      !(word(target[0]) && word(s[i - 1])) &&
      !(word(target.at(-1)) && word(s[i + target.length]))
    )
      return true;
  }
  return false;
}
export function mentioned(q, cols) {
  return cols
    .filter((c) => containsName(q, c))
    .sort((a, b) => b.length - a.length)[0];
}
export async function instruction(prompt, data, q, choices) {
  const out = JSON.parse(
    await ask(
      "利用者の作図指示をJSONオブジェクトに変換してください。変更するキーだけ出力。許可されたキーと値は" +
        JSON.stringify(choices) +
        "。" +
        prompt +
        "該当なしなら空のJSONを返す。コードは禁止。",
      data,
      q,
      true,
    ),
  );
  let valid = {};
  for (const [key, list] of Object.entries(choices)) {
    const v = out?.[key];
    if (
      Array.isArray(list)
        ? list.includes(v)
        : list === "hex"
          ? /^#[0-9a-f]{6}$/i.test(v)
          : list === "boolean"
            ? typeof v === "boolean"
            : list === "number"
              ? typeof v === "number" && Number.isFinite(v)
              : typeof v === "string" && v.length <= 120
    )
      valid[key] = v;
  }
  return valid;
}
export function svgString(el) {
  const clone = el.cloneNode(true);
  clone.querySelectorAll("[data-editor]").forEach((e) => e.remove());
  clone.removeAttribute("style");
  return new XMLSerializer().serializeToString(clone);
}
export async function saveTree(el, format, name = "PhyloChat") {
  let str = svgString(el);
  if (format === "svg")
    return save(name + ".svg", str, "image/svg+xml;charset=utf-8");
  let im = new Image(),
    url = URL.createObjectURL(new Blob([str], { type: "image/svg+xml" }));
  try {
    im.src = url;
    await im.decode();
    let c = document.createElement("canvas"),
      scale = Math.min(
        3,
        16000 / im.height,
        16000 / im.width,
        Math.sqrt(64000000 / im.height / im.width),
      );
    if (scale < 0.75)
      throw Error("PNGには大きすぎます。SVGで保存してください。");
    c.width = Math.round(im.width * scale);
    c.height = Math.round(im.height * scale);
    c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
    let blob = await new Promise((r) => c.toBlob(r));
    if (!blob) throw Error("PNGの生成に失敗しました。SVGをお使いください。");
    save(name + ".png", blob);
  } finally {
    URL.revokeObjectURL(url);
  }
}
