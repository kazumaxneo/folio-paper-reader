import {FolioHome} from "./readers";
import { WorkArea } from "./studio";
import { useActivity } from "./activity";
import { LiquidDeck, MotionButton } from "./liquid";
import React, { useEffect, useState, useRef } from "react";
import Papa from "papaparse";
import {
  Grid2X2,
  Dna,
  Library,
  ClipboardCheck,
  Radar,
  Orbit,
  Network,
  ChartScatter,
  ChevronDown,
  CircleHelp,
  ArrowUpRight,
  X,
  Check,
  AlertCircle,
  FileUp,
  LoaderCircle,
  Sparkles,
  Copy,
  Download,
  HardDrive,
  Undo2,
  Redo2,
  ChevronLeft,
  ChevronRight,
  BookOpen,
} from "lucide-react";
export const trial =
  globalThis.document?.body?.hasAttribute("data-expires") ||
  (location.hostname !== "127.0.0.1" && location.hostname !== "localhost");
export const apps = {paper:["Paper Radar",Radar,"文献ライブラリ","#5954dc"]};
export const app="paper";
export const AppContext = React.createContext(app);
export const useApp = () => React.useContext(AppContext);
export function notice(msg, bad = false) {
  window.dispatchEvent(new CustomEvent("notify", { detail: { msg, bad } }));
}
export const fail = (e) => notice(e.message || String(e), true);
export async function api(path, d = {}, blob = false) {
  let res;
  try {
    res = await fetch("/radar/" + path, {
      method: "POST",
      headers: {
        "X-Desk": "1",
        "Content-Type":
          d instanceof File ? "application/octet-stream" : "application/json",
      },
      body: d instanceof File ? d : JSON.stringify(d),
    });
  } catch {
    throw Error("接続が切れました。アプリを再起動してください。");
  }
  if (!res.ok)
    throw Error(
      (await res.json().catch(() => ({}))).error || "処理に失敗しました。",
    );
  return blob ? res.blob() : res.json();
}
export const ask = async (prompt, data, q = "", json = false) =>
  (
    await api("ask", {
      prompt,
      data: typeof data === "string" ? data : JSON.stringify(data),
      q,
      json,
    })
  ).text;
export function save(file, data, type = "text/plain;charset=utf-8") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    data instanceof Blob ? data : new Blob([data], { type }),
  );
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export const csv = (file, rows) =>
  rows.length
    ? save(
        file,
        "\uFEFF" +
          Papa.unparse(rows, {
            escapeFormulae: /^(?:[=+@\t\r]|-(?!\d*\.?\d+(?:[eE][+-]?\d+)?$))/,
          }),
        "text/csv;charset=utf-8",
      )
    : notice("対象がありません。", true);
export const copy = async (s) => {
  try {
    await navigator.clipboard.writeText(s);
    notice("コピーしました");
  } catch {
    notice("テキストを選んでコピーしてください", true);
  }
};
export function fieldNames(rows) {
  return Object.keys(rows?.[0] || {});
}
export const num = (v) =>
  v !== null &&
  v !== undefined &&
  String(v).trim() !== "" &&
  Number.isFinite(Number(v));
export const match = (cols, r, alt = "") => cols.find((x) => r.test(x)) || alt;
export const getNums = (rows) =>
  fieldNames(rows).filter((c) => {
    const list = rows
      .slice(0, 250)
      .map((r) => r[c])
      .filter((v) => v && !/^(?:n\/?a|nan|null|[-.])$/i.test(v));
    return list.length > 0 && list.filter(num).length / list.length >= 0.9;
  });
