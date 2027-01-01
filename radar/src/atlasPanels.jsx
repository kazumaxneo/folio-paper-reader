import React from "react";
import { Txt } from "./atlasText";

const ink = "#183146",
  muted = "#536c79",
  teal = "#00776d",
  blue = "#534c99",
  rust = "#ad462d",
  ochre = "#996511",
  rule = "#dce6e8";
const palette = [teal, "#3d68a3", rust, blue, "#54803f", ochre];
const num = (n) => n.toLocaleString("ja-JP");
const percent = (yes, n) =>
  n ? Number(((100 * yes) / n).toFixed(1)) + "%" : "NA";
const diff = (v) =>
  v == null ? "NA" : (v > 0 ? "+" : "") + Number(v.toFixed(2));
const kinds = ["要確認", "未照合", "一致"],
  colors = [rust, ochre, teal];
function Heading({ x, children, width = 510 }) {
  return (
    <Txt x={x} y={376} width={width} size={23} color={ink} bold>
      {children}
    </Txt>
  );
}
function Note({ x = 60, children, width = 1080 }) {
  return (
    <Txt x={x} y={731} width={width} size={15} color={muted}>
      {children}
    </Txt>
  );
}
function Numbered({ x, y, no, color }) {
  return (
    <g>
      <circle cx={x} cy={y} r="15" fill={color} />
      <text
        x={x}
        y={y + 5}
        fontWeight="700"
        fill="#fff"
        fontSize={14}
        textAnchor="middle"
      >
        {no}
      </text>
    </g>
  );
}
function Divider({ x }) {
  return <path d={"M" + x + " 356 V700"} stroke={rule} />;
}
function Label({
  x,
  y,
  color = muted,
  children,
  align = "end",
  size = 16,
  bold = false,
}) {
  return (
    <text
      x={x}
      y={y}
      fontSize={size}
      fontWeight={bold ? 700 : 400}
      textAnchor={align}
      fill={color}
    >
      {children}
    </text>
  );
}

export function genomeAtlas(rows, chosen, src, groups, threshold, q) {
  const total = rows.length,
    a = groups.filter(Boolean).length;
  const names = [[], []],
    counts = [0, 0, 0, 0];
  src.samples.forEach((s, i) =>
    names[groups[i] ? 0 : 1].push([s, chosen?.vals[i]]),
  );
  for (const { gap } of rows)
    counts[gap === null ? 3 : gap > 0 ? 0 : gap < 0 ? 1 : 2]++;
  return {
    kind: "genome",
    title: "2群の遺伝子保有率",
    source: src.name,
    subtitle:
      (q.trim() ? "IDを絞り込み　／　" : "") +
      "保有率の差の絶対値 " +
      threshold +
      " pt 以上　／　欠測を除いて比較",
    metrics: [
      ["対象の行数", num(total)],
      ["A群の検体数", a],
      ["B群の検体数", groups.length - a],
    ],
    focusTitle: chosen?.key || "",
    focusSubtitle: "各群の保有率と検体別の記録　／　差は A群 − B群",
    focusMetrics: [
      ["保有率の差（pt）", diff(chosen?.gap)],
      ["観測数", groups.length - (chosen?.missing || 0)],
      ["欠測数", chosen?.missing || 0],
    ],
    canFocus: !!chosen,
    focusLabel: "選択した行",
    context:
      "二つの標本群を表す抽象的な点と透明な帯。観測のばらつきと空白を表す。",
    counts,
    names,
    chosen,
    total,
    top: rows.slice(0, 7).filter((r) => r.gap !== null),
  };
}

