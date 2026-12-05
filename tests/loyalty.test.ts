// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/app/lib/data";
import {
  resetDemo, startFresh, submitLoyaltyClaim, drawScratchCard, redeemScratchCard, generateScratchCards, deleteUnusedCards, addScratchPrize, addCustomer, decideLoyaltyClaim, redeemPoints, adjustPoints, addLoyaltyTask, updateLoyaltyTask, setLoyaltyRules,
} from "@/app/lib/store";
import { PLACEHOLDER_URLS, applyShopLinks, balanceOf, liveTasks, seedLoyaltyTasks, taskState } from "@/app/lib/loyalty";
import { SHOP_LINKS, unusedCards } from "@/app/lib/scratch";

const db = (): Db => JSON.parse(localStorage.getItem("prc:db:v1")!);
const SHOT = "data:image/png;base64,AAAA";

describe("loyalty rewards", () => {
  beforeAll(() => resetDemo());

  it("seeds Google / Instagram / WhatsApp tasks with the shop's links", () => {
    const live = liveTasks(db().loyaltyTasks);
    expect(live.map((t) => t.kind)).toEqual(["google_review", "instagram", "whatsapp"]);
    expect(live[0].url).toBe("https://g.page/r/CXF3P6dctwqxEBE/review");
    expect(balanceOf(db().loyaltyLedger, "c1")).toBe(100);
  });

  it("needs a screenshot and handle, then waits for the office", () => {
    expect(submitLoyaltyClaim("c3", "lt3", { handle: "x", screenshot: SHOT }, "Test")).toEqual({ error: "This reward is not available any more." });
    expect(submitLoyaltyClaim("c3", "lt5", { handle: "", screenshot: null }, "Test")).toEqual({ error: "Upload a screenshot as proof." });
    const r = submitLoyaltyClaim("c3", "lt5", { handle: "", screenshot: SHOT }, "Test");
    expect("id" in r && !r.approved).toBe(true);
    expect(taskState(db().loyaltyClaims, "c3", "lt5")).toBe("pending");
    expect(submitLoyaltyClaim("c3", "lt5", { handle: "", screenshot: SHOT }, "Test")).toEqual({ error: "Already sent — the office is checking it." });
    expect(balanceOf(db().loyaltyLedger, "c3")).toBe(0);
    expect(db().notifications.some((n) => n.to === "admin" && n.title.includes("WhatsApp"))).toBe(true);
  });

  it("approve credits points once; reject needs a reason and allows retry", () => {
    const id = db().loyaltyClaims!.find((c) => c.customerId === "c3")!.id;
    expect(decideLoyaltyClaim(id, true, "", "Admin")).toBeNull();
    expect(decideLoyaltyClaim(id, true, "", "Admin")).toMatch(/Already approved/);
    expect(balanceOf(db().loyaltyLedger, "c3")).toBe(50);
    expect(submitLoyaltyClaim("c3", "lt5", { handle: "x", screenshot: SHOT }, "Test")).toEqual({ error: "You have already earned points for this." });

    const r = submitLoyaltyClaim("c3", "lt1", { handle: "Amit", screenshot: SHOT }, "Test");
    const rid = "id" in r ? r.id : "";
    expect(decideLoyaltyClaim(rid, false, "", "Admin")).toMatch(/reason/);
    expect(decideLoyaltyClaim(rid, false, "Review not found", "Admin")).toBeNull();
    expect(taskState(db().loyaltyClaims, "c3", "lt1")).toBe("rejected");
    expect("id" in submitLoyaltyClaim("c3", "lt1", { handle: "Amit", screenshot: SHOT }, "Test")).toBe(true);
  });

  it("redeems with minimum and balance checks; adjusts with a reason", () => {
    expect(redeemPoints("c1", 50, "J-1", "Admin")).toMatch(/Minimum 100/);
    expect(redeemPoints("c1", 500, "J-1", "Admin")).toMatch(/Only 100/);
    expect(redeemPoints("c1", 100, "J-1042", "Admin")).toBeNull();
    expect(balanceOf(db().loyaltyLedger, "c1")).toBe(0);
    expect(adjustPoints("c1", 25, "", "Admin")).toMatch(/reason/);
    expect(adjustPoints("c1", -5, "Fix", "Admin")).toMatch(/Balance is only 0/);
    expect(adjustPoints("c1", 25, "Referred a friend", "Admin")).toBeNull();
    expect(balanceOf(db().loyaltyLedger, "c1")).toBe(25);
  });

  it("admin manages tasks and auto-approve", () => {
    expect(addLoyaltyTask({ kind: "youtube", title: "YT", subtitle: "", url: "not a link", points: 10, needsScreenshot: false, askHandle: false, enabled: true }, "Admin")).toEqual({ error: "Enter the full link (starting with https://)." });
    const r = addLoyaltyTask({ kind: "youtube", title: "Subscribe", subtitle: "", url: "https://youtube.com/@pushpak", points: 10, needsScreenshot: false, askHandle: false, enabled: true }, "Admin");
    const tid = "id" in r ? r.id : "";
    expect(updateLoyaltyTask(tid, { points: 0 }, "Admin")).toMatch(/Points/);
    expect(setLoyaltyRules({ autoApprove: true }, "Admin")).toBeNull();
    const c = submitLoyaltyClaim("c2", tid, { handle: "", screenshot: null }, "Test");
    expect("approved" in c && c.approved).toBe(true);
    expect(balanceOf(db().loyaltyLedger, "c2")).toBe(10);
  });

  it("fresh start keeps tasks and rules but drops claims and points", () => {
    startFresh();
    expect(db().loyaltyTasks!.length).toBeGreaterThan(0);
    expect(db().loyaltyClaims).toEqual([]);
    expect(db().loyaltyLedger).toEqual([]);
  });
});

