import { useLayer, FolderMark } from "./layers";
import React, { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Download, ChartNoAxesCombined, Copy, X, Sparkles } from "lucide-react";
import { useApp, apps, trial, api, copy, Busy, Upload } from "./ui";
import { saveTree } from "./figureutils";
import { Txt, fit, face } from "./atlasText";
import { PlotPanel } from "./plotPanels";
import { AtlasPanel } from "./atlasPanels";
import { Check, ZoomIn, ZoomOut, RotateCcw } from "lucide-react";

import "./visual.css";
const ink = "#182c42",
  mute = "#546b7f",
  line = "#dee7eb";
function Bars({ paper, accent, data, max, y = 423, step = 43 }) {
  return data.map(([key, n], i) => (
    <g key={i} transform={"translate(60 " + (y + i * step) + ")"}>
      <Txt x={0} y={6} size={16} width={176}>
        {key}
      </Txt>
      <rect x="186" y="-8" width="248" height="14" rx="4" fill="#edf1f6" />
      <rect
        x="186"
        y="-8"
        width={(248 * n) / Math.max(max, 1)}
        height="14"
        rx="4"
        fill={i % 2 ? (paper ? "#727bc9" : "#3e9f98") : accent}
      />
      <text x="490" y="6" fontWeight="bold" textAnchor="end" fontSize="17">
        {n}
      </text>
    </g>
  ));
}
function Panel({ values, focus, paper, accent }) {
  if (paper) {
    const { topics, months, total, p, d } = values;
    if (focus) {
      const text = d.summaries[p.uid] || p.abstract;
      return (
        <>
          <Txt y={372} bold size={22}>
            {d.summaries[p.uid] ? "AI読解メモ（抜粋）" : "抄録（抜粋）"}
          </Txt>
          <Txt y={418} width={496} lines={11} size={19} color={mute}>
            {text || "抄録なし"}
          </Txt>
          <Txt x={635} y={372} bold size={22}>
            研究テーマとの接点
          </Txt>
          <Txt x={635} y={416} color={accent} bold width={494} lines={2}>
            {p.topics.join("  /  ") || "未分類"}
          </Txt>
          <Txt x={635} y={501} bold size={17}>
            タイトル・抄録の一致語
          </Txt>
          <Txt x={635} y={536} lines={2} color={mute}>
            {[...p.ti, ...p.ab].join(" / ") || "なし"}
          </Txt>
          <Txt x={635} y={625} bold size={17}>
            {d.ratings[p.uid] ? "AI評価の理由" : "著者"}
          </Txt>
          <Txt x={635} y={660} lines={3} size={17} color={mute}>
            {d.ratings[p.uid]?.why || p.authors}
          </Txt>
        </>
      );
    }
    const m = Math.max(...months.map((x) => x[1]), 1),
      step = 490 / Math.max(months.length, 1);
    return (
      <>
        <Txt y={372} bold size={22}>
          ウォッチテーマ別の件数
        </Txt>
        <Bars
          paper={paper}
          accent={accent}
          data={topics.slice(0, 7)}
          max={Math.max(1, ...topics.map((a) => a[1]))}
        />
        <Txt y={737} size={15} color={mute}>
          {(topics.length > 7 ? "上位7テーマ。" : "") +
            "同じ論文が複数のテーマに該当する場合があります。"}
        </Txt>
        <Txt x={635} y={372} bold size={22}>
          公開月別の件数
        </Txt>
        <Txt x={635} y={405} size={16} color={mute}>
          {months.length
            ? months[0][0] +
              " 〜 " +
              months.at(-1)[0] +
              "　表示中の論文のうち直近12か月分"
            : "公開月の記録なし"}
        </Txt>
        {[0, 0.5, 1].map((f) => (
          <path
            key={f}
            d={"M635 " + (660 - f * 200) + "h490"}
            stroke={line}
            strokeDasharray={f ? "4 5" : null}
          />
        ))}
        {months.map(([key, n], i) => (
          <g
            key={key}
            transform={"translate(" + (635 + (i + 0.5) * step) + " 660)"}
            textAnchor="middle"
          >
            <rect
              x={-step * 0.31}
              y={(-200 * n) / m}
              width={step * 0.62}
              height={(200 * n) / m}
              fill={n === m ? "#00897e" : "#a4b3e8"}
              rx={4}
            />
            <text y={(-200 * n) / m - 10} fontSize="16" fontWeight="bold">
              {n}
            </text>
            <text y="27" fontSize="15" fill={mute}>
              {key.slice(5)}
            </text>
            {(i === 0 || key.endsWith("-01")) && (
              <text y="52" fontSize="15" fill={mute}>
                {key.slice(0, 4)}
              </text>
            )}
          </g>
        ))}
      </>
    );
  }
  const { matrix, labels, counts, total, record } = values;
  return (
    <>
      <Txt y={372} bold size={22}>
        記録がある行数
      </Txt>
      <Bars data={counts} max={total} paper={paper} accent={accent} />
      <Txt y={737} size={15} color={mute}>
        0 や False も記録に含みます。機能の確度は示しません。
      </Txt>
      <Txt x={635} y={372} bold size={22}>
        {focus ? "選択した行の根拠" : "候補ごとの記録状況"}
      </Txt>
      {focus ? (
        record.map(([key, s], i) => (
          <g key={key} transform={"translate(635 " + (417 + i * 47) + ")"}>
            <circle cx="6" cy="-4" r="5" fill={s ? accent : "#d5dfe6"} />
            <Txt x={22} y={1} size={16} bold width={112}>
              {key}
            </Txt>
            <Txt x={143} y={1} size={15} width={354} lines={2} color={mute}>
              {s || "記録なし"}
            </Txt>
          </g>
        ))
      ) : (
        <>
          {labels.map((key, j) => (
            <text
              key={key}
              transform={"translate(" + (786 + j * 51) + " 451) rotate(-38)"}
              fontSize={14}
              fill={mute}
            >
              {key}
            </text>
          ))}
          {matrix.map(({ id, mask }, i) => (
            <g key={i} transform={"translate(635 " + (477 + i * 30) + ")"}>
              <Txt x={0} y={4} size={15} width={124}>
                {id}
              </Txt>
              {mask.map((b, j) => (
                <rect
                  key={j}
                  x={136 + j * 51}
                  y="-13"
                  width="40"
                  height="21"
                  rx={4}
                  fill={b ? accent : "#eaf0f3"}
                />
              ))}
            </g>
          ))}
          <Txt x={635} y={737} size={15} color={mute}>
            {"先頭" + matrix.length + "行　濃色は記録あり、淡色は記録なし"}
          </Txt>
        </>
      )}
    </>
  );
}
function summarize(props, paper) {
  if (paper) {
    const { rows, d, p } = props,
      counts = new Map(),
      months = [];
    for (const a of rows) {
      const key = a.date?.slice(0, 7);
      if (/^\d{4}-\d\d$/.test(key)) counts.set(key, 1 + (counts.get(key) || 0));
    }
    const last = [...counts.keys()].sort().at(-1);
    if (last) {
      const [year, m] = last.split("-").map(Number);
      for (let i = 11; i >= 0; i--) {
        const key = new Date(Date.UTC(year, m - 1 - i, 1))
          .toISOString()
          .slice(0, 7);
        months.push([key, counts.get(key) || 0]);
      }
    }
    return {
      p,
      d,
      total: rows.length,
      months,
      topics: [...new Set(rows.flatMap((a) => a.topics))]
        .map((k) => [k, rows.filter((a) => a.topics.includes(k)).length])
        .sort((a, b) => b[1] - a[1]),
      stats: [
        [rows.length, "論文"],
        [rows.filter((a) => a.oa).length, "オープンアクセス"],
        [rows.filter((a) => a.tool).length, "ブログ候補"],
      ],
    };
  }
  const { shown, groups, details, rows, map, evid } = props,
    labels = groups.map((g) => g[1]),
    counts = labels.map((k) => [k, 0]),
    matrix = [];
  for (const item of shown) {
    const mask = groups.map(([k], j) => {
      const present = details(rows[item.i], map, k).length > 0;
      if (present) counts[j][1]++;
      return present;
    });
    if (matrix.length < 8) matrix.push({ id: item.id, mask });
  }
  return {
    counts,
    total: shown.length,
    labels,
    matrix,
    record: labels.map((k) => [
      k,
      Object.entries(evid[k])
        .map(([f, v]) => f + "  " + v)
        .join(" / "),
    ]),
    stats: [
      [shown.length, "候補の行数"],
      [
        map.product.length ? shown.filter((a) => a.unknown).length : "—",
        "機能未知の行",
      ],
      [counts[0][1], "ドメイン記録あり"],
    ],
  };
}

