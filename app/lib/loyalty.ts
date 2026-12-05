/* Loyalty Rewards — customers earn points for a Google review, following Pushpak on Instagram /
 * Facebook / YouTube and similar tasks. The customer opens the link from the app, does the task,
 * uploads a screenshot as proof; the office checks it and approves, and the points are credited.
 * Points are spent as a discount on a service bill (office redeems them).
 * Admin controls the tasks (link, points, on/off, order) and the rules (₹ per point, minimum). */

import { SHOP_LINKS } from "./scratch";

export const LOYALTY_KINDS = ["google_review", "instagram", "facebook", "youtube", "whatsapp", "custom"] as const;
export type LoyaltyKind = (typeof LOYALTY_KINDS)[number];
export const LOYALTY_KIND_LABEL: Record<LoyaltyKind, string> = {
  google_review: "Google review", instagram: "Instagram follow", facebook: "Facebook follow", youtube: "YouTube subscribe", whatsapp: "WhatsApp", custom: "Other",
};
export const LOYALTY_ICON: Record<LoyaltyKind, string> = {
  google_review: "⭐", instagram: "📸", facebook: "👍", youtube: "▶️", whatsapp: "💬", custom: "🎁",
};
/** Button text on the customer's task card. */
export const LOYALTY_CTA: Record<LoyaltyKind, string> = {
  google_review: "Write review", instagram: "Follow", facebook: "Follow page", youtube: "Subscribe", whatsapp: "Join channel", custom: "Open",
};

export interface LoyaltyTask {
  id: string;
  kind: LoyaltyKind;
  title: string;      // "Review us on Google"
  subtitle: string;   // what exactly to do
  url: string;        // Google review link / Instagram profile / Facebook page
  points: number;
  needsScreenshot: boolean;
  askHandle: boolean; // ask the customer's Instagram / Facebook / Google name so the office can find it
  enabled: boolean;
  order: number;
  updatedAt: string;
  updatedBy: string;
}
export type TaskDraft = Omit<LoyaltyTask, "id" | "order" | "updatedAt" | "updatedBy">;

export type ClaimStatus = "Pending" | "Approved" | "Rejected";
export const CLAIM_STATUSES: ClaimStatus[] = ["Pending", "Approved", "Rejected"];

export interface LoyaltyClaim {
  id: string;          // LR-1001
  at: string;
  customerId: string;
  taskId: string;
  kind: LoyaltyKind;
  taskTitle: string;
  points: number;      // points at the time of the claim
  handle: string;      // name / @handle used on the platform
  screenshot: string | null; // data URL in this demo
  status: ClaimStatus;
  decidedAt?: string;
  decidedBy?: string;
  note?: string;
}

/** Points ledger: + earned / bonus, − redeemed / reversed. Balance = sum. */
export interface LoyaltyTxn {
  id: string;
  at: string;
  customerId: string;
  points: number;
  type: "Earned" | "Redeemed" | "Adjusted";
  text: string;
  ref?: string; // claim id or job id
  by: string;
}

export interface LoyaltyRules {
  enabled: boolean;     // show Rewards in the customer app
  rupeePerPoint: number; // 1 point = ₹x off
  minRedeem: number;     // minimum points to redeem at a time
  autoApprove: boolean;  // credit points straight away without office check
}

export const DEFAULT_LOYALTY_RULES: LoyaltyRules = { enabled: true, rupeePerPoint: 1, minRedeem: 100, autoApprove: false };

/** Placeholder links shipped with the demo — admin should replace them with the shop's real pages. */
export const PLACEHOLDER_URLS = [
  "https://www.google.com/search?q=Pushpak+Refrigeration+Centre",
  "https://www.instagram.com/",
  "https://www.facebook.com/",
  "https://www.youtube.com/",
];
export const isPlaceholderUrl = (u: string) => !u.trim() || PLACEHOLDER_URLS.includes(u.trim());

export const rulesOf = (r: Partial<LoyaltyRules> | undefined): LoyaltyRules => ({ ...DEFAULT_LOYALTY_RULES, ...(r ?? {}) });

export const liveTasks = (list: LoyaltyTask[] | undefined) => (list ?? []).filter((t) => t.enabled).sort((a, b) => a.order - b.order);

export const balanceOf = (ledger: LoyaltyTxn[] | undefined, customerId: string) =>
  (ledger ?? []).reduce((s, t) => (t.customerId === customerId ? s + t.points : s), 0);

export const earnedOf = (ledger: LoyaltyTxn[] | undefined, customerId: string) =>
  (ledger ?? []).reduce((s, t) => (t.customerId === customerId && t.points > 0 ? s + t.points : s), 0);

/** The claim that decides a task's state for a customer: an open or approved one beats a rejected one. */
export function claimFor(claims: LoyaltyClaim[] | undefined, customerId: string, taskId: string): LoyaltyClaim | undefined {
  const mine = (claims ?? []).filter((c) => c.customerId === customerId && c.taskId === taskId).sort((a, b) => b.at.localeCompare(a.at));
  return mine.find((c) => c.status !== "Rejected") ?? mine[0];
}

