"use strict";
// أسماء الأوامر العربية → الاسم الداخلي. كل أمر يعمل بالعربي والإنجليزي معاً.
const ARABIC = {
  owner: ["المالك", "المطور"],
  addowner: ["تعيين_مالك"], delowner: ["عزل_مالك"],
  addadmin: ["تعيين_مشرف"], deladmin: ["عزل_مشرف"], admins: ["المشرفين"],
  setprefix: ["بادئة"], prefix: ["البادئة"], reset: ["تصفير"],
  nm: ["اسم_القروب", "اسم_المجموعة"], nick: ["كنية", "كنيات"],
  angel: ["تكرار"], engine: ["المحرك"], autoreply: ["رد_تلقائي"],
  setavatar: ["صورة_البوت"], setbio: ["نبذة"], out: ["غادر"],
  help: ["اوامر", "الاوامر", "مساعدة"], ping: ["بنق", "سرعة"],
  info: ["معلومات"], id: ["ايدي", "هويتي"], profile: ["ملف", "بروفايل"],
  say: ["قل", "كرر"], time: ["الوقت", "وقت"], uptime: ["تشغيل_البوت", "مدة_التشغيل"],
  mu: ["اغنية", "أغنية", "موسيقى"], chats: ["المحادثات"], chatinfo: ["معلومات_المحادثة"],
  send: ["ارسل", "إرسال"], chathelp: ["مساعدة_المحادثات"], status: ["الحالة"],
  session: ["جلسة"], settings: ["الاعدادات", "إعدادات"], logs: ["السجلات"],
  backup: ["نسخ"], restore: ["استعادة"], open: ["فتح"], close: ["قفل", "اغلاق"],
  unsend: ["حذف", "ارجاع"], command: ["تحديث_الاوامر"], kick: ["طرد"],
  video: ["فيديو"], img: ["صورة", "صور"], server: ["سيرفر", "نظام"]
};
const lookup = new Map();
for (const [name, list] of Object.entries(ARABIC)) for (const a of list) if (!lookup.has(a)) lookup.set(a, name);
const toCanonical = cmd => lookup.get(String(cmd || "").toLowerCase()) || cmd;
const arabicName = name => (ARABIC[name] || [])[0] || "";
module.exports = { ARABIC, toCanonical, arabicName };
