import React, { useMemo, useState } from 'react';
import { Bot, Braces, ChevronDown, Code2, FileCode2, FileJson, FilePlus2, Folder, FolderOpen, Languages, Play, Plus, Save, Send, Settings2, Sparkles, Terminal, X, Zap, Trash2 } from 'lucide-react';

const starterFiles = [];
const languageFor = (name='') => {
  const ext = name.split('.').pop().toLowerCase();
  return ({js:'JavaScript',jsx:'React JSX',ts:'TypeScript',tsx:'React TSX',json:'JSON',md:'Markdown',html:'HTML',css:'CSS',py:'Python',txt:'Plain Text',yml:'YAML',yaml:'YAML',env:'Environment'}[ext] || 'Plain Text');
};
const iconFor = (name='') => name.endsWith('.json') ? FileJson : FileCode2;

export default function App(){
 const [lang,setLang]=useState('ar');
 const [files,setFiles]=useState(starterFiles);
 const [activeId,setActiveId]=useState(null);
 const [newName,setNewName]=useState('');
 const [showNew,setShowNew]=useState(false);
 const [term,setTerm]=useState(false);
 const [question,setQuestion]=useState('');
 const [messages,setMessages]=useState([]);
 const [notice,setNotice]=useState('');
 const [showFiles,setShowFiles]=useState(false);
 const ar=lang==='ar',t=(a,b)=>ar?a:b;
 const active=files.find(f=>f.id===activeId)||null;
 const lineCount=active ? Math.max(1,active.content.split('\n').length) : 0;
 function notify(msg){setNotice(msg);window.setTimeout(()=>setNotice(''),2600)}
 function createFile(e){
   e?.preventDefault();
   const name=newName.trim().replace(/^\/+|\/+$/g,'');
   if(!name || name.endsWith('/')) return;
   if(files.some(f=>f.name===name)){notify(t('يوجد ملف بهذا الاسم','A file with this name already exists'));return;}
   const item={id:Date.now()+Math.random(),name,content:''};
   setFiles(v=>[...v,item]);setActiveId(item.id);setNewName('');setShowNew(false);setShowFiles(false);
 }
 function updateCode(value){setFiles(v=>v.map(f=>f.id===activeId?{...f,content:value}:f))}
 function download(){
   if(!active)return;
   const blob=new Blob([active.content],{type:'text/plain;charset=utf-8'});
   const url=URL.createObjectURL(blob),a=document.createElement('a');
   a.href=url;a.download=active.name.split('/').pop();a.click();URL.revokeObjectURL(url);
   notify(t('تم تنزيل '+active.name,'Downloaded '+active.name));
 }
 function ask(e){
   e.preventDefault();const q=question.trim();if(!q)return;
   setMessages(v=>[...v,{id:Date.now(),q}]);setQuestion('');
 }
 return <div className="app" dir={ar?'rtl':'ltr'}>
  <header>
   <div className="brand"><span className="logo"><Zap size={20}/></span><div><b>NEXORA</b><small>STUDIO</small></div></div>
   <div className="project"><Folder size={15}/>{t('مشروع جديد','New project')}<ChevronDown size={14}/></div>
   <div className="spacer"/>
   <span className="online">● {t('مساحة عمل','Workspace')}</span>
   <button className="ghost" onClick={()=>setLang(ar?'en':'ar')}><Languages size={16}/>{ar?'EN':'عربي'}</button>
   <button className="ghost" onClick={()=>setShowNew(true)}><FilePlus2 size={16}/><span className="header-label">{t('ملف جديد','New file')}</span></button>
   <button className="run" onClick={()=>notify(t('تشغيل الأكواد يحتاج خادماً آمناً — غير متاح حالياً','Code execution needs a secure server — not available yet'))}><Play size={14}/>{t('تشغيل','Run')}</button>
  </header>
  <div className="layout">
   <aside className="rail"><FolderOpen/><Braces/><Code2/></aside>
   <aside className="files">
    <div className="section">{t('المستكشف','EXPLORER')}<button className="small" onClick={()=>setShowNew(true)} aria-label="New file"><Plus size={15}/></button></div>
    <b className="workspace">⌄ {t('مساحة العمل','WORKSPACE')}</b>
    {files.length===0 ? <div className="empty-files">{t('لا توجد ملفات بعد','No files yet')}<button onClick={()=>setShowNew(true)}><Plus size={13}/>{t('إنشاء ملف','Create file')}</button></div> :
      files.map(f=>{const Icon=iconFor(f.name);return <div className="file-row" key={f.id}><button className={'file '+(activeId===f.id?'chosen':'')} onClick={()=>{setActiveId(f.id);setShowFiles(false)}}><Icon size={15}/>{f.name}</button><button className="delete-file" title={t('حذف','Delete')} onClick={()=>{setFiles(v=>v.filter(x=>x.id!==f.id));if(activeId===f.id)setActiveId(null)}}><Trash2 size={13}/></button></div>})}
    <div className="safe">◇ {t('ملفات داخل جلسة المتصفح','Files in this browser session')}</div>
   </aside>
   <main>
    <div className="tab">
     <button className="mobile-files" onClick={()=>setShowFiles(v=>!v)}><FolderOpen size={16}/></button>
     {active ? <><FileCode2 size={15}/>{active.name}</> : <><Code2 size={15}/>{t('محرر فارغ','Empty editor')}</>}
     <span className="spacer"/>
     <button className="small" disabled={!active} onClick={download}><Save size={15}/></button>
     <button className="small" onClick={()=>setTerm(!term)}><Terminal size={15}/></button>
    </div>
    {showFiles&&<div className="mobile-file-list">{files.map(f=><button key={f.id} onClick={()=>{setActiveId(f.id);setShowFiles(false)}}>{f.name}</button>)}<button onClick={()=>{setShowNew(true);setShowFiles(false)}}><Plus size={14}/>{t('ملف جديد','New file')}</button></div>}
    <div className="crumb">{active ? active.name.split('/').join('　›　') : t('ابدأ بإنشاء ملف جديد','Create a file to get started')}<span>{active?languageFor(active.name):'NEXORA'}</span></div>
    {active ? <div className="editor"><div className="numbers">{Array.from({length:lineCount},(_,i)=><div key={i}>{i+1}</div>)}</div><textarea spellCheck="false" value={active.content} onChange={e=>updateCode(e.target.value)} aria-label="Code editor" autoCapitalize="off" autoCorrect="off" /></div> :
      <div className="blank-state"><div className="blank-icon"><Braces size={30}/></div><h2>{t('مساحة عملك جاهزة','Your workspace is ready')}</h2><p>{t('ابدأ بإنشاء ملف JavaScript أو JSON أو أي ملف تحتاجه.','Create a JavaScript, JSON, or any file you need to begin.')}</p><button className="run" onClick={()=>setShowNew(true)}><Plus size={15}/>{t('إنشاء أول ملف','Create your first file')}</button></div>}
    {term&&<section className="terminal"><div className="terminal-title">{t('الطرفية','TERMINAL')}<button className="small" onClick={()=>setTerm(false)}><X size={14}/></button></div><p><b>nexora</b> ~/project $ {t('جاهز للعمل','Ready')}</p><small>{t('الطرفية تفاعلية لاحقاً بعد تجهيز الخادم.','Terminal commands will be enabled after the server is configured.')}</small></section>}
    <footer>{active?languageFor(active.name):'NEXORA'}<span>UTF-8</span><span> {files.length} {t('ملفات','files')} </span></footer>
   </main>
   <aside className="assistant">
    <div className="aihead"><span className="ai-logo"><Sparkles size={17}/></span><div><b>NEXORA AI</b><small>{t('مساعد البرمجة','Coding assistant')}</small></div><label>BETA</label></div>
    <div className="welcome"><span className="orb"><Bot size={25}/></span><h3>{t('مساعدك البرمجي','Your coding assistant')}</h3><p>{t('اكتب سؤالك هنا. واجهة المحادثة جاهزة، لكن الذكاء الاصطناعي يحتاج ربط خدمة خلفية قبل أن يجيب.','Type your question here. Chat input is ready, but AI needs a backend connection before it can answer.')}</p></div>
    <div className="prompts">{[t('اشرح لي JavaScript','Explain JavaScript'),t('ساعدني في بناء بوت Discord','Help build a Discord bot'),t('اكتشف أخطاء الكود','Find code errors')].map(x=><button key={x} onClick={()=>setQuestion(x)}><Sparkles size={14}/>{x}</button>)}</div>
    <div className="messages">{messages.map(m=><article key={m.id}><b>{m.q}</b><p>{t('وصل سؤالك. اربط NEXORA AI بخادم ومفتاح API آمن لتفعيل الردود الذكية.','Your message was received. Connect NEXORA AI to a backend and secure API key to enable AI replies.')}</p></article>)}</div>
    <form onSubmit={ask}><textarea rows="2" value={question} onChange={e=>setQuestion(e.target.value)} placeholder={t('اكتب سؤالك هنا...','Ask anything...')} aria-label="Message NEXORA AI"/><button type="submit" aria-label="Send" disabled={!question.trim()}><Send size={15}/></button></form>
    <small className="warning">{t('لا تكتب توكنات أو كلمات مرور هنا.','Never enter tokens or passwords here.')}</small>
   </aside>
  </div>
  {showNew&&<div className="modal-backdrop" onClick={()=>setShowNew(false)}><form className="new-file-modal" onClick={e=>e.stopPropagation()} onSubmit={createFile}><button type="button" className="modal-close" onClick={()=>setShowNew(false)}><X size={17}/></button><h3>{t('إنشاء ملف جديد','Create new file')}</h3><p>{t('اكتب الاسم مع الامتداد، مثل index.js أو config.json','Enter a filename with extension, e.g. index.js or config.json')}</p><input autoFocus value={newName} onChange={e=>setNewName(e.target.value)} placeholder="index.js" /><button className="run" type="submit" disabled={!newName.trim()}><Plus size={15}/>{t('إنشاء الملف','Create file')}</button></form></div>}
  {notice&&<div className="toast">{notice}</div>}
 </div>
}
