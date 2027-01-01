import React, { useEffect, useRef, useState } from "react";
import {
  FileText,
  GripVertical,
  Download,
  FileUp,
  X,
  ArrowRight,
  Check,
  BookOpen,
  PanelRightOpen,
  Clipboard,
  PanelsLeftBottom,
  RefreshCw,
  Search,
  Bookmark,
  BookMarked,
} from "lucide-react";
import template from "../../Word連携/PaperRadar.dotm";
import example from "../../Word連携/引用の見本.docx";
import { api, trial, notice, save, fail } from "./ui";
import { useLayer } from "./layers";
import { citation } from "./citations.mjs";
import { wordCopy } from "./word-copy.mjs";
import "./word.css";

export function dragPaper(event, paper) {
  event.stopPropagation();
  try {
    const c = citation(paper);
    event.dataTransfer.clearData();
    event.dataTransfer.effectAllowed = "copy";
    event.dataTransfer.setData("text/plain", c.text);
    event.dataTransfer.setData("text/html", c.html);
  } catch (err) {
    event.preventDefault();
    fail(err);
  }
}
async function copyMarker(paper) {
  try {
    const c = citation(paper);
    if (window.ClipboardItem && navigator.clipboard?.write) {
      try {
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/plain": new Blob([c.text], { type: "text/plain" }),
            "text/html": new Blob([c.html], { type: "text/html" }),
          }),
        ]);
      } catch {
        await navigator.clipboard.writeText(c.text);
      }
    } else await navigator.clipboard.writeText(c.text);
    notice("引用をコピーしました。Wordの本文に貼り付けてください。");
  } catch {
    notice(
      "コピーできませんでした。引用ボタンをWordにドラッグしてください。",
      true,
    );
  }
}

export function Cite({ paper, compact = false }) {
  return (
    <button
      className={"cite-handle" + (compact ? " compact" : "")}
      type="button"
      draggable="true"
      onDragStart={(e) => dragPaper(e, paper)}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        copyMarker(paper);
      }}
      title="Wordの本文へドラッグ。クリックで引用をコピー"
      aria-label={
        paper.title + " をWordに引用する。ドラッグまたはクリックでコピー"
      }
    >
      <GripVertical size={15} />
      {compact ? "引用" : "Wordに引用"}
      {!compact && <Clipboard size={15} />}
    </button>
  );
}
export function WordTools({ paper, mini = false, manuscript }) {
  const href = "/paper#cite" + (manuscript ? "?list=" + encodeURIComponent(manuscript) : "");
  const [origin, open] = useState(null);
  return (
    <div className="word-strip">
      {mini ? null : paper ? (
        <Cite paper={paper} />
      ) : (
        <span className="row">
          <FileText size={16} />
          Word
        </span>
      )}
      {!mini && (
        <a
          className="word-setup launch-cites"
          href={href}
          target="_blank"
          rel="noopener"
          title="Wordと並べる引用リストを別ウィンドウで開く"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            const popup = window.open(
              href,
              "PaperRadarCitations",
              "popup,width=472,height=780,resizable=yes,scrollbars=yes",
            );
            if (popup) {
              e.preventDefault();
              popup.focus();
            }
          }}
        >
          <PanelsLeftBottom size={16} />
          引用リスト
        </a>
      )}
      <button
        type="button"
        className="word-setup"
        aria-haspopup="dialog"
        onClick={(e) => open(e.currentTarget)}
      >
        連携・更新 <PanelRightOpen size={15} />
      </button>
      {origin && (
        <Guide origin={origin} close={() => open(null)} paper={paper} />
      )}
    </div>
  );
}

