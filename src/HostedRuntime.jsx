import React,{forwardRef,useCallback,useEffect,useImperativeHandle,useState} from 'react';
import {Play,Square,RefreshCw,Cloud,Server,Plus,Trash2,Eye,EyeOff,KeyRound,Save} from 'lucide-react';
import {supabase,supabaseConfig} from './supabase.js';

const API=(import.meta.env.VITE_API_URL||'https://nexora-web-production-488940f7.up.railway.app').trim().replace(/\/$/,'').replace(/\/api$/,'');
const HostedRuntime=forwardRef(function HostedRuntime({files=[],activeFileName=''},ref){
 const [busy,setBusy]=useState(false),[bots,setBots]=useState([]),[logs,setLogs]=useState([]),[error,setError]=useState(''),[loaded,setLoaded]=useState(false),[envOpen,setEnvOpen]=useState(false),[envRows,setEnvRows]=useState([]),[envBusy,setEnvBusy]=useState(false),[envLoaded,setEnvLoaded]=useState(false),[envMessage,setEnvMessage]=useState(''),[envError,setEnvError]=useState('');
 const headers=useCallback(async()=>{if(!supabase||!supabaseConfig.key)throw new Error('إعدادات تسجيل الدخول غير مكتملة.');const {data:{session}}=await supabase.auth.getSession();if(!session?.access_token)throw new Error('سجّل الدخول أولاً.');return {Authorization:'Bearer '+session.access_token,'Content-Type':'application/json','x-supabase-anon-key':supabaseConfig.key};},[]);
 const request=useCallback(async(path,body)=>{const h=await headers();const r=await fetch(API+path,{method:body?'POST':'GET',headers:h,body:body?JSON.stringify(body):undefined,cache:'no-store'});const data=await r.json().catch(()=>({}));if(!r.ok)throw new Error(data.error||'تعذر الاتصال بخادم الاستضافة.');return data;},[headers]);
 const refresh=useCallback(async()=>{if(!supabase||!supabaseConfig.key)return;try{const status=await request('/api/bots/status');setBots(status.bots||[]);setLoaded(true);if(activeFileName){const result=await request('/api/bots/logs?file='+encodeURIComponent(activeFileName));setLogs(result.logs||[]);}setError('');}catch(e){setError(e.message||'تعذر قراءة حالة الاستضافة.');setLoaded(true);}},[request,activeFileName]);
 const run=useCallback(async()=>{const normalizeName=value=>String(value||'').trim().replace(/\\/g,'/').replace(/^(?:\.\/)+/,'').replace(/\/{2,}/g,'/');const activeName=normalizeName(activeFileName);const jsFiles=files.filter(file=>/\.(?:js|mjs|cjs)$/i.test(normalizeName(file?.name)));const selected=jsFiles.find(file=>normalizeName(file.name).toLowerCase()===activeName.toLowerCase())||(jsFiles.length===1?jsFiles[0]:null);if(!selected){setError(jsFiles.length?'حدد ملف JavaScript من قائمة الملفات أولاً.':'أنشئ ملفاً بامتداد .js أو .mjs أو .cjs أولاً.');return;}setBusy(true);setError('');try{await request('/api/bots/start',{files,entryFile:String(selected.name).trim()});await refresh();}catch(e){setError(e.message||'تعذر تشغيل البوت.');}finally{setBusy(false);}},[activeFileName,files,request,refresh]);
 const stop=useCallback(async()=>{if(!activeFileName){setError('اختر ملف البوت الذي تريد إيقافه.');return;}setBusy(true);setError('');try{await request('/api/bots/stop',{entryFile:activeFileName});await refresh();}catch(e){setError(e.message||'تعذر إيقاف البوت.');}finally{setBusy(false);}},[activeFileName,request,refresh]);
 const restart=useCallback(async()=>{await stop();await run();},[stop,run]);
 const loadEnv=useCallback(async()=>{setEnvBusy(true);setEnvError('');setEnvMessage('');try{const data=await request('/api/bots/env');setEnvRows(Object.entries(data.variables||{}).map(([key,value],i)=>({id:key+'-'+i,key,value:String(value??''),show:false})));setEnvLoaded(true);}catch(e){setEnvError(e.message||'تعذر تحميل متغيرات البيئة.');}finally{setEnvBusy(false);}},[request]);
 const saveEnv=useCallback(async()=>{const variables={};for(const row of envRows){const key=row.key.trim();if(!key&&!row.value)continue;if(!/^[A-Z][A-Z0-9_]{0,63}$/.test(key)){setEnvError('اكتب اسم المتغير بأحرف إنجليزية كبيرة، مثل TOKEN.');return;}if(Object.prototype.hasOwnProperty.call(variables,key)){setEnvError('يوجد اسم متغير مكرر: '+key);return;}variables[key]=row.value;}setEnvBusy(true);setEnvError('');setEnvMessage('');try{const data=await request('/api/bots/env',{variables});setEnvMessage(data.message||'تم حفظ المتغيرات.');setEnvLoaded(true);}catch(e){setEnvError(e.message||'تعذر حفظ المتغيرات.');}finally{setEnvBusy(false);}},[envRows,request]);
 useImperativeHandle(ref,()=>({run,stop,restart,refresh}),[run,stop,restart,refresh]);
 useEffect(()=>{refresh();const timer=setInterval(refresh,6000);return()=>clearInterval(timer);},[refresh]);
 const normalize=value=>String(value||'').replace(/\\/g,'/').replace(/^(?:\.\/)+/,'').replace(/\/{2,}/g,'/').toLowerCase();
 const current=bots.find(bot=>normalize(bot.entryFile)===normalize(activeFileName));
 return <section className="hosted-runtime">
  <div className="hosted-runtime-title"><Server size={16}/><b>استضافة البوت 24/7</b><span className={current?'hosted-online':'hosted-offline'}>{current?'يعمل':'متوقف'}</span></div>
  <div className="hosted-runtime-file">{activeFileName||'لم يتم اختيار ملف'}</div>
  <div className="hosted-runtime-actions">
   <button className="run" onClick={run} disabled={busy}><Play size={14}/>{busy?'جارٍ التنفيذ...':'تشغيل 24/7'}</button>
   <button className="runtime-stop" onClick={stop} disabled={busy||!current}><Square size={13}/>إيقاف</button>
   <button className="runtime-clear" onClick={run} disabled={busy||!activeFileName} title="إعادة تشغيل البوت" aria-label="إعادة تشغيل البوت"><RefreshCw size={13}/></button>
  </div>
  <div className="hosted-runtime-meta"><Cloud size={13}/>{loaded?(bots.length+' بوت يعمل في الاستضافة'):'جارٍ فحص الاستضافة...'}</div>
  <div className="env-manager">
   <button className="env-manager-toggle" type="button" onClick={()=>{const next=!envOpen;setEnvOpen(next);if(next&&!envLoaded)loadEnv();}}><KeyRound size={15}/><span>Environment Variables</span><b>ENV</b><span className="env-manager-chevron">{envOpen?'−':'+'}</span></button>
   {envOpen&&<div className="env-manager-body">
    <p>أضف المتغيرات هنا لاستخدامها عبر process.env.NAME، أو عرّف المتغير مباشرة داخل الكود.</p>
    {envBusy&&!envLoaded&&<small>جارٍ تحميل المتغيرات...</small>}
    {envRows.map((row,index)=><div className="env-row" key={row.id}>
     <input aria-label="Variable name" autoCapitalize="characters" spellCheck="false" placeholder="TOKEN" value={row.key} onChange={e=>setEnvRows(rows=>rows.map((item,i)=>i===index?{...item,key:e.target.value.toUpperCase()}:item))}/>
     <input aria-label="Variable value" spellCheck="false" type={row.show?'text':'password'} placeholder="Value" value={row.value} onChange={e=>setEnvRows(rows=>rows.map((item,i)=>i===index?{...item,value:e.target.value}:item))}/>
     <button type="button" className="env-icon-button" title={row.show?'إخفاء القيمة':'إظهار القيمة'} onClick={()=>setEnvRows(rows=>rows.map((item,i)=>i===index?{...item,show:!item.show}:item))}>{row.show?<EyeOff size={14}/>:<Eye size={14}/>}</button>
     <button type="button" className="env-icon-button env-remove" title="حذف المتغير" onClick={()=>setEnvRows(rows=>rows.filter((_,i)=>i!==index))}><Trash2 size={14}/></button>
    </div>)}
    <div className="env-manager-actions"><button type="button" onClick={()=>setEnvRows(rows=>[...rows,{id:'new-'+Date.now(),key:'',value:'',show:false}])}><Plus size={14}/> إضافة متغير</button><button type="button" className="env-save" onClick={saveEnv} disabled={envBusy}><Save size={14}/>{envBusy?'جارٍ الحفظ...':'حفظ ENV'}</button></div>
    {envError&&<small className="env-error">{envError}</small>}{envMessage&&<small className="env-success">{envMessage}</small>}
   </div>}
  </div>
  {error&&<p className="hosted-runtime-error">{error}</p>}
  <pre className="hosted-runtime-logs">{logs.length?logs.join(''):'سجلات التشغيل ستظهر هنا.'}</pre>
  <small>ملفاتك، بما فيها كود البوت، تُحفظ تلقائياً في مساحة عمل حسابك. اختر ملفاً بامتداد .js أو .mjs أو .cjs لتشغيله. يستمر التشغيل بعد إغلاق الموقع، يمكنك تشغيل عدة بوتات ضمن موارد الاستضافة المتاحة.</small>
 </section>;
});
export default HostedRuntime;
