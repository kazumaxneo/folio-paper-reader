// A compact view of the current selection. No model calls or synthetic values.
const point = (name, value, detail) => ({ name, value, detail });

export function presence(rows) {
  return {
    title: "遺伝子保有率",
    unit: "%",
    max: 100,
    note: "表示中の行ごとに、A・B群を合わせた保有検体数を有効な検体数で割った値です。欠測は分母から除きます。",
    items: rows.map(({ key, hits, n }) => {
      const yes = hits[0] + hits[1],
        total = n[0] + n[1];
      return point(
        key,
        total ? (100 * yes) / total : null,
        total ? yes + " / " + total + " 検体" : "すべて欠測",
      );
    }),
  };
}
export function publications(rows) {
  const counts = new Map();
  for (const { date } of rows) {
    const key = String(date).slice(0, 7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(key)) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const months = [...counts.keys()].sort();
  const items = [];
  if (months.length) {
    const [year, month] = months.at(-1).split("-").map(Number);
    const end = year * 12 + month - 1;
    for (let i = end - 11; i <= end; i++) {
      const date =
        Math.floor(i / 12) + "-" + String((i % 12) + 1).padStart(2, "0");
      if (date >= months[0]) items.push(point(date, counts.get(date) || 0));
    }
  }
  return {
    title: "月別の論文数",
    unit: "本",
    items,
    note: "絞り込み後の論文を掲載年月別に集計しています。最新の掲載月から最大12か月分を表示し、年月が不明な論文は除いています。",
  };
}
export function annotations(evidence, id) {
  return {
    title: "注釈の内訳",
    unit: "列",
    note:
      id +
      " の項目別に、値が記録されている列の数を示します。項目ごとに対応する列数は異なります。",
    items: Object.entries(evidence).map(([name, fields]) =>
      point(name, Object.keys(fields).length),
    ),
  };
}
export function branches(tips, group, field) {
  const counts = new Map();
  for (const tip of tips) {
    const name = group(tip);
    counts.set(name, 1 + (counts.get(name) || 0));
  }
  const groups = [...counts].sort((a, b) => b[1] - a[1]);
  const items = groups.slice(0, 16).map(([name, count]) => point(name, count));
  if (groups.length > 16)
    items.push(
      point(
        "その他（合計）",
        groups.slice(16).reduce((n, [, v]) => n + v, 0),
      ),
    );
  return {
    title: "グループ別の葉数",
    unit: "葉",
    items,
    note:
      "現在の範囲の" +
      tips.length +
      "葉" +
      (field
        ? "を「" + field + "」で集計しています。— は未割り当てです。"
        : "をまとめて表示しています。グループの列を選ぶと内訳が分かります。") +
      (groups.length > 16 ? " 上位16項目以外は合算しています。" : ""),
  };
}
const characters = (text) => Array.from(text).length;
export function excerpts(list) {
  return {
    title: "抜粋の文字数",
    unit: "字",
    note: "今のページに表示中の検索結果を上から順に集計しています。同じ行を分割した場合は抜粋ごとの値です。",
    items: list.map(({ name, body, line }, i) =>
      point(i + 1 + ". " + name + " · " + line + "行", characters(body)),
    ),
  };
}
export function lines(text) {
  const items = [];
  for (const [i, t] of text.split("\n").entries()) {
    if (t.trim()) items.push(point(i + 1 + "行目", characters(t)));
    if (items.length === 20) break;
  }
  return {
    title: "行ごとの文字数",
    unit: "字",
    items,
    note: "原稿の空行を除いた先頭20行までを、本文の行番号順で表示します。",
  };
}
const edge = (n) => String(Number(n.toPrecision(5)));
export function distribution(rows, key) {
  const data = [];
  let low = Infinity,
    high = -Infinity;
  for (const row of rows) {
    const s = row[key];
    if (s == null || String(s).trim() === "" || !Number.isFinite(+s)) continue;
    const v = Number(s);
    low = Math.min(low, v);
    high = Math.max(high, v);
    data.push(v);
  }
  const note = key
    ? "入力表の「" +
      key +
      "」の度数分布。有限の数値 " +
      data.length +
      " 行を集計し、欠測と数値以外は除きます。"
    : "数値列が選択できると分布を表示します。";
  const result = { title: "数値の分布", unit: "行", note, items: [] };
  if (!data.length) return result;
  if (low === high) result.items.push(point(String(low), data.length));
  else {
    const count = Math.min(16, Math.ceil(Math.sqrt(data.length)));
    const half = !Number.isFinite(high - low) ? 0.5 : 1;
    const min = low * half,
      max = high * half;
    const bins = Array(count).fill(0);
    for (const v of data)
      bins[
        Math.min(
          count - 1,
          Math.floor(((v * half - min) / (max - min)) * count),
        )
      ]++;
    const boundary = (i) => (min + (max - min) * (i / count)) / half;
    const bounds = Array.from({ length: count + 1 }, (_, i) =>
      i === 0 ? low : i === count ? high : boundary(i),
    );
    const fmt = new Set(bounds.map(edge)).size < bounds.length ? String : edge;
    result.items = bins.map((n, i) =>
      point(
        fmt(bounds[i]) +
          " 以上 " +
          fmt(bounds[i + 1]) +
          (i === count - 1 ? " 以下" : " 未満"),
        n,
      ),
    );
    result.note += " 区間の境界は表示用に丸めています。";
  }
  return result;
}
