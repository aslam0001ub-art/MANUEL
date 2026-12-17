"use strict";
/**
 * مكتبة MANUEL للرسائل الخاصة والإرسال الآمن.
 *
 * 1) installSendGovernor: يمرّر كل sendMessage عبر طابور واحد بفاصل عشوائي وسقف ساعي
 *    يكبر مع عمر الحساب (الحساب الجديد يرسل ببطء أكثر)، فلا يُحظر الحساب بسبب الإرسال السريع.
 * 2) createDM: دوال جاهزة للخاص: كتابة "يكتب الآن"، إعادة المحاولة مع تأخير متصاعد،
 *    منع تكرار نفس النص لنفس الشخص خلال فترة قصيرة، وإرسال صور.
 */
const fs = require("node:fs");
const path = require("node:path");

const sleep = ms => new Promise(r => setTimeout(r, ms));
const jitter = (min, max) => Math.round(min + Math.random() * (max - min));
const DAY = 86400000;

function hourlyCap(ageDays) {
  if (ageDays < 3) return 40;
  if (ageDays < 7) return 90;
  if (ageDays < 21) return 180;
  return 320;
}

function installSendGovernor(api, { stateFile, log = () => {}, minGapMs = 2200, maxGapMs = 4800, maxQueue = 120 } = {}) {
  if (!api || typeof api.sendMessage !== "function") throw new TypeError("sendMessage غير متوفر");
  if (api.sendMessage.__manuelGovernor) return api.sendMessage.__manuelGovernor;

  let state = {};
  try { state = JSON.parse(fs.readFileSync(stateFile, "utf8")) || {}; } catch {}
  if (!state.firstSeen) { state.firstSeen = Date.now(); try { fs.writeFileSync(stateFile, JSON.stringify(state)); } catch {} }

  const original = api.sendMessage.bind(api);
  const queue = [];
  const sentAt = [];
  let running = false, lastSend = 0, paused = 0;
  const stats = { sent: 0, failed: 0, delayed: 0, dropped: 0 };

  const ageDays = () => (Date.now() - state.firstSeen) / DAY;
  async function pump() {
    if (running) return; running = true;
    while (queue.length) {
      const job = queue.shift();
      const cutoff = Date.now() - 3600000;
      while (sentAt.length && sentAt[0] < cutoff) sentAt.shift();
      const cap = hourlyCap(ageDays());
      if (sentAt.length >= cap) { stats.delayed++; await sleep(Math.max(1000, sentAt[0] + 3600000 - Date.now())); }
      if (paused > Date.now()) await sleep(paused - Date.now());
      const wait = lastSend + jitter(minGapMs, maxGapMs) - Date.now();
      if (wait > 0) await sleep(wait);
      try {
        const r = await original(...job.args);
        stats.sent++; sentAt.push(Date.now()); job.resolve(r);
      } catch (e) {
        stats.failed++;
        // أخطاء الحد/التقييد: أوقف الإرسال دقائق بدل الإلحاح (الإلحاح هو ما يسبب الحظر).
        if (/rate.?limit|too many|temporar|spam|blocked|checkpoint|1390008|1545/i.test(String(e?.message || e?.error || e))) {
          paused = Date.now() + 5 * 60000; log("⚠️ تقييد إرسال: توقف الإرسال 5 دقائق.");
        }
        job.reject(e);
      }
      lastSend = Date.now();
    }
    running = false;
  }
  const governed = function sendMessageGoverned(...args) {
    if (queue.length >= maxQueue) { stats.dropped++; return Promise.reject(new Error("طابور الإرسال ممتلئ؛ أُهملت الرسالة لحماية الحساب.")); }
    return new Promise((resolve, reject) => { queue.push({ args, resolve, reject }); pump(); });
  };
  const handle = { stats: () => ({ ...stats, queued: queue.length, lastHour: sentAt.length, cap: hourlyCap(ageDays()), ageDays: Number(ageDays().toFixed(1)) }), original };
  Object.defineProperty(governed, "__manuelGovernor", { value: handle });
  api.sendMessage = governed;
  return handle;
}

function createDM(api, { typingMs = [1200, 2800], retries = 2, dedupeMs = 20000, log = () => {} } = {}) {
  const recent = new Map();
  const typing = async threadID => {
    if (typeof api.sendTypingIndicator !== "function") return;
    try {
      const stop = await new Promise(res => { try { const s = api.sendTypingIndicator(String(threadID), () => {}); res(s); } catch { res(null); } });
      await sleep(jitter(...typingMs));
      if (typeof stop === "function") stop();
    } catch {}
  };
  async function send(userID, message, { replyTo, typing: showTyping = true, allowRepeat = false } = {}) {
    const id = String(userID || "").trim();
    if (!/^\d{5,30}$/.test(id)) throw new Error("معرّف المستلم غير صالح.");
    const body = typeof message === "string" ? message : String(message?.body || "");
    if (!allowRepeat && body) {
      const key = id + "|" + body, now = Date.now();
      for (const [k, t] of recent) if (now - t > dedupeMs) recent.delete(k);
      if (recent.has(key)) throw new Error("نفس الرسالة أُرسلت قبل لحظات.");
      recent.set(key, now);
    }
    if (showTyping) await typing(id);
    let lastErr;
    for (let i = 0; i <= retries; i++) {
      try { return await api.sendMessage(message, id, replyTo ? String(replyTo) : undefined); }
      catch (e) { lastErr = e; log(`فشل إرسال خاص (${i + 1}): ${String(e?.message || e).slice(0, 80)}`); if (i < retries) await sleep(2000 * 2 ** i + jitter(0, 1000)); }
    }
    throw lastErr;
  }
  const sendImage = (userID, stream, caption = "", opts = {}) => send(userID, { body: caption, attachment: stream }, { ...opts, allowRepeat: true });
  return { send, sendImage };
}

module.exports = { installSendGovernor, createDM, hourlyCap };
