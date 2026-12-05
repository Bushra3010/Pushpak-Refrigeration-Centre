"use client";

import { useEffect, useRef, useState } from "react";
import { BrandMark, Wordmark } from "../components/Brand";
import { PhoneShell, PrimaryButton, Toast, card, field, label, small } from "../components/ui";
import type { Db } from "../lib/data";
import { LOYALTY_CTA, LOYALTY_ICON, liveTasks } from "../lib/loyalty";
import { SHOP_LINKS, cardOfPhone, isWin, prizeHowTo, scratchRulesOf, unusedCards, validateEntrant, type ScratchCard } from "../lib/scratch";
import { drawScratchCard, useDb } from "../lib/store";

/* Scratch & Win: name + mobile → write a Google review → scratch a card → see the prize.
 * Used on the public /reward page (shop QR, no login) and inside the customer app. */

const gold = "linear-gradient(180deg,#ffe7b0,#e8b23a 60%,#b9851f)";

/** Biggest discount still in the box — for the "win up to ₹100 OFF" line. */
export function topPrize(db: Db): string | null {
  const live = unusedCards(db.scratchCards).filter((c) => c.kind === "discount").sort((a, b) => b.value - a.value)[0];
  return live ? `₹${live.value} OFF` : null;
}

/** Small black + gold card that opens Scratch & Win (customer home / Rewards page). */
export function ScratchTeaser({ db, phone, onOpen }: { db: Db; phone: string; onOpen: () => void }) {
  const rules = scratchRulesOf(db.scratchRules);
  if (!rules.enabled) return null;
  const mine = cardOfPhone(db.scratchCards, phone);
  const top = topPrize(db);
  return (
    <button type="button" onClick={onOpen} className="press" style={{
      display: "flex", alignItems: "center", gap: 12, width: "100%", textAlign: "left", cursor: "pointer", marginTop: 12,
      padding: "12px 14px", borderRadius: 14, border: "2px dashed var(--gold)", background: "linear-gradient(160deg,#262626,#0c0c0c)", color: "#fff",
    }}>
      <span aria-hidden style={{ fontSize: 34 }}>🎟️</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 16, fontWeight: 800, background: gold, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>{rules.title}</span>
        <span style={{ display: "block", fontSize: 12, color: "#d6d6d6", marginTop: 2 }}>
          {mine ? (isWin(mine.kind) ? `You won ${mine.label} · ${mine.code}` : "Thanks for your review!") : `Review us on Google & scratch${top ? ` — win up to ${top}` : " to win"}`}
        </span>
      </span>
      <span style={{ fontWeight: 800, color: "var(--gold)" }}>›</span>
    </button>
  );
}

