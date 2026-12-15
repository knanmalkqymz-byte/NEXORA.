export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'صيغة الطلب غير صحيحة.' }, { status: 400 });
  }

  const { message, code = '', filename = '' } = body || {};
  if (typeof message !== 'string' || !message.trim()) {
    return Response.json({ error: 'اكتب سؤالك أولاً.' }, { status: 400 });
  }
  if (!env.AI_API_KEY) {
    return Response.json({ error: 'خدمة AI غير مربوطة بعد. أضف AI_API_KEY في Cloudflare Variables and secrets.' }, { status: 503 });
  }

  const rawBaseUrl = env.AI_BASE_URL || 'https://api.openai.com/v1';
  const baseUrl = rawBaseUrl.endsWith('/') ? rawBaseUrl.slice(0, -1) : rawBaseUrl;
  const model = env.AI_MODEL || 'gpt-4.1-mini';

  try {
    const upstream = await fetch(baseUrl + '/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + env.AI_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: 'system',
            content: 'أنت NEXORA AI، مساعد برمجة متخصص في JavaScript وDiscord.js وJSON. اشرح بالعربية بشكل واضح ومختصر، وقدّم كوداً صالحاً مع تحديد مكان وضعه. لا تطلب كلمات مرور أو توكنات.'
          },
          {
            role: 'user',
            content: 'اسم الملف: ' + String(filename).slice(0, 160) +
              '\\nالكود الحالي:\\n' + String(code).slice(0, 30000) +
              '\\n\\nالسؤال:\\n' + message.slice(0, 8000)
          }
        ],
        temperature: 0.3
      })
    });

    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      return Response.json(
        { error: data?.error?.message || 'تعذر الاتصال بمزود الذكاء الاصطناعي.' },
        { status: 502 }
      );
    }

    const answer = data?.choices?.[0]?.message?.content;
    if (!answer) {
      return Response.json({ error: 'وصل رد غير مكتمل من مزود AI.' }, { status: 502 });
    }
    return Response.json({ answer });
  } catch {
    return Response.json({ error: 'تعذر الوصول إلى خدمة AI. تحقق من إعدادات الخادم.' }, { status: 502 });
  }
}
