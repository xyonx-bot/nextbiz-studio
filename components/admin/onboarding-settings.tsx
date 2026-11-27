"use client";

import { useActionState } from "react";
import { saveOnboardingSettingsAction, type ProposalState } from "@/app/admin/clients/proposal-actions";
import type { ProposalSettings } from "@/lib/proposals-core";
import type { WhatsAppSettings } from "@/lib/whatsapp";
import { WA_KINDS, WA_TEMPLATES } from "@/lib/whatsapp-templates";

export function OnboardingSettingsForm({ v, templates, wa, waKeys, usage }: {
  v: ProposalSettings; templates: { id: string; name: string }[]; wa: WhatsAppSettings; waKeys: boolean; usage: { otp: number; notify: number; failed: number };
}) {
  const [state, act, busy] = useActionState<ProposalState, FormData>(saveOnboardingSettingsAction, null);
  return (
    <form action={act} className="ca-form">
      <section className="ca-card">
        <h2>Welcome email</h2>
        <p className="ca-sub">Goes out when you make someone a client (you can untick it each time). Use {"{first_name}"}, {"{name}"}, {"{project}"} or {"{business}"}. A “Open my client portal” button is added below the text.</p>
        <label className="ca-check"><input type="checkbox" name="welcomeEnabled" defaultChecked={v.welcome.enabled} /> Ticked by default on the new-client form</label>
        <label className="ca-f"><span>Subject</span><input name="welcomeSubject" defaultValue={v.welcome.subject} required /></label>
        <label className="ca-f"><span>Heading</span><input name="welcomeHeading" defaultValue={v.welcome.heading} /></label>
        <label className="ca-f"><span>Message</span><textarea name="welcomeBody" rows={10} defaultValue={v.welcome.body} required /></label>
      </section>

      <section className="ca-card">
        <h2>Proposal defaults</h2>
        <p className="ca-sub">Every new proposal starts with these. You can change them on each proposal before sending.</p>
        <label className="ca-f"><span>Default way to accept</span>
          <select name="defaultMode" defaultValue={v.defaultMode}>
            <option value="quick">Quick: paying the advance = accepting</option>
            <option value="review">Review: the client accepts online, then pays</option>
          </select><small>You can switch it on each proposal.</small></label>
        <div className="ca-two">
          <label className="ca-f"><span>Advance %</span><input name="advancePct" inputMode="numeric" defaultValue={v.advancePct} /><small>Asked when the proposal is sent. 0 = no advance.</small></label>
          <label className="ca-f"><span>Valid for (days)</span><input name="validityDays" inputMode="numeric" defaultValue={v.validityDays} /><small>0 = no “valid until” date.</small></label>
        </div>
        <label className="ca-f"><span>Balance note</span><input name="balanceNote" defaultValue={v.balanceNote} /></label>
        <label className="ca-f"><span>Not included <small>one per line</small></span><textarea name="excluded" rows={5} defaultValue={v.excluded} /></label>
        <label className="ca-f"><span>Terms <small>one per line</small></span><textarea name="terms" rows={12} defaultValue={v.terms} /></label>
      </section>

      <section className="ca-card">
        <h2>Project details form</h2>
        <p className="ca-sub">Sent automatically once the advance is paid (or when they accept, if there&apos;s no advance). Only the first form per project; you can always send more by hand. Edit templates in Clients → Forms.</p>
        <label className="ca-f"><span>Form to send</span>
          <select name="autoFormTemplateId" defaultValue={v.autoFormTemplateId ?? ""}>
            <option value="">Don&apos;t send automatically</option>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select></label>
      </section>

      <section className="ca-card">
        <div className="ca-row ca-between"><h2>WhatsApp</h2>
          <span className={`ca-tag ${waKeys && wa.enabled ? "ok" : "off"}`}>{!waKeys ? "Keys not set on the server" : wa.enabled ? "On" : "Off"}</span></div>
        <p className="ca-sub">For clients who use WhatsApp: login codes and the key updates (welcome, proposal, payments, forms), each with a button into their portal. Every message costs money, so email stays the default and the limits below cap it. Sent from +91 90887 27191 through the NextBiz Automation app (server env WA_TOKEN and WA_PHONE_NUMBER_ID).</p>
        <label className="ca-check"><input type="checkbox" name="waEnabled" defaultChecked={wa.enabled} /> Send WhatsApp messages{!waKeys ? " (needs the keys on the server first)" : ""}</label>
        <div className="ca-two">
          <label className="ca-f"><span>Login code template <small>authentication</small></span><input name="waOtpTemplate" defaultValue={wa.otpTemplate} /></label>
          <label className="ca-f"><span>Template language</span><input name="waLanguage" defaultValue={wa.language} /><small>e.g. en, en_US — must match the templates</small></label>
        </div>
        {WA_KINDS.map((k) => (
          <label key={k} className="ca-f"><span>{WA_TEMPLATES[k].label} template <small>utility</small></span>
            <input name={`waTpl_${k}`} defaultValue={wa.templates[k]} /><small>Body: {WA_TEMPLATES[k].body}</small></label>
        ))}
        <div className="ca-two">
          <label className="ca-f"><span>Login codes per client per day</span><input name="waOtpDay" inputMode="numeric" defaultValue={wa.otpPerClientPerDay} /></label>
        </div>
        <div className="ca-two">
          <label className="ca-f"><span>Login codes per month (all clients)</span><input name="waOtpMonth" inputMode="numeric" defaultValue={wa.otpPerMonth} /></label>
          <label className="ca-f"><span>Updates per month (all clients)</span><input name="waNotifyMonth" inputMode="numeric" defaultValue={wa.notifyPerMonth} /></label>
        </div>
        <p className="ca-sub">This month: {usage.otp} login codes · {usage.notify} updates{usage.failed ? ` · ${usage.failed} failed` : ""}.</p>
      </section>

      {state?.error && <p className="ca-err" role="alert">{state.error}</p>}
      {state?.ok && <p className="ca-ok" role="status">{state.ok}</p>}
      <div className="ca-row"><button className="ca-btn pri" type="submit" disabled={busy}>{busy ? "Saving…" : "Save settings"}</button></div>
    </form>
  );
}
