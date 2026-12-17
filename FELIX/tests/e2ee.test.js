"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("module");

test("E2EE text becomes a message event handled inside an encrypted reply context", async () => {
  const handlers = {};
  const sentOut = [];
  class FakeClient {
    constructor(opts) { this.opts = opts; }
    onEvent(name, cb) { handlers[name] = cb; }
    async connect() { return { userId: "42" }; }
    async connectE2EE() { setImmediate(() => handlers.e2ee_connected?.()); }
    async sendMessage(i) { sentOut.push(i); return { messageId: "sent1" }; }
    async sendTyping() {}
  }
  const origLoad = Module._load;
  Module._load = function (req, ...rest) { return req === "fb-messenger-e2ee" ? { FBClient: FakeClient } : origLoad.call(this, req, ...rest); };
  try {
    delete require.cache[require.resolve("../e2ee")];
    const { createE2EE, e2eeContext } = require("../e2ee");
    let got = null, ctxSeen = null;
    const b = createE2EE({
      api: {}, dataDir: "/tmp", log() {},
      onEvent: async (err, ev) => { got = ev; ctxSeen = e2eeContext.getStore(); await ctxSeen.send("pong", ev.messageID); }
    });
    assert.equal(await b.start(), true);
    handlers.e2ee_message({ data: { id: "m9", threadId: "555", senderId: "555", senderJid: "555.160@msgr", isGroup: false, kind: "text", text: "/ping", timestampMs: 1 } });
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(got.body, "/ping"); assert.equal(got.threadID, "555"); assert.equal(got.isE2EE, true); assert.equal(got.isGroup, false);
    assert.deepEqual(sentOut, [{ threadId: "555", text: "pong", replyToMessageId: "m9" }]);
    handlers.e2ee_message({ data: { id: "i", threadId: "1", kind: "image" } });
    assert.equal(got.messageID, "m9");
  } finally { Module._load = origLoad; }
});
