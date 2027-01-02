"""Package fresh builds only. Never package the installed app or its user data."""
from pathlib import Path
import hashlib,subprocess,zipfile,concurrent.futures,json
out=Path('.build/release')
out.mkdir(exist_ok=True)
def archive(platform):
    mac=platform.startswith('macOS')
    folder=Path('.build')/platform/('Folio.app' if mac else 'Folio')
    archive=out/('Folio-3.2.2-'+platform+'.zip')
    if mac:
        subprocess.run(['ditto','-c','-k','--norsrc','--keepParent',folder,archive],check=True)
    else:
        # Explicit UTF-8 filenames so Explorer preserves the Word template directory.
        with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED,compresslevel=6) as z:
            for f in sorted(folder.rglob('*')):
                if f.is_file():z.write(f,f.relative_to(folder.parent).as_posix())
    with zipfile.ZipFile(archive) as z:
        assert z.testzip() is None
        names=z.namelist()
        assert not any(n.lower().endswith(('.pdf','.env','papers.json','.gguf','.key','.ris','.bib')) or '..' in Path(n).parts or n.startswith('/') for n in names)
        for name in names:
            if name.lower().endswith('.pem'):
                data=z.read(name)
                assert name.endswith('/certifi/cacert.pem') and b'BEGIN CERTIFICATE' in data and b'PRIVATE KEY' not in data
        prefix='Folio.app/Contents/Resources/app/' if mac else 'Folio/resources/app/'
        if not mac:
            assert z.read(prefix+'Word連携/PaperRadar.dotm')==Path('Word連携/PaperRadar.dotm').read_bytes()
            assert z.read(prefix+'Word連携/引用の見本.docx')==Path('Word連携/引用の見本.docx').read_bytes()
        assert json.loads(z.read(prefix+'package.json'))['version']=='3.2.2'
        assert z.read(prefix+'Core/dist/radar.js')==Path('Core/dist/radar.js').read_bytes()
        assert z.read(prefix+'main.cjs')==Path('desktop/main.cjs').read_bytes()
        assert ('Folio.app/Contents/MacOS/Folio' if mac else 'Folio/Folio.exe') in names
    print(archive,archive.stat().st_size,flush=True)
    return hashlib.sha256(archive.read_bytes()).hexdigest()+'  '+archive.name
with concurrent.futures.ThreadPoolExecutor(3) as pool:
    lines=list(pool.map(archive,['macOS-arm64','macOS-x64','Windows-x64']))
(out/'SHA256SUMS.txt').write_text('\n'.join(lines)+'\n')
