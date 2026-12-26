import { beforeEach, describe, expect, it, vi } from "vitest";
import fixture from "../src/demo/fixture.json";
import { createPhone, type Native } from "../src/mobile/phone";

const fx = fixture as any;

/** Swift's side, in memory. */
function host(over: Record<string, (a: any) => string | null | Promise<string | null>> = {}) {
  const files: Record<string, string> = {}, calls: string[] = [], sent: Record<string, any> = {};
  let key = false;
  const native: Native = async (op, a: any = {}) => {
    calls.push(op);
    if (over[op]) return over[op](a);
    if (op === "read") return files[a.name] ?? null;
    if (op === "write") { files[a.name] = a.text; return null; }
    if (op === "hasKey") return key ? "1" : "0";
    if (op === "setKey") { key = true; return null; }
    if (op === "farm") return JSON.stringify({ farm: fx.farm, id: 150782 });
    if (op === "market") return JSON.stringify({ data: { flowerPrice: 0.14, reports: { "2026-12-26": { items: {} } } } });
    if (op === "widget" || op === "alerts") { sent[op] = JSON.parse(a.text); return null; }
    return null;
  };
  return { native, files, calls, sent };
}

beforeEach(() => {
  vi.stubGlobal("document", { visibilityState: "visible", addEventListener: () => {} });
  vi.useFakeTimers({ toFake: ["setInterval"] });
});

describe("iPhone and iPad bridge", () => {
  it("asks for the key first, then reads the farm and keeps it", async () => {
    const h = host();
    const b = createPhone(h.native, 0);
    expect((await b.getState()).status).toBe("needs-setup");
    const s = await b.saveSettings({ apiKey: "secret", farmId: "150782" });
    expect(s.error).toBeUndefined();
    expect(s.status).toBe("ready");
    expect(s.farmId).toBe(150782);
    // The key goes to the keychain only.
    expect(Object.values(h.files).some((t) => t.includes("secret"))).toBe(false);
    expect(h.sent.widget.timers.length).toBeGreaterThan(0);
    // The next opening starts with the last data, before any call to the game.
    const again = await createPhone(h.native, 0).getState();
    expect(again.farm).toBeTruthy();
    expect(again.snapshots).toHaveLength(1);
  });

  it("keeps the last data on screen when a reading fails", async () => {
    let down = false;
    const h = host({ farm: () => { if (down) throw new Error("Sunflower Land a répondu 500."); return JSON.stringify({ farm: fx.farm, id: 150782 }); } });
    const b = createPhone(h.native, 0);
    await b.saveSettings({ apiKey: "k", farmId: "150782" });
    down = true;
    const s = await b.refresh();
    expect(s.status).toBe("error");
    expect(s.error).toBe("Sunflower Land a répondu 500.");
    expect(s.farm).toBeTruthy();
  });

  it("completes the counters with the GitHub readings", async () => {
    const at = Date.now() - 5 * 86_400_000;
    const h = host({ remote: (a) => (a.name === "snapshots.json" ? JSON.stringify([{ at, farmActivity: { "Wheat Harvested": 1, "Oil Drilled": 4 } }]) : null) });
    const s = await createPhone(h.native, 0).saveSettings({ apiKey: "k", farmId: "150782" });
    expect(s.snapshots[0]).toEqual({ at, farmActivity: { "Wheat Harvested": 1 } });
  });

  it("asks before the first alert", async () => {
    const h = host();
    const b = createPhone(h.native, 0);
    await b.setWidget({ notify: ["sheep"] });
    expect(h.calls).toContain("askAlerts");
    expect((await b.getWidget()).notify).toEqual(["sheep"]);
  });
});
