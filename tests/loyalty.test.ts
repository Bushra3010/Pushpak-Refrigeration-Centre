// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/app/lib/data";
import {
  resetDemo, startFresh, submitLoyaltyClaim, decideLoyaltyClaim, redeemPoints, adjustPoints, addLoyaltyTask, updateLoyaltyTask, setLoyaltyRules,
} from "@/app/lib/store";
import { balanceOf, liveTasks, taskState } from "@/app/lib/loyalty";

const db = (): Db => JSON.parse(localStorage.getItem("prc:db:v1")!);
const SHOT = "data:image/png;base64,AAAA";

describe("loyalty rewards", () => {
  beforeAll(() => resetDemo());

  it("seeds Google / Instagram / Facebook tasks", () => {
    expect(liveTasks(db().loyaltyTasks).map((t) => t.kind)).toEqual(["google_review", "instagram", "facebook"]);
    expect(balanceOf(db().loyaltyLedger, "c1")).toBe(100);
  });

  it("needs a screenshot and handle, then waits for the office", () => {
    expect(submitLoyaltyClaim("c3", "lt3", { handle: "", screenshot: null }, "Test")).toEqual({ error: "Upload a screenshot as proof." });
    const r = submitLoyaltyClaim("c3", "lt3", { handle: "Amit FB", screenshot: SHOT }, "Test");
    expect("id" in r && !r.approved).toBe(true);
    expect(taskState(db().loyaltyClaims, "c3", "lt3")).toBe("pending");
    expect(submitLoyaltyClaim("c3", "lt3", { handle: "Amit FB", screenshot: SHOT }, "Test")).toEqual({ error: "Already sent — the office is checking it." });
    expect(balanceOf(db().loyaltyLedger, "c3")).toBe(0);
    expect(db().notifications.some((n) => n.to === "admin" && n.title.includes("Facebook"))).toBe(true);
  });

  it("approve credits points once; reject needs a reason and allows retry", () => {
    const id = db().loyaltyClaims!.find((c) => c.customerId === "c3")!.id;
    expect(decideLoyaltyClaim(id, true, "", "Admin")).toBeNull();
    expect(decideLoyaltyClaim(id, true, "", "Admin")).toMatch(/Already approved/);
    expect(balanceOf(db().loyaltyLedger, "c3")).toBe(50);
    expect(submitLoyaltyClaim("c3", "lt3", { handle: "x", screenshot: SHOT }, "Test")).toEqual({ error: "You have already earned points for this." });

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
