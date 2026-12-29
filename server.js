import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';

const app=express(),port=Number(process.env.PORT||3000),__dirname=path.dirname(fileURLToPath(import.meta.url));
const distPath=path.join(__dirname,'dist'),indexPath=path.join(distPath,'index.html'),dataDir=process.env.NEXORA_DATA_DIR||'/data';
const registryPath=path.join(dataDir,'bot-runners.json'),allowedOrigins=(process.env.CORS_ORIGIN||'').split(',').map(v=>v.trim()).filter(Boolean);
let interfaceMode='not-ready';
app.use((req,res,next)=>{res.setHeader('Cross-Origin-Opener-Policy','same-origin');res.setHeader('Cross-Origin-Embedder-Policy','require-corp');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');next();});
app.use(cors({origin(origin,cb){if(!origin||!allowedOrigins.length||allowedOrigins.includes(origin))return cb(null,true);cb(new Error('Origin not allowed'));}}));
app.use(express.json({limit:'20mb'}));

app.post('/api/turnstile/verify',async(req,res)=>{
 const token=String(req.body?.token||'');
 const secret=process.env.TURNSTILE_SECRET_KEY||'';
 if(!secret)return res.status(503).json({ok:false,error:'إعداد التحقق غير مكتمل على الخادم.'});
 if(!token||token.length>4096)return res.status(400).json({ok:false,error:'رمز التحقق غير صالح.'});
 try{
  const body=new URLSearchParams({secret,response:token});
  const check=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body});
  const result=await check.json().catch(()=>({}));
  if(!check.ok||!result.success||result.hostname!=='nexora-102.pages.dev'){
   console.warn('Turnstile rejected:',JSON.stringify({httpStatus:check.status,success:Boolean(result.success),errorCodes:result['error-codes']||[],hostname:result.hostname||null,action:result.action||null}));
   return res.status(403).json({ok:false,error:'تعذر تأكيد التحقق. أعد المحاولة.'});
  }
  return res.json({ok:true});
 }catch(error){
  console.error('Turnstile verification failed:',error.message);
  return res.status(502).json({ok:false,error:'تعذر الاتصال بخدمة التحقق.'});
 }
});


