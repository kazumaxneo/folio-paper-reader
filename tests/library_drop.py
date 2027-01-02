"""Offline regression checks for sidebar migration and local PDF storage."""
import os
from pathlib import Path
import sys
import tempfile
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'Core'))

with tempfile.TemporaryDirectory() as tmp:
    os.environ['RADAR_HOME'] = tmp
    os.environ.setdefault('LOCALAPPDATA',tmp)
    import papers, library, pdf_cache
    assert papers.HOME.resolve() == Path(tmp).resolve()
    d = papers.load()
    groups = d['manuscripts']
    assert [m['name'] for m in groups] == ['論文1','論文2','論文3']
    library.edit(d, dict(op='manuscript', action='delete', id=groups[0]['id']))
    assert len(papers.load()['manuscripts']) == 2
    legacy = {'manuscripts':[dict(id='old', name='論文 1', ids=['a'])]}
    library.defaults(legacy)
    assert len(legacy['manuscripts']) == 3 and legacy['manuscripts'][0]['ids'] == ['a']
    token = 'a'*32
    pdf_cache.CACHE.mkdir(exist_ok=True)
    upload = pdf_cache.CACHE / (token+'.upload')
    upload.write_bytes(b'bad')
    body = dict(token=token, meta=dict(title='Local paper'))
    try:
        library.import_pdf(body)
    except ValueError:
        pass
    else:
        raise AssertionError('Invalid PDF accepted')
    upload.write_bytes(b'%PDF-1.7\n%%EOF')
    first = library.import_pdf(body)
    uid = first['imported']['uid']
    library.edit(papers.load(),dict(op='manuscript',action='add',id=groups[0]['id'],ids=[uid]))
    second = library.import_pdf(body)
    assert second['imported']['existing'] and len(second['papers']) == 1
    assert papers.load()['manuscripts'][0]['ids'] == [uid]
    assert pdf_cache.available(second['pdfs'][uid])
    print('PASS starter lists, migration, persistent removal, PDF checks, deduplication and membership')
