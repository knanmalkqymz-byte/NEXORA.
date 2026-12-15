import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = express();
const port = Number(process.env.PORT || 3000);
const allowedOrigins = (process.env.CORS_ORIGIN || '').split(',').map(v => v.trim()).filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error('Origin not allowed'));
  }
}));
app.use(express.json({ limit: '1mb' }));

// Serve the Vite-built NEXORA interface from the same Render service.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distPath = path.join(__dirname, 'dist');

app.get('/api/health', (_req, res) => {
  res.json({ online: true, name: 'NEXORA SERVER', service: 'NEXORA API', runtime: 'node', executionReady: false });
});

app.post('/api/chat', async (req, res) => {
  const { message, code = '', filename = '' } = req.body || {};
  if (typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ error: 'اكتب سؤالك أولاً.' });
  }
  if (!process.env.AI_API_KEY) {
    return res.status(503).json({ error: 'خدمة AI غير مربوطة بعد. أضف AI_API_KEY في متغيرات Environment على Render.' });
  }

  const baseUrl = (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const model = process.env.AI_MODEL || 'gpt-4.1-mini';
  try {
    const upstream = await fetch(baseUrl + '/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + process.env.AI_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: 'أنت NEXORA AI، مساعد برمجة متخصص في JavaScript وDiscord.js وJSON. اشرح بالعربية بشكل واضح ومختصر، وقدّم كوداً صالحاً مع تحديد مكان وضعه. لا تطلب من المستخدم مشاركة كلمات المرور أو التوكنات.' },
          { role: 'user', content: 'اسم الملف: ' + String(filename).slice(0, 160) + '\nالكود الحالي:\n' + String(code).slice(0, 30000) + '\n\nالسؤال:\n' + message.slice(0, 8000) }
        ],
        temperature: 0.3
      })
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      return res.status(502).json({ error: data?.error?.message || 'تعذر الاتصال بمزود الذكاء الاصطناعي.' });
    }
    const answer = data?.choices?.[0]?.message?.content;
    if (!answer) return res.status(502).json({ error: 'وصل رد غير مكتمل من مزود AI.' });
    return res.json({ answer });
  } catch {
    return res.status(502).json({ error: 'تعذر الوصول إلى خدمة AI. تحقق من إعدادات الخادم.' });
  }
});

app.use(express.static(distPath));

// Support client-side routes and serve the main app at '/'.
app.get('*', (_req, res) => {
  res.sendFile(path.join(distPath, 'index.html'), err => {
    if (err) res.status(503).send('NEXORA interface is being built. Please try again shortly.');
  });
});

app.listen(port, '0.0.0.0', () => {
  console.log('NEXORA API listening on port ' + port);
});