const SUPABASE_URL=(process.env.SUPABASE_URL||'https://jjrzksdtgoydxwvcgtzi.supabase.co').replace(/\/$/,'');
const readRegistry=()=>{try{return JSON.parse(fs.readFileSync(registryPath,'utf8'));}catch{return {}; }};
const saveRegistry=data=>{fs.mkdirSync(dataDir,{recursive:true});const temp=registryPath+'.tmp';fs.writeFileSync(temp,JSON.stringify(data));fs.renameSync(temp,registryPath);};
const locks=new Map();
async function verifyUser(req){
 const auth=req.headers.authorization||'',key=req.headers['x-supabase-anon-key'];
 if(!auth.startsWith('Bearer ')||typeof key!=='string'||key.length<20)throw new Error('سجّل الدخول إلى NEXORA أولاً.');
 const r=await fetch(SUPABASE_URL+'/auth/v1/user',{headers:{apikey:key,Authorization:auth}});
 if(!r.ok)throw new Error('انتهت جلسة الدخول. سجّل الدخول من جديد.');
 const user=await r.json();if(!user?.id)throw new Error('تعذر التحقق من حسابك.');return user;
}
async function railway(query,variables){
 const token=process.env.RAILWAY_API_TOKEN||process.env.RAILWAY_TOKEN;
 if(!token)throw new Error('استضافة البوتات تحتاج ربط Railway API Token مرة واحدة في متغيرات خدمة nexora-web.');
 const r=await fetch('https://backboard.railway.com/graphql/v2',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({query,variables})});
 const data=await r.json().catch(()=>({}));
 if(!r.ok||data.errors?.length)throw new Error(data.errors?.[0]?.message||'تعذر تنفيذ إعداد الاستضافة في Railway.');
 return data.data;
}
async function ensureRunner(userId){
 const registry=readRegistry();if(registry[userId])return registry[userId];
 if(locks.has(userId))return locks.get(userId);
 const task=(async()=>{
  const projectId=process.env.RAILWAY_PROJECT_ID,environmentId=process.env.RAILWAY_ENVIRONMENT_ID,repo=process.env.BOT_RUNTIME_REPO||'knanmalkqymz-byte/NEXORA.',branch=process.env.BOT_RUNTIME_BRANCH||'fix/shared-runner-storage';
  if(!projectId||!environmentId)throw new Error('إعدادات مشروع Railway ناقصة في nexora-web.');
  const suffix=crypto.createHash('sha256').update(userId).digest('hex').slice(0,10),name='nexora-bot-'+suffix,secret=crypto.randomBytes(32).toString('hex');
  let service;
  try{
   const created=await railway('mutation($input:ServiceCreateInput!){serviceCreate(input:$input){id name}}',{input:{projectId,environmentId,name,source:{repo},branch}});
   service=created.serviceCreate;
  }catch(error){
   if(!/already exists/i.test(error.message))throw error;
   const found=await railway('query($projectId:String!){project(id:$projectId){services{edges{node{id name}}}}}',{projectId});
   service=found?.project?.services?.edges?.map(edge=>edge.node).find(item=>item.name===name);
   if(!service)throw error;
  }
  await railway('mutation($serviceId:String!,$environmentId:String!,$input:ServiceInstanceUpdateInput!){serviceInstanceUpdate(serviceId:$serviceId,environmentId:$environmentId,input:$input)}',{serviceId:service.id,environmentId,input:{rootDirectory:'/bot-runtime',buildCommand:'npm install --omit=dev',startCommand:'npm start',healthcheckPath:'/health',healthcheckTimeout:100,restartPolicyType:'ALWAYS',restartPolicyMaxRetries:10,sleepApplication:false}});
  // لا تنشئ Volume لكل عضو؛ بيانات كل عضو تحفظ في تخزين nexora-web المشترك.
  await railway('mutation($input:VariableCollectionUpsertInput!){variableCollectionUpsert(input:$input)}',{input:{projectId,environmentId,serviceId:service.id,variables:{BOT_OWNER_ID:userId,BOT_CONTROL_SECRET:secret,DATA_DIR:'/tmp/nexora-data',NEXORA_STORAGE_URL:process.env.NEXORA_STORAGE_URL||'https://nexora-web-production-488940f7.up.railway.app',PORT:'3000'}}});
  const domainData=await railway('mutation($input:ServiceDomainCreateInput!){serviceDomainCreate(input:$input){domain}}',{input:{serviceId:service.id,environmentId,targetPort:3000}});
  const domain=domainData.serviceDomainCreate.domain;
  await railway('mutation($serviceId:String!,$environmentId:String!){serviceInstanceDeployV2(serviceId:$serviceId,environmentId:$environmentId)}',{serviceId:service.id,environmentId});
  const record={serviceId:service.id,name:service.name,domain,secret,createdAt:new Date().toISOString()};
  const deadline=Date.now()+120000;let ready=false;
  while(Date.now()<deadline){try{const health=await fetch('https://'+domain+'/health',{signal:AbortSignal.timeout(5000)});if(health.ok){ready=true;break;}}catch{}await new Promise(resolve=>setTimeout(resolve,3000));}
  if(!ready)throw new Error('تم إنشاء خدمة البوت، لكنها لم تصبح جاهزة بعد. انتظر دقيقة ثم اضغط تشغيل مرة أخرى.');
  const next=readRegistry();next[userId]=record;saveRegistry(next);return record;
 })().finally(()=>locks.delete(userId));
 locks.set(userId,task);return task;
}

