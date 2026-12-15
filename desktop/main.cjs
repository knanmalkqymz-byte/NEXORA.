const { app, BrowserWindow, ipcMain, shell, session } = require('electron');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');

let win;
let active = null;
const APP_URL = 'https://nexora-102.pages.dev/';
const projectRoot = () => path.join(app.getPath('userData'), 'projects', 'workspace');

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}
function safePath(root, relative) {
  const clean = String(relative || '').replace(/\\/g, '/');
  if (!clean || clean.startsWith('/') || clean.split('/').some(p => !p || p === '.' || p === '..')) {
    throw new Error('مسار ملف غير مسموح: ' + clean);
  }
  const target = path.resolve(root, clean);
  if (!target.startsWith(root + path.sep)) throw new Error('مسار خارج مساحة المشروع.');
  return target;
}
async function syncProject(files, folders) {
  const root = projectRoot();
  await fs.mkdir(root, { recursive: true });
  for (const folder of folders || []) await fs.mkdir(safePath(root, folder), { recursive: true });
  for (const file of files || []) {
    if (!file?.name || typeof file.content !== 'string') continue;
    if (file.content.length > 2 * 1024 * 1024) throw new Error('الملف أكبر من الحد المسموح.');
    const target = safePath(root, file.name);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, file.content, 'utf8');
  }
  return root;
}

async function scanProject() {
  const root = projectRoot();
  const files = [];
  const folders = [];
  const ignored = new Set(['node_modules', '.git', '.npm', '.cache']);
  async function walk(dir, relative = '') {
    let entries = [];
    try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (ignored.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      const rel = relative ? relative + '/' + entry.name : entry.name;
      if (entry.isDirectory()) {
        folders.push(rel);
        await walk(full, rel);
      } else if (entry.isFile()) {
        try {
          const data = await fs.readFile(full);
          if (data.length > 2 * 1024 * 1024 || data.includes(0)) continue;
          const content = new TextDecoder('utf-8', { fatal: true }).decode(data);
          files.push({ id: 'desktop-' + encodeURIComponent(rel), name: rel, content });
        } catch {}
      }
    }
  }
  await walk(root);
  send('nexora:files', { files, folders });
}

