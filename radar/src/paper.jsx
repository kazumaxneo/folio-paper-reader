import {usePdfDrop} from './pdf-drop'
import {useFullText} from './fulltext'
import {matches,years,normalizeSearch,containsTerms} from './catalog.mjs'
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
import {useTitles,WeightManager} from './title-tools'
import {useOriginal} from './original'
import {Metrics,BatchBar} from './metrics'
import {FolderPlus,Folder,CheckCheck,Settings,MoreHorizontal,Layers,ChevronDown} from 'lucide-react'
import { Cite, WordTools, dragPaper } from "./word";
import { LiquidDeck } from "./liquid";
import { useActivity } from "./activity";
import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Bookmark,
  Square,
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
function Detail({ p, calculation, titles, d, patch, rate, working, rating, genreTags, ratingLabel }) {
  const [more, details] = useState(false);
  const [note, set] = useState(d.notes[p.uid] || ""),
    [busy, run] = useState(false);
  const id = p.uid,
    summary = d.summaries[id];
  async function summarize() {
    run(true);
    const generation=calculation.begin()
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
      if(calculation.current(generation))await patch("summaries", id, s);
    } catch (e) {
      if(calculation.current(generation))fail(e);
    } finally {
      calculation.end();run(false);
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
        <b>{p.journal}</b>{p.journal&&p.date?' · ':''}{p.date}
      </div>
      <div className="row wrap">
        {p.url&&<a className="btn small" target="_blank" rel="noreferrer" href={p.url}>
          Europe PMC <ArrowUpRight size={14} />
        </a>}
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
      </div>
    </div>
  );
}
export default function Paper() {
  const { track } = useActivity();
  const saved=useMemo(()=>{try{return JSON.parse(localStorage.getItem('folio:library32'))||{}}catch{return {}}},[])
  const [floors,setFloors]=useState({})
  const [breadth,setBreadth]=useState(null)
  const [fields,filter]=useState(saved.fields||{}),[menu,setMenu]=useState(null)
  const [d, set] = useState(),
    [view, choose] = useState(['saved','results','tool'].includes(saved.view)?'all':saved.view??'all'),
    [topic, pick] = useState(""),
    [q, search] = useState(saved.q??""),
    [sort, order] = useState(saved.sort??"rel"),
    [id, open] = useState(saved.id??""),
    [busy, doing] = useState(false),
    [page, go] = useState(saved.page??0),
    [err, error] = useState(""),
    [working, rating] = useState("");
  const shelf=useShelf(d,set)
  const titles=useTitles(),original=useOriginal()
  const picker=useRef(null),epoch=useRef(0)
  const [pending,count]=useState(0),[stopping,setStopping]=useState(false)
  const calculation={
    begin(){count(n=>n+1);return epoch.current},
    current(id){return id===epoch.current},
    end(){count(n=>n-1)}
  }
  const canStop=!!(pending||titles.running||original.pending||shelf.status.running)
  async function stopCalculations(){
    if(stopping||!canStop)return
    setStopping(true)
    epoch.current++
    titles.stop()
    original.cancel()
    try{
      if(shelf.status.running)await shelf.stop()
      if(pending||shelf.status.running)await api('stop-inference')
      if(!shelf.status.running)notice('計算を停止しました。保存済みの結果は残ります。')
    }catch(e){fail(e)}
    finally{setStopping(false)}
  }
  const [models,manageModels]=useState(false)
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
  const {status:dropStatus,importFiles}=usePdfDrop(next=>{set(next);jump('pdf');arrange('list');order('imported')})
  const [folder,selectFolder]=useState(saved.folder??''),[panel,display]=useState(null),[chosen,select]=useState(Array.isArray(saved.chosen)?saved.chosen:[])
  const [period,month]=useState(saved.period??''),[layout,arrange]=useState(saved.layout||localStorage.getItem('radar:layout')||'list')
  const [only,limit]=useState(saved.only??'any')
  const [thin]=useState(localStorage.getItem('radar:weight32')||localStorage.getItem('radar:weight')||'bold')
  const [listSize,resize]=useState(()=>Math.min(24,Math.max(12,Number(localStorage.getItem('radar:listSize'))||15)))
  function sizeTo(n){resize(n);localStorage.setItem('radar:listSize',String(n))}
  const [source,filterSource]=useState(saved.source||''),[resultGroup,selectResult]=useState(saved.resultGroup||'')
  const manage=(opts={})=>display({type:'genres',...opts})
  const news=genreId=>display({type:'news',genreId})
  function jump(target,param=''){
    filter({});filterSource("");selectResult("");navigate('feed');choose(target==='theme'?'all':target)
    selectFolder(['folder','manuscript','genre'].includes(target)?param:'');pick(target==='theme'?param:'')
    month(target==='read'?param:'');search('');limit('any');go(0);open('')
    if(target==='digest')order('digest')
    else if(target==='genre')order('new')
    else if(target==='manuscript')order('reference')
    else if(sort==='digest'||sort==='reference')order('rel')
    if(target!=='all'&&!['list','year'].includes(layout))arrange('list')
  }
  const lastTry = useRef(0),
    list = useRef();
  async function update() {
    doing(true);
    lastTry.current = Date.now();
    try {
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
    const generation=calculation.begin()
    rating("評価中…");
    let i = 0;
    try {
      for (let p of batch) {
        if(!calculation.current(generation))return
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
        if(!calculation.current(generation))return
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
      if(calculation.current(generation))notice(batch.length + " 件を評価しました。");
    } catch (e) {
      if(calculation.current(generation))fail(e);
    } finally {
      calculation.end()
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
    genre:all.filter(p=>genre?.members.has(p.uid)),manuscript:sources,all,unread:all.filter(p=>!d.readingLog[p.uid]?.length),saved:all.filter(p=>d.saved.includes(p.uid)||d.notes[p.uid]),
    tool:all.filter(p=>p.tool),read:all.filter(p=>readIn(d,p.uid,period)),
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
  const candidates=groups[view]||all
  const eligible = candidates
    .filter(
      (p) =>
        matches(p,fields) &&
        (!genre||!source||genre.origin[p.uid]===source) &&
        (view!=='digest'||!batch||batch.ids.includes(p.uid)) &&
        (only==='any'||(only==='missing'&&!p.available)||(only==='pdf'&&p.available)||(only==='todo'&&!p.results)||(only==='translated'&&p.progress?.translations)||(only==='art'&&p.progress?.figures)||(only==='active'&&p.work.live)||(only==='pending'&&p.work.waiting)||(only==='partial'&&p.work.partial)||(only==='complete'&&p.work.finished)||(only==='readyText'&&p.work.tx.style==='done')||(only==='readyArt'&&p.work.pic.style==='done')||(only==='unfiled'&&!categories(p).length)) &&
        (!topic || p.topics.includes(topic))
    )
  const terms=normalizeSearch(q).split(/\s+/).filter(Boolean)
  const searchingPdf=!!fields.includePdf&&terms.length>0
  const index=useFullText(eligible,searchingPdf)
  const found=eligible.filter(p=>containsTerms(p,titles.label(p),fields,terms,index.text(p)))
    .sort(
      (a, b) =>
        (sort==='imported'? (b.importedAt||0)-(a.importedAt||0):sort==='abc'?a.title.localeCompare(b.title,'en',{sensitivity:'base',numeric:true}):sort==='old'?a.date.localeCompare(b.date):sort==="reference"?refIndex.get(a.uid)-refIndex.get(b.uid):sort==="digest"?digestIds.get(a.uid)-digestIds.get(b.uid):sort === "ai"
          ? (review(b)?.score ?? -1) -
            (review(a)?.score ?? -1)
          : sort === "rel"
            ? b.score - a.score
            : 0) ||
        b.date.localeCompare(a.date) ||
        a.title.localeCompare(b.title),
    );
  const groupKey=genre?.id||'library'
  const floor=floors[groupKey]||0
  const scope=breadth??d?.discovery?.breadth??50
  const scoreOf=p=>review(p)?.score
  const unseen=found.filter(p=>!Number.isFinite(scoreOf(p))).length
  const reading=!!d&&view==='read', newsView=view==='digest'
  const rows=reading||newsView||!floor?found:found.filter(p=>!Number.isFinite(scoreOf(p))||scoreOf(p)>=floor)
  const dial=reading?{
   label:'月間達成率',value:Math.min(100,Math.round(100*shelf.readIds.size/d.goal)),unit:'%',
   hint:'今月の読書目標に対する達成率',caption:'今月 '+shelf.readIds.size+' / '+d.goal+' 本'
  }:newsView?{
   label:'探索範囲',value:scope,unit:'%',change:setBreadth,reset:50,
   hint:'次の取得候補の幅。AI新着の条件で保存または取得してください。',
   caption:(scope<25?'狭い · タイトル限定':scope<=65?'標準 · 検索条件に従う':'広い · 候補を増やす')+' ｜ 次のAI新着に適用'
  }:{
   label:genre?'適合度':'AI関連度',value:floor,reset:0,
   change:n=>{setFloors(prev=>({...prev,[groupKey]:n}));go(0)},
   hint:'AI評価の下限を調整。未評価の論文は残ります。',
   caption:floor+'点以上 '+(rows.length-unseen)+'件 ＋ 未評価 '+unseen+'件 / 全'+found.length+'件'
  }
  const start = Math.min(page, Math.max(0, Math.ceil(rows.length / PAGE_SIZE) - 1));
  const sections=layout==='list'?null:layout==='year'?years(rows,sort==='old'):makeSections(rows,layout==='genre'?genres:layout==='theme'?themes:manual)
  const shown=sections?rows:rows.slice(start*PAGE_SIZE,(start+1)*PAGE_SIZE)
  const p =

    shown.find((p) => p.uid === id) ||
    shown[0];
  const mounted=useRef(false)
  useEffect(()=>{
    if(!d)return
    if((view==='genre'&&!genre)||(view==='manuscript'&&!manuscript)||(view==='folder'&&!current)||(topic&&!themes.some(g=>g.name===topic))){jump('all');return}
    localStorage.setItem('folio:library32',JSON.stringify({view,folder,topic,q,fields,sort,layout,only,id,page,period,chosen,source,resultGroup,digestAt:d.digest.at}))
  },[d,view,folder,topic,q,fields,sort,layout,only,id,page,period,chosen,source,resultGroup])
  useEffect(() => {
    if(!mounted.current){mounted.current=true;return}
    go(0);
    open("");
  }, [topic, view, q, sort, folder, period, layout, only, fields, source, resultGroup]);
  useEffect(() => {
    list.current?.scrollTo(0, 0);
  }, [start, topic, view, q, sort, folder, period, layout, only, fields, source, resultGroup]);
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
     titles.translated&&['原題に戻す',titles.restore],
     ['AIモデルの管理…',()=>manageModels(true)],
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
   const done=!!d.readingLog[a.uid]?.length,selected=p?.uid===a.uid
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
                    if(e.detail===0)navigate('read')
                    document.querySelector('.reading')?.scrollTo(0,0)
                  }}
                  onDoubleClick={e=>{
                    if(e.target.closest('button,input,select,a,.paper-actions'))return
                    e.preventDefault()
                    original.open(a)
                  }}
                >
                  <input type="checkbox" aria-label={'選択 '+a.title} checked={picked.has(a.uid)} onClick={e=>e.stopPropagation()} onChange={()=>mark([a])}/>
                  {manuscript&&<small className="ref-num">{refIndex.get(a.uid)}</small>}
                  <div className="paper-lines">
                    <h3 title={a.title}>{!d.readingLog[a.uid]?.length&&<i className="dot"/>}{titles.label(a)}</h3>
                    <div className="paper-sub"><div className="paper-meta">
                     <span className="paper-author cut" title={'筆頭著者　'+first}>{first}</span>
                     <time title={'出版年　'+year+'　初回公開 '+a.date}>{year}</time>
                     <span className="paper-journal cut" title={a.journal}>{a.journal}</span>
                     {genre?<span className="paper-score">{({keyword:'検索語',manual:'手動',ai:'AI判定'})[genre.origin[a.uid]]}</span>:!!a.topics.length&&<span className="paper-score" title="ウォッチテーマの検索語との一致度">一致 {a.score}</span>}
                     {rating&&<span className="paper-score" title={rating.why}>AI {rating.score}</span>}
                     {done&&<span className="pill mint"><CheckCheck size={12}/>読書済み</span>}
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
      actions={<button className="stop-compute" disabled={!canStop||stopping} title="PDF取得・要約・AI評価・AI新着を停止" onClick={stopCalculations}><Square size={13} fill="currentColor"/>{stopping?'停止中…':'計算停止'}</button>}
    >
      {!d ? (
        <div className="empty">{err || <Busy text="読み込み中…" />}</div>
      ) : (
        <main data-weight={thin} data-pane={pane}>
          <nav className="mini-tabs" aria-label="表示エリア">{[['side','ライブラリ'],['feed','文献一覧'],['read','翻訳・詳細']].map(([id,n])=><button key={id} aria-pressed={pane===id} onClick={()=>navigate(id)}>{n}</button>)}</nav>
          <Columns/>
          {dropStatus&&<div className="pdf-drop-status" role="status"><strong>{dropStatus}</strong></div>}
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
                <small>{k==='read'?all.length-groups.unread.length:groups[k].length}</small>
              </button>
            ))}
            <hr className="rule" />
            <GenreShelf genres={genres} active={genre?.id} manage={manage} jump={jump} change={shelf.change} dragging={dragging}/>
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
                <button className="icon lib-sync" aria-label="一覧を更新" aria-busy={busy} title="一覧を更新" disabled={busy} onClick={()=>update()}><RefreshCw size={17}/></button>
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
                  type="search" aria-label="キーワード検索"
                  placeholder="キーワード検索（スペース区切りでAND検索）"
                />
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
                <option value="imported">PDF登録順</option><option value="new">新しい順</option>
                <option value="old">古い順</option>
                <option value="abc">タイトル A–Z</option>
              </select>
            </div>
            <Filters all={all} value={fields} update={filter} index={index} active={searchingPdf} reset={()=>{filter({});search("");if(!newsView&&!reading)dial.change(0)}}/>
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
            <Metrics key={view+groupKey} dial={dial} d={d} genres={genres} rows={rows} all={all} manual={manual} themes={themes} shelf={shelf} jump={jump}/>
            <ReadPaper key={'open:'+(p?.uid||'no-paper')} paper={p}>
             <button className="btn lib-ai" onClick={()=>news(d.discovery.genreIds?.length?undefined:genre?.id)}><Sparkles size={15}/>AI新着</button>
             <button className="btn rel-open" onClick={()=>openExplorer(p||{query:''})} aria-label="関連論文" title="関連論文を探索"><Network size={15}/>関連論文</button>
            </ReadPaper>
            {p&&<div className="lib-file-actions row wrap">
             <button aria-pressed={shelf.readIds.has(p.uid)} onClick={()=>shelf.mark([p.uid],!shelf.readIds.has(p.uid))}><CheckCheck size={16}/>{shelf.readIds.has(p.uid)?'今月の記録を取り消す':d.readingLog[p.uid]?.length?'今月も読んだ':'読書済みにする'}</button>
             <button onClick={()=>display({type:'folders',ids:[p.uid]})}><FolderPlus size={15}/>分類{categories(p).length?' '+categories(p).length:''}</button>
            </div>}
            {p&&!p.work.idle&&<FolioBadges paper={p} detail/>}
            <div className="library-import">
              <input ref={picker} hidden type="file" accept=".pdf,application/pdf" multiple onChange={e=>{
                const files=Array.from(e.target.files)
                e.target.value=''
                importFiles(files)
              }}/>
              <button className="btn" disabled={!!dropStatus} title="PDFを選択してライブラリに追加（複数可）" onClick={()=>picker.current.click()}><FileText size={16}/>PDFを読み込む</button>
            </div>
            <WordTools paper={p} manuscript={manuscript?.id} />
            {p ? (
              <Detail calculation={calculation}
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
          {panel?.type==='news'&&<Discovery breadth={scope} savedBreadth={setBreadth} genreId={panel.genreId} d={d} shelf={shelf} close={()=>display(null)} jump={()=>jump('digest')}/>}
        </main>
      )}
      {models&&<WeightManager close={()=>manageModels(false)}/>}
      {d && explore && <Related origin={explore} data={d} update={set} close={()=>openExplorer(null)}/>}
    </Shell>
  );
}


