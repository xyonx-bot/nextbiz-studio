/**
 * The proposal / agreement as a web page — admin live preview + client portal.
 * Pure (no hooks, no server imports). The PDF (lib/proposal-pdf.tsx) follows the same layout.
 * Styles: styles/proposal.css (scoped .pdoc).
 */
import {
  acceptText, balanceOf, docKind, fmtDate, fmtMoney, itemsTotal, lines, proposalNo,
  type ProposalFields, type ProposalParty, type ProposalStatus,
} from "@/lib/proposals-core";

export interface DocMeta {
  number: number | null; version: number; status: ProposalStatus; date: string | null;
  accepted_at?: string | null; accepted_via?: "payment" | "click" | "studio" | null; accepted_name?: string | null;
}

export function ProposalDoc({ f, party, meta }: { f: ProposalFields; party: ProposalParty; meta: DocMeta }) {
  const kind = docKind(meta.status);
  const priced = itemsTotal(f.items) != null;
  const balance = balanceOf(f);
  const revised = f.prior_paid > 0;
  const excluded = lines(f.excluded);
  const terms = lines(f.terms);
  const no = meta.number ? `${proposalNo(meta.number)}${meta.version > 1 ? ` · v${meta.version}` : ""}` : "Draft";
  const cells: [string, string][] = [
    ["Prepared for", `${party.clientName}${party.business ? `, ${party.business}` : ""}`],
    ["Reference", no],
    ["Date", fmtDate(meta.date ?? new Date().toISOString())],
    meta.status === "accepted" ? ["Accepted", fmtDate(meta.accepted_at)] : ["Valid until", f.valid_until ? fmtDate(f.valid_until) : "—"],
  ];
  const accept = acceptText({
    status: meta.status, mode: f.mode, prior_paid: f.prior_paid, advance_amount: f.advance_amount, currency: f.currency,
    accepted_at: meta.accepted_at ?? null, accepted_via: meta.accepted_via ?? null, accepted_name: meta.accepted_name ?? null,
  });
  return (
    <article className="pdoc" aria-label={kind}>
      <header className="pdoc-head">
        <div className="pdoc-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/nb-logo-web.png" alt="" />
          <span>NextBiz Studio</span>
        </div>
        <span className="pdoc-tag">{kind} · {no}</span>
      </header>

      <section className="pdoc-title">
        <small>{kind}</small>
        <h1>{f.title || "Untitled project"}</h1>
        {f.intro.trim() && f.intro.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}
      </section>

      {f.change_note.trim() && meta.version > 1 && meta.status !== "accepted" && <p className="pdoc-change"><b>What changed in version {meta.version}:</b> {f.change_note}</p>}

      <dl className="pdoc-meta">
        {cells.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>

      <section className="pdoc-sec">
        <h2>What we&apos;ll deliver</h2>
        <table className="pdoc-items">
          <tbody>
            {f.items.map((it, i) => (
              <tr key={i}>
                <td className="n">{String(i + 1).padStart(2, "0")}</td>
                <td><b>{it.title}</b>{it.detail && <span>{it.detail}</span>}</td>
                {priced && <td className={it.amount != null ? "amt" : "amt incl"}>{it.amount != null ? fmtMoney(it.amount, f.currency) : "Included"}</td>}
              </tr>
            ))}
            {f.items.length === 0 && <tr><td colSpan={3} className="pdoc-empty">No items yet.</td></tr>}
          </tbody>
        </table>
      </section>

      <div className="pdoc-pricewrap">
        <dl className="pdoc-price">
          {revised && <div><dt>Already paid</dt><dd>{fmtMoney(f.prior_paid, f.currency)}</dd></div>}
          {f.advance_amount > 0 && <div><dt>{revised ? "Due on acceptance" : `Advance to start (${f.advance_pct}%)`}</dt><dd>{fmtMoney(f.advance_amount, f.currency)}</dd></div>}
          {(f.advance_amount > 0 || revised) && balance > 0 && <div><dt>Balance</dt><dd>{fmtMoney(balance, f.currency)}</dd></div>}
          <div className="total"><dt>Total</dt><dd>{fmtMoney(f.total, f.currency)}</dd></div>
        </dl>
        {f.balance_note.trim() && balance > 0 && <p className="pdoc-note">{f.balance_note}</p>}
      </div>

      <p className={`pdoc-accept${meta.status === "accepted" ? " done" : ""}`}>{accept}</p>

      {(f.timeline.trim() || excluded.length > 0) && (
        <div className={f.timeline.trim() && excluded.length > 0 ? "pdoc-cols" : "pdoc-one"}>
          {f.timeline.trim() && <section className="pdoc-sec"><h2>Timeline</h2><p>{f.timeline}</p></section>}
          {excluded.length > 0 && <section className="pdoc-sec"><h2>Not included</h2><ul className="pdoc-list">{excluded.map((l, i) => <li key={i}>{l}</li>)}</ul></section>}
        </div>
      )}

      {terms.length > 0 && (
        <section className="pdoc-sec pdoc-terms"><h2>Terms</h2><ol>{terms.map((t, i) => <li key={i}>{t}</li>)}</ol></section>
      )}

      <footer className="pdoc-foot">NextBiz Studio · nextbizstudio.com · hello@nextbizstudio.com · +91 98836 08843</footer>
    </article>
  );
}
