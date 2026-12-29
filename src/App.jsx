import React, { useEffect, useMemo, useRef, useState } from 'react';
import BrowserRuntime from './BrowserRuntime.jsx';
import HostedRuntime from './HostedRuntime.jsx';
import Editor from '@monaco-editor/react';
import { supabase } from './supabase.js';
import { Bot, Braces, Check, ChevronDown, ChevronRight, MoreVertical, Pencil, Code2, ExternalLink, FileCode2, FileJson, FilePlus2, FileText, Folder, FolderOpen, Languages, Menu, Play, Plus, RefreshCw, Save, Send, Search, Settings2, Sparkles, Square, Terminal, X, Zap, Trash2, Upload, ClipboardPaste } from 'lucide-react';

const starterFiles = [{id:'welcome-readme',name:'README.md',content:'# SHADOW CODE Studio\\n\\nمرحباً بك! أنشئ ملفاتك من المستكشف، واكتب طلبك إلى SHADOW CODE AI ليقوم بإنشاء الملفات وتعديلها داخل مساحة العمل.\\n'}];
const STORAGE_KEY = 'nexora.workspace.v1';
const SERVER_STORAGE_KEY = 'nexora.server.url.v1';
function readServerUrl(){ try { return localStorage.getItem(SERVER_STORAGE_KEY) || 'http://localhost:3000'; } catch { return 'http://localhost:3000'; } }
function workspaceStorageKey(userId){return userId ? STORAGE_KEY+':user:'+userId : STORAGE_KEY;}
function readWorkspace(key=STORAGE_KEY){
  try { const value = JSON.parse(localStorage.getItem(key) || 'null'); return value && typeof value === 'object' ? value : {}; }
  catch { return {}; }
}
const savedWorkspace = readWorkspace();
const languageFor = (name='') => {
  const ext = name.split('.').pop().toLowerCase();
  return ({js:'JavaScript',jsx:'React JSX',ts:'TypeScript',tsx:'React TSX',json:'JSON',md:'Markdown',html:'HTML',css:'CSS',py:'Python',txt:'Plain Text',yml:'YAML',yaml:'YAML',env:'Environment'}[ext] || 'Plain Text');
};
const iconFor = (name='') => { const ext=name.split('.').pop().toLowerCase(); return ext==='json'?FileJson:['md','txt'].includes(ext)?FileText:ext==='css'?Braces:FileCode2; };
const monacoLanguage = (name='') => ({js:'javascript',jsx:'javascript',ts:'typescript',tsx:'typescript',json:'json',md:'markdown',html:'html',css:'css',py:'python',yml:'yaml',yaml:'yaml',xml:'xml',sql:'sql',sh:'shell'}[name.split('.').pop().toLowerCase()] || 'plaintext');

