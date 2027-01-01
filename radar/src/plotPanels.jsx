import React from "react";
import { Txt, fit } from "./atlasText";
import { descendants, layout } from "./newick";

const ink = "#153347",
  teal = "#067b71",
  rust = "#b75031",
  blue = "#256da3",
  muted = "#536c79",
  rule = "#dce7e9";
const X = 695,
  W = 448;
const count = (n) => n.toLocaleString("ja-JP");
const percent = (n, total) => ((100 * n) / total).toFixed(1) + "%";

function Heading({ children, sub }) {
  return (
    <>
      <Txt x={X} y={376} size={23} width={W} color={ink} bold>
        {children}
      </Txt>
      <Txt x={X} y={410} size={16} width={W} color={muted}>
        {sub}
      </Txt>
    </>
  );
}
function Note({ children }) {
  return (
    <Txt x={X} y={708} size={15} width={W} lines={2} color={muted}>
      {children}
    </Txt>
  );
}
function Pair({ label, value, y }) {
  return (
    <g>
      <path d={"M" + X + " " + (y + 15) + "h" + W} stroke={rule} />
      <Txt x={X} y={y} color={muted} size={16} width={132}>
        {label}
      </Txt>
      <Txt x={X + 145} y={y} color={ink} size={17} width={W - 145} bold>
        {value}
      </Txt>
    </g>
  );
}
function Distribution({ data, total, percentOnly = false }) {
  let cursor = X;
  const step = Math.min(58, 184 / data.length);
  return (
    <>
      {data.map(([label, n, color], i) => {
        const x = cursor,
          w = (n / total) * W;
        cursor += w;
        const y = 512 + step * i;
        return (
          <g key={i}>
            <rect x={x} y={439} width={w} height={24} fill={color} />
            <circle cx={X + 7} cy={y - 6} r={6} fill={color} />
            <Txt x={X + 30} y={y} size={18} color={ink} width={234} bold>
              {label}
            </Txt>
            {!percentOnly && (
              <text
                x={X + 338}
                y={y}
                fill={ink}
                fontWeight="bold"
                fontSize={19}
                textAnchor="end"
              >
                {count(n)}
              </text>
            )}
            <text x={X + W} y={y} fill={muted} fontSize={17} textAnchor="end">
              {percent(n, total)}
            </text>
            <path d={"M" + X + " " + (y + 13) + "h" + W} stroke={rule} />
          </g>
        );
      })}
    </>
  );
}

function largestGroups(groups) {
  const totals = [...groups.values()].sort((a, b) => b[1] - a[1]);
  if (totals.length > 5)
    totals.push([
      "上位4件以外",
      totals.splice(4).reduce((n, row) => n + row[1], 0),
      "#879da9",
    ]);
  return totals;
}

