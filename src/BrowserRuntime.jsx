import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Play, Square, Terminal, CornerDownLeft, Trash2 } from 'lucide-react';

let webContainerPromise;
async function getContainer() {
  if (!webContainerPromise) {
    webContainerPromise = import('@webcontainer/api').then(({ WebContainer }) => WebContainer.boot()).catch(error => {
      webContainerPromise = null;
      throw error;
    });
  }
  return webContainerPromise;
}
function toTree(files, folders = []) {
  const tree = {};
  for (const folder of folders || []) {
    const parts = String(folder || '').split('/').filter(Boolean);
    let cursor = tree;
    for (const part of parts) {
      cursor[part] ||= { directory: {} };
      if (!cursor[part].directory) throw new Error('تعارض بين ملف ومجلد: ' + folder);
      cursor = cursor[part].directory;
    }
  }
  for (const item of files || []) {
    const parts = String(item.name || '').split('/').filter(Boolean);
    if (!parts.length) continue;
    let cursor = tree;
    for (let i = 0; i < parts.length - 1; i++) {
      cursor[parts[i]] ||= { directory: {} };
      if (!cursor[parts[i]].directory) throw new Error('مسار ملف غير صالح: ' + item.name);
      cursor = cursor[parts[i]].directory;
    }
    cursor[parts[parts.length - 1]] = { file: { contents: String(item.content ?? '') } };
  }
  return tree;
}

