"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { fmtDateTime, inr, type Customer, type Db } from "../lib/data";
import {
  CLAIM_STATUSES, LOYALTY_ICON, LOYALTY_KINDS, LOYALTY_KIND_LABEL, balanceOf, earnedOf, isPlaceholderUrl, rulesOf, validateRedeem, validateTask,
  type ClaimStatus, type LoyaltyClaim, type LoyaltyKind, type LoyaltyRules, type LoyaltyTask, type TaskDraft,
} from "../lib/loyalty";
import {
  addLoyaltyTask, adjustPoints, decideLoyaltyClaim, deleteLoyaltyTask, moveLoyaltyTask, redeemPoints, setLoyaltyRules, updateLoyaltyTask,
} from "../lib/store";
import { Badge, Btn, Filter, Modal, Panel, SearchBox, Stat, Table, fieldLabel, input, muted } from "./kit";
import { ScratchSection } from "./ScratchAdmin";
import { isWin, unusedCards } from "../lib/scratch";

/* Admin → Loyalty Rewards: customers earn points for a Google review and following us on
 * Instagram / Facebook. Check each claim's screenshot and approve, manage the tasks and links,
 * and redeem points as a discount at billing. */

const EMPTY: TaskDraft = { kind: "google_review", title: "", subtitle: "", url: "", points: 50, needsScreenshot: true, askHandle: true, enabled: true };
const TONE: Record<ClaimStatus, "amber" | "green" | "red"> = { Pending: "amber", Approved: "green", Rejected: "red" };