export function treeValues({ root, selected, c, inf, demo }) {
  const { items, tips, max } = layout(root, c.flip, c.length, 1);
  const node =
    selected && items.some((n) => n.id === selected.id) ? selected : null;
  const ids = node ? new Set(descendants(node).map((n) => n.id)) : null;
  const scope = ids ? tips.filter((n) => ids.has(n.id)) : tips;
  const matches = (leaves) => leaves.filter((n) => inf.map.has(n.name)).length;
  const groups = new Map();
  if (c.group) {
    for (const t of tips) {
      const group = inf.group(t);
      if (!groups.has(group)) {
        const color = Object.hasOwn(c.colors, group)
          ? c.colors[group]
          : group === "—"
            ? "#32405a"
            : inf.palette[inf.cats.indexOf(group) % inf.palette.length];
        groups.set(group, [group === "—" ? "未分類" : group, 0, color]);
      }
      groups.get(group)[1]++;
    }
  } else {
    // Without a classification, count tips under each direct child of the visible root.
    for (const [i, ch] of items[0].children.entries()) {
      const n = descendants(ch).length;
      groups.set(i, ["枝 " + (i + 1), n, inf.palette[i % inf.palette.length]]);
    }
  }
  const totals = largestGroups(groups);
  const text =
    c.length && max > 0
      ? "枝長に比例"
      : c.length
        ? "表示可能な正の枝長なし"
        : "枝長を使わず葉を外周に整列";
  const subtitle =
    (demo ? "架空の例　·　" : "") +
    (c.root ? "部分木" : "全体") +
    "　·　" +
    text;
  return {
    kind: "phylo",
    items,
    tips,
    scope,
    ids,
    c,
    inf,
    totals,
    title:
      c.title || (c.group ? "系統樹とグループの構成" : "系統樹と分岐の構成"),
    subtitle,
    metrics: [
      ["表示中の葉", count(tips.length)],
      ["内部ノード", count(items.length - tips.length)],
      [
        c.group ? "分類数（未分類を除く）" : "根からの枝",
        count(groups.size - Number(!!c.group && groups.has("—"))),
      ],
    ],
    focusTitle: node
      ? node.kids.length
        ? "選択したクレードの葉"
        : inf.label(node)
      : "表示順に見る葉の一覧",
    focusSubtitle: subtitle,
    focusMetrics: [
      ["対象の葉", count(scope.length)],
      ["表示中の葉に占める割合", percent(scope.length, tips.length)],
      ["表と一致した葉", c.key ? count(matches(scope)) : "—"],
    ],
    focusLabel: node ? "選択した葉の詳細" : "葉の詳細",
    canFocus: true,
    context:
      "系統樹の分岐と葉を表す抽象的な植物の枝の挿絵。実際の樹形や分類は描かない。",
    source:
      (demo ? "架空のサンプル　·　" : "") +
      "表示中のNewickから再配置。外周の区切りは葉の順序を表します。",
  };
}

