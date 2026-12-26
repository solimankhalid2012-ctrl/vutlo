/** موقع يردّ «نجاح» بملف وهمي: نعيد بترميز آخر، ولا نعلن اكتمال ملف لا يعمل. */
import { describe, it, expect, vi, afterAll } from "vitest";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "vutlo-junk-"));
process.env.DOWNLOAD_DIR = TMP;
const fake = vi.hoisted(() => ({ sorts: [], write: null }));
vi.mock("child_process", async (original) => ({
  ...(await original()),
  spawnSync: () => ({ status: 1 }),
  spawn: (_cmd, args) => {
    const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), pid: undefined, exitCode: null });
    const sort = args[args.indexOf("-S") + 1];
    fake.sorts.push(sort);
    setTimeout(() => { fake.write(args[args.indexOf("-o") + 1].replace("%(ext)s", "mp4"), sort); child.emit("close", 0, null); }, 5);
    return child;
  },
}));
const { queueDownload, waitForJob, otherCodecArgs, queueDepth } = await import("../server/services/ytdlpService.js");
const { isJunkMedia } = await import("../server/services/jobFiles.js");
afterAll(() => fs.rmSync(TMP, { recursive: true, force: true }));

const JUNK = Buffer.alloc(20, "B");
const VIDEO = Buffer.concat([Buffer.from([0, 0, 0, 28]), Buffer.from("ftypisom"), Buffer.alloc(5000, 7)]);
const run = async () => {
  fake.sorts = [];
  const { jobId } = await queueDownload("https://93.184.216.34/v");
  return waitForJob(jobId, { everyMs: 20 });
};

describe("ملف وهمي من المصدر", () => {
  it("يعيد المحاولة بلا H.264 ويسلّم الملف السليم", async () => {
    fake.write = (file, sort) => fs.writeFileSync(file, sort.includes("h264") ? JUNK : VIDEO);
    const job = await run();
    expect(job).toMatchObject({ status: "done", size: VIDEO.length });
    expect(fake.sorts).toHaveLength(2);
    expect(fake.sorts[1]).toBe("res:1080,acodec:aac,ext:mp4:m4a");
  });

  it("وهمي في الحالتين: خطأ واضح بلا ملف ولا خانة محجوزة", async () => {
    fake.write = (file) => fs.writeFileSync(file, JUNK);
    const job = await run();
    expect(job.status).toBe("error");
    expect(job.error).toContain("ملفاً فارغاً");
    expect(fs.readdirSync(TMP).filter((f) => f.startsWith(job.jobId))).toEqual([]);
    expect(queueDepth().active).toBe(0);
  });

  it("لا يتهم ملفاً سليماً، ويكشف الحشو الكبير", () => {
    const at = (name, data) => { const f = path.join(TMP, name); fs.writeFileSync(f, data); return f; };
    expect(isJunkMedia(at("ok.mp4", VIDEO))).toBe(false);
    expect(isJunkMedia(at("pad.mp4", Buffer.alloc(9000, 0)))).toBe(true);
    expect(isJunkMedia(path.join(TMP, "missing.mp4"))).toBe(false);
    expect(otherCodecArgs(["-S", "res:1080"])).toBeNull();
  });
});
