/**
 * Proposal / agreement → PDF (server only). Same layout as components/proposal/doc.tsx.
 * @react-pdf/renderer is pure JS (no headless browser — the VM has no memory to spare).
 * Noto Sans is bundled in public/fonts/pdf because it has the ₹ sign.
 * Design: light and content-first — big title, a details strip, the deliverables, a price summary, terms.
 */
import path from "node:path";
import { Document, Font, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import {
  acceptText, balanceOf, docKind, fmtDate, fmtMoney, itemsTotal, lines, proposalNo,
  type Proposal, type ProposalParty,
} from "./proposals-core";

const PUB = path.join(process.cwd(), "public");
let fontsReady = false;
function fonts() {
  if (fontsReady) return;
  Font.register({
    family: "Noto",
    fonts: [
      { src: path.join(PUB, "fonts/pdf/NotoSans-Regular.ttf"), fontWeight: 400 },
      { src: path.join(PUB, "fonts/pdf/NotoSans-SemiBold.ttf"), fontWeight: 600 },
      { src: path.join(PUB, "fonts/pdf/NotoSans-Bold.ttf"), fontWeight: 700 },
    ],
  });
  Font.registerHyphenationCallback((w) => [w]); // never break words with hyphens
  fontsReady = true;
}

const INK = "#090B0F", MUTED = "#656970", LINE = "#E4E1DC", SOFT = "#F6F3EC", SAND = "#E9E2D2";
const s = StyleSheet.create({
  page: { fontFamily: "Noto", fontSize: 9.5, color: INK, paddingTop: 36, paddingBottom: 56, paddingHorizontal: 48, lineHeight: 1.5 },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 26 },
  brand: { flexDirection: "row", alignItems: "center" },
  logo: { width: 24, height: 19, marginRight: 7 },
  brandName: { fontSize: 10, fontWeight: 700 },
  kindTag: { fontSize: 7.5, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", color: MUTED },
  eyebrow: { fontSize: 7.5, fontWeight: 700, letterSpacing: 1.3, textTransform: "uppercase", color: MUTED, marginBottom: 4 },
  title: { fontSize: 22, fontWeight: 700, lineHeight: 1.2, marginBottom: 6 },
  intro: { fontSize: 10.5, color: "#33363C", marginBottom: 14, maxWidth: 420 },
  meta: { flexDirection: "row", borderTopWidth: 0.75, borderBottomWidth: 0.75, borderColor: LINE, paddingVertical: 8, marginBottom: 22 },
  metaCell: { flex: 1, paddingRight: 8 },
  metaLabel: { fontSize: 6.8, letterSpacing: 1, textTransform: "uppercase", color: MUTED, marginBottom: 1 },
  metaValue: { fontSize: 9, fontWeight: 600 },
  sec: { marginBottom: 18 },
  h2: { fontSize: 7.5, fontWeight: 700, letterSpacing: 1.3, textTransform: "uppercase", color: MUTED, marginBottom: 6, paddingBottom: 4, borderBottomWidth: 0.75, borderBottomColor: LINE },
  muted: { color: MUTED },
  row: { flexDirection: "row", borderBottomWidth: 0.75, borderBottomColor: LINE, paddingVertical: 7 },
  n: { width: 20, fontSize: 7.5, fontWeight: 700, color: MUTED, marginTop: 1 },
  itemBody: { flex: 1, paddingRight: 10 },
  itemTitle: { fontWeight: 600, fontSize: 10 },
  itemDetail: { color: MUTED, fontSize: 8.5, marginTop: 1 },
  amt: { width: 80, textAlign: "right", fontWeight: 600 },
  incl: { width: 80, textAlign: "right", color: MUTED, fontSize: 8.5 },
  cols: { flexDirection: "row", marginBottom: 18 },
  col: { flex: 1 },
  colGap: { width: 24 },
  bullet: { flexDirection: "row", marginBottom: 2 },
  dot: { width: 10, color: MUTED },
  priceWrap: { flexDirection: "row", justifyContent: "flex-end", marginBottom: 18 },
  price: { width: 250 },
  priceRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 },
  priceTotal: { flexDirection: "row", justifyContent: "space-between", paddingTop: 7, marginTop: 3, borderTopWidth: 1.2, borderTopColor: INK },
  priceNote: { fontSize: 8, color: MUTED, marginTop: 6, textAlign: "right" },
  terms: { fontSize: 8, color: MUTED },
  accept: { backgroundColor: SOFT, borderLeftWidth: 3, borderLeftColor: SAND, paddingVertical: 9, paddingHorizontal: 12, marginBottom: 20 },
  change: { backgroundColor: "#FFF8E1", borderLeftWidth: 3, borderLeftColor: "#F5A400", paddingVertical: 7, paddingHorizontal: 10, marginBottom: 14 },
  footL: { position: "absolute", bottom: 24, left: 48, right: 48, fontSize: 7.5, color: MUTED, borderTopWidth: 0.75, borderTopColor: LINE, paddingTop: 6 },
});