function point(r, a) {
  return [r * Math.cos(a), r * Math.sin(a)];
}
// Sample accessions often differ only by a suffix. Keep both ends visible.
function shortID(id, width, size) {
  const line = fit(id, width, size, 1, true)[0];
  if (line === id) return id;
  const end = Array.from(id).slice(-3).join("");
  const head = Array.from(line).slice(0, -1);
  while (head.length > 0) {
    const s = head.join("") + "…" + end;
    if (fit(s, width, size, 1, true)[0] === s) return s;
    head.pop();
  }
  return line;
}
function arc(r, start, end) {
  return (
    "M" +
    point(r, start) +
    " A" +
    r +
    " " +
    r +
    " 0 " +
    (end - start > Math.PI ? 1 : 0) +
    " 1 " +
    point(r, end)
  );
}
function Fan({ values: v, focus }) {
  const { items, tips, inf, ids, c } = v;
  const n = tips.length,
    step = (2 * Math.PI) / n;
  const angle = (t) => -Math.PI / 2 + (t.y - 66 + 0.5) * step;
  const radius = (t) => 8 + (127 * (t.x - 30)) / 345;
  const dim = focus && ids;
  const highlight = new Set();
  if (dim)
    for (const t of items.slice().reverse()) {
      if (ids.has(t.id) || t.children?.some((ch) => highlight.has(ch.id)))
        highlight.add(t.id);
    }
  const parts = new Map();
  if (!c.group)
    items[0].children.forEach((ch, i) =>
      descendants(ch).forEach((t) =>
        parts.set(t.id, inf.palette[i % inf.palette.length]),
      ),
    );
  // A separate pass per side keeps long labels from colliding at the poles.
  const named = n <= 20,
    labelPositions = new Map();
  if (named)
    for (const sign of [-1, 1]) {
      const side = tips
        .filter((t) => (Math.cos(angle(t)) >= 0 ? 1 : -1) === sign)
        .sort((x, y) => Math.sin(angle(x)) - Math.sin(angle(y)));
      let previous = -185;
      side.forEach((t, i) => {
        const y = Math.min(
          165 - (side.length - 1 - i) * 20,
          Math.max(previous + 20, 165 * Math.sin(angle(t))),
        );
        const x = sign * (Math.sqrt(Math.max(0, 165 ** 2 - y ** 2)) + 8);
        labelPositions.set(t.id, { x, y, sign });
        previous = y;
      });
    }
  return (
    <g transform="translate(355 530)">
      {[50, 94, 135].map((r) => (
        <circle key={r} r={r} fill="none" stroke={rule} strokeDasharray="2 4" />
      ))}
      {items
        .filter((t) => t.children)
        .map((t) => {
          const r = radius(t);
          return (
            <g
              key={t.id}
              stroke={dim && highlight.has(t.id) ? teal : ink}
              strokeWidth={n > 400 ? 0.5 : n > 80 ? 1 : 1.8}
              fill="none"
              opacity={dim && !highlight.has(t.id) ? 0.22 : 1}
            >
              {t.children.length > 1 && (
                <path
                  d={arc(r, angle(t.children[0]), angle(t.children.at(-1)))}
                />
              )}
              {t.children.map((ch) => (
                <path
                  key={ch.id}
                  d={
                    "M" +
                    point(r, angle(ch)) +
                    "L" +
                    point(radius(ch), angle(ch))
                  }
                  opacity={
                    dim && highlight.has(t.id) && !highlight.has(ch.id)
                      ? 0.2
                      : 1
                  }
                />
              ))}
            </g>
          );
        })}
      <circle r={4} fill={ink} />
      {tips.map((t) => {
        const a = angle(t),
          r = radius(t),
          color = c.group ? inf.color(t) : parts.get(t.id);
        const [tx, ty] = point(r, a);
        const pos = labelPositions.get(t.id);
        return (
          <g key={t.id} opacity={dim && !ids.has(t.id) ? 0.2 : 1}>
            <title>{t.name + " · " + inf.label(t)}</title>
            <path
              d={"M" + [tx, ty] + "L" + point(143, a)}
              stroke={color}
              strokeDasharray="2 3"
              opacity=".53"
            />
            <circle
              cx={tx}
              cy={ty}
              r={n < 38 ? 4.5 : n < 120 ? 2 : 0.7}
              fill={color}
            />
            <path
              d={arc(151, a - 0.48 * step, a + 0.48 * step)}
              fill="none"
              stroke={color}
              strokeWidth={11}
            />
            {pos && (
              <g textAnchor={pos.sign > 0 ? "start" : "end"}>
                <Txt
                  x={pos.x}
                  y={pos.y + 5}
                  size={14}
                  width={123}
                  bold
                  color={ink}
                >
                  {shortID(t.name, 123, 14)}
                </Txt>
              </g>
            )}
          </g>
        );
      })}
      <text y={198} fill={muted} textAnchor="middle" fontSize={15}>
        {named ? "外周にNewickの葉名を表示" : "葉名は21葉以上で省略"}　·　
        {c.group ? "外周は葉の指定色" : "根の各枝を上から時計回りに色分け"}
      </text>
    </g>
  );
}
function TreePanel({ values: v, focus }) {
  const { c, tips, scope, inf, totals } = v;
  const rows = scope.slice(0, 6);
  const secondary = c.bar || c.group;
  return (
    <>
      <Fan values={v} focus={focus} />
      {focus ? (
        <>
          <Heading
            sub={
              "樹の並び順　·　" +
              (scope.length > 6 ? "先頭6葉を表示" : "対象の全葉を表示")
            }
          >
            葉とメタデータ
          </Heading>
          <Txt x={X} y={451} size={15} width={95} color={muted}>
            ID
          </Txt>
          <Txt x={X + 111} y={451} size={15} width={189} color={muted}>
            {c.label || "根からの枝数"}
          </Txt>
          <Txt x={X + 310} y={451} size={15} width={138} color={muted}>
            {secondary || "末端の枝長"}
          </Txt>
          {rows.map((t, i) => (
            <g key={t.id}>
              <path
                d={"M" + X + " " + (462 + 37 * i) + "h" + W}
                stroke={rule}
              />
              <Txt
                x={X}
                y={487 + 37 * i}
                width={103}
                size={16}
                bold
                color={ink}
              >
                {shortID(t.name, 103, 16)}
              </Txt>
              <Txt
                x={X + 111}
                y={487 + 37 * i}
                width={188}
                size={16}
                color={ink}
              >
                {c.label ? inf.label(t) : String(t.level)}
              </Txt>
              <Txt
                x={X + 310}
                y={487 + 37 * i}
                width={138}
                size={16}
                color={teal}
                bold
              >
                {String(
                  secondary ? inf.read(t, secondary) || "—" : (t.len ?? "—"),
                )}
              </Txt>
            </g>
          ))}
          <Note>
            {secondary
              ? "— は表の値が空欄またはIDが一致しない葉です。"
              : "末端の枝長はNewickの入力値。— は記録のない葉です。"}
          </Note>
        </>
      ) : (
        <>
          <Heading
            sub={
              (c.group ? c.group + "　·　" : "根の枝を時計回りに採番　·　") +
              "葉数の多い順"
            }
          >
            {c.group ? "グループごとの葉数" : "根から分かれる枝ごとの葉数"}
          </Heading>
          <Distribution data={totals} total={tips.length} />
          <Note>
            {c.group
              ? "外周では群の色よりも個別の強調色を優先します。"
              : "葉の数は種数と異なる場合があります。"}
          </Note>
        </>
      )}
    </>
  );
}

