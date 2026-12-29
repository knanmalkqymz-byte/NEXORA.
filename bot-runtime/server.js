import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { builtinModules } from 'node:module';

const PORT = Number(process.env.PORT || 3000);
const DATA = process.env.DATA_DIR || '/tmp/nexora-data';
const OWNER_ID = process.env.BOT_OWNER_ID || '';
const STORAGE_URL = (process.env.NEXORA_STORAGE_URL || 'https://nexora-web-production-488940f7.up.railway.app').replace(/\/$/,'');
let storageReady = false;
let storageTimer = null;
const PROJECT = path.join(DATA, 'project');
const STATE = path.join(DATA, 'state.json');
const SECRET = process.env.BOT_CONTROL_SECRET || '';
const MAX_BOTS = Infinity;
const running = new Map();
const output = new Map();
let depsPromise = null;

const json = (res, status, data) => { res.writeHead(status, {'content-type':'application/json; charset=utf-8','cache-control':'no-store'}); res.end(JSON.stringify(data)); };
const readBody = req => new Promise((resolve,reject)=>{let body='';req.on('data',chunk=>{body+=chunk;if(body.length>8*1024*1024)reject(new Error('الملفات أكبر من الحد المسموح.'));});req.on('end',()=>{try{resolve(JSON.parse(body||'{}'));}catch{reject(new Error('بيانات JSON غير صالحة.'));}});req.on('error',reject);});
const readState = async () => { try{return JSON.parse(await fs.readFile(STATE,'utf8'));}catch{return {entries:[]};} };
const writeState = async state => {await fs.mkdir(DATA,{recursive:true});await fs.writeFile(STATE,JSON.stringify(state));};
const safePath = value => {const name=String(value||'').replace(/\\/g,'/');return name&&!name.startsWith('/')&&!name.split('/').some(p=>!p||p==='.'||p==='..')&&!name.split('/').some(p=>['node_modules','.git'].includes(p))&&!/^\.env(?:\.|$)/i.test(name);};
const log = (name,line) => {const list=output.get(name)||[];list.push(String(line).slice(0,4000));output.set(name,list.slice(-250));console.log('['+name+'] '+String(line).trimEnd());};

function storageHeaders(){return {Authorization:'Bearer '+SECRET,'Content-Type':'application/json'};}
async function storageCall(url,options={}){
 if(!STORAGE_URL||!OWNER_ID||!SECRET)throw new Error('إعداد التخزين المشترك غير مكتمل.');
 const response=await fetch(STORAGE_URL+'/internal/runner-storage/'+encodeURIComponent(OWNER_ID)+url,{...options,headers:{...storageHeaders(),...(options.headers||{})},signal:AbortSignal.timeout(20000)});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(data.error||'تعذر الاتصال بالتخزين المشترك.');
 return data;
}
async function localFiles(dir=DATA,base=DATA){
 let result=[];let entries=[];try{entries=await fs.readdir(dir,{withFileTypes:true});}catch{return result;}
 for(const entry of entries){
  if(entry.name==='node_modules'||entry.name==='.git'||entry.name.startsWith('.env'))continue;
  const full=path.join(dir,entry.name);
  if(entry.isDirectory())result.push(...await localFiles(full,base));
  else if(entry.isFile())result.push({key:path.relative(base,full).split(path.sep).join('/'),full});
 }
 return result;
}
async function ensureStorageReady(){
 if(storageReady)return;
 await fs.mkdir(DATA,{recursive:true});
 const remote=(await storageCall('/list')).files||[];
 const local=await localFiles();
 if(local.length){
  const localKeys=new Set(local.map(file=>file.key));
  for(const file of local){
   const content=await fs.readFile(file.full);
   await storageCall('/file',{method:'PUT',body:JSON.stringify({key:file.key,content:content.toString('base64')})});
  }
  for(const key of remote)if(!localKeys.has(key))await storageCall('/file?key='+encodeURIComponent(key),{method:'DELETE'});
 }else{
  for(const key of remote){
   const data=await storageCall('/file?key='+encodeURIComponent(key));
   const target=path.join(DATA,...key.split('/'));
   await fs.mkdir(path.dirname(target),{recursive:true});
   await fs.writeFile(target,Buffer.from(data.content,'base64'));
  }
 }
 storageReady=true;
 if(!storageTimer){storageTimer=setInterval(()=>syncStorage().catch(error=>log('storage','تعذر مزامنة البيانات: '+error.message)),15000);storageTimer.unref?.();}
 restoreSavedBots().catch(error=>log('storage','تعذرت استعادة البوتات: '+error.message));
}
let syncPromise=null;
async function syncStorage(){
 if(!storageReady)return;
 if(syncPromise)return syncPromise;
 syncPromise=(async()=>{
  const local=await localFiles(),localKeys=new Set(local.map(file=>file.key));
  for(const file of local){
   const content=await fs.readFile(file.full);
   await storageCall('/file',{method:'PUT',body:JSON.stringify({key:file.key,content:content.toString('base64')})});
  }
  const remote=(await storageCall('/list')).files||[];
  for(const key of remote)if(!localKeys.has(key))await storageCall('/file?key='+encodeURIComponent(key),{method:'DELETE'});
 })().finally(()=>{syncPromise=null;});
 return syncPromise;
}
async function restoreSavedBots(){
 const state=await readState();
 for(const entry of (state.entries||[]).slice(0,MAX_BOTS)){
  if(running.has(entry))continue;
  try{await startBot(entry);}catch(error){log(entry,'تعذر الاستعادة بعد إعادة التشغيل: '+error.message);}
 }
}