function runnerStoragePath(ownerId,key){
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(ownerId)||typeof key!=='string'||!key||key.length>500)throw new Error('مسار تخزين غير صالح.');
 const parts=key.replace(/\\/g,'/').split('/');
 if(parts.some(part=>!part||part==='.'||part==='..'||part==='node_modules'||part==='.git'||part.startsWith('.env')))throw new Error('مسار تخزين غير مسموح.');
 return path.join(dataDir,'bot-storage',ownerId,...parts);
}
function verifyRunnerStorage(req,res,ownerId){
 const record=readRegistry()[ownerId],provided=String(req.headers.authorization||'').replace(/^Bearer /,'');
 if(!record?.secret||!provided||provided.length!==record.secret.length||!crypto.timingSafeEqual(Buffer.from(provided),Buffer.from(record.secret))){
  res.status(401).json({error:'غير مصرح.'});return false;
 }
 return true;
}
async function listRunnerStorage(dir,base=dir){
 const result=[];
 let entries=[];try{entries=await fs.promises.readdir(dir,{withFileTypes:true});}catch{return result;}
 for(const entry of entries){
  if(entry.name==='node_modules'||entry.name==='.git'||entry.name.startsWith('.env'))continue;
  const full=path.join(dir,entry.name);
  if(entry.isDirectory())result.push(...await listRunnerStorage(full,base));
  else if(entry.isFile())result.push(path.relative(base,full).split(path.sep).join('/'));
 }
 return result;
}
app.get('/internal/runner-storage/:ownerId/list',async(req,res)=>{
 const ownerId=String(req.params.ownerId||'');
 if(!verifyRunnerStorage(req,res,ownerId))return;
 try{const dir=path.join(dataDir,'bot-storage',ownerId);res.json({files:await listRunnerStorage(dir)});}
 catch(error){res.status(500).json({error:'تعذر قراءة التخزين.'});}
});
app.get('/internal/runner-storage/:ownerId/file',async(req,res)=>{
 const ownerId=String(req.params.ownerId||'');
 if(!verifyRunnerStorage(req,res,ownerId))return;
 try{const file=runnerStoragePath(ownerId,String(req.query.key||''));const content=await fs.promises.readFile(file);res.json({content:content.toString('base64')});}
 catch(error){res.status(error.code==='ENOENT'?404:400).json({error:'الملف غير موجود أو المسار غير صالح.'});}
});
app.put('/internal/runner-storage/:ownerId/file',async(req,res)=>{
 const ownerId=String(req.params.ownerId||'');
 if(!verifyRunnerStorage(req,res,ownerId))return;
 try{
  const key=String(req.body?.key||''),content=String(req.body?.content||'');
  if(content.length>12*1024*1024)throw new Error('حجم الملف أكبر من الحد المسموح.');
  const file=runnerStoragePath(ownerId,key),bytes=Buffer.from(content,'base64');
  await fs.promises.mkdir(path.dirname(file),{recursive:true});
  const temp=file+'.tmp';await fs.promises.writeFile(temp,bytes);await fs.promises.rename(temp,file);
  res.json({ok:true});
 }catch(error){res.status(400).json({error:error.message||'تعذر حفظ الملف.'});}
});
app.delete('/internal/runner-storage/:ownerId/file',async(req,res)=>{
 const ownerId=String(req.params.ownerId||'');
 if(!verifyRunnerStorage(req,res,ownerId))return;
 try{const file=runnerStoragePath(ownerId,String(req.query.key||''));await fs.promises.rm(file,{force:true});res.json({ok:true});}
 catch(error){res.status(400).json({error:'تعذر حذف الملف.'});}
});

