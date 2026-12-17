"use strict";
/*
 * MANUEL protection layer.
 *  - Duplicate Event Guard, Anti-Flood, Anti-Spam, Anti-Loop
 *  - Event Queue Protection, Command Rate Limit, Argument Validation
 *  - Dangerous Command Lock, Command Execution Timeout
 *  - CPU / Memory monitors, Crash Recovery logging
 *  - Atomic JSON store: atomic writes, backup + corrupted-data recovery, concurrent-write serialization
 */
const fs = require("fs");
const os = require("os");
const path = require("path");

const DANGEROUS_COMMANDS = new Set([
  "reset", "restore", "out", "leave", "exit", "setprefix", "clear", "command", "cmd",
  "e2ee", "تشفير", "create", "انشاء", "إنشاء", "next", "silent", "صامت", "addowner", "delowner", "setavatar", "setbio"
]);

function slidingWindow() {
  const m = new Map();
  return (key, windowMs, max, now = Date.now()) => {
    const arr = (m.get(key) || []).filter((t) => now - t < windowMs);
    arr.push(now);
    m.set(key, arr);
    if (m.size > 5000) { for (const [k, v] of m) if (!v.length || now - v[v.length - 1] > windowMs * 4) m.delete(k); }
    return arr.length > max;
  };
}

function createGuards({ isDeveloper = () => false, isOwnMessage = () => false, log = console.log, maxQueue = 150 } = {}) {
  const stats = { duplicates: 0, flood: 0, spam: 0, loops: 0, queueDropped: 0, rateLimited: 0, timeouts: 0, badArgs: 0 };
  const seen = new Map();
  const floodHit = slidingWindow();
  const spamHit = slidingWindow();
  const cmdHit = slidingWindow();
  const blockedUntil = new Map();
  let pending = 0;

  const isMessage = (e) => e && (e.type === "message" || e.type === "message_reply");

  function isDuplicate(event) {
    const key = [event.type, event.threadID, event.messageID || "", event.timestamp || "", event.logMessageType || "", event.author || "", String(event.body || "").slice(0, 80)].join("|");
    const now = Date.now();
    if (seen.has(key) && now - seen.get(key) < 20000) { stats.duplicates++; return true; }
    seen.set(key, now);
    if (seen.size > 2000) for (const [k, t] of seen) if (now - t > 20000) seen.delete(k);
    return false;
  }

  // يرجع سبب الحجب أو null
  function checkMessage(event) {
    if (!isMessage(event) || event.__remote) return null;
    const sender = String(event.senderID || "");
    if (!sender) return null;
    // Anti-Loop: صدى رسائل البوت نفسه
    if (event.messageID && isOwnMessage(String(event.messageID))) { stats.loops++; return "loop"; }
    if (isDeveloper(sender)) return null;
    const now = Date.now();
    if ((blockedUntil.get(sender) || 0) > now) return "blocked";
    if (floodHit(`f:${sender}`, 10000, 12, now)) { blockedUntil.set(sender, now + 60000); stats.flood++; log(`[GUARD] Anti-Flood: ${sender}`); return "flood"; }
    const body = String(event.body || "").trim().toLowerCase();
    if (body && spamHit(`s:${sender}:${body.slice(0, 120)}`, 30000, 4, now)) { stats.spam++; return "spam"; }
    return null;
  }

  function checkCommand({ cmd, senderID, isDeveloper: dev, args }) {
    const name = String(cmd || "").toLowerCase();
    if (DANGEROUS_COMMANDS.has(name) && dev !== true) return { ok: false, reason: "locked" };
    if (dev !== true && cmdHit(`c:${senderID}`, 10000, 6)) { stats.rateLimited++; return { ok: false, reason: "rate" }; }
    return { ok: true };
  }

  // Argument Validation: يقص الطول ويزيل المحارف الخطرة
  function sanitizeArgs(args) {
    if (!Array.isArray(args)) return args;
    const raw = args.rawText;
    for (let i = 0; i < args.length; i++) {
      if (typeof args[i] !== "string") { args[i] = String(args[i] ?? ""); stats.badArgs++; }
      args[i] = args[i].replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").slice(0, 4000);
    }
    if (args.length > 80) { args.length = 80; stats.badArgs++; }
    if (typeof raw === "string") args.rawText = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").slice(0, 8000);
    return args;
  }

  function withTimeout(promise, ms, label = "command") {
    let t;
    const timeout = new Promise((_, rej) => { t = setTimeout(() => { stats.timeouts++; rej(new Error(`${label} timed out after ${Math.round(ms / 1000)}s`)); }, ms); });
    return Promise.race([Promise.resolve(promise), timeout]).finally(() => clearTimeout(t));
  }

  // Event Queue Protection + Duplicate + Flood/Spam/Loop + سقف زمني لكل حدث
  function wrapOnEvent(core, { timeoutMs = 10 * 60000 } = {}) {
    return async (err, event) => {
      if (err || !event) return core(err, event);
      if (pending >= maxQueue) { stats.queueDropped++; return; }
      if (isDuplicate(event)) return;
      if (checkMessage(event)) return;
      pending++;
      try { await withTimeout(core(err, event), timeoutMs, "event"); }
      catch (e) { log("[GUARD] event:", e?.message || e); }
      finally { pending--; }
    };
  }

  // مراقبة المعالج والذاكرة
  function startMonitors() {
    let lastCpu = process.cpuUsage(), lastAt = Date.now(), highCpu = 0, warnedMem = 0;
    const timer = setInterval(() => {
      const now = Date.now();
      const cpu = process.cpuUsage(lastCpu);
      const pct = ((cpu.user + cpu.system) / 1000) / Math.max(1, now - lastAt) * 100;
      lastCpu = process.cpuUsage(); lastAt = now;
      highCpu = pct > 90 ? highCpu + 1 : 0;
      if (highCpu === 6) log(`[GUARD] CPU مرتفع باستمرار (${pct.toFixed(0)}%)`);
      const rss = process.memoryUsage().rss / 1048576;
      const limit = Math.min(os.totalmem() / 1048576, Number(process.env.MEMORY_LIMIT_MB) || Infinity);
      if (rss > limit * 0.85 && now - warnedMem > 600000) {
        warnedMem = now;
        log(`[GUARD] ذاكرة مرتفعة ${rss.toFixed(0)}MB — تنظيف الكاشات`);
        seen.clear(); blockedUntil.clear();
        try { global.gc && global.gc(); } catch {}
      }
    }, 10000);
    timer.unref?.();
    return timer;
  }

  function snapshot() { return { ...stats, pending }; }
  return { isDuplicate, checkMessage, checkCommand, sanitizeArgs, withTimeout, wrapOnEvent, startMonitors, snapshot, DANGEROUS_COMMANDS };
}