function requestedList() {
  return new URLSearchParams(location.hash.split("?")[1]).get("list") || "";
}
export function CiteWindow() {
  const [listId, chooseList] = useState(requestedList);
  function switchList(id) {
    chooseList(id);
    query("");
    filter(false);
  }
  const [data, set] = useState(null),
    [q, query] = useState(""),
    [saved, filter] = useState(false),
    [err, warn] = useState(""),
    [message, tell] = useState(""),
    [busy, run] = useState(false);
  const ref = useRef();
  async function load() {
    run(true);
    try {
      set(await api("papers"));
      warn("");
    } catch (e) {
      warn(e.message);
    } finally {
      run(false);
    }
  }
  useEffect(() => {
    document.title = "引用リスト · Paper Radar";
    load();
    const navigate = () => { switchList(requestedList()); load(); };
    const sync = e => { if (e.key === "radar:manuscripts") load(); };
    window.addEventListener("hashchange", navigate);
    window.addEventListener("storage", sync);
    let t;
    const update = (e) => {
      tell(e.detail.msg);
      clearTimeout(t);
      t = setTimeout(() => tell(""), 3200);
    };
    window.addEventListener("notify", update);
    const ping = setInterval(() => fetch("/ping").catch(() => {}), 40000);
    return () => {
      window.removeEventListener("notify", update);
      window.removeEventListener("hashchange", navigate);
      window.removeEventListener("storage", sync);
      clearTimeout(t);
      clearInterval(ping);
    };
  }, []);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = 0;
  }, [q, saved, listId]);
  const manuscripts = data?.manuscripts || [];
  const current = manuscripts.find(m => m.id === listId);
  const papers = data?.papers || [];
  const byId = new Map(papers.map(p => [p.uid, p]));
  const source = listId ? (current?.ids || []).map(id => byId.get(id)).filter(Boolean) : papers;
  const list = source.filter(
    (p) =>
      (!saved || data.saved.includes(p.uid) || data.notes[p.uid]) &&
      [p.title, p.authors, p.journal, p.date, p.pubYear, p.pmid, p.doi]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  return (
    <div className="paper cite-mini">
      <div className="mini-head">
        <div className="row between wrap">
          <h1 className="row">
            <BookMarked size={19} />
            引用リスト
          </h1>
          <WordTools paper={list[0]} mini />
        </div>
        <p>「引用」をWordへドラッグ、またはクリックでコピー</p>
        <select className="cite-source" aria-label="参考文献リスト" value={listId} onChange={e => {
          const id=e.target.value;
          history.replaceState(null,"","#cite"+(id?"?list="+encodeURIComponent(id):""));
          switchList(id);
        }}>
          <option value="">すべての論文</option>
          {listId && !current && <option disabled value={listId}>{data ? "削除されたリスト" : "読み込み中…"}</option>}
          {manuscripts.map(m => <option key={m.id} value={m.id}>{m.name}（{m.ids.length}件）</option>)}
        </select>
        <label className="search">
          <Search size={17} />
          <input
            type="search"
            aria-label="引用する論文を検索"
            value={q}
            placeholder="著者・タイトル・年・DOIで検索"
            onChange={(e) => query(e.target.value)}
          />
        </label>
        <div className="row between">
          <button
            className="mini-filter"
            aria-pressed={saved}
            onClick={() => filter(!saved)}
          >
            <Bookmark size={15} />
            保存済みのみ
          </button>
          <span className="row">
            <small aria-live="polite">{list.length} 件</small>
            <button
              className="icon"
              title="ライブラリを再読み込み"
              aria-label="ライブラリを再読み込み"
              onClick={load}
              disabled={busy}
            >
              <RefreshCw size={16} />
            </button>
          </span>
        </div>
      </div>
      <div className="mini-list" ref={ref}>
        {err && <p role="alert">{err}</p>}
        {!err && !list.length && (
          <p>{busy ? "読み込み中…" : "該当する論文がありません。"}</p>
        )}
        {list.map((p) => (
          <article key={p.uid} draggable onDragStart={(e) => dragPaper(e, p)}>
            <div className="row between">
              <b>
                {p.authors?.split(",")[0] || p.journal}　{p.pubYear||p.date?.slice(0, 4)}
              </b>
              <Cite paper={p} compact />
            </div>
            <h3>{p.title}</h3>
            <small>{[p.journal, p.doi].filter(Boolean).join("　")}</small>
          </article>
        ))}
      </div>
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </div>
  );
}

function StartWord() {
  const [busy, run] = useState(false),
    [status, tell] = useState("");
  if (trial) return null;
  async function open() {
    run(true);
    tell("");
    try {
      await api("open-word", { action: "open" });
      tell("Wordの「Paper Radar」タブを確認してください。");
    } catch (e) {
      tell(e.message);
    } finally {
      run(false);
    }
  }
  return (
    <div className="cite-auto">
      <button type="button" className="primary" disabled={busy} onClick={open}>
        <FileText size={16} />
        {busy ? "Wordを確認中…" : "Wordを開いて連携"}
      </button>
      <p role="status">
        {status ||
          "このPCのWordに、同梱のテンプレートを読み込みます。原稿の内容は変更しません。"}
      </p>
    </div>
  );
}

