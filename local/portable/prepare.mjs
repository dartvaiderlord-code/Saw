import {readFileSync,writeFileSync,mkdirSync,cpSync,readdirSync,lstatSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {join,extname} from 'node:path'
import assert from 'node:assert/strict'
import {createPackage,getRawHeader,extractFile,statFile} from '@electron/asar'
import {flipFuses,getCurrentFuseWire,FuseVersion,FuseV1Options as F,FuseState} from '@electron/fuses'
import {NtExecutable,NtExecutableResource,Resource,Data} from 'resedit'
import {mime} from './player.cjs'
const [output,stage]=process.argv.slice(2)
const here=import.meta.dirname,dist=join(here,'../../dist')
const hash=data=>createHash('sha256').update(data).digest('hex')
const exePath=join(output,'Breakwater.exe')
const asarPath=join(output,'resources/app.asar')
const files=readdirSync(dist,{recursive:true}).filter(f=>{
  const st=lstatSync(join(dist,f))
  assert(!st.isSymbolicLink())
  return st.isFile()
}).map(f=>f.replaceAll('\\','/')).sort()
for(const file of files){
  assert.match(file,/^[A-Za-z0-9_.+/-]+$/)
  assert.ok(mime[extname(file).slice(1)],'unknown MIME type '+file)
  if(file.endsWith('.txt'))cpSync(join(dist,file),join(output,'Credits',file))
}
assert.ok(['index.html','main.js','sound.js','bastion.js','sim.js'].every(f=>files.includes(f)))
mkdirSync(stage,{recursive:true})
cpSync(dist,join(stage,'game'),{recursive:true})
for(const f of ['main.cjs','player.cjs'])cpSync(join(here,f),join(stage,f))
writeFileSync(join(stage,'files.json'),JSON.stringify(files))
const {version}=JSON.parse(readFileSync(join(here,'package.json'),'utf8'))
writeFileSync(join(stage,'package.json'),JSON.stringify({
  name:'breakwater',version,productName:'Breakwater',main:'main.cjs'
}))
await createPackage(stage,asarPath)
const integrity=hash(getRawHeader(asarPath).headerString)
const options={
  version:FuseVersion.V1,
  [F.RunAsNode]:false,
  [F.EnableCookieEncryption]:true,
  [F.EnableNodeOptionsEnvironmentVariable]:false,
  [F.EnableNodeCliInspectArguments]:false,
  [F.EnableEmbeddedAsarIntegrityValidation]:true,
  [F.OnlyLoadAppFromAsar]:true,
  [F.GrantFileProtocolExtraPrivileges]:false
}
await flipFuses(exePath,options)
// Signable Windows resource setup follows the same format as Electron Packager.
function brand(){
  const exe=NtExecutable.from(readFileSync(exePath))
  const res=NtExecutableResource.from(exe)
  const icons=Resource.IconGroupEntry.fromEntries(res.entries)
  assert.equal(icons.length,1)
  const ico=Data.IconFile.from(readFileSync(join(here,'../windows/Breakwater.ico')))
  Resource.IconGroupEntry.replaceIconsForResource(res.entries,icons[0].id,icons[0].lang,ico.icons.map(i=>i.data))
  const vi=Resource.VersionInfo.fromEntries(res.entries)[0]
  const lang=vi.getAllLanguagesForStringValues()[0]
  vi.setFileVersion(version)
  vi.setProductVersion(version)
  vi.setStringValues(lang,{CompanyName:'Breakwater',FileDescription:'BREAKWATER',InternalName:'Breakwater',
    OriginalFilename:'Breakwater.exe',ProductName:'Breakwater',FileVersion:version,ProductVersion:version})
  vi.outputToResourceEntries(res.entries)
  const entry=[{file:'resources\\app.asar',alg:'SHA256',value:integrity}]
  res.entries.push({type:'INTEGRITY',id:'ELECTRONASAR',...lang,bin:new TextEncoder().encode(JSON.stringify(entry)).buffer})
  res.outputResource(exe)
  writeFileSync(exePath,new Uint8Array(exe.generate()))
}
brand()
global.gc?.()
const wire=await getCurrentFuseWire(exePath)
for(const [key,value] of Object.entries(options)){
  if(key==='version')continue
  assert.equal(wire[key],value?FuseState.ENABLE:FuseState.DISABLE)
}
const pe=NtExecutable.from(readFileSync(exePath))
const res=NtExecutableResource.from(pe)
assert.equal(Resource.IconGroupEntry.fromEntries(res.entries)[0].icons.length,7)
const record=JSON.parse(Buffer.from(res.entries.find(e=>e.type==='INTEGRITY'&&e.id==='ELECTRONASAR').bin))
assert.deepEqual(record,[{file:'resources\\app.asar',alg:'SHA256',value:integrity}])
for(const f of [...files.map(f=>'game/'+f),'package.json','main.cjs','player.cjs','files.json']){
  const data=extractFile(asarPath,f)
  assert.equal(hash(data),statFile(asarPath,f).integrity.hash)
  assert.deepEqual(data,readFileSync(f.startsWith('game/')?join(dist,f.slice(5)):join(stage,f)))
}
console.log('Verified',files.length,'assets, launcher, fuses, ASAR integrity and EXE icon',integrity)
