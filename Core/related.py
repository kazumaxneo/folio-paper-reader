"""Find bibliographic neighbours. Only an explicit save may modify the library."""
import concurrent.futures
import datetime as dt
import hashlib
import json
import re
import secrets
import ssl
import threading
import time
import urllib.parse
import urllib.request
from collections import OrderedDict

import certifi
import local_ai
import papers
import pdf_cache

EPMC = "https://www.ebi.ac.uk/europepmc/webservices/rest/"
ELINK = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/elink.fcgi"
CONTEXT = ssl.create_default_context(cafile=certifi.where())
LOCK = threading.RLock()
NCBI = threading.Lock()
MAPS = OrderedDict()
CACHE = papers.HOME / "related-ai.json"
LAST = 0
STOP = set(("with from this their that more into role using based through model study studies "
            "between analysis after effects effect different human overview review during among "
            "results new novel approach paper journal research investigation reveals reveal "
            "first report case implications further research article clinical comparative abstract").split())


def request(url, **args):
    global LAST
    req = urllib.request.Request(url + "?" + urllib.parse.urlencode(args),
                                 headers={"User-Agent": "FolioPaperReader/3.3 (literature search)"})
    if url == ELINK:
        with NCBI:
            time.sleep(max(0, LAST + .4 - time.monotonic()))
            LAST = time.monotonic()
    with urllib.request.urlopen(req, timeout=13, context=CONTEXT) as f:
        return json.load(f)


def search(query, size=40):
    return papers.records(request(EPMC + "search", query=query, format="json",
                                  pageSize=size, resultType="core"))


def normal(title):
    return re.sub(r"[\W_]+", "", title.casefold())


def identities(p):
    keys = set()
    for name in ("uid", "doi", "pmid", "pmcid"):
        if p.get(name):
            keys.add(name + ":" + str(p[name]).strip().casefold())
    title = normal(p.get("title", ""))
    if len(title) >= 20:
        keys.add("title:" + title)
    return keys


def terms(title):
    return list(dict.fromkeys(t for t in re.findall(r"[^\W_]{3,}(?:-[^\W_]+)*", title.casefold())
                              if t not in STOP and not t.isdigit()))


def pubmed(pmid):
    data = request(ELINK, dbfrom="pubmed", db="pubmed", id=pmid, linkname="pubmed_pubmed",
                   cmd="neighbor_score", retmode="json", tool="folio_paper_reader")
    groups = data["linksets"][0].get("linksetdbs", [])
    return [str(it["id"]) for group in groups for it in group["links"] if str(it["id"]) != pmid][:45]


def citations(pmid, direction):
    key = "reference" if direction == "references" else "citation"
    data = request(EPMC + "MED/" + pmid + "/" + key + "s", format="json", pageSize=100)
    return [str(it["id"]) for it in data.get(key + "List", {}).get(key, [])
            if it.get("source") == "MED" and it.get("id")]


def resolve(data, shelf, warnings):
    uid = data.get("uid")
    if uid:
        local = next((p for p in shelf if p["uid"] == uid), None)
        if local:
            if not local.get("pmid") and (local.get("doi") or local.get("pmcid")):
                try:
                    indexed = resolve({"query": local.get("doi") or local["pmcid"]}, [], [])
                    return {**local, "pmid": indexed.get("pmid"),
                            "abstract": local.get("abstract") or indexed.get("abstract", "")}
                except ValueError:
                    pass
            return local
    if data.get("map"):
        return entry(data)[1]["paper"]
    title = papers.clean(str(data.get("query") or ""))[:500]
    if not title:
        raise ValueError("起点の論文のタイトル、DOI または PMID を指定してください。")
    doi = re.fullmatch(r"(?:https?://(?:dx\.)?doi\.org/|doi\s*:\s*)?(10\.\d{4,9}/[^\s\"<>]+)", title, re.I)
    pmid = re.fullmatch(r"(?:PMID\s*:?\s*)?(\d{4,10})", title, re.I)
    pmc = re.fullmatch(r"PMC\d{4,10}", title, re.I)
    if doi:
        query = 'DOI:"' + doi[1] + '"'
    elif pmid:
        query = "EXT_ID:" + pmid[1] + " AND SRC:MED"
    elif pmc:
        query = "PMCID:" + title.upper()
    else:
        query = 'TITLE:"' + title.replace('"', " ") + '"'
    try:
        for row in search(query, 4):
            if doi or pmid or pmc or normal(row["title"]) == normal(title):
                return row
    except Exception:
        warnings.append("Europe PMCで起点を照合できませんでした。")
    if doi or pmid or pmc:
        raise ValueError("識別子を照合できませんでした。接続を確認するか、論文タイトルで検索してください。")
    warnings.append("起点はタイトルだけで比較しています。")
    return {"title": title, "abstract": ""}


