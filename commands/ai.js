"use strict";
const { askAI } = require("../FELIX/ai");

const SYSTEM = "You are MANUEL, a helpful assistant inside a Messenger chat. Answer any question directly, in the language the user wrote in (Arabic by default). Keep answers concise and plain text, no markdown tables.";

function chunks(text, size = 1800) {
  const out = [];
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
  return out;
}

const command = async (api, event, args) => {
  const threadID = String(event.threadID || "");
  const q = String(args?.rawText || args?.slice?.(1)?.join(" ") || "").trim();
  if (!q) return api.sendMessage("اكتب: ai [سؤالك]", threadID, undefined, event.messageID && String(event.messageID));
  try {
    const answer = await askAI([{ role: "system", content: SYSTEM }, { role: "user", content: q.slice(0, 4000) }]);
    let first = true;
    for (const part of chunks(answer)) {
      await api.sendMessage(part, threadID, undefined, first && event.messageID ? String(event.messageID) : undefined);
      first = false;
    }
  } catch (error) {
    await api.sendMessage(`❌ ${error.message || error}`, threadID);
  }
};
command.aliases = [];
module.exports = command;
