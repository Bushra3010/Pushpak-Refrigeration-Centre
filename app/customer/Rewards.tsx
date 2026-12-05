"use client";

import { useState } from "react";
import { shrinkPhoto } from "../components/repair";
import { BottomSheet, Empty, PageHeader, PrimaryButton, SectionHead, card, field, small } from "../components/ui";
import { fmtDateTime, inr, type Customer, type Db } from "../lib/data";
import {
  LOYALTY_CTA, LOYALTY_ICON, balanceOf, claimFor, earnedOf, liveTasks, rulesOf, taskState, validateClaim, type LoyaltyTask, type TaskState,
} from "../lib/loyalty";
import { submitLoyaltyClaim } from "../lib/store";
import { ScratchTeaser } from "./ScratchWin";

/* Customer → Rewards: earn loyalty points for a Google review and following Pushpak on
 * Instagram / Facebook. Tasks, links and points come from Admin → Loyalty Rewards. */

const STATE_UI: Record<TaskState, { text: string; bg: string; fg: string }> = {
  open: { text: "", bg: "var(--red)", fg: "#fff" },
  pending: { text: "Checking…", bg: "#fff4d6", fg: "#8a6410" },
  done: { text: "✓ Earned", bg: "#e5f6ea", fg: "#15803d" },
  rejected: { text: "Try again", bg: "var(--red)", fg: "#fff" },
};

/** Black + gold points card — used on the Rewards page and (compact) on the home page. */
export function PointsCard({ db, me, onOpen, compact }: { db: Db; me: Customer; onOpen?: () => void; compact?: boolean }) {
  const rules = rulesOf(db.loyaltyRules);
  const bal = balanceOf(db.loyaltyLedger, me.id);
  const open = liveTasks(db.loyaltyTasks).filter((t) => taskState(db.loyaltyClaims, me.id, t.id) !== "done" && taskState(db.loyaltyClaims, me.id, t.id) !== "pending");
  const more = open.reduce((s, t) => s + t.points, 0);
  const Tag = onOpen ? "button" : "div";
  return (
    <Tag onClick={onOpen} className={onOpen ? "press" : undefined} style={{
      display: "block", width: "100%", textAlign: "left", border: "2px solid var(--gold)", borderRadius: 14, cursor: onOpen ? "pointer" : "default",
      padding: compact ? "14px 16px" : "18px 18px 16px", color: "#fff", position: "relative", overflow: "hidden",
      background: "radial-gradient(circle at 85% 25%, #3a3a3a 0%, #151515 55%, #0b0b0b 100%)", boxShadow: "0 6px 18px rgba(0,0,0,.18)",
    }}>
      <span aria-hidden style={{ position: "absolute", right: 10, top: compact ? 6 : 10, fontSize: compact ? 46 : 64, filter: "drop-shadow(0 6px 14px rgba(0,0,0,.5))" }}>🎁</span>
      <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: ".12em", color: "var(--gold)" }}>PUSHPAK REWARDS</span>
      <p style={{ margin: "4px 0 0", fontSize: compact ? 26 : 34, fontWeight: 800, lineHeight: 1.05, letterSpacing: "-0.02em", background: "linear-gradient(180deg,#ffe7b0,#e8b23a 60%,#b9851f)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>
        {bal} <span style={{ fontSize: compact ? 14 : 16 }}>points</span>
      </p>
      <p style={{ margin: "4px 0 0", fontSize: 12, color: "#d6d6d6", maxWidth: "75%" }}>
        {bal > 0 ? `Worth ${inr(bal * rules.rupeePerPoint)} off your next service` : "Review & follow us — get a discount on your next service"}
      </p>
      {more > 0 && (
        <span style={{ display: "inline-block", marginTop: 10, padding: "5px 11px", borderRadius: 999, background: "var(--red)", color: "#fff", fontSize: 11.5, fontWeight: 700 }}>
          Earn {more} more points ›
        </span>
      )}
    </Tag>
  );
}

