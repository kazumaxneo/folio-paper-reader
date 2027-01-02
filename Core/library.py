"""Paper Radar collections and reading history. All edits share papers.LOCK."""
import datetime as dt
import uuid
import papers, genres

def defaults(d):
    d.setdefault('collections', [])
    lists=d.setdefault('manuscripts', [])
    if not d.get('starterLists'):
        names={m['name'].replace(' ', '') for m in lists}
        for n in range(1,4):
            name=f'論文{n}'
            if name not in names:
                lists.append(dict(id=uuid.uuid5(uuid.NAMESPACE_URL,'folio:starter:'+str(n)).hex,
                                  name=name,ids=[],year=''))
        d['starterLists']=True
    d.setdefault('readingLog', {})
    d.setdefault('goal', 10)
    d.setdefault('pdfs', {})
    d.setdefault('digest', {})
    d.setdefault('discovery', {
        'topic':'', 'period':'month', 'limit':10, 'oa':False,
        'pdf':True, 'rank':'new', 'ai':True, 'every':1 if d.get('auto') else 0,
    })
    cfg=d['discovery']
    # Before 3.3.2 the only explicit opt-out disabled PDF downloads entirely.
    cfg.setdefault('pdfOnly',cfg.get('pdf',True))
    cfg['pdf']=cfg['pdfOnly'] or cfg.get('pdf',True)
    return genres.defaults(d)

def settings(d, v):
    topic = v['topic']
    if topic and topic not in [t[0] for t in d['topics']]:
        raise ValueError('ウォッチテーマを選んでください。')
    if v['period'] not in ('month', '7','30','90','365') or v['rank'] not in ('new','ai') or int(v['every']) not in (0,1,7,30):
        raise ValueError('取得条件を確認してください。')
    n = int(v['limit'])
    if not 1 <= n <= 30:
        raise ValueError('取得上限は1〜30件です。')
    filters=genres.settings(d,v)
    if filters and filters['source']=='genre': topic=''
    required=v.get('pdfOnly',v.get('pdf',True)) is not False
    breadth=int(v.get('breadth',50))
    if not 0<=breadth<=100: raise ValueError('探索範囲は0〜100で指定してください。')
    d['discovery'] = dict(breadth=breadth, topic=topic, period=v['period'], limit=n, every=int(v['every']),
                          oa=bool(v['oa']), pdfOnly=required, pdf=required or bool(v.get('pdf',True)),
                          ai=bool(v['ai']) or v['rank']=='ai' or filters.get('method')=='ai', rank=v['rank'],**filters)