async function runnerRequest(record,route,body){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),120000);
 try{
  const r=await fetch('https://'+record.domain+route,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+record.secret,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,signal:controller.signal});
  const data=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(data.error||'تعذر الاتصال بمشغّل البوت.');
  return data;
 }catch(error){if(error.name==='AbortError')throw new Error('انتهت مهلة الاتصال بمشغّل البوت.');throw error;}
 finally{clearTimeout(timer);}
}
function validateBotFiles(files,entryFile){
 if(!Array.isArray(files)||!files.length||files.length>120)throw new Error('لا توجد ملفات مشروع صالحة للتشغيل.');
 const normalize=p=>String(p||'').trim().replace(/\\/g,'/').replace(/^(?:\.\/)+/,'').replace(/\/{2,}/g,'/');
 entryFile=normalize(entryFile);
 if(!/\.(?:js|mjs|cjs)$/i.test(entryFile)||entryFile.startsWith('/')||entryFile.split('/').some(p=>!p||p==='.'||p==='..'))throw new Error('اختر ملف JavaScript صالحاً من قائمة الملفات.');
 let size=0;const clean=files.map(file=>{
  const name=normalize(file?.name);
  if(!name||name.startsWith('/')||name.split('/').some(p=>!p||p==='.'||p==='..')||name.split('/').some(p=>['node_modules','.git'].includes(p))||/^\.env(?:\.|$)/i.test(name)||typeof file.content!=='string')throw new Error('اسم ملف غير آمن أو ملف .env غير مسموح. استخدم متغيرات بيئة للأسرار.');
  size+=Buffer.byteLength(file.content,'utf8');return {name,content:file.content};
 });
 if(size>4*1024*1024)throw new Error('حجم ملفات المشروع يتجاوز 4MB.');
 const selected=clean.find(file=>normalize(file.name).toLowerCase()===entryFile.toLowerCase());
 if(!selected)throw new Error('الملف المحدد غير موجود. الملفات البرمجية المتاحة: '+(clean.filter(file=>/\.(?:js|mjs|cjs)$/i.test(file.name)).map(file=>file.name).join('، ')||'لا يوجد'));
 return {files:clean,entryFile:selected.name};
}