function GenomePlot({
  values: { counts, names, chosen: r, total, top },
  focus,
}) {
  if (focus)
    return (
      <>
        <Divider x={600} />
        {names.map((samples, g) => {
          const x = g ? 648 : 60,
            c = g ? blue : teal,
            labelled = samples.length <= 15,
            columns = labelled ? 5 : 20,
            n = r.n[g],
            yes = r.hits[g];
          return (
            <g key={g}>
              <Heading x={x}>
                {(g ? "B" : "A") + "群　・　" + samples.length + " 検体"}
              </Heading>
              <Label x={x} y={446} align="start" size={46} color={c} bold>
                {percent(yes, n)}
              </Label>
              <Label x={x + 486} y={443} size={18} color={ink}>
                {"保有 " +
                  yes +
                  "　/　観測 " +
                  n +
                  "　　欠測 " +
                  (samples.length - n)}
              </Label>
              <rect
                x={x}
                y={469}
                width="486"
                height="14"
                rx="5"
                fill="#e8eeef"
              />
              {n !== 0 && (
                <rect
                  x={x}
                  y={469}
                  width={(486 * yes) / n}
                  height="14"
                  rx="5"
                  fill={c}
                />
              )}
              <Txt x={x} y={542} size={17} color={muted}>
                検体別の記録
              </Txt>
              {samples.map(([s, v], i) => (
                <g
                  key={i}
                  transform={
                    "translate(" +
                    (x + (labelled ? 98 : 24.5) * (i % columns)) +
                    " " +
                    (564 + Math.floor(i / columns) * (labelled ? 43 : 26)) +
                    ")"
                  }
                >
                  <title>{s + " · " + (v ?? "NA")}</title>
                  {labelled && (
                    <Txt x={27} y={16} width={66} size={15} color={ink}>
                      {s}
                    </Txt>
                  )}
                  <rect
                    width="20"
                    height="20"
                    rx="4"
                    fill={v === null ? "#edbd63" : v ? c : "#e4ebee"}
                  />
                  {v === null && (
                    <path d="M5 15L15 5" stroke={ink} strokeWidth="1.5" />
                  )}
                  {v === 1 && <circle cx="10" cy="10" r="2.5" fill="white" />}
                </g>
              ))}
            </g>
          );
        })}
        <Note>
          色付きの点は保有、灰色は非保有、黄の斜線は欠測。各群で入力表の列順に左から並べています。観測数が0の場合はNAです。
        </Note>
      </>
    );
  const dir = [
    ["A群の方が高い", teal],
    ["B群の方が高い", blue],
    ["同じ保有率", "#597383"],
    ["比較不可", ochre],
  ];
  return (
    <>
      <Heading x={60}>保有率の差が大きい行</Heading>
      <circle cx={577} cy={368} r={7} fill={teal} />
      <Label x={628} y={374} color={teal} bold>
        A群
      </Label>
      <path d="M670 360l8 8-8 8-8-8z" fill={blue} />
      <Label x={723} y={374} color={blue} bold>
        B群
      </Label>
      <Divider x={773} />
      <Heading x={810} width={330}>
        対象全体の内訳
      </Heading>
      {top.length > 0 ? (
        <>
          {[0, 25, 50, 75, 100].map((t) => (
            <g key={t}>
              <Label x={250 + 3.5 * t} y={419} align="middle" size={15}>
                {t + "%"}
              </Label>
              <path
                d={"M" + (250 + 3.5 * t) + " 432 V" + (442 + 36 * top.length)}
                stroke={rule}
                strokeDasharray={t === 0 || t === 100 ? "" : "3 4"}
              />
            </g>
          ))}
          <Label x={736} y={419} size={15}>
            差（pt）
          </Label>
          {top.map((item, i) => {
            const y = 457 + i * 36,
              ax = 250 + (350 * item.hits[0]) / item.n[0],
              bx = 250 + (350 * item.hits[1]) / item.n[1];
            return (
              <g key={item.key}>
                <title>
                  {item.key +
                    "　A " +
                    percent(item.hits[0], item.n[0]) +
                    "　B " +
                    percent(item.hits[1], item.n[1])}
                </title>
                <Txt x={60} y={y + 6} size={17} width={161} color={ink} bold>
                  {item.key}
                </Txt>
                <line
                  x1={ax}
                  x2={bx}
                  y1={y}
                  y2={y}
                  stroke="#aebfcd"
                  strokeWidth={4}
                />
                <circle cx={ax} cy={y} r={ax === bx ? 10 : 8} fill={teal} />
                <path
                  transform={"translate(" + bx + " " + y + ")"}
                  d="M0-8L8 0 0 8-8 0Z"
                  fill={blue}
                  stroke="#fff"
                  strokeWidth="1.5"
                />
                <Label
                  x={736}
                  y={y + 6}
                  size={18}
                  color={item.gap > 0 ? teal : item.gap < 0 ? blue : muted}
                  bold
                >
                  {diff(item.gap)}
                </Label>
              </g>
            );
          })}
        </>
      ) : (
        <Txt x={60} y={506} size={18} width={676} color={muted}>
          両群に観測のある行がありません。
        </Txt>
      )}
      {dir.map(([label, c], i) => {
        const y = 487 + i * 56,
          offset = counts.slice(0, i).reduce((a, b) => a + b, 0);
        return (
          <g key={label}>
            <rect
              x={810 + (330 * offset) / Math.max(total, 1)}
              y={415}
              width={(330 * counts[i]) / Math.max(total, 1)}
              height={21}
              fill={c}
            />
            <rect x={810} y={y - 12} width="13" height="13" rx="3" fill={c} />
            <Txt x={836} y={y} size={17} color={ink} width={180}>
              {label}
            </Txt>
            <Label x={1140} y={y + 1} size={21} color={c} bold>
              {num(counts[i])}
            </Label>
          </g>
        );
      })}
      <Note>
        左図は保有率の差（A群 −
        B群）の絶対値順に最大7行を表示。どちらかの群で観測数が0の場合は比較できません。
      </Note>
    </>
  );
}

