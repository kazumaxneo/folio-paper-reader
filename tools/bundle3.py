"""Run from repository root with verified v2.2.1 archives and Python builds one directory up."""
from pathlib import Path
import zipfile,hashlib,tarfile,json
version=json.loads(Path('package.json').read_text(encoding='utf8'))['version']
out=Path('../release'+''.join(version.split('.')[:2]))
out.mkdir(exist_ok=True)
def sha(file):return hashlib.sha256(file.read_bytes()).hexdigest()
sums=[]
for line in Path('../SHA256SUMS.txt').read_text().splitlines():
    digest,name=line.split()
    base=Path('..')/name
    assert sha(base)==digest
    target=out/name.replace('2.2.1',version)
    mac='macOS' in name
    with zipfile.ZipFile(base) as src,zipfile.ZipFile(target,'w',zipfile.ZIP_DEFLATED,compresslevel=5) as z:
        for i in src.infolist():
            if i.filename.startswith(('Folio/runtime/','Folio/node_modules/')):
                z.writestr(i,src.read(i))
        def add(f,dest=None,exe=False):
            f=Path(f)
            if not f.is_file() or '__pycache__' in f.parts or f.suffix=='.pyc':return
            info=zipfile.ZipInfo('Folio/'+(dest or f.as_posix()))
            info.create_system=3
            info.external_attr=(0o100755 if exe else 0o100644)<<16
            data=f.read_bytes()
            if exe and mac: data=data.replace(b'\r\n',b'\n')
            z.writestr(info,data,zipfile.ZIP_DEFLATED)
        for glob in ['Core/*.py','Core/routes.cjs','server/*.cjs','dist/Folio.html','Core/dist/*','Word連携/*','start.cjs','README.md','docs/reader.png']:
            for f in Path().glob(glob):add(f)
        add('Folio.command' if mac else 'Folio.cmd',exe=True)
        if mac:
            arm='arm64' in name
            file=next(Path('..').glob('*'+('aarch64' if arm else 'x86_64')+'-apple-darwin-*.tar.gz'))
            assert sha(file)==('608715a9847420a9928bdf8d2fb8138b85fdd688880a5f957c25513160597255' if arm else 'c6383b7e07bfda82bde259e716b1a66b57e794601bc883c4a60a14d5685fa995')
            with tarfile.open(file) as t:assert t.getmember('python/bin/python3.12').mode & 0o111
            add(file,'runtime/python.tar.gz')
            root=Path('Core/python/Lib/site-packages')
            for f in root.rglob('*'):add(f,'Core/'+f.relative_to(root).as_posix())
        else:
            for f in Path('Core/python').rglob('*'):add(f)
            add('Core/word/OpenWord.exe')
    with zipfile.ZipFile(target) as test:
        assert test.testzip()==None
        assert not any(f.endswith(('.pdf','.env','papers.json','.gguf')) or '..' in Path(f).parts for f in test.namelist())
        if mac:assert test.getinfo('Folio/Folio.command').external_attr>>16 & 0o111
    sums.append(sha(target)+'  '+target.name)
    print(target,target.stat().st_size,flush=True)
(out/'SHA256SUMS.txt').write_text('\n'.join(sums)+'\n',encoding='utf8')