export function RewardsPage({ db, me, onBack, flash, onScratch }: { db: Db; me: Customer; onBack: () => void; flash: (m: string) => void; onScratch?: () => void }) {
  const rules = rulesOf(db.loyaltyRules);
  const tasks = liveTasks(db.loyaltyTasks);
  const ledger = (db.loyaltyLedger ?? []).filter((t) => t.customerId === me.id);
  const bal = balanceOf(db.loyaltyLedger, me.id);
  const [claim, setClaim] = useState<LoyaltyTask | null>(null);

  if (!rules.enabled) {
    return (
      <div style={{ paddingBottom: 16 }}>
        <PageHeader title="Rewards" onBack={onBack} />
        <div style={{ padding: "0 16px" }}><Empty>Rewards are coming soon. Your points are safe.</Empty></div>
      </div>
    );
  }

  return (
    <div style={{ paddingBottom: 24 }}>
      <PageHeader title="Rewards" sub="Earn points · save on service" onBack={onBack} />
      <div style={{ padding: "0 16px" }}>
        <PointsCard db={db} me={me} />
        {onScratch && <ScratchTeaser db={db} phone={me.phone} onOpen={onScratch} />}
        <p style={{ ...small, marginTop: 8 }}>Total earned {earnedOf(db.loyaltyLedger, me.id)} points · 1 point = {inr(rules.rupeePerPoint)}</p>

        <SectionHead title="Earn points" />
        {tasks.length === 0 && <Empty>No rewards right now — check back soon.</Empty>}
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {tasks.map((t) => {
            const st = taskState(db.loyaltyClaims, me.id, t.id);
            const c = claimFor(db.loyaltyClaims, me.id, t.id);
            const ui = STATE_UI[st];
            const canAct = st === "open" || st === "rejected";
            return (
              <div key={t.id} style={{ ...card, padding: 14, border: "1.5px solid var(--line)" }}>
                <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                  <span aria-hidden style={{ width: 44, height: 44, flexShrink: 0, borderRadius: 12, display: "grid", placeItems: "center", fontSize: 22, background: "linear-gradient(160deg,#262626,#0c0c0c)", border: "2px solid var(--gold)" }}>{LOYALTY_ICON[t.kind]}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: 0, fontSize: 14.5, fontWeight: 700 }}>{t.title}</p>
                    <p style={{ ...small, margin: "2px 0 0" }}>{t.subtitle}</p>
                  </div>
                  <span style={{ flexShrink: 0, fontSize: 12.5, fontWeight: 800, color: "var(--gold-dark)", background: "var(--gold-tint)", border: "1px solid var(--gold-100)", borderRadius: 999, padding: "3px 9px" }}>+{t.points}</span>
                </div>
                {st === "rejected" && c?.note && <p style={{ margin: "8px 0 0", fontSize: 12.5, color: "var(--error-text)", fontWeight: 600 }}>Not approved: {c.note}</p>}
                {st === "pending" && <p style={{ ...small, margin: "8px 0 0" }}>Sent {c ? fmtDateTime(c.at) : ""} — points are added after a quick check.</p>}
                <div style={{ marginTop: 10, display: "flex", justifyContent: "flex-end" }}>
                  {canAct
                    ? <button type="button" onClick={() => setClaim(t)} className="press" style={{ border: "none", borderRadius: 999, padding: "8px 16px", background: ui.bg, color: ui.fg, fontWeight: 700, fontSize: 13, cursor: "pointer" }}>{st === "rejected" ? "Try again" : `${LOYALTY_CTA[t.kind]} & earn`} ›</button>
                    : <span style={{ borderRadius: 999, padding: "7px 14px", background: ui.bg, color: ui.fg, fontWeight: 700, fontSize: 12.5 }}>{ui.text}</span>}
                </div>
              </div>
            );
          })}
        </div>

        <div style={{ ...card, marginTop: 16, padding: 14, background: "var(--gold-tint)", border: "1px solid var(--gold-100)" }}>
          <p style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>How to use your points</p>
          <p style={{ ...small, marginTop: 4 }}>
            At billing, tell our technician or office you want to use your points. {rules.minRedeem} points or more can be used at a time — 1 point = {inr(rules.rupeePerPoint)} off.
            {bal >= rules.minRedeem ? ` You can use up to ${bal} points (${inr(bal * rules.rupeePerPoint)}) now.` : ""}
          </p>
        </div>

        <SectionHead title="Points history" />
        {ledger.length === 0
          ? <Empty>No points yet — complete a task above to earn your first points.</Empty>
          : (
            <div style={{ ...card, padding: "2px 14px" }}>
              {ledger.map((x, i) => (
                <div key={x.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "11px 0", borderTop: i ? "1px solid var(--line)" : "none" }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: 0, fontSize: 13.5, fontWeight: 600 }}>{x.text}</p>
                    <p style={{ margin: 0, fontSize: 11.5, color: "var(--ink-mute)" }}>{x.type} · {fmtDateTime(x.at)}</p>
                  </div>
                  <span style={{ fontWeight: 800, fontSize: 14, color: x.points > 0 ? "#15803d" : "var(--error-text)" }}>{x.points > 0 ? "+" : ""}{x.points}</span>
                </div>
              ))}
            </div>
          )}
      </div>
      {claim && <ClaimSheet t={claim} me={me} onClose={() => setClaim(null)} onSent={(approved) => { flash(approved ? `+${claim.points} points added!` : "Sent — points will be added after a quick check"); setClaim(null); }} />}
    </div>
  );
}

