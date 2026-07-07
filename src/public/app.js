const $ = (s) => document.querySelector(s);
const api = (p, opts) => fetch("/api" + p, opts).then((r) => r.json());
const post = (p, body) =>
  api(p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

const esc = (s) =>
  String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

// ---- Tabs ----
document.querySelectorAll("#tabs button").forEach((b) =>
  b.addEventListener("click", () => {
    document.querySelectorAll("#tabs button").forEach((x) => x.classList.remove("active"));
    document.querySelectorAll(".tab").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    $("#" + b.dataset.tab).classList.add("active");
    load(b.dataset.tab);
  }),
);

async function refreshStats() {
  const s = await api("/stats");
  $("#stats").innerHTML = Object.entries(s)
    .map(([k, v]) => `${k}: <b>${v}</b>`)
    .join(" · ");
}

// ---- Playground ----
const pgMessages = $("#pg-messages");
function pgAdd(role, text) {
  const d = document.createElement("div");
  d.className = "msg " + role;
  d.innerHTML = `<div class="who">${role === "user" ? "You" : "Agent"}</div>${esc(text)}`;
  pgMessages.appendChild(d);
  pgMessages.scrollTop = pgMessages.scrollHeight;
}
$("#pg-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = $("#pg-input").value.trim();
  if (!text) return;
  $("#pg-input").value = "";
  pgAdd("user", text);
  const r = await post("/playground", { text });
  if (r.reply) pgAdd("assistant", r.reply);
  if (r.handledByHuman) pgAdd("assistant", "(this contact is in human handoff — bot stayed silent)");
  const ev = $("#pg-events");
  (r.events || []).forEach((x) => {
    const li = document.createElement("li");
    li.textContent = x;
    ev.prepend(li);
  });
  refreshStats();
});

// ---- Inbox ----
let selectedConv = null;
async function loadInbox() {
  const list = await api("/conversations");
  $("#conv-list").innerHTML = list
    .map(
      (c) => `<li data-id="${c.id}" class="${c.id === selectedConv ? "sel" : ""}">
        <div class="name">${esc(c.contact_name || "Unknown")} <span class="pill">${c.channel}</span></div>
        <div class="sub">${c.status}</div></li>`,
    )
    .join("") || `<li class="sub">No conversations yet.</li>`;
  document.querySelectorAll("#conv-list li[data-id]").forEach((li) =>
    li.addEventListener("click", () => openConv(li.dataset.id)),
  );
}
async function openConv(id) {
  selectedConv = id;
  const { contact, messages } = await api("/conversations/" + id);
  document.querySelectorAll("#conv-list li").forEach((li) =>
    li.classList.toggle("sel", li.dataset.id === id),
  );
  const handoff = contact.status === "human_handoff";
  $("#conv-header").innerHTML =
    `<h3>${esc(contact.name || "Unknown")} <span class="pill ${handoff ? "warn" : ""}">${contact.status}</span></h3>` +
    (contact.email ? `<div class="sub">${esc(contact.email)}</div>` : "") +
    contact.tags.map((t) => `<span class="pill">${esc(t)}</span>`).join("") +
    (handoff ? ` <button class="link" id="return-bot">↩ return to bot</button>` : "");
  $("#conv-messages").innerHTML = messages
    .map(
      (m) =>
        `<div class="msg ${m.role === "user" ? "user" : "assistant"}"><div class="who">${
          m.role === "user" ? "Visitor" : m.meta.by === "human" ? "Human agent" : "Agent"
        }</div>${esc(m.content)}</div>`,
    )
    .join("");
  $("#conv-form").style.display = "flex";
  const rb = $("#return-bot");
  if (rb) rb.addEventListener("click", async () => { await post(`/conversations/${id}/return-to-bot`, {}); openConv(id); });
}
$("#conv-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = $("#conv-input").value.trim();
  if (!text || !selectedConv) return;
  $("#conv-input").value = "";
  await post(`/conversations/${selectedConv}/reply`, { text });
  openConv(selectedConv);
});

// ---- Contacts ----
async function loadContacts() {
  const rows = await api("/contacts");
  $("#contact-list").innerHTML = rows.length
    ? `<table><tr><th>Name</th><th>Channel</th><th>Email</th><th>Status</th><th>Tags</th><th>Attributes</th></tr>${rows
        .map(
          (c) => `<tr>
            <td>${esc(c.name || "—")}</td>
            <td>${esc(c.channel)}</td>
            <td>${esc(c.email || "—")}</td>
            <td>${esc(c.status)}</td>
            <td>${c.tags.map((t) => `<span class="pill">${esc(t)}</span>`).join("")}</td>
            <td>${Object.entries(c.attributes).map(([k, v]) => `<span class="pill">${esc(k)}: ${esc(v)}</span>`).join("")}</td>
          </tr>`,
        )
        .join("")}</table>`
    : `<p class="muted">No contacts yet — chat in the Playground to create one.</p>`;
}

// ---- Knowledge base ----
async function loadKb() {
  const rows = await api("/kb");
  $("#kb-list").innerHTML = rows
    .map(
      (a) => `<div class="card kb-item">
        <div><b>${esc(a.title)}</b><div class="body">${esc(a.body)}</div></div>
        <button class="link" data-del="${a.id}">delete</button></div>`,
    )
    .join("") || `<p class="muted">No articles yet.</p>`;
  document.querySelectorAll("[data-del]").forEach((b) =>
    b.addEventListener("click", async () => { await api("/kb/" + b.dataset.del, { method: "DELETE" }); loadKb(); }),
  );
}
$("#kb-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  await post("/kb", {
    title: $("#kb-title").value,
    body: $("#kb-body").value,
    keywords: $("#kb-keywords").value,
  });
  $("#kb-title").value = $("#kb-body").value = $("#kb-keywords").value = "";
  loadKb();
  refreshStats();
});

// ---- Agent settings ----
async function loadSettings() {
  const s = await api("/settings");
  $("#s-persona").value = s.persona;
  $("#s-goals").value = s.goals;
  $("#s-guardrails").value = s.guardrails;
}
$("#settings-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  await api("/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      persona: $("#s-persona").value,
      goals: $("#s-goals").value,
      guardrails: $("#s-guardrails").value,
    }),
  });
  alert("Saved");
});

// ---- Broadcast ----
$("#bc-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const r = await post("/broadcast", { tag: $("#bc-tag").value, text: $("#bc-text").value });
  $("#bc-result").textContent = `Matched ${r.matched} contact(s), delivered ${r.delivered}.`;
});

function load(tab) {
  if (tab === "inbox") loadInbox();
  if (tab === "contacts") loadContacts();
  if (tab === "kb") loadKb();
  if (tab === "agent") loadSettings();
}

refreshStats();
setInterval(refreshStats, 8000);