function settings(c) {
  const xy = [
    ["横軸の列", c.x],
    ["縦軸の列", c.y],
  ];
  switch (c.type) {
    case "volcano":
      return [
        ["横軸の列", c.x],
        ["縦軸の変換", "−log₁₀ (" + c.y + ")"],
        ["|log₂ FC| ≥", String(c.fc)],
        [c.y + " ≤", String(c.p)],
      ];
    case "pca":
      return [
        ["変数", c.cols.join(" · ")],
        ["前処理", c.scale ? "列を標準化" : "列平均を減算"],
        ["欠損行", "除外"],
        ["グループ", c.group || "なし"],
      ];
    case "heatmap":
      return [
        ["数値列", c.cols.join(" · ")],
        ["表示値", c.scale ? "行別Zスコア" : "入力値"],
        ["欠損セル", "灰色"],
        ["行名", (c.labels && c.label) || "なし"],
      ];
    case "upset":
    case "venn":
      return [
        ["集合", c.cols.join(" · ")],
        ["集合の数", String(c.cols.length)],
        ["要素", "入力表の1行"],
        ["所属", "正の値または有を示す記号"],
      ];
    case "tree":
      return [
        ["入力形式", "Newick"],
        ["内部ラベル", c.labels ? "表示" : "非表示"],
      ];
    case "cluster":
    case "genome":
      return [
        ["開始・終了", c.x + " · " + c.y],
        ["座標", c.scale ? "領域ごとに起点を揃える" : "入力座標"],
        ["領域", c.group || "なし"],
        ["ファミリー", c.family || "なし"],
      ];
    case "box":
    case "bar":
      return [
        ...xy,
        [
          "表示値",
          c.type === "bar"
            ? "各カテゴリの算術平均"
            : "中央値・四分位範囲・全点",
        ],
      ];
    default:
      return [
        ...xy,
        ["グループ", c.group || "なし"],
        ["ラベルの列", (c.labels && c.label) || "なし"],
      ];
  }
}

// Count categories only when the renderer included every row. Otherwise the
// figure shows the renderer's actual used/excluded counts.
function categoryBreakdown(rows, c) {
  const point = ["line", "scatter"].includes(c.type);
  const family = ["genome", "cluster"].includes(c.type);
  const key = family ? c.family : point ? c.group : c.x;
  if (!key) return null;
  const groups = new Map();
  for (const row of rows) {
    const label = String(row[key] ?? "").trim() || (point ? "NA" : "");
    if (!groups.has(label)) {
      const override =
        point && Object.hasOwn(c.overrides, label) && c.overrides[label];
      const color = /^#[a-f0-9]{6}$/i.test(override)
        ? override
        : c.colors[groups.size % c.colors.length];
      groups.set(label, [label || "（空欄）", 0, color]);
    }
    groups.get(label)[1]++;
  }
  if (groups.size < 2) return null;
  return {
    title: family ? "ファミリー別の行数" : "グループ別の行数",
    sub: key + "　·　作図した全行に占める割合",
    total: rows.length,
    data: largestGroups(groups),
    note: family
      ? "同じファミリーを複数の領域にまたがって集計します。"
      : point
        ? "グループ欄が空の行はNAに含めます。"
        : "各カテゴリに含まれる入力行を数えています。",
  };
}

