"use strict";
const { arabicName } = require("../FELIX/arabic-commands");

const sections = [
  ["👑 أوامر المالك", [
    ["owner", "يعرض المالك الأساسي وبقية الملّاك."],
    ["addowner [ID]", "يمنح حساباً صلاحية المالك (للمطور فقط)."],
    ["delowner [ID]", "يسحب صلاحية المالك من حساب."],
    ["addadmin [ID]", "يعيّن مشرفاً للبوت."],
    ["deladmin [ID]", "يعزل مشرفاً."],
    ["admins", "قائمة المالكين والمشرفين."],
    ["setprefix [رمز]", "يغيّر رمز بداية الأوامر."],
    ["reset", "يعيد إعدادات هذه المحادثة إلى الوضع الافتراضي."]
  ]],
  ["🤖 الأتمتة والحماية", [
    ["nm [نص]", "يثبّت اسم المجموعة ويعيده إذا غُيّر. للإيقاف: nm off."],
    ["nick [نص]", "يثبّت كنية موحّدة للأعضاء. للإيقاف: nick off."],
    ["angel [نص] [أدنى] [أقصى]", "يرسل النص بشكل متكرر بفواصل عشوائية. الوحدات: ث ثوانٍ، د دقائق."],
    ["engine", "محرك الرسائل المتكررة: message / interval / start / stop / status / clear."],
    ["autoreply [رد1 | رد2]", "يحفظ ردوداً عشوائية، ثم on أو off لتفعيلها في المحادثة."],
    ["setavatar", "يغيّر صورة البوت: ارفق صورة أو ردّ عليها."],
    ["out", "يخرج البوت من المجموعة."]
  ]],
  ["💬 عام", [
    ["help", "يعرض هذه القائمة."],
    ["ping", "يفحص أن البوت يستجيب وكم تأخر."],
    ["info", "بيانات المحادثة الحالية."],
    ["id", "رقم المحادثة ورقمك أو رقم شخص مذكور."],
    ["profile [ID]", "بيانات حساب شخص."],
    ["say [نص]", "يكرر ما تكتبه."],
    ["time", "التاريخ والوقت الآن."],
    ["uptime", "مدة تشغيل البوت وحالة الجهاز."],
    ["mu [اسم الأغنية]", "يبحث في يوتيوب ويرسل المقطع الصوتي."]
  ]],
  ["📋 المحادثات", [
    ["chats", "المحادثات التي يراها حساب البوت."],
    ["chatinfo [ID]", "بيانات محادثة محددة."],
    ["send [ID] [نص]", "يرسل رسالة إلى محادثة (للملّاك)."],
    ["chathelp", "دليل مختصر لإدارة المحادثات."]
  ]],
  ["⚙️ الإعدادات", [
    ["status", "حالة البوت ومؤقتاته."],
    ["session", "صورة حية بحالة الجلسات."],
    ["settings", "الإعدادات الحالية."],
    ["prefix", "رمز بداية الأوامر الحالي."],
    ["logs", "إحصاءات الاستخدام والأخطاء."],
    ["backup", "نسخة احتياطية من الإعدادات."],
    ["restore [ملف]", "استعادة آخر نسخة أو نسخة محددة."],
    ["open", "يسمح للجميع باستخدام الأوامر العامة."],
    ["close", "يقصر الأوامر على المطور."],
    ["setbio [نص]", "يغيّر نبذة حساب البوت."],
    ["unsend", "ردّ على رسالة للبوت لحذفها."],
    ["command load", "يعيد تحميل ملفات الأوامر."]
  ]]
];

module.exports = (api, event, args, start, loadData, saveData, timers, config, hosting, sent, botID, builtins = [], custom = []) => {
  const prefix = String((loadData() || {}).prefix || "/");
  const available = new Set([...builtins, ...custom].map(String));
  const botName = String(config?.BOT_NAME || "MANUEL");
  const lines = [`✦ ${botName} ✦`, "دليل الأوامر — كل أمر يعمل بالعربي وبالإنجليزي", "────────────────"];
  for (const [title, entries] of sections) {
    const active = entries.filter(([name]) => available.has(name.split(/[\s/]/, 1)[0]));
    if (!active.length) continue;
    lines.push("", title);
    for (const [name, description] of active) {
      const base = name.split(/[\s/]/, 1)[0];
      const ar = arabicName(base);
      const shown = ar ? `${prefix}${ar}${name.slice(base.length)}` : `${prefix}${name}`;
      lines.push(`• ${shown}${ar ? ` (${base})` : ""}\n   ${description}`);
    }
  }
  const documented = sections.flatMap(([, entries]) => entries.map(([name]) => name.split(/[\s/]/, 1)[0]));
  const extra = [...new Set(custom)].filter(name => !documented.includes(name)).sort();
  if (extra.length) lines.push("", "أوامر مخصصة", ...extra.map(name => `• ${prefix}${name}`));
  lines.push("", `المطور: ${config?.DEV_NAME || "MANUEL DEVELOPER"}`, `حسابه: ${config?.DEV_PROFILE_URL || "غير محدد"}`);
  return api.sendMessage(lines.join("\n"), event.threadID);
};
