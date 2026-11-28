/**
 * BUG-11/12 — استعادة الجدولات بعد إعادة التشغيل:
 * لا تُشغَّل مهمة ماتّ موعدها منذ زمن، ويُسجَّل فشل حفظ القاعدة بدل ابتلاعه.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const m = vi.hoisted(() => ({
  rows: [],
  update: vi.fn(async () => true),
  queue: vi.fn(async () => ({ jobId: "job-restored" })),
}));

vi.mock("../server/services/db.js", () => ({
  db: {
    listSchedules: async () => m.rows,
    updateSchedule: (...a) => m.update(...a),
    addSchedule: async () => true,
  },
}));

vi.mock("../server/services/ytdlpService.js", () => ({
  assertUrl: async (u) => u,
  queueDownload: (...a) => m.queue(...a),
}));

import { restoreSchedules, listSchedules } from "../server/services/schedulerService.js";

describe("استعادة الجدولات", () => {
  beforeEach(() => {
    m.rows = [];
    m.update.mockClear();
    m.queue.mockClear();
  });

  it("جدولة متأخرة أكثر من 5 دقائق تُعلَّم خطأ ولا تُنفَّذ", async () => {
    const id = "restore-old-" + Date.now();
    m.rows = [{ id, url: "https://example.com/old", runAt: new Date(Date.now() - 10 * 60_000).toISOString(), status: "pending", options: {} }];
    await restoreSchedules();
    const rec = listSchedules().find((r) => r.id === id);
    expect(rec.status).toBe("error");
    expect(rec.error).toContain("انتهت صلاحية");
    expect(m.queue).not.toHaveBeenCalled();
    expect(m.update).toHaveBeenCalledWith(id, expect.objectContaining({ status: "error" }));
  });

  it("جدولة متأخرة دقيقة واحدة تُنفَّذ بعد الاستعادة", async () => {
    const id = "restore-recent-" + Date.now();
    m.rows = [{ id, url: "https://example.com/recent", runAt: new Date(Date.now() - 60_000).toISOString(), status: "pending", options: {} }];
    await restoreSchedules();
    expect(m.queue).toHaveBeenCalled();
    expect(listSchedules().find((r) => r.id === id).status).toBe("done");
  });
});
