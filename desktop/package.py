"""Assemble from verified, extracted Folio 3.1.0 and Electron archives in .build on macOS."""
import sys,shutil,subprocess,plistlib,json
from pathlib import Path
b=Path('.build')
def run(*args):subprocess.run(args,check=True)
for platform in sys.argv[1:]:
 mac=platform.startswith('macOS')
 source=b/('Folio-3.1.0-'+platform)/'Folio'
 electron=b/('electron-v45.8.3-'+platform.replace('macOS','darwin').replace('Windows','win32'))
 target=b/platform
 if not target.exists():
  target.mkdir()
  if mac:
   bundle=target/'Folio.app'
   run('ditto',electron/'Electron.app',bundle)
   info=bundle/'Contents/Info.plist'
   meta=plistlib.loads(info.read_bytes())
   meta.update(CFBundleName='Folio',CFBundleDisplayName='Folio',CFBundleExecutable='Folio',CFBundleIdentifier='org.folioreader.desktop',CFBundleShortVersionString='3.2.2',CFBundleVersion='3.2.2',CFBundleIconFile='electron.icns')
   info.write_bytes(plistlib.dumps(meta))
   (bundle/'Contents/MacOS/Electron').rename(bundle/'Contents/MacOS/Folio')
   resources=bundle/'Contents/Resources'
   shutil.copy(b/'Folio.icns',resources/'electron.icns')
   for f in electron.glob('LICENSE*'):shutil.copy(f,resources)
  else:
   run('ditto',electron,target/'Folio')
   exe=target/'Folio/Folio.exe'
   (target/'Folio/electron.exe').rename(exe)
   shutil.copy('desktop/windows.mjs',b/'windows.mjs')
   run('node',b/'windows.mjs',exe)
   resources=target/'Folio/resources'
  (resources/'default_app.asar').unlink(missing_ok=True)
  app=resources/'app'
  run('ditto',source,app)
  if mac:run('tar','-xzf',app/'runtime/python.tar.gz','-C',app/'Core')
  shutil.rmtree(app/'runtime')
  for f in ['start.cjs','Folio.command','Folio.cmd']:(app/f).unlink(missing_ok=True)
 app=target/('Folio.app/Contents/Resources/app' if mac else 'Folio/resources/app')
 for pattern in ['Core/*.py','Core/routes.cjs','Core/dist/*','server/*.cjs','dist/Folio.html','README.md','GUIDE.md']:
  for f in Path().glob(pattern):shutil.copy(f,app/f)
 shutil.copy('desktop/main.cjs',app)
 (app/'package.json').write_text(json.dumps(dict(name='folio',productName='Folio',version='3.2.2',main='main.cjs')))
 if mac:
  run('codesign','--force','--deep','--sign','-',target/'Folio.app')
  run('codesign','--verify','--deep','--strict',target/'Folio.app')
 print(platform,'ok')
