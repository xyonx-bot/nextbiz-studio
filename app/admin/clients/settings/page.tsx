import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { isAuthenticated } from "@/lib/auth";
import { countLeads } from "@/lib/db";
import { countUnreadForStudio } from "@/lib/portal";
import { getProposalSettings } from "@/lib/proposals";
import { listTemplates } from "@/lib/forms";
import { getWaSettings, waConfigured, waUsage } from "@/lib/whatsapp";
import { AdminShell } from "@/components/admin/shell";
import { OnboardingSettingsForm } from "@/components/admin/onboarding-settings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Onboarding settings — Studio Desk | NextBiz Studio" };

export default async function OnboardingSettingsPage() {
  if (!(await isAuthenticated())) redirect("/admin/login");
  const [leads, unread, v, templates, wa, usage] = await Promise.all([countLeads(), countUnreadForStudio(), getProposalSettings(), listTemplates(), getWaSettings(), waUsage()]);
  return (
    <AdminShell leadCount={leads} current="clients" clientUnread={unread} crumb="Clients · Onboarding settings" title="Onboarding settings"
      acts={<Link className="back" href="/admin/clients">← Clients</Link>}>
      <div className="content ca-narrow">
        <OnboardingSettingsForm v={v} templates={templates.map((t) => ({ id: t.id, name: t.name }))} wa={wa} waKeys={waConfigured()} usage={usage} />
      </div>
    </AdminShell>
  );
}