const SHADOW_SERVICE_KEY=process.env.SUPABASE_SERVICE_ROLE_KEY||'';
const SHADOW_BOT_SECRET=process.env.SHADOW_BOT_API_SECRET||'';
function verifyShadowBot(req,res){
 const supplied=req.headers['x-shadow-bot-secret']||'';
 if(!SHADOW_BOT_SECRET||typeof supplied!=='string'||supplied.length!==SHADOW_BOT_SECRET.length||!crypto.timingSafeEqual(Buffer.from(supplied),Buffer.from(SHADOW_BOT_SECRET))){res.status(401).json({error:'غير مصرح للبوت.'});return false;}
 if(!SHADOW_SERVICE_KEY){res.status(503).json({error:'إعداد Supabase Service Role Key غير مكتمل.'});return false;}
 return true;
}
async function shadowAdmin(path,options={}){
 const r=await fetch(SUPABASE_URL+path,{...options,headers:{apikey:SHADOW_SERVICE_KEY,Authorization:'Bearer '+SHADOW_SERVICE_KEY,'Content-Type':'application/json',...(options.headers||{})}});
 const data=await r.json().catch(()=>({}));
 if(!r.ok)throw Object.assign(new Error(data.msg||data.message||data.error_description||data.error||'تعذر تنفيذ طلب Supabase.'),{status:r.status,data});
 return data;
}
app.post('/api/shadow/accounts',async(req,res)=>{
 if(!verifyShadowBot(req,res))return;
 const {discordId,email,password,discordUsername=''}=req.body||{};
 const normalizedEmail=String(email||'').trim().toLowerCase();
 if(!/^\d{17,20}$/.test(String(discordId||'')))return res.status(400).json({error:'معرف Discord غير صالح.'});
 if(!/^[a-z0-9._-]{2,40}@shadow\.com$/.test(normalizedEmail))return res.status(400).json({error:'استخدم بريداً بصيغة name@shadow.com.'});
 if(typeof password!=='string'||password.length<8||password.length>72)return res.status(400).json({error:'كلمة المرور يجب أن تكون من 8 إلى 72 حرفاً.'});
 try{
  const linked=await shadowAdmin('/rest/v1/shadow_discord_accounts?discord_id=eq.'+encodeURIComponent(discordId)+'&select=email,user_id&limit=1');
  if(linked.length)return res.status(409).json({code:'ACCOUNT_EXISTS',email:linked[0].email});
  const created=await shadowAdmin('/auth/v1/admin/users',{method:'POST',body:JSON.stringify({email:normalizedEmail,password,email_confirm:true,user_metadata:{discord_id:String(discordId),discord_username:String(discordUsername).slice(0,80),account_source:'shadow_bot'}})});
  try{
   await shadowAdmin('/rest/v1/shadow_discord_accounts',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify({discord_id:String(discordId),user_id:created.id,email:normalizedEmail})});
  }catch(error){
   await shadowAdmin('/auth/v1/admin/users/'+created.id,{method:'DELETE'}).catch(()=>{});
   if(error.status===409)return res.status(409).json({error:'هذا البريد مستخدم بالفعل. اختر بريداً آخر.'});
   throw error;
  }
  return res.status(201).json({ok:true,email:normalizedEmail,userId:created.id});
 }catch(error){
  if(error.status===422||error.status===409)return res.status(409).json({error:'البريد مستخدم بالفعل أو بيانات الحساب غير مقبولة. اختر بريداً آخر.'});
  console.error('Shadow account creation failed:',error.message);
  return res.status(500).json({error:'تعذر إنشاء الحساب حالياً. حاول لاحقاً.'});
 }
});
app.get('/api/shadow/accounts/:discordId',async(req,res)=>{
 if(!verifyShadowBot(req,res))return;
 const discordId=String(req.params.discordId||'');
 if(!/^\d{17,20}$/.test(discordId))return res.status(400).json({error:'معرف Discord غير صالح.'});
 try{
  const rows=await shadowAdmin('/rest/v1/shadow_discord_accounts?discord_id=eq.'+encodeURIComponent(discordId)+'&select=email&limit=1');
  if(!rows.length)return res.status(404).json({exists:false});
  return res.json({exists:true,email:rows[0].email});
 }catch(error){console.error('Shadow account lookup failed:',error.message);return res.status(500).json({error:'تعذر التحقق من الحساب.'});}
});


const RESET_QUEUE_FILE=path.join(dataDir,'shadow-password-reset-queue.json');
const resetRequests=new Map();
function readResetQueue(){try{return JSON.parse(fs.readFileSync(RESET_QUEUE_FILE,'utf8'));}catch{return [];}}
function writeResetQueue(queue){fs.mkdirSync(dataDir,{recursive:true});const temp=RESET_QUEUE_FILE+'.tmp';fs.writeFileSync(temp,JSON.stringify(queue));fs.renameSync(temp,RESET_QUEUE_FILE);}
app.post('/api/shadow/password-reset',async(req,res)=>{
 const email=String(req.body?.email||'').trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return res.status(400).json({error:'أدخل بريداً إلكترونياً صحيحاً.'});
 const now=Date.now(),ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',')[0].trim(),fingerprint=crypto.createHash('sha256').update(ip+'|'+email).digest('hex');
 if((resetRequests.get(fingerprint)||0)>now)return res.json({ok:true,message:'إذا كان البريد مسجلاً، ستصلك رسالة خاصة على Discord تحتوي على زر إعادة التعيين.'});
 resetRequests.set(fingerprint,now+60000);
 try{
  const rows=await shadowAdmin('/rest/v1/shadow_discord_accounts?email=eq.'+encodeURIComponent(email)+'&select=discord_id&limit=1');
  if(rows.length&&/^\d{17,20}$/.test(String(rows[0].discord_id||''))){
   const generated=await shadowAdmin('/auth/v1/admin/generate_link',{method:'POST',body:JSON.stringify({type:'recovery',email,options:{redirectTo:'https://nexora-102.pages.dev/'}})});
   const actionLink=generated.action_link||generated.properties?.action_link;
   if(actionLink&&/^https:\/\//i.test(actionLink)){const queue=readResetQueue();queue.push({discordId:String(rows[0].discord_id),actionLink,createdAt:now});writeResetQueue(queue);}
  }
  return res.json({ok:true,message:'إذا كان البريد مسجلاً، ستصلك رسالة خاصة على Discord تحتوي على زر إعادة التعيين.'});
 }catch(error){console.error('Shadow password reset request failed:',error.message);return res.status(503).json({error:'تعذر بدء استعادة كلمة المرور حالياً. حاول لاحقاً.'});}
});
app.get('/api/shadow/password-reset/next',(req,res)=>{
 if(!verifyShadowBot(req,res))return;
 const queue=readResetQueue(),item=queue.shift()||null;writeResetQueue(queue);res.json({item});
});

