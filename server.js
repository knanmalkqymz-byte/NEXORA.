import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';

const app = express(), port = Number(process.env.PORT || 3000);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distPath = path.join(__dirname, 'dist');
const indexPath = path.join(distPath, 'index.html');
let interfaceMode = 'not-ready';
const allowedOrigins = (process.env.CORS_ORIGIN || '').split(',').map(v => v.trim()).filter(Boolean);

app.use((req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(cors({ origin(origin, callback) {
  if (!origin || !allowedOrigins.length || allowedOrigins.includes(origin)) return callback(null, true);
  return callback(new Error('Origin not allowed'));
}}));
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => res.json({
  online: true, name: 'NEXORA SERVER', service: 'NEXORA API', runtime: 'node',
  interfaceReady: interfaceMode !== 'not-ready', interfaceMode, executionReady: false
}));

app.post('/api/chat', async (req, res) => {
  const { message, code = '', filename = '' } = req.body || {};
  if (typeof message !== 'string' || !message.trim()) return res.status(400).json({ error: 'اكتب سؤالك أولاً.' });
  if (!process.env.AI_API_KEY) return res.status(503).json({ error: 'خدمة AI غير مربوطة بعد. أضف AI_API_KEY في متغيرات Railway.' });
  const baseUrl = (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  try {
    const upstream = await fetch(baseUrl + '/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + process.env.AI_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: process.env.AI_MODEL || 'gpt-4.1-mini',
        messages: [
          { role: 'system', content: 'أنت NEXORA AI، مساعد برمجة متخصص في JavaScript وDiscord.js وJSON. اشرح بالعربية بشكل واضح ومختصر، وقدّم كوداً صالحاً مع تحديد مكان وضعه. لا تطلب كلمات المرور أو التوكنات.' },
          { role: 'user', content: 'اسم الملف: ' + String(filename).slice(0, 160) + '\nالكود الحالي:\n' + String(code).slice(0, 30000) + '\n\nالسؤال:\n' + message.slice(0, 8000) }
        ],
        temperature: 0.3
      })
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) return res.status(502).json({ error: data?.error?.message || 'تعذر الاتصال بمزود الذكاء الاصطناعي.' });
    const answer = data?.choices?.[0]?.message?.content;
    if (!answer) return res.status(502).json({ error: 'وصل رد غير مكتمل من مزود AI.' });
    res.json({ answer });
  } catch { res.status(502).json({ error: 'تعذر الوصول إلى خدمة AI. تحقق من إعدادات الخادم.' }); }
});

async function start() {
  if (fs.existsSync(indexPath)) {
    interfaceMode = 'production';
    app.use(express.static(distPath));
    app.get('*', (_req, res) => res.sendFile(indexPath));
  } else {
    console.warn('dist/index.html missing; enabling Vite middleware fallback.');
    const vite = await createViteServer({
      configFile: false, mode: 'production', appType: 'spa',
      server: { middlewareMode: true, hmr: false }
    });
    interfaceMode = 'vite-fallback';
    app.use(vite.middlewares);
  }
  app.listen(port, '0.0.0.0', () => console.log('NEXORA ' + interfaceMode + ' listening on port ' + port));
}
start().catch(error => { console.error('NEXORA startup failed:', error); process.exit(1); });