export function LoyaltySection({ db, who, notify }: { db: Db; who: string; notify: (m: string) => void }) {
  const rules = rulesOf(db.loyaltyRules);
  const tasks = [...(db.loyaltyTasks ?? [])].sort((a, b) => a.order - b.order);
  const claims = db.loyaltyClaims ?? [];
  const ledger = db.loyaltyLedger ?? [];
  const cust = (id: string) => db.customers.find((c) => c.id === id);

  const [f, setF] = useState<"All" | ClaimStatus>("Pending");
  const [q, setQ] = useState("");
  const [mq, setMq] = useState("");
  const [open, setOpen] = useState<LoyaltyClaim | null>(null);
  const [edit, setEdit] = useState<{ id: string | null; draft: TaskDraft } | null>(null);
  const [del, setDel] = useState<LoyaltyTask | null>(null);
  const [member, setMember] = useState<{ c: Customer; mode: "redeem" | "adjust" } | null>(null);

  const counts = Object.fromEntries((["All", ...CLAIM_STATUSES] as const).map((s) => [s, s === "All" ? claims.length : claims.filter((c) => c.status === s).length])) as Partial<Record<"All" | ClaimStatus, number>>;
  const rows = claims.filter((c) => f === "All" || c.status === f).filter((c) => !q.trim() || `${c.id} ${cust(c.customerId)?.name ?? ""} ${cust(c.customerId)?.phone ?? ""} ${c.handle} ${c.taskTitle}`.toLowerCase().includes(q.toLowerCase()));
  const issued = ledger.filter((t) => t.points > 0).reduce((s, t) => s + t.points, 0);
  const redeemed = -ledger.filter((t) => t.type === "Redeemed").reduce((s, t) => s + t.points, 0);
  const memberIds = [...new Set([...ledger.map((t) => t.customerId), ...claims.map((c) => c.customerId)])];
  const members = db.customers.filter((c) => !c.mergedInto && (memberIds.includes(c.id) || (mq.trim() && `${c.name} ${c.phone}`.toLowerCase().includes(mq.toLowerCase()))))
    .filter((c) => !mq.trim() || `${c.name} ${c.phone}`.toLowerCase().includes(mq.toLowerCase()))
    .sort((a, b) => balanceOf(ledger, b.id) - balanceOf(ledger, a.id));
  const reviews = claims.filter((c) => c.kind === "google_review" && c.status === "Approved").length;
  const follows = claims.filter((c) => (c.kind === "instagram" || c.kind === "facebook") && c.status === "Approved").length;
  const noLink = tasks.filter((t) => t.enabled && isPlaceholderUrl(t.url));

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="admin-grid-4">
        <Stat label="Claims to check" value={String(counts.Pending ?? 0)} sub="screenshots waiting" tone={counts.Pending ? "amber" : "green"} />
        <Stat label="Google reviews" value={String(reviews)} sub="approved via rewards" tone="blue" />
        <Stat label="Insta + FB follows" value={String(follows)} sub="approved via rewards" tone="purple" />
        <Stat label="Points issued" value={String(issued)} sub={`${redeemed} redeemed · ${inr((issued - redeemed) * rules.rupeePerPoint)} open`} tone="teal" />
      </div>

      {noLink.length > 0 && (
        <div role="alert" style={{ padding: "12px 16px", borderRadius: 10, background: "#fff4d6", border: "1px solid #f3d27a", fontSize: 13.5, color: "#6b4e0b" }}>
          <b>Add your real links:</b> {noLink.map((t) => t.title).join(", ")} still {noLink.length === 1 ? "uses" : "use"} a placeholder link. Click <b>Edit</b> below and paste your Google review link / Instagram / Facebook page URL so customers land on the right page.
        </div>
      )}

      <RewardsQrPanel db={db} tasks={tasks.filter((t) => t.enabled)} rules={rules} notify={notify} />

      <h2 style={{ margin: "8px 0 -4px", fontSize: 20, fontWeight: 700 }}>🎟️ Scratch & Win</h2>
      <ScratchSection db={db} who={who} notify={notify} />

      <h2 style={{ margin: "8px 0 -4px", fontSize: 20, fontWeight: 700 }}>⭐ Points for review & follow</h2>
      <Panel title="Reward claims — check & approve" actions={<SearchBox value={q} onChange={setQ} placeholder="Search name, mobile, @handle…" />} pad={false}>
        <div style={{ padding: "12px 16px 0" }}><Filter options={["All", ...CLAIM_STATUSES]} value={f} onChange={setF} counts={counts} /></div>
        <Table<LoyaltyClaim> rowKey={(c) => c.id} rows={rows} empty={f === "Pending" ? "No claims waiting. 🎉" : "No claims here."} cols={[
          { key: "id", head: "Claim", render: (c) => <div><b>{c.id}</b><div style={muted}>{fmtDateTime(c.at)}</div></div> },
          { key: "cust", head: "Customer", render: (c) => <div>{cust(c.customerId)?.name ?? "—"}<div style={muted}>{cust(c.customerId)?.phone}</div></div> },
          { key: "task", head: "Task", render: (c) => <div>{LOYALTY_ICON[c.kind]} <b>{c.taskTitle}</b><div style={muted}>{c.handle || "no name given"} · {c.screenshot ? "screenshot ✓" : "no screenshot"}</div></div> },
          { key: "pts", head: "Points", render: (c) => <b>+{c.points}</b> },
          { key: "status", head: "Status", render: (c) => <div><Badge tone={TONE[c.status]}>{c.status}</Badge>{c.decidedBy && <div style={muted}>{c.decidedBy}</div>}</div> },
          { key: "act", head: "", render: (c) => <Btn small kind={c.status === "Pending" ? "primary" : "ghost"} onClick={() => setOpen(c)}>{c.status === "Pending" ? "Check" : "View"}</Btn> },
        ]} />
      </Panel>

      <Panel title="Ways to earn — shown in the customer app" actions={<Btn onClick={() => setEdit({ id: null, draft: { ...EMPTY } })}>＋ Add Task</Btn>} pad={false}>
        <p style={{ ...muted, margin: 0, padding: "10px 16px 0" }}>Only enabled tasks show, in this order, on the customer Rewards page. Each customer can earn each task once.</p>
        <Table<LoyaltyTask> rowKey={(t) => t.id} rows={tasks} empty="No tasks yet — add one." cols={[
          { key: "order", head: "#", width: 70, render: (t) => { const i = tasks.indexOf(t); return <div style={{ display: "flex", gap: 4 }}><Btn small kind="ghost" disabled={i === 0} onClick={() => moveLoyaltyTask(t.id, -1, who)}>↑</Btn><Btn small kind="ghost" disabled={i === tasks.length - 1} onClick={() => moveLoyaltyTask(t.id, 1, who)}>↓</Btn></div>; } },
          { key: "task", head: "Task", render: (t) => <div>{LOYALTY_ICON[t.kind]} <b>{t.title}</b><div style={muted}>{LOYALTY_KIND_LABEL[t.kind]}</div></div> },
          { key: "link", head: "Link", render: (t) => isPlaceholderUrl(t.url) ? <Badge tone="amber">Set your link</Badge> : <a href={t.url} target="_blank" rel="noopener noreferrer" style={{ ...muted, color: "var(--blue)", wordBreak: "break-all" }}>{t.url.replace(/^https?:\/\//, "").slice(0, 38)}</a> },
          { key: "pts", head: "Points", render: (t) => <b>{t.points}</b> },
          { key: "done", head: "Earned by", render: (t) => <span style={muted}>{claims.filter((c) => c.taskId === t.id && c.status === "Approved").length} customers</span> },
          { key: "status", head: "Status", render: (t) => <Badge tone={t.enabled ? "green" : "grey"}>{t.enabled ? "Enabled" : "Disabled"}</Badge> },
          { key: "actions", head: "", render: (t) => (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <Btn small kind="ghost" onClick={() => setEdit({ id: t.id, draft: { kind: t.kind, title: t.title, subtitle: t.subtitle, url: t.url, points: t.points, needsScreenshot: t.needsScreenshot, askHandle: t.askHandle, enabled: t.enabled } })}>Edit</Btn>
              <Btn small kind={t.enabled ? "ghost" : "primary"} onClick={() => { const e = updateLoyaltyTask(t.id, { enabled: !t.enabled }, who); notify(e ? `⚠ ${e}` : t.enabled ? `"${t.title}" hidden` : `"${t.title}" is live`); }}>{t.enabled ? "Disable" : "Enable"}</Btn>
              <Btn small kind="danger" onClick={() => setDel(t)}>Delete</Btn>
            </div>
          ) },
        ]} />
      </Panel>

      <Panel title="Members & points" actions={<SearchBox value={mq} onChange={setMq} placeholder="Find any customer…" />} pad={false}>
        <p style={{ ...muted, margin: 0, padding: "10px 16px 0" }}>Redeem points as a discount when billing (1 point = {inr(rules.rupeePerPoint)}, minimum {rules.minRedeem}). Search to give bonus points to any customer.</p>
        <Table<Customer> rowKey={(c) => c.id} rows={members} empty="No members yet — points appear here once a customer earns them." cols={[
          { key: "c", head: "Customer", render: (c) => <div><b>{c.name}</b><div style={muted}>{c.phone}</div></div> },
          { key: "done", head: "Tasks done", render: (c) => <span style={muted}>{claims.filter((x) => x.customerId === c.id && x.status === "Approved").map((x) => LOYALTY_ICON[x.kind]).join(" ") || "—"}</span> },
          { key: "earned", head: "Earned", render: (c) => earnedOf(ledger, c.id) },
          { key: "bal", head: "Balance", render: (c) => { const b = balanceOf(ledger, c.id); return <div><b>{b} pts</b><div style={muted}>{inr(b * rules.rupeePerPoint)}</div></div>; } },
          { key: "act", head: "", render: (c) => (
            <div style={{ display: "flex", gap: 6 }}>
              <Btn small disabled={balanceOf(ledger, c.id) < rules.minRedeem} onClick={() => setMember({ c, mode: "redeem" })}>Redeem</Btn>
              <Btn small kind="ghost" onClick={() => setMember({ c, mode: "adjust" })}>± Points</Btn>
            </div>
          ) },
        ]} />
      </Panel>

      <RulesPanel rules={rules} onSave={(r) => { const e = setLoyaltyRules(r, who); notify(e ? `⚠ ${e}` : "Reward rules saved"); }} />

      {open && <ClaimModal c={open} name={cust(open.customerId)?.name ?? "Customer"} phone={cust(open.customerId)?.phone ?? ""} task={tasks.find((t) => t.id === open.taskId)} onClose={() => setOpen(null)}
        onDecide={(ok, note) => { const e = decideLoyaltyClaim(open.id, ok, note, who); if (e) return e; notify(ok ? `${open.id} approved — +${open.points} points credited` : `${open.id} rejected`); setOpen(null); return null; }} />}
      {edit && <TaskModal draft={edit.draft} isNew={!edit.id} onClose={() => setEdit(null)} onSave={(d) => {
        if (edit.id) { const e = updateLoyaltyTask(edit.id, d, who); if (e) return e; notify("Task updated"); }
        else { const r = addLoyaltyTask(d, who); if ("error" in r) return r.error; notify(d.enabled ? "Task added — live in the customer app" : "Task added (disabled)"); }
        setEdit(null); return null;
      }} />}
      {del && (
        <Modal title="Delete task?" onClose={() => setDel(null)} footer={<><Btn kind="ghost" onClick={() => setDel(null)}>Cancel</Btn><Btn kind="danger" onClick={() => { deleteLoyaltyTask(del.id, who); notify(`"${del.title}" deleted`); setDel(null); }}>Delete</Btn></>}>
          <p style={{ margin: 0, fontSize: 14 }}>&ldquo;{del.title}&rdquo; will be removed from the customer app. Points already earned and past claims are kept. To hide it for a while instead, use Disable.</p>
        </Modal>
      )}
      {member && <MemberModal c={member.c} mode={member.mode} balance={balanceOf(ledger, member.c.id)} rules={rules} history={ledger.filter((t) => t.customerId === member.c.id)} onClose={() => setMember(null)}
        onSave={(pts, text) => {
          const e = member.mode === "redeem" ? redeemPoints(member.c.id, pts, text, who) : adjustPoints(member.c.id, pts, text, who);
          if (e) return e;
          notify(member.mode === "redeem" ? `${pts} points redeemed = ${inr(pts * rules.rupeePerPoint)} off` : `${pts > 0 ? "+" : ""}${pts} points for ${member.c.name}`);
          setMember(null); return null;
        }} />}
    </div>
  );
}

function ClaimModal({ c, name, phone, task, onClose, onDecide }: { c: LoyaltyClaim; name: string; phone: string; task?: LoyaltyTask; onClose: () => void; onDecide: (ok: boolean, note: string) => string | null }) {
  const [note, setNote] = useState(c.note ?? "");
  const [err, setErr] = useState<string | null>(null);
  const pending = c.status === "Pending";
  const go = (ok: boolean) => { const e = onDecide(ok, note); if (e) setErr(e); };
  return (
    <Modal title={`${c.id} · ${c.taskTitle}`} onClose={onClose} width={560} footer={pending
      ? <><Btn kind="ghost" onClick={onClose}>Close</Btn><Btn kind="danger" onClick={() => go(false)}>Reject</Btn><Btn onClick={() => go(true)}>Approve +{c.points} pts</Btn></>
      : <Btn kind="ghost" onClick={onClose}>Close</Btn>}>
      <p style={{ margin: "0 0 4px", fontSize: 14 }}><b>{name}</b> · {phone} · <Badge tone={TONE[c.status]}>{c.status}</Badge></p>
      <p style={{ ...muted, margin: "0 0 12px" }}>Sent {fmtDateTime(c.at)} · name on {LOYALTY_KIND_LABEL[c.kind].split(" ")[0]}: <b style={{ color: "var(--ink)" }}>{c.handle || "—"}</b></p>
      <span style={fieldLabel}>Screenshot</span>
      {c.screenshot
        // eslint-disable-next-line @next/next/no-img-element
        ? <a href={c.screenshot} target="_blank" rel="noopener noreferrer"><img src={c.screenshot} alt="Customer's screenshot" style={{ display: "block", maxWidth: "100%", maxHeight: 360, borderRadius: 8, border: "1px solid var(--line)" }} /></a>
        : <p style={{ ...muted, margin: 0 }}>No screenshot attached.</p>}
      {task && <p style={{ ...muted, margin: "10px 0 0" }}>Check it yourself: <a href={task.url} target="_blank" rel="noopener noreferrer" style={{ color: "var(--blue)" }}>open {LOYALTY_KIND_LABEL[task.kind]} page ↗</a></p>}
      {pending
        ? <label style={{ display: "block", marginTop: 12 }}><span style={fieldLabel}>Note (required to reject)</span><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Review not found / screenshot unclear" style={input} /></label>
        : c.note && <p style={{ margin: "12px 0 0", fontSize: 13.5 }}><b>Note:</b> {c.note} <span style={muted}>— {c.decidedBy}, {c.decidedAt ? fmtDateTime(c.decidedAt) : ""}</span></p>}
      {err && <p role="alert" style={{ margin: "10px 0 0", fontSize: 13, fontWeight: 600, color: "var(--error-text)" }}>{err}</p>}
    </Modal>
  );
}

function TaskModal({ draft, isNew, onClose, onSave }: { draft: TaskDraft; isNew: boolean; onClose: () => void; onSave: (d: TaskDraft) => string | null }) {
  const [d, setD] = useState(draft);
  const [err, setErr] = useState<string | null>(null);
  const set = (p: Partial<TaskDraft>) => setD((x) => ({ ...x, ...p }));
  const save = () => { const e = validateTask(d) ?? onSave(d); if (e) setErr(e); };
  const hint: Record<LoyaltyKind, string> = {
    google_review: "Google Business Profile → Ask for reviews → copy the link (looks like https://g.page/r/…/review)",
    instagram: "Your Instagram profile link, e.g. https://www.instagram.com/pushpak.refrigeration",
    facebook: "Your Facebook page link, e.g. https://www.facebook.com/pushpakrefrigeration",
    youtube: "Your YouTube channel link (add ?sub_confirmation=1 to open the subscribe box)",
    whatsapp: "WhatsApp link, e.g. https://wa.me/91XXXXXXXXXX or a channel link",
    custom: "Any https:// link",
  };
  return (
    <Modal title={isNew ? "Add reward task" : "Edit reward task"} onClose={onClose} width={560} footer={<><Btn kind="ghost" onClick={onClose}>Cancel</Btn><Btn onClick={save}>{isNew ? "Add Task" : "Save Changes"}</Btn></>}>
      <L t="Type">
        <select value={d.kind} onChange={(e) => set({ kind: e.target.value as LoyaltyKind })} style={input}>{LOYALTY_KINDS.map((k) => <option key={k} value={k}>{LOYALTY_ICON[k]} {LOYALTY_KIND_LABEL[k]}</option>)}</select>
      </L>
      <L t={`Title * (${d.title.length}/40)`}><input value={d.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Review us on Google" style={input} /></L>
      <L t={`What to do (${d.subtitle.length}/120)`}><input value={d.subtitle} onChange={(e) => set({ subtitle: e.target.value })} style={input} /></L>
      <L t="Link *"><input value={d.url} onChange={(e) => set({ url: e.target.value })} placeholder="https://" style={input} /></L>
      <p style={{ ...muted, margin: "-6px 0 12px" }}>{hint[d.kind]}</p>
      <L t="Points *"><input type="number" min={1} value={d.points || ""} onChange={(e) => set({ points: Math.round(Number(e.target.value)) })} style={{ ...input, maxWidth: 160 }} /></L>
      <div style={{ display: "grid", gap: 8 }}>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5, fontWeight: 600 }}><input type="checkbox" checked={d.needsScreenshot} onChange={(e) => set({ needsScreenshot: e.target.checked })} /> Screenshot required as proof</label>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5, fontWeight: 600 }}><input type="checkbox" checked={d.askHandle} onChange={(e) => set({ askHandle: e.target.checked })} /> Ask the customer&apos;s name / @handle on that platform</label>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5, fontWeight: 600 }}><input type="checkbox" checked={d.enabled} onChange={(e) => set({ enabled: e.target.checked })} /> Enabled (show in the customer app)</label>
      </div>
      {err && <p role="alert" style={{ margin: "10px 0 0", fontSize: 13, fontWeight: 600, color: "var(--error-text)" }}>{err}</p>}
    </Modal>
  );
}