function stopActive() {
  if (!active) return false;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(active.pid), '/t', '/f'], { windowsHide: true });
  } else active.kill('SIGTERM');
  active = null;
  send('nexora:exit', { code: null, stopped: true });
  return true;
}
function findNode() {
  const binary = process.platform === 'win32' ? 'node.exe' : 'node';
  const candidates = [
    // Packaged executables must be outside app.asar on Windows.
    path.join(process.resourcesPath, 'app.asar.unpacked', 'node_modules', 'node', 'bin', binary),
    path.join(app.getAppPath(), 'node_modules', 'node', 'bin', binary),
    path.join(__dirname, '..', 'node_modules', 'node', 'bin', binary)
  ];
  for (const candidate of candidates) {
    try {
      require('node:fs').accessSync(candidate);
      return candidate;
    } catch {}
  }
  throw new Error('تعذر العثور على Node.js المرفق بالتطبيق. سجل التشخيص: ' + path.join(app.getPath('userData'), 'nexora-startup.log'));
}
function npmCli() {
  const candidates = [
    path.join(app.getAppPath(), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.join(process.resourcesPath, 'app.asar.unpacked', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.join(__dirname, '..', 'node_modules', 'npm', 'bin', 'npm-cli.js')
  ];
  for (const candidate of candidates) {
    try { require('node:fs').accessSync(candidate); return candidate; } catch {}
  }
  throw new Error('تعذر العثور على npm المرفق بالتطبيق. أعد تثبيت NEXORA.');
}
function launchNpm(args, cwd, executable = 'npm') {
  const safeArgs = args.map(arg => {
    if (!/^[\w@./:=+,-]+$/.test(String(arg))) throw new Error('وسيط npm غير مسموح.');
    return String(arg);
  });
  const npmArgs = executable === 'npx' ? [npmCli(), 'exec', '--', ...safeArgs] : [npmCli(), ...safeArgs];
  return launch(findNode(), npmArgs, cwd);
}
function launch(executable, args, cwd) {
  if (active) stopActive();
  const child = spawn(executable, args, { cwd, windowsHide: true, shell: false, env: { ...process.env, FORCE_COLOR: '0' } });
  active = child;
  child.stdout.on('data', b => send('nexora:output', b.toString()));
  child.stderr.on('data', b => send('nexora:output', b.toString()));
  child.on('error', e => send('nexora:output', '\\r\
[خطأ] ' + e.message + '\\r\
'));
  child.on('close', code => {
    if (active === child) active = null;
    send('nexora:exit', { code });
    scanProject().catch(() => {});
  });
  return { pid: child.pid };
}
function parseCommand(line) {
  const tokens = String(line || '').match(/(?:[^ "'']+|"[^"]*"|'[^']*')+/g) || [];
  return tokens.map(x => x.replace(/^["']|["']$/g, ''));
}
ipcMain.handle('nexora:run-project', async (_event, payload) => {
  const root = await syncProject(payload?.files, payload?.folders);
  const entry = (payload?.files || []).find(f => f.name === 'index.js' && f.content.trim());
  const pkgFile = (payload?.files || []).find(f => f.name === 'package.json');
  let args = ['index.js'];
  if (pkgFile) {
    try {
      const data = JSON.parse(pkgFile.content || '{}');
      if (data.scripts?.start) args = ['run', 'start'];
    } catch { throw new Error('ملف package.json غير صالح.'); }
  } else if (!entry) throw new Error('أنشئ index.js أو أضف script باسم start في package.json.');
  if (args[0] === 'run') return launchNpm(args, root);
  return launch(findNode(), args, root);
});
ipcMain.handle('nexora:command', async (_event, payload) => {
  const parts = parseCommand(payload?.command);
  const bin = parts.shift();
  if (!bin) return { empty: true };
  const allowed = new Set(['node', 'npm', 'npx']);
  if (!allowed.has(bin)) throw new Error('الأوامر المتاحة حالياً: node وnpm وnpx.');
  const forbiddenChars = new Set([';', '&', '|', '<', '>', '\u0060', '\\', '\r', '\n']);
  if (parts.some(part => [...part].some(char => forbiddenChars.has(char)))) throw new Error('هذا الأمر يحتوي على رموز غير مسموحة.');
  const root = await syncProject(payload?.files, payload?.folders);
  if (bin === 'node') return launch(findNode(), parts, root);
  return launchNpm(parts, root, bin);
});
ipcMain.handle('nexora:stop', () => ({ stopped: stopActive() }));

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 900, minHeight: 620,
    backgroundColor: '#090b12',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true
    }
  });
  win.webContents.on('will-navigate', (event, url) => {
    try { if (new URL(url).origin !== new URL(APP_URL).origin) event.preventDefault(); } catch { event.preventDefault(); }
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.loadURL(APP_URL);
  win.on('closed', () => { win = null; stopActive(); });
}

// Keep a local startup log so errors can be diagnosed even after the dialog closes.
function writeStartupLog(message) {
  try {
    const logFile = path.join(app.getPath('userData'), 'nexora-startup.log');
    require('node:fs').appendFileSync(logFile, '[' + new Date().toISOString() + '] ' + String(message) + '\n', 'utf8');
  } catch {}
}
process.on('uncaughtException', error => {
  writeStartupLog(error?.stack || error);
  const { dialog } = require('electron');
  dialog.showErrorBox('NEXORA Studio - خطأ', String(error?.message || error) + '\n\nتم حفظ التفاصيل في nexora-startup.log داخل مجلد بيانات البرنامج.');
});
process.on('unhandledRejection', reason => writeStartupLog(reason?.stack || reason));
app.on('render-process-gone', (_event, _contents, details) => writeStartupLog('Renderer process gone: ' + JSON.stringify(details)));

app.whenReady().then(() => {
  app.setAppUserModelId('com.nexora.studio');
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('before-quit', stopActive);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
