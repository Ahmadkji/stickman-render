// node render_shard.cjs <shard> <shards> [jobDir] [outDir]
// Renders this shard's share of the frames of jobDir/anim.html (driven by jobDir/timeline.json)
// into outDir/seg-NNN.mp4. Same capture + encode settings as the local render.cjs, so the
// segments can be joined with `ffmpeg -f concat -c copy` without re-encoding.
const fs = require("fs"), path = require("path"), { spawn } = require("child_process");
const { chromium } = require("playwright-core");
const FF = process.env.FFMPEG || require("ffmpeg-static");
const CHROME = process.env.CHROME || "/usr/bin/google-chrome"; // "bundled" = Playwright's own Chromium
const [shard, shards] = [+process.argv[2], +process.argv[3]];
const JOB = path.resolve(process.argv[4] || "job"), OUT = path.resolve(process.argv[5] || "out");
const FPS = 30, W = 1080, H = 1920;
const CFG = JSON.parse(fs.readFileSync(path.join(JOB, "timeline.json"), "utf8"));
const total = Math.round(CFG.total * FPS), per = Math.ceil(total / shards);
const a = shard * per, b = Math.min(total, a + per);
fs.mkdirSync(OUT, { recursive: true });
const seg = path.join(OUT, `seg-${String(shard).padStart(3, "0")}.mp4`);

(async () => {
  const S = Date.now();
  if (a >= b) { console.log(`shard ${shard}: no frames`); return; }
  const browser = await chromium.launch({ ...(CHROME === "bundled" ? {} : { executablePath: CHROME }), args: ["--allow-file-access-from-files", "--force-color-profile=srgb"] });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript((c) => { window.CFG = c; }, CFG);
  await page.goto("file://" + path.join(JOB, "anim.html"));
  await page.evaluate(() => window.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  const shot = async (t) => {
    await page.evaluate(async (t) => { await window.render(t); await new Promise((r) => requestAnimationFrame(() => r())); }, t);
    const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 95, optimizeForSpeed: true, captureBeyondViewport: true, clip: { x: 0, y: 0, width: W, height: H, scale: 1 } });
    return Buffer.from(data, "base64");
  };
  await shot(a / FPS); await page.waitForTimeout(500); // warm-up: the first capture can be half painted
  const ready = Date.now();
  const ff = spawn(FF, ["-v", "error", "-y", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
    "-vf", "scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "18",
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", seg], { stdio: ["pipe", "inherit", "inherit"] });
  for (let i = a; i < b; i++) {
    if (!ff.stdin.write(await shot(i / FPS))) await new Promise((r) => ff.stdin.once("drain", r));
  }
  ff.stdin.end();
  await new Promise((res, rej) => ff.on("close", (c) => (c ? rej(new Error("ffmpeg exit " + c)) : res())));
  await browser.close();
  if (errors.length) { console.error("PAGE ERRORS:", [...new Set(errors)].join("\n")); process.exit(1); }
  const n = b - a, ms = Date.now() - ready;
  console.log(`shard ${shard}/${shards}: frames ${a}-${b - 1} (${n}), startup ${((ready - S) / 1000).toFixed(1)} s, render+encode ${(ms / 1000).toFixed(1)} s = ${(ms / n).toFixed(0)} ms/frame`);
})().catch((e) => { console.error(e); process.exit(1); });