app.get('/api/health',(_req,res)=>res.json({online:true,name:'NEXORA SERVER',service:'NEXORA API',runtime:'node',interfaceReady:interfaceMode!=='not-ready',interfaceMode,executionReady:Boolean(process.env.RAILWAY_API_TOKEN||process.env.RAILWAY_TOKEN)}));

app.post('/api/bots/start',async(req,res)=>{
 try{const user=await verifyUser(req),validated=validateBotFiles(req.body?.files,req.body?.entryFile),{files,entryFile}=validated;
  const record=await ensureRunner(user.id);
  await runnerRequest(record,'/control/sync',{files});
  const result=await runnerRequest(record,'/control/start',{entryFile});
  res.json({ok:true,runner:record.name,...result});
 }catch(error){res.status(400).json({error:error.message||'تعذر تشغيل البوت.'});}
});
app.get('/api/bots/env',async(req,res)=>{
 try{const user=await verifyUser(req),record=readRegistry()[user.id];if(!record)return res.json({variables:{}});const result=await runnerRequest(record,'/control/env');res.json(result);}
 catch(error){res.status(400).json({error:error.message||'تعذر تحميل متغيرات البيئة.'});}
});
app.post('/api/bots/env',async(req,res)=>{
 try{
  const user=await verifyUser(req),record=await ensureRunner(user.id),variables=req.body?.variables||{};
  if(!variables||typeof variables!=='object'||Array.isArray(variables)||Object.keys(variables).length>60)throw new Error('قائمة متغيرات البيئة غير صالحة.');
  const clean={};
  for(const [key,value] of Object.entries(variables)){
   if(!/^[A-Z][A-Z0-9_]{0,63}$/.test(key)||['BOT_CONTROL_SECRET','BOT_OWNER_ID','BOT_ENV_JSON','RAILWAY_TOKEN','PORT','DATA_DIR'].includes(key))throw new Error('اسم متغير بيئة غير مسموح.');
   if(typeof value!=='string'||value.length>4000)throw new Error('قيمة متغير البيئة غير صالحة.');
   clean[key]=value;
  }
  const projectId=process.env.RAILWAY_PROJECT_ID,environmentId=process.env.RAILWAY_ENVIRONMENT_ID;
  const encoded=JSON.stringify(clean);if(encoded.length>30000)throw new Error('إجمالي حجم متغيرات البيئة كبير جداً.');
  await railway('mutation($input:VariableCollectionUpsertInput!){variableCollectionUpsert(input:$input)}',{input:{projectId,environmentId,serviceId:record.serviceId,variables:{BOT_ENV_JSON:encoded}}});
  await railway('mutation($serviceId:String!,$environmentId:String!){serviceInstanceDeployV2(serviceId:$serviceId,environmentId:$environmentId)}',{serviceId:record.serviceId,environmentId});
  res.json({ok:true,message:'تم حفظ ENV. يجري إعادة تشغيل البوتات لتطبيق المتغيرات الجديدة.'});
 }catch(error){res.status(400).json({error:error.message||'تعذر حفظ متغيرات البيئة.'});}
});
app.post('/api/bots/stop',async(req,res)=>{
 try{const user=await verifyUser(req),record=readRegistry()[user.id];if(!record)return res.json({ok:true,status:'stopped'});const result=await runnerRequest(record,'/control/stop',{entryFile:req.body?.entryFile});res.json({ok:true,...result});}
 catch(error){res.status(400).json({error:error.message||'تعذر إيقاف البوت.'});}
});
app.get('/api/bots/status',async(req,res)=>{
 try{const user=await verifyUser(req),record=readRegistry()[user.id];if(!record)return res.json({ready:false,bots:[]});const result=await runnerRequest(record,'/control/status');res.json({ready:true,runner:record.name,...result});}
 catch(error){res.status(400).json({error:error.message||'تعذر جلب حالة البوت.'});}
});
app.get('/api/bots/logs',async(req,res)=>{
 try{const user=await verifyUser(req),record=readRegistry()[user.id];if(!record)return res.json({logs:[]});const file=String(req.query.file||'');const result=await runnerRequest(record,'/control/logs?file='+encodeURIComponent(file));res.json(result);}
 catch(error){res.status(400).json({error:error.message||'تعذر جلب السجلات.'});}
});