/* ---------- Atomic JSON store ---------- */
const writeChains = new Map();

function atomicWriteJson(file, data) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const json = JSON.stringify(data, null, 2);
  JSON.parse(json); // Data Validation: يجب أن يكون JSON صالحًا
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, json);
  try { if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.bak`); } catch {}
  fs.renameSync(tmp, file); // Atomic Write
}

// Concurrent Write Protection: الكتابات المتتالية للملف نفسه تتسلسل (المعالجة متزامنة في Node، فالتسلسل مضمون)
function safeWriteJson(file, data) {
  const prev = writeChains.get(file) || 0;
  writeChains.set(file, prev + 1);
  try { atomicWriteJson(file, data); }
  finally { writeChains.set(file, Math.max(0, (writeChains.get(file) || 1) - 1)); }
}

// Corrupted Data Recovery: الملف التالف يُستبدل بالنسخة الاحتياطية
function safeReadJson(file, fallback, validate = (v) => v && typeof v === "object" && !Array.isArray(v)) {
  for (const candidate of [file, `${file}.bak`]) {
    try {
      const v = JSON.parse(fs.readFileSync(candidate, "utf8"));
      if (validate(v)) {
        if (candidate !== file) {
          try { fs.copyFileSync(file, `${file}.corrupt-${Date.now()}`); } catch {}
          try { fs.copyFileSync(candidate, file); console.log(`[GUARD] استعادة ${path.basename(file)} من النسخة الاحتياطية`); } catch {}
        }
        return v;
      }
    } catch {}
  }
  return typeof fallback === "function" ? fallback() : fallback;
}

module.exports = { createGuards, atomicWriteJson, safeWriteJson, safeReadJson, DANGEROUS_COMMANDS };