async function writeProject(files) {
  if(!Array.isArray(files)||files.length>120)throw new Error('قائمة الملفات غير صالحة.');
  let total=0;const clean=[];
  for(const f of files){
    if(!safePath(f?.name)||typeof f.content!=='string')throw new Error('اسم ملف غير آمن أو محتوى غير صالح.');
    total+=Buffer.byteLength(f.content,'utf8');if(total>4*1024*1024)throw new Error('حجم المشروع يتجاوز 4MB.');
    clean.push({name:f.name,content:f.content});
  }
  await fs.mkdir(PROJECT,{recursive:true});
  for(const entry of await fs.readdir(PROJECT,{withFileTypes:true})){
    if(entry.name==='node_modules')continue;
    await fs.rm(path.join(PROJECT,entry.name),{recursive:true,force:true});
  }
  for(const file of clean){
    const target=path.join(PROJECT,file.name);
    await fs.mkdir(path.dirname(target),{recursive:true});
    await fs.writeFile(target,file.content,'utf8');
  }
}

async function installDependencies() {
  const pkg=path.join(PROJECT,'package.json');
  let manifest={name:'nexora-bot',version:'1.0.0',private:true};
  try{manifest=JSON.parse(await fs.readFile(pkg,'utf8'));}catch{}
  const builtins=new Set(builtinModules.flatMap(name=>[name,name.replace(/^node:/,'')]));
  const discovered=new Set();
  const scan=async dir=>{
    for(const entry of await fs.readdir(dir,{withFileTypes:true})){
      if(entry.name==='node_modules'||entry.name==='.git'||entry.name.startsWith('.env'))continue;
      const full=path.join(dir,entry.name);
      if(entry.isDirectory()){await scan(full);continue;}
      if(!/\.(?:js|mjs|cjs|jsx|ts|mts|cts|tsx)$/i.test(entry.name))continue;
      const source=await fs.readFile(full,'utf8');
      const patterns=[/\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,/\bimport\s*(?:[^'"]*?\sfrom\s*)?['"]([^'"]+)['"]/g,/\bexport\s+[^'"]*?\sfrom\s*['"]([^'"]+)['"]/g];
      for(const pattern of patterns)for(const match of source.matchAll(pattern)){
        const spec=match[1];if(!spec||spec.startsWith('.')||spec.startsWith('/')||spec.startsWith('#')||spec.startsWith('node:'))continue;
        const parts=spec.split('/');const name=spec.startsWith('@')?parts.slice(0,2).join('/'):parts[0];
        if(name&&!builtins.has(name))discovered.add(name);
      }
    }
  };
  await scan(PROJECT);
  const dependencies={...(manifest.dependencies||{})};
  const missing=[...discovered].filter(name=>!dependencies[name]);
  if(missing.length){
    manifest={...manifest,name:manifest.name||'nexora-bot',version:manifest.version||'1.0.0',private:true,dependencies:{...dependencies,...Object.fromEntries(missing.map(name=>[name,'latest']))}};
    await fs.writeFile(pkg,JSON.stringify(manifest,null,2));
    log('npm','المكتبات المكتشفة: '+missing.join(', '));
  }else{
    await fs.writeFile(pkg,JSON.stringify({...manifest,name:manifest.name||'nexora-bot',version:manifest.version||'1.0.0',private:true},null,2));
  }
  const result=await new Promise(resolve=>{
    const child=spawn('npm',['install','--omit=dev','--no-audit','--no-fund'],{cwd:PROJECT,env:process.env,stdio:['ignore','pipe','pipe']});
    let logs='';
    child.stdout.on('data',d=>{logs+=d;});
    child.stderr.on('data',d=>{logs+=d;});
    const timer=setTimeout(()=>{child.kill('SIGKILL');resolve({code:124,logs:logs+'\nانتهت مهلة تثبيت الحزم.'});},180000);
    child.on('close',code=>{clearTimeout(timer);resolve({code,logs});});
    child.on('error',error=>{clearTimeout(timer);resolve({code:1,logs:error.message});});
  });
  for(const line of String(result.logs).split(/\r?\n/).filter(Boolean).slice(-80))log('npm',line);
  if(result.code!==0)throw new Error('فشل تثبيت الحزم. راجع سجلات NEXORA.');
}
async function ensureDependencies(){if(!depsPromise)depsPromise=installDependencies().catch(error=>{depsPromise=null;throw error;});await depsPromise;}

function readUserEnvironment(){try{const value=JSON.parse(process.env.BOT_ENV_JSON||'{}');return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}catch{return {};}}
const botLocks = new Map();
async function withBotLock(entryFile, action) {
  const previous = botLocks.get(entryFile) || Promise.resolve();
  let release;
  const current = new Promise(resolve => { release = resolve; });
  botLocks.set(entryFile, current);
  await previous.catch(() => {});
  try {
    return await action();
  } finally {
    release();
    if (botLocks.get(entryFile) === current) botLocks.delete(entryFile);
  }
}

async function startBot(entryFile) {
  entryFile = String(entryFile || '').trim().replaceAll('\\', '/');
  while (entryFile.startsWith('./')) entryFile = entryFile.slice(2);
  entryFile = entryFile.split('/').filter(part => part && part !== '.').join('/');
  return withBotLock(entryFile, async () => {
    const lowerEntryFile = entryFile.toLowerCase();
    const validExtension = lowerEntryFile.endsWith('.js') || lowerEntryFile.endsWith('.mjs') || lowerEntryFile.endsWith('.cjs');
    if (!safePath(entryFile) || !validExtension) throw new Error('اختر ملف JavaScript صالحاً.');
    const existing = running.get(entryFile);
    if (existing && existing.exitCode === null && !existing.killed) {
      return { entryFile, pid: existing.pid, status: 'running', alreadyRunning: true };
    }
    if (existing) running.delete(entryFile);
    if (running.size >= MAX_BOTS && !running.has(entryFile)) throw new Error('الحد الأقصى 4 بوتات لكل مساحة تشغيل.');
    await fs.access(path.join(PROJECT, entryFile));
    await ensureDependencies();

    const { BOT_CONTROL_SECRET, BOT_OWNER_ID, BOT_ENV_JSON, ...botEnvironment } = process.env;
    const userEnvironment = readUserEnvironment();
    const child = spawn(process.execPath, [entryFile], {
      cwd: PROJECT,
      env: { ...botEnvironment, ...userEnvironment, NODE_ENV: 'production' },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    running.set(entryFile, child);
    log(entryFile, 'بدأ التشغيل في Railway.');
    child.stdout.on('data', d => log(entryFile, d.toString()));
    child.stderr.on('data', d => log(entryFile, d.toString()));
    child.on('close', async code => {
      const wasCurrent = running.get(entryFile) === child;
      if (!wasCurrent) return;
      running.delete(entryFile);
      log(entryFile, 'انتهت العملية. exit=' + code + ' (لن تتم إعادة التشغيل تلقائياً).');
      try {
        const state = await readState();
        state.entries = (state.entries || []).filter(name => name !== entryFile);
        await writeState(state);
        await syncStorage().catch(error => log('storage', error.message));
      } catch (error) {
        log(entryFile, 'تعذر تحديث حالة التشغيل: ' + error.message);
      }
    });
    child.on('error', error => {
      if (running.get(entryFile) === child) running.delete(entryFile);
      log(entryFile, 'خطأ: ' + error.message);
    });

    const state = await readState();
    state.entries = [...new Set([...(state.entries || []), entryFile])];
    await writeState(state);
    await syncStorage().catch(error => log('storage', error.message));
    return { entryFile, pid: child.pid, status: 'running', alreadyRunning: false };
  });
}

async function stopBot(entryFile) {
  return withBotLock(entryFile, async () => {
    const state = await readState();
    state.entries = (state.entries || []).filter(name => name !== entryFile);
    await writeState(state);
    const child = running.get(entryFile);
    if (child) {
      child.kill('SIGTERM');
      await Promise.race([
        once(child, 'close'),
        new Promise(resolve => setTimeout(resolve, 2500))
      ]);
      if (running.get(entryFile) === child) child.kill('SIGKILL');
      if (running.get(entryFile) === child) running.delete(entryFile);
    }
    return { entryFile, status: 'stopped' };
  });
}

async function route(req,res) {
  if(req.url==='/health'&&req.method==='GET')return json(res,200,{online:true,service:'NEXORA BOT RUNTIME',running:running.size});
  if(!SECRET||req.headers.authorization!=='Bearer '+SECRET)return json(res,401,{error:'غير مصرح.'});
  try{
    if(req.url==='/control/env'&&req.method==='GET')return json(res,200,{variables:readUserEnvironment()});
    if(req.url==='/control/sync'&&req.method==='POST'){
      await ensureStorageReady();
      const body=await readBody(req);await writeProject(body.files);depsPromise=null;await syncStorage();return json(res,200,{ok:true,files:body.files.length});
    }
    if(req.url==='/control/start'&&req.method==='POST'){
      await ensureStorageReady();
      const body=await readBody(req);return json(res,200,await startBot(body.entryFile));
    }
    if(req.url==='/control/stop'&&req.method==='POST'){
      await ensureStorageReady();
      const body=await readBody(req);return json(res,200,await stopBot(body.entryFile));
    }
    if(req.url==='/control/status'&&req.method==='GET'){
      await ensureStorageReady();
      return json(res,200,{bots:[...running.keys()].map(entryFile=>({entryFile,status:'running',pid:running.get(entryFile)?.pid??null})),unlimited:true});
    }
    if(req.url.startsWith('/control/logs')&&req.method==='GET'){
      const name=new URL(req.url,'http://localhost').searchParams.get('file')||'';
      return json(res,200,{logs:output.get(name)||[]});
    }
    return json(res,404,{error:'المسار غير موجود.'});
  }catch(error){return json(res,400,{error:error?.message||'حدث خطأ.'});}
}

const server=http.createServer((req,res)=>route(req,res));
await fs.mkdir(DATA,{recursive:true});
server.listen(PORT,'0.0.0.0',()=>{
  console.log('NEXORA BOT RUNTIME listening on '+PORT);
});
process.on('SIGTERM',async()=>{try{await syncStorage();}catch(error){console.error('Final storage sync failed:',error.message);}for(const child of running.values())child.kill('SIGTERM');server.close(()=>process.exit(0));});