export type TaskState = "open" | "pending" | "done" | "rejected";
export function taskState(claims: LoyaltyClaim[] | undefined, customerId: string, taskId: string): TaskState {
  const c = claimFor(claims, customerId, taskId);
  if (!c) return "open";
  return c.status === "Approved" ? "done" : c.status === "Pending" ? "pending" : "rejected";
}

export function validateTask(t: TaskDraft): string | null {
  if (!t.title.trim()) return "Enter the task title.";
  if (t.title.length > 40) return "Keep the title to 40 characters.";
  if (t.subtitle.length > 120) return "Keep the description to 120 characters.";
  if (!/^https?:\/\/\S+$/i.test(t.url.trim())) return "Enter the full link (starting with https://).";
  if (!Number.isInteger(t.points) || t.points < 1 || t.points > 10000) return "Points must be a whole number from 1 to 10,000.";
  return null;
}

export function validateClaim(t: LoyaltyTask, proof: { handle: string; screenshot: string | null }): string | null {
  if (t.needsScreenshot && !proof.screenshot) return "Upload a screenshot as proof.";
  if (t.askHandle && !proof.handle.trim()) return t.kind === "google_review" ? "Enter the name shown on your Google review." : "Enter your profile name / @handle.";
  return null;
}

export function validateRedeem(balance: number, points: number, rules: LoyaltyRules): string | null {
  if (!Number.isInteger(points) || points <= 0) return "Enter the points to redeem.";
  if (points < rules.minRedeem) return `Minimum ${rules.minRedeem} points can be redeemed at a time.`;
  if (points > balance) return `Only ${balance} points available.`;
  return null;
}

export function seedLoyaltyTasks(now: string): LoyaltyTask[] {
  const T = (id: string, order: number, kind: LoyaltyKind, title: string, subtitle: string, url: string, points: number, enabled = true): LoyaltyTask =>
    ({ id, order, kind, title, subtitle, url, points, needsScreenshot: true, askHandle: true, enabled, updatedAt: now, updatedBy: "Admin" });
  return [
    T("lt1", 1, "google_review", "Review us on Google", "Rate Pushpak Refrigeration Centre and write a few words about our service.", SHOP_LINKS.google_review, 100),
    T("lt2", 2, "instagram", "Follow us on Instagram", "Follow our Instagram page for AC tips and offers.", SHOP_LINKS.instagram, 50),
    WA(now, 3),
    T("lt3", 4, "facebook", "Follow us on Facebook", "Like and follow the Pushpak Facebook page.", PLACEHOLDER_URLS[2], 50, false),
    T("lt4", 5, "youtube", "Subscribe on YouTube", "Subscribe to our channel for AC care videos.", PLACEHOLDER_URLS[3], 30, false),
  ];
}

const WA = (now: string, order: number): LoyaltyTask => ({
  id: "lt5", order, kind: "whatsapp", title: "Join our WhatsApp channel", subtitle: "Get offers, service reminders and AC tips on WhatsApp.",
  url: SHOP_LINKS.whatsapp, points: 50, needsScreenshot: true, askHandle: false, enabled: true, updatedAt: now, updatedBy: "Admin",
});

/** One-time fix for saved data: put the shop's real Google / Instagram links in place of placeholders,
 * add the WhatsApp channel task, and hide Facebook while it still has no real link. */
export function applyShopLinks(tasks: LoyaltyTask[], now: string): LoyaltyTask[] {
  const out = tasks.map((t) => {
    if (!isPlaceholderUrl(t.url)) return t;
    if (t.kind === "google_review") return { ...t, url: SHOP_LINKS.google_review, updatedAt: now };
    if (t.kind === "instagram") return { ...t, url: SHOP_LINKS.instagram, updatedAt: now };
    if (t.kind === "whatsapp") return { ...t, url: SHOP_LINKS.whatsapp, updatedAt: now };
    if (t.kind === "facebook" && t.enabled) return { ...t, enabled: false, updatedAt: now };
    return t;
  });
  if (!out.some((t) => t.kind === "whatsapp")) {
    const ig = out.find((t) => t.kind === "instagram");
    const order = ig ? ig.order + 0.5 : out.reduce((m, t) => Math.max(m, t.order), 0) + 1;
    out.push({ ...WA(now, order), id: out.some((t) => t.id === "lt5") ? `lt5-${out.length}` : "lt5" });
  }
  return out.sort((a, b) => a.order - b.order).map((t, i) => ({ ...t, order: i + 1 }));
}

/** Sample records for "Load sample data" (customers c1, c2 from the seed). */
export function seedLoyaltyActivity(now: string): { claims: LoyaltyClaim[]; ledger: LoyaltyTxn[] } {
  return {
    claims: [
      { id: "LR-1001", at: now, customerId: "c1", taskId: "lt1", kind: "google_review", taskTitle: "Review us on Google", points: 100, handle: "Rajesh Sharma", screenshot: null, status: "Approved", decidedAt: now, decidedBy: "Admin", note: "5★ review found" },
      { id: "LR-1002", at: now, customerId: "c2", taskId: "lt2", kind: "instagram", taskTitle: "Follow us on Instagram", points: 50, handle: "@priya.mehta", screenshot: null, status: "Pending" },
    ],
    ledger: [
      { id: "lx1", at: now, customerId: "c1", points: 100, type: "Earned", text: "Review us on Google", ref: "LR-1001", by: "Admin" },
    ],
  };
}