def candidates(seed, scope, shelf, warnings, neighbours=None):
    pmid = str(seed.get("pmid") or "")
    routes = {}
    words = terms(seed["title"])
    extra = []
    if pmid.isdigit():
        jobs = {"similar": (pubmed, pmid), "references": (citations, pmid, "references"),
                "cited": (citations, pmid, "cited")}
        with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
            work = {key: pool.submit(*args) for key, args in jobs.items() if scope in ("all", key)}
            for key, future in work.items():
                try:
                    for i, pid in enumerate(future.result()):
                        if pid.isdigit() and pid != pmid:
                            routes.setdefault(pid, {})[key] = i
                except Exception:
                    name = {"similar": "PubMedの関連論文", "references": "参考文献", "cited": "引用元"}[key]
                    warnings.append(name + "を取得できませんでした。")
    elif scope in ("references", "cited"):
        warnings.append("引用の検索には起点のPMIDが必要です。")

    def priority(pid):
        links = routes[pid]
        return min(links.values()) - 12 * (len(links) - 1) + (0 if "similar" in links else 7)

    if neighbours is not None:
        for pid, related in routes.items():
            neighbours["pmid:" + pid] = list(related)
    if routes:
        ids = sorted(routes, key=priority)[:65]
        query = "(" + " OR ".join("EXT_ID:" + pid for pid in ids) + ") AND SRC:MED"
        try:
            extra = search(query, len(ids))
        except Exception:
            warnings.append("Europe PMCで書誌情報を取得できませんでした。")

    # Only use topical matches in the non-citation views.
    if scope in ("similar", "all") and len(extra) < 30 and words:
        tokens = sorted(words, key=len, reverse=True)[:9]
        try:
            extra += search(" OR ".join('TITLE:"' + term + '"' for term in tokens))
        except Exception:
            warnings.append("タイトル検索に接続できませんでした。")

    excluded = identities(seed)
    result = []
    # Do not label unverified library records as direct citations.
    for p in extra + (shelf if scope in ("all", "similar") else []):
        keys = identities(p)
        if keys & excluded or normal(p["title"]) == normal(seed["title"]):
            continue
        excluded.update(keys)
        pid = str(p.get("pmid") or "")
        direct = routes.get(pid, {})
        if scope in ("references", "cited") and scope not in direct:
            continue
        common = set(words) & set(terms(p["title"]))
        if not direct and not common:
            continue
        strength = sum(min(len(t), 12) for t in common) / (12 + len(terms(p["title"])))
        rank = strength + (1.2 / (1 + direct["similar"] / 12) if "similar" in direct else 0)
        rank += .35 if "references" in direct or "cited" in direct else 0
        result.append((rank, {"paper": p, "routes": list(direct) or ["title"]}))
    return [item for _, item in sorted(result, key=lambda v: -v[0])]


def evidence(p):
    abstract = p.get("abstract") or ""
    if len(abstract) > 1900:
        abstract = abstract[:1050] + " … " + abstract[-840:]
    return {"title": p["title"][:500], "abstract": abstract}


PROMPT = """Aは起点、Bは候補。タイトルと抄録の比較を日本語で行い、JSONだけを返す。
両タイトルの固有名詞、対象の違い、数字・ローマ数字（IとIIなど）に注意。異なる種類を一括りにしない。用語例：far-red light は遠赤色光、photosystem は光化学系、absorption は吸収。専門用語や名称は英語表記を優先。
まず本文の共通点と違いを抽出し、最後に3つの独立した軸をそれぞれ整数0〜10で厳密に比較する。focusは実際に検証する問い・目的、subjectは研究対象や条件、methodは方法・データの一致度。
各軸で0は共通点が確認できない、2は広い分野だけ一致、4は一部に接点、6は主要部分が近いが明確な違いあり、8はほぼ同じ、10は具体的な条件まで同じ。中間の整数も使える。分野やキーワードが共通でも、別の問いならfocusを低くし、手法の記述がなければmethodは0。3項目を独立に判断する。
reasonは両者が共通して扱う具体的な概念と近い理由、differenceは「Aは～、Bは～」の形式で異なる対象や問いを具体的に対比し、同じ説明を両方に繰り返さない。違いが読み取れない場合はその旨を明記。questionはその差から次に原論文で確かめたい研究上の問い。各1文、日本語。専門用語と物質名は原文の綴りを保つ。資料にない結果や因果・引用関係を推測しない。抄録に記述がないことを研究の欠落と断言しない。"""


