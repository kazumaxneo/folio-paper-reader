// Plain Newick with bracket comments, quoted labels, multifurcations and internal labels.
export function parseNewick(text) {
  let i = 0,
    seq = 0,
    count = 0,
    leaves = [],
    nodes = [],
    names = new Set(),
    hasLength = false,
    missing = 0;
  function skip() {
    while (i < text.length) {
      if (/\s/.test(text[i])) i++;
      else if (text[i] === "[") {
        let n = 1;
        i++;
        while (n && i < text.length) {
          if (text[i] === "[") n++;
          if (text[i] === "]") n--;
          i++;
        }
        if (n) throw Error("コメントが閉じられていません。");
      } else break;
    }
  }
  function label() {
    skip();
    if (text[i] === "'") {
      i++;
      let s = "";
      while (i < text.length) {
        if (text[i] === "'") {
          i++;
          if (text[i] !== "'") return s;
        }
        s += text[i++];
      }
      throw Error("引用符が閉じられていません。");
    }
    let b = i;
    while (i < text.length && !/[,():;\[\]]/.test(text[i])) i++;
    return text.slice(b, i).trim();
  }
  function branch(depth) {
    if (depth > 850)
      throw Error("樹の深さが850を超えています。部分木に分けてください。");
    skip();
    let n = { id: seq++, kids: [], len: null, name: "" };
    nodes.push(n);
    if (text[i] === "(") {
      i++;
      while (true) {
        n.kids.push(branch(depth + 1));
        skip();
        if (text[i] === ")") {
          i++;
          break;
        }
        if (text[i++] !== ",")
          throw Error(
            "括弧と区切り文字を確認してください（" + i + "文字目）。",
          );
      }
      n.name = label();
    } else {
      n.name = label();
      if (!n.name || names.has(n.name))
        throw Error("空欄または重複した葉名があります。" + n.name);
      names.add(n.name);
      leaves.push(n);
      if (++count > 4000) throw Error("4,000葉以内の樹を使ってください。");
    }
    skip();
    if (text[i] === ":") {
      i++;
      const s = label();
      if (!s || !Number.isFinite(Number(s)))
        throw Error("枝長が不正です。" + s);
      n.len = Number(s);
      if (depth) hasLength = true;
    } else if (depth) missing++;
    return n;
  }
  const root = branch(0);
  skip();
  if (text[i] === ";") i++;
  skip();
  if (i !== text.length || leaves.length < 2)
    throw Error("2葉以上のNewick系統樹を1本だけ指定してください。");
  return { root, leaves, nodes, hasLength, missing };
}
export function descendants(n) {
  return n.kids.length ? n.kids.flatMap(descendants) : [n];
}
export function layout(root, flip, length, step) {
  let items = [],
    tips = [],
    max = 0;
  function visit(n, x, level) {
    let o = { ...n, x, level };
    items.push(o);
    if (n.kids.length) {
      o.children = (
        flip.includes(n.id) ? n.kids.slice().reverse() : n.kids
      ).map((k) =>
        visit(k, x + (length ? Math.max(0, k.len || 0) : 1), level + 1),
      );
      o.y = (o.children[0].y + o.children.at(-1).y) / 2;
    } else {
      o.y = 66 + tips.length * step;
      tips.push(o);
      max = Math.max(max, x);
    }
    return o;
  }
  visit(root, 0, 0);
  for (let n of items)
    n.x = 30 + 345 * (!length && !n.kids.length ? 1 : n.x / (max || 1));
  return { items, tips, max };
}
export const demoTree =
  "((((CY01:0.022,CY02:0.03)99:0.036,(CY03:0.021,CY04:0.012)97:0.046)100:0.061,(CY05:0.033,CY06:0.028)82:0.074)98:0.047,(((CY07:0.022,CY08:0.04)98:0.056,CY09:0.055)95:0.039,(CY10:0.078,CY11:0.062)87:0.044)100:0.074,(CY12:0.092,(CY13:0.026,CY14:0.043)98:0.056)100:0.058);";
export const demoMeta = [
  "Acaryochloris A1",
  "Acaryochloris A2",
  "Acaryochloris B1",
  "Acaryochloris B2",
  "Acaryochloris C1",
  "Acaryochloris C2",
  "Synechococcus S1",
  "Synechococcus S2",
  "Synechococcus S3",
  "Synechococcus S4",
  "Synechococcus S5",
  "Cyanobium C1",
  "Cyanobium C2",
  "Cyanobium C3",
].map((strain, i) => ({
  ID: "CY" + String(i + 1).padStart(2, "0"),
  strain,
  genus: strain.split(" ")[0],
  genome_Mb: String(
    [7.6, 8.1, 6.8, 6.6, 7.3, 7, 3.3, 3.1, 2.9, 4.5, 4.2, 2.5, 3.4, 3.1][i],
  ),
  psbA: [3, 7, 11].includes(i) ? "0" : "1",
  habitat: i % 3 ? "marine" : "freshwater",
}));