export async function readText(file) {
  if (file.size > 50000000) throw Error("50 MB以内のファイルにしてください。");
  const buf = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder("shift-jis").decode(buf);
  }
}
export function rowObjects(matrix) {
  let i = matrix.findIndex(
    (r) =>
      r?.length > 1 &&
      r.some((x) => String(x).trim()) &&
      (!String(r[0]).startsWith("#") || /^#\s*sequence|^#\s*id/i.test(r[0])),
  );
  if (i < 0) throw Error("見出しを含む2列以上の表が必要です。");
  let keys = matrix[i].map(
    (a, j) => String(a).trim().replace(/^#\s*/, "") || "Column " + (j + 1),
  );
  const extra = matrix.findIndex(
    (row, j) => j > i && row.slice(keys.length).some((x) => String(x).trim()),
  );
  if (extra !== -1)
    throw Error(
      "見出しより列が多い行があります（表の" +
        (extra + 1) +
        "行目）。区切り文字と引用符を確認してください。",
    );
  if (new Set(keys).size !== keys.length)
    throw Error("重複した列名を修正してください。");
  const rows = matrix
    .slice(i + 1)
    .filter(
      (row) =>
        row.some((x) => String(x).trim()) && !String(row[0]).startsWith("##"),
    )
    .map((row) =>
      Object.fromEntries(
        keys.map((key, j) => [key, String(row[j] ?? "").trim()]),
      ),
    );
  if (!rows.length) throw Error("表にデータ行がありません。");
  Object.defineProperty(rows, "headerOrder", { value: keys });
  return rows;
}
export async function table(file) {
  if (!file) return;
  if (/\.xlsx$/i.test(file.name)) {
    const sheets = await api("excel", file);
    if (!sheets.length) throw Error("読み込めるシートがありません。");
    const sel =
      sheets.length === 1
        ? "1"
        : prompt(
            "読み込むシートの番号を選択\n" +
              sheets.map(([n], i) => i + 1 + ". " + n).join("\n"),
            "1",
          );
    if (!sheets[Number(sel) - 1]) throw Error("シートが選択されていません。");
    return rowObjects(sheets[Number(sel) - 1][1]);
  }
  const t = await readText(file);
  const p = Papa.parse(t, {
    delimiter: /\.(tsv|tab)$/i.test(file.name) ? "\t" : "",
    skipEmptyLines: "greedy",
  });
  if (p.errors.some((e) => e.type === "Quotes"))
    throw Error("引用符を確認してください。");
  return rowObjects(p.data);
}
export function Modal({ title, close, children }) {
  useEffect(() => {
    const esc = (e) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);
  return (
    <div
      className="veil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="modal" role="dialog">
        <div className="row between section">
          <h2>{title}</h2>
          <button className="icon" aria-label="閉じる" onClick={close}>
            <X />
          </button>
        </div>
        <div className="modalbody">{children}</div>
      </div>
    </div>
  );
}
export function Menu({ button, children, align = "right", style = "btn" }) {
  const [open, toggle] = useState(false),
    el = useRef();
  useEffect(() => {
    const close = (e) => {
      if (!el.current?.contains(e.target) || e.key === "Escape") toggle(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  return (
    <div ref={el} className="menu">
      <button
        className={style}
        onClick={() => toggle(!open)}
        aria-expanded={open}
      >
        {button}
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className={"dropdown " + align} onClick={() => toggle(false)}>
          {children}
        </div>
      )}
    </div>
  );
}
export function Shell({ children, actions, help }) {
  const [show, set] = useState(false),
    [note, tell] = useState(null);
  const app = useApp();
  const [name, Icon, label, color] = apps[app];
  useEffect(() => {
    let t;
    const fn = (e) => {
      if (document.getElementById("view-" + app)?.dataset.view !== "active")
        return;
      tell(e.detail);
      clearTimeout(t);
      t = setTimeout(() => tell(null), e.detail.bad ? 8500 : 2900);
    };
    window.addEventListener("notify", fn);
    return () => {
      window.removeEventListener("notify", fn);
      clearTimeout(t);
    };
  }, []);
  return (
    <div className={"shell " + app} style={{ "--a": color }}>
      <header>
        <strong className="radar-brand"><Icon size={24}/>{name}</strong><FolioHome/>
        <span className="grow" />
        <span
          className="local"
          title={
            trial
              ? "中継サービス経由で自宅PCへ送信します"
              : "Qwen3-4B · 必要なときにこのPC上で起動します"
          }
        >
          <i />
          {trial ? "試用版 · 公開データ限定" : "ローカルAI"}
        </span>
        <button
          className="jump-ai"
          type="button"
          title="AIの操作パネルへ"
          onClick={() => {
            const tab = document
              .getElementById("view-" + app)
              .querySelector('.liquid-track [aria-checked="true"]');
            if (!tab) {
              notice("分析する対象を選んでください。");
              return;
            }
            tab.closest(".liquid-deck").scrollIntoView({
              block: "center",
              behavior:
                document.documentElement.dataset.motion === "off" ||
                matchMedia("(prefers-reduced-motion: reduce)").matches
                  ? "instant"
                  : "smooth",
            });
            tab.focus({ preventScroll: true });
          }}
        >
          <Sparkles size={15} />
          AI
        </button>
        <MotionButton />
        <button className="icon" title="使い方" onClick={() => set(true)}>
          <CircleHelp size={19} />
        </button>
        <div className="row actions">{actions}</div>
      </header>
      <WorkArea>{children}</WorkArea>
      {show && (
        <Modal title={name + " の使い方"} close={() => set(false)}>
          <div className="manual">
            {help}
            <h3>AIで分析する</h3>
            <p>
              右下の操作バーで分析の種類を選び、右端の↑を押します。狭い画面では操作バーが上部に移ります。選択には左右のキーやドラッグも使えます。
              {!["paper", "review"].includes(app) &&
                "バーに質問を入力すると、↑またはEnterでその質問を送信します。改行はShift＋Enterです。"}
              ＋で追加操作を開きます。Folioから文献一覧に戻っても読書画面は残ります。再読み込みや終了の前に必要なデータを保存してください。
            </p>
            <h3>グラフと光量</h3>
            <p>
              紫のグラフの右上の矢印で拡大し、「数値一覧」で集計値を確認できます。下のボタンで棒・折れ線・ドット・面を切り替えます。円形のダイヤルで操作バーの光の強さを調整できます。上部の一時停止ボタンは、実行中の処理を続けたまま動きだけを止めます。
            </p>
            <h3>結果を図解</h3>
            <p>
              集計と詳細を切り替えて見出し、配色、挿絵を選びます。標準の図解はAPIキー不要です。データ部分はアプリで描画します。挿絵は参考イメージです。図解を閉じる前にPNGまたはSVGで保存してください。
            </p>
            <h3>
              <HardDrive />{" "}
              {trial
                ? "中継サービス経由で自宅PCに送信 · 公開データ限定"
                : "このPCで処理"}
            </h3>
            <p>
              AIにはFolioのモデル設定で追加した Qwen3-4B
              を使います。初回は起動に少し時間がかかります。AIは誤ることがあるため、出典や元データと照合してください。
              {trial
                ? "試用版では有料画像生成は無効です。文献検索時はEurope PMCへ検索語と期間を送ります。"
                : app === "paper"
                  ? "検索語と期間を Europe PMC に送ります。図解の有料画像生成を選ぶと入力した指示文をOpenAIへ送ります。"
                  : "通常は外部AIに送信しません。図解の有料画像生成を選んだ場合だけ入力した指示文をOpenAIへ送ります。再読み込みの前に必要な結果を保存してください。"}
            </p>
          </div>
        </Modal>
      )}
      {note && (
        <div
          className={"toast " + (note.bad ? "bad" : "")}
          onClick={() => tell(null)}
        >
          {note.bad ? <AlertCircle /> : <Check />}
          {note.msg}
        </div>
      )}
    </div>
  );
}
export function Upload({
  accept = ".csv,.tsv,.txt,.xlsx",
  onFile,
  children,
  style = "btn",
}) {
  const ref = useRef();
  const { track } = useActivity();
  return (
    <>
      <input
        type="file"
        hidden
        accept={accept}
        ref={ref}
        onChange={(e) => {
          const f = e.target.files[0];
          e.target.value = "";
          if (f)
            Promise.resolve()
              .then(() => track("ファイルを読み込み中…", () => onFile(f)))
              .catch(fail);
        }}
      />
      <button className={style} onClick={() => ref.current.click()}>
        <FileUp />
        {children}
      </button>
    </>
  );
}
export function Drop({ onFile, children, cls = "" }) {
  const [over, set] = useState(false);
  const { track } = useActivity();
  return (
    <main
      className={cls + (over ? " over" : "")}
      onDragOver={(e) => {
        e.preventDefault();
        set(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) set(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        set(false);
        const file = e.dataTransfer.files[0];
        if (file)
          Promise.resolve()
            .then(() => track("ファイルを読み込み中…", () => onFile(file)))
            .catch(fail);
      }}
    >
      {children}
    </main>
  );
}
export function Select({
  label,
  value,
  onChange,
  options,
  empty,
  disabled = false,
}) {
  return (
    <label className="field">
      {label}
      <select
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {empty && <option value="">{empty}</option>}
        {options.map((x) => {
          let [k, n] = Array.isArray(x) ? x : [x, x];
          return (
            <option key={k} value={k}>
              {n}
            </option>
          );
        })}
      </select>
    </label>
  );
}
export function Busy({ text = "考えています…" }) {
  return (
    <span className="row">
      <LoaderCircle className="spin" />
      {text}
    </span>
  );
}
const shortcuts = {
  genome: [
    ["群間差", "群間差を解析", "差が大きい上位3件を説明して"],
    [
      "欠測",
      "欠測の影響を確認",
      "欠測の有無と、保有率を比較するときの注意点を説明して",
      "missing",
    ],
    ["分布", "分布を要約", "表示中の集計から、分布の傾向を要約して。"],
  ],
  protein: [
    [
      "注釈",
      "注釈を読み解く",
      "既存の注釈を短く要約して。記録された内容と推測を区別して。",
    ],
    ["根拠", "根拠を整理", "各注釈に対応する列とその値を整理して。"],
    [
      "不足",
      "不足情報を確認",
      "空欄や未確定の注釈について、判断できない点をまとめて。",
    ],
  ],
  tree: [
    ["構成", "構成を要約", "選択範囲の葉数と構成を要約して。"],
    ["特徴", "特徴を読み解く", "選択範囲の集計で目立つ特徴を説明して。"],
    ["注記", "注記を確認", "注記の集計と、読み取れる範囲の限界を説明して。"],
  ],
  figure: [
    ["読み方", "図を読み解く", "設定から図の読み方と軸の意味を説明して。"],
    ["内訳", "集計を要約", "集計に含まれる数値だけを使って内訳を説明して。"],
    [
      "点検",
      "図の設定を点検",
      "軸名、単位、凡例など、図の設定で確認すべき点を説明して。",
    ],
  ],
};
export function Chat({
  disabled = false,
  title = "AI アシスタント",
  intro,
  examples,
  run,
  placeholder = "質問や変更を入力…",
  extra,
}) {
  const app = useApp();
  const [expanded, expand] = useState(false);
  const [history, log] = useState([]),
    [q, set] = useState(""),
    [busy, doing] = useState(false);
  const ref = useRef();
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [history, busy]);
  async function submit(text, fromDeck = false) {
    const s = text.trim();
    if (!s || busy) return;
    doing(true);
    expand(true);
    if (!fromDeck) set("");
    log((prev) => [...prev, [true, s]]);
    try {
      const r = await run(s, history.slice(-4), fromDeck);
      log((prev) => [...prev, [false, r || "変更しました。"]]);
    } catch (e) {
      log((prev) => [...prev, [false, e.message || String(e), true]]);
    } finally {
      doing(false);
    }
  }
  return (
    <div className="chat" data-expanded={expanded}>
      <div className="chathead">
        <Sparkles size={18} />
        <h3>{title}</h3>
        {extra}
        <button
          className="chat-toggle"
          type="button"
          aria-expanded={expanded}
          onClick={() => expand(!expanded)}
        >
          {expanded ? "閉じる" : history.length ? "回答を見る" : "質問例"}
          <ChevronDown size={15} />
        </button>
      </div>
      <LiquidDeck
        modes={shortcuts[app]}
        value={q}
        onInput={set}
        onSubmit={() => submit(q)}
        placeholder={placeholder}
        busy={busy}
        disabled={disabled}
        onRun={(i) =>
          submit(shortcuts[app][i][2], shortcuts[app][i][3] || true)
        }
        phase={Object.keys(shortcuts).indexOf(app) * 0.85}
      />
      <div className="chatlog" ref={ref}>
        <div className="chatintro">{intro}</div>
        {!history.length && (
          <div className="suggest">
            {examples.map((s) => (
              <button key={s} disabled={busy} onClick={() => submit(s)}>
                {s}
                <ArrowUpRight size={14} />
              </button>
            ))}
          </div>
        )}
        {history.map(([me, t, bad], i) => (
          <div
            key={i}
            className={me ? "question" : "answer" + (bad ? " error" : "")}
          >
            {t}
            {!me && !bad && (
              <button title="コピー" className="icon" onClick={() => copy(t)}>
                <Copy size={14} />
              </button>
            )}
          </div>
        ))}
        {busy && <Busy />}
      </div>
    </div>
  );
}
export function useTimeline(init) {
  const [[past, value, next], go] = useState([[], init, []]);
  const change = (v) =>
    go(([p, c, n]) => [
      [...p, c].slice(-40),
      typeof v === "function" ? v(c) : v,
      [],
    ]);
  const reset = (v) => go([[], v, []]);
  const buttons = (
    <div className="row undo">
      <button
        className="icon"
        title="元に戻す"
        disabled={!past.length}
        onClick={() => go([past.slice(0, -1), past.at(-1), [value, ...next]])}
      >
        <Undo2 />
      </button>
      <button
        className="icon"
        title="やり直す"
        disabled={!next.length}
        onClick={() => go([[...past, value], next[0], next.slice(1)])}
      >
        <Redo2 />
      </button>
    </div>
  );
  return [value, change, buttons, reset];
}
export function Pager({ page, count, size, go }) {
  const last = Math.max(1, Math.ceil(count / size));
  return (
    <div className="pager">
      <button
        className="icon"
        disabled={page <= 0}
        onClick={() => go(page - 1)}
      >
        <ChevronLeft />
      </button>
      <small>
        {page + 1} / {last}
      </small>
      <button
        className="icon"
        disabled={page + 1 >= last}
        onClick={() => go(page + 1)}
      >
        <ChevronRight />
      </button>
    </div>
  );
}
