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
        answers = [paper(i) for i in range(10001, 10029)]
        answers.extend([{**seed, "uid": "duplicate"}, {**paper(10001), "uid": "alias"}])
        with patch.object(r, "search", return_value=answers), \
             patch.object(r, "pubmed", return_value=[p["pmid"] for p in answers]), \
             patch.object(r, "citations", side_effect=lambda _, k: ["10001" if k == "references" else "10002"]):
            def find(**kw):
                return r.action(dict(op="find", uid=seed["uid"], **kw))
            g = find()
            assert len(g["items"]) == 10
            assert len(find(limit=999)["items"]) == 20
            assert len(find(limit=0)["items"]) == 1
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
        print("Related papers: directions, deduplication, bounds, explicit save, AI cache, fallback OK")


if __name__ == "__main__":
    check()
