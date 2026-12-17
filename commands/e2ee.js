"use strict";

const command = async (api, event, args, startTime, loadData) => {
  const threadID = String(event.threadID || "");
  const reply = (t) => api.sendMessage(t, threadID, undefined, event.messageID && String(event.messageID));
  const bridge = api.__e2ee;
  if (!bridge) return reply("E2EE غير متاح في هذه الجلسة.");
  const sub = String(args?.rawText || args?.slice?.(1)?.join(" ") || "").trim().toLowerCase();
  if (["تشغيل", "تفعيل", "on", "start"].includes(sub)) {
    const ok = await bridge.start();
    const st = bridge.status();
    return reply(ok ? "🔐 تم تشغيل الخاص المشفر E2EE." : `⚠️ تعذر التشغيل: ${st.lastError || st.state}`);
  }
  if (["ايقاف", "إيقاف", "off", "stop"].includes(sub)) {
    await bridge.stop();
    return reply("🔓 تم إيقاف الخاص المشفر E2EE.");
  }
  const st = bridge.status();
  const names = { connected: "متصل", starting: "جارٍ الاتصال", stopped: "متوقف", error: "خطأ" };
  return reply(`🔐 E2EE: ${names[st.state] || st.state}${st.lastError ? `\n⚠️ ${st.lastError.slice(0, 160)}` : ""}\nالأوامر: e2ee تشغيل | e2ee ايقاف`);
};
command.aliases = ["تشفير"];
module.exports = command;
