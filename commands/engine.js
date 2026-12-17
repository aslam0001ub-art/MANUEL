"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { parseInterval, longTimeout } = require("../FELIX/command-modules");

const DATA_DIR = path.resolve(process.env.FELIX_DATA_DIR || path.resolve(__dirname, ".."));
const DATA_FILE = path.join(DATA_DIR, `felix-engine${process.env.FELIX_SESSION_ID === "2" ? "2" : ""}.json`);
const active = new Map();

function readAll() {
  try {
    const value = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
function saveAll(data) {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  const temp = `${DATA_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.renameSync(temp, DATA_FILE);
}
function stop(threadID) {
  const job = active.get(threadID);
  if (job) { job.stopped = true; job.timer?.clear(); active.delete(threadID); }
  return Boolean(job);
}
function send(api, threadID, message, replyTo) {
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (error, info) => { if (done) return; done = true; clearTimeout(timeout); error ? reject(error) : resolve(info); };
    const timeout = setTimeout(() => finish(new Error("Message send timed out")), 30000);
    try {
      const result = api.sendMessage(message, threadID, (error, info) => finish(error, info), replyTo);
      if (result?.then) result.then(info => finish(null, info), finish);
    } catch (error) { finish(error); }
  });
}
function normalizeRaw(args) {
  let raw = typeof args?.rawText === "string" ? args.rawText.trim() : args.slice(1).join(" ").trim();
  if (/^(engine|محرك)(\s|$)/i.test(raw)) raw = raw.replace(/^(engine|محرك)\s*/i, "").trim();
  return raw;
}

async function engine(api, event, args = [], _st, loadData) {
  const threadID = String(event?.threadID || "");
  if (!threadID) return;
  const data = readAll();
  const item = data[threadID] && typeof data[threadID] === "object" ? data[threadID] : { text: "", intervalMs: 0 };
  data[threadID] = item;
  let raw = normalizeRaw(args);
  // "engine all|الكل <أمر>" يطبّق الأمر على كل القروبات المحفوظة (ويبقى بعد إعادة التشغيل)
  const allM = raw.match(/^(all|الكل|كل)\s+([\s\S]+)$/i);
  if (allM) return runForAll(api, threadID, allM[2], loadData);
  const [action, ...rest] = raw.split(/\s+/);
  const value = rest.join(" ").trim();
  const cmd = String(action || "help").toLowerCase();

  if (["رسالة", "message", "نص"].includes(cmd)) {
    if (!value) return send(api, threadID, "اكتب النص بعد message. مثال: /engine message مرحباً");
    item.text = raw.slice(action.length).trim();
    saveAll(data);
    return send(api, threadID, `تم حفظ الرسالة:\n${item.text}`);
  }
  if (["وقت", "interval", "time"].includes(cmd)) {
    const interval = parseInterval(value);
    if (!interval || interval < 1000) return send(api, threadID, "صيغة الوقت غير صحيحة. أمثلة: 30s أو 5m أو 2د (الحد الأدنى ثانية واحدة).");
    item.intervalMs = interval;
    saveAll(data);
    const old = active.get(threadID);
    if (old && item.text) {
      stop(threadID);
      schedule(api, threadID, item);
    }
    return send(api, threadID, `تم ضبط الفاصل: ${Math.round(interval / 1000)} ثانية.`);
  }
  if (["تشغيل", "start", "on"].includes(cmd)) {
    if (!item.text) return send(api, threadID, "لا توجد رسالة محفوظة. استخدم /engine message [text].");
    if (!Number.isFinite(item.intervalMs) || item.intervalMs < 1000) return send(api, threadID, "حدد الفاصل أولاً: /engine interval 30s.");
    stop(threadID);
    item.running = true; saveAll(data);
    schedule(api, threadID, item);
    return send(api, threadID, `تم تشغيل المحرك. سيرسل الرسالة كل ${Math.round(item.intervalMs / 1000)} ثانية.`);
  }
  if (["ايقاف", "إيقاف", "stop", "off"].includes(cmd)) {
    const wasRunning = stop(threadID);
    item.running = false; saveAll(data);
    return send(api, threadID, wasRunning ? "تم إيقاف المحرك. الإعدادات محفوظة." : "المحرك متوقف بالفعل.");
  }
  if (["حذف", "clear", "delete"].includes(cmd)) {
    stop(threadID);
    delete data[threadID];
    saveAll(data);
    return send(api, threadID, "تم حذف رسالة المحرك وإعداداته.");
  }
  if (["حالة", "status"].includes(cmd)) {
    return send(api, threadID, `حالة المحرك: ${active.has(threadID) ? "يعمل" : "متوقف"}\nالرسالة: ${item.text || "غير محفوظة"}\nالفاصل: ${item.intervalMs ? `${Math.round(item.intervalMs / 1000)} ثانية` : "غير مضبوط"}`);
  }
  return send(api, threadID, "أوامر المحرك:\n/engine message [text]\n/engine interval 30s\n/engine start\n/engine stop\n/engine status\n/engine clear");
}
function groupIds(loadData) {
  const ids = new Set(Object.keys(readAll()));
  try {
    const d = typeof loadData === "function" ? loadData() : {};
    for (const g of Array.isArray(d?.botGroups) ? d.botGroups : []) if (/^\d{6,30}$/.test(String(g?.id || ""))) ids.add(String(g.id));
  } catch {}
  return [...ids];
}
async function runForAll(api, currentTid, raw, loadData) {
  const [action, ...rest] = raw.trim().split(/\s+/);
  const value = rest.join(" ").trim();
  const cmd = String(action || "").toLowerCase();
  const all = readAll();
  const ids = groupIds(loadData);
  if (["رسالة", "message", "نص"].includes(cmd)) {
    if (!value) return send(api, currentTid, "اكتب النص: engine all message [النص]");
    for (const id of ids) { all[id] = { ...(all[id] || {}), text: value }; }
    saveAll(all);
    return send(api, currentTid, `تم حفظ الرسالة في ${ids.length} قروب (تبقى بعد إعادة التشغيل).`);
  }
  if (["وقت", "interval", "time"].includes(cmd)) {
    const interval = parseInterval(value);
    if (!interval || interval < 1000) return send(api, currentTid, "صيغة الوقت غير صحيحة. مثال: 30s أو 5m");
    for (const id of ids) all[id] = { ...(all[id] || { text: "" }), intervalMs: interval };
    saveAll(all);
    return send(api, currentTid, `تم ضبط الفاصل في ${ids.length} قروب.`);
  }
  if (["تشغيل", "start", "on"].includes(cmd)) {
    let n = 0;
    for (const id of ids) {
      const it = all[id];
      if (!it?.text || !(it.intervalMs >= 1000)) continue;
      stop(id); it.running = true; schedule(api, id, it); n++;
    }
    saveAll(all);
    return send(api, currentTid, `تم تشغيل المحرك في ${n} قروب (يستأنف تلقائيًا بعد إعادة التشغيل).`);
  }
  if (["ايقاف", "إيقاف", "stop", "off"].includes(cmd)) {
    for (const id of ids) { stop(id); if (all[id]) all[id].running = false; }
    saveAll(all);
    return send(api, currentTid, "تم إيقاف المحرك في كل القروبات.");
  }
  return send(api, currentTid, "engine all message [نص] | interval 30s | start | stop");
}
function restore(api) {
  const all = readAll();
  let delay = 0;
  for (const [id, it] of Object.entries(all)) {
    if (it?.running && it.text && it.intervalMs >= 1000 && !active.has(id)) {
      setTimeout(() => { if (!active.has(id)) schedule(api, id, it); }, delay).unref?.();
      delay += 700;
    }
  }
  return Object.values(all).filter(x => x?.running).length;
}
function schedule(api, threadID, item) {
  const job = { stopped: false, timer: null };
  active.set(threadID, job);
  const tick = () => {
    if (job.stopped || active.get(threadID) !== job) return;
    job.timer = longTimeout(async () => {
      if (job.stopped || active.get(threadID) !== job) return;
      try { await send(api, threadID, item.text); }
      catch (error) { console.error("[MANUEL ENGINE]", error?.message || error); }
      tick();
    }, item.intervalMs);
  };
  tick();
}
engine.aliases = ["محرك"];
engine.restore = restore;
engine._test = { readAll, saveAll, normalizeRaw, active, stop, parseInterval };
module.exports = engine;
