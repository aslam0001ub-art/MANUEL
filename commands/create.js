"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { askAI } = require("../FELIX/ai");

const COMMANDS_DIR = __dirname;
const pending = new Map();
const TTL_MS = 30 * 60 * 1000;
const FORBIDDEN = /child_process|process\.exit|process\.env|\beval\s*\(|new Function|rmSync|unlinkSync|rmdirSync|writeFileSync\s*\(\s*['"`]\/|require\(\s*['"`](?:\.\.?\/|\/)/;

const SYSTEM = `You write command modules for a Facebook Messenger bot (Node.js, CommonJS).
Reply in EXACTLY this format and nothing else:
NAME: <lowercase latin command name, letters/digits/underscore, 2-24 chars>
\`\`\`js
module.exports = async (api, event, args, startTime, loadData, saveData) => {
  // api.sendMessage(text, event.threadID) ; args.rawText is the text after the command name
};
module.exports.aliases = [];
\`\`\`
Rules: only use api.sendMessage / api.setMessageReactionMqtt and built-in Node modules; no child_process, no process.exit, no process.env, no deleting files. Keep the code short and robust.`;

function parseReply(text) {
  const name = (text.match(/NAME:\s*([a-z0-9_]{2,24})/i) || [])[1];
  const code = (text.match(/```(?:js|javascript)?\s*([\s\S]*?)```/i) || [])[1];
  return { name: name && name.toLowerCase(), code: code && code.trim() };
}

function validate(name, code, existing) {
  if (!/^[a-z0-9_]{2,24}$/.test(name || "")) return "اسم الأمر غير صالح.";
  if (existing.has(name)) return `الأمر ${name} موجود مسبقًا؛ اختر وصفًا باسم مختلف.`;
  if (!code) return "لم يُنتج كود.";
  if (FORBIDDEN.test(code)) return "الكود يحتوي استدعاءات محظورة (حماية).";
  try { new vm.Script(`(function(exports,require,module,__filename,__dirname){${code}\n})`); }
  catch (e) { return `خطأ في صياغة الكود: ${e.message}`; }
  return null;
}

function register(commands, file) {
  const p = path.join(COMMANDS_DIR, file);
  delete require.cache[require.resolve(p)];
  const h = require(p);
  const handler = typeof h === "function" ? h : (typeof h?.run === "function" ? h.run : h);
  const base = file.slice(0, -3).toLowerCase();
  commands[base] = handler;
  for (const al of Array.isArray(h?.aliases) ? h.aliases : []) {
    const k = String(al || "").trim().toLowerCase();
    if (k && !Object.prototype.hasOwnProperty.call(commands, k)) {
      Object.defineProperty(commands, k, { value: handler, enumerable: false, configurable: true, writable: true });
    }
  }
}

const command = async (api, event, args, startTime, loadData, saveData, timers, config, hosting, sent, BOT_ID, builtIn, custom, commands) => {
  const threadID = String(event.threadID || "");
  const key = `${event.senderID}:${threadID}`;
  const replyTo = event.messageID ? String(event.messageID) : undefined;
  const word = String(args?.[0] || "").toLowerCase();

  if (word === "next") {
    const job = pending.get(key);
    if (!job || Date.now() - job.at > TTL_MS) { pending.delete(key); return api.sendMessage("لا يوجد أمر بانتظار الإنشاء. استخدم: انشاء [شرح الأمر]", threadID); }
    const file = `${job.name}.js`;
    const existing = new Set([...Object.keys(commands || {}), ...(builtIn || []), ...fs.readdirSync(COMMANDS_DIR).map(f => f.replace(/\.js$/, ""))]);
    const problem = validate(job.name, job.code, existing);
    if (problem) { pending.delete(key); return api.sendMessage(`❌ ${problem}`, threadID); }
    fs.writeFileSync(path.join(COMMANDS_DIR, file), job.code + "\n", { mode: 0o600 });
    try { register(commands, file); }
    catch (e) { try { fs.unlinkSync(path.join(COMMANDS_DIR, file)); } catch {} pending.delete(key); return api.sendMessage(`❌ فشل تحميل الأمر: ${e.message}`, threadID); }
    pending.delete(key);
    return api.sendMessage(`✅ تم إنشاء الأمر وحفظه في commands/${file} ويعمل الآن بدون إعادة تشغيل: ${job.name}`, threadID);
  }

  const desc = String(args?.rawText || args?.slice?.(1)?.join(" ") || "").trim();
  if (!desc) return api.sendMessage("اكتب: انشاء [شرح الأمر الذي تريده]", threadID);
  try {
    const out = await askAI([{ role: "system", content: SYSTEM }, { role: "user", content: desc.slice(0, 2000) }], { maxTokens: 1500, temperature: 0.3 });
    const { name, code } = parseReply(out);
    const existing = new Set([...Object.keys(commands || {}), ...(builtIn || [])]);
    const problem = validate(name, code, existing);
    if (problem) return api.sendMessage(`❌ ${problem}`, threadID, undefined, replyTo);
    pending.set(key, { name, code, at: Date.now() });
    await api.sendMessage(`🧩 الأمر: ${name}\n\n${code}\n\nللإنشاء رد بـ: next`, threadID, undefined, replyTo);
  } catch (e) {
    await api.sendMessage(`❌ ${e.message || e}`, threadID);
  }
};
command.aliases = ["انشاء", "إنشاء", "next"];
command._test = { parseReply, validate };
module.exports = command;
