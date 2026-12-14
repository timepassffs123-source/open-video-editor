import express from "express";
import { chromium } from "playwright";
import ffmpegPath from "ffmpeg-static";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = express();
const port = Number(process.env.PORT ?? 3001);
const root = path.dirname(fileURLToPath(import.meta.url));
const maxDuration = 60;
const maxFps = 60;

app.use(express.json({ limit: "2mb" }));

app.post("/api/render", async (req, res) => {
  const { html, duration, fps } = req.body ?? {};
  if (typeof html !== "string" || html.length === 0) {
    return res.status(400).json({ error: "Composition HTML is required." });
  }
  if (!Number.isFinite(duration) || duration <= 0 || duration > maxDuration) {
    return res.status(400).json({ error: `Duration must be between 0 and ${maxDuration} seconds.` });
  }
  if (!Number.isInteger(fps) || fps < 1 || fps > maxFps) {
    return res.status(400).json({ error: `Frame rate must be between 1 and ${maxFps} fps.` });
  }

  const frameCount = Math.ceil(duration * fps);
  const directory = await mkdtemp(path.join(tmpdir(), "open-video-editor-"));
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1,
    });
    await page.route("**/*", (route) => {
      const protocol = new URL(route.request().url()).protocol;
      if (protocol === "data:" || protocol === "blob:" || protocol === "about:") {
        return route.continue();
      }
      return route.abort();
    });
    await page.setContent(html, { waitUntil: "load", timeout: 15_000 });
    await page.evaluate(async () => {
      await document.fonts.ready;
      document.getAnimations().forEach((animation) => {
        animation.pause();
      });
    });

    for (let frame = 0; frame < frameCount; frame += 1) {
      const time = frame / fps;
      await page.evaluate(async (currentTime) => {
        if (typeof window.renderFrame === "function") {
          await window.renderFrame(currentTime);
        }
        document.getAnimations().forEach((animation) => {
          animation.currentTime = currentTime * 1000;
        });
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      }, time);
      await page.screenshot({
        path: path.join(directory, `frame-${String(frame).padStart(6, "0")}.png`),
        animations: "allow",
      });
    }

    const output = path.join(directory, "video.mp4");
    await runFfmpeg([
      "-hide_banner",
      "-loglevel", "error",
      "-y",
      "-framerate", String(fps),
      "-i", path.join(directory, "frame-%06d.png"),
      "-frames:v", String(frameCount),
      "-c:v", "libx264",
      "-pix_fmt", "yuv420p",
      "-movflags", "+faststart",
      output,
    ]);
    const video = await readFile(output);
    res.set("Content-Type", "video/mp4");
    res.set("Content-Disposition", 'attachment; filename="composition.mp4"');
    res.send(video);
  } catch (error) {
    console.error("Video render failed:", error);
    if (!res.headersSent) {
      res.status(500).json({ error: error.message || "Video rendering failed." });
    }
  } finally {
    await browser?.close();
    await rm(directory, { recursive: true, force: true });
  }
});

if (process.env.NODE_ENV === "production") {
  app.use(express.static(path.resolve(root, "../dist")));
}

app.listen(port, "127.0.0.1", () => {
  console.log(`Render server listening on http://127.0.0.1:${port}`);
});

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const process = spawn(ffmpegPath, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    process.stderr.setEncoding("utf8");
    process.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    process.on("error", reject);
    process.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(stderr.trim() || `FFmpeg exited with code ${code}.`));
    });
  });
}
