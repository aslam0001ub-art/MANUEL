"use strict";
(() => {
  const $ = s => document.querySelector(s);
  const esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const call = async (url, body) => {
    const r = await fetch(url, { credentials: "same-origin", method: body ? "POST" : "GET", headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || "تعذر التنفيذ.");
    return d;
  };
  const note = (m, e) => { const n = document.createElement("div"); n.className = "toast" + (e ? " error" : ""); n.textContent = m; $("#toastArea").appendChild(n); setTimeout(() => n.remove(), 3700); };
  const chat = { threads: [], current: null, botID: "", timer: null };
  const SECTION = { inbox: "", pending: "طلب", other: "طلب", archived: "أرشيف" };
  const matchFilter = (t, f) => f === "all" || (f === "private" && !t.isGroup && t.section === "inbox") || (f === "group" && t.isGroup) || (f === "pending" && (t.section === "pending" || t.section === "other")) || (f === "archived" && t.section === "archived");
  const label = t => `${t.isGroup ? "👥" : "👤"} ${t.name}${SECTION[t.section] ? " [" + SECTION[t.section] + "]" : ""}`;

  function renderList(listEl) {
    const f = $("#chatFilter").value;
    const rows = chat.threads.filter(t => matchFilter(t, f));
    listEl.innerHTML = rows.length ? rows.map(t => `<button class="chat-item" data-tid="${esc(t.id)}"><b>${esc(label(t))}</b><small>${esc(t.snippet)}</small></button>`).join("") : '<div class="muted chat-empty">لا توجد محادثات.</div>';
    if (chat.current) document.querySelectorAll(".chat-item").forEach(b => b.classList.toggle("active", b.dataset.tid === chat.current));
  }

  async function loadThreads(sessionId, listEl, selectEl, force) {
    try {
      const d = await call(`/api/remote/threads?session=${sessionId}${force ? "&force=1" : ""}`);
      chat.threads = d.threads;
      if (listEl) renderList(listEl);
      if (selectEl) {
        const groups = [["inbox", "الخاص والقروبات"], ["pending", "طلبات المراسلة"], ["other", "رسائل أخرى"], ["archived", "الأرشيف"]];
        selectEl.innerHTML = '<option value="">اختر محادثة…</option>' + groups.map(([k, title]) => {
          const rows = d.threads.filter(t => t.section === k);
          return rows.length ? `<optgroup label="${title}">${rows.map(t => `<option value="${esc(t.id)}">${esc(label(t))}</option>`).join("")}</optgroup>` : "";
        }).join("");
      }
    } catch (e) {
      if (listEl) listEl.innerHTML = `<div class="muted chat-empty">${esc(e.message)}</div>`;
      note(e.message, true);
    }
  }

  const sid = () => $("#msgSession").value;
  const fmtTime = ts => { try { return new Date(ts).toLocaleTimeString("ar", { hour: "2-digit", minute: "2-digit" }); } catch { return ""; } };
  const snippet = m => (m.body || (m.attachments && m.attachments.length ? "📎 مرفق" : "")).slice(0, 80);

  async function loadHistory() {
    if (!chat.current) return;
    try {
      const d = await call(`/api/remote/history?session=${sid()}&threadID=${chat.current}`);
      chat.botID = d.botID;
      chat.messages = d.messages;
      const byId = new Map(d.messages.map(m => [m.id, m]));
      const box = $("#chatMessages");
      const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
      const att = m => (m.attachments || []).map(a => /photo|image|animated_image|sticker/i.test(a.type) && a.url ? `<img class="chat-img" loading="lazy" src="/api/remote/img?session=${sid()}&url=${encodeURIComponent(a.url)}" alt="">` : `<em>[${esc(a.type || "مرفق")}${a.name ? ": " + esc(a.name) : ""}]</em>`).join("");
      box.innerHTML = d.messages.map(m => {
        const mine = m.sender === d.botID;
        const who = mine ? "أنا (MANUEL)" : (m.senderName || "مستخدم");
        let quote = "";
        if (m.replyTo) {
          const orig = byId.get(m.replyTo);
          const qn = orig ? (orig.sender === d.botID ? "أنا (MANUEL)" : (orig.senderName || "مستخدم")) : (m.replySenderName || "رسالة");
          const qb = orig ? snippet(orig) : m.replyBody;
          quote = `<div class="quote"><b>↩ ${esc(qn)}</b><span>${esc(qb || "…")}</span></div>`;
        }
        const acts = `<span class="msg-actions"><button data-act="reply" data-mid="${esc(m.id)}" title="رد">↩</button>${mine ? `<button data-act="unsend" data-mid="${esc(m.id)}" title="حذف رسالتي">🗑</button>` : ""}</span>`;
        return `<div class="bubble ${mine ? "me" : ""}"><small>${esc(who)} · ${fmtTime(m.ts)}</small>${quote}${att(m)}${esc(m.body)}${m.id ? acts : ""}</div>`;
      }).join("");
      if (atBottom) box.scrollTop = box.scrollHeight;
    } catch (e) { if (!chat.errShown) { chat.errShown = true; note(e.message, true); } }
  }

  function setReply(m) {
    chat.replyTo = m ? m.id : null;
    $("#replyBar").classList.toggle("hidden", !m);
    if (m) $("#replyText").textContent = `رد على ${m.sender === chat.botID ? "نفسي" : (m.senderName || "مستخدم")}: ${snippet(m)}`;
  }

  function openChat(tid) {
    chat.current = tid;
    setReply(null);
    const t = chat.threads.find(x => x.id === tid);
    $("#chatHead").textContent = t ? t.name : tid;
    $("#chatRename").classList.toggle("hidden", !(t && t.isGroup));
    $("#chatNicks").classList.toggle("hidden", !(t && t.isGroup));
    $("#chatInput").disabled = false; $("#chatSend").disabled = false;
    document.querySelectorAll(".chat-item").forEach(b => b.classList.toggle("active", b.dataset.tid === tid));
    $("#chatMessages").innerHTML = "";
    loadHistory().then(() => { const b = $("#chatMessages"); b.scrollTop = b.scrollHeight; });
  }

  document.addEventListener("click", async e => {
    const b = e.target.closest(".chat-item"); if (b) return openChat(b.dataset.tid);
    const act = e.target.closest("[data-act]"); if (!act) return;
    const m = (chat.messages || []).find(x => x.id === act.dataset.mid); if (!m) return;
    if (act.dataset.act === "reply") { setReply(m); $("#chatInput").focus(); return; }
    if (act.dataset.act === "unsend") {
      if (!confirm("حذف هذه الرسالة للجميع؟")) return;
      try { await call("/api/remote/unsend", { session: sid(), threadID: chat.current, messageID: m.id }); note("تم حذف الرسالة."); loadHistory(); } catch (err) { note(err.message, true); }
    }
  });
  $("#replyCancel").addEventListener("click", () => setReply(null));

  $("#chatForm").addEventListener("submit", async e => {
    e.preventDefault();
    const text = $("#chatInput").value.trim();
    if (!text || !chat.current) return;
    $("#chatInput").value = "";
    const replyTo = chat.replyTo || ""; setReply(null);
    try { await call("/api/remote/send", { session: sid(), threadID: chat.current, text, replyTo, isGroup: (chat.threads.find(x => x.id === chat.current) || {}).isGroup }); setTimeout(loadHistory, 800); } catch (err) { note(err.message, true); }
  });

  $("#chatRename").addEventListener("click", async () => {
    const name = prompt("الاسم الجديد للمجموعة:", $("#chatHead").textContent);
    if (!name || !name.trim()) return;
    try { await call("/api/remote/rename", { session: sid(), threadID: chat.current, text: name.trim() }); $("#chatHead").textContent = name.trim(); note("تم تغيير اسم المجموعة. إن كانت حماية الاسم مفعّلة (nm) فسيعيده البوت."); } catch (err) { note(err.message, true); }
  });

  $("#chatNicks").addEventListener("click", async () => {
    try {
      const d = await call(`/api/remote/members?session=${sid()}&threadID=${chat.current}`);
      const rows = d.members.map(u => `<div class="member-row"><div><b>${esc(u.name)}${u.me ? " (أنا)" : ""}${u.admin ? " ★" : ""}</b><small>${u.nickname ? "الكنية: " + esc(u.nickname) : "بلا كنية"}</small></div><button class="modal-secondary" data-nick="${esc(u.id)}" data-name="${esc(u.name)}">تغيير</button></div>`).join("");
      const back = $("#modalBackdrop"), content = $("#modalContent");
      if (!back || !content) return;
      $("#modalTitle").textContent = "كنيات الأعضاء"; $("#modalEyebrow").textContent = "NICKNAMES";
      content.innerHTML = `<div class="member-list">${rows || '<div class="muted">لا يوجد أعضاء.</div>'}</div>`;
      back.classList.remove("hidden");
      content.onclick = async ev => {
        const nb = ev.target.closest("[data-nick]"); if (!nb) return;
        const nick = prompt(`الكنية الجديدة لـ ${nb.dataset.name} (فارغ = حذف الكنية):`, "");
        if (nick === null) return;
        try { await call("/api/remote/nickname", { session: sid(), threadID: chat.current, userID: nb.dataset.nick, text: nick.trim() }); note("تم تغيير الكنية."); back.classList.add("hidden"); } catch (err) { note(err.message, true); }
      };
    } catch (err) { note(err.message, true); }
  });

  $("#chatFilter").addEventListener("change", () => renderList($("#chatList")));
  $("#chatImage").addEventListener("change", async e => {
    const file = e.target.files[0]; e.target.value = "";
    if (!file || !chat.current) return;
    try {
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
      const cv = document.createElement("canvas"); cv.width = Math.round(bmp.width * scale); cv.height = Math.round(bmp.height * scale);
      cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height);
      const image = cv.toDataURL("image/jpeg", 0.82);
      await call("/api/remote/sendimage", { session: $("#msgSession").value, threadID: chat.current, text: "", image, replyTo: chat.replyTo || "" }); setReply(null);
      note("تم إرسال الصورة."); setTimeout(loadHistory, 1500);
    } catch (err) { note(err.message || "تعذر إرسال الصورة.", true); }
  });
  $("#msgSession").addEventListener("change", () => { chat.current = null; chat.errShown = false; loadThreads($("#msgSession").value, $("#chatList")); });

  $("#remReload").addEventListener("click", () => loadThreads($("#remSession").value, null, $("#remThread"), true));
  $("#remSession").addEventListener("change", () => loadThreads($("#remSession").value, null, $("#remThread")));
  $("#remRun").addEventListener("click", async () => {
    const threadID = $("#remThreadId").value.trim() || $("#remThread").value;
    const text = $("#remCommand").value.trim();
    if (!threadID || !text) return note("اختر المحادثة واكتب الأمر.", true);
    const t = chat.threads.find(x => x.id === threadID);
    $("#remRun").disabled = true;
    try {
      const d = await call("/api/remote/command", { session: $("#remSession").value, threadID, text, isGroup: t ? t.isGroup : true });
      $("#remResult").textContent = `تم إرسال الأمر: ${d.command}`;
      note("تم تنفيذ الأمر.");
    } catch (err) { $("#remResult").textContent = err.message; note(err.message, true); }
    finally { $("#remRun").disabled = false; }
  });

  async function loadFriends() {
    const box = $("#friendList");
    box.innerHTML = '<div class="muted chat-empty">جارٍ التحميل…</div>';
    try {
      const d = await call(`/api/remote/friends?session=${$("#friendSession").value}`);
      $("#friendCount").textContent = `${d.requests.length} طلب`;
      box.innerHTML = d.requests.length ? d.requests.map(r => `<div class="friend-row"><div><b>${esc(r.name)}</b><small>${esc(r.userID)}</small></div><div class="friend-actions"><button class="btn-accept" data-fa="accept" data-uid="${esc(r.userID)}">قبول</button><button class="btn-reject" data-fa="reject" data-uid="${esc(r.userID)}">رفض</button></div></div>`).join("") : '<div class="muted chat-empty">لا توجد طلبات صداقة.</div>';
    } catch (e) { box.innerHTML = `<div class="muted chat-empty">${esc(e.message)}</div>`; }
  }
  document.addEventListener("click", async e => {
    const b = e.target.closest("[data-fa]"); if (!b) return;
    b.disabled = true;
    try { await call("/api/remote/friendact", { session: $("#friendSession").value, userID: b.dataset.uid, act: b.dataset.fa }); note(b.dataset.fa === "accept" ? "تم قبول الطلب." : "تم رفض الطلب."); b.closest(".friend-row").remove(); }
    catch (err) { note(err.message, true); b.disabled = false; }
  });
  $("#friendsReload").addEventListener("click", loadFriends);
  $("#friendSession").addEventListener("change", loadFriends);

  document.addEventListener("felix:view", e => {
    if (e.detail === "friends") loadFriends();
    clearInterval(chat.timer);
    if (e.detail === "messenger") {
      loadThreads($("#msgSession").value, $("#chatList"));
      chat.timer = setInterval(() => { if (!document.hidden) loadHistory(); }, 4000);
    }
    if (e.detail === "remote") loadThreads($("#remSession").value, null, $("#remThread"));
  });
})();
