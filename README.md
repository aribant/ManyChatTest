# 🧠 FlowMind

**An agentic AI social-media automation platform — an LLM-native alternative to ManyChat.**

ManyChat automates messaging with **rigid keyword flow-charts**: *if the message
contains "price" → send this canned reply.* FlowMind replaces the flow-chart with
a **Claude-powered agent** that holds real conversations, grounds its answers in
your knowledge base, and **takes actions on its own** — capturing leads, tagging,
booking meetings, and escalating to a human — across every channel, from one
plain-language configuration.

This repo is a working MVP: a real server, a real agent runtime, a real database,
and a dashboard. Point it at an Anthropic API key and a Telegram bot and it
answers messages end-to-end.

---

## Why it exceeds ManyChat

| | ManyChat | FlowMind |
|---|---|---|
| Conversation logic | Hand-built keyword/flow trees | LLM agent that understands intent |
| Answering questions | Canned responses you pre-write | Grounded in your knowledge base at runtime |
| Taking action | Manual "actions" wired per node | Agent calls tools (capture lead, tag, book, escalate) on its own |
| Building a CRM | Manual field mapping | Contact profile & tags built automatically from conversation |
| Maintenance | Re-wire flows as needs change | Edit a paragraph of persona/goals/guardrails |
| Channels | Per-channel flows | One agent persona serves every channel |
| Guardrails | Implicit in flow design | Explicit, enforced ("never invent prices; hand off when unsure") |

---

## Architecture

```
 Inbound (Telegram / IG / WhatsApp / Messenger / SMS / web)
        │
        ▼
  Channel adapters  ──►  Conversation service  ──►  Agent engine (Claude + tools)
  (normalize msg)        (persist, route,            │  loops: think → call tools → reply
                          human-handoff)             ▼
                                              Tools: search_knowledge_base,
                                                     capture_lead, set_attribute,
                                                     add_tag, schedule_meeting,
                                                     escalate_to_human
        ▲                                            │
        └──────────  Reply delivered  ◄──────────────┘
                     SQLite: contacts · conversations · messages · tags · KB · meetings
                     Dashboard (Playground · Inbox · CRM · KB · Agent · Broadcast)
```

- **`src/agent/`** — the agent brain. `engine.ts` runs a manual tool-use loop
  against the Claude Messages API (adaptive thinking); `tools.ts` is the action
  surface; `prompt.ts` builds the system prompt from your persona + live contact.
- **`src/channels/`** — a `ChannelAdapter` interface with real Telegram and
  Instagram (Meta Graph API) connectors and a registry. New platforms = one
  small adapter.
- **`src/services/conversation.ts`** — the core pipeline: normalize → persist →
  run agent → deliver → (or stay silent during human handoff).
- **`src/server/`** — Express: `/webhooks/*` (inbound) and `/api/*` (dashboard).
- **`src/db/`** — zero-config SQLite; auto-built CRM, KB, and conversation store.
- **`src/public/`** — the dashboard SPA (no build step).

---

## Quick start

```bash
npm install
cp .env.example .env        # add ANTHROPIC_API_KEY (and optionally a Telegram token)
npm run seed                # load a demo knowledge base
npm run dev                 # http://localhost:3000
```

Open **http://localhost:3000** → the **Playground** tab and chat with the agent.
Watch it capture your details, tag you, and search the KB in the **Agent actions**
panel, then see the contact appear under **Contacts**.

> No key yet? The server still boots, records inbound messages, and serves the
> dashboard — only the agent reply step needs the key.

### Connect Telegram (real channel)

1. Create a bot with [@BotFather](https://t.me/BotFather), copy the token into
   `TELEGRAM_BOT_TOKEN`.
2. Expose your server publicly (e.g. `ngrok http 3000`) and set `PUBLIC_URL`.
3. Restart — FlowMind registers the webhook automatically. Message your bot.

### Connect Instagram DMs (official Meta Graph API)

FlowMind speaks to Instagram directly — webhook handshake, HMAC-verified
deliveries, profile enrichment, and outbound sends (long replies are chunked to
Instagram's 1000-char limit automatically).

1. **Meta app** — create an app of type *Business* at
   [developers.facebook.com](https://developers.facebook.com) and add the
   **Instagram** product.
2. **Connect the account** — link a *professional* (business/creator) Instagram
   account and generate an access token with `instagram_business_basic` and
   `instagram_business_manage_messages`. Put it in `IG_ACCESS_TOKEN`.
3. **App secret** — copy *App settings → Basic → App secret* into
   `META_APP_SECRET`. Deliveries whose `X-Hub-Signature-256` doesn't match are
   rejected with 401.
4. **Webhook** — in the app's Instagram webhook config, subscribe to the
   **`messages`** field with:
   - Callback URL: `PUBLIC_URL/webhooks/instagram`
   - Verify token: any string you invent — same value in `IG_VERIFY_TOKEN`
5. Restart FlowMind, click **Verify and save** in the Meta dashboard (FlowMind
   answers the `hub.challenge` handshake), and DM your Instagram account.

Notes: Instagram enforces a **24-hour messaging window** — the bot can reply to
people who messaged it within the last 24h (this also constrains Broadcasts).
In Meta *Development mode*, only app-role users (testers/admins) can DM the bot;
switch the app to *Live* after review for the public. If you use the
Facebook-Login-for-Business path instead, set
`IG_GRAPH_BASE=https://graph.facebook.com/v23.0` and use your Page token.

### Connect WhatsApp / Messenger / SMS

Relay normalized messages to the generic ingest endpoint and forward the reply:

```bash
curl -X POST $PUBLIC_URL/webhooks/ingest \
  -H 'Content-Type: application/json' \
  -H "x-flowmind-secret: $INGEST_SECRET" \
  -d '{"channel":"instagram","channel_user_id":"user_123","name":"Jo","text":"do you have a free trial?"}'
# → { "reply": "...", "handled_by_human": false, "events": [...] }
```

---

## Dashboard

- **Playground** — chat as a visitor; see every agent action live.
- **Inbox** — every conversation; jump in as a human, or return a handoff to the bot.
- **Contacts** — the CRM the agent builds automatically (fields, tags, attributes).
- **Knowledge** — the articles the agent grounds answers in.
- **Agent** — persona, goals, and guardrails in plain language (no flow charts).
- **Broadcast** — message any tag segment the agent created.

---

## Configuration

All via `.env` (see `.env.example`): `AGENT_MODEL` (default `claude-opus-4-8`),
`AGENT_EFFORT` (`low`/`medium`/`high`/`max` — lower is snappier/cheaper),
`DATABASE_PATH`, channel credentials.

## Tests

```bash
npm test        # repo + tool logic (no API key needed)
npm run typecheck
```

---

## Roadmap (production hardening)

- Swap keyword KB search for embeddings/vector retrieval (RAG).
- Official WhatsApp/Messenger Graph API adapters (Instagram is done ✅).
- Multi-tenant workspaces, auth, and role-based dashboard access.
- Streaming replies and typing indicators.
- Scheduled/drip broadcasts and A/B testing of personas.
- Real calendar integration for `schedule_meeting`; webhooks/CRM sync out.
- Observability: per-conversation traces, cost, and tool-call analytics.

> Note: this is an MVP foundation intended to be extended, not a hardened
> production deployment. Treat the generic ingest secret and Telegram token as
> real credentials and serve behind HTTPS.
