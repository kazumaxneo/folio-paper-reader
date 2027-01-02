"""Offline tests. No user library or model is opened."""
import json
import os
from pathlib import Path
import sys
import tempfile
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "Core"))


def check():
    with tempfile.TemporaryDirectory() as tmp:
        os.environ["RADAR_HOME"] = tmp
        os.environ.setdefault("LOCALAPPDATA", tmp)
        import papers
        import related as r

        def paper(i):
            return dict(uid="doc"+str(i), pmid=str(i), doi="10.1000/"+str(i),
                        title="A shared astronomy topic and comparison "+str(i),
                        topics=[], authors="Doe J", date="2026", abstract="A synthetic record.")

        seed = paper(10000)
        d = papers.load()
        d["papers"] = [seed]
        d["notes"][seed["uid"]] = "keep"
        papers.store(d)
        before = papers.FILE.read_bytes()
        answers = [paper(i) for i in range(10001, 10036)]
        answers.extend([{**seed, "uid": "duplicate"}, {**paper(10001), "uid": "alias"}])
        with patch.object(r, "search", return_value=answers), \
             patch.object(r, "pubmed", return_value=[p["pmid"] for p in answers]), \
             patch.object(r, "citations", side_effect=lambda _, k: ["10001" if k == "references" else "10002"]):
            def find(**kw):
                return r.action(dict(op="find", uid=seed["uid"], **kw))
            g = find()
            assert len(g["items"]) == 10
            assert len(find(limit=999)["items"]) == 30
            assert len(find(limit=0)["items"]) == 0
            assert len({it["paper"]["doi"] for it in g["items"]}) == 10
            assert not any(it["paper"]["doi"] == seed["doi"] for it in g["items"])
            assert len(find(scope="references")["items"]) == 1
            assert find(scope="cited")["items"][0]["paper"]["pmid"] == "10002"
            assert papers.FILE.read_bytes() == before

        params = dict(map=g["map"], uid=g["items"][0]["paper"]["uid"])
        reply = dict(focus=8, subject=6, method=3, topic="天文学の比較", reason="共通", difference="相違", question="問い")
        with patch.object(r.local_ai, "answer", return_value={"text": json.dumps(reply)}) as ai:
            for _ in range(2):
                judged = r.action(dict(op="judge", **params))
                assert judged["score"] == 64 and judged["topic"] == reply["topic"]
            assert ai.call_count == 1
        with patch.object(r.local_ai, "answer", return_value={"text": '{"score": 200}'}):
            try:
                r.assessment(seed, paper(33333))
            except ValueError:
                pass
            else:
                raise AssertionError("invalid comparison accepted")
        assert papers.FILE.read_bytes() == before
        for added in [True, False]:
            assert r.action(dict(op="save", **params))["added"] is added
        assert len(papers.load()["papers"]) == 2
        assert papers.load()["notes"] == d["notes"]
        assert papers.load()["saved"] == [params["uid"]]
        try:
            r.action(dict(op="save", map=params["map"], uid="forged"))
        except ValueError:
            pass
        else:
            raise AssertionError("unknown document imported")
        with patch.object(r, "request", side_effect=TimeoutError):
            g = find()
            assert g["warnings"] and g["items"][0]["saved"]
            assert not find(scope="cited")["items"]
        # Expand a node in place, with an overlapping neighbour and a direct link
        # to the original paper that was outside the initial search limit.
        from unittest.mock import Mock
        import pdf_cache
        a, b, c = [paper(i) for i in (20001, 20002, 20003)]
        def pool(anchor, scope, shelf, warnings, direct):
            if anchor == seed:
                return [dict(paper=a,routes=['similar']),dict(paper=b,routes=['cited'])]
            assert anchor == a
            return [dict(paper=seed,routes=['similar']),dict(paper=b,routes=['references']),
                    dict(paper=c,routes=['title'])]
        with patch.object(r, 'candidates', side_effect=pool):
            root = r.action(dict(op='find',uid=seed['uid'],limit=1))
            more = r.action(dict(op='expand',map=root['map'],uid=a['uid'],limit=2))
            assert len(root['items'])==1
            assert more['seed']==seed and len(more['items'])==3 and more['added']==2
            assert more['links']==[dict(source='',uid=b['uid'],routes=['cited'])]
            assert not r.action(dict(op='expand',map=more['map'],uid=a['uid'],limit=2))['added']
            assert r.entry(dict(map=more['map'],uid=b['uid']))[0]==a
            assert r.entry(dict(map=more['map'],uid=b['uid'],source=''))[0]==seed
        d=papers.load()
        d['manuscripts']=[dict(id='m',name='My list',ids=[a['uid']])]
        d['collections']=[dict(id='k',name='Category',ids=[])]
        d['papers'].append(a)
        papers.store(d)
        refs=[dict(kind='manuscripts',id='m'),dict(kind='collections',id='k')]
        payload=dict(op='import',map=more['map'],uids=[a['uid'],b['uid'],a['uid']],destinations=refs)
        before=papers.FILE.read_bytes()
        for bad in [dict(uids=['unknown']),dict(destinations=refs+[dict(kind='collections',id='missing')])]:
            try:
                r.action({**payload,**bad})
            except ValueError:
                pass
            else:
                raise AssertionError('invalid import accepted')
            assert papers.FILE.read_bytes()==before
        assert r.action(payload)['added']==1
        assert r.action(payload)['added']==0
        d=papers.load()
        assert d['manuscripts'][0]['ids']==d['collections'][0]['ids']==[a['uid'],b['uid']]
        assert c['uid'] not in {p['uid'] for p in d['papers']}
        # A Range request must verify PDF bytes without writing to the library.
        probe=Mock(return_value=b'%PDF-1.6')
        with patch.object(pdf_cache,'request',probe):
            item={'openPDF':['https://europepmc.org/example']}
            assert pdf_cache.probe(item)=='available' and probe.call_args.args[-1] is True
            probe.return_value=b'<html>login</html>'
            assert pdf_cache.probe(item)=='unknown'
            assert pdf_cache.probe({})=='none'
        print("Related papers: expansion, original links, deduplication, PDF probe, AI and list imports OK")


if __name__ == "__main__":
    check()