def assessment(a, b):
    payload = json.dumps(dict(A=evidence(a), B=evidence(b)), ensure_ascii=False)
    key = hashlib.sha256((PROMPT + payload).encode()).hexdigest()
    try:
        cached = json.loads(CACHE.read_text("utf-8"))
        if not isinstance(cached, dict):
            cached = {}
    except (OSError, ValueError):
        cached = {}
    if key in cached:
        return cached[key]
    # Reuse 3.3.0 comparisons. The graph can label earlier entries from the title.
    fields = ("reason", "difference", "question", "topic")
    axes = {"focus": 5, "subject": 3, "method": 2}
    schema = dict(type="object", required=[*fields, *axes], additionalProperties=False,
                  properties={**{k: {"type": "string"} for k in fields},
                              **{k: dict(type="integer", minimum=0, maximum=10) for k in axes}})
    text = local_ai.answer(dict(prompt=PROMPT, data=payload, json=True,
                                q="reason, difference, question, topic, focus, subject, method の順で記述。topicはBの特徴が分かる具体的な日本語の短い見出し（14文字以内）。著者名、一般語だけの見出し、句点は不要。/no_think"),
                           schema=schema)["text"]
    try:
        obj = json.loads(text)
        if any(type(obj[k]) is not int or not 0 <= obj[k] <= 10 for k in axes):
            raise ValueError()
        for k in ("reason", "difference", "question"):
            if not isinstance(obj[k], str) or not obj[k].strip():
                raise ValueError()
        if not isinstance(obj.get("topic"), str):
            obj["topic"] = ""
        answer = {k: obj[k] for k in (*fields, *axes)}
        answer["score"] = sum(w * obj[k] for k, w in axes.items())
    except (ValueError, KeyError, TypeError):
        raise ValueError("判定結果が不完全です。もう一度お試しください。") from None
    cached[key] = answer
    tmp = CACHE.with_suffix(".tmp")
    try:
        tmp.write_text(json.dumps(dict(list(cached.items())[-800:]), ensure_ascii=False), "utf-8")
        tmp.replace(CACHE)
    except OSError:
        pass
    return answer


def snapshot(token):
    with LOCK:
        graph = MAPS.get(token)
        if graph:
            MAPS.move_to_end(token)
            return graph
    raise ValueError("検索結果の有効期限が切れました。もう一度探索してください。")


def entry(data):
    graph = snapshot(data.get("map"))
    uid = data.get("uid")
    item = next((it for it in graph["items"] if it["paper"]["uid"] == uid), None)
    if not item:
        raise ValueError("選択した文献が見つかりません。")
    source = data.get("source", item["source"])
    if source != item["source"] and not any(link["source"] == source and link["uid"] == uid
                                             for link in graph["links"]):
        raise ValueError("この2件のつながりは確認されていません。")
    base = graph["seed"] if not source else next(it["paper"] for it in graph["items"]
                                                if it["paper"]["uid"] == source)
    return base, item


def index_papers(rows):
    return {key: p["uid"] for p in rows for key in identities(p)}


def match(p, index):
    return next((index[k] for k in sorted(identities(p)) if k in index), None)


def connections(seed, items, pools):
    """Known links only. Keep each pair once, with the original paper as A when present."""
    seen = {frozenset((it["source"], it["paper"]["uid"])): it for it in items}
    links = []
    for source, pool in pools.items():
        for target, p in [("", seed)] + [(it["paper"]["uid"], it["paper"]) for it in items]:
            if source == target:
                continue
            routes = next((pool[k] for k in sorted(identities(p)) if k in pool), None)
            if not routes:
                continue
            pair = frozenset((source, target))
            link = seen.get(pair)
            if not link:
                link = {"source": source if target else "", "uid": target or source, "routes": []}
                links.append(link)
                seen[pair] = link
            if link["source"] != source:
                routes = [{"cited": "references", "references": "cited"}.get(r, r) for r in routes]
            link["routes"] = list(dict.fromkeys(link["routes"] + routes))
    return links