function Doc({ p, party }: { p: Proposal; party: ProposalParty }) {
  const kind = docKind(p.status);
  const priced = itemsTotal(p.items) != null;
  const balance = balanceOf(p);
  const revised = Number(p.prior_paid) > 0;
  const excluded = lines(p.excluded), terms = lines(p.terms);
  const no = `${proposalNo(p.number)}${p.version > 1 ? ` · v${p.version}` : ""}`;
  const meta: [string, string][] = [
    ["Prepared for", `${party.clientName}${party.business ? `, ${party.business}` : ""}`],
    ["Reference", no],
    ["Date", fmtDate(p.sent_at ?? p.updated_at)],
    p.status === "accepted" ? ["Accepted", fmtDate(p.accepted_at)] : ["Valid until", p.valid_until ? fmtDate(p.valid_until) : "—"],
  ];
  return (
    <Document title={`${kind} ${no} — ${p.title}`} author="NextBiz Studio" creator="NextBiz Studio" producer="NextBiz Studio">
      <Page size="A4" style={s.page}>
        <Text style={s.footL} fixed>NextBiz Studio · nextbizstudio.com · hello@nextbizstudio.com · +91 98836 08843</Text>
        <View style={s.head} fixed>
          <View style={s.brand}>
            <Image src={path.join(PUB, "brand/nb-logo-web.png")} style={s.logo} />
            <Text style={s.brandName}>NextBiz Studio</Text>
          </View>
          <Text style={s.kindTag}>{kind} · {no}</Text>
        </View>

        <Text style={s.eyebrow}>{kind}</Text>
        <Text style={s.title}>{p.title}</Text>
        {p.intro.trim() ? <Text style={s.intro}>{p.intro}</Text> : null}

        {p.change_note.trim() && p.version > 1 && p.status !== "accepted" ? (
          <View style={s.change}><Text><Text style={{ fontWeight: 700 }}>What changed in version {p.version}: </Text>{p.change_note}</Text></View>
        ) : null}

        <View style={s.meta}>
          {meta.map(([k, v]) => <View key={k} style={s.metaCell}><Text style={s.metaLabel}>{k}</Text><Text style={s.metaValue}>{v}</Text></View>)}
        </View>

        <View style={s.sec}>
          <Text style={s.h2}>What we&apos;ll deliver</Text>
          {p.items.map((it, i) => (
            <View key={i} style={s.row} wrap={false}>
              <Text style={s.n}>{String(i + 1).padStart(2, "0")}</Text>
              <View style={s.itemBody}>
                <Text style={s.itemTitle}>{it.title}</Text>
                {it.detail ? <Text style={s.itemDetail}>{it.detail}</Text> : null}
              </View>
              {priced ? (it.amount != null ? <Text style={s.amt}>{fmtMoney(it.amount, p.currency)}</Text> : <Text style={s.incl}>Included</Text>) : null}
            </View>
          ))}
        </View>

        <View style={s.priceWrap} wrap={false}>
          <View style={s.price}>
            {revised ? <View style={s.priceRow}><Text style={s.muted}>Already paid</Text><Text style={{ fontWeight: 600 }}>{fmtMoney(p.prior_paid, p.currency)}</Text></View> : null}
            {p.advance_amount > 0 ? <View style={s.priceRow}><Text style={s.muted}>{revised ? "Due on acceptance" : `Advance to start (${p.advance_pct}%)`}</Text><Text style={{ fontWeight: 600 }}>{fmtMoney(p.advance_amount, p.currency)}</Text></View> : null}
            {(p.advance_amount > 0 || revised) && balance > 0 ? <View style={s.priceRow}><Text style={s.muted}>Balance</Text><Text style={{ fontWeight: 600 }}>{fmtMoney(balance, p.currency)}</Text></View> : null}
            <View style={s.priceTotal}><Text style={{ fontWeight: 700 }}>Total</Text><Text style={{ fontWeight: 700, fontSize: 13 }}>{fmtMoney(p.total, p.currency)}</Text></View>
            {p.balance_note.trim() && balance > 0 ? <Text style={s.priceNote}>{p.balance_note}</Text> : null}
          </View>
        </View>

        <View style={s.accept} wrap={false}>
          <Text style={{ fontWeight: p.status === "accepted" ? 700 : 400 }}>{acceptText(p)}</Text>
        </View>

        {(p.timeline.trim() || excluded.length) ? (
          <View style={s.cols} wrap={false}>
            {p.timeline.trim() ? <View style={s.col}><Text style={s.h2}>Timeline</Text><Text>{p.timeline}</Text></View> : null}
            {p.timeline.trim() && excluded.length ? <View style={s.colGap} /> : null}
            <View style={excluded.length ? s.col : {}}>
              {excluded.length ? <><Text style={s.h2}>Not included</Text>{excluded.map((l, i) => <View key={i} style={s.bullet}><Text style={s.dot}>–</Text><Text style={[s.muted, { flex: 1 }]}>{l}</Text></View>)}</> : null}
            </View>
          </View>
        ) : null}

        {terms.length ? (
          <View style={s.sec}>
            <Text style={s.h2}>Terms</Text>
            {terms.map((t, i) => <View key={i} style={s.bullet} wrap={false}><Text style={[s.terms, { width: 14 }]}>{i + 1}.</Text><Text style={[s.terms, { flex: 1 }]}>{t}</Text></View>)}
          </View>
        ) : null}

      </Page>
    </Document>
  );
}

export async function proposalPdf(p: Proposal, party: ProposalParty): Promise<Buffer> {
  fonts();
  return renderToBuffer(<Doc p={p} party={party} />);
}
export const pdfName = (p: Proposal) => `${docKind(p.status).replace(/\s+/g, "-")}-${proposalNo(p.number)}${p.version > 1 ? `-v${p.version}` : ""}.pdf`;
