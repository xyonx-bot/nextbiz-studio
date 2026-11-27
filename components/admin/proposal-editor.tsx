"use client";

import { useActionState, useMemo, useState } from "react";
import { saveProposalAction, sendProposalAction, type ProposalState } from "@/app/admin/clients/proposal-actions";
import { ProposalDoc } from "@/components/proposal/doc";
import {
  advanceFor, fmtMoney, itemsTotal, parseMajor, toMajorString,
  type ProposalCurrency, type ProposalFields, type ProposalItem, type ProposalParty,
} from "@/lib/proposals-core";

type Row = { title: string; detail: string; amount: string };
const Msg = ({ s }: { s: ProposalState }) => (s?.error ? <p className="ca-err" role="alert">{s.error}</p> : s?.ok ? <p className="ca-ok" role="status">{s.ok}</p> : null);

export function ProposalEditor({ id, projectId, number, version, initial, party, email, portalOn }: {
  id: string; projectId: string; number: number; version: number; initial: ProposalFields; party: ProposalParty; email: string; portalOn: boolean;
}) {
  const revised = initial.prior_paid > 0;
  const [mode, setMode] = useState(revised ? "review" : initial.mode);
  const [changeNote, setChangeNote] = useState(initial.change_note);
  const [title, setTitle] = useState(initial.title);
  const [intro, setIntro] = useState(initial.intro);
  const [rows, setRows] = useState<Row[]>(initial.items.length ? initial.items.map((i) => ({ title: i.title, detail: i.detail, amount: toMajorString(i.amount) })) : [{ title: "", detail: "", amount: "" }]);
  const [excluded, setExcluded] = useState(initial.excluded);
  const [timeline, setTimeline] = useState(initial.timeline);
  const [terms, setTerms] = useState(initial.terms);
  const [currency, setCurrency] = useState<ProposalCurrency>(initial.currency);
  const [total, setTotal] = useState(toMajorString(initial.total || null));
  const [pct, setPct] = useState(String(initial.advance_pct));
  const [advTouched, setAdvTouched] = useState(revised || initial.advance_amount !== advanceFor(initial.total, initial.advance_pct));
  const [adv, setAdv] = useState(toMajorString(initial.advance_amount || null));
  const [balanceNote, setBalanceNote] = useState(initial.balance_note);
  const [validUntil, setValidUntil] = useState(initial.valid_until ?? "");
  const [saved, save, saving] = useActionState<ProposalState, FormData>(saveProposalAction, null);
  const [sent, send, sending] = useActionState<ProposalState, FormData>(sendProposalAction, null);

  const items: ProposalItem[] = useMemo(() => rows.filter((r) => r.title.trim()).map((r) => ({ title: r.title.trim(), detail: r.detail.trim(), amount: parseMajor(r.amount) })), [rows]);
  const totalMinor = parseMajor(total) ?? 0;
  const pctNum = Math.min(100, Math.max(0, Math.round(Number(pct) || 0)));
  const advMinor = advTouched ? (parseMajor(adv) ?? 0) : advanceFor(totalMinor, pctNum);
  const sum = itemsTotal(items);
  const fields: ProposalFields = {
    mode, change_note: changeNote, prior_paid: initial.prior_paid,
    title, intro, items, excluded, timeline, terms, currency, total: totalMinor, advance_pct: pctNum, advance_amount: advMinor, balance_note: balanceNote, valid_until: validUntil || null,
  };
  const setRow = (i: number, k: keyof Row, v: string) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const move = (i: number, d: -1 | 1) => setRows((r) => { const n = [...r]; const j = i + d; if (j < 0 || j >= n.length) return r; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const busy = saving || sending;

  return (
    <div className="pe">
      <form className="ca-card ca-form" action={save}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="project" value={projectId} />
        <input type="hidden" name="items" value={JSON.stringify(items)} />
        <input type="hidden" name="advance_amount" value={toMajorString(advMinor)} />

        {revised ? (
          <p className="ca-banner">Revised agreement: {fmtMoney(initial.prior_paid, currency)} is already paid. The client accepts the new version online. Set an amount in “Due on acceptance” only if the change costs more now.</p>
        ) : (
          <div className="ca-f"><span>How the client accepts</span>
            <input type="hidden" name="mode" value={mode} />
            <label className="ca-check"><input type="radio" name="mode_pick" checked={mode === "quick"} onChange={() => setMode("quick")} /> <b>Quick</b>: paying the advance = accepting (small businesses, verbal OK)</label>
            <label className="ca-check"><input type="radio" name="mode_pick" checked={mode === "review"} onChange={() => setMode("review")} /> <b>Review</b>: they read it, then Accept or Ask for changes; the advance request goes out after they accept</label>
          </div>
        )}
        {revised && <input type="hidden" name="mode" value="review" />}
        {version > 1 && <label className="ca-f"><span>What changed in this version <small>shown to the client</small></span><textarea name="change_note" rows={2} value={changeNote} onChange={(e) => setChangeNote(e.target.value)} placeholder="e.g. Added WhatsApp order alerts, total updated to ₹30,000." /></label>}
        <label className="ca-f"><span>Title</span><input name="title" value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="e.g. Mellowmoon online store" /></label>
        <label className="ca-f"><span>Summary <small>optional · a short paragraph about the project</small></span><textarea name="intro" rows={3} value={intro} onChange={(e) => setIntro(e.target.value)} /></label>

        <div className="ca-f"><span>Features &amp; deliverables</span>
          {rows.map((r, i) => (
            <div className="pe-item" key={i}>
              <div className="ca-row">
                <input className="ca-in" aria-label={`Feature ${i + 1}`} placeholder="Feature, e.g. Product catalogue (up to 50 items)" value={r.title} onChange={(e) => setRow(i, "title", e.target.value)} />
                <input className="ca-in pe-amt" aria-label={`Price for feature ${i + 1}`} inputMode="decimal" placeholder="Price (opt.)" value={r.amount} onChange={(e) => setRow(i, "amount", e.target.value)} />
              </div>
              <input className="ca-in" aria-label={`Details for feature ${i + 1}`} placeholder="Details (optional)" value={r.detail} onChange={(e) => setRow(i, "detail", e.target.value)} />
              <div className="ca-row">
                <button type="button" className="ca-x" onClick={() => move(i, -1)} disabled={i === 0}>↑ Up</button>
                <button type="button" className="ca-x" onClick={() => move(i, 1)} disabled={i === rows.length - 1}>↓ Down</button>
                <button type="button" className="ca-x" onClick={() => setRows((x) => (x.length > 1 ? x.filter((_, j) => j !== i) : [{ title: "", detail: "", amount: "" }]))}>Remove</button>
              </div>
            </div>
          ))}
          <div className="ca-row"><button type="button" className="ca-btn" onClick={() => setRows((r) => [...r, { title: "", detail: "", amount: "" }])}>+ Add feature</button></div>
          <small>Leave prices empty to show one total only. Priced lines show “Included” for the unpriced ones.</small>
        </div>

        <label className="ca-f"><span>Not included <small>one per line</small></span><textarea name="excluded" rows={4} value={excluded} onChange={(e) => setExcluded(e.target.value)} /></label>
        <label className="ca-f"><span>Timeline <small>optional</small></span><textarea name="timeline" rows={2} value={timeline} onChange={(e) => setTimeline(e.target.value)} placeholder="e.g. About 3 weeks from the day we receive the advance and your content." /></label>

        <div className="ca-f"><span>Price</span>
          <div className="pe-money">
            <label className="ca-f"><span>Total</span><input name="total" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} placeholder="25000" /></label>
            <label className="ca-f"><span>Advance %</span><input name="advance_pct" inputMode="numeric" value={pct} disabled={revised} onChange={(e) => { setPct(e.target.value); setAdvTouched(false); }} /></label>
            <label className="ca-f"><span>{revised ? "Due on acceptance" : "Advance amount"}</span><input inputMode="decimal" value={advTouched ? adv : toMajorString(advMinor)} onChange={(e) => { setAdv(e.target.value); setAdvTouched(true); }} /></label>
          </div>
          <div className="ca-row">
            <select className="ca-in" name="currency" value={currency} onChange={(e) => setCurrency(e.target.value === "USD" ? "USD" : "INR")} aria-label="Currency"><option value="INR">INR ₹</option><option value="USD">USD $</option></select>
            {sum != null && sum !== totalMinor && <button type="button" className="ca-btn" onClick={() => setTotal(toMajorString(sum))}>Use the sum of prices ({fmtMoney(sum, currency)})</button>}
            {advTouched && <button type="button" className="ca-x" onClick={() => setAdvTouched(false)}>Back to {pctNum}%</button>}
          </div>
          <small>{revised ? `Total ${fmtMoney(totalMinor, currency)} − already paid ${fmtMoney(initial.prior_paid, currency)} − due now ${fmtMoney(advMinor, currency)} = balance ${fmtMoney(Math.max(0, totalMinor - initial.prior_paid - advMinor), currency)}.`
            : mode === "quick" ? `Sending creates an advance request of ${fmtMoney(advMinor, currency)} that holds the Design stage until it's paid. Advance 0% = no payment request.`
              : `The advance request of ${fmtMoney(advMinor, currency)} goes out when the client accepts. Advance 0% = no payment request.`}</small>
        </div>
        <label className="ca-f"><span>Balance note</span><input name="balance_note" value={balanceNote} onChange={(e) => setBalanceNote(e.target.value)} /></label>
        <label className="ca-f"><span>Valid until <small>optional</small></span><input name="valid_until" type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} /></label>
        <label className="ca-f"><span>Terms <small>one per line · defaults in Onboarding settings</small></span><textarea name="terms" rows={8} value={terms} onChange={(e) => setTerms(e.target.value)} /></label>

        <div className="ca-f"><span>Send</span>
          <label className="ca-check"><input type="checkbox" name="email" defaultChecked /> {version > 1 ? "Notify the client" : "Email it"} ({email})</label>
          <label className="ca-check"><input type="checkbox" name="attach" defaultChecked /> Attach the PDF</label>
          {!portalOn && <small>Portal access is off for this client, so the email won&apos;t have the “View &amp; pay” button.</small>}
        </div>
        <Msg s={saved} /><Msg s={sent} />
        <div className="ca-row">
          <button className="ca-btn" type="submit" disabled={busy}>{saving ? "Saving…" : "Save draft"}</button>
          <button className="ca-btn pri" type="submit" formAction={send} disabled={busy}
            onClick={(e) => { if (!confirm(`Send ${version > 1 ? `version ${version} of ` : ""}this proposal to ${party.clientName}?${advMinor > 0 && mode === "quick" ? `\n\nThis asks for an advance of ${fmtMoney(advMinor, currency)}.` : ""}`)) e.preventDefault(); }}>
            {sending ? "Sending…" : version > 1 ? `Send version ${version}` : "Send to client"}
          </button>
          <a className="ca-btn" href={`/portal/proposals/${id}/pdf`} target="_blank" rel="noreferrer" title="PDF of the last saved draft">PDF preview</a>
        </div>
      </form>

      <div className="pe-preview" aria-label="Live preview">
        <ProposalDoc f={fields} party={party} meta={{ number, version, status: "draft", date: null }} />
      </div>
    </div>
  );
}