const BrowserRuntime = forwardRef(function BrowserRuntime({ files = [], folders = [], activeFileName = '', onWorkspaceChange }, ref) {
  const [status, setStatus] = useState('idle');
  const [logs, setLogs] = useState(['SHADOW CODE Terminal جاهز. اكتب أمراً للبدء.']);
  const [command, setCommand] = useState('');
  const shellRef = useRef(null);
  const containerRef = useRef(null);
  const mountedRef = useRef(true);
  const bootingRef = useRef(false);
  const logRef = useRef(null);
  const watcherRef = useRef(null);
  const refreshTimerRef = useRef(null);
  const syncQueueRef = useRef(Promise.resolve());
  const syncVersionRef = useRef(0);
  const pendingEditorSyncsRef = useRef(0);
  const latestFilesRef = useRef(files);
  const latestFoldersRef = useRef(folders);
  const onWorkspaceChangeRef = useRef(onWorkspaceChange);
  latestFilesRef.current = files;
  latestFoldersRef.current = folders;
  onWorkspaceChangeRef.current = onWorkspaceChange;

  const log = (line) => {
    if (!mountedRef.current) return;
    setLogs(current => [...current, String(line).replace(/\\r/g, '')].slice(-400));
  };

  async function syncFiles(container, currentFiles = files, currentFolders = folders) {
    const dirs = new Set(['.']);
    for (const folder of currentFolders || []) {
      const parts = String(folder).split('/').filter(Boolean);
      for (let i = 1; i <= parts.length; i++) dirs.add(parts.slice(0, i).join('/'));
    }
    for (const file of currentFiles || []) {
      const parts = String(file.name).split('/').filter(Boolean);
      for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join('/'));
    }
    for (const dir of [...dirs].filter(x => x !== '.').sort((a,b) => a.length-b.length)) {
      try { await container.fs.mkdir(dir, { recursive: true }); } catch {}
    }
    const expectedFiles = new Set((currentFiles || []).map(file => file.name));
    const expectedDirs = new Set([...dirs].filter(x => x !== '.'));
    const ignored = new Set(['node_modules','.git','.npm','.cache']);
    async function removeStale(directory='.') {
      const entries = await container.fs.readdir(directory,{withFileTypes:true}).catch(()=>[]);
      for (const entry of entries) {
        const name=typeof entry.name==='string'?entry.name:new TextDecoder().decode(entry.name);
        if(ignored.has(name))continue;
        const path=directory==='.'?name:directory+'/'+name;
        if(entry.isDirectory()){if(!expectedDirs.has(path))await container.fs.rm(path,{recursive:true,force:true}).catch(()=>{});else await removeStale(path);}
        else if(entry.isFile()&&!expectedFiles.has(path))await container.fs.rm(path,{force:true}).catch(()=>{});
      }
    }
    await removeStale();
    for (const file of currentFiles || []) {
      if (!file.name || file.name.split('/').some(part => !part || part === '.' || part === '..')) continue;
      const nextContent = String(file.content ?? '');
      try {
        const existingBytes = await container.fs.readFile(file.name);
        if (new TextDecoder().decode(existingBytes) === nextContent) continue;
      } catch {
        // The file does not exist yet; create it below.
      }
      await container.fs.writeFile(file.name, nextContent);
    }
  }

  async function refreshWorkspaceFromRuntime(container) {
    // WebContainer's filesystem resolves relative paths from the project working directory.
    // Passing container.workdir here prefixes the workdir twice (e.g. /home/project/home/project).
    const scanVersion = syncVersionRef.current;
    if (pendingEditorSyncsRef.current > 0) {
      scheduleWorkspaceRefresh(container, 300);
      return;
    }
    const root = '.';
    const nextFiles = [];
    const nextFolders = [];
    const ignoredDirectories = new Set(['node_modules', '.git', '.npm', '.cache']);
    const maxTextFileBytes = 2 * 1024 * 1024;

    async function walk(directory, relative = '') {
      let entries;
      try {
        entries = await container.fs.readdir(directory, { withFileTypes: true });
      } catch (error) {
        throw new Error('تعذرت قراءة مجلد المشروع ' + directory + ': ' + (error?.message || String(error)));
      }

      for (const entry of entries) {
        const name = typeof entry.name === 'string' ? entry.name : new TextDecoder().decode(entry.name);
        if (!name || name === '.' || name === '..') continue;
        const relativePath = relative ? relative + '/' + name : name;
        const fullPath = directory === '.' ? name : directory + '/' + name;

        if (entry.isDirectory()) {
          if (ignoredDirectories.has(name)) continue;
          nextFolders.push(relativePath);
          await walk(fullPath, relativePath);
        } else if (entry.isFile()) {
          try {
            const bytes = await container.fs.readFile(fullPath);
            if (bytes.byteLength > maxTextFileBytes || bytes.includes(0)) continue;
            const textContent = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
            nextFiles.push({
              id: 'runtime-' + encodeURIComponent(relativePath),
              name: relativePath,
              content: textContent
            });
          } catch {
            // Ignore binary files and files that are temporarily unavailable while being written.
          }
        }
      }
    }

    await walk(root);

    // A terminal scan must never race an editor-to-runtime write. Discard stale scans.
    if (pendingEditorSyncsRef.current > 0 || syncVersionRef.current !== scanVersion) {
      scheduleWorkspaceRefresh(container, 300);
      return;
    }

    const currentFiles = latestFilesRef.current || [];
    if (nextFiles.length === 0 && currentFiles.length > 0) {
      log('تم تجاهل قراءة فارغة لحماية ملفات المشروع. لم يتم حذف أي ملف.');
      return;
    }

    // Do not echo unchanged data back into React and trigger another filesystem write.
    const currentByName = new Map(currentFiles.map(file => [file.name, file]));
    const hasFileChanges = nextFiles.some(file => {
      const current = currentByName.get(file.name);
      return !current || current.content !== file.content;
    });
    const currentFolders = new Set(latestFoldersRef.current || []);
    const hasFolderChanges = nextFolders.some(folder => !currentFolders.has(folder));
    if (!hasFileChanges && !hasFolderChanges) return;

    if (mountedRef.current) onWorkspaceChangeRef.current?.(nextFiles, nextFolders);
  }

  function scheduleWorkspaceRefresh(container, delay = 350) {
    if (refreshTimerRef.current) window.clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = window.setTimeout(() => {
      refreshWorkspaceFromRuntime(container).catch(error => {
        log('تعذرت مزامنة ملفات الطرفية: ' + (error?.message || String(error)));
      });
    }, delay);
  }

  function watchRuntimeWorkspace(container) {
    try {
      watcherRef.current?.close();
      // Watch from the current project directory using a relative path.
      const root = '.';
      watcherRef.current = container.fs.watch(root, { recursive: true }, () => {
        scheduleWorkspaceRefresh(container, 350);
      });
      scheduleWorkspaceRefresh(container, 500);
    } catch (error) {
      log('تعذر تفعيل مراقبة ملفات الطرفية: ' + (error?.message || String(error)));
    }
  }

  const desktopBridge = typeof window !== 'undefined' ? window.nexoraDesktop : null;

  useEffect(() => {
    if (!desktopBridge?.isDesktop) return;
    log('تم اكتشاف SHADOW CODE Desktop — التشغيل المحلي على Windows جاهز.');
    const offOutput = desktopBridge.onOutput?.(chunk => log(chunk));
    const offFiles = desktopBridge.onFiles?.(data => {
      if (mountedRef.current && Array.isArray(data?.files)) {
        onWorkspaceChangeRef.current?.(data.files, Array.isArray(data.folders) ? data.folders : []);
        log('تمت مزامنة ملفات الطرفية مع مساحة العمل.');
      }
    });
    const offExit = desktopBridge.onExit?.(info => {
      if (mountedRef.current) setStatus('stopped');
      log(info?.stopped ? '\\r\\n[تم الإيقاف]\\r\\n' : '\\r\\n[انتهت العملية: ' + info?.code + ']\\r\\n');
    });
    return () => { offOutput?.(); offFiles?.(); offExit?.(); };
  }, []);

  async function ensureShell() {
    if (shellRef.current) return shellRef.current;
    if (bootingRef.current) {
      while (bootingRef.current) await new Promise(resolve => setTimeout(resolve, 100));
      if (shellRef.current) return shellRef.current;
    }
    bootingRef.current = true;
    setStatus('starting');
    try {
      if (!window.crossOriginIsolated) throw new Error('المتصفح لم يفعّل العزل المطلوب لتشغيل WebContainer. أعد تحميل الصفحة.');
      log('جارٍ تشغيل بيئة Node.js...');
      const container = await getContainer();
      containerRef.current = container;
      await container.mount(toTree(files, folders));
      watchRuntimeWorkspace(container);
      const shell = await container.spawn('jsh', { terminal: { cols: 100, rows: 24 } });
      shellRef.current = shell;
      shell.output.pipeTo(new WritableStream({ write(data) { log(data); } })).catch(() => {});
      shell.exit.then(code => {
        if (shellRef.current === shell) shellRef.current = null;
        if (mountedRef.current) setStatus('stopped');
        log('انتهت جلسة الطرفية برمز خروج: ' + code);
      }).catch(error => log('خطأ في الطرفية: ' + error.message));
      setStatus('running');
      log('تم تشغيل الطرفية. جرّب: node -v أو npm init -y');
      return shell;
    } finally {
      bootingRef.current = false;
    }
  }

  async function writeShellInput(shell, value) {
    const writer = shell.input.getWriter();
    try {
      await writer.write(value);
    } finally {
      writer.releaseLock();
    }
  }

  async function sendCommand(value = command) {
    if (desktopBridge?.isDesktop) {
      const text = value.trim();
      if (!text) return;
      setCommand('');
      log('\\r\\n$ ' + text + '\\r\\n');
      setStatus('starting');
      try {
        await desktopBridge.runCommand({ command: text, files: latestFilesRef.current, folders: latestFoldersRef.current });
        setStatus('running');
      } catch (error) {
        setStatus('error');
        log('[خطأ] ' + (error?.message || String(error)) + '\\r\\n');
      }
      return;
    }
    const text = value.trim();
    if (!text) return;
    setCommand('');
    try {
      const shell = await ensureShell();
      // jsh echoes the command through its terminal output; do not print it a second time.
      await writeShellInput(shell, text + '\n');
    } catch (error) {
      setStatus('error');
      log('تعذر تنفيذ الأمر: ' + (error?.message || String(error)));
    }
  }

  async function run() {
    const normalizeName = value => { let name = String(value || '').trim().split('\\').join('/'); while (name.startsWith('./')) name = name.slice(2); while (name.includes('//')) name = name.replaceAll('//', '/'); return name; };
    const activeName = normalizeName(activeFileName).toLowerCase();
    const selected = latestFilesRef.current.find(file => normalizeName(file.name).toLowerCase() === activeName);
    if (!selected) { log('اختر الملف الذي تريد تشغيله أولاً من قائمة الملفات.'); return; }
    const lowerName = String(selected.name || '').toLowerCase();
    if (!['.js', '.mjs', '.cjs'].some(ext => lowerName.endsWith(ext))) { log('الملف المحدد ليس ملف JavaScript قابلاً للتشغيل. اختر ملفاً بصيغة .js أو .mjs أو .cjs.'); return; }
    if (!String(selected.content || '').trim()) { log('الملف المحدد فارغ (' + selected.name + '). أضف الكود أولاً.'); return; }
    if (desktopBridge?.isDesktop) {
      setStatus('starting');
      log('\\r\\n[تشغيل الملف: ' + selected.name + ']\\r\\n');
      try {
        await desktopBridge.runProject({ files: latestFilesRef.current, folders: latestFoldersRef.current, entryFile: selected.name });
        setStatus('running');
      } catch (error) {
        setStatus('error');
        log('[خطأ] ' + (error?.message || String(error)) + '\\r\\n');
      }
      return;
    }
    try {
      const shell = await ensureShell();
      await syncFiles(containerRef.current);
      const quotedFile = "'" + selected.name.replace(/'/g, "'\\''") + "'";
      log('\\r\\n[تشغيل الملف: ' + selected.name + ']\\r\\n');
      await writeShellInput(shell, 'node ' + quotedFile + '\\n');
    } catch (error) {
      setStatus('error');
      log('تعذر التشغيل: ' + (error?.message || String(error)));
    }
  }

  async function interrupt() {
    const shell = shellRef.current;
    if (!shell) {
      log('لا توجد عملية قيد التشغيل لإيقافها.');
      return;
    }
    try {
      // Send ETX (Ctrl+C) to the interactive terminal without killing the shell.
      await writeShellInput(shell, '\x03');
    } catch (error) {
      log('تعذر إرسال Ctrl+C: ' + (error?.message || String(error)));
    }
  }

  async function stop() {
    if (desktopBridge?.isDesktop) {
      try { await desktopBridge.stop(); setStatus('stopped'); }
      catch (error) { log('[خطأ في الإيقاف] ' + (error?.message || String(error))); }
      return;
    }
    await interrupt();
  }

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const version = ++syncVersionRef.current;
    const filesSnapshot = files.map(file => ({ ...file }));
    const foldersSnapshot = [...folders];
    pendingEditorSyncsRef.current += 1;

    // Serialize writes and skip obsolete snapshots so older keystrokes cannot
    // finish after newer ones and restore stale file contents.
    syncQueueRef.current = syncQueueRef.current.catch(() => {}).then(async () => {
      if (version !== syncVersionRef.current) return;
      await syncFiles(container, filesSnapshot, foldersSnapshot);
    }).catch(error => {
      log('تعذرت مزامنة الملفات: ' + (error?.message || String(error)));
    }).finally(() => {
      pendingEditorSyncsRef.current = Math.max(0, pendingEditorSyncsRef.current - 1);
      if (pendingEditorSyncsRef.current === 0) scheduleWorkspaceRefresh(container, 350);
    });
  }, [files, folders]);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [logs]);

  useImperativeHandle(ref, () => ({ run, stop, sendCommand }), [files, folders, command]);

  useEffect(() => {
    mountedRef.current = true;
    const handlePageHide = () => {
      try { shellRef.current?.kill(); } catch {}
      shellRef.current = null;
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      mountedRef.current = false;
      window.removeEventListener('pagehide', handlePageHide);
      if (refreshTimerRef.current) window.clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = null;
      try { watcherRef.current?.close(); } catch {}
      watcherRef.current = null;
      try { shellRef.current?.kill(); } catch {}
      shellRef.current = null;
    };
  }, []);

  return <section className="browser-runtime">
    <div className="browser-runtime-head">
      <div><Terminal size={15}/><b>TERMINAL · NODE.JS</b></div>
      <span className={'runtime-state ' + status}>{status === 'running' ? 'متصل' : status === 'starting' ? 'جارٍ البدء' : status === 'error' ? 'خطأ' : 'متوقف'}</span>
    </div>
    <div className="browser-runtime-actions">
      <button className="run" onClick={run}><Play size={13}/> تشغيل المشروع</button>
      <button className="runtime-stop" onClick={stop} disabled={!shellRef.current} title="إرسال Ctrl+C لإيقاف الأمر الجاري"><Square size={12}/> Ctrl+C</button>
      <button className="runtime-clear" onClick={() => setLogs([])}><Trash2 size={12}/> مسح</button>
    </div>
    <pre className="browser-runtime-logs" ref={logRef}>{logs.join('')}</pre>
    <form className="terminal-command-form" onSubmit={e => { e.preventDefault(); sendCommand(); }}>
      <span className="terminal-prompt">$</span>
      <input
        value={command}
        onChange={e => setCommand(e.target.value)}
        onKeyDown={e => {
          if (e.ctrlKey && e.key.toLowerCase() === 'c' && !command.trim()) {
            e.preventDefault();
            interrupt();
          }
        }}
        placeholder="اكتب أمراً مثل node index.js أو npm install"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck="false"
      />
      <button type="submit" aria-label="تنفيذ الأمر" disabled={!command.trim()}><CornerDownLeft size={16}/></button>
    </form>
    <small className="browser-runtime-note">يدعم أوامر Node.js وnpm وnpx وعمليات الملفات داخل بيئة المتصفح. إغلاق الصفحة ينهي الجلسة، وقد لا تعمل كل مكتبات الخوادم أو اتصالات Discord داخل المتصفح.</small>
  </section>;
});

export default BrowserRuntime;
