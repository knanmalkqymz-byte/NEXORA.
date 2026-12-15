import React, { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { Play, Square, Terminal } from 'lucide-react';

let webContainerPromise;

async function getContainer() {
  if (!webContainerPromise) {
    webContainerPromise = import('@webcontainer/api')
      .then(({ WebContainer }) => WebContainer.boot())
      .catch(error => {
        webContainerPromise = null;
        throw error;
      });
  }
  return webContainerPromise;
}

function toTree(files, folders = []) {
  const tree = {};
  for (const folder of folders || []) {
    const parts = String(folder || '').replace(/^\\/+|\\/+$/g, '').split('/').filter(Boolean);
    let cursor = tree;
    for (const part of parts) {
      cursor[part] ||= { directory: {} };
      if (!cursor[part].directory) throw new Error('تعارض بين ملف ومجلد: ' + folder);
      cursor = cursor[part].directory;
    }
  }
  for (const item of files || []) {
    const parts = String(item.name || '').replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
    if (!parts.length) continue;
    let cursor = tree;
    for (let i = 0; i < parts.length - 1; i++) {
      cursor[parts[i]] ||= { directory: {} };
      if (!cursor[parts[i]].directory) throw new Error('مسار ملف غير صالح: ' + item.name);
      cursor = cursor[parts[i]].directory;
    }
    cursor[parts[parts.length - 1]] = { file: { contents: String(item.content ?? '') } };
  }
  if (!tree['package.json']) {
    tree['package.json'] = { file: { contents: JSON.stringify({ name: 'nexora-project', version: '1.0.0', type: 'module' }, null, 2) } };
  }
  return tree;
}

const BrowserRuntime = forwardRef(function BrowserRuntime({ files = [], folders = [] }, ref) {
  const [status, setStatus] = useState('idle');
  const [logs, setLogs] = useState(['NEXORA Browser Runtime جاهز.']);
  const processRef = useRef(null);
  const mountedRef = useRef(true);

  const log = (line) => {
    if (!mountedRef.current) return;
    setLogs(current => [...current, String(line)].slice(-160));
  };

  async function stop() {
    if (processRef.current) {
      try { processRef.current.kill(); } catch {}
      processRef.current = null;
    }
    setStatus('stopped');
    log('تم إيقاف العملية.');
  }

  async function run() {
    if (status === 'starting' || status === 'running') return;
    if (!files.some(file => file.name === 'index.js') && !files.some(file => file.name === 'package.json')) {
      setLogs(['لم يتم العثور على index.js أو package.json. أنشئ ملف البوت أولاً.']);
      setStatus('idle');
      return;
    }
    setLogs([]);
    setStatus('starting');
    try {
      if (!window.crossOriginIsolated) {
        throw new Error('المتصفح لم يفعّل العزل المطلوب. أعد تحميل الصفحة بعد تحديث إعدادات الاستضافة.');
      }
      log('جارٍ تجهيز بيئة Node.js داخل علامة التبويب...');
      const container = await getContainer();
      await container.mount(toTree(files, folders));
      const packageFile = files.find(file => file.name === 'package.json');
      let packageData = {};
      if (packageFile) {
        try { packageData = JSON.parse(packageFile.content || '{}'); }
        catch { throw new Error('ملف package.json يحتوي على JSON غير صالح.'); }
      }
      log('جارٍ تثبيت الحزم...');
      const install = await container.spawn('npm', ['install']);
      install.output.pipeTo(new WritableStream({ write(data) { log(data); } })).catch(() => {});
      const installCode = await install.exit;
      if (installCode !== 0) throw new Error('فشل تثبيت الحزم. راجع السجلات أعلاه.');
      let command, args;
      if (packageData.scripts?.start) {
        command = 'npm';
        args = ['start'];
      } else if (files.some(file => file.name === 'index.js')) {
        command = 'node';
        args = ['index.js'];
      } else {
        throw new Error('أضف scripts.start إلى package.json أو أنشئ index.js.');
      }
      log('جارٍ تشغيل: ' + command + ' ' + args.join(' '));
      const child = await container.spawn(command, args);
      processRef.current = child;
      child.output.pipeTo(new WritableStream({
        write(data) { log(data); }
      })).catch(() => {});
      setStatus('running');
      child.exit.then(code => {
        if (processRef.current === child) processRef.current = null;
        setStatus('stopped');
        log('انتهت العملية برمز خروج: ' + code);
      }).catch(error => {
        setStatus('error');
        log('خطأ في العملية: ' + error.message);
      });
    } catch (error) {
      setStatus('error');
      log('تعذر التشغيل: ' + (error?.message || String(error)));
    }
  }

  useImperativeHandle(ref, () => ({ run, stop }), [files, status]);

  React.useEffect(() => {
    mountedRef.current = true;
    const handlePageHide = () => {
      try { processRef.current?.kill(); } catch {}
      processRef.current = null;
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      mountedRef.current = false;
      window.removeEventListener('pagehide', handlePageHide);
      try { processRef.current?.kill(); } catch {}
      processRef.current = null;
    };
  }, []);

  return <section className="browser-runtime">
    <div className="browser-runtime-head">
      <div><Terminal size={15}/><b>NODE.JS SESSION</b></div>
      <span className={'runtime-state ' + status}>{status === 'running' ? 'يعمل' : status === 'starting' ? 'جارٍ التشغيل' : status === 'error' ? 'خطأ' : 'متوقف'}</span>
    </div>
    <div className="browser-runtime-actions">
      <button className="run" onClick={run} disabled={status === 'starting' || status === 'running'}><Play size={13}/>{status === 'starting' ? 'جارٍ التجهيز' : 'تشغيل'}</button>
      <button className="runtime-stop" onClick={stop} disabled={status !== 'running'}><Square size={12}/> إيقاف</button>
    </div>
    <pre className="browser-runtime-logs">{logs.join('\n')}</pre>
    <small className="browser-runtime-note">التنفيذ داخل المتصفح؛ إغلاق الصفحة ينهي الجلسة. توافق مكتبات Discord واتصال Gateway يحتاج اختبارًا، وقد لا يعمل بسبب قيود شبكة المتصفح. على iPhone قد يوقف iOS الصفحة في الخلفية.</small>
  </section>;
});

export default BrowserRuntime;
