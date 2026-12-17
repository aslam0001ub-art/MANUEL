"use strict";
/*
 * End-to-end encrypted private chats via fb-messenger-e2ee (HerokeyVN/FB-Messenger-E2EE).
 * Borrows the bot's already-logged-in FCA api (no second login, no second MQTT listener).
 * Incoming E2EE texts are converted to normal "message" events (isE2EE: true) and handed to the bot;
 * replies in that thread, made while handling the event, are sent encrypted (see index.js e2eeContext).
 */
const path = require("path");
const { AsyncLocalStorage } = require("async_hooks");

const e2eeContext = new AsyncLocalStorage();

function createE2EE({ api, dataDir, suffix = "", onEvent, log = console.log, isEnabled = () => true }) {
  let client = null;
  let state = "stopped"; // stopped | starting | connected | error
  let lastError = "";
  const deviceStore = path.join(dataDir, `e2ee-device${suffix}.json`);
  const sessionStore = path.join(dataDir, `e2ee-session${suffix}.json`);

  function toEvent(d) {
    return {
      type: d.replyTo ? "message_reply" : "message",
      threadID: String(d.threadId),
      senderID: String(d.senderId || String(d.senderJid || "").split(/[.:@]/)[0]),
      messageID: String(d.id || ""),
      body: String(d.text || ""),
      isGroup: d.isGroup === true,
      timestamp: String(d.timestampMs || Date.now()),
      isE2EE: true,
      attachments: [],
      mentions: {},
      senderJid: d.senderJid,
      chatJid: d.chatJid
    };
  }

  function sender(threadID) {
    return {
      threadID: String(threadID),
      typing: (on = true) => client?.sendTyping?.({ threadId: String(threadID), isTyping: on }).catch?.(() => {}),
      send: async (text, replyToMessageId) => {
        if (!client || state !== "connected") throw new Error("E2EE غير متصل");
        const input = { threadId: String(threadID), text: String(text) };
        if (replyToMessageId) input.replyToMessageId = String(replyToMessageId);
        const sent = await client.sendMessage(input);
        return { messageID: String(sent?.messageId || sent?.id || ""), threadID: String(threadID), e2ee: true };
      }
    };
  }

  async function start() {
    if (client || state === "starting") return false;
    state = "starting"; lastError = "";
    try {
      const { FBClient } = require("fb-messenger-e2ee");
      const c = new FBClient({ fcaApi: api, sessionStorePath: sessionStore, platform: "facebook", listenFca: false });
      c.onEvent("e2ee_connected", () => { state = "connected"; log("🔐 E2EE متصل (الخاص المشفر جاهز)"); });
      c.onEvent("e2ee_message", (msg) => {
        const d = msg?.data || msg;
        if (!d || d.kind !== "text" || !d.text) return;
        const ev = toEvent(d);
        e2eeContext.run(sender(ev.threadID), () => Promise.resolve(onEvent(null, ev)).catch((e) => log("E2EE event:", e?.message || e)));
      });
      c.onEvent("error", (e) => { lastError = String(e?.message || e?.data?.message || e); log("⚠️ E2EE:", lastError.slice(0, 160)); });
      c.onEvent("disconnected", () => { if (state === "connected") state = "starting"; });
      const { userId } = await c.connect();
      await c.connectE2EE(deviceStore, userId);
      client = c;
      state = "connected";
      return true;
    } catch (e) {
      lastError = String(e?.message || e);
      state = "error";
      client = null;
      log("⚠️ تعذر تشغيل E2EE:", lastError.slice(0, 200));
      return false;
    }
  }

  async function stop() {
    const c = client; client = null; state = "stopped";
    try { await c?.disconnect?.(); } catch {}
  }

  return { start, stop, status: () => ({ state, lastError, deviceStore }), isEnabled };
}

module.exports = { createE2EE, e2eeContext };
