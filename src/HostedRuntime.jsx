import React,{forwardRef,useCallback,useEffect,useImperativeHandle,useState} from 'react';
import {Play,Square,RefreshCw,Cloud,Server} from 'lucide-react';
import {supabase,supabaseConfig} from './supabase.js';

const API=(import.meta.env.VITE_API_URL||'https://nexora-web-production-488940f7.up.railway.app').trim().replace(/\/$/,'').replace(/\/api$/,'');
const HostedRuntime=forwardRef(function HostedRuntime({files=[],activeFileName=''},ref){
 const [busy,setBusy]=useState(false),[bots,setBots]=useState([]),[logs,setLogs]=useState([]),[error,setError]=useState(''),[loaded,setLoaded]=useState(false);
 const headers=useCallback(async()=>{if(!supabase||!supabaseConfig.key)throw new Error('إعدادات تسجيل الدخول غير مكتملة.');const {data:{session}}=await supabase.auth.getSession();if(!session?.access_token)throw new Error('سجّل الدخول أولاً.');return {Authorization:'Bearer '+session.access_token,'Content-Type':'application/json','x-supabase-anon-key':supabaseConfig.key};},[]);
 const request=useCallback(async(path,body)=>{const h=await headers();const r=await fetch(API+path,{method:body?'POST':'GET',headers:h,body:body?JSON.stringify(body):undefined,cache:'no-store'});const data=await r.json().catch(()=>({}));if(!r.ok)throw new Error(data.error||'تعذر الاتصال بخادم الاستضافة.');return data;},[headers]);
 const refresh=useCallback(async()=>{if(!supabase||!supabaseConfig.key)return;try{const status=await request('/api/bots/status');setBots(status.bots||[]);setLoaded(true);if(activeFileName){const result=await request('/api/bots/logs?file='+encodeURIComponent(activeFileName));setLogs(result.logs||[]);}setError('');}catch(e){setError(e.message||'تعذر قراءة حالة الاستضافة.');setLoaded(true);}},[request,activeFileName]);
 const run=useCallback(async()=>{const normalizeName=value=>String(value||'').trim().replace(/\\/g,'/').replace(/^(?:\.\/)+/,'').replace(/\/{2,}/g,'/');const activeName=normalizeName(activeFileName);const jsFiles=files.filter(file=>/\.(?:js|mjs|cjs)$/i.test(normalizeName(file?.name)));const selected=jsFiles.find(file=>normalizeName(file.name).toLowerCase()===activeName.toLowerCase())||(jsFiles.length===1?jsFiles[0]:null);if(!selected){setError(jsFiles.length?'حدد ملف JavaScript من قائمة الملفات أولاً.':'أنشئ ملفاً بامتداد .js أو .mjs أو .cjs أولاً.');return;}setBusy(true);setError('');try{await request('/api/bots/start',{files,entryFile:String(selected.name).trim()});await refresh();}catch(e){setError(e.message||'تعذر تشغيل البوت.');}finally{setBusy(false);}},[activeFileName,files,request,refresh]);
 const stop=useCallback(async()=>{if(!activeFileName){setError('اختر ملف البوت الذي تريد إيقافه.');return;}setBusy(true);setError('');try{await request('/api/bots/stop',{entryFile:activeFileName});await refresh();}catch(e){setError(e.message||'تعذر إيقاف البوت.');}finally{setBusy(false);}},[activeFileName,request,refresh]);
 const restart=useCallback(async()=>{await stop();await run();},[stop,run]);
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
  {error&&<p className="hosted-runtime-error">{error}</p>}
  <pre className="hosted-runtime-logs">{logs.length?logs.join(''):'سجلات التشغيل ستظهر هنا.'}</pre>
  <small>ملفاتك، بما فيها كود البوت، تُحفظ تلقائياً في مساحة عمل حسابك. اختر ملفاً بامتداد .js أو .mjs أو .cjs لتشغيله. يستمر التشغيل بعد إغلاق الموقع، والحد الحالي 4 ملفات لكل حساب.</small>
 </section>;
});
export default HostedRuntime;
