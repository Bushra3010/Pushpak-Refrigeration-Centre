"use client";

import { useState } from "react";
import { fmtDateTime, type Db } from "../lib/data";
import { PRIZE_KINDS, PRIZE_KIND_LABEL, isWin, scratchRulesOf, validatePrize, type PrizeDraft, type PrizeKind, type ScratchCard, type ScratchPrize, type ScratchRules } from "../lib/scratch";
import { addScratchPrize, deleteScratchPrize, deleteUnusedCards, generateScratchCards, redeemScratchCard, setScratchRules, updateScratchPrize } from "../lib/store";
import { Badge, Btn, Filter, Modal, Panel, SearchBox, Stat, Table, fieldLabel, input, muted } from "./kit";

/* Admin → Loyalty Rewards → Scratch & Win: prizes, generating card batches, winners and
 * handing over prizes. Customers reach it from the shop QR (/reward) or the customer app. */

type View = "To give" | "Redeemed" | "Try again" | "All";
const EMPTY: PrizeDraft = { kind: "discount", label: "", value: 100, enabled: true };
const KIND_TONE: Record<PrizeKind, "green" | "purple" | "blue" | "grey"> = { discount: "green", gift: "purple", points: "blue", tryagain: "grey" };

export function ScratchSection({ db, who, notify }: { db: Db; who: string; notify: (m: string) => void }) {
  const rules = scratchRulesOf(db.scratchRules);
  const prizes = db.scratchPrizes ?? [];
  const cards = db.scratchCards ?? [];
  const used = cards.filter((c) => c.status !== "Unused").sort((a, b) => (b.scratchedAt ?? "").localeCompare(a.scratchedAt ?? ""));
  const unused = cards.filter((c) => c.status === "Unused");
  const toGive = used.filter((c) => c.status === "Scratched" && isWin(c.kind) && c.kind !== "points");

  const [view, setView] = useState<View>("To give");
  const [q, setQ] = useState("");
  const [give, setGive] = useState<ScratchCard | null>(null);
  const [edit, setEdit] = useState<{ id: string | null; draft: PrizeDraft } | null>(null);
  const [del, setDel] = useState<ScratchPrize | null>(null);
  const [mix, setMix] = useState<Record<string, string>>({});
  const [clear, setClear] = useState<string | null | undefined>(undefined); // batch id, null = all, undefined = closed

  const inView = (c: ScratchCard) => view === "All" ? true : view === "To give" ? c.status === "Scratched" && isWin(c.kind) && c.kind !== "points"
    : view === "Redeemed" ? c.status === "Redeemed" || (c.kind === "points" && c.pointsCredited) : !isWin(c.kind);
  const counts: Partial<Record<View, number>> = { "To give": toGive.length, Redeemed: used.filter((c) => c.status === "Redeemed" || (c.kind === "points" && c.pointsCredited)).length, "Try again": used.filter((c) => !isWin(c.kind)).length, All: used.length };
  const rows = used.filter(inView).filter((c) => !q.trim() || `${c.code} ${c.name} ${c.phone} ${c.label}`.toLowerCase().includes(q.toLowerCase()));
  const total = prizes.filter((p) => p.enabled).reduce((s, p) => s + (Math.max(0, Math.floor(Number(mix[p.id] || 0)))), 0);
  const batches = [...new Set(cards.map((c) => c.batch))].map((b) => {
    const list = cards.filter((c) => c.batch === b);
    return { b, at: list[0]?.createdAt ?? "", total: list.length, left: list.filter((c) => c.status === "Unused").length };
  }).reverse();

  const generate = () => {
    const r = generateScratchCards(Object.fromEntries(Object.entries(mix).map(([k, v]) => [k, Number(v) || 0])), who);
    if ("error" in r) { notify(`⚠ ${r.error}`); return; }
    notify(`${r.count} scratch cards made (${r.batch})`); setMix({});
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="admin-grid-4">
        <Stat label="Cards left" value={String(unused.length)} sub={unused.length ? `${unused.filter((c) => isWin(c.kind)).length} with a prize` : "generate more below"} tone={unused.length < 10 ? "amber" : "blue"} />
        <Stat label="Scratched" value={String(used.length)} sub="after a Google review" tone="purple" />
        <Stat label="Prizes to give" value={String(toGive.length)} sub="winners not yet served" tone={toGive.length ? "amber" : "green"} />
        <Stat label="Prizes given" value={String(counts.Redeemed ?? 0)} sub="incl. points credited" tone="green" />
      </div>

      <Panel title="Scratch & Win — winners" actions={<SearchBox value={q} onChange={setQ} placeholder="Code, name, mobile…" />} pad={false}>
        <div style={{ padding: "12px 16px 0" }}><Filter options={["To give", "Redeemed", "Try again", "All"] as View[]} value={view} onChange={setView} counts={counts} /></div>
        <p style={{ ...muted, margin: 0, padding: "8px 16px 0" }}>Before giving a prize, check the customer&apos;s review is on Google. Points prizes are added to the customer&apos;s Rewards automatically.</p>
        <Table<ScratchCard> rowKey={(c) => c.id} rows={rows} empty={view === "To give" ? "No prizes waiting. 🎉" : "Nothing here yet."} cols={[
          { key: "code", head: "Code", render: (c) => <div><b style={{ letterSpacing: ".04em" }}>{c.code}</b><div style={muted}>{c.scratchedAt ? fmtDateTime(c.scratchedAt) : ""}</div></div> },
          { key: "who", head: "Customer", render: (c) => <div>{c.name}<div style={muted}>{c.phone}{c.customerId ? " · app user" : ""}</div></div> },
          { key: "prize", head: "Won", render: (c) => <div><b>{c.label}</b><div><Badge tone={KIND_TONE[c.kind]}>{PRIZE_KIND_LABEL[c.kind].split(" (")[0]}</Badge></div></div> },
          { key: "status", head: "Status", render: (c) => !isWin(c.kind) ? <Badge tone="grey">No prize</Badge>
            : c.kind === "points" ? <Badge tone={c.pointsCredited ? "green" : "amber"}>{c.pointsCredited ? "Points added" : "Added on sign-up"}</Badge>
            : <div><Badge tone={c.status === "Redeemed" ? "green" : "amber"}>{c.status === "Redeemed" ? "Given" : "To give"}</Badge>{c.redeemedBy && <div style={muted}>{c.redeemedBy} · {fmtDateTime(c.redeemedAt!)}</div>}</div> },
          { key: "act", head: "", render: (c) => (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {c.status === "Scratched" && isWin(c.kind) && c.kind !== "points" && <Btn small onClick={() => setGive(c)}>Give prize</Btn>}
              <Btn small kind="ghost" onClick={() => window.open(`https://wa.me/91${c.phone}?text=${encodeURIComponent(`Namaste ${c.name}, thank you for reviewing Pushpak Refrigeration Centre! ${isWin(c.kind) ? `You won ${c.label} (code ${c.code}). Show this code at billing to claim it.` : "Follow us for offers and AC tips."}`)}`, "_blank", "noopener")}>WhatsApp</Btn>
            </div>
          ) },
        ]} />
      </Panel>

      <Panel title="Prizes & scratch cards" actions={<Btn onClick={() => setEdit({ id: null, draft: { ...EMPTY } })}>＋ Add Prize</Btn>} pad={false}>
        <p style={{ ...muted, margin: 0, padding: "10px 16px 0" }}>Set the prizes, then make cards: type how many cards of each prize you want and press Generate. Each customer gets one random card from the cards left — the more cards of a prize, the higher the chance.</p>
        <Table<ScratchPrize> rowKey={(p) => p.id} rows={prizes} empty="No prizes yet — add one." cols={[
          { key: "p", head: "Prize (shown on card)", render: (p) => <div><b>{p.label}</b><div style={muted}>{PRIZE_KIND_LABEL[p.kind]}{p.kind === "discount" ? ` · ₹${p.value}` : p.kind === "points" ? ` · ${p.value} pts` : ""}</div></div> },
          { key: "left", head: "Cards left", render: (p) => { const n = unused.filter((c) => c.prizeId === p.id).length; return <div><b>{n}</b><div style={muted}>{unused.length ? `${Math.round((n / unused.length) * 100)}% chance` : "—"}</div></div>; } },
          { key: "given", head: "Won", render: (p) => used.filter((c) => c.prizeId === p.id).length },
          { key: "make", head: "Make more", render: (p) => p.enabled
            ? <input type="number" min={0} aria-label={`Cards to make for ${p.label}`} value={mix[p.id] ?? ""} onChange={(e) => setMix({ ...mix, [p.id]: e.target.value })} placeholder="0" style={{ ...input, width: 90, padding: "6px 8px" }} />
            : <span style={muted}>disabled</span> },
          { key: "st", head: "Status", render: (p) => <Badge tone={p.enabled ? "green" : "grey"}>{p.enabled ? "Enabled" : "Disabled"}</Badge> },
          { key: "a", head: "", render: (p) => (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <Btn small kind="ghost" onClick={() => setEdit({ id: p.id, draft: { kind: p.kind, label: p.label, value: p.value, enabled: p.enabled } })}>Edit</Btn>
              <Btn small kind="ghost" onClick={() => { updateScratchPrize(p.id, { enabled: !p.enabled }, who); notify(p.enabled ? `"${p.label}" disabled` : `"${p.label}" enabled`); }}>{p.enabled ? "Disable" : "Enable"}</Btn>
              <Btn small kind="danger" onClick={() => setDel(p)}>Delete</Btn>
            </div>
          ) },
        ]} />
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", padding: "12px 16px 16px", borderTop: "1px solid var(--line)" }}>
          <Btn disabled={!total} onClick={generate}>🎟️ Generate {total || ""} cards</Btn>
          <span style={muted}>{unused.length} cards left now{unused.length < 10 ? " — running low" : ""}</span>
        </div>
        {batches.length > 0 && (
          <div style={{ padding: "0 16px 16px" }}>
            <span style={fieldLabel}>Batches</span>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {batches.map((x) => (
                <span key={x.b} style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "6px 10px", borderRadius: 8, border: "1px solid var(--line)", fontSize: 12.5 }}>
                  <b>{x.b}</b> {x.left}/{x.total} left {x.at && <span style={muted}>· {fmtDateTime(x.at)}</span>}
                  {x.left > 0 && <button type="button" onClick={() => setClear(x.b)} style={{ background: "none", border: "none", color: "var(--error-text)", fontWeight: 700, cursor: "pointer", fontSize: 12 }}>Remove unused</button>}
                </span>
              ))}
            </div>
          </div>
        )}
      </Panel>

      <ScratchRulesPanel rules={rules} onSave={(r) => { const e = setScratchRules(r, who); notify(e ? `⚠ ${e}` : "Scratch & Win settings saved"); }} />

      {give && <GiveModal c={give} onClose={() => setGive(null)} onSave={(note) => { const e = redeemScratchCard(give.id, note, who); if (e) return e; notify(`${give.code} — ${give.label} given`); setGive(null); return null; }} />}
      {edit && <PrizeModal draft={edit.draft} isNew={!edit.id} onClose={() => setEdit(null)} onSave={(d) => {
        if (edit.id) { const e = updateScratchPrize(edit.id, d, who); if (e) return e; notify("Prize updated"); }
        else { const r = addScratchPrize(d, who); if ("error" in r) return r.error; notify("Prize added — now make cards for it"); }
        setEdit(null); return null;
      }} />}
      {del && (
        <Modal title="Delete prize?" onClose={() => setDel(null)} footer={<><Btn kind="ghost" onClick={() => setDel(null)}>Cancel</Btn><Btn kind="danger" onClick={() => { deleteScratchPrize(del.id, who); notify(`"${del.label}" deleted`); setDel(null); }}>Delete</Btn></>}>
          <p style={{ margin: 0, fontSize: 14 }}>&ldquo;{del.label}&rdquo; and its {unused.filter((c) => c.prizeId === del.id).length} unscratched cards will be removed. Cards already won stay in the winners list.</p>
        </Modal>
      )}
      {clear !== undefined && (
        <Modal title="Remove unused cards?" onClose={() => setClear(undefined)} footer={<><Btn kind="ghost" onClick={() => setClear(undefined)}>Cancel</Btn><Btn kind="danger" onClick={() => { const n = deleteUnusedCards(clear, who); notify(`${n} unused cards removed`); setClear(undefined); }}>Remove</Btn></>}>
          <p style={{ margin: 0, fontSize: 14 }}>All cards in {clear ?? "every batch"} that nobody has scratched yet will be removed. Winners are kept.</p>
        </Modal>
      )}
    </div>
  );
}

