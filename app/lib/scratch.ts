/* Scratch & Win — after a customer gives their name + mobile and writes a Google review, they
 * scratch a card and win whatever is under it. Admin sets the prizes (discount, free gift / service,
 * bonus points or "Try again") and generates a batch of cards with the mix they want. Each card is
 * used once; one card per mobile number. Winners show the code at the shop to redeem. */

export const PRIZE_KINDS = ["discount", "gift", "points", "tryagain"] as const;
export type PrizeKind = (typeof PRIZE_KINDS)[number];
export const PRIZE_KIND_LABEL: Record<PrizeKind, string> = {
  discount: "₹ discount on service", gift: "Free gift / service", points: "Bonus loyalty points", tryagain: "Try again (no prize)",
};

export interface ScratchPrize {
  id: string;
  kind: PrizeKind;
  label: string;  // shown under the scratch: "₹100 OFF", "Free filter cleaning", "Better luck next time"
  value: number;  // ₹ for discount, points for points, 0 otherwise
  enabled: boolean;
}
export type PrizeDraft = Omit<ScratchPrize, "id">;

export type CardStatus = "Unused" | "Scratched" | "Redeemed";

export interface ScratchCard {
  id: string;          // SC-1001
  code: string;        // PRC-7K3Q — shown to the customer, checked at the shop
  batch: string;       // B1, B2 …
  createdAt: string;
  prizeId: string;
  kind: PrizeKind;
  label: string;
  value: number;
  status: CardStatus;
  name?: string;
  phone?: string;
  customerId?: string | null;
  scratchedAt?: string;
  pointsCredited?: boolean;
  redeemedAt?: string;
  redeemedBy?: string;
  note?: string;
}

export interface ScratchRules {
  enabled: boolean;
  onePerPhone: boolean;
  title: string;      // big text on the page
  subtitle: string;
}

export const DEFAULT_SCRATCH_RULES: ScratchRules = {
  enabled: true, onePerPhone: true, title: "Scratch & Win", subtitle: "Review us on Google and scratch a card — win a discount or a free service!",
};
export const scratchRulesOf = (r: Partial<ScratchRules> | undefined): ScratchRules => ({ ...DEFAULT_SCRATCH_RULES, ...(r ?? {}) });

export const isWin = (k: PrizeKind) => k !== "tryagain";
export const cleanPhone = (p: string) => p.replace(/\D/g, "").slice(-10);

export function validatePrize(p: PrizeDraft): string | null {
  if (!p.label.trim()) return "Enter what the customer wins (e.g. ₹100 OFF).";
  if (p.label.length > 40) return "Keep the prize text to 40 characters so it fits on the card.";
  if ((p.kind === "discount" || p.kind === "points") && (!Number.isInteger(p.value) || p.value < 1 || p.value > 100000)) return p.kind === "discount" ? "Enter the ₹ discount." : "Enter the points.";
  return null;
}

export function validateEntrant(name: string, phone: string): string | null {
  if (name.trim().length < 2) return "Enter your name.";
  if (!/^[6-9]\d{9}$/.test(cleanPhone(phone))) return "Enter a valid 10-digit mobile number.";
  return null;
}

const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L
export function makeCode(taken: Set<string>, rnd: () => number = Math.random): string {
  for (;;) {
    let c = "PRC-";
    for (let i = 0; i < 4; i++) c += CODE_CHARS[Math.floor(rnd() * CODE_CHARS.length)];
    if (!taken.has(c)) return c;
  }
}

/** Fisher–Yates shuffle so the prizes come out in random order. */
export function shuffle<T>(a: T[], rnd: () => number = Math.random): T[] {
  const x = [...a];
  for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; }
  return x;
}

export const unusedCards = (cards: ScratchCard[] | undefined) => (cards ?? []).filter((c) => c.status === "Unused");
export const cardOfPhone = (cards: ScratchCard[] | undefined, phone: string) => {
  const p = cleanPhone(phone);
  return (cards ?? []).filter((c) => c.status !== "Unused" && c.phone === p).sort((a, b) => (b.scratchedAt ?? "").localeCompare(a.scratchedAt ?? ""))[0];
};

/** What the customer does with a win. */
export function prizeHowTo(c: Pick<ScratchCard, "kind" | "value">): string {
  if (c.kind === "points") return `${c.value} points added to your Pushpak Rewards (log in to the app with this mobile number).`;
  if (c.kind === "tryagain") return "Thank you for your review! Follow us for offers and AC tips.";
  return "Show this code at the shop or to our technician at billing to claim it.";
}

export function seedScratchPrizes(): ScratchPrize[] {
  return [
    { id: "sp1", kind: "discount", label: "₹100 OFF", value: 100, enabled: true },
    { id: "sp2", kind: "discount", label: "₹50 OFF", value: 50, enabled: true },
    { id: "sp3", kind: "gift", label: "Free AC filter cleaning", value: 0, enabled: true },
    { id: "sp4", kind: "points", label: "50 bonus points", value: 50, enabled: true },
    { id: "sp5", kind: "tryagain", label: "Better luck next time", value: 0, enabled: true },
  ];
}

/** A first batch so the page works straight away: 100 cards. */
export const SEED_MIX: Record<string, number> = { sp1: 10, sp2: 20, sp3: 5, sp4: 15, sp5: 50 };

export function buildBatch(prizes: ScratchPrize[], mix: Record<string, number>, batch: string, startSeq: number, taken: Set<string>, at: string, rnd: () => number = Math.random): ScratchCard[] {
  const picks: ScratchPrize[] = [];
  prizes.forEach((p) => { for (let i = 0; i < (mix[p.id] ?? 0); i++) picks.push(p); });
  return shuffle(picks, rnd).map((p, i) => {
    const code = makeCode(taken, rnd);
    taken.add(code);
    return { id: `SC-${startSeq + i}`, code, batch, createdAt: at, prizeId: p.id, kind: p.kind, label: p.label, value: p.value, status: "Unused" as const };
  });
}

export function seedScratchCards(at: string): ScratchCard[] {
  return buildBatch(seedScratchPrizes(), SEED_MIX, "B1", 1001, new Set(), at);
}

/** Shop links the user gave on 2026-12-05 — used for the default tasks and to replace old placeholders. */
export const SHOP_LINKS = {
  google_review: "https://g.page/r/CXF3P6dctwqxEBE/review",
  instagram: "https://www.instagram.com/pushpakrefrigerationcentre",
  whatsapp: "https://whatsapp.com/channel/0029VaAHrY04tRryhVnsdK0k",
} as const;
