import React,{forwardRef,useCallback,useEffect,useImperativeHandle,useState} from 'react';
import {Play,Square,RefreshCw,Cloud,Server} from 'lucide-react';
import {supabase,supabaseConfig} from './supabase.js';

const API=(import.meta.env.VITE_API_URL||'https://nexora-web-production-488940f7.up.railway.app').trim().replace(/\/$/,'').replace(/\/api$/,'');
const HostedRuntime=forwardRef(function HostedRuntime({files=[],activeFileName=''},ref){
 const [busy,setBusy]=useState(false),[bots,setBots]=useState([]),[logs,setLogs]=useState([]),[error,setError]=useState(''),[loaded,setLoaded]=useState(false),[botToken,setBotToken]=useState(''),[savingToken,setSavingToken]=useState(false),[success,setSuccess]=useState('');
 const headers=useCallback(async()=>{if(!supabase||!supabaseConfig.key)throw new Error('إعدادات تسجيل الدخول غير مكتملة.');const {data:{session}}=await supabase.auth.getSession();if(!session?.access_token)throw new Error('سجّل الدخول أولاً.');return {Authorization:'Bearer '+session.access_token,'Content-Type':'application/json','x-supabase-anon-key':supabaseConfig.key};},[]);
 const request=useCallback(async(path,body)=>{const h=await headers();const r=await fetch(API+path,{method:body?'POST':'GET',headers:h,body:body?JSON.stringify(body):undefined,cache:'no-store'});const data=await r.json().catch(()=>({}));if(!r.ok)throw new Error(data.error||'تعذر الاتصال بخادم الاستضافة.');return data;},[headers]);
 const refresh=useCallback(async()=>{if(!supabase||!supabaseConfig.key)return;try{const status=await request('/api/bots/status');setBots(status.bots||[]);setLoaded(true);if(activeFileName){const result=await request('/api/bots/logs?file='+encodeURIComponent(activeFileName));setLogs(result.logs||[]);}setError('');}catch(e){setError(e.message||'تعذر قراءة حالة الاستضافة.');setLoaded(true);}},[request,activeFileName]);
 const run=useCallback(async()=>{if(!activeFileName){setError('اختر ملف JavaScript أولاً.');return;}if(!/\.(?:js|mjs|cjs)$/i.test(activeFileName)){setError('الملف المحدد ليس ملف JavaScript.');return;}setBusy(true);setError('');try{await request('/api/bots/start',{files,entryFile:activeFileName});await refresh();}catch(e){setError(e.message||'تعذر تشغيل البوت.');}finally{setBusy(false);}},[activeFileName,files,request,refresh]);
 const saveToken=useCallback(async()=>{if(!botToken.trim()){setError('أدخل توكن البوت أولاً.');return;}setSavingToken(true);setError('');setSuccess('');try{await request('/api/bots/env',{variables:{TOKEN:botToken.trim(),BOT_TOKEN:botToken.trim(),DISCORD_TOKEN:botToken.trim()}});setBotToken('');setSuccess('تم حفظ التوكن كمتغير سري في Railway.');}catch(e){setError(e.message||'تعذر حفظ التوكن.');}finally{setSavingToken(false);}},[botToken,request]);
 const stop=useCallback(async()=>{if(!activeFileName){setError('اختر ملف البوت الذي تريد إيقافه.');return;}setBusy(true);setError('');try{await request('/api/bots/stop',{entryFile:activeFileName});await refresh();}catch(e){setError(e.message||'تعذر إيقاف البوت.');}finally{setBusy(false);}},[activeFileName,request,refresh]);
 useImperativeHandle(ref,()=>({run,stop,refresh}),[run,stop,refresh]);
 useEffect(()=>{refresh();const timer=setInterval(refresh,6000);return()=>clearInterval(timer);},[refresh]);
 const current=bots.find(bot=>bot.entryFile===activeFileName);
 return <section className="hosted-runtime">
  <div className="hosted-runtime-title"><Server size={16}/><b>استضافة البوت 24/7</b><span className={current?'hosted-online':'hosted-offline'}>{current?'يعمل':'متوقف'}</span></div>
  <div className="hosted-runtime-file">{activeFileName||'لم يتم اختيار ملف'}</div>
  <div className="hosted-runtime-actions">
   <button className="run" onClick={run} disabled={busy||!activeFileName}><Play size={14}/>{busy?'جارٍ التنفيذ...':'تشغيل 24/7'}</button>
   <button className="runtime-stop" onClick={stop} disabled={busy||!current}><Square size={13}/>إيقاف</button>
   <button className="runtime-clear" onClick={refresh} disabled={busy}><RefreshCw size={13}/></button>
  </div>
  <div className="hosted-runtime-meta"><Cloud size={13}/>{loaded?(bots.length+' بوت يعمل في الاستضافة'):'جارٍ فحص الاستضافة...'}</div>
  <label className="hosted-token-label">توكن Discord (يُحفظ في Railway ولا يظهر في الكود)</label>
  <input className="hosted-token-input" type="password" autoComplete="off" value={botToken} onChange={e=>setBotToken(e.target.value)} placeholder="الصق التوكن هنا داخل NEXORA فقط" />
  <button className="hosted-token-save" onClick={saveToken} disabled={savingToken||!botToken.trim()}>{savingToken?'جارٍ الحفظ...':'حفظ التوكن السري'}</button>
  <small>استخدم في كود البوت: process.env.TOKEN بدلاً من كتابة التوكن داخل الملف.</small>
  {success&&<p className="hosted-runtime-success">{success}</p>}
  {error&&<p className="hosted-runtime-error">{error}</p>}
  <pre className="hosted-runtime-logs">{logs.length?logs.join(''):'سجلات التشغيل ستظهر هنا.'}</pre>
  <small>يستمر التشغيل على Railway بعد إغلاق الموقع. الحد الحالي 4 ملفات تشغيل لكل حساب.</small>
 </section>;
});
export default HostedRuntime;
