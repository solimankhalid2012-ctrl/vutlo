/**
 * SEC-01/SEC-17 — جدولة آمنة: رفض الرابط قبل تخزينه، سقف الجدولات،
 * ومعرّف idempotency لمنع تكرار الطلب عند إعادة المحاولة.
 */
import { describe, it, expect } from "vitest";
import { scheduleDownload, listSchedules, cancelSchedule } from "../server/services/schedulerService.js";

const future = () => new Date(Date.now() + 3600_000).toISOString();
const own = "schedule-security-guest";

describe("أمان /api/schedule", () => {
  it("رابط غير صالح يُرفض فوراً ولا ينشئ سجلاً", async () => {
    const before = listSchedules().length;
    await expect(scheduleDownload({ url: "not-a-url", runAt: future(), userId: own }))
      .rejects.toMatchObject({ status: 400, expose: true });
    expect(listSchedules()).toHaveLength(before);
  });

  it("رابط داخلي (SSRF) يُرفض فوراً ولا ينشئ سجلاً", async () => {
    const before = listSchedules().length;
    await expect(scheduleDownload({ url: "http://127.0.0.1:4010/api/health", runAt: future(), userId: own }))
      .rejects.toMatchObject({ status: 400, expose: true });
    expect(listSchedules()).toHaveLength(before);
  });

  it("idempotency-key يعيد نفس الجدولة بدل إنشاء replica", async () => {
    const key = `idem-${Date.now()}`;
    const payload = { url: "https://93.184.216.34/v", runAt: future(), userId: own, idempotencyKey: key };
    const a = await scheduleDownload(payload);
    const b = await scheduleDownload(payload);
    expect(b.id).toBe(a.id);
    expect(listSchedules().filter((r) => r.id === a.id)).toHaveLength(1);
    await cancelSchedule(a.id, own);
  });

  it("سقف 20 جدولة معلّقة لكل ضيف", async () => {
    const guest = `cap-${Date.now()}`;
    const ids = [];
    for (let i = 0; i < 20; i++) {
      const rec = await scheduleDownload({ url: "https://93.184.216.34/v", runAt: future(), userId: guest });
      ids.push(rec.id);
    }
    await expect(scheduleDownload({ url: "https://93.184.216.34/v", runAt: future(), userId: guest }))
      .rejects.toThrow(/20 جدولة/);
    for (const id of ids) await cancelSchedule(id, guest);
  });
});