function GiveModal({ c, onClose, onSave }: { c: ScratchCard; onClose: () => void; onSave: (note: string) => string | null }) {
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  return (
    <Modal title={`Give prize · ${c.code}`} onClose={onClose} footer={<><Btn kind="ghost" onClick={onClose}>Cancel</Btn><Btn onClick={() => { const e = onSave(note); if (e) setErr(e); }}>Mark as given</Btn></>}>
      <p style={{ margin: "0 0 4px", fontSize: 15 }}><b>{c.label}</b></p>
      <p style={{ ...muted, margin: "0 0 12px" }}>{c.name} · {c.phone} · scratched {c.scratchedAt ? fmtDateTime(c.scratchedAt) : ""}</p>
      <p style={{ margin: "0 0 12px", fontSize: 13.5 }}>✅ Check the code on the customer&apos;s phone matches <b>{c.code}</b> and their review is on Google.</p>
      <label style={{ display: "block" }}><span style={fieldLabel}>Bill / job no. or note (optional)</span><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. J-1042 / INV-2031" style={input} /></label>
      {err && <p role="alert" style={{ margin: "10px 0 0", fontSize: 13, fontWeight: 600, color: "var(--error-text)" }}>{err}</p>}
    </Modal>
  );
}

function PrizeModal({ draft, isNew, onClose, onSave }: { draft: PrizeDraft; isNew: boolean; onClose: () => void; onSave: (d: PrizeDraft) => string | null }) {
  const [d, setD] = useState(draft);
  const [err, setErr] = useState<string | null>(null);
  const set = (p: Partial<PrizeDraft>) => setD((x) => ({ ...x, ...p }));
  const save = () => { const e = validatePrize(d) ?? onSave(d); if (e) setErr(e); };
  const ph: Record<PrizeKind, string> = { discount: "e.g. ₹100 OFF", gift: "e.g. Free AC filter cleaning", points: "e.g. 50 bonus points", tryagain: "e.g. Better luck next time" };
  return (
    <Modal title={isNew ? "Add prize" : "Edit prize"} onClose={onClose} footer={<><Btn kind="ghost" onClick={onClose}>Cancel</Btn><Btn onClick={save}>{isNew ? "Add Prize" : "Save"}</Btn></>}>
      <label style={{ display: "block", marginBottom: 12 }}><span style={fieldLabel}>Type</span>
        <select value={d.kind} onChange={(e) => set({ kind: e.target.value as PrizeKind })} style={input}>{PRIZE_KINDS.map((k) => <option key={k} value={k}>{PRIZE_KIND_LABEL[k]}</option>)}</select>
      </label>
      <label style={{ display: "block", marginBottom: 12 }}><span style={fieldLabel}>Text on the card * ({d.label.length}/40)</span><input value={d.label} onChange={(e) => set({ label: e.target.value })} placeholder={ph[d.kind]} style={input} /></label>
      {(d.kind === "discount" || d.kind === "points") && (
        <label style={{ display: "block", marginBottom: 12 }}><span style={fieldLabel}>{d.kind === "discount" ? "Discount (₹)" : "Points"} *</span><input type="number" min={1} value={d.value || ""} onChange={(e) => set({ value: Math.round(Number(e.target.value)) })} style={{ ...input, maxWidth: 160 }} /></label>
      )}
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5, fontWeight: 600 }}><input type="checkbox" checked={d.enabled} onChange={(e) => set({ enabled: e.target.checked })} /> Enabled</label>
      {!isNew && <p style={{ ...muted, marginTop: 10 }}>Changes also apply to this prize&apos;s cards that nobody has scratched yet.</p>}
      {err && <p role="alert" style={{ margin: "10px 0 0", fontSize: 13, fontWeight: 600, color: "var(--error-text)" }}>{err}</p>}
    </Modal>
  );
}