export default function App(){
 const runtimeRef=useRef({});
 const hostedRuntimeRef=useRef(null);
 const editorRef=useRef(null);
 const mobileEditorRef=useRef(null);
 const mobileGutterRef=useRef(null);
 const [mobileCursorLine,setMobileCursorLine]=useState(0);
 const [mobileScrollTop,setMobileScrollTop]=useState(0);
 const cloudSaveQueueRef=useRef(Promise.resolve());
 const saveRevisionRef=useRef(0);
 const workspaceSnapshotRef=useRef(null);
 const persistenceContextRef=useRef({user:null,cloudReady:false});
 const [lang,setLang]=useState(savedWorkspace.lang || 'ar');
 const [page,setPage]=useState('editor');
 const [theme,setTheme]=useState(savedWorkspace.theme || 'dark');
 const [fontSize,setFontSize]=useState(savedWorkspace.fontSize || 13);
 const [wordWrap,setWordWrap]=useState(savedWorkspace.wordWrap ?? true);
 const [files,setFiles]=useState(Array.isArray(savedWorkspace.files) ? savedWorkspace.files : starterFiles);
 const [folders,setFolders]=useState(Array.isArray(savedWorkspace.folders)?savedWorkspace.folders:[]);
 const [activeId,setActiveId]=useState(savedWorkspace.activeId ?? (savedWorkspace.files?.[0]?.id || 'welcome-readme'));
 const [newName,setNewName]=useState('');
 const [showNew,setShowNew]=useState(false);
 const [newFileFolder,setNewFileFolder]=useState('');
 const [showFolderModal,setShowFolderModal]=useState(false);
 const [expandedFolders,setExpandedFolders]=useState([]);
 const [fileMenu,setFileMenu]=useState(null);
 const [renameTarget,setRenameTarget]=useState(null);
 const [renameValue,setRenameValue]=useState('');
 const [showQuickOpen,setShowQuickOpen]=useState(false);
 const [quickOpenQuery,setQuickOpenQuery]=useState('');
 const [showGlobalSearch,setShowGlobalSearch]=useState(false);
 const [globalSearchQuery,setGlobalSearchQuery]=useState('');
 const [showCommandPalette,setShowCommandPalette]=useState(false);
 const [commandQuery,setCommandQuery]=useState('');
 const [terminals,setTerminals]=useState([{id:'terminal-1',name:'Terminal 1'}]);
 const [activeTerminal,setActiveTerminal]=useState('terminal-1');
 const [question,setQuestion]=useState('');
 const [messages,setMessages]=useState(Array.isArray(savedWorkspace.messages) ? savedWorkspace.messages : []);
 const [aiLoading,setAiLoading]=useState(false);
 const [notice,setNotice]=useState('');
 const [turnstileVerified,setTurnstileVerified]=useState(()=>{
  try{return Number(sessionStorage.getItem('shadow.turnstile.until')||0)>Date.now();}catch{return false;}
 });
 const [turnstileError,setTurnstileError]=useState('');
 const turnstileSiteKey=(import.meta.env.VITE_TURNSTILE_SITE_KEY||'').trim();
 const [saveState,setSaveState]=useState('saved');
 const [user,setUser]=useState(null);
 const [authReady,setAuthReady]=useState(false);
 const [cloudReady,setCloudReady]=useState(false);
 const [cloudLoadError,setCloudLoadError]=useState(false);
 const [cloudErrorDetail,setCloudErrorDetail]=useState('');
 const [serverUrl,setServerUrl]=useState(readServerUrl);
 const [serverStatus,setServerStatus]=useState('idle');
 const [serverInfo,setServerInfo]=useState('');
 const [serverBusy,setServerBusy]=useState(false);
 const [authMode,setAuthMode]=useState('signin');
 const [authEmail,setAuthEmail]=useState('');
 const [authPassword,setAuthPassword]=useState('');
 const [authError,setAuthError]=useState('');
 const [authBusy,setAuthBusy]=useState(false);
 const [authOtpPending,setAuthOtpPending]=useState(false);
 const [authOtp,setAuthOtp]=useState('');
 const [resetMode,setResetMode]=useState(false);
 const [resetEmailSent,setResetEmailSent]=useState(false);
 const [passwordRecovery,setPasswordRecovery]=useState(false);
 const [newPassword,setNewPassword]=useState('');
 const [confirmNewPassword,setConfirmNewPassword]=useState('');
 const [resetBusy,setResetBusy]=useState(false);
 const [showFiles,setShowFiles]=useState(false);
 const [mobileSelectedFileId,setMobileSelectedFileId]=useState(null);
 const [selectedFileIds,setSelectedFileIds]=useState([]);
 const [mobileClipboard,setMobileClipboard]=useState([]);
 const [showMobileMenu,setShowMobileMenu]=useState(false);
 const uploadInputRef=useRef(null);
 const ar=lang==='ar',t=(a,b)=>ar?a:b;
 useEffect(()=>{
   if(!supabase){setAuthReady(true);setCloudReady(true);return;}
   let alive=true;
   let loadedUserId=null;
   const loadWorkspace=async(current)=>{
     if(!current){setCloudReady(true);return;}
     if(loadedUserId===current.id)return;
     loadedUserId=current.id;
     setCloudReady(false);
     setCloudLoadError(false);
     setCloudErrorDetail('');
     try{
       const {data:row,error}=await supabase.from('nexora_workspaces').select('workspace').eq('user_id',current.id).maybeSingle();
       if(error)throw error;
       if(!alive)return;
       const accountCache=readWorkspace(workspaceStorageKey(current.id));
       const legacyCache=readWorkspace();
       if(row?.workspace){
         const w=row.workspace;
         const cachedFiles=Array.isArray(accountCache.files)?accountCache.files:[];
         const cloudFiles=Array.isArray(w.files)?w.files:[];
         // Prefer the newest complete workspace snapshot so a recent local edit
         // is not overwritten by an older cloud copy after a quick refresh.
         const useCache=Number(accountCache.savedAt||0)>=Number(w.savedAt||0);
         const chosenFiles=useCache&&cachedFiles.length?cachedFiles:cloudFiles.length?cloudFiles:cachedFiles;
         const cachedFolders=Array.isArray(accountCache.folders)?accountCache.folders:[];
         const cloudFolders=Array.isArray(w.folders)?w.folders:[];
         const chosenFolders=useCache&&cachedFolders.length?cachedFolders:cloudFolders.length?cloudFolders:cachedFolders;
         setFiles(chosenFiles);
         setFolders(chosenFolders);
         const wantedActive=w.activeId;
         setActiveId(chosenFiles.some(file=>file.id===wantedActive)?wantedActive:(chosenFiles[0]?.id??null));
         if(Array.isArray(w.messages))setMessages(w.messages);
         if(w.lang)setLang(w.lang);
         if(w.theme)setTheme(w.theme);
         if(w.fontSize)setFontSize(w.fontSize);
         if(typeof w.wordWrap==='boolean')setWordWrap(w.wordWrap);
       }else{
         const seed=Array.isArray(accountCache.files)&&accountCache.files.length?accountCache:legacyCache;
         setFiles(Array.isArray(seed.files)?seed.files:starterFiles);
         setFolders(Array.isArray(seed.folders)?seed.folders:[]);
         setActiveId(seed.activeId ?? seed.files?.[0]?.id ?? (seed.files===undefined?'welcome-readme':null));
         if(Array.isArray(seed.messages))setMessages(seed.messages);
         if(seed.lang)setLang(seed.lang);
         if(seed.theme)setTheme(seed.theme);
         if(seed.fontSize)setFontSize(seed.fontSize);
         if(typeof seed.wordWrap==='boolean')setWordWrap(seed.wordWrap);
       }
     }catch(err){console.error('Workspace load failed:',err);if(alive){setCloudLoadError(true);setCloudErrorDetail(err?.message||String(err));setSaveState('error');}}
     finally{if(alive)setCloudReady(true);}
   };
   const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
     const current=session?.user||null;
     setUser(current);
     if(event==='PASSWORD_RECOVERY'){
       setPasswordRecovery(true);
       setResetMode(false);
       setResetEmailSent(false);
       setNewPassword('');
       setConfirmNewPassword('');
     }
     if(current){
       if(loadedUserId!==current.id)setCloudReady(false);
       queueMicrotask(()=>{if(alive)loadWorkspace(current);});
     }else{
       loadedUserId=null;
       setCloudLoadError(false);
       setCloudReady(true);
     }
     // Any auth event (including INITIAL_SESSION) completes the initial auth check.
     // Supabase restores the persisted session automatically on page reload.
     setAuthReady(true);
   });
   supabase.auth.getSession().then(async({data,error})=>{
     if(!alive)return;
     if(error)console.error('Session check failed:',error);
     const current=data?.session?.user||null;
     setUser(current);
     if(current)await loadWorkspace(current);
     else setCloudReady(true);
     if(alive)setAuthReady(true);
   }).catch(err=>{
     console.error('Session check failed:',err);
     if(alive){setUser(null);setCloudReady(true);setAuthReady(true);}
   });
   return ()=>{alive=false;subscription.unsubscribe();};
 },[]);
 useEffect(()=>{try{localStorage.setItem(SERVER_STORAGE_KEY,serverUrl.trim());}catch{}},[serverUrl]);
 const workspaceSnapshot={files,folders,activeId,messages,lang,theme,fontSize,wordWrap,savedAt:Date.now()};
 workspaceSnapshotRef.current=workspaceSnapshot;
 persistenceContextRef.current={user,cloudReady,cloudLoadError,cloudErrorDetail};
 useEffect(()=>{
   const persistLocal=()=>{
     const context=persistenceContextRef.current;
     if(context.user&&!context.cloudReady)return;
     try{
       if(workspaceSnapshotRef.current){
         localStorage.setItem(workspaceStorageKey(context.user?.id),JSON.stringify(workspaceSnapshotRef.current));
       }
     }catch{}
   };
   const onVisibilityChange=()=>{if(document.visibilityState==='hidden')persistLocal();};
   window.addEventListener('pagehide',persistLocal);
   document.addEventListener('visibilitychange',onVisibilityChange);
   return ()=>{
     window.removeEventListener('pagehide',persistLocal);
     document.removeEventListener('visibilitychange',onVisibilityChange);
   };
 },[]);
 useEffect(()=>{
   const workspace=workspaceSnapshotRef.current;
   if(!workspace)return;
   if(user&&!cloudReady)return;

   // Invalidate older debounced writes whenever a newer workspace snapshot exists.
   const revision=++saveRevisionRef.current;
   try{
     localStorage.setItem(workspaceStorageKey(user?.id),JSON.stringify(workspace));
   }catch{
     setSaveState('error');
     return;
   }

   if(user&&supabase){
     if(cloudLoadError){setSaveState('error');return;}
     setSaveState('syncing');
     const savingUserId=user.id;
     const timer=window.setTimeout(()=>{
       const task=cloudSaveQueueRef.current.catch(()=>{}).then(async()=>{
         if(revision!==saveRevisionRef.current)return;
         const {error}=await supabase.from('nexora_workspaces').upsert({
           user_id:savingUserId,
           workspace,
           updated_at:new Date().toISOString()
         },{onConflict:'user_id'});
         if(error)throw error;
       });
       cloudSaveQueueRef.current=task;
       task.then(()=>{
         if(revision===saveRevisionRef.current){setCloudErrorDetail('');setSaveState('saved');}
       }).catch(error=>{
         console.error('Cloud workspace autosave failed:',error);
         if(revision===saveRevisionRef.current){setCloudErrorDetail(error?.message||String(error));setSaveState('error');}
       });
     },200);
     return ()=>window.clearTimeout(timer);
   }
   setSaveState('saved');
 },[files,folders,activeId,messages,lang,theme,fontSize,wordWrap,user,cloudReady,cloudLoadError]);
 async function authSubmit(e){
  e.preventDefault();
  if(!supabase){setAuthError('إعدادات Supabase غير مكتملة. راجع متغيرات Cloudflare ثم أعد النشر.');return;}
  setAuthBusy(true);setAuthError('');
  try {
   if(authMode==='signup'){
    const result=await supabase.auth.signUp({
      email: authEmail.trim().toLowerCase(),
      password: authPassword,
      options: { emailRedirectTo: 'https://nexora-102.pages.dev/' }
    });
    if(result.error) throw result.error;
    if(Array.isArray(result.data?.user?.identities) && result.data.user.identities.length===0){
      setAuthMode('signin');
      throw new Error('هذا الحساب موجود بالفعل. سجّل الدخول، وإذا لم يكن البريد مؤكداً فأعد إرسال رسالة التأكيد.');
    }
    if(result.data?.session){
      await supabase.auth.signOut();
      throw new Error('تأكيد البريد غير مفعّل في Supabase. فعّل Confirm email أولاً ثم حاول مجدداً.');
    }
    setAuthOtpPending(true);
    setAuthOtp('');
    setAuthError('أرسلنا رسالة تأكيد إلى بريدك. إذا وصلتك رسالة برقم، أدخله هنا؛ وإذا وصلتك رسالة برابط، افتح رابط التأكيد لإكمال التسجيل.');
   } else {
    const result=await supabase.auth.signInWithPassword({
      email: authEmail.trim().toLowerCase(),
      password: authPassword
    });
    if(result.error) throw result.error;
   }
  } catch(err){
    const m=err?.message||'';
    setAuthError(/invalid email/i.test(m)?'البريد الإلكتروني غير مقبول. تأكد من كتابته بشكل صحيح.':/user already registered/i.test(m)?'هذا البريد مسجل مسبقاً؛ اختر تسجيل الدخول.':/email not confirmed/i.test(m)?'يجب تأكيد بريدك الإلكتروني أولاً. ارجع إلى إنشاء الحساب أو اطلب رمز تحقق جديداً.':/invalid login credentials|user not found/i.test(m)?'البريد أو كلمة المرور غير صحيحة. إن لم يكن لديك حساب، اختر «إنشاء حساب»، أو استخدم «إعادة كلمة المرور».':/email provider is disabled/i.test(m)?'تسجيل البريد الإلكتروني معطّل في Supabase.':/rate limit/i.test(m)?'طلبات كثيرة. انتظر قليلاً ثم حاول مرة أخرى.':/password should be at least/i.test(m)?'كلمة المرور قصيرة؛ استخدم 6 أحرف أو أكثر.':m);
  } finally {setAuthBusy(false);}
 }
 async function verifySignupOtp(e){
  e.preventDefault();
  if(!supabase)return;
  const token=authOtp.trim();
  if(token.length!==6 || [...token].some(ch=>ch<'0'||ch>'9')){setAuthError('أدخل رمز التحقق المكوّن من 6 أرقام.');return;}
  setAuthBusy(true);setAuthError('');
  try{
    const {error}=await supabase.auth.verifyOtp({
      email:authEmail.trim().toLowerCase(),
      token,
      type:'email'
    });
    if(error)throw error;
    setAuthOtpPending(false);
    setAuthOtp('');
    setAuthError('');
  }catch(err){
    setAuthError(/expired|invalid/i.test(err?.message||'')?'رمز التحقق غير صحيح أو انتهت صلاحيته. اطلب رمزاً جديداً.':err?.message||'تعذر التحقق من الرمز.');
  }finally{setAuthBusy(false);}
 }
 async function resendSignupOtp(){
  if(!supabase)return;
  setAuthBusy(true);setAuthError('');
  try{
    const {error}=await supabase.auth.resend({
      type:'signup',
      email:authEmail.trim().toLowerCase(),
      options:{emailRedirectTo:'https://nexora-102.pages.dev/'}
    });
    if(error)throw error;
    setAuthError('تمت إعادة إرسال رسالة تأكيد البريد. تحقق من الوارد والرسائل غير المرغوب فيها.');
  }catch(err){setAuthError(err?.message||'تعذر إعادة إرسال الرمز.');}
  finally{setAuthBusy(false);}
 }
 async function requestPasswordReset(){
 const email=authEmail.trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){setAuthError('أدخل بريدك الإلكتروني أولاً.');return;}
 const base=serverUrl.trim().replace(/\/$/,'');
 if(!/^https?:\/\//i.test(base)){setAuthError('رابط خادم Shadow Code غير مضبوط.');return;}
 setResetBusy(true);setAuthError('');setResetEmailSent(false);
 try{
  const response=await fetch(base+'/api/shadow/password-reset',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||'تعذر إرسال طلب الاستعادة.');
  setResetEmailSent(true);
  setAuthError(data.message||'إذا كان البريد مسجلاً، سيرسل لك بوت Shadow Code رسالة خاصة على Discord فيها زر إعادة تعيين كلمة المرور.');
 }catch(err){setAuthError(err.message==='Failed to fetch'?'تعذر الاتصال بخادم Shadow Code. تحقق من رابط الخادم.':err?.message||'تعذر إرسال طلب الاستعادة.');}
 finally{setResetBusy(false);}
}
async function completePasswordReset(e){
 e.preventDefault();
 if(!supabase)return;
 if(newPassword.length<8){setAuthError('اجعل كلمة المرور الجديدة 8 أحرف على الأقل.');return;}
 if(newPassword!==confirmNewPassword){setAuthError('كلمتا المرور غير متطابقتين.');return;}
 setResetBusy(true);setAuthError('');
 try{
  const {error}=await supabase.auth.updateUser({password:newPassword});
  if(error)throw error;
  setPasswordRecovery(false);setNewPassword('');setConfirmNewPassword('');setAuthError('');
  notify('تم تغيير كلمة المرور بنجاح.');
 }catch(err){setAuthError(/password/i.test(err?.message||'')?'تعذر قبول كلمة المرور. استخدم كلمة مرور أقوى.':err?.message||'انتهت صلاحية رابط الاستعادة. اطلب رسالة جديدة.');}
 finally{setResetBusy(false);}
}
async function signOut(){if(supabase)await supabase.auth.signOut();setUser(null);setCloudReady(true);}
 const active=files.find(f=>f.id===activeId)||null;
 const folderVisible=folder=>folder.split('/').slice(0,-1).every((_,i)=>expandedFolders.includes(folder.split('/').slice(0,i+1).join('/')));
 const fileVisible=file=>file.name.split('/').slice(0,-1).every((_,i)=>expandedFolders.includes(file.name.split('/').slice(0,i+1).join('/')));
 function toggleFolder(folder){setExpandedFolders(v=>v.includes(folder)?v.filter(x=>x!==folder):[...v,folder]);}
 function renameItem(){const next=renameValue.trim();if(!renameTarget||!next||next.includes('/'))return;const old=renameTarget.path;const target=(old.includes('/')?old.slice(0,old.lastIndexOf('/')+1):'')+next;if(files.some(f=>f.name===target)||folders.includes(target)){notify(t('يوجد عنصر بهذا الاسم','An item with this name already exists'));return;}if(renameTarget.type==='file')setFiles(v=>v.map(f=>f.id===renameTarget.id?{...f,name:target}:f));else{setFolders(v=>v.map(x=>x===old?target:x.startsWith(old+'/')?target+x.slice(old.length):x));setFiles(v=>v.map(f=>f.name.startsWith(old+'/')?{...f,name:target+f.name.slice(old.length)}:f));setExpandedFolders(v=>v.map(x=>x===old?target:x.startsWith(old+'/')?target+x.slice(old.length):x));}setRenameTarget(null);setFileMenu(null);}
 function deleteTree(type,path,id){if(type==='file'){setFiles(v=>v.filter(f=>f.id!==id));if(activeId===id)setActiveId(null);}else{setFolders(v=>v.filter(x=>x!==path&&!x.startsWith(path+'/')));setFiles(v=>v.filter(f=>!f.name.startsWith(path+'/')));setExpandedFolders(v=>v.filter(x=>x!==path&&!x.startsWith(path+'/')));if(active?.name.startsWith(path+'/'))setActiveId(null);}setFileMenu(null);notify(t('تم الحذف','Deleted'));}
 const lineCount=active ? Math.max(1,active.content.split('\n').length) : 0;
 function notify(msg){setNotice(msg);window.setTimeout(()=>setNotice(''),2600)}
 async function checkServer(){
   const base=serverUrl.trim().replace(/\/$/,'');
   if(!/^https?:\/\//i.test(base)){setServerStatus('offline');setServerInfo('أدخل رابطاً يبدأ بـ http:// أو https://');return;}
   setServerBusy(true);setServerStatus('checking');setServerInfo('جارٍ الاتصال بالخادم...');
   const controller=new AbortController();const timeout=window.setTimeout(()=>controller.abort(),7000);
   try{
     const response=await fetch(base+'/api/health',{method:'GET',cache:'no-store',signal:controller.signal});
     const data=await response.json().catch(()=>({}));
     if(!response.ok||data.online!==true)throw new Error(data.error||'استجابة الخادم غير صحيحة');
     setServerStatus('online');setServerInfo('متصل — '+(data.name||'SHADOW CODE SERVER'));
   }catch(err){
     setServerStatus('offline');setServerInfo(err.name==='AbortError'?'انتهت مهلة الاتصال. تأكد أن الخادم يعمل.':(err.message==='Failed to fetch'?'تعذر الوصول. شغّل الخادم وتحقق من CORS والرابط.':err.message||'تعذر الاتصال بالخادم.'));
   }finally{window.clearTimeout(timeout);setServerBusy(false);}
 }
 function createFile(e){
   e?.preventDefault();
   const rawName=newName.trim().replace(/^\/+|\/+$/g,'');
   if(!rawName || rawName.endsWith('/')) return;
   const name=[newFileFolder,rawName].filter(Boolean).join('/');
   if(files.some(f=>f.name===name)||folders.includes(name)){notify(t('يوجد ملف أو مجلد بهذا الاسم','A file or folder with this name already exists'));return;}
   const item={id:Date.now()+Math.random(),name,content:''};
   setFiles(v=>[...v,item]);setActiveId(item.id);setExpandedFolders(v=>[...new Set([...v,...newFileFolder.split('/').slice(0,-1).map((_,i)=>newFileFolder.split('/').slice(0,i+1).join('/'))])]);setNewName('');setNewFileFolder('');setShowNew(false);setShowFiles(false);
 }
 function bytesToBase64(buffer){
   const bytes=new Uint8Array(buffer);let binary='';
   for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
   return btoa(binary);
 }
 async function importFiles(event){
   const picked=Array.from(event.target.files||[]);
   if(!picked.length)return;
   try{
     const imported=await Promise.all(picked.map(async file=>{
       const buffer=await file.arrayBuffer(),bytes=new Uint8Array(buffer);
       let content='',isBinary=false;
       try{content=new TextDecoder('utf-8',{fatal:true}).decode(buffer);if(bytes.includes(0))isBinary=true;}
       catch{isBinary=true;}
       if(file.type.startsWith('image/')||file.type.startsWith('audio/')||file.type.startsWith('video/')||file.type==='application/pdf'||file.type.includes('zip')||file.type.includes('font'))isBinary=true;
       const name=(file.webkitRelativePath||file.name).split('/').filter(Boolean).join('/');
       return {id:Date.now()+Math.random(),name,content:isBinary?'':content,isBinary,binaryBase64:isBinary?bytesToBase64(buffer):undefined,mimeType:file.type||'application/octet-stream',sizeBytes:file.size};
     }));
     const existing=new Set(files.map(file=>file.name));
     const fresh=imported.map(file=>{
       if(!existing.has(file.name)){existing.add(file.name);return file;}
       const slash=file.name.lastIndexOf('/'),dir=file.name.slice(0,slash+1),base=file.name.slice(slash+1),dot=base.lastIndexOf('.'),stem=dot>0?base.slice(0,dot):base,ext=dot>0?base.slice(dot):'';
       let n=1,name;do{name=dir+stem+' - نسخة'+(n>1?' '+n:'')+ext;n++;}while(existing.has(name));
       existing.add(name);return {...file,name};
     });
     setFiles(v=>[...v,...fresh]);setActiveId(fresh[0].id);setPage('editor');setShowFiles(false);
     notify(t('تم رفع '+fresh.length+' ملف بكامل محتواه إلى المشروع','Imported '+fresh.length+' complete files into project'));
   }catch(err){console.error('File import failed:',err);notify(t('تعذر رفع أحد الملفات','Could not import one of the files'));}
   finally{event.target.value='';}
 }
  function toggleMobileFile(id){
   if(selectedFileIds.includes(id)){
     setActiveId(id);setPage('editor');setMobileSelectedFileId(null);setSelectedFileIds([]);
   }else{
     setSelectedFileIds(v=>[...v,id]);setMobileSelectedFileId(id);
   }
 }
 function selectAllMobileFiles(){setSelectedFileIds(files.map(file=>file.id));setMobileSelectedFileId(null);}
 function deleteSelectedMobileFiles(){
   if(!selectedFileIds.length)return;
   setFiles(v=>v.filter(file=>!selectedFileIds.includes(file.id)));
   if(selectedFileIds.includes(activeId))setActiveId(null);
   setSelectedFileIds([]);setMobileSelectedFileId(null);
   notify(t('تم حذف الملفات المحددة','Selected files deleted'));
 }
 async function copySelectedMobileFiles(){
   const chosen=files.filter(file=>selectedFileIds.includes(file.id));
   if(!chosen.length)return;
   setMobileClipboard(chosen.map(({name,content})=>({name,content})));
   try{await navigator.clipboard.writeText(chosen.map(file=>'// '+file.name+'\n'+file.content).join('\n\n'));}catch{}
   notify(t('تم نسخ الملفات','Files copied'));
 }
 async function pasteEditorText(){
   try{
     const text=await navigator.clipboard.readText();if(!text)return;
     const mobile=window.matchMedia('(max-width:700px)').matches?mobileEditorRef.current:null;
     if(mobile){
       const start=mobile.selectionStart??mobile.value.length,end=mobile.selectionEnd??start;
       const next=mobile.value.slice(0,start)+text+mobile.value.slice(end),cursor=start+text.length;
       updateCode(next);
       requestAnimationFrame(()=>{mobile.focus();mobile.setSelectionRange(cursor,cursor);});
     }else{
       const editor=editorRef.current,selection=editor?.getSelection();
       if(editor&&selection)editor.executeEdits('paste',[{range:selection,text,forceMoveMarkers:true}]);
     }
     setEditorMenu(null);
   }catch{notify(t('تعذر اللصق. تحقق من صلاحية الحافظة','Paste unavailable. Check clipboard permission'));}
 }
 async function copyEditorText(){
   let text='';
   const mobile=window.matchMedia('(max-width:700px)').matches?mobileEditorRef.current:null;
   if(mobile){text=mobile.value.slice(mobile.selectionStart,mobile.selectionEnd);}
   else{const editor=editorRef.current,selection=editor?.getSelection();text=selection&&editor.getModel()?.getValueInRange(selection);}
   if(!text)return;
   try{await navigator.clipboard.writeText(text);notify(t('تم النسخ','Copied'));}catch{notify(t('تعذر النسخ','Copy unavailable'));}
   setEditorMenu(null);
 }
 function selectAllEditorText(){
   const mobile=window.matchMedia('(max-width:700px)').matches?mobileEditorRef.current:null;
   if(mobile){mobile.focus();mobile.select();return;}
   const editor=editorRef.current,model=editor?.getModel();
   if(model){const last=model.getLineCount();editor.focus();editor.setSelection({startLineNumber:1,startColumn:1,endLineNumber:last,endColumn:model.getLineMaxColumn(last)});editor.revealLine(1);}
 }
 function pasteMobileFiles(){
   if(!mobileClipboard.length)return;
   const existing=new Set(files.map(file=>file.name));
   const pasted=mobileClipboard.map(file=>{
     const dot=file.name.lastIndexOf('.'),base=dot>0?file.name.slice(0,dot):file.name,ext=dot>0?file.name.slice(dot):'';
     let name=file.name,n=1;
     while(existing.has(name)){n++;name=`${base} - نسخة${n>2?' '+(n-1):''}${ext}`;}
     existing.add(name);return {id:Date.now()+Math.random(),name,content:file.content};
   });
   setFiles(v=>[...v,...pasted]);setActiveId(pasted[0].id);setSelectedFileIds([]);setShowFiles(false);
   notify(t('تم لصق '+pasted.length+' ملف','Pasted '+pasted.length+' files'));
 }
 function createFolder(e){
   e?.preventDefault();
   const name=newName.trim().replace(/^\/+|\/+$/g,'');
   if(!name || name.split('/').some(part=>!part || part==='.' || part==='..'))return;
   if(folders.includes(name) || files.some(f=>f.name===name)){notify(t('يوجد مجلد أو ملف بهذا الاسم','A folder or file with this name already exists'));return;}
   const parts=name.split('/');
   const paths=parts.map((_,i)=>parts.slice(0,i+1).join('/'));
   setFolders(v=>[...new Set([...v,...paths])]);setExpandedFolders(v=>[...new Set([...v,...paths.slice(0,-1)])]);setNewName('');setShowNew(false);setShowFiles(false);
 }
 function syncRuntimeWorkspace(runtimeFiles,runtimeFolders){
    setFiles(current=>{
      const runtimeByName=new Map(runtimeFiles.map(file=>[file.name,file]));
      const merged=current.map(existing=>{
        const runtimeFile=runtimeByName.get(existing.name);
        if(!runtimeFile || runtimeFile.content===existing.content)return existing;
        return {...existing,content:runtimeFile.content};
      });
      const existingNames=new Set(current.map(file=>file.name));
      for(const runtimeFile of runtimeFiles){
        if(!existingNames.has(runtimeFile.name))merged.push(runtimeFile);
      }
      const unchanged=current.length===merged.length&&current.every((file,index)=>
        file.id===merged[index].id&&file.name===merged[index].name&&file.content===merged[index].content
      );
      return unchanged?current:merged;
    });
    setFolders(current=>{
      const next=[...new Set([...current,...runtimeFolders])].sort();
      const previous=[...current].sort();
      return previous.length===next.length&&previous.every((folder,index)=>folder===next[index])?current:next;
    });
  }
  useEffect(()=>{
    if(files.length&&!files.some(file=>file.id===activeId))setActiveId(files[0].id);
    else if(!files.length&&activeId!==null)setActiveId(null);
  },[files,activeId]);
  function addTerminal(){const id='terminal-'+Date.now();setTerminals(v=>[...v,{id,name:'Terminal '+(v.length+1)}]);setActiveTerminal(id);}
 function removeTerminal(id){if(terminals.length===1){notify(t('يجب إبقاء نافذة Terminal واحدة على الأقل','Keep at least one terminal'));return;}setTerminals(v=>v.filter(x=>x.id!==id));if(activeTerminal===id)setActiveTerminal(terminals.find(x=>x.id!==id)?.id||'terminal-1');}
  function updateCode(value){
    const nextFiles=files.map(file=>file.id===activeId?{...file,content:value,updatedAt:Date.now()}:file);
    const snapshot={...(workspaceSnapshotRef.current||{}),files:nextFiles,savedAt:Date.now()};
    workspaceSnapshotRef.current=snapshot;
    try{localStorage.setItem(workspaceStorageKey(persistenceContextRef.current.user?.id),JSON.stringify(snapshot));}
    catch{setSaveState('error');}
    setFiles(nextFiles);

  }
 function download(){
   if(!active)return;
   const bytes=active.isBinary?Uint8Array.from(atob(active.binaryBase64||''),char=>char.charCodeAt(0)):null;
   const blob=active.isBinary?new Blob([bytes],{type:active.mimeType||'application/octet-stream'}):new Blob([active.content||''],{type:active.mimeType||'text/plain;charset=utf-8'});
   const url=URL.createObjectURL(blob),a=document.createElement('a');
   a.href=url;a.download=active.name.split('/').pop();a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
   notify(t('تم تنزيل '+active.name,'Downloaded '+active.name));
 }
 async function saveWorkspaceNow(){
   const context=persistenceContextRef.current;
   const current=workspaceSnapshotRef.current;
   if(!current)return;
   const workspace={
     ...current,
     files:current.files.map(file=>({...file})),
     folders:[...current.folders],
     messages:[...current.messages]
   };
   const revision=++saveRevisionRef.current;
   try{
     // Persist on this device immediately, then queue the matching cloud snapshot.
     localStorage.setItem(workspaceStorageKey(context.user?.id),JSON.stringify(workspace));
     if(context.user&&supabase){
       if(!context.cloudReady||context.cloudLoadError){
         throw new Error(context.cloudErrorDetail || (!context.cloudReady ? 'لا يزال تحميل مساحة العمل جارياً.' : 'تعذر تحميل مساحة العمل من Supabase.'));
       }
       setSaveState('syncing');
       const task=cloudSaveQueueRef.current.catch(()=>{}).then(async()=>{
         if(revision!==saveRevisionRef.current)return;
         const {error}=await supabase.from('nexora_workspaces').upsert({
           user_id:context.user.id,
           workspace,
           updated_at:new Date().toISOString()
         },{onConflict:'user_id'});
         if(error)throw error;
       });
       cloudSaveQueueRef.current=task;
       await task;
       setCloudErrorDetail('');
     }
     if(revision===saveRevisionRef.current){
       setSaveState('saved');
       setNotice(t('تم حفظ مساحة العمل','Workspace saved'));
       window.setTimeout(()=>setNotice(''),2600);
     }
   }catch(error){
     console.error('Manual workspace save failed:',error);
     if(revision===saveRevisionRef.current){
       setSaveState('error');
       const reason=(error?.message||String(error)).slice(0,220);
       setCloudErrorDetail(reason);
       setNotice(t('تعذر الحفظ السحابي: '+reason,'Cloud save failed: '+reason));
       window.setTimeout(()=>setNotice(''),6500);
     }
   }
 }
 useEffect(()=>{
   const handleShortcut=(event)=>{
     const modifier=event.ctrlKey||event.metaKey;
     if(!modifier||event.altKey)return;
     const key=event.key.toLowerCase();
     const target=event.target;
     const isEditor=Boolean(target?.closest?.('.monaco-editor'));
     const isTypingField=!isEditor&&Boolean(target?.closest?.('input, textarea, select, [contenteditable="true"]'));
     if(key==='s'){
       event.preventDefault();
       if(event.shiftKey)download();else saveWorkspaceNow();
       return;
     }
     if(key==='a'&&isEditor){
       event.preventDefault();
       editorRef.current?.getAction('editor.action.selectAll')?.run();
       return;
     }
     if(isTypingField)return;
     if(key==='f'&&event.shiftKey){event.preventDefault();setShowGlobalSearch(true);setGlobalSearchQuery('');return;}
     if(key==='f'){event.preventDefault();editorRef.current?.getAction('actions.find')?.run();return;}
     if(key==='h'){event.preventDefault();editorRef.current?.getAction('editor.action.startFindReplaceAction')?.run();return;}
     if(key==='p'&&event.shiftKey){event.preventDefault();setShowCommandPalette(true);setCommandQuery('');return;}
     if(key==='p'){event.preventDefault();setShowQuickOpen(true);setQuickOpenQuery('');return;}
     if(key==='n'&&!event.shiftKey){event.preventDefault();setNewName('');setShowNew(true);return;}
   };
   const handleEscape=(event)=>{
     if(event.key!=='Escape')return;
     setShowQuickOpen(false);setShowGlobalSearch(false);setShowCommandPalette(false);
   };
   window.addEventListener('keydown',handleShortcut);
   window.addEventListener('keydown',handleEscape);
   return ()=>{
     window.removeEventListener('keydown',handleShortcut);
     window.removeEventListener('keydown',handleEscape);
   };
 },[active,files,folders,user,cloudLoadError,lang]);
 async function ask(e){
   e.preventDefault();const q=question.trim();if(!q || aiLoading)return;
   const id=Date.now();
   setMessages(v=>[...v,{id,q,a:t('جارٍ التفكير...','Thinking...')}]);setQuestion('');setAiLoading(true);
   try{
     const configuredBase=(import.meta.env.VITE_API_URL||'https://nexora-web-production-488940f7.up.railway.app').trim().replace(/\/$/,'');
     const apiBase=configuredBase.endsWith('/api') ? configuredBase : configuredBase ? configuredBase+'/api' : '/api';
     const {data:{session}}=await supabase.auth.getSession();
     if(!session?.access_token)throw new Error('انتهت جلسة الدخول. سجّل الدخول من جديد.');
     const response=await fetch(apiBase+'/chat',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+session.access_token},body:JSON.stringify({message:q,code:active?.content||'',filename:active?.name||'',files})});
     const data=await response.json();
     if(!response.ok)throw new Error(data.error||'تعذر الاتصال بالخادم');
     if(Array.isArray(data.files)){setFiles(data.files);if(data.files.length && !data.files.some(f=>f.id===activeId))setActiveId(data.files[0].id);}
     setMessages(v=>v.map(m=>m.id===id?{...m,a:data.answer}:m));
   }catch(err){
     setMessages(v=>v.map(m=>m.id===id?{...m,a:t('تعذر الحصول على رد: ','Could not get a reply: ')+(err.message||'Network error')}:m));
   }finally{setAiLoading(false)}
 }

 useEffect(()=>{
  if(turnstileVerified)return;
  if(!turnstileSiteKey){setTurnstileError('مفتاح التحقق غير موجود. أضف VITE_TURNSTILE_SITE_KEY في Cloudflare Pages ثم أعد النشر.');return;}
  let cancelled=false,widgetId=null;
  const renderWidget=()=>{
   if(cancelled||!window.turnstile||!document.getElementById('shadow-turnstile-widget'))return;
   try{
    widgetId=window.turnstile.render('#shadow-turnstile-widget',{
     sitekey:turnstileSiteKey,
     theme:'dark',
     callback:async(token)=>{
      try{
        const configuredBase=(import.meta.env.VITE_API_URL||'https://nexora-web-production-488940f7.up.railway.app').trim().replace(/\/$/,'');
       const apiBase=configuredBase.endsWith('/api')?configuredBase:configuredBase?configuredBase+'/api':'/api';
       const response=await fetch(apiBase+'/turnstile/verify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token})});
       const data=await response.json().catch(()=>({}));
       if(!response.ok||!data.ok)throw new Error(data.error||'تعذر تأكيد التحقق.');
       sessionStorage.setItem('shadow.turnstile.until',String(Date.now()+60*60*1000));
       setTurnstileError('');
       setTurnstileVerified(true);
      }catch(error){setTurnstileError(error.message||'تعذر تأكيد التحقق. أعد المحاولة.');try{window.turnstile.reset(widgetId);}catch{}}
     },
     'expired-callback':()=>setTurnstileError('انتهت صلاحية التحقق. أكمل التحقق مرة أخرى.'),
     'error-callback':()=>setTurnstileError('حدث خطأ في التحقق. أعد تحميل الصفحة وحاول مرة أخرى.')
    });
   }catch(error){setTurnstileError('تعذر تحميل مربع التحقق. أعد تحميل الصفحة.');}
  };
  if(window.turnstile){renderWidget();}
  else{
   let script=document.querySelector('script[data-shadow-turnstile]');
   if(!script){
    script=document.createElement('script');
    script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async=true;script.defer=true;script.dataset.shadowTurnstile='true';
    document.head.appendChild(script);
   }
   script.addEventListener('load',renderWidget);
   script.addEventListener('error',()=>setTurnstileError('تعذر تحميل خدمة التحقق. تحقق من اتصال الإنترنت.'));
  }
  return ()=>{cancelled=true;if(widgetId!==null&&window.turnstile){try{window.turnstile.remove(widgetId);}catch{}}};
 },[turnstileVerified,turnstileSiteKey]);
 return <div className={'app '+(theme==='light'?'light-theme':'')} dir={ar?'rtl':'ltr'}>

  {!turnstileVerified&&<div style={{position:'fixed',inset:0,zIndex:99999,display:'grid',placeItems:'center',padding:20,background:'#080b12',color:'#fff',fontFamily:'inherit'}}>
   <div style={{width:'min(100%,390px)',padding:28,border:'1px solid #293244',borderRadius:18,background:'#111722',textAlign:'center',boxShadow:'0 24px 80px #0008'}}>
    <div style={{fontSize:22,fontWeight:800,letterSpacing:2,marginBottom:10}}>SHADOW CODE</div>
    <h2 style={{fontSize:19,margin:'0 0 9px'}}>التحقق الأمني</h2>
    <p style={{color:'#aab4c5',fontSize:14,lineHeight:1.8,margin:'0 0 20px'}}>أكمل التحقق للمتابعة إلى الموقع. لن نطلبه منك مرة أخرى لمدة ساعة بعد نجاحه.</p>
    <div id="shadow-turnstile-widget" style={{display:'flex',justifyContent:'center',minHeight:66}}/>
    {turnstileError&&<p style={{color:'#ff8585',fontSize:12,lineHeight:1.7,marginTop:14}}>{turnstileError}</p>}
   </div>
  </div>}

  <header>
   <div className="brand"><span className="logo"><Zap size={20}/></span><div><b>SHADOW CODE</b><small>STUDIO</small></div></div>
   <div className="mobile-bot-toolbar"><b className="mobile-bot-name">{active?.name||t("اختر ملف البوت","Select bot file")}</b><button className="mobile-nav-button" onClick={()=>setPage("files")}>{t("الملفات","Files")}</button><button className="mobile-nav-button" onClick={()=>setPage("dashboard")}>{t("لوحة تحكم","Dashboard")}</button><button className="mobile-settings-button" onClick={()=>setShowMobileMenu(v=>!v)} aria-label={t("الإعدادات","Settings")} title={t("الإعدادات","Settings")}><Menu size={19}/></button><button className="mobile-nav-button" onClick={()=>setPage("editor")}>{t("المحرر","Editor")}</button><button className="mobile-run" onClick={()=>hostedRuntimeRef.current?.run()} disabled={!active?.name} title={t("تشغيل","Run")} aria-label={t("تشغيل","Run")}><Play size={17}/></button><button className="mobile-restart" onClick={()=>hostedRuntimeRef.current?.restart()} disabled={!active?.name} title={t("إعادة تشغيل","Restart")} aria-label={t("إعادة تشغيل","Restart")}><RefreshCw size={16}/></button><button className="mobile-stop" onClick={()=>hostedRuntimeRef.current?.stop()} disabled={!active?.name} title={t("إيقاف","Stop")} aria-label={t("إيقاف","Stop")}><Square size={15}/></button></div>
   <div className="project"><Folder size={15}/>{t('مشروع جديد','New project')}<ChevronDown size={14}/></div>
   <div className="spacer"/>
   <span className="online">● {user?t('حفظ سحابي تلقائي','Cloud auto-save'):t('حفظ تلقائي محلي','Auto-saved locally')}</span>{user&&<button className="ghost" onClick={signOut}>{t('تسجيل الخروج','Sign out')}</button>}
   <button className="ghost" onClick={()=>setPage(page==='settings'?'editor':'settings')}><Settings2 size={16}/><span className="header-label">{t('الإعدادات','Settings')}</span></button>
   <button className="ghost" onClick={()=>setLang(ar?'en':'ar')}><Languages size={16}/>{ar?'EN':'عربي'}</button>
   <button className="ghost" onClick={()=>setShowNew(true)}><FilePlus2 size={16}/><span className="header-label">{t('ملف جديد','New file')}</span></button>
   <button className="run" onClick={()=>hostedRuntimeRef.current?.run()}><Play size={14}/>{t('تشغيل 24/7','Run 24/7')}</button>
   <a className="mobile-server-top" href="https://discord.gg/b5znSqrxKK" target="_blank" rel="noreferrer">{t("رابط سيرفر الدسكورد","Discord server link")}</a>
   
  </header>
  {showQuickOpen&&<div className="shortcut-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setShowQuickOpen(false);}}>
   <section className="shortcut-dialog">
    <div className="shortcut-dialog-heading"><b>فتح ملف سريع · Quick Open</b><kbd>ESC</kbd></div>
    <input autoFocus value={quickOpenQuery} onChange={e=>setQuickOpenQuery(e.target.value)} placeholder="ابحث باسم الملف أو مساره..." />
    <div className="shortcut-results">
     {files.filter(file=>file.name.toLowerCase().includes(quickOpenQuery.trim().toLowerCase())).slice(0,80).map(file=><button key={file.id} onClick={()=>{setActiveId(file.id);setShowQuickOpen(false);setShowFiles(false);}}><FileCode2 size={15}/><span>{file.name}</span><small>{languageFor(file.name)}</small></button>)}
     {!files.some(file=>file.name.toLowerCase().includes(quickOpenQuery.trim().toLowerCase()))&&<p>ما لقيت ملف بهذا الاسم.</p>}
    </div>
    <small className="shortcut-hint">اضغط على الملف لفتحه · Ctrl + P</small>
   </section>
  </div>}
  {showGlobalSearch&&<div className="shortcut-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setShowGlobalSearch(false);}}>
   <section className="shortcut-dialog">
    <div className="shortcut-dialog-heading"><b>بحث في جميع الملفات · Global Search</b><kbd>ESC</kbd></div>
    <input autoFocus value={globalSearchQuery} onChange={e=>setGlobalSearchQuery(e.target.value)} placeholder="اكتب كلمة أو نصاً للبحث في المشروع..." />
    <div className="shortcut-results">
     {globalSearchQuery.trim()?files.flatMap(file=>file.content.split('\n').map((line,index)=>({file,line,index})).filter(item=>item.line.toLowerCase().includes(globalSearchQuery.trim().toLowerCase())).map(item=>({...item,key:file.id+'-'+item.index}))).slice(0,100).map(item=><button key={item.key} onClick={()=>{setActiveId(item.file.id);setShowGlobalSearch(false);setShowFiles(false);}}><Search size={14}/><span><b>{item.file.name}:{item.index+1}</b><small>{item.line.trim().slice(0,150)||'سطر فارغ'}</small></span></button>):<p>اكتب كلمة لعرض نتائج البحث في كل ملفات المشروع.</p>}
    </div>
    <small className="shortcut-hint">Ctrl + Shift + F للبحث في المشروع</small>
   </section>
  </div>}
  {showCommandPalette&&<div className="shortcut-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setShowCommandPalette(false);}}>
   <section className="shortcut-dialog">
    <div className="shortcut-dialog-heading"><b>لوحة الأوامر · Command Palette</b><kbd>ESC</kbd></div>
    <input autoFocus value={commandQuery} onChange={e=>setCommandQuery(e.target.value)} placeholder="ابحث عن أمر..." />
    <div className="shortcut-results">
     {[
      {label:'إنشاء ملف جديد · New File',run:()=>{setNewName('');setShowNew(true);}},
      {label:'إنشاء مجلد جديد · New Folder',run:()=>{setNewName('');setShowFolderModal(true);}},
      {label:'حفظ مساحة العمل · Save',run:saveWorkspaceNow},
      {label:'تشغيل المشروع · Run Project',run:()=>runtimeRef.current?.[activeTerminal]?.run()},
      {label:'تنزيل الملف الحالي · Download File',run:download},
      {label:'فتح Terminal جديد · New Terminal',run:addTerminal},
      {label:'فتح الإعدادات · Settings',run:()=>setPage('settings')}
     ].filter(item=>item.label.toLowerCase().includes(commandQuery.trim().toLowerCase())).map(item=><button key={item.label} onClick={()=>{setShowCommandPalette(false);item.run();}}><Zap size={14}/><span>{item.label}</span></button>)}
    </div>
    <small className="shortcut-hint">Ctrl + Shift + P لفتح لوحة الأوامر</small>
   </section>
  </div>}
  {showMobileMenu&&<div className="mobile-menu-backdrop" onClick={()=>setShowMobileMenu(false)}><nav className="mobile-menu" onClick={e=>e.stopPropagation()}>
   <div className="mobile-menu-heading"><b>{t('القائمة الرئيسية','MAIN MENU')}</b><button onClick={()=>setShowMobileMenu(false)}><X size={17}/></button></div>
   <button onClick={()=>{setNewName('');setShowNew(true);setShowMobileMenu(false)}}><FilePlus2 size={18}/><span>{t('إنشاء ملف','New file')}</span></button>
   <button onClick={()=>{setNewName('');setShowFolderModal(true);setShowMobileMenu(false)}}><FolderOpen size={18}/><span>{t('إنشاء مجلد','New folder')}</span></button>
   <button onClick={()=>{addTerminal();setShowMobileMenu(false)}}><Terminal size={18}/><span>{t('Terminal جديد','New terminal')}</span></button>
   <button onClick={()=>{setPage(page==='settings'?'editor':'settings');setShowMobileMenu(false)}}><Settings2 size={18}/><span>{t('الإعدادات','Settings')}</span></button>
   <button onClick={()=>{setTheme(theme==='dark'?'light':'dark');setShowMobileMenu(false)}}><Zap size={18}/><span>{theme==='dark'?t('تغيير اللون إلى الفاتح','Switch to light theme'):t('تغيير اللون إلى الداكن','Switch to dark theme')}</span></button>
   <button onClick={()=>{saveWorkspaceNow();setShowMobileMenu(false)}}><Save size={18}/><span>{t('حفظ مساحة العمل الآن','Save workspace now')}</span></button>
   <button onClick={()=>{setPage('dashboard');setShowMobileMenu(false)}}><Code2 size={18}/><span>{t('لوحة التحكم','Dashboard')}</span></button>
   <button onClick={()=>{setLang(ar?'en':'ar');setShowMobileMenu(false)}}><Languages size={18}/><span>{ar?'English':'العربية'}</span></button>
   <a className="mobile-server-link" href="https://discord.gg/b5znSqrxKK" target="_blank" rel="noreferrer"><ExternalLink size={18}/><span>{t('سيرفر الدعم','Support server')}</span></a>
   <div className="mobile-menu-status"><span>{user?t('الحساب متصل','Account connected'):t('وضع محلي','Local mode')}</span><span>{theme==='dark'?t('المظهر الداكن','Dark theme'):t('المظهر الفاتح','Light theme')}</span></div>
   {user&&<button className="mobile-menu-logout" onClick={()=>{signOut();setShowMobileMenu(false)}}><X size={18}/><span>{t('تسجيل الخروج','Sign out')}</span></button>}
  </nav></div>}
  <div className="layout">
   <aside className="rail"><FolderOpen/><Braces/><Code2/></aside>
   <aside className="files">
    <div className="section">{t('المستكشف','EXPLORER')}<button className="mobile-files-back" onClick={()=>setPage('editor')}><Code2 size={14}/>{t('العودة للمحرر','Back to editor')}</button><div className="explorer-actions"><button className="small" onClick={()=>{setNewName('');setShowNew(true)}} title={t('ملف جديد','New file')}><FilePlus2 size={14}/></button><button className="small" onClick={()=>uploadInputRef.current?.click()} title={t('رفع ملف','Upload file')}><Upload size={14}/></button><button className="small" onClick={()=>{setNewName('');setShowFolderModal(true)}} title={t('مجلد جديد','New folder')}><FolderOpen size={14}/></button></div></div>
    <b className="workspace">⌄ {t('مساحة العمل','WORKSPACE')}</b>
    <div className="file-list-columns"><span>{t("الاسم","Name")}</span><span>{t("الحجم","Size")}</span><span>{t("التعديل","Modified")}</span></div>
    {[...folders].sort((a,b)=>a.split('/').length-b.split('/').length||a.localeCompare(b)).filter(folderVisible).map(folder=>{const opened=expandedFolders.includes(folder);const label=folder.split('/').pop();return <div className="file-row tree-row" key={'folder-'+folder}><button className="tree-toggle" onClick={()=>toggleFolder(folder)}>{opened?<ChevronDown size={14}/>:<ChevronRight size={14}/>}</button><button className="file folder-entry" onClick={()=>toggleFolder(folder)}><Folder size={15}/><span>{label}</span></button><button className="folder-add" onClick={()=>{setNewName('');setNewFileFolder(folder);setShowNew(true)}}><FilePlus2 size={14}/></button><button className="delete-file" onClick={()=>setFileMenu(fileMenu?.path===folder?null:{type:'folder',path:folder})}><MoreVertical size={15}/></button>{fileMenu?.path===folder&&<div className="tree-menu"><button onClick={()=>{setRenameTarget({type:'folder',path:folder});setRenameValue(label);setFileMenu(null)}}><Pencil size={13}/>{t('تعديل الاسم','Rename')}</button><button onClick={()=>deleteTree('folder',folder)}><Trash2 size={13}/>{t('حذف المجلد','Delete folder')}</button></div>}</div>})}
     {files.length===0 && folders.length===0 ? <div className="empty-files">{t('لا توجد ملفات بعد','No files yet')}<button onClick={()=>setShowNew(true)}><Plus size={13}/>{t('إنشاء ملف','Create file')}</button></div> :
       [...files].sort((a,b)=>a.name.localeCompare(b.name)).filter(fileVisible).map(f=>{const Icon=iconFor(f.name);return <div className="file-row tree-row" key={f.id}><span className="tree-spacer"/><button className={'file '+(activeId===f.id?'chosen':'')} onClick={()=>{setActiveId(f.id);setShowFiles(false);setMobileSelectedFileId(null);setPage("editor")}}><Icon size={15}/><span>{f.name.split('/').pop()}</span></button><span className="file-meta-size">{((f.sizeBytes??new Blob([f.content||'']).size)/1024).toFixed(1)} KB</span><span className="file-meta-date">{f.updatedAt?new Date(f.updatedAt).toLocaleDateString(ar?'ar-SA':'en-US'):'—'}</span><button className="delete-file" onClick={()=>setFileMenu(fileMenu?.id===f.id?null:{type:'file',id:f.id,path:f.name})}><MoreVertical size={15}/></button>{fileMenu?.id===f.id&&<div className="tree-menu"><button onClick={()=>{setRenameTarget({type:'file',id:f.id,path:f.name});setRenameValue(f.name.split('/').pop());setFileMenu(null)}}><Pencil size={13}/>{t('تعديل الاسم','Rename')}</button><button onClick={()=>deleteTree('file',f.name,f.id)}><Trash2 size={13}/>{t('حذف الملف','Delete file')}</button></div>}</div>})}
     <div className="safe">◇ {t('حفظ تلقائي على هذا الجهاز','Auto-save on this device')}</div>
   </aside>
   <main className={page==='settings'?'settings-view':page==='dashboard'?'dashboard-view':page==='files'?'files-view':'editor-view'}>
    <section className="settings-page">
     <div className="settings-heading"><div><span className="settings-kicker">SHADOW CODE STUDIO</span><h2>{t('الإعدادات','Settings')}</h2><p>{t('خصص بيئة البرمجة حسب احتياجك','Customize your coding environment')}</p></div><button className="ghost" onClick={()=>setPage('editor')}><Code2 size={15}/>{t('العودة للمحرر','Back to editor')}</button></div>
     <div className="settings-grid">
      <section className="settings-card"><h3>{t('المظهر','Appearance')}</h3><p>{t('اختر شكل مساحة العمل','Choose your workspace theme')}</p><div className="setting-control"><label>{t('السمة','Theme')}</label><select value={theme} onChange={e=>setTheme(e.target.value)}><option value="dark">{t('داكن','Dark')}</option><option value="light">{t('فاتح','Light')}</option></select></div><div className="setting-control"><label>{t('لغة الواجهة','Interface language')}</label><select value={lang} onChange={e=>setLang(e.target.value)}><option value="ar">العربية</option><option value="en">English</option></select></div></section>
      <section className="settings-card"><h3>{t('المحرر','Editor')}</h3><p>{t('تحكم بطريقة عرض وكتابة الكود','Control how code is displayed and edited')}</p><div className="setting-control"><label>{t('حجم الخط','Font size')} · {fontSize}px</label><input type="range" min="11" max="22" value={fontSize} onChange={e=>setFontSize(Number(e.target.value))}/></div><div className="setting-control"><label>{t('التفاف الأسطر','Word wrap')}</label><input type="checkbox" checked={wordWrap} onChange={e=>setWordWrap(e.target.checked)}/></div></section>
      <section className="settings-card"><h3>{t('استضافة البوتات 24/7','24/7 Bot hosting')}</h3><p>{t('تشغيل البوتات على خوادم Railway بشكل مستقل عن المتصفح.','Run bots on Railway independently of the browser.')}</p><div className="setting-status">{t('تحتاج إعداد Railway API Token مرة واحدة.','Requires one-time Railway API token setup.')}</div></section>
      <section className="settings-card"><h3>{t('الحساب وتسجيل الدخول','Account & sign-in')}</h3><p>{user?.email||user?.user_metadata?.full_name||t('تم تسجيل الدخول','Signed in')}</p><div className="setting-status">{supabase&&user?t('حسابك متصل ويحفظ مساحة العمل سحابيًا','Your account is connected and workspace sync is enabled'):t('لا يوجد حساب مسجل','No account is signed in')}</div>{user&&<button className="run" onClick={signOut} style={{width:'100%',marginTop:14,minHeight:44}}>{t('تسجيل الخروج','Sign out')}</button>}</section>
     </div><div className="settings-note">{t('بعض الخيارات تحفظ داخل جلسة المتصفح فقط في هذه النسخة.','Some preferences are kept only for this browser session in this version.')}</div>
    </section>
    <div className="tab">
     <button className="mobile-files" onClick={()=>setPage('files')} aria-label={t('قائمة الملفات','File list')} aria-expanded={showFiles}><Menu size={17}/><span>{t('الملفات','Files')}</span></button>
     {active ? <><FileCode2 size={15}/><button className="small" title={t("رفع ملفات","Upload files")} onClick={()=>uploadInputRef.current?.click()}><Upload size={14}/></button>{active.name}</> : <><Code2 size={15}/>{t('محرر فارغ','Empty editor')}</>}
     <span className="spacer"/>
     <button className="small" disabled={!active} onClick={download}><Save size={15}/></button>
     <button className="small" onClick={addTerminal} title="New terminal"><Terminal size={15}/></button>
    </div>
    {showFiles&&<><button type="button" className="mobile-file-backdrop" onClick={()=>setShowFiles(false)} aria-label={t('إغلاق قائمة الملفات','Close file list')}/><div className="mobile-file-list">
      <div className="mobile-file-heading"><b><FolderOpen size={15}/>{t('ملفات المشروع','PROJECT FILES')}</b><button title={t('رفع ملفات','Upload files')} onClick={()=>uploadInputRef.current?.click()}><Upload size={16}/></button><button onClick={()=>{setNewName('');setShowNew(true)}}><FilePlus2 size={16}/></button><button onClick={()=>{setNewName('');setShowFolderModal(true)}}><Folder size={16}/></button><button onClick={()=>setShowFiles(false)}><X size={16}/></button></div>
      {folders.map(folder=><div className="mobile-file-entry folder-entry" key={'folder-'+folder}><Folder size={15}/><span>{folder}</span><button className="folder-add" title={t('إنشاء ملف داخل هذا المجلد','Create file in this folder')} onClick={()=>{setNewName('');setNewFileFolder(folder);setShowNew(true)}}><FilePlus2 size={14}/></button></div>)}
      <div className="mobile-file-actions"><button disabled={!mobileClipboard.length} onClick={pasteMobileFiles}><ClipboardPaste size={14}/>{t('لصق','Paste')}</button><button disabled={!selectedFileIds.length} onClick={copySelectedMobileFiles}><FileCode2 size={14}/>{t('نسخ','Copy')}</button><button onClick={()=>selectedFileIds.length===files.length?setSelectedFileIds([]):selectAllMobileFiles()}><Check size={14}/>{t('تحديد الكل','Select all')}</button><button disabled={!selectedFileIds.length} onClick={deleteSelectedMobileFiles}><Trash2 size={14}/>{t('حذف','Delete')}</button></div>
      {files.map(f=>{const Icon=iconFor(f.name);const selected=selectedFileIds.includes(f.id);return <button className={'mobile-file-entry '+(selected?'selected':'')} key={f.id} onClick={()=>toggleMobileFile(f.id)}><span className={'mobile-file-checkbox '+(selected?'checked':'')}>{selected&&<Check size={13}/>}</span><Icon size={15}/><span>{f.name}</span></button>})}
      {!files.length&&!folders.length&&<p className="mobile-empty">{t('لا توجد ملفات بعد','No files yet')}</p>}
    </div></>}
    <div className="crumb">{active ? active.name.split('/').join('　›　') : t('ابدأ بإنشاء ملف جديد','Create a file to get started')}<span>{active?languageFor(active.name):'SHADOW CODE'}</span></div>
    {active ? active.isBinary ? <div className="blank-state"><div className="blank-icon"><FileText size={30}/></div><h2>{active.name.split('/').pop()}</h2><p>{t('تم حفظ الملف الأصلي بكامل بياناته. هذا النوع لا يُعرض كنص داخل المحرر.','The original file is stored with all its data. This file type cannot be displayed as text.')}</p><p>{((active.sizeBytes||0)/1024).toFixed(1)} KB · {active.mimeType||'application/octet-stream'}</p><button className="run" onClick={download}><Save size={15}/>{t('تنزيل الملف الأصلي','Download original file')}</button></div> : <><div className="editor monaco-editor-wrap"><Editor height="100%" language={monacoLanguage(active.name)} theme={theme==='light'?'light':'vs-dark'} value={active.content} onChange={value=>updateCode(value ?? '')} onMount={(editor,monaco)=>{editorRef.current=editor;editor.onDidBlurEditorWidget(()=>saveWorkspaceNow());editor.addCommand(monaco.KeyMod.CtrlCmd|monaco.KeyCode.KeyS,()=>saveWorkspaceNow());}} options={{fontSize, lineNumbers:'on', lineNumbersMinChars:3, minimap:{enabled:true}, wordWrap:wordWrap?'on':'off', automaticLayout:true, tabSize:2, scrollBeyondLastLine:false, padding:{top:12}, fontFamily:"'IBM Plex Mono', monospace", smoothScrolling:true, cursorBlinking:'smooth', renderLineHighlight:'all', contextmenu:false, selectionClipboard:true, readOnly:false, copyWithSyntaxHighlighting:false}} /><div ref={mobileGutterRef} className="mobile-line-numbers" aria-hidden="true">{Array.from({length:Math.max(1,(active.content||'').split('\n').length)},(_,i)=><span key={i}>{i+1}</span>)}</div><textarea ref={mobileEditorRef} className="mobile-native-editor" dir="ltr" value={active.content} style={{backgroundImage:"linear-gradient(to bottom, rgba(150,150,180,.10) 0px, rgba(150,150,180,.10) 26.4px, transparent 26.4px)",backgroundSize:"100% 26.4px",backgroundPosition:`0 ${12+mobileCursorLine*26.4-mobileScrollTop}px`,backgroundRepeat:"no-repeat",backgroundAttachment:"local"}} onChange={e=>{updateCode(e.target.value);setMobileCursorLine(e.target.value.slice(0,e.target.selectionStart).split("\n").length-1);}} onClick={e=>setMobileCursorLine(e.currentTarget.value.slice(0,e.currentTarget.selectionStart).split("\n").length-1)} onKeyUp={e=>setMobileCursorLine(e.currentTarget.value.slice(0,e.currentTarget.selectionStart).split("\n").length-1)} onSelect={e=>setMobileCursorLine(e.currentTarget.value.slice(0,e.currentTarget.selectionStart).split("\n").length-1)} onScroll={e=>{if(mobileGutterRef.current)mobileGutterRef.current.scrollTop=e.currentTarget.scrollTop;setMobileScrollTop(e.currentTarget.scrollTop);}} autoCapitalize="off" autoCorrect="off" spellCheck={false} autoComplete="off" wrap="off" aria-label={t('محرر الأكواد','Code editor')} /></div><div className="editor-action-bar"><button onClick={selectAllEditorText}><Check size={15}/>{t('تحديد الكل','Select all')}</button><button onClick={pasteEditorText}><ClipboardPaste size={15}/>{t('لصق','Paste')}</button></div></> :
      <div className="blank-state"><div className="blank-icon"><Braces size={30}/></div><h2>{t('مساحة عملك جاهزة','Your workspace is ready')}</h2><p>{t('ابدأ بإنشاء ملف JavaScript أو JSON أو أي ملف تحتاجه.','Create a JavaScript, JSON, or any file you need to begin.')}</p><button className="run" onClick={()=>setShowNew(true)}><Plus size={15}/>{t('إنشاء أول ملف','Create your first file')}</button></div>}

    <footer>{active?languageFor(active.name):'SHADOW CODE'}<span>UTF-8</span><span>{saveState==='saved'?t('تم الحفظ','Saved'):saveState==='syncing'?t('جارٍ الحفظ...','Saving...'):t('تعذر الحفظ','Save error')}</span><span> {files.length} {t('ملفات','files')} </span></footer>
   </main>
   <aside className="assistant">
    <div className="aihead"><span className="ai-logo"><Terminal size={17}/></span><div><b>SHADOW CODE RUNTIME</b><small>{t('إدارة تشغيل المشاريع','Project runtime')}</small></div><label>NODE.JS</label></div>
    <HostedRuntime ref={hostedRuntimeRef} files={files.filter(file=>!file.isBinary)} activeFileName={active?.name||''}/>
    <section className="terminal-dock dashboard-terminal">
      <div className="terminal-tabs"><b><Terminal size={14}/> TERMINAL</b>{terminals.map(item=><button key={item.id} className={'terminal-tab '+(activeTerminal===item.id?'active':'')} onClick={()=>setActiveTerminal(item.id)}>{item.name}<span onClick={e=>{e.stopPropagation();removeTerminal(item.id)}}>×</span></button>)}<button className="terminal-add" onClick={addTerminal}><Plus size={14}/></button></div>
      {terminals.map(item=><div key={item.id} className="terminal-session" style={{display:activeTerminal===item.id?'block':'none'}}><BrowserRuntime ref={node=>{if(node)runtimeRef.current[item.id]=node;else delete runtimeRef.current[item.id];}} files={files.filter(file=>!file.isBinary)} folders={folders} activeFileName={active?.name||""} onWorkspaceChange={syncRuntimeWorkspace}/></div>)}
    </section>
   </aside>
  </div>
  <input ref={uploadInputRef} type="file" multiple hidden onChange={importFiles} />
  {showNew&&<div className="modal-backdrop" onClick={()=>{setNewFileFolder('');setShowNew(false)}}><form className="new-file-modal" onClick={e=>e.stopPropagation()} onSubmit={createFile}><button type="button" className="modal-close" onClick={()=>{setNewFileFolder('');setShowNew(false)}}><X size={17}/></button><h3>{t('إنشاء ملف جديد','Create new file')}</h3>{newFileFolder&&<p>{t('داخل المجلد: ','Inside folder: ')}{newFileFolder}</p>}<p>{t('اكتب الاسم مع الامتداد، مثل index.js أو config.json','Enter a filename with extension, e.g. index.js or config.json')}</p><input autoFocus value={newName} onChange={e=>setNewName(e.target.value)} placeholder="index.js" /><button className="run" type="submit" disabled={!newName.trim()}><Plus size={15}/>{t('إنشاء الملف','Create file')}</button></form></div>}
  {renameTarget&&<div className="modal-backdrop" onClick={()=>setRenameTarget(null)}><form className="new-file-modal" onClick={e=>e.stopPropagation()} onSubmit={e=>{e.preventDefault();renameItem()}}><button type="button" className="modal-close" onClick={()=>setRenameTarget(null)}><X size={17}/></button><h3>{t('تعديل الاسم','Rename')}</h3><input autoFocus value={renameValue} onChange={e=>setRenameValue(e.target.value)} /><button className="run" type="submit" disabled={!renameValue.trim()}><Pencil size={14}/>{t('حفظ الاسم','Save name')}</button></form></div>}
  {showFolderModal&&<div className="modal-backdrop" onClick={()=>setShowFolderModal(false)}><form className="new-file-modal" onClick={e=>e.stopPropagation()} onSubmit={e=>{createFolder(e);setShowFolderModal(false)}}><button type="button" className="modal-close" onClick={()=>setShowFolderModal(false)}><X size={17}/></button><h3>{t('إنشاء مجلد جديد','Create new folder')}</h3><p>{t('اكتب اسم المجلد أو مساره مثل src/components','Enter a folder name or path, e.g. src/components')}</p><input autoFocus value={newName} onChange={e=>setNewName(e.target.value)} placeholder="src/components"/><button className="run" type="submit" disabled={!newName.trim()}><FolderOpen size={15}/>{t('إنشاء المجلد','Create folder')}</button></form></div>}
  {notice&&<div className="toast">{notice}</div>}

  {(!authReady || !user || (user&&!cloudReady) || passwordRecovery) && <div className="nexora-auth-screen">
   {user&&!cloudReady&&!passwordRecovery ? <div className="nexora-auth-card">
    <div className="nexora-auth-logo">✦ SHADOW CODE</div>
    <h2>جارٍ تحميل مساحة عملك</h2>
    <p>نسترجع ملفات حسابك من السحابة لتظهر نفسها على الكمبيوتر والجوال.</p>
   </div> : passwordRecovery ? <form className="nexora-auth-card" onSubmit={completePasswordReset}>
    <div className="nexora-auth-logo">✦ SHADOW CODE</div>
    <h2>تعيين كلمة مرور جديدة</h2>
    <p>أدخل كلمة المرور الجديدة لحسابك.</p>
    <input type="password" required minLength={8} autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} placeholder="كلمة المرور الجديدة"/>
    <input type="password" required minLength={8} autoComplete="new-password" value={confirmNewPassword} onChange={e=>setConfirmNewPassword(e.target.value)} placeholder="تأكيد كلمة المرور الجديدة"/>
    <button className="run" disabled={resetBusy} type="submit">{resetBusy?'جارٍ الحفظ...':'حفظ كلمة المرور الجديدة'}</button>
    {authError&&<p className="nexora-auth-error">{authError}</p>}
   </form> : <form className="nexora-auth-card" onSubmit={resetMode?(e=>{e.preventDefault();requestPasswordReset();}):authSubmit}>
    <div className="nexora-auth-logo">✦ SHADOW CODE</div>
    <h2>{resetMode?'إعادة تعيين كلمة المرور':authMode==='signup'?'إنشاء حساب جديد':'مرحباً بعودتك'}</h2>
    <p>سجّل دخولك لحفظ مشاريعك وملفاتك سحابياً من أي جهاز أو متصفح.</p>
    {!authReady?<p>جارٍ التحقق...</p>:<>
     {resetMode ? <>
      <input type="email" required value={authEmail} onChange={e=>{setAuthEmail(e.target.value);setResetEmailSent(false);}} placeholder="البريد الإلكتروني" autoComplete="email"/>
      <button className="run" disabled={resetBusy} type="submit">{resetBusy?'جارٍ الإرسال...':'إرسال طلب إعادة التعيين'}</button>
      {resetEmailSent&&<p className="nexora-auth-success">{authError}</p>}
      {resetEmailSent&&<p className="nexora-auth-note">افتح الرابط من نفس المتصفح الذي تريد تعيين كلمة المرور فيه.</p>}
      <button type="button" className="nexora-auth-switch" onClick={()=>{setResetMode(false);setResetEmailSent(false);setAuthError('')}}>رجوع لتسجيل الدخول</button>
     </> : authOtpPending ? <>
      <h3>باقي خطوة لتفعيل حسابك</h3>
      <p>أرسلنا رسالة تأكيد إلى:</p>
      <b>{authEmail.trim().toLowerCase()}</b>
      <p className="nexora-auth-note">افتح الرسالة واضغط رابط «Confirm your email»؛ سيرجعك الرابط إلى SHADOW CODE ويفتح حسابك بعد نجاح التأكيد. لا تحتاج إلى إلغاء التسجيل أو إنشاء الحساب من جديد.</p>
      <p className="nexora-auth-note">إذا ظهرت لك رسالة تحتوي على رمز من 6 أرقام، أدخله هنا:</p>
      <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={authOtp} onChange={e=>setAuthOtp(e.target.value.split('').filter(ch=>ch>='0'&&ch<='9').join('').slice(0,6))} placeholder="000000"/>
      {authOtp.length===6&&<button className="run" disabled={authBusy} type="button" onClick={verifySignupOtp}>{authBusy?'جارٍ التحقق...':'تأكيد الرمز والدخول'}</button>}
      <button type="button" className="nexora-auth-switch" disabled={authBusy} onClick={resendSignupOtp}>إعادة إرسال رسالة التأكيد</button>
      <button type="button" className="nexora-auth-switch" onClick={()=>{setAuthOtpPending(false);setAuthOtp('');setAuthError('')}}>رجوع</button>
     </> : <>
     <input type="email" required value={authEmail} onChange={e=>setAuthEmail(e.target.value)} placeholder="البريد الإلكتروني" autoComplete="email"/>
      <input type="password" required minLength={6} value={authPassword} onChange={e=>setAuthPassword(e.target.value)} placeholder="كلمة المرور" autoComplete={authMode==='signup'?'new-password':'current-password'}/>
      <button className="run" disabled={authBusy} type="submit">{authBusy?'...':authMode==='signup'?'إنشاء الحساب':'تسجيل الدخول'}</button>
      {authMode==='signin'&&<button type="button" className="nexora-auth-switch" disabled={resetBusy||authBusy} onClick={()=>{setResetMode(true);setResetEmailSent(false);setAuthError('')}}>نسيت كلمة المرور؟ إعادة تعيين كلمة المرور</button>}
      {authMode==='signup'&&<>
       <p className="nexora-auth-note">لن تدخل مساحة العمل حتى يتم تأكيد البريد الإلكتروني.</p>
       <button type="button" className="nexora-auth-switch" disabled={authBusy} onClick={resendSignupOtp}>إعادة إرسال رسالة تأكيد البريد</button>
      </>}
     </>}
     {authError&&!resetEmailSent&&<p className="nexora-auth-error">{authError}</p>}
     {!supabase&&<p className="nexora-auth-error">إعدادات Supabase غير موجودة في متغيرات البناء (Build environment) في Cloudflare. أضف VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY ثم أعد النشر.</p>}
    </>}
   </form>}
  </div>}
 </div>
}