function MemberModal({ c, mode, balance, rules, history, onClose, onSave }: {
  c: Customer; mode: "redeem" | "adjust"; balance: number; rules: LoyaltyRules; history: { id: string; at: string; points: number; type: string; text: string; by: string }[];
  onClose: () => void; onSave: (pts: number, text: string) => string | null;
}) {
  const [pts, setPts] = useState(mode === "redeem" ? String(balance) : "");
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const n = Math.round(Number(pts));
  const save = () => {
    const e = mode === "redeem" ? validateRedeem(balance, n, rules) : null;
    const r = e ?? onSave(n, text);
    if (r) setErr(r);
  };
  return (
    <Modal title={mode === "redeem" ? `Redeem points · ${c.name}` : `Add / remove points · ${c.name}`} onClose={onClose} footer={<><Btn kind="ghost" onClick={onClose}>Cancel</Btn><Btn onClick={save}>{mode === "redeem" ? `Redeem ${n > 0 ? `= ${inr(n * rules.rupeePerPoint)} off` : ""}` : "Save"}</Btn></>}>
      <p style={{ margin: "0 0 12px", fontSize: 14 }}>Balance <b>{balance} points</b> ({inr(balance * rules.rupeePerPoint)})</p>
      <L t={mode === "redeem" ? `Points to redeem (min ${rules.minRedeem})` : "Points (+ to add bonus, − to remove)"}>
        <input type="number" value={pts} onChange={(e) => setPts(e.target.value)} style={{ ...input, maxWidth: 180 }} />
      </L>
      <L t={mode === "redeem" ? "Bill / job no. (optional)" : "Reason *"}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={mode === "redeem" ? "e.g. J-1042 / INV-2031" : "e.g. Referred a friend"} style={input} />
      </L>
      {err && <p role="alert" style={{ margin: "0 0 10px", fontSize: 13, fontWeight: 600, color: "var(--error-text)" }}>{err}</p>}
      <p style={{ ...fieldLabel, margin: "6px 0 4px" }}>History</p>
      {history.length === 0 && <p style={{ ...muted, margin: 0 }}>No points yet.</p>}
      {history.slice(0, 8).map((h) => <p key={h.id} style={{ ...muted, margin: "0 0 3px" }}><b style={{ color: h.points > 0 ? "#15803d" : "var(--error-text)" }}>{h.points > 0 ? "+" : ""}{h.points}</b> · {h.text} · {fmtDateTime(h.at)} · {h.by}</p>)}
    </Modal>
  );
}