describe("scratch & win", () => {
  beforeAll(() => resetDemo());

  it("upgrade puts the real links in place of placeholders, adds WhatsApp, hides Facebook", () => {
    const now = "2026-12-05T09:00";
    const old = seedLoyaltyTasks(now).filter((t) => t.kind !== "whatsapp").map((t) => ({ ...t, url: PLACEHOLDER_URLS[["google_review", "instagram", "facebook", "youtube"].indexOf(t.kind)], enabled: t.kind !== "youtube" }));
    const out = applyShopLinks(old, now);
    expect(out.find((t) => t.kind === "google_review")!.url).toBe(SHOP_LINKS.google_review);
    expect(out.find((t) => t.kind === "instagram")!.url).toBe(SHOP_LINKS.instagram);
    expect(out.find((t) => t.kind === "whatsapp")!.url).toBe(SHOP_LINKS.whatsapp);
    expect(out.find((t) => t.kind === "facebook")!.enabled).toBe(false);
    // an admin-set link is kept
    expect(applyShopLinks([{ ...old[0], url: "https://g.page/r/other/review" }], now)[0].url).toBe("https://g.page/r/other/review");
  });

  it("seeds 100 shuffled cards with unique codes", () => {
    const cards = db().scratchCards!;
    expect(cards.length).toBe(100);
    expect(new Set(cards.map((c) => c.code)).size).toBe(100);
    expect(cards.filter((c) => c.kind === "tryagain").length).toBe(50);
  });

  it("validates name + mobile, gives one card per number", () => {
    expect(drawScratchCard("", "9811111111", "T")).toEqual({ error: "Enter your name." });
    expect(drawScratchCard("Ravi", "12345", "T")).toEqual({ error: "Enter a valid 10-digit mobile number." });
    const a = drawScratchCard("Ravi", "98111 11111", "T");
    if ("error" in a) throw new Error(a.error);
    expect(a.already).toBe(false);
    expect(a.card.status).toBe("Scratched");
    expect(a.card.phone).toBe("9811111111");
    const b = drawScratchCard("Ravi again", "+91 9811111111", "T");
    expect("card" in b && b.already && b.card.code === a.card.code).toBe(true);
    expect(unusedCards(db().scratchCards).length).toBe(99);
    expect(db().notifications.some((n) => n.to === "admin" && n.body.includes(a.card.code))).toBe(true);
  });

  it("generates a batch from the admin's mix and draws only what is left", () => {
    expect(deleteUnusedCards(null, "Admin")).toBe(99);
    expect(drawScratchCard("Sita", "9822222222", "T")).toEqual({ error: "All scratch cards have been given out — please ask the shop. Thank you for your review!" });
    expect(generateScratchCards({}, "Admin")).toEqual({ error: "Enter how many cards of each prize to make." });
    const r = generateScratchCards({ sp3: 2 }, "Admin");
    expect(r).toEqual({ batch: "B2", count: 2 });
    const won = drawScratchCard("Sita", "9822222222", "T");
    if ("error" in won) throw new Error(won.error);
    expect(won.card.label).toBe("Free AC filter cleaning");
    expect(redeemScratchCard(won.card.id, "J-1", "Admin")).toBeNull();
    expect(redeemScratchCard(won.card.id, "", "Admin")).toBe("Already redeemed.");
  });

  it("points prize credits now for an app customer, or on sign-up for a new number", () => {
    expect("id" in addScratchPrize({ kind: "points", label: "25 points", value: 25, enabled: true }, "Admin")).toBe(true);
    const pid = db().scratchPrizes!.find((p) => p.label === "25 points")!.id;
    deleteUnusedCards(null, "Admin");
    generateScratchCards({ [pid]: 2 }, "Admin");
    const before = balanceOf(db().loyaltyLedger, "c1");
    drawScratchCard("Rajesh", "9876543210", "T"); // c1's phone
    expect(balanceOf(db().loyaltyLedger, "c1")).toBe(before + 25);
    const x = drawScratchCard("New Person", "9833333333", "T");
    expect("card" in x && x.card.pointsCredited).toBeFalsy();
    const id = addCustomer({ name: "New Person", phone: "9833333333", address: "a", area: "b", type: "Residential", contactPref: "Call" } as never, "Test");
    expect(balanceOf(db().loyaltyLedger, id)).toBe(25);
  });

  it("prize validation", () => {
    expect(addScratchPrize({ kind: "discount", label: "₹ OFF", value: 0, enabled: true }, "Admin")).toEqual({ error: "Enter the ₹ discount." });
    expect(addScratchPrize({ kind: "gift", label: "", value: 0, enabled: true }, "Admin")).toEqual({ error: "Enter what the customer wins (e.g. ₹100 OFF)." });
  });
});
