import fs from 'node:fs'
import {NtExecutable,NtExecutableResource,Data,Resource} from 'resedit'
const file=process.argv[2]
const exe=NtExecutable.from(fs.readFileSync(file),{ignoreCert:true})
const res=NtExecutableResource.from(exe)
const ico=Data.IconFile.from(fs.readFileSync('Core/dist/paper.ico'))
for(const g of Resource.IconGroupEntry.fromEntries(res.entries)){
 Resource.IconGroupEntry.replaceIconsForResource(res.entries,g.id,g.lang,ico.icons.map(i=>i.data))
}
for(const v of Resource.VersionInfo.fromEntries(res.entries)){
 v.setFileVersion(3,2,2,0,1033)
 v.setProductVersion(3,2,2,0,1033)
 for(const lang of v.getAllLanguagesForStringValues())v.setStringValues(lang,{FileDescription:'Folio',ProductName:'Folio',OriginalFilename:'Folio.exe',InternalName:'Folio',CompanyName:'Folio'})
 v.outputToResourceEntries(res.entries)
}
res.outputResource(exe)
fs.writeFileSync(file,Buffer.from(exe.generate()))