/** Shop QR: scanning opens the customer app straight on the Rewards page (after login / sign-up). */
function RewardsQrPanel({ db, tasks, rules, notify }: { db: Db; tasks: LoyaltyTask[]; rules: LoyaltyRules; notify: (m: string) => void }) {
  const [target, setTarget] = useState<"Scratch & Win" | "App Rewards">("Scratch & Win");
  const scratch = target === "Scratch & Win";
  const [url, setUrl] = useState("");
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => { setUrl(`${window.location.origin}${scratch ? "/reward" : "/?go=rewards"}`); }, [scratch]);
  useEffect(() => {
    if (!url) return;
    QRCode.toDataURL(url, { width: 720, margin: 2, errorCorrectionLevel: "M", color: { dark: "#111111", light: "#ffffff" } }).then(setQr).catch(() => setQr(null));
  }, [url]);

  const download = () => {
    if (!qr) return;
    const a = document.createElement("a");
    a.href = qr; a.download = scratch ? "pushpak-scratch-win-qr.png" : "pushpak-rewards-qr.png"; a.click();
  };
  const copy = async () => { try { await navigator.clipboard.writeText(url); notify("Link copied"); } catch { notify("⚠ Could not copy — select the link and copy it"); } };
  const print = () => {
    if (!qr) return;
    const w = window.open("", "_blank", "width=640,height=900");
    if (!w) { notify("⚠ Allow pop-ups to print the poster"); return; }
    const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    const prizes = [...new Map(unusedCards(db.scratchCards).filter((c) => isWin(c.kind)).sort((a, b) => b.value - a.value).map((c) => [c.label, c])).values()].slice(0, 4);
    const rows = scratch
      ? prizes.map((c) => `<li><span>🎁 ${esc(c.label)}</span><b>WIN</b></li>`).join("")
      : tasks.map((t) => `<li><span>${LOYALTY_ICON[t.kind]} ${esc(t.title)}</span><b>+${t.points}</b></li>`).join("");
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Pushpak Rewards QR</title>
<style>
  @page { size: A5; margin: 10mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Poppins, system-ui, sans-serif; background: #fff; color: #111; }
  .p { max-width: 520px; margin: 0 auto; border: 4px solid #e8b23a; border-radius: 18px; overflow: hidden; }
  .top { background: radial-gradient(circle at 80% 20%, #3a3a3a, #0b0b0b 70%); color: #fff; padding: 22px 24px 18px; text-align: center; }
  .k { font-size: 11px; letter-spacing: .18em; font-weight: 800; color: #e8b23a; }
  h1 { margin: 6px 0 0; font-size: 34px; line-height: 1.05; color: #f3c35a; }
  .sub { margin: 8px 0 0; font-size: 14px; color: #ddd; }
  .qr { display: block; width: 300px; height: 300px; margin: 18px auto 4px; }
  .scan { text-align: center; font-weight: 800; font-size: 16px; margin: 0; }
  ul { list-style: none; margin: 14px 24px 0; padding: 0; }
  li { display: flex; justify-content: space-between; padding: 9px 0; border-top: 1px solid #eee; font-size: 15px; }
  li b { color: #8a6410; }
  .foot { margin: 12px 24px 18px; font-size: 12px; color: #555; text-align: center; }
  @media print { .p { border-width: 3px; } }
</style></head><body><div class="p">
  <div class="top"><div class="k">PUSHPAK REFRIGERATION CENTRE</div><h1>${scratch ? "Scan, Review &amp; Scratch to Win!" : "Scan &amp; Earn Rewards"}</h1><p class="sub">${scratch ? "1. Scan &nbsp;2. Name &amp; mobile &nbsp;3. Google review &nbsp;4. Scratch your card" : "Review &amp; follow us — get a discount on your next AC service"}</p></div>
  <img class="qr" src="${qr}" alt="QR code" />
  <p class="scan">📱 Scan with your phone camera</p>
  <ul>${rows}</ul>
  <p class="foot">${scratch ? "One card per mobile number · show your code at billing" : `1 point = ₹${rules.rupeePerPoint} off · use ${rules.minRedeem}+ points at billing`}</p>
</div><script>window.onload = () => setTimeout(() => window.print(), 300);<\/script></body></html>`);
    w.document.close();
  };

  return (
    <Panel title="Rewards QR — print for your shop / invoice" actions={<Filter options={["Scratch & Win", "App Rewards"] as ("Scratch & Win" | "App Rewards")[]} value={target} onChange={setTarget} />}>
      <div style={{ display: "flex", gap: 20, flexWrap: "wrap", alignItems: "center" }}>
        <div style={{ width: 180, height: 180, flexShrink: 0, border: "3px solid var(--gold)", borderRadius: 12, padding: 6, background: "#fff", display: "grid", placeItems: "center" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {qr ? <img src={qr} alt="Rewards QR code" style={{ width: "100%", height: "100%" }} /> : <span style={muted}>Making QR…</span>}
        </div>
        <div style={{ flex: 1, minWidth: 220 }}>
          <p style={{ margin: 0, fontSize: 14 }}>{scratch
            ? <>Customers scan → enter <b>name + mobile</b> → write a <b>Google review</b> → <b>scratch a card</b> and see their prize. No login needed.</>
            : <>Customers scan this with their phone camera → the Pushpak app opens on the <b>Rewards</b> page (new customers log in / sign up first, then land there).</>}</p>
          <p style={{ ...muted, margin: "8px 0 12px", wordBreak: "break-all" }}>{url}</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Btn disabled={!qr} onClick={print}>🖨️ Print poster</Btn>
            <Btn kind="ghost" disabled={!qr} onClick={download}>⬇ Download QR</Btn>
            <Btn kind="ghost" onClick={copy}>Copy link</Btn>
          </div>
          {url.includes("localhost") && <p style={{ ...muted, margin: "10px 0 0", color: "#8a6410" }}>This is a localhost link — print the QR from the live (Vercel) admin so customers&apos; phones can open it.</p>}
        </div>
      </div>
    </Panel>
  );
}

function RulesPanel({ rules, onSave }: { rules: LoyaltyRules; onSave: (r: Partial<LoyaltyRules>) => void }) {
  const [r, setR] = useState(rules);
  const dirty = JSON.stringify(r) !== JSON.stringify(rules);
  return (
    <Panel title="Reward rules" actions={<Btn disabled={!dirty} onClick={() => onSave(r)}>Save Rules</Btn>}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14, alignItems: "end" }}>
        <L t="Value of 1 point (₹)"><input type="number" min={0.01} step={0.5} value={r.rupeePerPoint} onChange={(e) => setR({ ...r, rupeePerPoint: Number(e.target.value) })} style={input} /></L>
        <L t="Minimum points to redeem"><input type="number" min={1} value={r.minRedeem} onChange={(e) => setR({ ...r, minRedeem: Math.round(Number(e.target.value)) })} style={input} /></L>
      </div>
      <div style={{ display: "grid", gap: 8 }}>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5, fontWeight: 600 }}><input type="checkbox" checked={r.enabled} onChange={(e) => setR({ ...r, enabled: e.target.checked })} /> Show Rewards in the customer app</label>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5, fontWeight: 600 }}><input type="checkbox" checked={r.autoApprove} onChange={(e) => setR({ ...r, autoApprove: e.target.checked })} /> Auto-approve claims (credit points without checking the screenshot)</label>
      </div>
    </Panel>
  );
}

/* Outside the modals so inputs keep focus while typing. */
function L({ t, children }: { t: string; children: React.ReactNode }) {
  return <label style={{ display: "block", marginBottom: 12 }}><span style={fieldLabel}>{t}</span>{children}</label>;
}