const editionsFor = (accent) => [
  ["海図", "#092636", "#b3e8db", "#fbfffe", "#cae0e3", "#ef9050"],
  ["生成り", "#f6f1e5", "#91502e", "#1c3340", "#455965", "#b64c2b"],
  ["白紙", "#ffffff", accent, "#132e41", "#4f6575", accent],
];
const cache = new Map();
export function artFor(index) {
  if (cache.has(index)) return cache.get(index);
  const pending = (async () => {
    const im = new Image();
    im.src =
      index === 9
        ? "/paper.webp"
        : index === 10
          ? "/protein.webp"
          : "/plates.webp";
    await im.decode();
    const c = document.createElement("canvas"),
      ctx = c.getContext("2d");
    if (index >= 9) {
      c.width = im.naturalWidth;
      c.height = im.naturalHeight;
      ctx.drawImage(im, 0, 0);
    } else {
      const cell = im.naturalWidth / 3,
        x = cell * (index % 3),
        y = cell * Math.floor(index / 3);
      c.width = c.height = Math.ceil(cell);
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, c.width, c.height);
      const offset = index === 8 ? -19 : index === 5 ? -21 : 0;
      ctx.drawImage(
        im,
        x + 1,
        y + offset,
        cell - 2,
        cell - 1,
        c.width * 0.025,
        c.height * 0.025,
        c.width * 0.95,
        c.height * 0.95,
      );
    }
    return c.toDataURL();
  })();
  cache.set(index, pending);
  pending.catch(() => cache.delete(index));
  return pending;
}
function describe(props, paper) {
  if (props.values) return props.values;
  const { p, d, current, demo } = props,
    v = summarize(props, paper);
  return {
    ...v,
    title: paper ? "文献の分布と研究テーマ" : "タンパク質の注釈状況",
    subtitle: props.context,
    metrics: v.stats.map(([n, k]) => [k, n]),
    focusTitle: paper ? p.title : current.id,
    focusSubtitle: paper ? [p.journal, p.date].join("   /   ") : current.title,
    focusMetrics: paper
      ? [
          ["語句の一致度 / 100", p.score],
          ["AI 関連度 / 100", d.ratings[p.uid]?.score ?? "—"],
          ["オープンアクセス", p.oa ? "OA" : "—"],
        ]
      : [
          ["記録がある項目", v.record.filter((x) => x[1]).length + " / 7"],
          ["比較対象の行数", v.total],
          ["機能未知フィルター", current.unknown ? "該当" : "—"],
        ],
    focusLabel: paper ? "選択した論文" : "選択した候補",
    canFocus: true,
    source: paper
      ? "Europe PMC  /  初回公開日で集計"
      : demo
        ? "サンプルデータ（架空）"
        : "入力表  /  " + props.context,
    context: paper
      ? "開いた文献と、研究テーマを代表するモチーフ。" +
        v.topics
          .slice(0, 3)
          .map(([k]) => k)
          .join("、")
      : "抽象的なタンパク質のリボンと記録項目のイメージ。" +
        v.counts
          .filter((x) => x[1])
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map((x) => x[0])
          .join("、"),
  };
}
const subjects = [
  "二色の細密版画。藍と青緑、わずかな朱色。細い線と点描で立体感を表す。",
  "余白を活かした水彩画。青緑と墨色、細いペン画、自然な陰影。",
  "半透明の色ガラスの彫刻。柔らかな拡散光。深い青と琥珀色。",
];
function Poster(props) {
  const app = useApp(),
    paper = app === "paper",
    accent = apps[app][3],
    soft = paper
      ? "#eff1ff"
      : app === "protein"
        ? "#e6f6f1"
        : "color-mix(in srgb, var(--a) 8%, white)",
    editions = editionsFor(accent);
  const [values] = useState(() => describe(props, paper));
  const [feedback, message] = useState("");
  React.useEffect(() => {
    const tell = (e) => message(String(e.detail.msg));
    window.addEventListener("notify", tell);
    return () => window.removeEventListener("notify", tell);
  }, []);
  const [focus, mode] = useState(false),
    [sliding, slide] = useState(false),
    [titles, setTitles] = useState(["", ""]),
    [edition, select] = useState(0),
    [art, illustrate] = useState(""),
    [requested, request] = useState(null),
    [asset, choose] = useState(Object.keys(apps).indexOf(app)),
    [busy, working] = useState(false),
    [show, toggle] = useState(false),
    [error, warn] = useState(""),
    [key, enter] = useState(""),
    [prompt, edit] = useState(""),
    [medium, change] = useState(0),
    [zoom, magnify] = useState(false),
    [noArt, hide] = useState(false);
  const ref = useRef(),
    dialog = useRef(),
    viewport = useRef();
  const who = apps[app][0],
    header = focus ? values.focusTitle : values.title,
    sub = focus ? values.focusSubtitle : values.subtitle,
    stats = focus ? values.focusMetrics : values.metrics;
  const heading = titles[+focus] || header;
  const multi = fit(heading, 737, 36, 2, true).length > 1;
  const source =
    paper && focus
      ? props.p.doi
        ? "DOI  " + props.p.doi
        : props.p.url
      : values.source;
  const [name, bg, highlight, fg, dim, spot] = editions[edition];
  const mainIdx = Object.keys(apps).indexOf(app);
  const [embedded, embed] = useState("");
  const closeLayer = useLayer(dialog, props.origin, props.close);
  React.useEffect(() => {
    let active = true;
    embed("");
    artFor(asset)
      .then((url) => {
        if (active) embed(url);
      })
      .catch(() => {
        if (active) {
          hide(true);
          warn("挿絵の読み込みに失敗しました。再度選択してください。");
        }
      });
    return () => {
      active = false;
    };
  }, [asset]);
  function makePrompt(style = medium, detail = focus) {
    const context =
      paper && detail
        ? "論文のモチーフを一つ。主題：" +
          props.p.title +
          "。キーワード：" +
          props.p.ti.concat(props.p.ab).join("、")
        : values.context;
    const metrics = (detail ? values.focusMetrics : values.metrics)
      .map(([label]) => label)
      .join("・");
    edit(
      (
        "科学雑誌の正方形の挿絵。" +
        subjects[style] +
        "白地に一つの主役を置き、四辺に余白を残す。" +
        context +
        " 図の観点は「" +
        metrics +
        "」。これらの文字、数値、グラフ、模式矢印は描かず、テーマのみ象徴的に表現する。観察事実、因果関係や特定の構造を捏造しない。"
      ).slice(0, 2400),
    );
  }
  function switchView(i) {
    if (focus === !!i) return;
    slide(true);
    mode(!!i);
    if (show) makePrompt(medium, !!i);
    else edit("");
    enter("");
    warn("");
    viewport.current?.scrollTo(0, 0);
  }
  async function generate() {
    if (trial || busy || !key.trim() || !prompt.trim()) return;
    working(true);
    warn("");
    try {
      const { png } = await api("illustration", { key: key.trim(), prompt });
      illustrate("data:image/png;base64," + png);
      hide(false);
      toggle(false);
      request(true);
    } catch (e) {
      warn(e.message);
    } finally {
      enter("");
      working(false);
    }
  }
  async function read(f) {
    if (
      !["image/png", "image/jpeg", "image/webp"].includes(f.type) ||
      f.size > 10000000
    )
      throw Error("10 MB以下のPNG、JPEG、WebPを指定してください。");
    const data = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(f);
    });
    const im = new Image();
    im.src = data;
    await im.decode();
    illustrate(data);
    hide(false);
    request(false);
    warn("");
  }
  const src = art || embedded;
  const artType = art && !requested ? "手元の挿絵" : "GPT Image";
  const label =
    artType +
    "  /  " +
    (app === "protein"
      ? "参考イメージ・構造予測ではありません"
      : "参考イメージ");
  const number = String(mainIdx + 1).padStart(2, "0");
  function render() {
    return (
      <svg
        ref={ref}
        width="1200"
        height="800"
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 1200 800"
        fontFamily={face}
        fill={ink}
        role="img"
        aria-label={heading}
      >
        <rect width="1200" height="800" fill="#fff" />
        <rect width="1200" height="321" fill={bg} />
        <path stroke={spot} d="M60 47h36" strokeWidth="4" />
        <text
          x="112"
          y="53"
          fill={highlight}
          fontSize="16"
          letterSpacing="2.3"
          fontWeight="bold"
        >
          {who.toUpperCase() + "   /   " + (focus ? "DETAIL" : "OVERVIEW")}
        </text>
        <Txt
          y={multi ? 104 : 124}
          size={36}
          width={737}
          lines={2}
          color={fg}
          bold
        >
          {heading}
        </Txt>
        <Txt y={multi ? 191 : 172} size={18} width={737} color={dim}>
          {sub}
        </Txt>
        <path
          stroke={dim}
          strokeOpacity=".34"
          d="M60 213H792 M304 234v56 M552 234v56"
        />
        {stats.map(([k, v], i) => (
          <g
            key={i}
            transform={"translate(" + (60 + i * 248 + (i ? 14 : 0)) + " 0)"}
          >
            <Txt x={0} y={260} width={222} size={33} bold color={highlight}>
              {String(v ?? "—")}
            </Txt>
            <Txt x={0} y={291} width={222} size={16} color={dim}>
              {k}
            </Txt>
          </g>
        ))}
        {!noArt && src && (
          <g>
            <circle cx="981" cy="148" r="136" fill="#ffffff" />
            <circle
              cx="981"
              cy="148"
              r="142"
              stroke={highlight}
              strokeWidth="1"
              strokeOpacity=".42"
              fill="none"
              strokeDasharray="1 6"
            />
            <defs>
              <clipPath id="round-plate">
                <circle cx="981" cy="148" r="135" />
              </clipPath>
            </defs>
            <image
              clipPath="url(#round-plate)"
              x={asset === 0 && !art ? 856 : 866}
              y={asset === 0 && !art ? 23 : 33}
              width={asset === 0 && !art ? 250 : 230}
              height={asset === 0 && !art ? 250 : 230}
              xlinkHref={src}
              preserveAspectRatio="xMidYMid meet"
            />
            <text x="981" y="308" fill={dim} fontSize="13" textAnchor="middle">
              {label}
            </text>
          </g>
        )}
        {noArt && (
          <g>
            <path d="M862 44h272M862 271h272" stroke={dim} strokeOpacity=".4" />
            <text
              x="998"
              y="214"
              textAnchor="middle"
              fill={highlight}
              fontSize="152"
              fontFamily="Georgia, serif"
            >
              {number}
            </text>
          </g>
        )}
        <path d="M0 321H1200 M60 756H1140" stroke={line} strokeWidth="1.6" />
        {paper || app === "protein" ? (
          <>
            <path d="M594 355V739" stroke={line} strokeWidth="1.6" />
            <Panel
              values={values}
              focus={focus}
              paper={paper}
              accent={accent}
            />
          </>
        ) : app === "figure" || app === "tree" ? (
          <PlotPanel values={values} focus={focus} />
        ) : (
          <AtlasPanel values={values} focus={focus} />
        )}
        <Txt y={783} size={14} width={944} color={mute}>
          {source}
        </Txt>
        <text
          x="1140"
          y="783"
          textAnchor="end"
          fill={mute}
          fontSize="14"
          fontFamily="Georgia,serif"
        >
          Research Desk　{number}
        </text>
      </svg>
    );
  }
  return createPortal(
    <dialog
      className={"visualveil " + app}
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) closeLayer();
      }}
      aria-label="研究図解"
      style={{
        "--a": accent,
        "--soft": soft,
        "--mut": mute,
        "--bd": line,
        "--line": line,
      }}
    >
      <div className="visualbox">
        <div className="visualhead">
          <div className="row">
            <ChartNoAxesCombined size={20} />
            <h2>結果の図解</h2>
          </div>
          <div
            className="visualtabs"
            role="group"
            aria-label="図解の内容"
            data-tab={+focus}
          >
            {["一覧の集計", values.focusLabel].map((s, i) => (
              <button
                key={i}
                disabled={busy || (!!i && !values.canFocus)}
                aria-pressed={focus === !!i}
                onClick={() => switchView(i)}
              >
                {s}
              </button>
            ))}
          </div>
          <button
            className="icon"
            aria-label="図解を閉じる"
            disabled={busy}
            onClick={closeLayer}
          >
            <X size={20} />
          </button>
        </div>
        <div className="visualwrap">
          <div className="proof">
            <div className="visualcanvas" ref={viewport}>
              <div
                key={+focus}
                className={"sheet" + (zoom ? " full" : "")}
                data-shift={sliding ? (focus ? "next" : "prev") : undefined}
              >
                {render()}
              </div>
            </div>
            <div className="proofbar row between">
              <small>
                {who}　 /　 {name}
              </small>
              <button className="btn small" onClick={() => magnify(!zoom)}>
                {zoom ? <ZoomOut /> : <ZoomIn />}
                {zoom ? "全体を表示" : "拡大して確認"}
              </button>
            </div>
          </div>
          <div className="visualside stack">
            <label className="field">
              見出し
              <input
                maxLength="160"
                value={titles[+focus]}
                placeholder={header}
                onChange={(e) =>
                  setTitles(
                    titles.map((v, i) => (i === +focus ? e.target.value : v)),
                  )
                }
              />
            </label>
            <div className="field">
              配色
              <div className="editions">
                {editions.map(([n, b, h], i) => (
                  <button
                    key={n}
                    onClick={() => select(i)}
                    aria-pressed={edition === i}
                  >
                    <span style={{ background: b, color: h }}>
                      {i === edition && <Check size={16} />}
                    </span>
                    {n}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <div className="row between">
                <h3>挿絵</h3>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={noArt}
                    onChange={(e) => hide(e.target.checked)}
                  />
                  非表示
                </label>
              </div>
              <div className="proof-arts">
                {[
                  ...new Set([
                    mainIdx,
                    ...(paper ? [9] : app === "protein" ? [10] : []),
                    7,
                    8,
                    ...(paper || app === "protein"
                      ? []
                      : [mainIdx === 1 ? 4 : 1]),
                  ]),
                ].map((i) => (
                  <button
                    key={i}
                    disabled={busy}
                    aria-label={
                      [
                        "DNA",
                        "文献",
                        "リボン",
                        "分岐",
                        "研究ノート",
                        "プリズム",
                        "校正",
                        "珪藻",
                        "顕微鏡",
                        "文献の水彩画",
                        "リボンの水彩画",
                      ][i]
                    }
                    aria-pressed={!noArt && !art && asset === i}
                    onClick={() => {
                      warn("");
                      choose(i);
                      illustrate("");
                      hide(false);
                    }}
                  >
                    <span
                      className="plate-art"
                      style={
                        i < 9
                          ? {
                              "--x": (i % 3) * 50 + "%",
                              "--y":
                                (i === 5 ? 47.5 : Math.floor(i / 3) * 50) + "%",
                            }
                          : {
                              backgroundImage:
                                "url(/" +
                                (i === 9 ? "paper" : "protein") +
                                ".webp)",
                              backgroundSize: "contain",
                            }
                      }
                    />
                  </button>
                ))}
              </div>
            </div>
            <button
              className="btn"
              onClick={() => {
                if (!show && !prompt) makePrompt();
                toggle(!show);
                enter("");
              }}
              disabled={busy}
              aria-expanded={show}
            >
              <Sparkles />
              GPT Image で変更
            </button>
            {show && (
              <div className="stack promptbox">
                <div className="visualtabs" data-tab={medium}>
                  {["銅版画", "水彩", "ガラス"].map((s, i) => (
                    <button
                      disabled={busy}
                      key={s}
                      aria-pressed={medium === i}
                      onClick={() => {
                        change(i);
                        makePrompt(i);
                      }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <label className="field">
                  生成する内容
                  <textarea
                    value={prompt}
                    disabled={busy}
                    rows={5}
                    onChange={(e) => edit(e.target.value)}
                    maxLength={2400}
                  />
                </label>
                <button className="btn small" onClick={() => copy(prompt)}>
                  <Copy />
                  指示文をコピー
                </button>
                {feedback && <small role="status">{feedback}</small>}
                <button
                  className="btn small"
                  disabled={busy}
                  onClick={() => makePrompt()}
                >
                  <RotateCcw />
                  結果から指示文を作る
                </button>
                <p className="hint">
                  ChatGPTでこの指示文から画像を作り、「手元の画像に変更」で読み込めます。未公開情報は送信前に削除してください。
                </p>
                {trial ? (
                  <p className="hint">
                    試用版ではAPIキーによる有料生成は無効です。
                  </p>
                ) : (
                  <>
                    <label className="field">
                      OpenAI API キー（保存しません）
                      <input
                        type="password"
                        disabled={busy}
                        autoComplete="off"
                        placeholder="sk-…"
                        value={key}
                        onChange={(e) => enter(e.target.value)}
                      />
                    </label>
                    <p className="hint">
                      ボタンを押すと上の指示文をOpenAIへ送り、API利用料が発生します。
                    </p>
                    <button
                      className="primary"
                      disabled={busy || !prompt.trim() || !key.trim()}
                      onClick={generate}
                    >
                      {busy ? (
                        <Busy text="画像を生成中…" />
                      ) : (
                        "送信して1枚生成（有料）"
                      )}
                    </button>
                  </>
                )}
              </div>
            )}
            {!busy && (
              <Upload
                accept="image/png,image/jpeg,image/webp"
                onFile={async (f) => {
                  try {
                    await read(f);
                  } catch (e) {
                    warn(e.message);
                  }
                }}
              >
                手元の画像に変更
              </Upload>
            )}
            {art && (
              <button
                className="btn"
                onClick={() => {
                  illustrate("");
                  choose(mainIdx);
                  hide(false);
                }}
              >
                標準の挿絵に戻す
              </button>
            )}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <div className="proofsave stack">
              <p className="hint">
                数値と文字は元データから描画し、長い記述は省略します。挿絵は参考イメージです。
              </p>
              <div className="two">
                {["png", "svg"].map((f) => (
                  <button
                    className={f === "png" ? "primary" : "btn"}
                    disabled={busy || (!noArt && !src)}
                    key={f}
                    onClick={() =>
                      saveTree(
                        ref.current,
                        f,
                        who.replaceAll(" ", "") +
                          (focus ? "-profile" : "-overview"),
                      ).catch((e) => warn(e.message))
                    }
                  >
                    <Download />
                    {f.toUpperCase()}
                  </button>
                ))}
              </div>
              <small>PNG 3600 × 2400 px　/　SVG 編集用</small>
            </div>
          </div>
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
export function Visual(props) {
  const app = useApp();
  const [open, set] = useState(null);
  return (
    <>
      <button
        aria-haspopup="dialog"
        className="btn visualize"
        disabled={
          props.disabled ||
          props.values?.disabled ||
          (app === "paper"
            ? !props.rows.length || !props.p
            : app === "protein"
              ? !props.current
              : !props.values)
        }
        onClick={(e) => set(e.currentTarget)}
      >
        <FolderMark />
        結果を図解
      </button>
      {open && (
        <Poster key={app} {...props} origin={open} close={() => set(null)} />
      )}
    </>
  );
}