function Guide({ origin, close, paper }) {
  const ref = useRef(),
    picker = useRef();
  const dismiss = useLayer(ref, origin, close);
  const [mode, select] = useState(0),
    [busy, run] = useState(false),
    [error, warn] = useState(""),
    [result, set] = useState(null),
    [over, hover] = useState(false);
  const preview = (() => {
    try {
      return paper && citation(paper);
    } catch {
      return null;
    }
  })();
  async function process(file) {
    if (!file || busy) return;
    warn("");
    set(null);
    run(true);
    try {
      if (!/\.docx$/i.test(file.name))
        throw Error("Word文書（.docx）を選んでください。");
      if (file.size > 32 * 1024 * 1024)
        throw Error("32 MB以下の原稿を選んでください。");
      const bytes = new Uint8Array(await file.arrayBuffer());
      const updated = wordCopy(bytes);
      set({
        ...updated,
        name: file.name.replace(/\.docx$/i, "_引用更新.docx"),
      });
    } catch (e) {
      warn(e.message || "この原稿を読み込めませんでした。");
    } finally {
      run(false);
    }
  }
  return (
    <dialog
      ref={ref}
      onCancel={dismiss}
      className="cite-guide"
      aria-label="Wordで引用"
    >
      <div className="cite-head">
        <div className="row between">
          <h2>
            <FileText size={21} />
            Wordで引用
          </h2>
          <button
            type="button"
            className="word-setup example-doc"
            title="引用が3か所あるWord文書を保存"
            onClick={() =>
              save(
                "引用の見本.docx",
                example,
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
              )
            }
          >
            <Download size={15} />
            見本.docx
          </button>
          <button
            type="button"
            className="icon"
            aria-label="閉じる"
            onClick={dismiss}
            autoFocus
          >
            <X size={18} />
          </button>
        </div>
        <div className="cite-switch" role="group" aria-label="更新方法">
          {["Wordで更新", "アプリで更新"].map((title, i) => (
            <button
              key={title}
              type="button"
              aria-pressed={mode === i}
              onClick={() => select(i)}
            >
              {title}
            </button>
          ))}
        </div>
      </div>
      <div className="cite-body" key={mode}>
        {mode === 0 ? (
          <>
            <h3>本文にドラッグして、最後に更新</h3>
            <p>
              一覧から論文の「引用」をWordの本文にドラッグします。クリックでコピーして貼り付けることもできます。
            </p>
            {preview && (
              <div className="cite-example">
                <div className="row wrap">
                  <Cite paper={paper} />
                  <ArrowRight size={16} />
                  <span>
                    引用した箇所 <b>[1]</b>
                  </span>
                </div>
                <p>
                  <b>[1]</b> {preview.ref}
                </p>
              </div>
            )}
            <p>
              Wordの「Paper
              Radar」タブで「引用を更新」を押すと、仮の引用が登場順の番号に変わり、文末に{" "}
              <b>References</b>{" "}
              が付きます。論文を追加・移動・削除したらもう一度更新してください。
            </p>
            <h3>初めて使うとき</h3>
            {!/Mac/.test(navigator.platform)&&<StartWord />}
            <button
              type="button"
              className={trial ? "primary" : "btn"}
              onClick={() =>
                save(
                  "PaperRadar.dotm",
                  template,
                  "application/vnd.ms-word.template.macroEnabled.12",
                )
              }
            >
              <Download size={17} />
              Word用テンプレートを保存
            </button>
            <p>
              <b>Mac</b>
              　デスクトップ版Wordの「ツール」→「テンプレートとアドイン」から「追加」を選び、保存した
              PaperRadar.dotm を指定します。
            </p>
            <p>
              <b>Windows</b>
              　「開発」→「文書テンプレート」→「追加」で同じファイルを選びます。読み込み後はチェックを付けて「OK」を押します。
            </p>
            <small>
              このテンプレートは署名のないVBAを使用します。利用できない場合は設定を緩めず、「アプリで更新」をお使いください。Wordの再起動後に再読み込みが必要な場合があります。
            </small>
          </>
        ) : (
          <>
            <h3>Word原稿のコピーを更新</h3>
            <p>
              「引用」を本文にドラッグするか、クリックでコピーして貼り付けます。仮の引用を含めたままWord文書を保存し、ここで選びます。テンプレートは不要です。
            </p>
            <input
              ref={picker}
              hidden
              type="file"
              accept=".docx"
              onChange={(e) => {
                process(e.target.files[0]);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              className="cite-drop"
              data-over={over}
              disabled={busy}
              onClick={() => picker.current.click()}
              onDragOver={(e) => {
                e.preventDefault();
                hover(true);
              }}
              onDragLeave={() => hover(false)}
              onDrop={(e) => {
                e.preventDefault();
                hover(false);
                process(e.dataTransfer.files[0]);
              }}
            >
              <FileUp size={23} />
              {busy ? "確認中…" : "Word文書を選択・ドロップ"}
              <small>.docx　32 MBまで</small>
            </button>
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            {result && (
              <section className="cite-report">
                <h3 role="status">
                  <Check size={17} />
                  本文 {result.count}か所　文献 {result.refs.length}件
                </h3>
                <button
                  type="button"
                  className="primary"
                  onClick={() =>
                    save(
                      result.name,
                      result.data,
                      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                    )
                  }
                >
                  <Download size={16} />
                  更新したコピーを保存
                </button>
                <ol>
                  {result.refs.map((v) => (
                    <li key={v.id}>{v.ref}</li>
                  ))}
                </ol>
              </section>
            )}
            <p className="row">
              <BookOpen size={18} />
              このブラウザ内で処理し、元のファイルを残します。
            </p>
            <small>
              次回は更新したコピーを開いて追記してください。変更履歴、暗号化、署名付きの原稿には対応していません。
            </small>
          </>
        )}
        <small>
          対象は本文に入れたPaper
          Radarの引用です。手入力の番号や他の文献管理ソフトの引用は番号付けの対象外です。投稿前に原著と投稿規定をご確認ください。
        </small>
      </div>
    </dialog>
  );
}