def edit(d, body):
    op=body['op']
    known={p['uid'] for p in d['papers']}
    ids=list(dict.fromkeys(body.get('ids',[])))
    if not set(ids)<=known:
        raise ValueError('文献一覧を再読み込みしてください。')
    if op=='genre':
        genres.edit(d,body,ids)
    elif op=='reading':
        today=dt.date.today().isoformat()
        for uid in ids:
            dates=d['readingLog'].get(uid,[])
            dates=[date for date in dates if date[:7]!=today[:7]]
            if body['value']:
                dates.append(today)
                if uid not in d['seen']: d['seen'].append(uid)
            if dates: d['readingLog'][uid]=dates
            else: d['readingLog'].pop(uid,None)
    elif op=='metadata':
        data=body['values']
        if len(ids)!=1 or not isinstance(data,dict) or not set(data)<={'authors','pubYear','title','journal','abstract'}:
            raise ValueError('文献情報が不正です。')
        values={k:str(v).strip() for k,v in data.items()}
        year=values.get('pubYear')
        if year and (len(year)!=4 or not year.isascii() or not year.isdigit()):
            raise ValueError('出版年は西暦4桁で入力してください。')
        if not values.get('title','ok') or any(len(v)>50000 for v in values.values()):
            raise ValueError('タイトルと入力内容を確認してください。')
        uid=ids[0]
        record=next(p for p in d['papers'] if p['uid']==uid)
        if any(key in values and values[key]!=record.get(key,'') for key in ('title','abstract')):
            for genre in d['genres']:
                genre['decisions'].pop(uid,None)
        d.setdefault('fieldEdits',{}).setdefault(uid,{}).update(values)
    elif op=='goal':
        n=int(body['value'])
        if not 1<=n<=999: raise ValueError('目標は1〜999本です。')
        d['goal']=n
    elif op in ('collection','manuscript'):
        groups=d['manuscripts' if op=='manuscript' else 'collections']
        label='リスト' if op=='manuscript' else 'カテゴリー'
        name=str(body.get('name','')).strip()
        action=body['action']
        year=str(body.get('year','')).strip()
        if year and (len(year)!=4 or not year.isascii() or not year.isdigit()):
            raise ValueError('年度は西暦4桁で入力してください。')
        if action in ('new','rename'):
            if not 1<=len(name)<=40: raise ValueError(label+'名は1〜40文字です。')
            if any(c['name'].casefold()==name.casefold() and (action=='new' or c['id']!=body.get('id')) for c in groups):
                raise ValueError('同名の'+label+'があります。')
        if action=='new':
            groups.append(dict(id=uuid.uuid4().hex, name=name, ids=ids, year=year))
        else:
            group=next((c for c in groups if c['id']==body['id']),None)
            if not group: raise ValueError(label+'が見つかりません。')
            if action=='rename':
                group['name']=name
                if 'year' in body: group['year']=year
            elif action=='move':
                target=next((g for g in groups if g['id']==body.get('target')),None)
                if not target or target is group or not set(ids)<=set(group['ids']):
                    raise ValueError('移動先または登録状況を確認してください。')
                target['ids']=list(dict.fromkeys(target['ids']+ids))
                excluded=set(ids)
                group['ids']=[i for i in group['ids'] if i not in excluded]
            elif action=='delete': groups.remove(group)
            elif action=='add': group['ids']=list(dict.fromkeys(group['ids']+ids))
            elif action=='remove':
                excluded=set(ids)
                group['ids']=[i for i in group['ids'] if i not in excluded]
            else: raise ValueError(label+'の操作が不明です。')
    elif op=='preferences':
        settings(d,body['value'])
    else: raise ValueError('操作が不明です。')
    papers.store(d)
    return d

def import_pdf(body):
    import re, time, pdf_cache
    token=body.get('token','')
    if not re.fullmatch('[0-9a-f]{32}',token):
        raise ValueError('ファイルが見つかりません。')
    path=pdf_cache.CACHE/(token+'.upload')
    if path.stat().st_size>pdf_cache.MAX_BYTES:
        raise ValueError('64 MB以下のPDFを選んでください。')
    data=path.read_bytes()
    if not pdf_cache.valid(data):
        raise ValueError('PDFの形式を確認してください。')
    meta=body['meta']
    title=papers.clean(str(meta.get('title','')))[:500] or 'PDF'
    authors=papers.clean(str(meta.get('authors','')))[:500]
    record=pdf_cache.save(data)
    with papers.LOCK:
        d=papers.load()
        same={k for k,v in d['pdfs'].items() if v.get('sha')==record['sha']}
        uid='local-'+record['sha']
        paper=next((p for p in d['papers'] if p['uid'] in same or p['uid']==uid),None)
        existing=paper is not None
        if not existing:
            paper=dict(uid=uid,title=title,authors=authors,abstract='',date='',pubYear='',
                       journal='',doi='',pmid='',pmcid='',url='',volume='',issue='',pages='',
                       openPDF=[],oa=False,tool=False,topics=[])
            d['papers'].insert(0,paper)
        paper['importedAt']=time.time_ns()//1000000
        d['pdfs'][paper['uid']]=record
        papers.store(d)
        return dict(d,imported=dict(uid=paper['uid'],existing=existing))
