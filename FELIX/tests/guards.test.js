"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createGuards, safeReadJson, safeWriteJson } = require("../guards");

test("duplicate events are dropped", async () => {
  const g = createGuards({ log() {} });
  const seen = [];
  const on = g.wrapOnEvent(async (e, ev) => { seen.push(ev.messageID); });
  const ev = { type: "message", threadID: "1", senderID: "2", messageID: "m1", body: "hi", timestamp: "1" };
  await on(null, ev); await on(null, { ...ev });
  assert.deepEqual(seen, ["m1"]);
});

test("flood blocks a sender but not developers or the bot's own echoes", () => {
  const g = createGuards({ isDeveloper: (id) => id === "dev", isOwnMessage: (m) => m === "own", log() {} });
  let blocked = 0;
  for (let i = 0; i < 20; i++) if (g.checkMessage({ type: "message", senderID: "u", body: "m" + i, messageID: "x" + i })) blocked++;
  assert.ok(blocked >= 7);
  for (let i = 0; i < 30; i++) assert.equal(g.checkMessage({ type: "message", senderID: "dev", body: "m" + i, messageID: "d" + i }), null);
  assert.equal(g.checkMessage({ type: "message", senderID: "dev", body: "x", messageID: "own" }), "loop");
});

test("dangerous commands need developer; command rate limit applies", () => {
  const g = createGuards({ log() {} });
  assert.equal(g.checkCommand({ cmd: "create", senderID: "u", isDeveloper: false }).ok, false);
  assert.equal(g.checkCommand({ cmd: "create", senderID: "u", isDeveloper: true }).ok, true);
  let denied = 0;
  for (let i = 0; i < 10; i++) if (!g.checkCommand({ cmd: "ping", senderID: "z", isDeveloper: false }).ok) denied++;
  assert.ok(denied >= 4);
});

test("queue protection and timeout", async () => {
  const g = createGuards({ maxQueue: 2, log() {} });
  let release; const gate = new Promise((r) => { release = r; });
  const on = g.wrapOnEvent(async () => { await gate; });
  const p = [1, 2, 3, 4].map((i) => on(null, { type: "event", threadID: "t", messageID: "q" + i, timestamp: String(i) }));
  release(); await Promise.all(p);
  assert.equal(g.snapshot().queueDropped, 2);
  await assert.rejects(g.withTimeout(new Promise(() => {}), 20, "x"), /timed out/);
});

test("args are sanitized", () => {
  const g = createGuards({ log() {} });
  const a = ["x", "a\u0000b", "y".repeat(9000)]; a.rawText = "q\u0001r";
  g.sanitizeArgs(a);
  assert.equal(a[1], "ab"); assert.equal(a[2].length, 4000); assert.equal(a.rawText, "qr");
});

test("atomic json store recovers from corruption", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "g-"));
  const f = path.join(dir, "d.json");
  safeWriteJson(f, { a: 1 }); safeWriteJson(f, { a: 2 });
  fs.writeFileSync(f, "{broken");
  assert.deepEqual(safeReadJson(f, {}), { a: 1 });
  assert.deepEqual(JSON.parse(fs.readFileSync(f, "utf8")), { a: 1 });
  assert.deepEqual(safeReadJson(path.join(dir, "none.json"), () => ({ z: 1 })), { z: 1 });
});