export function memoryAtlas(
  docs,
  index,
  list,
  selected,
  q,
  result,
  page,
  per,
  isSample,
) {
  const data = docs.map((d) => ({
    name: d.name,
    n: 0,
    total: 0,
    example: null,
  }));
  for (const r of index) data[r.doc].total++;
  for (const r of list) {
    const row = data[r.doc];
    row.n++;
    row.example ??= r;
  }
  const found = data.filter((r) => r.n).sort((a, b) => b.n - a.n);
  const extracts = result?.refs || list.slice(page * per, (page + 1) * per);
  return {
    kind: "memory",
    title: q.trim() ? "研究記録の検索結果" : "研究記録の内訳",
    subtitle: q.trim() ? "検索語　" + q.trim() : "資料ごとの抜粋数と最初の記述",
    metrics: [
      ["対象の資料", selected === -1 ? docs.length : 1],
      ["抜粋のある資料", found.length],
      ["抜粋数", num(list.length)],
    ],
    source: isSample
      ? "架空のサンプル"
      : selected === -1
        ? "選択した資料全体"
        : docs[selected]?.name,
    focusTitle: result?.question || "研究記録の抜粋",
    focusSubtitle: result
      ? "AIの回答と参照箇所　／　資料番号はAIに渡した順"
      : "検索結果の " + (page + 1) + " ページ目　／　掲載順",
    focusMetrics: [
      ["対象の抜粋", extracts.length],
      ["資料数", new Set(extracts.map((r) => r.doc)).size],
      ["表示する抜粋", Math.min(extracts.length, 4)],
    ],
    canFocus: !!extracts.length,
    focusLabel: result ? "回答と参照箇所" : "表示中の抜粋",
    context: "複数の研究ノート、紙片やしおりを重ねて、出典をたどる様子を描く。",
    found,
    extracts,
    result,
  };
}
function Extract({ r, i, x, y, width, color, lines = 2 }) {
  const location = (r.page ? "p." + r.page + "　" : "") + r.line + " 行";
  return (
    <g>
      <Numbered x={x + 16} y={y - 5} no={i + 1} color={color} />
      <Txt x={x + 47} y={y} width={width - 204} size={17} bold color={color}>
        {r.name}
      </Txt>
      <Label x={x + width} y={y} size={15}>
        {location}
      </Label>
      <Txt
        x={x + 47}
        y={y + 29}
        width={width - 49}
        lines={lines}
        size={16}
        color={ink}
      >
        {r.body}
      </Txt>
    </g>
  );
}
function MemoryPlot({ values: { found, extracts, result }, focus }) {
  if (focus && !result)
    return (
      <>
        <Heading x={60}>このページの先頭から最大4件</Heading>
        {extracts.slice(0, 4).map((r, i) => (
          <Extract
            r={r}
            key={i}
            x={60}
            y={426 + 82 * i}
            i={i}
            width={1080}
            color={palette[i]}
            lines={1}
          />
        ))}
        <Note>
          行番号は抽出後の本文中の位置です。長い抜粋は一部を省略しています。
        </Note>
      </>
    );
  if (focus)
    return (
      <>
        <Heading x={60}>AIの回答</Heading>
        <Divider x={583} />
        <Txt x={60} y={429} width={476} size={19} lines={10} color={ink}>
          {result.text}
        </Txt>
        <Heading x={623}>AIに渡した抜粋</Heading>
        {extracts.slice(0, 4).map((r, i) => (
          <Extract
            r={r}
            key={i}
            x={622}
            y={426 + i * 80}
            i={i}
            width={515}
            color={palette[i]}
            lines={1}
          />
        ))}
        <Note>
          回答と参照箇所は一部を省略しています。右側には先頭から最大4件を表示しています。引用番号と本文を元の資料でご確認ください。
        </Note>
      </>
    );
  const rows = found.slice(0, 6),
    step = Math.min(86, 288 / Math.max(1, rows.length));
  return (
    <>
      <Heading x={60}>資料別の抜粋数</Heading>
      <Label x={554} y={375} size={15}>
        該当件数
      </Label>
      <Divider x={586} />
      <Heading x={625}>上位の資料から</Heading>
      {rows.map(({ name, n, total }, i) => {
        const y = 426 + i * step;
        return (
          <g key={name}>
            <title>{name + "　" + num(n) + " / " + num(total) + " 件"}</title>
            <Numbered x={76} y={y - 3} no={i + 1} color={palette[i]} />
            <Txt x={108} y={y} width={294} size={17} color={ink} bold>
              {name}
            </Txt>
            <Label x={554} y={y} color={palette[i]} size={16} bold>
              {num(n)}
            </Label>
            <rect
              x={108}
              y={y + 10}
              width={446}
              height={9}
              rx={4}
              fill="#eff3f5"
            />
            <rect
              x={108}
              y={y + 10}
              width={(446 * n) / rows[0].n}
              height={9}
              rx={4}
              fill={palette[i]}
            />
          </g>
        );
      })}
      {rows.slice(0, 3).map(({ example }, i) => (
        <Extract
          key={i}
          r={example}
          i={i}
          x={624}
          y={427 + 104 * i}
          width={516}
          color={palette[i]}
        />
      ))}
      <Note>
        棒は該当する抜粋数が多い順に最大6資料を表示。右側は上位3資料で最初に該当した箇所です。行番号は本文抽出後の位置です。
      </Note>
    </>
  );
}