// Use the renderer's own counts instead of reimplementing numeric filters.
export function figureValues({ img, rows, c, demo, kind, cols }) {
  const notes = img.notes,
    report = notes.join("\n");
  const used = report.match(/^(\d+) \/ \d+ 行を使用/m);
  const axis = settings(c),
    total = rows.length;
  const t = c.type;
  const vol = report.match(/Up (\d+) ・ Down (\d+) ・ Other (\d+)/);
  const pcs = report.match(/PC1 \(([\d.]+)%\) ・ PC2 \(([\d.]+)%\)/);
  const missing = report.match(/ ・ 欠損 (\d+)/);
  const outside = report.match(/いずれにも属さない行 (\d+)/);
  let breakdown;
  let metrics = [
    ["入力行", count(total)],
    ["入力列", count(cols.length)],
    ["作図に使用した行", used ? count(+used[1]) : "—"],
  ];
  if (t === "volcano" && vol && used) {
    breakdown = {
      title: "判定別の割合",
      sub: "作図した " + count(+used[1]) + " 点を集計",
      data: [
        ["Down", +vol[2], c.colors[0]],
        ["Other", +vol[3], c.colors[2]],
        ["Up", +vol[1], c.colors[1]],
      ],
      total: +used[1],
      note:
        "判定条件　|" +
        c.x +
        "| ≥ " +
        c.fc +
        " かつ " +
        c.y +
        " ≤ " +
        c.p +
        "。入力値を使い、再検定は行いません。",
    };
  } else if (t === "pca" && pcs) {
    const first = +pcs[1],
      second = +pcs[2];
    breakdown = {
      title: "主成分の寄与率",
      sub:
        count(c.cols.length) +
        " 列を使用　·　" +
        (c.scale ? "列を標準化" : "列平均を減算"),
      data: [
        ["PC1", first, blue],
        ["PC2", second, teal],
        ["残り", Math.max(0, 100 - first - second), "#b6c7d0"],
      ],
      total: 100,
      percentOnly: true,
      note: "PC1とPC2は作図時の表示値。残りは丸めた寄与率を100%から引いた概算です。",
    };
  } else if (t === "heatmap" && missing) {
    const cells = total * c.cols.length;
    metrics = [
      ["行数", count(total)],
      ["数値列", count(c.cols.length)],
      ["セル数", count(cells)],
    ];
    breakdown = {
      title: "セルの記録状況",
      sub: c.scale ? "行ごとにZスコアへ変換" : "変換前の入力値を表示",
      data: [
        ["値あり", cells - +missing[1], teal],
        ["欠損", +missing[1], "#b6c7d0"],
      ],
      total: cells,
      note: "欠損セルはヒートマップ上で灰色に表示しています。",
    };
  } else if ((t === "venn" || t === "upset") && outside) {
    metrics = [
      ["入力行", count(total)],
      ["集合数", count(c.cols.length)],
      ["集合内の行", count(total - +outside[1])],
    ];
    breakdown = {
      title: "いずれかの集合に属する行",
      sub: "同じ行の複数の所属はまとめて1件",
      data: [
        ["所属あり", total - +outside[1], blue],
        ["所属なし", +outside[1], "#b6c7d0"],
      ],
      total,
      note: "1行を1要素として集計します。同じIDが複数行にある場合も個別に数えます。",
    };
  } else if (t === "tree") {
    const leaves = rows.filter((r) => r.leaf).length;
    metrics = [
      ["葉数", count(leaves)],
      ["内部ノード", count(total - leaves)],
      ["ノード合計", count(total)],
    ];
    breakdown = {
      title: "系統樹の構成",
      sub: "読み込んだNewickの全ノードを集計",
      data: [
        ["葉", leaves, blue],
        ["内部ノード", total - leaves, teal],
      ],
      total,
      note: "葉の数は入力の末端ノード数です。",
    };
  } else if (used) {
    const n = +used[1],
      others = notes.filter((s) => !s.includes("行を使用"));
    const groupData =
      n === total &&
      ["line", "scatter", "bar", "box", "genome", "cluster"].includes(t) &&
      categoryBreakdown(rows, c);
    breakdown = groupData || {
      title: "作図に使用した行",
      sub: "入力表の全 " + count(total) + " 行を集計",
      data: [
        ["使用", n, teal],
        ["除外", total - n, rust],
      ],
      total,
      note:
        others.join("　·　") ||
        "選択した列に有効な座標がない行は除外されています。",
    };
  }
  const heading = (demo ? "架空の例　·　" : "") + kind;
  return {
    kind: "figure",
    img,
    c,
    axis,
    breakdown,
    title: c.title || kind + " の集計",
    subtitle:
      heading + "　·　" + (used ? used[0] : notes[0] || "入力データの内訳"),
    metrics,
    focusTitle: kind + " の作図条件",
    focusSubtitle:
      heading + "　·　" + c.font + "　" + Math.trunc(c.size) + " pt",
    focusMetrics: [
      ["元図の幅（mm）", String(Math.trunc(c.width))],
      ["元図の高さ（mm）", String(Math.trunc(c.height))],
      ["元図のPNG設定（dpi）", String(c.dpi)],
    ],
    canFocus: true,
    focusLabel: "作図条件",
    context:
      kind +
      "のデータ可視化をイメージした幾何学的な挿絵。実測値や図表を描かない。",
    source:
      (demo ? "架空のサンプル　·　" : "") +
      "図は150 dpiのプレビュー画像です。編集用の元図は「書き出し」から保存できます。",
  };
}
function FigurePanel({ values: v, focus }) {
  const { img, c, axis, breakdown } = v;
  const warning = img.notes
    .filter((n) => /省略|不足|含まれない|上位|置換|先頭/.test(n))
    .join("　·　");
  return (
    <>
      <image
        x={54}
        y={348}
        width={599}
        height={350}
        preserveAspectRatio="xMidYMid meet"
        xlinkHref={"data:image/png;base64," + img.png}
      />
      <Txt x={64} y={727} width={590} size={15} color={warning ? rust : muted}>
        {warning ||
          "元図のサイズ　" +
            Math.trunc(c.width) +
            " × " +
            Math.trunc(c.height) +
            " mm"}
      </Txt>
      {focus || !breakdown ? (
        <>
          <Heading
            sub={"元図の書体　·　" + c.font + "　" + Math.trunc(c.size) + " pt"}
          >
            データと表示条件
          </Heading>
          {axis.map(([label, value], i) => (
            <Pair key={i} label={label} value={value} y={458 + 50 * i} />
          ))}
          <Txt x={X} y={665} size={15} color={muted} width={142}>
            設定パレット
          </Txt>
          {c.colors.slice(0, 8).map((color, i) => (
            <rect
              key={i}
              x={X + 145 + 38 * i}
              y={650}
              width="32"
              height="16"
              rx="4"
              fill={color}
            />
          ))}
          <Note>
            配色は基本設定です。個別指定や図の種類に応じて、実際に使用される色は異なります。
          </Note>
        </>
      ) : (
        <>
          <Heading sub={breakdown.sub}>{breakdown.title}</Heading>
          <Distribution {...breakdown} />
          <Note>{breakdown.note}</Note>
        </>
      )}
    </>
  );
}
export function PlotPanel(props) {
  return props.values.kind === "phylo" ? (
    <TreePanel {...props} />
  ) : (
    <FigurePanel {...props} />
  );
}
