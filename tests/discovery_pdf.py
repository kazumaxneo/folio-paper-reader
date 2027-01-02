"""Check discovery, periodic refresh and PDF verification without network requests."""
from pathlib import Path
import datetime
import json
import os
import sys
import tempfile
import time
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'Core'))


def check():
    with tempfile.TemporaryDirectory() as root:
        os.environ['RADAR_HOME'] = root
        os.environ.setdefault('LOCALAPPDATA', root)
        import papers, discover, pdf_cache, genres

        today = str(datetime.date.today())
        def entry(uid, link=True):
            return dict(uid=uid, title='Comparative genomics and bioinformatics '+uid,
                        date=today, topics=['Demo'], abstract='', authors='', oa=True,
                        openPDF=['https://europepmc.org/'+uid] if link else [])

        def action(op='get', **kw):
            return discover.action(dict(op=op, **kw))

        def run(**kw):
            if kw:
                action('preferences', value={**defaults, **kw})
            discover.last_attempt = 0
            action('discover', manual=not kw.get('every'))
            until = time.monotonic()+10
            while discover.GATE.locked():
                assert time.monotonic() < until
                time.sleep(.01)
            assert discover.pulse()['phase'] == '完了', discover.pulse()
            return action()

        d = papers.load()
        d.update(topics=[['Demo','reading']], papers=[entry('manual', False)],
                 saved=['manual'], notes={'manual':'keep me'}, auto=False)
        defaults = dict(topic='', period='30', limit=2, rank='new', every=0, oa=False,
                        pdf=True, ai=False, pdfOnly=True)
        assert d['discovery']['pdfOnly'] and d['discovery']['pdf']
        d['discovery'] = {k:v for k,v in defaults.items() if k!='pdfOnly'}
        d['digest'] = dict(ids=['manual'], groups=[dict(scores={'manual':{}}, ids=['manual'])],
                           missing=['manual'], downloaded=0, rated=1)
        papers.store(d)
        assert action()['discovery']['pdfOnly']
        assert action()['digest']['ids'] == [] and action()['digest']['groups'][0]['ids'] == []
        assert papers.load()['digest']['ids'] == ['manual']
        assert action()['saved'] == ['manual']

        hits = []
        def request(url, size, check):
            hits.append(url)
            if '?list-type=2' in url:
                return b'<Prefix>PMC9876.1/</Prefix><Prefix>PMC9876.2/</Prefix>'
            if url.endswith('/y'): return b'<html>access denied</html>'
            if url.endswith('/x'): return b'%PDF-1.7 truncated'
            if url.endswith('/w'): raise TimeoutError()
            return b'%PDF-1.7\n'+url.encode()+b'\n%%EOF\n'

        docs = [entry('z',False), entry('y'), entry('x'), entry('w'), entry('v'),
                dict(entry('u',False),pmcid='PMC9876'), entry('t')]
        def collect(topic, days, oa=False, limit=35, **kw):
            return [dict(p) for p in docs[:limit]]

        def scores(p, *unused):
            return {'score':98 if p['uid']=='y' else 80, 'why':'demo'}
        with (patch.object(papers,'collect',collect),
              patch.object(pdf_cache,'request',request),
              patch.object(discover,'evaluate',scores),
              patch.object(genres,'judge',scores),
              patch.object(discover.STOP,'wait',return_value=False)):
            # Missing URLs, HTML, truncated and unreachable responses must not count.
            data = run()
            assert data['digest']['ids'] == ['v','u']
            assert data['digest']['downloaded'] == 2 and data['digest']['skippedPdf'] == 4
            assert data['digest']['missing'] == []
            assert any(u.endswith('PMC9876.2/PMC9876.2.pdf') for u in hits)
            assert set(data['pdfs']) == {'v','u'}
            assert {p['uid'] for p in data['papers']} == {'v','u','manual'}
            assert not any(u.endswith('/t') for u in hits)
            assert all(pdf_cache.available(record) for record in data['pdfs'].values())
            assert not list(pdf_cache.CACHE.glob('*.part'))

            # A cached record is accepted only with the expected bytes on disk.
            hits.clear()
            rec = data['pdfs']['v']
            path = pdf_cache.CACHE/(rec['sha']+'.pdf')
            path.write_bytes(path.read_bytes().replace(b'/v', b'/x'))
            assert not pdf_cache.available(rec)
            data = run(rank='ai', every=1)
            assert data['digest']['ids'] == ['v','u'] and pdf_cache.available(rec)
            assert any(u.endswith('/v') for u in hits)
            assert not any('PMC9876' in u for u in hits)
            assert set(data['ratings']) == {'v','u'}
            assert data['digest']['rated'] == 2
            for method in ('keyword','ai'):
                for rank in ('new','ai'):
                    hits.clear()
                    data = run(genreIds=['bioinformatics','comparative'], method=method, rank=rank)
                    assert data['digest']['ids'] == ['v','u']
                    assert len(data['digest']['groups'])==2
                    assert all(group['ids']==['v','u'] for group in data['digest']['groups'])
                    assert hits.count('https://europepmc.org/y')==1
                    assert data['digest']['downloaded']==2
                    for gid in ('bioinformatics','comparative'):
                        assert 'y' not in genres.find(data,gid)['decisions']
            # The separate list updater is also covered. Keep all prior user data.
            data = action('refresh')
            assert {p['uid'] for p in data['papers']} == {'v','u','manual','t'}
            assert data['notes']=={'manual':'keep me'} and pdf_cache.available(data['pdfs']['t'])
            docs[:] = docs[:4]
            data = run(limit=3)
            assert not data['digest']['ids'] and data['digest']['downloaded']==0
            assert len(data['papers']) == 4
            data = run(pdfOnly=False, pdf=True)
            assert data['digest']['ids']==['z','y'] and data['digest']['missing']==['z','y']
            hits.clear()
            data = run(pdfOnly=False, pdf=False)
            assert not hits and data['digest']['ids']==['z','y']
            assert not data['discovery']['pdf'] and not data['discovery']['pdfOnly']
            assert len(action('refresh')['papers'])==8
            data = action('preferences',value={**defaults,'pdf':False})
            assert data['discovery']['pdfOnly'] and data['discovery']['pdf']
            assert not data['digest']['ids'] and len(data['papers'])==8
            assert not pdf_cache.available({'sha':'../bad'})
            print('PASS required PDFs, real byte checks, refill, cache, AI/ranking, genres, refresh, opt-out and preservation')


if __name__=='__main__':
    check()