export function reviewAtlas(findings, role, reviews, name, text, refs) {
  const groups = kinds.map((k) => findings.filter((r) => r.kind === k));
  const samples = groups.flat().slice(0, 4),
    lines = text.split("\n");
  const active = reviews[role] ? role : Object.keys(reviews).at(-1);
  return {
    kind: "review",
    title: "投稿前の自動点検",
    source: name,
    subtitle: "原稿の数値、図表番号、未完成の記述、見出し語を確認",
    metrics: kinds.map((k, i) => [k, num(groups[i].length)]),
    focusTitle: active ? "AI査読　／　" + active : "原稿と点検結果の照合",
    focusSubtitle: active
      ? "AIコメントの抜粋と自動点検の結果"
      : "要確認、未照合、一致の順に最大4件を表示",
    focusMetrics: [
      ["原稿の文字数", num(text.length)],
      ["照合表の項目数", refs.length],
      ["AI査読済みの観点", Object.keys(reviews).length],
    ],
    canFocus: !!(samples.length || active),
    focusLabel: active ? "査読コメント" : "原稿と照合",
    context: "論文を推敲する机の上の紙と色鉛筆、校正箇所に置いたしおり。",
    counts: groups.map((g) => g.length),
    total: findings.length,
    samples: samples.map((r) => ({ ...r, excerpt: lines[r.line - 1] })),
    comment: reviews[active],
    partial: text.length > 4500,
  };
}
function Findings({ samples, showSource = false }) {
  return samples.slice(0, showSource ? 4 : 3).map((r, i) => {
    const x = showSource ? 618 : 633,
      y = 423 + i * (showSource ? 78 : 103),
      c = colors[kinds.indexOf(r.kind)];
    return (
      <g key={i}>
        {showSource && (
          <>
            <Label x={60} y={y} size={16} color={muted} align="start" bold>
              {r.line ? r.line + " 行目" : "行の指定なし"}
            </Label>
            <Txt x={60} y={y + 28} width={485} size={16} color={ink}>
              {r.excerpt || "対応する記述を確認できませんでした。"}
            </Txt>
          </>
        )}
        <rect x={x} y={y - 15} width={4} height="19" rx={2} fill={c} />
        <Txt x={x + 15} y={y} width={70} size={16} bold color={c}>
          {r.kind}
        </Txt>
        <Txt
          x={x + 90}
          y={y}
          width={showSource ? 405 : 304}
          size={18}
          color={ink}
          bold
        >
          {r.title}
        </Txt>
        {!showSource && !!r.line && (
          <Label x={1135} y={y} size={15}>
            {r.line + " 行目"}
          </Label>
        )}
        <Txt
          x={x + 15}
          y={y + 30}
          width={486}
          lines={showSource ? 1 : 2}
          size={16}
          color={muted}
        >
          {r.why}
        </Txt>
      </g>
    );
  });
}
function ReviewPlot({
  values: { samples, counts, total, comment, partial },
  focus,
}) {
  if (focus && !comment)
    return (
      <>
        <Heading x={60}>原稿の該当行</Heading>
        <Divider x={580} />
        <Heading x={618}>自動点検の結果</Heading>
        <Findings samples={samples} showSource />
        <Note>
          行番号は抽出後の位置です。長い行や説明の後半は省略しています。判定は本文と照合表でご確認ください。
        </Note>
      </>
    );
  return (
    <>
      {focus ? (
        <>
          <Heading x={60}>AIの指摘</Heading>
          <Txt x={60} y={426} width={494} lines={10} size={19} color={ink}>
            {comment}
          </Txt>
        </>
      ) : (
        <>
          <Heading x={60}>点検項目の内訳</Heading>
          <g transform="translate(192 540)">
            <circle r="99" fill="none" stroke={rule} strokeWidth="24" />
            {counts.map((n, i) => {
              const arc = 2 * Math.PI * 99,
                start = counts.slice(0, i).reduce((a, b) => a + b, 0);
              return (
                n > 0 && (
                  <circle
                    key={i}
                    r="99"
                    fill="none"
                    transform="rotate(-90)"
                    stroke={colors[i]}
                    strokeWidth="24"
                    strokeDasharray={(arc * n) / total + " " + arc}
                    strokeDashoffset={(-arc * start) / total}
                  />
                )
              );
            })}
            <Label
              x={0}
              y={4}
              align="middle"
              color={ink}
              size={total > 9999 ? 29 : 42}
              bold
            >
              {num(total)}
            </Label>
            <Label x={0} y={36} align="middle">
              点検項目
            </Label>
          </g>
          {counts.map((n, i) => (
            <g key={i} transform={"translate(357 " + (489 + 56 * i) + ")"}>
              <circle r="6" fill={colors[i]} />
              <Label x={19} y={6} size={17} align="start" color={ink}>
                {kinds[i]}
              </Label>
              <Label x={186} y={7} size={20} bold color={colors[i]}>
                {num(n)}
              </Label>
            </g>
          ))}
        </>
      )}
      <Divider x={592} />
      <Heading x={632}>自動点検から最大3件</Heading>
      {samples.length ? (
        <Findings samples={samples} />
      ) : (
        <Txt x={632} y={429} color={muted}>
          自動点検で該当する項目はありません。
        </Txt>
      )}
      <Note>
        {focus
          ? (partial
              ? "AIの対象は冒頭3,000字と末尾1,500字です。"
              : "AIが読んだ原稿は4,500字以内です。") +
            "コメントの一部を掲載しています。元の原稿でご確認ください。"
          : "右側は要確認、未照合、一致の順です。未照合には表記の違いや抜粋による省略も含みます。外部文献は照合していません。"}
      </Note>
    </>
  );
}

export function AtlasPanel({ values, focus }) {
  const Plot = { genome: GenomePlot, memory: MemoryPlot, review: ReviewPlot }[
    values.kind
  ];
  return Plot ? <Plot values={values} focus={focus} /> : null;
}
