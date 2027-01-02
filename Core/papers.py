"""Europe PMC literature collection. Persist searchable metadata locally."""

import concurrent.futures, datetime as dt, json, html, re, ssl, urllib.parse, urllib.request, os, threading
from pathlib import Path
import certifi, library
import time
import urllib.error

HOME = Path(
    os.environ.get("RADAR_HOME", Path(os.environ["LOCALAPPDATA"]) / "ResearchDeskJP")
)
HOME.mkdir(exist_ok=True, parents=True)
FILE = HOME / "papers.json"
LOCK = threading.RLock()
FETCH = threading.Lock()
DEFAULTS = [["文献検索", "literature search, systematic review"]]

def load():
    return library.defaults(_load())


def _load():
    if FILE.exists():
        d = json.loads(FILE.read_text("utf-8"))
        d.setdefault("ratings", {})
        for p in d["papers"]:
            for key in ("title","authors","abstract"):
                if "<" in p.get(key,"") or "&lt;" in p.get(key,""): p[key]=clean(p[key])
        return d
    return dict(
        topics=DEFAULTS,
        days=365,
        papers=[],
        saved=[],
        seen=[],
        notes={},
        summaries={},
        ratings={},
        auto=True,
        background=False,
        last="",
        errors=[],
        history={},
    )


def store(d):
    # Retain local corrections even when a refresh replaces the Europe PMC record.
    overrides=d.get('fieldEdits',{})
    for paper in d['papers']:
        paper.update(overrides.get(paper['uid'],{}))
    tmp = FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(d, ensure_ascii=False), "utf-8")
    os.replace(tmp, FILE)


def clean(s):
    plain = html.unescape(s or "")
    plain = re.sub(r"</?(?:p|br|title|abstract|sec|div)(?:\s[^>]*)?/?>", " ", plain, flags=re.I)
    plain = re.sub(r"</?[a-zA-Z][\w:.-]*(?:\s[^>]*)?/?>", "", plain)
    return re.sub(r"\s+", " ", plain).strip()


def collect(topic, days, oa=False, limit=35, rules=None):
    label, terms = topic
    terms = [t.strip().replace('"', "") for t in terms.split(",") if t.strip()]
    today = dt.date.today()
    rules=rules or {}
    field='TITLE' if rules.get('field')=='title' else 'TITLE_ABS'
    joiner=' AND ' if rules.get('logic')=='all' else ' OR '
    query = '('+joiner.join(field+':"'+t+'"' for t in terms)+')'
    for term in rules.get('required',[]):
        query+=' AND TITLE_ABS:"'+term+'"'
    for term in rules.get('avoid',[]):
        query+=' NOT TITLE_ABS:"'+term+'"'
    query+=' AND FIRST_PDATE:['+str(today - dt.timedelta(days=days - 1))+' TO '+str(today)+']'
    if oa: query += " AND OPEN_ACCESS:Y"
    params = urllib.parse.urlencode(
        dict(
            query=query,
            resultType="core",
            format="json",
            pageSize=limit,
            sort="FIRST_PDATE_D desc",
        )
    )
    req = urllib.request.Request(
        "https://www.ebi.ac.uk/europepmc/webservices/rest/search?" + params,
        headers={"User-Agent": "ResearchDeskJP/1.0"},
    )
    context = ssl.create_default_context(cafile=certifi.where())
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=20, context=context) as response:
                res = json.load(response)
            break
        except urllib.error.HTTPError as exc:
            exc.close()
            if attempt == 2 or exc.code not in (408, 429, 500, 502, 503, 504):
                raise
            delay = exc.headers.get("Retry-After", "") if exc.headers else ""
            if delay and (not delay.isdigit() or int(delay) > 30):
                raise
            time.sleep(int(delay) if delay else 2**attempt)
        except (TimeoutError, ConnectionError, urllib.error.URLError):
            if attempt == 2:
                raise
            time.sleep(2**attempt)
    return records(res, label)


def records(res, label=None):
    if "resultList" not in res:
        raise ValueError("検索結果を取得できません")
    out = []
    for a in res["resultList"].get("result", []):
        if not a.get("title"):
            continue
        ji = a.get("journalInfo", {}).get("journal", {})
        doi = a.get("doi", "")
        title = clean(a["title"])
        abstract = clean(a.get("abstractText"))[:10000]
        date = a.get("firstPublicationDate") or a.get("pubYear", "")
        uid = doi.lower() or a["source"] + ":" + a["id"]
        tool = bool(
            re.search(
                r"\b(?:toolkit|software|algorithm|pipeline|package|workflow|web server|command.line|open.source|bioinformatics tool|github|bioconductor|python library|computational tool|assembler|R package)\b",
                title + " " + abstract,
                re.I,
            )
        )
        out.append(
            dict(
                uid=uid,
                doi=doi,
                pmid=a.get("pmid"), pmcid=a.get("pmcid"),
                url="https://europepmc.org/article/" + a["source"] + "/" + a["id"],
                title=title,
                abstract=abstract,
                date=date,
                pubYear=str(a.get('pubYear') or date[:4]),
                journal=ji.get("medlineAbbreviation")
                or ji.get("title")
                or a.get("source"),
                authors=clean(a.get("authorString")),
                volume=clean(str(a.get("journalInfo", {}).get("volume") or "")),
                issue=clean(str(a.get("journalInfo", {}).get("issue") or "")),
                pages=clean(str(a.get("pageInfo") or "")),
                openPDF=[u["url"] for u in (a.get("fullTextUrlList") or {}).get("fullTextUrl",[]) if u.get("url") and u.get("documentStyle","").lower()=="pdf" and u.get("availabilityCode") in ("OA","F")][:4],
                oa=a.get("isOpenAccess") == "Y",
                tool=tool,
                topics=[label] if label else [],
            )
        )
    return out