def find(data):
    limit = min(30, max(0, int(data.get("limit", 10))))
    scope = data.get("scope", "all")
    if scope not in ("all", "similar", "references", "cited"):
        raise ValueError("探索条件を確認してください。")
    with papers.LOCK:
        library = papers.load()
    shelf = library["papers"]
    warnings = []
    items, pools, source = [], {}, ""
    if data.get("op") == "expand":
        prev = snapshot(data.get("map"))
        seed = prev["seed"]
        source = data.get("uid", "")
        anchor = entry(data)[1]["paper"] if source else seed
        items = [dict(it) for it in prev["items"]]
        pools = dict(prev["_pools"])
    else:
        seed = anchor = resolve(data, shelf, warnings)
    direct_links = {}
    results = candidates(anchor, scope, shelf, warnings, direct_links) if limit else []
    # Remember verified neighbours outside the initial limit. If one is added by
    # another branch, show its original link too. A title match alone cannot add one.
    pool = dict(pools.get(source, {}))
    for key, links in direct_links.items():
        pool[key] = list(dict.fromkeys(pool.get(key, []) + links))
    known = identities(seed)
    for it in items:
        known.update(identities(it["paper"]))
    added = 0
    for it in results:
        p = it["paper"]
        keys = identities(p)
        direct = [route for route in it["routes"] if route != "title"]
        if direct:
            for key in keys:
                pool[key] = list(dict.fromkeys(pool.get(key, []) + direct))
        if added >= limit or keys & known:
            continue
        known.update(keys)
        items.append(dict(it, source=source))
        added += 1
    pools[source] = pool
    existing = index_papers(shelf)
    for it in items:
        p = it["paper"]
        uid = match(p, existing)
        it["saved"] = uid is not None
        it["libraryUid"] = uid
        if uid and pdf_cache.available(library["pdfs"].get(uid)):
            it["pdf"] = "saved"
        elif not pdf_cache.possible(p):
            it["pdf"] = "none"
    links = connections(seed, items, pools)
    token = secrets.token_urlsafe(18)
    graph = dict(seed=seed, items=items, links=links, map=token, warnings=warnings, added=added)
    with LOCK:
        MAPS[token] = {**graph, "_pools": pools}
        if len(MAPS) > 48:
            MAPS.popitem(last=False)
    return graph


def destinations(d, requested):
    groups = []
    for ref in requested:
        kind = ref.get("kind")
        if kind not in ("collections", "manuscripts"):
            raise ValueError("登録先が不正です。")
        group = next((g for g in d[kind] if g["id"] == ref.get("id")), None)
        if not group:
            raise ValueError("登録先のリストがありません。文献一覧を更新してください。")
        groups.append(group)
    return groups


def add_papers(data):
    graph = snapshot(data.get("map"))
    candidates_by_id = {it["paper"]["uid"]: it["paper"] for it in graph["items"]}
    keys = list(dict.fromkeys(data.get("uids", [])))
    if not keys or any(k not in candidates_by_id for k in keys):
        raise ValueError("マップから登録する文献を選択してください。")
    requested = data.get("destinations", [])
    which = [candidates_by_id[k] for k in keys]
    records = {}
    if data.get("pdf"):
        with papers.LOCK:
            d = papers.load()
            destinations(d, requested)
            existing = index_papers(d["papers"])

        def obtain(p):
            saved = d["pdfs"].get(match(p, existing))
            if pdf_cache.available(saved):
                return saved
            try:
                return pdf_cache.fetch(p)
            except OSError:
                return None

        with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
            records = dict(zip(keys, pool.map(obtain, which)))
    # Read again after I/O and validate all destinations before a single atomic write.
    with papers.LOCK:
        d = papers.load()
        groups = destinations(d, requested)
        existing = index_papers(d["papers"])
        registered, added, pdfs = {}, [], []
        for p in which:
            key = p["uid"]
            uid = match(p, existing)
            if uid is None:
                uid = key
                added.append({**p, "added": dt.datetime.now().isoformat(timespec="minutes")})
                existing.update(index_papers([p]))
                d["saved"].append(uid)
            registered[key] = uid
            if records.get(key):
                d["pdfs"][uid] = records[key]
                pdfs.append(key)
        d["papers"] = added + d["papers"]
        for g in groups:
            g["ids"] = list(dict.fromkeys(g["ids"] + list(registered.values())))
        if added or groups or pdfs:
            papers.store(d)
    return {"registered": registered, "added": len(added), "pdfs": pdfs}


AI = threading.Lock()


def action(data):
    op = data.get("op")
    if op in ("find", "expand"):
        return find(data)
    if op == "import":
        return add_papers(data)
    if op == "save":
        result = add_papers(dict(map=data["map"], uids=[data["uid"]]))
        return {"uid": result["registered"][data["uid"]], "added": bool(result["added"])}
    seed, item = entry(data)
    if op == "pdf":
        return {"pdf": item.get("pdf") or pdf_cache.probe(item["paper"])}
    if op == "judge":
        with AI:
            return assessment(seed, item["paper"])
    raise ValueError("未対応の操作です。")