export function ScratchFlow({ db, prefill, inApp, flash }: { db: Db; prefill?: { name: string; phone: string }; inApp?: boolean; flash?: (m: string) => void }) {
  const rules = scratchRulesOf(db.scratchRules);
  const google = liveTasks(db.loyaltyTasks).find((t) => t.kind === "google_review")?.url ?? SHOP_LINKS.google_review;
  const [name, setName] = useState(prefill?.name ?? "");
  const [phone, setPhone] = useState(prefill?.phone ?? "");
  const [step, setStep] = useState<"details" | "review" | "scratch">("details");
  const [opened, setOpened] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<{ card: ScratchCard; already: boolean } | null>(null);
  const [revealed, setRevealed] = useState(false);

  // In the app the customer may already have scratched — show that card.
  useEffect(() => {
    if (!prefill) return;
    const had = cardOfPhone(db.scratchCards, prefill.phone);
    if (had && rules.onePerPhone) { setResult({ card: had, already: true }); setRevealed(true); setStep("scratch"); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!rules.enabled) {
    return <div style={{ ...card, padding: 18, textAlign: "center" }}><p style={{ margin: 0, fontWeight: 700 }}>Scratch & Win is closed right now.</p><p style={small}>Thank you for supporting Pushpak!</p></div>;
  }

  const next = () => {
    const e = validateEntrant(name, phone);
    if (e) { setErr(e); return; }
    setErr(null);
    const had = cardOfPhone(db.scratchCards, phone);
    if (had && rules.onePerPhone) { setResult({ card: had, already: true }); setRevealed(true); setStep("scratch"); return; }
    setStep("review");
  };
  const scratchNow = () => {
    const r = drawScratchCard(name, phone, inApp ? name.trim() : "Scratch & Win page");
    if ("error" in r) { setErr(r.error); return; }
    setErr(null); setResult(r); setRevealed(r.already); setStep("scratch");
  };

  const others = liveTasks(db.loyaltyTasks).filter((t) => t.kind !== "google_review");
  const stepDot = (n: number, on: boolean) => <span style={{ width: 26, height: 26, borderRadius: 13, display: "inline-grid", placeItems: "center", fontSize: 12.5, fontWeight: 800, background: on ? "#111" : "#e6e6e8", color: on ? "var(--gold)" : "#888" }}>{n}</span>;
  const idx = step === "details" ? 1 : step === "review" ? 2 : 3;

  return (
    <div>
      {/* Hero */}
      <div style={{ borderRadius: 16, border: "2px solid var(--gold)", padding: "18px 16px", color: "#fff", textAlign: "center", background: "radial-gradient(circle at 80% 20%, #3a3a3a 0%, #151515 55%, #0b0b0b 100%)", boxShadow: "0 6px 18px rgba(0,0,0,.18)" }}>
        <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: ".14em", color: "var(--gold)" }}>PUSHPAK REFRIGERATION CENTRE</span>
        <div aria-hidden style={{ fontSize: 34, lineHeight: 1, marginTop: 6 }}>🎟️</div>
        <h2 style={{ margin: "4px 0 0", fontSize: 30, lineHeight: 1.05, fontWeight: 800, background: gold, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>{rules.title}</h2>
        <p style={{ margin: "6px 0 0", fontSize: 12.5, color: "#d6d6d6" }}>{rules.subtitle}</p>
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, margin: "14px 0 4px" }}>
        {stepDot(1, idx >= 1)}<span style={{ width: 24, height: 2, background: idx >= 2 ? "#111" : "#e6e6e8" }} />
        {stepDot(2, idx >= 2)}<span style={{ width: 24, height: 2, background: idx >= 3 ? "#111" : "#e6e6e8" }} />
        {stepDot(3, idx >= 3)}
      </div>
      <p style={{ ...small, textAlign: "center", margin: "0 0 12px" }}>{["Your details", "Google review", "Scratch your card"][idx - 1]}</p>

      {step === "details" && (
        <div style={{ ...card, padding: 16 }}>
          <span style={label}>Your name</span>
          <input aria-label="Your name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Neha Gupta" style={{ ...field, marginBottom: 12 }} autoComplete="name" />
          <span style={label}>Mobile number</span>
          <div style={{ display: "flex", gap: 8 }}>
            <span style={{ ...field, width: 64, flexShrink: 0, textAlign: "center", color: "var(--ink-soft)" }}>+91</span>
            <input aria-label="Mobile number" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d ]/g, ""))} placeholder="98765 43210" style={field} autoComplete="tel-national" />
          </div>
          {err && <p role="alert" style={{ margin: "10px 0 0", fontSize: 13, fontWeight: 600, color: "var(--error-text)" }}>{err}</p>}
          <div style={{ marginTop: 14 }}><PrimaryButton onClick={next}>Next</PrimaryButton></div>
          <p style={{ ...small, textAlign: "center", marginTop: 8 }}>One scratch card per mobile number.</p>
        </div>
      )}

      {step === "review" && (
        <div style={{ ...card, padding: 16 }}>
          <p style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>⭐ Write a Google review</p>
          <p style={{ ...small, marginTop: 4 }}>Tap below, give us stars and a few words about our service, post it, then come back here to scratch your card.</p>
          <a href={google} target="_blank" rel="noopener noreferrer" onClick={() => setOpened(true)} className="press"
            style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 12, padding: "13px 14px", borderRadius: 10, background: "#111", color: "#fff", fontWeight: 700, fontSize: 14.5, textDecoration: "none", border: "2px solid var(--gold)" }}>
            ⭐ Write review on Google {opened ? "✓" : "›"}
          </a>
          {err && <p role="alert" style={{ margin: "10px 0 0", fontSize: 13, fontWeight: 600, color: "var(--error-text)" }}>{err}</p>}
          <div style={{ marginTop: 12 }}><PrimaryButton disabled={!opened} onClick={scratchNow}>I&apos;ve posted my review — Scratch now 🎟️</PrimaryButton></div>
          {!opened && <p style={{ ...small, textAlign: "center", marginTop: 6 }}>Open Google and post your review first.</p>}
          <button type="button" onClick={() => { setStep("details"); setErr(null); }} style={{ display: "block", margin: "10px auto 0", background: "none", border: "none", color: "var(--ink-soft)", fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}>‹ Change name / number</button>
        </div>
      )}

      {step === "scratch" && result && (
        <div>
          {result.already && <p style={{ ...small, textAlign: "center", margin: "0 0 10px", fontWeight: 600 }}>You have already scratched your card with this number:</p>}
          <ScratchCardView c={result.card} revealed={revealed} onReveal={() => { setRevealed(true); if (isWin(result.card.kind)) flash?.(`You won ${result.card.label}! 🎉`); }} />
          {revealed && (
            <div style={{ ...card, padding: 14, marginTop: 12 }}>
              <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5 }}>{prizeHowTo(result.card)}</p>
              {isWin(result.card.kind) && result.card.kind !== "points" && <p style={{ ...small, marginTop: 6 }}>Name: <b>{result.card.name}</b> · Mobile: <b>{result.card.phone}</b> — take a screenshot of this screen.</p>}
            </div>
          )}
          {revealed && others.length > 0 && (
            <>
              <p style={{ margin: "16px 2px 8px", fontSize: 15, fontWeight: 700 }}>Stay connected with Pushpak</p>
              <div style={{ display: "grid", gap: 8 }}>
                {others.map((t) => (
                  <a key={t.id} href={t.url} target="_blank" rel="noopener noreferrer" className="press" style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 14px", borderRadius: 10, background: "#fff", border: "1.5px solid var(--line-strong)", color: "var(--ink)", textDecoration: "none", fontWeight: 600, fontSize: 14 }}>
                    <span aria-hidden style={{ fontSize: 20 }}>{LOYALTY_ICON[t.kind]}</span><span style={{ flex: 1 }}>{t.title}</span><span style={{ fontSize: 12.5, color: "var(--gold-dark)", fontWeight: 700 }}>{LOYALTY_CTA[t.kind]} ›</span>
                  </a>
                ))}
              </div>
            </>
          )}
          {revealed && !inApp && (
            <a href="/?go=rewards" style={{ display: "block", textAlign: "center", marginTop: 16, fontSize: 13.5, fontWeight: 700, color: "var(--ink)" }}>Open the Pushpak app — earn more reward points ›</a>
          )}
        </div>
      )}
    </div>
  );
}

