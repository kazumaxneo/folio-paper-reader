"""Public PDF retrieval shared by AI discovery and watch-list refresh."""
import datetime as dt
import hashlib
import os
import re
import ssl
import tempfile
import threading
import urllib.parse
import urllib.request
from functools import lru_cache
from http.client import HTTPException

import certifi
import papers

BASE='https://pmc-oa-opendata.s3.amazonaws.com/'
CACHE=papers.HOME/'PDF'
MAX_BYTES=64*1024*1024
context=ssl.create_default_context(cafile=certifi.where())
_writes=threading.Lock()

class PublicOnly(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not allowed(newurl): raise ValueError('対象外の転送先')
        return super().redirect_request(req,fp,code,msg,headers,newurl)

def allowed(url):
    try: u=urllib.parse.urlsplit(url)
    except (ValueError,TypeError): return False
    return u.scheme=='https' and u.netloc in (
        'pmc-oa-opendata.s3.amazonaws.com','europepmc.org','www.ebi.ac.uk',
        'journals.plos.org','link.springer.com','www.nature.com','www.frontiersin.org',
        'www.mdpi.com','www.biorxiv.org','www.medrxiv.org','academic.oup.com','arxiv.org',
        'www.sciencedirect.com','www.cell.com','www.pnas.org','pmc.ncbi.nlm.nih.gov'
    )

def request(url, size, check, probe=False):
    if not allowed(url): raise ValueError('対象外のURL')
    op=urllib.request.build_opener(PublicOnly(),urllib.request.HTTPSHandler(context=context))
    req=urllib.request.Request(url,headers={'User-Agent':'FolioPaperRadar/3.3'})
    if probe: req.add_header('Range','bytes=0-1023')
    with op.open(req,timeout=9 if probe else 18) as r:
        if probe: return r.read(1024)
        result=bytearray()
        while True:
            check()
            chunk=r.read(131072)
            if not chunk: break
            result.extend(chunk)
            if len(result)>size: raise ValueError('容量上限')
        return result

def possible(paper):
    return bool(re.fullmatch(r'PMC[0-9]{1,12}',paper.get('pmcid') or '') or
                any(allowed(url) for url in paper.get('openPDF',[])))


def valid(data):
    return data.startswith(b'%PDF-') and b'%%EOF' in data[-4096:]


@lru_cache(maxsize=512)
def _verified(path, sha, size, mtime_ns, ctime_ns):
    # The stat fields in the key invalidate a cached check after a change.
    data=path.read_bytes()
    return valid(data) and hashlib.sha256(data).hexdigest()==sha


def available(record):
    if not isinstance(record,dict): return False
    sha=record.get('sha')
    if not isinstance(sha,str) or not re.fullmatch('[0-9a-f]{64}',sha): return False
    path=CACHE/(sha+'.pdf')
    try:
        st=path.stat()
        return (0<st.st_size<=MAX_BYTES and record.get('bytes',st.st_size)==st.st_size
                and _verified(path,sha,st.st_size,st.st_mtime_ns,st.st_ctime_ns))
    except OSError:
        return False


def save(data):
    sha=hashlib.sha256(data).hexdigest()
    record={'sha':sha,'bytes':len(data),'saved':dt.date.today().isoformat()}
    with _writes:
        if available(record): return record
        CACHE.mkdir(exist_ok=True,parents=True)
        target=CACHE/(sha+'.pdf')
        tmp=tempfile.NamedTemporaryFile(dir=CACHE,suffix='.part',delete=False)
        try:
            with tmp:
                tmp.write(data)
            os.replace(tmp.name,target)
        finally:
            if os.path.exists(tmp.name): os.unlink(tmp.name)
        if not available(record):
            raise OSError('PDFを保存できませんでした。')
    return record


def fetch(paper, check=lambda:None, probe=False):
    """Try public sources only. A link, an OA flag or an HTML response is not a PDF."""
    pmc=paper.get('pmcid') or ''
    candidates=[]
    uncertain=False
    check()
    if re.fullmatch(r'PMC[0-9]{1,12}',pmc):
        try:
            listing=request(BASE+'?list-type=2&delimiter=/&prefix='+pmc+'.',1024*1024,check).decode()
            versions=[int(v) for v in re.findall(r'<Prefix>'+pmc+r'[.]([0-9]+)/',listing)]
            if versions:
                name=pmc+'.'+str(max(versions))
                candidates.append(BASE+name+'/'+name+'.pdf')
        except InterruptedError: raise
        except (OSError,ValueError,HTTPException): uncertain=True
    # papers.records only retains URLs explicitly listed as open or free PDFs.
    candidates.extend(url for url in paper.get('openPDF',[]) if allowed(url))
    for url in dict.fromkeys(candidates):
        check()
        try:
            data=request(url,MAX_BYTES,check,True) if probe else request(url,MAX_BYTES,check)
        except InterruptedError: raise
        except (OSError,ValueError,HTTPException):
            uncertain=True
            continue
        check()
        if probe:
            if data.startswith(b'%PDF-'): return 'available'
            uncertain=True
        elif valid(data):
            return save(data)
    if probe: return 'unknown' if uncertain else 'none'
    return None


def probe(paper):
    """Read just the header while browsing. Do not store the PDF without an import."""
    return fetch(paper,probe=True)
