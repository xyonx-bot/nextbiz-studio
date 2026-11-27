"use client";

import { useActionState, useState } from "react";
import { acceptProposalAction, requestChangesAction, type ProposalFormState } from "@/app/portal/proposal-actions";

const Msg = ({ s }: { s: ProposalFormState }) => (s?.error ? <p className="ca-err" role="alert">{s.error}</p> : s?.ok ? <p className="ca-ok" role="status">{s.ok}</p> : null);

/** Review mode: Accept (typed name + tick) or Ask for changes. */
export function ProposalReview({ id, name, revised }: { id: string; name: string; revised: boolean }) {
  const [acc, accept, accepting] = useActionState<ProposalFormState, FormData>(acceptProposalAction, null);
  const [chg, change, changing] = useActionState<ProposalFormState, FormData>(requestChangesAction, null);
  const [view, setView] = useState<"accept" | "changes">("accept");
  return (
    <section className="ca-card pui-review">
      <div className="ca-row">
        <button type="button" className={`ca-btn${view === "accept" ? " pri" : ""}`} onClick={() => setView("accept")}>Accept</button>
        <button type="button" className={`ca-btn${view === "changes" ? " pri" : ""}`} onClick={() => setView("changes")}>Ask for changes</button>
      </div>
      {view === "accept" ? (
        <form action={accept} className="ca-form">
          <input type="hidden" name="id" value={id} />
          <label className="ca-f"><span>Your full name</span><input name="name" defaultValue={name} required autoComplete="name" /></label>
          <label className="ca-check"><input type="checkbox" name="agree" required /> I accept this {revised ? "revised agreement" : "proposal"}, including its price and terms.</label>
          <Msg s={acc} />
          <div className="ca-row"><button className="ca-btn pri" type="submit" disabled={accepting}>{accepting ? "Accepting…" : "Accept"}</button></div>
        </form>
      ) : (
        <form action={change} className="ca-form">
          <input type="hidden" name="id" value={id} />
          <label className="ca-f"><span>What would you like to change?</span><textarea name="body" rows={4} required placeholder="e.g. Can we drop the blog and add a booking form instead?" /></label>
          <Msg s={chg} />
          <div className="ca-row"><button className="ca-btn pri" type="submit" disabled={changing}>{changing ? "Sending…" : "Send to the studio"}</button></div>
        </form>
      )}
    </section>
  );
}