def refresh(only=None):
    if not FETCH.acquire(blocking=False):
        raise ValueError("更新中です。少し待ってから再読み込みしてください。")
    try:
        with LOCK:
            d = load()
        topics = [t for t in d["topics"] if not only or t[0] == only]
        if not topics:
            raise ValueError("検索テーマを指定してください。")
        errors = []
        batches = {}
        with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
            jobs = {t[0]: pool.submit(collect, t, d["days"]) for t in topics}
            for k, j in jobs.items():
                try:
                    batches[k] = j.result()
                except Exception as e:
                    errors.append(
                        k
                        + " の取得に失敗しました（"
                        + (
                            "HTTP " + str(e.code)
                            if isinstance(e, urllib.error.HTTPError)
                            else type(e).__name__
                        )
                        + "）。前回の結果を保持しています。"
                    )
        # The independent daily update must not import PDF-less papers behind
        # the discovery filter. Never remove or hide existing library records.
        required=d['discovery']['pdfOnly']
        ready={}
        if required:
            import pdf_cache
            known={p['uid'] for p in d['papers']}
            candidates={p['uid']:p for batch in batches.values() for p in batch
                        if p['uid'] not in known and pdf_cache.possible(p)}
            with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
                for uid,record in zip(candidates,pool.map(pdf_cache.fetch,candidates.values())):
                    if record: ready[uid]=record

        with LOCK:
            d = load()

            byid = {p["uid"]: p for p in d["papers"]}
            now = dt.datetime.now().isoformat(timespec="minutes")
            for k, ps in batches.items():
                d["history"][k] = now
                for p in ps:
                    old = byid.get(p["uid"])
                    if not old and (required or d['discovery']['pdfOnly']) and p['uid'] not in ready:
                        continue
                    if old:
                        p["topics"] = list(dict.fromkeys(old["topics"] + p["topics"]))
                        p["added"] = old.get("added", now)
                    else:
                        p["added"] = now
                    byid[p["uid"]] = p
            d['pdfs'].update(ready)
            if batches and not only and not errors:
                d["last"] = now
            d["errors"] = errors
            # Keep previously imported items, their links and reading records outside the discovery window.
            d["papers"] = sorted(byid.values(), key=lambda p: p["date"], reverse=True)
            store(d)
            return d
    finally:
        FETCH.release()


def action(body):
    op = body.get("op", "get")
    if op == "refresh":
        return refresh(body.get("only"))
    with LOCK:
        d = load()
        uid = body.get("uid")
        if op == "get":
            return d
        if op == "config":
            if FETCH.locked():
                raise ValueError("更新の完了をお待ちください。")
            topics = body["topics"]
            if (
                not 1 <= len(topics) <= 15
                or len({a for a, b in topics}) != len(topics)
                or any(
                    not a.strip() or not b.strip(" ,") or len(a) > 45 or len(b) > 300
                    for a, b in topics
                )
            ):
                raise ValueError(
                    "テーマ名は重複なしで1〜15件、検索語は各300文字以内で入力してください。"
                )
            same = [a for a, b in topics if [a, b] in d["topics"]]
            for p in d["papers"]:
                p["topics"] = [t for t in p["topics"] if t in same]
            d["history"] = {k: v for k, v in d["history"].items() if k in same}
            if d["topics"] != topics:
                d["ratings"] = {}
                if d["discovery"]["topic"] not in [a for a,b in topics]: d["discovery"]["topic"]=""
            d.update(
                topics=topics,
                days=max(1, min(3650, int(body["days"]))),
                auto=bool(body["auto"]),
                background=bool(body.get("background")) and bool(body["auto"]),
                last="",
            )
        elif op in ("saved", "seen"):
            if body.get("value"):
                if uid not in d[op]:
                    d[op].append(uid)
            elif uid in d[op]:
                d[op].remove(uid)
        elif op == "ratings":
            value = body.get("value")
            if not isinstance(value, dict) or not 0 <= int(value["score"]) <= 100:
                raise ValueError("評価点が不正です。")
            d["ratings"][uid] = {
                "score": int(value["score"]),
                "why": str(value["why"])[:700],
                "source": str(value.get("source", ""))[:2000],
            }
        elif op in ("notes", "summaries"):
            value = str(body["value"]).strip()[:8000]
            if value:
                d[op][uid] = value
            else:
                d[op].pop(uid, None)
        else:
            raise ValueError("操作が不明です")
        store(d)
        return d if op == "config" else {"ok": True}