app.post('/api/chat',async(req,res)=>{
 const {message,code='',filename=''}=req.body||{};
 if(typeof message!=='string'||!message.trim())return res.status(400).json({error:'اكتب سؤالك أولاً.'});
 if(!process.env.AI_API_KEY)return res.status(503).json({error:'خدمة AI غير مربوطة بعد. أضف AI_API_KEY في متغيرات Railway.'});
 const baseUrl=(process.env.AI_BASE_URL||'https://api.openai.com/v1').replace(/\/$/,'');
 try{
  const upstream=await fetch(baseUrl+'/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+process.env.AI_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({model:process.env.AI_MODEL||'gpt-4.1-mini',messages:[{role:'system',content:'أنت NEXORA AI، مساعد برمجة متخصص في JavaScript وDiscord.js وJSON. اشرح بالعربية بشكل واضح ومختصر، وقدّم كوداً صالحاً مع تحديد مكان وضعه. لا تطلب كلمات المرور أو التوكنات.'},{role:'user',content:'اسم الملف: '+String(filename).slice(0,160)+'\\nالكود الحالي:\\n'+String(code).slice(0,30000)+'\\n\\nالسؤال:\\n'+message.slice(0,8000)}],temperature:0.3})});
  const data=await upstream.json().catch(()=>({}));if(!upstream.ok)return res.status(502).json({error:data?.error?.message||'تعذر الاتصال بمزود الذكاء الاصطناعي.'});
  const answer=data?.choices?.[0]?.message?.content;if(!answer)return res.status(502).json({error:'وصل رد غير مكتمل من مزود AI.'});res.json({answer});
 }catch{res.status(502).json({error:'تعذر الوصول إلى خدمة AI. تحقق من إعدادات الخادم.'});}
});

async function start(){
 if(fs.existsSync(indexPath)){interfaceMode='production';app.use(express.static(distPath));app.get('*',(_req,res)=>res.sendFile(indexPath));}
 else{console.warn('dist/index.html missing; enabling Vite middleware fallback.');const vite=await createViteServer({configFile:false,mode:'production',appType:'spa',server:{middlewareMode:true,hmr:false}});interfaceMode='vite-fallback';app.use(vite.middlewares);}
 fs.mkdirSync(dataDir,{recursive:true});
 app.listen(port,'0.0.0.0',()=>console.log('NEXORA '+interfaceMode+' listening on port '+port));
}
start().catch(error=>{console.error('NEXORA startup failed:',error);process.exit(1);});