function ClaimSheet({ t, me, onClose, onSent }: { t: LoyaltyTask; me: Customer; onClose: () => void; onSent: (approved: boolean) => void }) {
  const [opened, setOpened] = useState(false);
  const [handle, setHandle] = useState(t.kind === "google_review" ? me.name : "");
  const [shot, setShot] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const photo = async (fl: FileList | null) => { if (!fl?.[0]) return; try { setShot(await shrinkPhoto(fl[0], 900)); setErr(null); } catch { setErr("Could not read the screenshot."); } };
  const send = () => {
    const e = validateClaim(t, { handle, screenshot: shot });
    if (e) { setErr(e); return; }
    const r = submitLoyaltyClaim(me.id, t.id, { handle, screenshot: shot }, me.name);
    if ("error" in r) setErr(r.error); else onSent(r.approved);
  };
  const handleLabel = t.kind === "google_review" ? "Name shown on your Google review" : t.kind === "instagram" ? "Your Instagram @handle" : "Your profile name";
  const step = (n: number, text: string) => <p style={{ margin: "14px 0 8px", fontSize: 13.5, fontWeight: 700 }}><span style={{ display: "inline-grid", placeItems: "center", width: 22, height: 22, borderRadius: 11, background: "#111", color: "var(--gold)", fontSize: 12, marginRight: 8 }}>{n}</span>{text}</p>;
  return (
    <BottomSheet title={`${t.title} · +${t.points} points`} onClose={onClose}>
      <p style={{ ...small, margin: 0 }}>{t.subtitle}</p>
      {step(1, t.kind === "google_review" ? "Write your review on Google" : `${LOYALTY_CTA[t.kind]} Pushpak`)}
      <a href={t.url} target="_blank" rel="noopener noreferrer" onClick={() => setOpened(true)} className="press"
        style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "12px 14px", borderRadius: 10, background: "#111", color: "#fff", fontWeight: 700, fontSize: 14, textDecoration: "none", border: "2px solid var(--gold)" }}>
        <span aria-hidden>{LOYALTY_ICON[t.kind]}</span> {LOYALTY_CTA[t.kind]} {opened ? "✓" : "›"}
      </a>
      {t.askHandle && (
        <>
          {step(2, handleLabel)}
          <input aria-label={handleLabel} value={handle} onChange={(e) => setHandle(e.target.value)} placeholder={t.kind === "instagram" ? "@yourname" : "Your name"} style={field} />
        </>
      )}
      {step(t.askHandle ? 3 : 2, t.needsScreenshot ? "Upload a screenshot" : "Screenshot (optional)")}
      <label style={{ ...field, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, cursor: "pointer", fontWeight: 600, borderStyle: "dashed" }}>
        📷 {shot ? "Change screenshot" : "Choose screenshot"}
        <input type="file" accept="image/*" aria-label="Screenshot" onChange={(e) => photo(e.target.files)} style={{ display: "none" }} />
      </label>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {shot && <img src={shot} alt="Your screenshot" style={{ display: "block", marginTop: 8, maxHeight: 180, maxWidth: "100%", borderRadius: 8, border: "1px solid var(--line)" }} />}
      <p style={{ ...small, marginTop: 6 }}>{t.kind === "google_review" ? "Take a screenshot of your posted review." : "Take a screenshot showing “Following”."}</p>
      {err && <p role="alert" style={{ margin: "10px 0 0", fontSize: 13, fontWeight: 600, color: "var(--error-text)" }}>{err}</p>}
      <div style={{ marginTop: 14 }}><PrimaryButton onClick={send}>Claim {t.points} points</PrimaryButton></div>
    </BottomSheet>
  );
}
