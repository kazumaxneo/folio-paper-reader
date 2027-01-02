import {matches,years} from './catalog.mjs'
import {Filters,EditRecord,Actions,download,menuAt} from './organize'
import {ReadPaper} from "./readers";
import {Related} from './related'
import {Network} from 'lucide-react'
import {bookId} from './books'
import {FolioBadges} from './folio-badges'
import {paperStatus} from './folio-state.mjs'
import {genreGroups,GenreShelf,GenreBar,GenreTags,GenreDialog,JudgeDialog} from './genres'
import {Lens} from './lens'
import {Columns} from './columns'
import {ReferenceShelf,ReferenceDialog,changeList,ListActions} from './references'
import {BookPlus,ListMinus} from 'lucide-react'
import {views,PAGE_SIZE,tones as colors,useShelf,readIn,collections,Section,makeSections,News,Discovery,Folders} from './library'
import {TitleTools,useTitles,WeightManager} from './title-tools'
import {OriginalButton,useOriginal} from './original'
import {TranslatePanel} from './translate-panel'
import {Metrics,BatchBar} from './metrics'
import {FolderPlus,Folder,CheckCheck,Settings,MoreHorizontal,Layers,ChevronDown} from 'lucide-react'
import { Cite, WordTools, dragPaper } from "./word";
import { LiquidDeck } from "./liquid";
import { useActivity } from "./activity";
import { Visual } from "./visual";
import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Bookmark,
  Settings2,
  Plus,
  Trash2,
  Download,
  Search,
  RefreshCw,
  Library,
  NotebookPen,
  BookOpen,
  ArrowUpRight,
  ExternalLink,
  Sparkles,
  Copy,
  Clock3,
  Radar,
  Check,
  SlidersHorizontal,
  ListFilter,
  Inbox,
  BookMarked,
  FileText,
} from "lucide-react";
import {
  Shell,
  api,
  notice,
  fail,
  ask,
  save,
  csv,
  copy,
  Modal,
  Busy,
  Menu,
  Pager,
  Select,
} from "./ui";
function score(p, d) {
  const topics = d.topics.filter(([k]) => p.topics.includes(k)),
    t = p.title.toLowerCase(),
    a = p.abstract.toLowerCase();
  const terms = topics.flatMap(([, s]) =>
    s
      .split(",")
      .map((x) => x.trim().toLowerCase())
      .filter(Boolean),
  );
  const ti = [...new Set(terms.filter((x) => t.includes(x)))],
    ab = [...new Set(terms.filter((x) => a.includes(x) && !ti.includes(x)))];
  return {
    ...p,
    score: Math.min(
      100,
      30 +
        (ti.length ? 35 : 0) +
        (ab.length ? 15 : 0) +
        Math.min(20, (ti.length + ab.length) * 10) +
        Math.max(0, topics.length - 1) * 10,
    ),
    ti,
    ab,
  };
}
const badge = (p, click) => (
  <button
    className={"icon " + (p ? "active" : "")}
    title={p ? "保存を解除" : "あとで読む"}
    onClick={(e) => {
      e.stopPropagation();
      click();
    }}
  >
    <Bookmark size={18} fill={p ? "currentColor" : "none"} />
  </button>
);
function Config({ d, save, close }) {
  const [topics, change] = useState(d.topics),
    [days, set] = useState(d.days),
    [auto, toggle] = useState(d.auto),
    [background, bg] = useState(!!d.background);
  return (
    <Modal title="ウォッチするテーマ" close={close}>
      <div className="stack">
        <p className="hint">
          テーマ名と英語の検索語を入力します。半角カンマで区切ると、いずれかの語句をタイトル・抄録に含む論文を検索します。
        </p>
        {topics.map((t, i) => (
          <div key={i} className="row">
            {t.map((v, j) => (
              <input
                key={j}
                aria-label={j ? "検索語" : "テーマ名"}
                placeholder={j ? "検索語" : "テーマ名"}
                value={v}
                style={{ width: j ? "62%" : "35%" }}
                onChange={(e) =>
                  change(
                    topics.map((t, k) =>
                      k !== i
                        ? t
                        : t.map((w, l) => (j === l ? e.target.value : w)),
                    ),
                  )
                }
              />
            ))}
            <button
              className="icon"
              onClick={() => change(topics.filter((_, k) => k !== i))}
            >
              <Trash2 />
            </button>
          </div>
        ))}
        <button
          className="btn"
          disabled={topics.length >= 15}
          onClick={() => change([...topics, ["", ""]])}
        >
          <Plus />
          テーマを追加
        </button>
        <div className="row between">
          <label>
            過去{" "}
            <input
              type="number"
              min={1}
              max={3650}
              style={{ width: "var(--field-width-days)" }}
              value={days}
              onChange={(e) => set(e.target.value)}
            />{" "}
            日間
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={auto}
              onChange={(e) => toggle(e.target.checked)}
            />
            テーマの文献一覧を毎日更新
          </label>
        </div>
        <label className="check">
          <input
            type="checkbox"
            disabled={!auto}
            checked={auto && background}
            onChange={(e) => bg(e.target.checked)}
          />
          ウィンドウを閉じてもテーマとAI新着の定期取得を続ける
        </label>
        <p className="hint">
          オンにすると更新用のローカルサーバーをサインアウトまで維持します。再起動後はアプリを一度開いてください。
        </p>
        <p className="hint">
          各テーマで新しい順に最大35件を検索します。{d.discovery.pdfOnly?'PDFを保存できる論文だけを追加します。':'PDFなしも含めて追加します。'}この条件は「AI新着」で変更できます。収集済みの論文は残ります。
        </p>
        <button
          className="primary"
          onClick={() =>
            save({
              topics: topics.map((t) => t.map((x) => x.trim())),
              days,
              auto,
              background,
            })
          }
        >
          設定を保存して更新
        </button>
      </div>
    </Modal>
  );
}
function Detail({ p, titles, d, patch, rate, working, rating, genreTags, ratingLabel }) {
  const [more, details] = useState(false);
  const [note, set] = useState(d.notes[p.uid] || ""),
    [busy, run] = useState(false);
  const id = p.uid,
    summary = d.summaries[id];
  async function summarize() {
    run(true);
    try {
      let s = await ask(
        "この論文の抄録を日本語で読み解いてください。①最初の行に和訳タイトルのみ、②主要な知見を2文（数値があれば正確に）、③関心テーマに関係する点を1文、④抄録からは判断できない点を1文。抄録がない場合はタイトルの和訳のみ。本文や図の内容は推測しない。日本語の専門用語を使う。cryo-EM はクライオ電子顕微鏡、tetrapyrrole はテトラピロール、formyl はホルミル、photosystem I は光化学系Iと表記する。pheophytin はフェオフィチンとする。専門用語で訳が不確かなものは英語のまま残す。中国語簡体字は禁止。",
        {
          title: p.title,
          abstract: p.abstract.slice(0, 4400),
          matched_keywords: p.ti.concat(p.ab),
        },
        "研究ノート用に300字程度で整理してください。",
      );
      await patch("summaries", id, s);
    } catch (e) {
      fail(e);
    } finally {
      run(false);
    }
  }
  return (
    <div className="paperdetail stack" data-more={more}>
      <div className="row between">
        <h4>論文の詳細</h4>
        <div className="row">
          <button
            className="icon"
            title="引用をコピー"
            onClick={() =>
              copy(
                [
                  p.authors,
                  p.title,
                  p.journal,
                  p.date,
                  p.doi ? "https://doi.org/" + p.doi : p.url,
                ].join(" "),
              )
            }
          >
            <Copy />
          </button>
          {badge(d.saved.includes(id), () =>
            patch("saved", id, !d.saved.includes(id)),
          )}
        </div>
      </div>
      <LiquidDeck
        title="論文の読解"
        modes={[
          [
            "要約",
            !p.abstract
              ? titles.label(p)!==p.title ? "原題に戻す" : "タイトルを日本語に翻訳"
              : summary ? "再生成する" : "抄録を日本語で要約",
          ],
          ["関連度", "AIで評価"],
        ]}
        onRun={(i) => {
          details(true);
          if(i)return rate([p])
          if(!p.abstract)return titles.label(p)!==p.title?titles.restore():titles.translate([p])
          return summarize();
        }}
        busy={!!working || busy || (!p.abstract&&titles.running)}
        running={busy ? "読解中…" : working || (!p.abstract&&titles.running ? "翻訳中…" : "")}
        phase={2}
      />
      <div className="row wrap">
        {p.topics.map((t) => (
          <span key={t} className="pill">
            {t}
          </span>
        ))}
        {p.oa && <span className="pill mint">Open Access</span>}
      </div>
      <h2 title={p.title}>{titles.label(p)}</h2>
      {genreTags}
      <button
        className="paper-toggle"
        aria-expanded={more}
        type="button"
        onClick={() => details(!more)}
      >
        {more ? "詳細を閉じる" : "論文の詳細を表示"}
      </button>
      <div className="hint">
        <div className="clamp" title={p.authors}>
          {p.authors}
        </div>
        <b>{p.journal}</b> · {p.date}
      </div>
      <div className="row wrap">
        <a className="btn small" target="_blank" rel="noreferrer" href={p.url}>
          Europe PMC <ArrowUpRight size={14} />
        </a>
        {p.doi && (
          <a
            className="btn small"
            target="_blank"
            rel="noreferrer"
            href={"https://doi.org/" + p.doi}
          >
            DOI <ArrowUpRight size={14} />
          </a>
        )}
        {p.pmid && (
          <a
            className="btn small"
            target="_blank"
            rel="noreferrer"
            href={"https://pubmed.ncbi.nlm.nih.gov/" + p.pmid}
          >
            PubMed <ArrowUpRight size={14} />
          </a>
        )}
      </div>
      {summary && (
        <div className="readbox">
          <div className="row between">
            <h3 className="accent row">
              <Sparkles size={17} />
              AI 読解メモ
            </h3>
            {summary && (
              <button
                className="icon"
                title="要約をコピー"
                onClick={() => copy(summary)}
              >
                <Copy />
              </button>
            )}
          </div>
          {summary && (
            <div className="pre">
              {summary}
              <div className="hint">
                AIによる生成文です。数値・用語は原文と照合してください。
              </div>
            </div>
          )}
        </div>
      )}
      <div className="stack ai-rating">
        <div className="row between">
          <h3>
            {ratingLabel||"AI 関連度"}{" "}
            {rating ? rating.score + " / 100" : "未評価"}
          </h3>
        </div>
        {rating && (
          <div className="meta">
            {rating.why}
            {rating.source && (
              <div className="supportquote">
                <small>照合用の原文</small>
                <br />
                {rating.source}
              </div>
            )}
          </div>
        )}
      </div>
      {!!p.topics.length&&<details open>
        <summary>テーマの一致度 {p.score} / 100</summary>
        <p className="hint">
          タイトル一致　{p.ti.join("、") || "なし"}
          <br />
          抄録のみの一致　{p.ab.join("、") || "なし"}
          <br />
          語句の一致に基づく目安です。
        </p>
      </details>}
      <details open>
        <summary>Abstract</summary>
        <p className="abstract">{p.abstract || "抄録の登録がありません。"}</p>
      </details>
      <label className="field">
        自分のメモ
        <textarea
          rows={4}
          value={note}
          placeholder="気づいたことや引用したい箇所…"
          onChange={(e) => set(e.target.value)}
          onBlur={() => patch("notes", id, note)}
        />
      </label>
      <div className="row between">
        <small>入力欄を離れると保存</small>
        <button
          className="btn small"
          onClick={() => patch("seen", id, !d.seen.includes(id))}
        >
          {d.seen.includes(id) ? "未読に戻す" : "既読にする"}
        </button>
      </div>
    </div>
  );
}
export default function Paper() {
  const { track } = useActivity();
  const saved=useMemo(()=>{try{return JSON.parse(localStorage.getItem('folio:library32'))||{}}catch{return {}}},[])
  const [fields,filter]=useState(saved.fields||{}),[menu,setMenu]=useState(null)
  const [d, set] = useState(),
    [view, choose] = useState(saved.view??"all"),
    [topic, pick] = useState(saved.topic??""),
    [q, search] = useState(saved.q??""),
    [sort, order] = useState(saved.sort??"rel"),
    [id, open] = useState(saved.id??""),
    [busy, doing] = useState(false),
    [settings, edit] = useState(false),
    [page, go] = useState(saved.page??0),
    [oa, toggle] = useState(saved.oa??false),
    [err, error] = useState(""),
    [working, rating] = useState("");
  const shelf=useShelf(d,set)
  const titles=useTitles(),original=useOriginal()
  const [models,manageModels]=useState(false),[modelRevision,checkModels]=useState(0)
  const [explore, openExplorer] = useState(null)
  useEffect(() => {
    function show(e) { if(e.detail) openExplorer(e.detail) }
    window.addEventListener('folio-related', show)
    function fromReader(){
      if(!location.hash.startsWith('#related?'))return
      const query = new URLSearchParams(location.hash.slice(9)).get('query')
      if(query) openExplorer({query:query.slice(0,500)})
      history.replaceState(null,'',location.pathname)
    }
    fromReader()
    window.addEventListener('hashchange',fromReader)
    return () => {
      window.removeEventListener('folio-related', show)
      window.removeEventListener('hashchange', fromReader)
    }
  }, [])
  const [pane,navigate]=useState('feed')
  const dragging=useRef(null)
  // Keep rows in place until the user leaves the unread list. Marking a row
  // seen on the first click must not put the next paper under the pointer.
  const openedUnread=useRef(new Set())
  async function fileInto(e,g){
   if(!dragging.current)return
   e.preventDefault()
   e.currentTarget.classList.remove('file-hover')
   const ids=dragging.current;dragging.current=null
   if(await shelf.change('collection',{action:'add',id:g.id,ids}))notice('「'+g.name+'」に整理しました。')
  }
  const [folder,selectFolder]=useState(saved.folder??''),[panel,display]=useState(null),[chosen,select]=useState(Array.isArray(saved.chosen)?saved.chosen:[])
  const [period,month]=useState(saved.period??''),[layout,arrange]=useState(saved.layout||localStorage.getItem('radar:layout')||'list')
  const [only,limit]=useState(saved.only??'any')
  const [thin,weight]=useState(localStorage.getItem('radar:weight32')||localStorage.getItem('radar:weight')||'bold')
  const [listSize,resize]=useState(()=>Math.min(24,Math.max(12,Number(localStorage.getItem('radar:listSize'))||15)))
  function sizeTo(n){resize(n);localStorage.setItem('radar:listSize',String(n))}
  const [source,filterSource]=useState(saved.source||''),[resultGroup,selectResult]=useState(saved.resultGroup||'')
  const manage=(opts={})=>display({type:'genres',...opts})
  const news=genreId=>display({type:'news',genreId})
  function jump(target,param=''){
    openedUnread.current.clear()
    filter({});filterSource("");selectResult("");navigate('feed');choose(target==='theme'?'all':target)
    selectFolder(['folder','manuscript','genre'].includes(target)?param:'');pick(target==='theme'?param:'')
    month(target==='read'&&param!==shelf.month?param:'');search('');toggle(false);limit('any');go(0);open('')
    if(target==='digest')order('digest')
    else if(target==='genre')order('new')
    else if(target==='manuscript')order('reference')
    else if(sort==='digest'||sort==='reference')order('rel')
    if(target!=='all'&&!['list','year'].includes(layout))arrange('list')
  }
  const lastTry = useRef(0),
    list = useRef();
  async function update(ops) {
    doing(true);
    lastTry.current = Date.now();
    try {
      if (ops) {
        const cfg = await api("papers", { op: "config", ...ops });
        set(cfg);
        edit(false);
        jump("all");
      }
      const data = await track("新着論文を取得中…", () =>
        api("papers", { op: "refresh" }),
      );
      set(data);
      error("");
      notice(
        data.errors.length
          ? data.errors.join("\n")
          : "論文リストを更新しました",
        !!data.errors.length,
      );
    } catch (e) {
      fail(e);
      error(e.message);
    } finally {
      doing(false);
    }
  }
  useEffect(() => {
    api("papers")
      .then(set)
      .catch((e) => error(e.message));
  }, []);
  useEffect(() => {
    if (!d) return;
    const check = () => {
      if (
        d.auto &&
        !busy &&
        new Date(d.last || 0).toDateString() !== new Date().toDateString() &&
        Date.now() - lastTry.current > 1800000
      )
        update();
    };
    check();
    const h = setInterval(check, 240000);
    return () => clearInterval(h);
  }, [d, busy]);
  async function patch(op, uid, value) {
    try {
      await api("papers", { op, uid, value });
      set((prev) => ({
        ...prev,
        [op]: Array.isArray(prev[op])
          ? [...prev[op].filter((k) => k !== uid), ...(value ? [uid] : [])]
          : { ...prev[op], [uid]: value },
      }));
    } catch (e) {
      fail(e);
    }
  }
  async function rate(batch) {
    if(subjectResults&&!ratingGenre){notice('新着の一覧で判定するジャンルを1つ選択してください。');return}
    if(ratingGenre){
      await shelf.classify(ratingGenre.id,batch.map(p=>p.uid),view==='digest'?(d.digest.config.threshold||60):60)
      return
    }
    rating("評価中…");
    let i = 0;
    try {
      for (let p of batch) {
        rating("評価中 " + ++i + " / " + batch.length);
        const source = [
          p.title,
          ...(p.abstract || "")
            .slice(0, 3800)
            .split(/(?<=[.?!])\s+(?=[A-Z])/)
            .filter(Boolean),
        ];
        const raw = await ask(
          "研究テーマに対する論文の関連度を評価します。タイトルと抄録にある具体的な根拠に限る。直接の研究対象は80〜100、方法を転用できる場合は50〜79、周辺分野は20〜49、無関係なら0〜19。JSONのみ。キーscoreは0から100の整数、whyは研究との関係を日本語1文で簡潔に示す。sourceNoは根拠として選んだ原文の文番号（0始まり）。検索キーワードを論文の結果と混同しない。専門用語や色素名は原文の英語表記を保つ。",
          {
            検索キーワード: p.ti.concat(p.ab).length
              ? p.ti.concat(p.ab)
              : p.topics,
            原文: source.map((s, i) => i + " " + s),
          },
          'この1件を評価してください。JSON例 {"score":45,"why":"具体的な理由","sourceNo":1}',
          true,
        );
        let result = JSON.parse(raw);
        if (
          !Number.isFinite(Number(result.score)) ||
          Number(result.score) < 0 ||
          Number(result.score) > 100 ||
          !result.why
        )
          throw Error("AIの評価を読み取れませんでした。再度お試しください。");
        await patch("ratings", p.uid, {
          score: Math.round(Number(result.score)),
          why: String(result.why).slice(0, 350),
          source: source[Number(result.sourceNo)] || source[0],
        });
      }
      notice(batch.length + " 件を評価しました。");
    } catch (e) {
      fail(e);
    } finally {
      rating("");
    }
  }
  const genres=useMemo(()=>genreGroups(d),[d?.genres,d?.genreIndex])
  const paperGenres=paper=>genres.filter(g=>g.members.has(paper.uid))
  const all=useMemo(()=>d?.papers.map(a=>{
    const p=score(a,d)
    p.genreNames=paperGenres(p).map(g=>g.name)
    p.cache=d.pdfs[p.uid]
    p.progress=shelf.progress[bookId(p)]
    p.available=!!(p.cache||p.progress?.book||p.progress?.queued)
    p.work=paperStatus(p.progress)
    p.results=!!(p.progress?.translations||p.progress?.figures)
    return p
  })||[],[d,shelf.progress,genres])
  const live=all
  const {manual,themes}=useMemo(()=>collections(d,all),[d,all])
  const genre=view==='genre'?genres.find(g=>g.id===folder):null
  const batch=d?.digest.groups?.find(g=>g.id===resultGroup)
  const genreScores=useMemo(()=>{
   const scores=new Map()
   if(view==='digest')for(const group of (batch?[batch]:d?.digest.groups||[])){
    for(const [uid,v] of Object.entries(group.scores)){
     if(!scores.has(uid)||scores.get(uid).score<v.score)scores.set(uid,{...v,why:group.name+'　'+v.why})
    }
   }
   return scores
  },[view,batch,d?.digest.groups])
  const subjectResults=view==='digest'&&d?.digest.groups?.length
  const ratingGenre=genre||(subjectResults?genres.find(g=>g.id===(batch?.id||(d.digest.groups.length===1?d.digest.groups[0].id:''))):null)
  const review=p=>ratingGenre?.decisions?.[p.uid]||genreScores.get(p.uid)||(!genre&&!subjectResults?d.ratings?.[p.uid]:null)
  const digestAt=useRef(saved.digestAt)
  useEffect(()=>{
    if(!d)return
    if(resultGroup&&(!batch||digestAt.current!==d.digest.at))selectResult('')
    digestAt.current=d.digest.at
  },[d,batch,resultGroup])
  const current=view==='folder'?manual.find(c=>c.id===folder):null
  const byUid=new Map(all.map(p=>[p.uid,p]))
  const lists=d?.manuscripts||[]
  const manuscript=view==='manuscript'?lists.find(m=>m.id===folder):null
  const sources=(manuscript?.ids||[]).map(id=>byUid.get(id)).filter(Boolean)
  const refIndex=new Map(sources.map((p,i)=>[p.uid,i+1]))
  const addReferences=ids=>display({type:'reference',ids,pick:true})
  const digestIds=new Map((d?.digest.ids||[]).map((id,i)=>[id,i]))
  const groups={
    genre:all.filter(p=>genre?.members.has(p.uid)),manuscript:sources,all,unread:all.filter(p=>!d.seen.includes(p.uid)),saved:all.filter(p=>d.saved.includes(p.uid)||d.notes[p.uid]),
    tool:all.filter(p=>p.tool),read:all.filter(p=>readIn(d,p.uid,period||shelf.month)),
    pdf:all.filter(p=>p.available),results:all.filter(p=>p.results),digest:all.filter(p=>digestIds.has(p.uid)),
    folder:all.filter(p=>current?.members.has(p.uid))
  }
  const title=topic||genre?.name||manuscript?.name||current?.name||(view==='read'&&period?period+' の読了':views.find(v=>v[0]===view)?.[1])||'文献'
  const categories=p=>manual.filter(g=>g.members.has(p.uid))
  const picked=new Set(chosen)
  const selected=chosen.map(id=>byUid.get(id)).filter(Boolean)
  const checked=items=>items.length>0&&items.every(a=>picked.has(a.uid))
  const clear=ids=>select(v=>ids?v.filter(k=>!ids.includes(k)):[])
  const mark=items=>{
   const ids=items.map(x=>x.uid)
   if(checked(items))clear(ids)
   else select(v=>Array.from(new Set([...v,...ids])))
  }
  const candidates=view==='unread'&&openedUnread.current.size
    ?all.filter(p=>!d.seen.includes(p.uid)||openedUnread.current.has(p.uid)):groups[view]
  const rows = candidates
    .filter(
      (p) =>
        matches(p,fields) && (!oa || p.oa) &&
        (!genre||!source||genre.origin[p.uid]===source) &&
        (view!=='digest'||!batch||batch.ids.includes(p.uid)) &&
        (only==='any'||(only==='missing'&&!p.available)||(only==='pdf'&&p.available)||(only==='todo'&&!p.results)||(only==='translated'&&p.progress?.translations)||(only==='art'&&p.progress?.figures)||(only==='active'&&p.work.live)||(only==='pending'&&p.work.waiting)||(only==='partial'&&p.work.partial)||(only==='complete'&&p.work.finished)||(only==='readyText'&&p.work.tx.style==='done')||(only==='readyArt'&&p.work.pic.style==='done')||(only==='unfiled'&&!categories(p).length)) &&
        (!topic || p.topics.includes(topic)) &&
        [p.title, titles.label(p), p.doi, p.journal, p.authors, p.pubYear, p.date, p.abstract, p.pmid, p.pmcid, d.notes[p.uid],...p.topics,...categories(p).map(c=>c.name),...p.genreNames]
          .join(" ")
          .toLowerCase()
          .includes(q.trim().toLowerCase()),
    )
    .sort(
      (a, b) =>
        (sort==='abc'?a.title.localeCompare(b.title,'en',{sensitivity:'base',numeric:true}):sort==='old'?a.date.localeCompare(b.date):sort==="reference"?refIndex.get(a.uid)-refIndex.get(b.uid):sort==="digest"?digestIds.get(a.uid)-digestIds.get(b.uid):sort === "ai"
          ? (review(b)?.score ?? -1) -
            (review(a)?.score ?? -1)
          : sort === "rel"
            ? b.score - a.score
            : 0) ||
        b.date.localeCompare(a.date) ||
        a.title.localeCompare(b.title),
    );
  const start = Math.min(page, Math.max(0, Math.ceil(rows.length / PAGE_SIZE) - 1));
  const sections=layout==='list'?null:layout==='year'?years(rows,sort==='old'):makeSections(rows,layout==='genre'?genres:layout==='theme'?themes:manual)
  const shown=sections?rows:rows.slice(start*PAGE_SIZE,(start+1)*PAGE_SIZE)
  const p =
    (view === "unread" && id && live.find((item) => item.uid === id)) ||
    shown.find((p) => p.uid === id) ||
    shown[0];
  const mounted=useRef(false)
  useEffect(()=>{
    if(!d)return
    if((view==='genre'&&!genre)||(view==='manuscript'&&!manuscript)||(view==='folder'&&!current)||(topic&&!themes.some(g=>g.name===topic))){jump('all');return}
    localStorage.setItem('folio:library32',JSON.stringify({view,folder,topic,q,fields,sort,oa,layout,only,id,page,period,chosen,source,resultGroup,digestAt:d.digest.at}))
  },[d,view,folder,topic,q,fields,sort,oa,layout,only,id,page,period,chosen,source,resultGroup])
  useEffect(() => {
    if(!mounted.current){mounted.current=true;return}
    go(0);
    open("");
  }, [topic, view, q, sort, oa, folder, period, layout, only, fields, source, resultGroup]);
  useEffect(() => {
    list.current?.scrollTo(0, 0);
  }, [start, topic, view, q, sort, oa, folder, period, layout, only, fields, source, resultGroup]);
  function output() {
    csv(
      "PaperRadar.csv",
      rows.map((p) => ({
        title: p.title,
        authors: p.authors,
        date: p.date,
        publication_year: p.pubYear||p.date.slice(0,4),
        journal: p.journal,
        doi: p.doi,
        url: p.url,
        keyword_score: p.score,
        AI_score: review(p)?.score ?? "",
        AI_reason: review(p)?.why || "",
        source: review(p)?.source || "",
        topic: p.topics.join("; "),
        genres: p.genreNames.join("; "),
        categories: categories(p).map(c=>c.name).join("; "),
        read_dates:(d.readingLog[p.uid]||[]).join("; "),
        pdf:p.available?"PDF":"",
        translations:p.progress?.translations||0,
        figures:p.progress?.figures||0,
        abstract: p.abstract,
        summary: d.summaries[p.uid] || "",
        note: d.notes[p.uid] || "",
      })),
    );
  }
  function groupContext(e,g,op){
   const isList=op==='manuscript'
   const items=g.ids.map(uid=>byUid.get(uid)).filter(Boolean)
   const editGroup=()=>display({type:isList?'reference':'folders',item:g,ids:[]})
   setMenu(menuAt(e,{title:g.name,actions:[
    ['名前を変更・編集',editGroup],
    ['RIS で書き出し',()=>download(items,g.name)],
    ['BibTeX で書き出し',()=>download(items,g.name,'bib')],
    ['削除…',async()=>{
     if(isList)return display({type:'reference',ids:[],item:g,remove:true})
     if(confirm('「'+g.name+'」を削除しますか？ 文献は残ります。')&&await shelf.change(op,{action:'delete',id:g.id})&&folder===g.id)jump('all')
    }]
   ]}))
  }
  const activeGroup=manuscript||current
  const op=manuscript?'manuscript':'collection'
  function targetIds(a){
   return picked.has(a.uid)?rows.filter(r=>picked.has(r.uid)).map(r=>r.uid):[a.uid]
  }
  async function transfer(ids,to){
    if(!activeGroup)return
    if(!to&&!confirm('「'+activeGroup.name+'」から'+ids.length+'件を外しますか？ 元の文献・PDFは残ります。'))return
    if(await shelf.change(op,{action:to?'move':'remove',id:activeGroup.id,target:to?.id,ids})){
     clear(ids);open('')
     localStorage.setItem('radar:manuscripts',String(Date.now()))
     notice(to?'「'+to.name+'」に移動しました。':'登録を外しました。')
    }
  }
  function paperMenu(e,a){
    const ids=targetIds(a),items=ids.map(uid=>byUid.get(uid))
    const dest=(manuscript?lists:manual).filter(g=>g.id!==activeGroup?.id)
    setMenu(menuAt(e,{title:ids.length>1?ids.length+' 件の文献':a.title,actions:[
     ids.length===1&&['文献情報を編集…',()=>display({type:'record',item:a})],
     ['原稿に追加…',()=>addReferences(ids)],
     ['ジャンルを整理…',()=>manage({ids})],
     ['カテゴリーを編集…',()=>display({type:'folders',ids})],
     ['RIS で書き出し',()=>download(items,'Folio')],
     ['BibTeX で書き出し',()=>download(items,'Folio','bib')],
     activeGroup&&['この登録を外す…',()=>transfer(ids)],
     activeGroup&&dest.length>0&&['移動先を選択 ›',()=>setMenu({x:e.clientX,y:e.clientY,title:'移動先',actions:dest.map(g=>[g.name,()=>transfer(ids,g)])})]
    ]}))
  }
  function entry(a){
   const first=(a.authors||'').split(/[,;，；]/)[0].trim().replace(/\.$/,'')||'著者不明'
   const year=String(a.pubYear||a.date||'').match(/^\d{4}/)?.[0]||'年不明'
   const tags=[...new Set([...a.genreNames,...categories(a).map(c=>c.name),...a.topics])]
   const rating=review(a)
   const done=shelf.readIds.has(a.uid),selected=p?.uid===a.uid
   return (<article
                  tabIndex={0}
                  draggable="true"
                  onContextMenu={e=>paperMenu(e,a)}
                  onDragStart={e=>{dragging.current=picked.has(a.uid)?chosen:[a.uid];dragPaper(e,a)}}
                  onDragEnd={()=>{dragging.current=null;document.querySelectorAll('.file-hover').forEach(b=>b.classList.remove('file-hover'))}}
                  onKeyDown={(e) => {
                    if(activeGroup&&['Delete','Backspace'].includes(e.key)&&e.target===e.currentTarget){e.preventDefault();transfer(targetIds(a))}
                    if (e.key === "Enter"  && e.target === e.currentTarget) e.currentTarget.click();
                  }}
                  className={"entry panel " + (selected ? "selected" : "")+(picked.has(a.uid)?" ticked":"")}
                  key={a.uid}
                  onClick={e => {
                    if(e.target.closest('button,input,select,a,.paper-actions'))return
                    open(a.uid)
                    if(e.detail===0||original.mode==='select')navigate('read')
                    document.querySelector('.reading')?.scrollTo(0,0)
                    if(!d.seen.includes(a.uid)&&e.detail<2){
                      if(view==='unread')openedUnread.current.add(a.uid)
                      patch("seen",a.uid,true)
                    }
                  }}
                  onDoubleClick={e=>{
                    if(original.mode!=='pdf'||e.target.closest('button,input,select,a,.paper-actions'))return
                    e.preventDefault()
                    original.open(a)
                  }}
                >
                  <input type="checkbox" aria-label={'選択 '+a.title} checked={picked.has(a.uid)} onClick={e=>e.stopPropagation()} onChange={()=>mark([a])}/>
                  {manuscript&&<small className="ref-num">{refIndex.get(a.uid)}</small>}
                  <div className="paper-lines">
                    <h3 title={a.title}>{!d.seen.includes(a.uid)&&<i className="dot"/>}{titles.label(a)}</h3>
                    <div className="paper-sub"><div className="paper-meta">
                     <span className="paper-author cut" title={'筆頭著者　'+first}>{first}</span>
                     <time title={'出版年　'+year+'　初回公開 '+a.date}>{year}</time>
                     <span className="paper-journal cut" title={a.journal}>{a.journal}</span>
                     {genre?<span className="paper-score">{({keyword:'検索語',manual:'手動',ai:'AI判定'})[genre.origin[a.uid]]}</span>:!!a.topics.length&&<span className="paper-score" title="ウォッチテーマの検索語との一致度">一致 {a.score}</span>}
                     {rating&&<span className="paper-score" title={rating.why}>AI {rating.score}</span>}
                     {done&&<span className="pill mint"><CheckCheck size={12}/>読了</span>}
                     {a.available&&<span className="pill pdf-label">PDF</span>}
                     {a.oa&&<span className="pill mint">OA</span>}
                     {a.tool&&<span className="pill yellow">ブログ候補</span>}
                     {d.summaries[a.uid]&&<Sparkles className="accent" size={13}/>}
                     {!!tags.length&&<span className="paper-topics cut" title={tags.join(' / ')}>{tags.join(' · ')}</span>}
                    </div><FolioBadges paper={a}/></div>
                  </div>
                  <div className="paper-actions">
                   {badge(d.saved.includes(a.uid),()=>patch("saved",a.uid,!d.saved.includes(a.uid)))}
                   {manuscript?<button className="icon" title="このリストから外す" onClick={e=>{e.stopPropagation();changeList(shelf.change,'remove',manuscript,[a.uid])}}><ListMinus size={16}/></button>
                    :<button className="icon" title="参考文献リストに追加" onClick={e=>{e.stopPropagation();addReferences([a.uid])}}><BookPlus size={16}/></button>}
                   <Cite paper={a} compact/>
                  </div>
                </article>)
  }
  return (
    <Shell
      help={
        <>
          <h3>論文をウォッチ</h3>
          <p>
            テーマ設定で検索語を登録します。初回と日付が変わった後の起動時、またはアプリ表示中に自動更新します。取得は各テーマにつき新着35件までです。全件を網羅する文献レビューには使えません。期間は初回公開日を基準にします。
          </p>
          <h3>一致度・AI評価・ブログ候補</h3>
          <p>
            「AI評価」は指定した論文とウォッチテーマの関係をAIが推定します。「先頭5件を評価」は絞り込み結果の先頭5件までを処理します。テーマを変更するとAI評価はリセットされます。以下は語句一致度の計算です。
          </p>
          <p>
            検索結果に30点、タイトルに語句を含むと35点、抄録だけに一致する語句があれば15点、一致語ごとに10点（最大20点）、2つ目以降のテーマごとに10点を加え、100点を上限とします。ブログ候補はソフトウェア関連語による自動分類です。
          </p>
          <h3>ジャンルで探す</h3>
          <p>左の「ジャンル」で分野を検索し、ピンでよく使う分野を固定できます。＋で好きなジャンルや検索語を追加します。既存文献にも条件が反映され、複数の分類に対応します。「ジャンル別」では未分類の文献も表示します。</p>
          <p>論文をジャンルへドラッグするか、論文の「ジャンル」から手動で登録・除外します。「自動に戻す」でキーワードとAIの判定を再び使います。ジャンル内の「蔵書をAI判定」で手元の論文も判定できます。</p>
          <p>「AI新着」からジャンルを複数選び、期間と各ジャンルの取得上限を設定します。「AIで分野を判定」は候補をローカルAIで評価し、設定した下限以上だけを取得します。キーワードを含まない論文を探すには候補の検索元をウォッチテーマにします。</p>
          <h3>整理と読了</h3><p>「カテゴリー」の＋でグループを作れます。複数の論文にチェックを入れて「分類」から追加できます。左のカテゴリーへのドラッグにも対応しています。「カテゴリー別」「テーマ別」では複数に属する論文が各見出しに表示されます。合計と選択は重複を除きます。</p>
          <p>「読了にする」で今月の読了数に加算されます。グラフの月を押すとその月に読んだ論文が開きます。設定から目標を調整できます。</p>
          <h3>AI新着と一括翻訳</h3><p>「AI新着」で期間や上限を設定し、取得した論文を選択して右の「全文翻訳」で選択した論文だけを順番に翻訳できます。作図も含める場合は「バッチ設定へ」を押します。既存の待機分と一緒に登録されるため、Folioの開始ボタンを押す前に対象とモデルを確認してください。</p>
          <h3>原稿ごとの参考文献</h3>
          <p>左下の「参考文献リスト」の＋で原稿名を入力し、中央の論文をドラッグします。チェックした複数の論文も一緒に追加できます。リストを開くと登録順で表示し、全件のコピー、TXT保存、Word用の引用リストが使えます。「このリストから外す」で元の文献や訳文は消えません。</p>
          <p>左右の境界をドラッグするか、境界を選んで左右キーで幅を調整します。ダブルクリックまたはEnterでその側の幅を元に戻します。</p>
          <h3>Folioの進み具合</h3>
          <p>各行に翻訳と図解の状態を表示します。「すべて完了」は、翻訳対象の区分と依頼した図解がすべて保存された状態です。未訳、生成漏れ、中断は別に表示します。旧版で対象数が記録されていない場合は、確認できる保存数を表示します。</p>
          <h3>保存と書き出し</h3>
          <p>
            論文をクリックすると未読から外れます。読了には数えません。しおりか自分のメモが付いている論文は保存済みに残ります。表示条件に一致する全ページをCSVまたはRISで保存できます。
          </p>
          <h3>タイトル翻訳・PDF・関連論文</h3>
          <p>右上の「モデル」で重みを取得します。「タイトル翻訳」はチェックした文献、選択した1件、表示中の文献を対象にします。「原題に戻す」でいつでも元の表示に切り替わります。論文をクリックして選択し、ダブルクリックでPDFを開きます。右欄で「選択のみ」にも変更できます。画面が狭いときは「翻訳・詳細」で選択中の文献を確認できます。「関連論文」では共通点や研究の違いを確認して文献を追加できます。</p>
          <h3>Folioで精読</h3><p>「Folioで精読」でEurope PMCとPMCの公開アーカイブに論文IDを照会し、見つからない場合はDOIや文献ページから公開PDFを探します。手元のファイルは「PDFを選択」で、以前に取り込んだPDFは「本棚」で紐付けられます。画面上部のFolioから複数PDFをまとめて処理できます。</p><h3>Wordで引用</h3>
          <p>
            論文の「引用」を本文にドラッグします。クリックするとWord用の引用をコピーします。「連携・更新」から専用テンプレートを追加し、Wordの「Paper Radar」→「引用を更新」を押します。テンプレートを使わない場合は「アプリで更新」で保存した原稿を選びます。
          </p>
        </>
      }
      actions={
        <>
          <Visual
            rows={rows}
            p={p}
            d={d}
            context={
              title +
              (q ? " ・ " + q : "") +
              (oa ? " ・ OAのみ" : "") +
              "　／　絞り込み後の全ページ"
            }
          />
          <button
            className="btn"
            disabled={!d || busy || !!working}
            data-topics=""
            onClick={() => edit(true)}
          >
            <Settings2 />
            テーマ設定
          </button>
          <button className="btn lib-sync" aria-label="テーマの文献一覧を更新" onClick={() => update()} disabled={busy} title="テーマの文献一覧を更新">
            {busy ? (
              <Busy text="取得中…" />
            ) : (
              <>
                <RefreshCw />
                <span>一覧更新</span>
              </>
            )}
          </button>
          <button className="primary lib-ai" disabled={!d} onClick={()=>news(d.discovery.genreIds?.length?undefined:genre?.id)}><Sparkles/>AI新着</button>
          <button className="btn rel-open" disabled={!d} onClick={()=>openExplorer(p||{query:''})} aria-label="関連論文" title="選択した論文から関連論文を探索"><Network/><span>関連論文</span></button>
        </>
      }
    >
      {!d ? (
        <div className="empty">{err || <Busy text="読み込み中…" />}</div>
      ) : (
        <main data-weight={thin} data-pane={pane}>
          <nav className="mini-tabs" aria-label="表示エリア">{[['side','ライブラリ'],['feed','文献一覧'],['read','翻訳・詳細']].map(([id,n])=><button key={id} aria-pressed={pane===id} onClick={()=>navigate(id)}>{n}</button>)}</nav>
          <Columns/>
          <aside className="pane paperleft" id="library-navigation">
           <div className="library-scroll scroll">
            <Lens target=".nav.on"/>
            <h4>ライブラリ</h4>
            {views.map(([k, label, I]) => (
              <button
                key={k}
                className={"nav " + (k === view && !topic ? "on" : "")}
                onClick={() => {
                  jump(k);
                }}
              >
                <I size={17} />
                <span className="grow">{label}</span>
                <small>{k==="read"?shelf.readIds.size:groups[k].length}</small>
              </button>
            ))}
            <hr className="rule" />
            <GenreShelf genres={genres} active={genre?.id} manage={manage} jump={jump} change={shelf.change} dragging={dragging}/>
            <hr className="rule" />
            <div className="row between"><h4>カテゴリー</h4><button className="icon" title="カテゴリー管理" onClick={()=>display({type:'folders',ids:chosen})}><Plus/></button></div>
            {manual.map(g=><button key={g.id} onKeyDown={async e=>{if(['Delete','Backspace'].includes(e.key)){e.preventDefault();if(confirm('「'+g.name+'」を削除しますか？ 文献は残ります。')&&await shelf.change('collection',{action:'delete',id:g.id})&&folder===g.id)jump('all')}}} onDoubleClick={()=>display({type:'folders',item:g,ids:[]})} onContextMenu={e=>groupContext(e,g,'collection')} className={'nav '+(g.id===folder?'on':'')} title="ここに論文をドロップして分類" onDragOver={e=>{if(dragging.current){e.preventDefault();e.dataTransfer.dropEffect="copy";e.currentTarget.classList.add("file-hover")}}} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.classList.remove("file-hover")}} onDrop={e=>fileInto(e,g)} onClick={()=>jump('folder',g.id)}>
              <i className="dot" style={{background:g.color}}/><span className="grow cut">{g.name}</span><small>{g.ids.length}</small>
            </button>)}
            {!manual.length&&<button className="nav make-group" onClick={()=>display({type:'folders',ids:chosen})}><FolderPlus size={16}/>カテゴリーを作成</button>}
            <hr className="rule" />
            <div className="row between">
              <h4>ウォッチテーマ</h4>
              <button
                className="icon"
                title="テーマを編集"
                onClick={() => edit(true)}
              >
                <Plus />
              </button>
            </div>
            {d.topics.map(([t, w], i) => (
              <button
                key={t}
                title={w}
                className={"nav " + (topic === t ? "on" : "")}
                onClick={() => {
                  jump("theme",t===topic?"":t);
                }}
              >
                <i
                  className="dot"
                  style={{ background: colors[i % colors.length] }}
                />
                <span className="grow cut">{t}</span>
                <small>{live.filter((p) => p.topics.includes(t)).length}</small>
              </button>
            ))}
            <div className="grow" />
            <div className="statusbox">
              <h4 className="row">
                <Radar size={16} />
                Europe PMC
              </h4>
              <small>
                {d.last ? "最終更新 " + d.last.replace("T", " ") : "取得待ち"}
                <br />
                {d.background
                  ? "バックグラウンド更新 · "
                  : d.auto
                    ? "自動更新オン · "
                    : ""}
                検索対象 {d.days}日間
              </small>
            </div>
           </div>
           <ReferenceShelf context={groupContext} lists={lists} active={manuscript?.id} display={display} jump={jump} dragging={dragging} change={shelf.change}/>
          </aside>
          <section className="center feed">
            <div className="row between">
              <h1 className="cut">
                {title}{" "}
                <small>{rows.length} 件</small>
              </h1>
              <div className="row">
                <button
                  className="btn"
                  disabled={!!working || !rows.length || busy || shelf.status.running || (!!subjectResults&&!ratingGenre)}
                  title={subjectResults&&!ratingGenre?'判定するジャンルを1つ選択してください。':undefined}
                  onClick={() => rate(rows.slice(0, 5))}
                >
                  {working ? (
                    <Busy text={working} />
                  ) : (
                    <>
                      <Sparkles />
                      {ratingGenre?'先頭5件を分野判定':'先頭5件をAI評価'}
                    </>
                  )}
                </button>
                <Menu
                  button={
                    <>
                      <Download />
                      書き出し
                    </>
                  }
                >
                  <button onClick={output}>CSV（メモつき）</button>
                  <button onClick={()=>download(rows,title)}>RIS（表示結果）</button>
                  <button onClick={()=>download(rows,title,'bib')}>BibTeX（表示結果）</button>
                  {!!selected.length&&<><button onClick={()=>download(selected,'Folio')}>RIS（選択 {selected.length} 件）</button>
                  <button onClick={()=>download(selected,'Folio','bib')}>BibTeX（選択 {selected.length} 件）</button></>}
                </Menu>
              </div>
            </div>
            {genre&&<GenreBar g={genre} filter={source} setFilter={filterSource} news={()=>news(genre.id)} edit={()=>manage({id:genre.id})} judge={()=>display({type:'judge'})}/>}
            {manuscript&&<ListActions list={manuscript} items={sources}/>}
            {shelf.status.running&&<div className="lib-running row"><Busy text={shelf.status.phase}/><small>{shelf.status.total?shelf.status.done+' / '+shelf.status.total:''}</small><span className="grow"/><button className="btn" onClick={shelf.stop}>停止</button></div>}
            {view==='digest'&&<News d={d} shelf={shelf} subject={batch?.id} select={selectResult} settings={()=>news()}/>}
            <div className="row filters wrap">
              <label className="search grow">
                <Search size={16} />
                <input
                  value={q}
                  onChange={(e) => search(e.target.value)}
                  placeholder="タイトル・抄録・著者・ジャンルを検索"
                />
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={oa}
                  onChange={(e) => toggle(e.target.checked)}
                />
                OAのみ
              </label>
              <select
                aria-label="並び順"
                value={sort}
                onChange={(e) => order(e.target.value)}
              >
                {view==='digest'&&<option value="digest">取得順</option>}
                {manuscript&&<option value="reference">登録順</option>}
                <option value="rel">一致度順</option>
                <option value="ai">AI評価順</option>
                <option value="new">新しい順</option>
                <option value="old">古い順</option>
                <option value="abc">タイトル A–Z</option>
              </select>
            </div>
            <Filters all={all} value={fields} update={filter}/>
            <div className="lib-tools row wrap">
             <label className="check" title="全ページの検索結果を選択"><input type="checkbox" disabled={!rows.length} checked={checked(rows)} onChange={()=>mark(rows)}/>全件</label>
             <select aria-label="表示のまとめ方" value={layout} onChange={e=>{arrange(e.target.value);localStorage.setItem('radar:layout',e.target.value)}}>
              <option value="list">一覧表示</option><option value="year">出版年別</option><option value="genre">ジャンル別</option><option value="category">カテゴリー別</option><option value="theme">テーマ別</option>
             </select>
             <select aria-label="保存状態" value={only} onChange={e=>limit(e.target.value)}>
              <option value="any">すべての状態</option><option value="active">処理中</option><option value="pending">一括処理待ち</option><option value="partial">途中・要確認</option><option value="readyText">翻訳完了</option><option value="readyArt">図解完了</option><option value="complete">すべて完了</option><option value="pdf">PDFあり</option><option value="missing">PDFなし</option><option value="todo">訳文・図解なし</option><option value="translated">訳文あり</option><option value="art">図解あり</option><option value="unfiled">未分類</option>
             </select>
             <span className="grow"/>
             {!selected.length&&<button disabled={!rows.length} className="batch-intro" title="複数の論文にチェックを付けると一括翻訳できます" onClick={()=>{if(rows.length)mark(rows.slice(0,10));else notice('論文がありません。')}}><ListFilter size={14}/>先頭{Math.min(rows.length,10)}件を選択</button>}
             <div className="list-scale" role="group" aria-label="一覧の文字サイズ">
              <button aria-label="一覧を縮小" disabled={listSize<=12} onClick={()=>sizeTo(listSize-1)}>−</button>
              <button title="標準の15pxに戻す" onClick={()=>sizeTo(15)}>{listSize}px</button>
              <button aria-label="一覧を拡大" disabled={listSize>=24} onClick={()=>sizeTo(listSize+1)}>＋</button>
             </div>
             <select aria-label="タイトルの太さ" value={thin} onChange={e=>{weight(e.target.value);localStorage.setItem('radar:weight32',e.target.value)}}>
              <option value="bold">太字</option><option value="light">細字</option><option value="regular">標準</option>
             </select>
            </div>
            <BatchBar papers={selected} genre={()=>manage({ids:chosen})} reference={()=>addReferences(chosen)} clear={clear} organize={()=>display({type:'folders',ids:chosen})} shelf={shelf}/>
            {(d.errors.length > 0 || err) && (
              <p className="hint error">{err || d.errors.join(" ")}</p>
            )}
            <div style={{'--list-size':listSize+'px'}} className={'scroll grow paper-list'+(!sections?' gliding':'')} ref={list}>
              {!sections&&<Lens target=".entry.selected"/>}
              {sections?sections.map(g=><Section key={g.id} group={g} select={mark} checked={checked(g.items)} entry={entry}/>):shown.map(entry)}
              {!rows.length && (
                <div className="empty">
                  {view==='digest'&&!shelf.status.running&&!d.digest.ids?.length ? <><Sparkles size={30}/><span>{!d.digest.at?'AI新着の条件を設定してください。':d.discovery.pdfOnly?'条件に合うPDF付きの論文はありません。':'この期間の該当論文は0件です。'}</span><button className="btn" onClick={()=>display({type:'news'})}>期間・テーマを選ぶ</button></> : busy ? (
                    <Busy text="論文を取得しています…" />
                  ) : (
                    <>
                      <BookOpen size={32} />
                      {manuscript&&!sources.length?<><span>この原稿の参考文献を集めましょう。</span><button className="btn" onClick={()=>jump('all')}>すべての論文から選ぶ</button></>:'条件に一致する論文がありません。'}
                    </>
                  )}
                </div>
              )}
            </div>
            {!sections&&<Pager
              page={start}
              count={rows.length}
              size={PAGE_SIZE}
              go={(v) => {
                open("");
                go(v);
              }}
            />}
          </section>
          <aside className="pane scroll reading" id="paper-details">
            <TitleTools titles={titles} items={selected.length?selected:p?[p]:[]} shown={shown} models={()=>manageModels(true)}/>
            <TranslatePanel papers={selected} current={p} revision={modelRevision} modelsDialog={()=>manageModels(true)}/>
            <Metrics d={d} genres={genres} rows={rows} all={all} manual={manual} themes={themes} shelf={shelf} jump={jump}/>
            {p&&<div className="lib-file-actions row wrap">
             <button aria-pressed={shelf.readIds.has(p.uid)} onClick={()=>shelf.mark([p.uid],!shelf.readIds.has(p.uid))}><CheckCheck size={16}/>{shelf.readIds.has(p.uid)?'今月読了済み':'読了にする'}</button>
             <button onClick={()=>display({type:'folders',ids:[p.uid]})}><FolderPlus size={15}/>分類{categories(p).length?' '+categories(p).length:''}</button>
             {!!d.seen.includes(p.uid)&&<button onClick={()=>patch('seen',p.uid,false)}>未読に戻す</button>}
            </div>}
            {p&&!p.work.idle&&<FolioBadges paper={p} detail/>}
            {p&&<OriginalButton reader={original} p={p}/>}
            {p && <ReadPaper key={"open:"+p.uid} paper={p}/>}
            <WordTools paper={p} manuscript={manuscript?.id} />
            {p ? (
              <Detail
                key={p.uid}
                titles={titles}
                p={p}
                d={d}
                patch={patch}
                rate={rate}
                working={working}
                rating={review(p)}
                ratingLabel={ratingGenre?'AI判定 · '+ratingGenre.name:subjectResults?'AI分野判定':''}
                genreTags={<GenreTags paper={p} groups={paperGenres(p)} manage={manage} jump={jump}/>}
              />
            ) : (
              <div className="empty">
                <FileText size={33} />
                論文を選ぶと詳細を表示します。
              </div>
            )}
          </aside>
          {panel?.type==='record'&&<EditRecord item={panel.item} change={shelf.change} close={()=>display(null)}/>}
          {menu&&<Actions menu={menu} close={()=>setMenu(null)}/>}
          {panel?.type==='reference'&&<ReferenceDialog panel={panel} lists={lists} change={shelf.change} close={()=>display(null)} deleted={id=>{if(manuscript?.id===id)jump('all')}}/>}
          {panel?.type==='folders'&&<Folders item={panel.item} d={d} ids={panel.ids} change={shelf.change} close={()=>display(null)} jump={id=>id?jump('folder',id):jump('all')}/>}
          {panel?.type==='genres'&&<GenreDialog panel={panel} genres={genres} shelf={shelf} active={genre?.id} jump={jump} close={()=>display(null)} news={news}/>}
          {panel?.type==='judge'&&genre&&<JudgeDialog g={genre} chosen={chosen} all={all} shelf={shelf} close={()=>display(null)}/>}
          {panel?.type==='news'&&<Discovery genreId={panel.genreId} d={d} shelf={shelf} close={()=>display(null)} jump={()=>jump('digest')}/>}
          {settings && <Config d={d} close={() => edit(false)} save={update} />}
        </main>
      )}
      {models&&<WeightManager close={()=>{manageModels(false);checkModels(n=>n+1)}}/>}
      {d && explore && <Related origin={explore} data={d} update={set} close={()=>openExplorer(null)}/>}
    </Shell>
  );
}


