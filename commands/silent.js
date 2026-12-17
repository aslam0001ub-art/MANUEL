"use strict";

const command = async (api, event, args, startTime, loadData, saveData) => {
  const threadID = String(event.threadID || "");
  const sub = String(args?.rawText || args?.slice?.(1)?.join(" ") || "").trim().toLowerCase();
  const data = loadData() || {};
  const on = ["تفعيل", "تشغيل", "on", "start"].includes(sub);
  const off = ["ايقاف", "إيقاف", "off", "stop"].includes(sub);
  if (!on && !off) {
    return api.sendMessage(`الوضع الصامت: ${data.silentMode ? "مفعّل" : "متوقف"}\nصامت تفعيل | صامت ايقاف`, threadID);
  }
  data.silentMode = on;
  saveData(data);
  if (on) {
    // دون رسالة: تفاعل فقط
    if (event.messageID) try { await api.setMessageReactionMqtt?.("🤫", String(event.messageID), threadID); } catch {}
  } else {
    await api.sendMessage("🔊 تم إيقاف الوضع الصامت.", threadID);
  }
};
command.aliases = ["صامت"];
module.exports = command;
