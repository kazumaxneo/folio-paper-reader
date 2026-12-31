"""Build standalone Folio zip files from a clean npm install and pinned Node runtimes."""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]
NODE = '22.24.0'
VERSION = json.loads((ROOT / 'package.json').read_text(encoding='utf-8'))['version']
TARGETS = {
    'Windows-x64': ('win-x64', '4263b6f719b291ceec663d4416100e745429f3981e76eb97d362409e635e3366'),
    'macOS-arm64': ('darwin-arm64', '3c50870c74752340f1413be9b5005f1b1d71dbbe8e1a890a9425568614a75b5b'),
    'macOS-x64': ('darwin-x64', 'c31d8e8e0312aa534472f9bbc08745cc00df11ec32038a29a52c34a486478741'),
}
SERVER = ('budget', 'codex', 'concise', 'delivery', 'dictation', 'llama-runtime', 'local-runner', 'model-catalog', 'model-folder', 'model-store', 'ocr',
          'paper-url', 'pricing', 'reading-edition', 'service', 'shelf', 'tutor')


def runtime(target, cache):
    os_arch, digest = TARGETS[target]
    win = os_arch.startswith('win-')
    folder = f'node-v{NODE}-{os_arch}'
    name = folder + ('.zip' if win else '.tar.gz')
    if cache:
        data = (cache / name).read_bytes()
    else:
        with urllib.request.urlopen(f'https://nodejs.org/dist/v{NODE}/{name}', timeout=90) as r:
            data = r.read()
    if hashlib.sha256(data).hexdigest() != digest:
        raise RuntimeError('Node.js archive checksum mismatch')
    if win:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            return z.read(folder+'/node.exe'), z.read(folder+'/LICENSE')
    with tarfile.open(fileobj=io.BytesIO(data), mode='r:gz') as tar:
        return (tar.extractfile(folder+'/bin/node').read(),
                tar.extractfile(folder+'/LICENSE').read())


def write_file(archive, name, data, executable=False):
    entry = zipfile.ZipInfo('Folio/'+name)
    entry.create_system = 3
    entry.external_attr = (0o100755 if executable else 0o100644) << 16
    archive.writestr(entry, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=6)


def package(target, modules, dest, cache):
    win = target.startswith('Windows-')
    launcher = 'Folio.cmd' if win else 'Folio.command'
    code = (ROOT / launcher).read_bytes().replace(b'\r\n', b'\n')
    if win:
        code = code.replace(b'\n', b'\r\n')
    binary, license_text = runtime(target, cache)
    file = dest / f'Folio-{VERSION}-{target}.zip'
    with zipfile.ZipFile(file, 'w') as z:
        write_file(z, launcher, code, True)
        write_file(z, 'runtime/node.exe' if win else 'runtime/node', binary, True)
        write_file(z, 'runtime/LICENSE', license_text)
        for name in ['start.cjs','README.md','docs/reader.png','dist/Folio.html']:
            write_file(z, name, (ROOT / name).read_bytes())
        for stem in SERVER:
            name = 'server/'+stem+'.cjs'
            write_file(z, name, (ROOT / name).read_bytes())
        for f in sorted(modules.rglob('*')):
            name = f.relative_to(modules).as_posix()
            if not f.is_file() or f.is_symlink() or name.startswith('.'):
                continue
            if f.suffix.lower() in ('.env','.pdf','.gguf','.pem','.key'):
                raise ValueError(name)
            write_file(z, 'node_modules/'+name, f.read_bytes())
    print('Built', file.name, flush=True)
    return hashlib.sha256(file.read_bytes()).hexdigest()+'  '+file.name


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--runtime-cache', type=Path)
    parser.add_argument('--output', type=Path, default=ROOT / 'release')
    parser.add_argument('--target', choices=list(TARGETS))
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    npm = shutil.which('npm.cmd' if os.name == 'nt' else 'npm')
    subprocess.run([npm,'run','build'], cwd=ROOT, check=True)
    with tempfile.TemporaryDirectory(prefix='folio-deps-') as tmp:
        for name in ['package.json','package-lock.json']:
            shutil.copyfile(ROOT / name, Path(tmp) / name)
        subprocess.run([npm,'ci','--omit=dev','--ignore-scripts','--no-fund','--no-audit'],
                       cwd=tmp, check=True)
        checks = [package(t, Path(tmp)/'node_modules', args.output, args.runtime_cache)
                  for t in ([args.target] if args.target else TARGETS)]
    (args.output/'SHA256SUMS.txt').write_bytes(('\n'.join(checks)+'\n').encode('ascii'))


if __name__ == '__main__':
    main()
