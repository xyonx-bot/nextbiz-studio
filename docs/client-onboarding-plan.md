# Client onboarding — final plan (Nov 27, 2026)

Lead → client → proposal → advance → project details → work starts.

```
Lead ──[Make client / + New client]──► client + first project
  ├─ AUTO  welcome email: "Thank you for choosing NextBiz Studio — your proposal is coming shortly" (+ portal login button)
  ├─ YOU   build the Proposal (features, price, advance %) → live preview → PDF → Send
  │          Quick:  proposal + advance payment in one email. Paying the advance = accepting.
  │          Review: proposal only → Accept (typed name) / Request changes → v2 … → on Accept the advance request goes out
  ├─ advance paid → proposal becomes the "Project Agreement" → Design stage unlocks (blocks_stage)
  ├─ AUTO  "Project details" form (our own form builder) → answers + files land on the project
  └─ work starts
```

## Decisions

| Question | Decision |
|---|---|
| Name of the document | **Proposal** while open, **Project Agreement** once accepted. One document, versions v1, v2… |
| "We sent it = accepted"? | No. **Paying the advance = acceptance** (stated on the document and the pay button). Review mode adds an explicit Accept. |
| Payment link in the same email? | Quick mode: yes, one email. Review mode: no, the advance request goes out automatically on Accept. |
| Payment link type | Not a raw Razorpay link: a one-time portal login link that opens the proposal with the existing Pay flow (receipts, UPI QR, webhook all reused). |
| Advance % | Default in Admin → Clients → Onboarding settings (50%). Editable per proposal; amount can be overridden. |
| Revisions | New version per edit after sending; old versions kept. Free until accepted; after that it is a "Revised agreement" that must be accepted again. "Notify client" tick box. (Phase 2) |
| Collecting details | Our own form builder in the portal, not Google Forms (answers + uploads land on the project; no Google API). (Phase 3) |
| PDF | Light, content-first layout (no dark cover bar). `@react-pdf/renderer` (pure JS). No headless Chrome — the VM has 12 GB and no swap. Noto Sans is bundled because it has the ₹ sign. |
| Phone clients | Email OR phone required. Preferred channel per client: email / WhatsApp / both. (Phase 4) |
| OTP | WhatsApp authentication template, not SMS (no DLT). Limits: 3/client/day + a monthly cap; long sessions; push to add email/password after first login. |
| WhatsApp layouts | Email keeps the designed layouts. WhatsApp uses ~6 short approved utility templates that link to the portal. |
| Which Meta app sends Studio WhatsApp | **NextBiz Automation** (private, own-assets app): add the WhatsApp product + a system-user token with access to WABA 2292191614683794 / +91 90887 27191. Send-only, so no webhook change; NextBiz One keeps the inbound webhook. Not NextBiz One's tenant token (public app under App Review; a reconnect there would break Studio silently). No new app needed. |

## Status (Nov 28, 2026)

All four phases are built on branch `feat/client-onboarding-phase1` (migrations 012–015), verified end to end on a scratch DB and on a copy of the beta DB. Not merged or deployed yet.

**WhatsApp needs a one-time Meta setup before it switches on** (code is ready; it stays off until then):
1. developers.facebook.com → NextBiz Automation app → Use cases → Add use case → "Connect with customers through WhatsApp". Connect it to the business portfolio that owns WABA 2292191614683794.
2. Business settings → System users → (existing system user) → Assign assets: the WABA (full control) and the NextBiz Automation app. Generate a token for that app with whatsapp_business_messaging + whatsapp_business_management, never expiring.
3. WhatsApp Manager → Message templates → create (language English `en`; utility ones: footer "NextBiz Studio", button "Visit website" → dynamic URL `https://nextbizstudio.com/portal/{{1}}`, sample `https://nextbizstudio.com/portal/l/abc123`):
   - `nbs_login_code` — Authentication, "Copy code" button, security recommendation on, expires in 15 minutes. ✅ approved Nov 28.
   - `nbs_project_update` — Utility: "Hi {{1}}, there's a new update on your project {{2}} with NextBiz Studio. Please open your client portal to see it."
   - `nbs_proposal_ready` — Utility: "Hi {{1}}, your proposal for {{2}} from NextBiz Studio is ready. The total is {{3}}. Please review it in your client portal."
   - `nbs_payment_due` — Utility: "Hi {{1}}, a payment of {{2}} is due for your project {{3}} with NextBiz Studio. You can pay by UPI, card or netbanking in your client portal."
   - `nbs_payment_received` — Utility: "Hi {{1}}, we have received your payment of {{2}} for your project {{3}}. Thank you! Your receipt is in your client portal."
   - Don't use an open-ended "Hi {{1}}, {{2}}" body: Meta moves it to Marketing (several times the price). The exact text lives in lib/whatsapp-templates.ts.
4. Put `WA_TOKEN` and `WA_PHONE_NUMBER_ID` (1431848400005573) in the Studio .env (and ~/workspaces/kira/repos/nextbiz-studio/.env so deploys keep them), then tick "Send WhatsApp messages" in Admin → Clients → Onboarding settings.

## Phases

1. **Done** — welcome email on Make client · Proposal builder + live preview + PDF · Quick mode send with the advance payment · proposal tab in the portal · paying the advance marks it accepted · Proposal defaults in settings.
2. **Done** — Review mode: Accept / Request changes, versions history, Notify toggle, revised agreement after acceptance.
3. **Done** — Form builder: templates, per-client edits, portal form with drafts + uploads, answers on the project, auto-send after the advance.
4. **Done (WhatsApp waits for the Meta setup above)** — Phone-only clients, preferred channel, WhatsApp templates (Meta approval ~1 day — submit early), WhatsApp OTP with limits.
