"use strict";
// عميل نموذج ذكاء اصطناعي متوافق مع واجهة OpenAI (chat/completions). المفتاح من AI_API_KEY.
async function askAI(messages, { maxTokens = 1200, temperature = 0.7 } = {}) {
  const key = process.env.AI_API_KEY;
  if (!key) throw new Error("AI_API_KEY غير مضبوط. أضفه في Variables ثم أعد تشغيل الجلسة.");
  const base = String(process.env.AI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
  const model = process.env.AI_MODEL || "gpt-4o-mini";
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages, max_tokens: maxTokens, temperature }),
    signal: AbortSignal.timeout(60000)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`AI ${res.status}: ${String(data?.error?.message || res.statusText).slice(0, 200)}`);
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error("AI: رد فارغ");
  return String(text).trim();
}
module.exports = { askAI };
