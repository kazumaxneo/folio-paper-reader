"""Offline regression checks for genre rules, manual edits and scoped AI decisions."""
from pathlib import Path
import datetime
import json
import os
import sys
import tempfile
import threading
import time
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'Core'))

def check():
    with tempfile.TemporaryDirectory() as root:
        os.environ['RADAR_HOME']=root
        os.environ.setdefault('LOCALAPPDATA',root)
        import papers, discover, genres
        today=str(datetime.date.today())

        def paper(uid,title,abstract=''):
            return dict(uid=uid,title=title,abstract=abstract,date=today,topics=['Reading'],oa=True,authors='Example')
        def call(op='get',**kwargs):
            return discover.action(dict(op=op,**kwargs))
        def wait():
            until=time.monotonic()+8
            while discover.GATE.locked():
                assert time.monotonic()<until
                time.sleep(.01)
            return discover.pulse()
        d=papers.load()
        d.update(topics=[['Reading','literature']],auto=False,ratings={'a':{'score':88}},notes={'a':'User note'},
                 papers=[paper('a','Comparative genomics','RNA–seq in plants'),paper('b','Bioinformatics'),
                         paper('c','Plant study','Review of RNA-seq in plants'),paper('d','Other methods')])
        d.pop('genres')
        papers.store(d)
        d=call()
        assert len(d['genres'])==len({g['id'] for g in d['genres']})==48
        assert d['genreIndex']['comparative']=={'a':'keyword'}
        assert d['genreIndex']['bioinformatics']=={'b':'keyword'}
        assert not d['genreIndex']['informatics']
        rule=dict(name='植物',terms='RNA-seq、plants',logic='all',without='review')
        d=call('genre',action='new',value=rule)
        gid=d['genres'][0]['id']
        assert d['genreIndex'][gid]=={'a':'keyword'}
        assert 'genreIndex' not in json.loads(papers.FILE.read_text('utf8'))
        try: call('genre',action='new',value=rule)
        except ValueError: pass
        else: raise AssertionError('duplicate genre name')
        def edit(action,ids=[],**kwargs):
            return call('genre',action=action,id=gid,ids=ids,**kwargs)['genreIndex'].get(gid)
        assert edit('include',['b','b'])=={'a':'keyword','b':'manual'}
        assert edit('exclude',['a'])=={'b':'manual'}
        assert edit('auto',['a'])=={'a':'keyword','b':'manual'}
        assert edit('edit',value=dict(rule,field='title'))=={'b':'manual'}
        assert edit('edit',value=rule)=={'a':'keyword','b':'manual'}

        def search(topic,days,oa,limit,**kw):
            return [paper('e','Comparative genomics and bioinformatics'),paper('f','Comparative genomics, editorial'),
                    paper('g','Bioinformatics in plants'),paper('h','New method')]
        def answer(body):
            data=json.loads(body['data'])
            return {'text':json.dumps({'score':85 if data['title']=='New method' else 30,'why':'test'})}
        config=dict(topic='',period='30',limit=2,rank='new',every=0,oa=False,pdf=False,ai=False,
                    genreIds=['comparative','bioinformatics'],method='keyword',avoid='editorial')
        with patch.object(papers,'collect',search),patch.object(discover.local_ai,'answer',answer):
            call('preferences',value=config)
            call('discover',manual=True)
            assert wait()['phase']=='完了'
            d=call()
            assert set(d['digest']['ids'])=={'e','g'} and len(d['digest']['groups'])==2
            assert d['genreIndex']['comparative']['e']==d['genreIndex']['bioinformatics']['e']=='keyword'
            assert not next(p for p in d['papers'] if p['uid']=='e')['topics']
            call('preferences',value=dict(config,method='ai',source='theme',genreIds=[gid],threshold=80))
            call('discover',manual=True)
            assert wait()['phase']=='完了'
            d=call()
            assert d['digest']['ids']==['h'] and d['genreIndex'][gid]['h']=='ai'
            assert d['ratings']=={'a':{'score':88}} and d['notes']=={'a':'User note'}
            previous=d['digest']
            call('classify',id=gid,ids=['d'],threshold=70)
            assert wait()['phase']=='完了'
            assert not genres.find(call(),gid)['decisions']['d']['accepted']
            with patch.object(discover.local_ai,'answer',side_effect=RuntimeError('offline')):
                call('discover',manual=True)
                assert wait()['phase']!='完了' and call()['digest']==previous
            start=threading.Event()
            resume=threading.Event()
            def pause(body):
                start.set()
                resume.wait(3)
                return answer(body)
            with patch.object(discover.local_ai,'answer',pause):
                call('classify',id=gid,ids=['a','b'],threshold=80)
                assert start.wait(2)
                call('stop')
                resume.set()
                assert '停止' in wait()['phase']
                assert 'a' not in genres.find(call(),gid)['decisions']
        # A bibliographic correction should only invalidate decisions relying on changed text.
        call('metadata',ids=['h'],values={'authors':'Corrected'})
        assert call()['genreIndex'][gid]['h']=='ai'
        call('metadata',ids=['h'],values={'title':'Bioinformatics'})
        d=call()
        assert 'h' not in genres.find(d,gid)['decisions']
        assert d['genreIndex']['bioinformatics']['h']=='keyword' and d['genreIndex'][gid]['b']=='manual'
        assert edit('delete') is None
        d=call()
        assert len(d['papers'])==7 and d['discovery']['every']==0 and not d['discovery'].get('genreIds')
        print('PASS 48 genres, migration, any/all, exclusions, assignment, deduplication, AI threshold, errors, cancellation, deletion')

if __name__=='__main__':
    check()