/** The card: prize underneath, a gold layer on top that the finger scratches off. */
function ScratchCardView({ c, revealed, onReveal }: { c: ScratchCard; revealed: boolean; onReveal: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const moves = useRef(0);
  const done = useRef(revealed);

  useEffect(() => {
    if (revealed) return;
    const cv = ref.current;
    if (!cv) return;
    const r = cv.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
    const g = cv.getContext("2d");
    if (!g) return;
    g.scale(dpr, dpr);
    const grad = g.createLinearGradient(0, 0, r.width, r.height);
    grad.addColorStop(0, "#f7d77c"); grad.addColorStop(0.5, "#e8b23a"); grad.addColorStop(1, "#b9851f");
    g.fillStyle = grad; g.fillRect(0, 0, r.width, r.height);
    g.fillStyle = "rgba(255,255,255,.18)";
    for (let i = -r.height; i < r.width; i += 14) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + r.height, r.height); g.lineTo(i + r.height + 5, r.height); g.lineTo(i + 5, 0); g.fill(); }
    g.fillStyle = "#3b2a05"; g.textAlign = "center"; g.textBaseline = "middle";
    g.font = "800 22px Poppins, system-ui, sans-serif"; g.fillText("SCRATCH HERE", r.width / 2, r.height / 2 - 10);
    g.font = "600 13px Poppins, system-ui, sans-serif"; g.fillText("☝️ rub with your finger", r.width / 2, r.height / 2 + 16);
  }, [revealed]);

  const pos = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const scratch = (p: { x: number; y: number }) => {
    const g = ref.current?.getContext("2d");
    if (!g) return;
    g.globalCompositeOperation = "destination-out";
    g.lineWidth = 36; g.lineCap = "round"; g.lineJoin = "round";
    g.beginPath(); g.moveTo((last.current ?? p).x, (last.current ?? p).y); g.lineTo(p.x, p.y); g.stroke();
    last.current = p;
    if (++moves.current % 8 === 0) check();
  };
  const check = () => {
    const cv = ref.current;
    const g = cv?.getContext("2d");
    if (!cv || !g || done.current) return;
    const { data } = g.getImageData(0, 0, cv.width, cv.height);
    let clear = 0, n = 0;
    for (let i = 3; i < data.length; i += 4 * 40) { n++; if (data[i] < 40) clear++; }
    if (clear / n > 0.45) { done.current = true; onReveal(); }
  };

  const win = isWin(c.kind);
  return (
    <div>
      <div style={{ position: "relative", height: 190, borderRadius: 16, overflow: "hidden", border: "3px solid var(--gold)", boxShadow: "0 8px 22px rgba(0,0,0,.2)", background: win ? "radial-gradient(circle at 50% 30%, #fff8e6, #fff 70%)" : "#fafafa", touchAction: "none" }}>
        <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", textAlign: "center", padding: 12 }}>
          <div>
            <div aria-hidden style={{ fontSize: 40, lineHeight: 1 }}>{win ? "🎉" : "🙏"}</div>
            <p style={{ margin: "6px 0 0", fontSize: 12, fontWeight: 800, letterSpacing: ".12em", color: win ? "#8a6410" : "#777" }}>{win ? "YOU WON" : "OOPS!"}</p>
            <p style={{ margin: "2px 0 0", fontSize: 26, fontWeight: 800, color: "#111", lineHeight: 1.1 }}>{c.label}</p>
            {win && <p style={{ margin: "8px 0 0", display: "inline-block", padding: "4px 12px", borderRadius: 999, background: "#111", color: "var(--gold)", fontWeight: 800, letterSpacing: ".08em", fontSize: 14 }}>{c.code}</p>}
          </div>
        </div>
        {!revealed && (
          <canvas ref={ref} aria-label="Scratch card — rub to reveal your prize" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", cursor: "grab", touchAction: "none" }}
            onPointerDown={(e) => { drawing.current = true; last.current = null; (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId); scratch(pos(e)); }}
            onPointerMove={(e) => { if (drawing.current) scratch(pos(e)); }}
            onPointerUp={() => { drawing.current = false; last.current = null; check(); }}
            onPointerCancel={() => { drawing.current = false; last.current = null; }} />
        )}
      </div>
      {!revealed && <button type="button" onClick={() => { done.current = true; onReveal(); }} style={{ display: "block", margin: "8px auto 0", background: "none", border: "none", color: "var(--ink-soft)", fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}>Tap here to reveal</button>}
    </div>
  );
}

/** Public page for the shop QR: no login needed. */
export function ScratchPage() {
  const db = useDb();
  const [toast, setToast] = useState<string | null>(null);
  const t = useRef<ReturnType<typeof setTimeout>>(undefined);
  const flash = (m: string) => { setToast(m); clearTimeout(t.current); t.current = setTimeout(() => setToast(null), 2400); };
  return (
    <PhoneShell>
      <div className="no-scroll" style={{ flex: 1, minHeight: 0, overflowY: "auto", background: "#fff" }}>
        <div className="bb-header" style={{ gridTemplateColumns: "1fr" }}>
          <div className="bb-logo"><BrandMark size={34} /><Wordmark /></div>
        </div>
        <div style={{ padding: "14px 16px 28px" }}><ScratchFlow db={db} flash={flash} /></div>
      </div>
      <Toast msg={toast} />
    </PhoneShell>
  );
}