function ScratchRulesPanel({ rules, onSave }: { rules: ScratchRules; onSave: (r: Partial<ScratchRules>) => void }) {
  const [r, setR] = useState(rules);
  const dirty = JSON.stringify(r) !== JSON.stringify(rules);
  return (
    <Panel title="Scratch & Win settings" actions={<Btn disabled={!dirty} onClick={() => onSave(r)}>Save</Btn>}>
      <label style={{ display: "block", marginBottom: 12 }}><span style={fieldLabel}>Page title</span><input value={r.title} onChange={(e) => setR({ ...r, title: e.target.value })} style={input} /></label>
      <label style={{ display: "block", marginBottom: 12 }}><span style={fieldLabel}>Line under the title</span><input value={r.subtitle} onChange={(e) => setR({ ...r, subtitle: e.target.value })} style={input} /></label>
      <div style={{ display: "grid", gap: 8 }}>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5, fontWeight: 600 }}><input type="checkbox" checked={r.enabled} onChange={(e) => setR({ ...r, enabled: e.target.checked })} /> Scratch & Win is open</label>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5, fontWeight: 600 }}><input type="checkbox" checked={r.onePerPhone} onChange={(e) => setR({ ...r, onePerPhone: e.target.checked })} /> Only one card per mobile number</label>
      </div>
    </Panel>
  );
}
