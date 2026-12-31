"""Start the released launcher in a clean directory with a space in its name."""
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request

directory = Path(sys.argv[1] if len(sys.argv) > 1 else 'release').resolve()
win = os.name == 'nt'
arch = 'arm64' if platform.machine().lower() in ('arm64', 'aarch64') else 'x64'
suffix = ('Windows-' if win else 'macOS-') + arch + '.zip'
checks = (directory/'SHA256SUMS.txt').read_text(encoding='ascii').splitlines()
digest, name = next(line.split() for line in checks if line.endswith(suffix))
file = directory / name
assert hashlib.sha256(file.read_bytes()).hexdigest() == digest
with tempfile.TemporaryDirectory(prefix='Folio test ') as tmp:
    if win:
        shutil.unpack_archive(file, tmp)
        command = [os.environ['COMSPEC'], '/d', '/c', 'Folio.cmd']
    else:
        subprocess.run(['/usr/bin/unzip','-q',file],cwd=tmp,check=True)
        command = ['./Folio.command']
    root = Path(tmp) / 'Folio'
    env = os.environ.copy()
    env.pop('OPENAI_API_KEY',None)
    env['FOLIO_NO_OPEN'] = '1'
    base = 'http://127.0.0.1:' + env.get('FOLIO_PORT','8796')
    def get(route):
        with urllib.request.urlopen(base+route, timeout=5) as r:
            return r.read()
    proc = subprocess.Popen(command,cwd=root,env=env,stdin=subprocess.DEVNULL)
    try:
        for _ in range(60):
            if proc.poll() is not None:
                raise RuntimeError('Launcher exited')
            try:
                status = get('/status')
                break
            except OSError:
                time.sleep(0.2)
        else:
            raise RuntimeError('Server timed out')
        assert status.startswith(b'folio-public-')
        assert get('/') == (root/'dist/Folio.html').read_bytes()
        with urllib.request.urlopen(base+'/models',timeout=15) as r:
            setup=json.loads(r.read())
        assert len(setup['models'])==10 and setup['runtime']['size']>0
        assert setup['folder']['isDefault'] and setup['folder']['available']
        assert Path(setup['folder']['path']).resolve() == (root/'engine').resolve()
        assert not any(m['installed'] for m in setup['models'])
        assert not json.loads(get('/busy'))['busy']
        assert proc.poll() is None
        print('PASS',name, status.decode(), 'home and idle status')
    finally:
        if proc.poll() is None:
            if win:
                subprocess.run(['taskkill.exe','/pid',str(proc.pid),'/T','/F'],check=True)
            else:
                proc.terminate()
        proc.wait(timeout=8)
