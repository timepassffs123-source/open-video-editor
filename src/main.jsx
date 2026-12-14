import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

const initialComposition = `<!doctype html>
<html>
  <head>
    <style>
      * { box-sizing: border-box; }
      body {
        margin: 0;
        width: 1280px;
        height: 720px;
        overflow: hidden;
        display: grid;
        place-items: center;
        color: #f7f5f0;
        background: radial-gradient(ellipse at 70% 20%, #5d43c6, transparent 42%),
                    linear-gradient(135deg, #17151f, #25213a);
        font-family: Inter, ui-sans-serif, system-ui, sans-serif;
      }
      .card { text-align: center; }
      .eyebrow {
        color: #b6a8ff;
        font-size: 19px;
        font-weight: 700;
        letter-spacing: .24em;
        text-transform: uppercase;
      }
      h1 { margin: 18px 0; font-size: 92px; letter-spacing: -.06em; }
      .orb {
        width: 150px;
        height: 8px;
        margin: 30px auto 0;
        border-radius: 99px;
        background: #b6a8ff;
        box-shadow: 0 0 42px #9a83ff;
      }
    </style>
  </head>
  <body>
    <main class="card">
      <div class="eyebrow">A little motion goes a long way</div>
      <h1>Make a scene.</h1>
      <div class="orb"></div>
    </main>
    <script>
      window.renderFrame = (time) => {
        const card = document.querySelector(".card");
        card.style.transform = \`translateY(\${Math.sin(time * 2) * 20}px)\`;
        card.style.opacity = Math.min(1, time * 2 + 0.1);
      };
    </script>
  </body>
</html>`;

function withPreviewBridge(html) {
  const bridge = `<script>
    addEventListener("message", async (event) => {
      if (event.data?.type !== "open-video-editor:time") return;
      const time = event.data.time;
      if (typeof window.renderFrame === "function") await window.renderFrame(time);
      document.getAnimations().forEach((animation) => {
        animation.pause();
        animation.currentTime = time * 1000;
      });
    });
  </script>`;
  return /<\/body\s*>/i.test(html)
    ? html.replace(/<\/body\s*>/i, `${bridge}</body>`)
    : `${html}${bridge}`;
}

function App() {
  const [html, setHtml] = useState(initialComposition);
  const [duration, setDuration] = useState(8);
  const [fps, setFps] = useState(30);
  const [playing, setPlaying] = useState(true);
  const [time, setTime] = useState(0);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState("");
  const frameRef = useRef(null);
  const previewFrameRef = useRef(null);
  const startRef = useRef(0);
  const offsetRef = useRef(0);
  const previewHtml = useMemo(() => withPreviewBridge(html), [html]);

  useEffect(() => {
    const resizePreview = () => {
      const frame = frameRef.current;
      const container = previewFrameRef.current;
      if (!frame || !container) return;
      frame.style.transform = `scale(${container.clientWidth / 1280})`;
    };
    const observer = new ResizeObserver(resizePreview);
    if (previewFrameRef.current) observer.observe(previewFrameRef.current);
    resizePreview();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const tick = (now) => {
      if (playing) {
        if (!startRef.current) startRef.current = now;
        const elapsed = (now - startRef.current) / 1000 + offsetRef.current;
        const next = duration ? elapsed % duration : 0;
        setTime(next);
        frameRef.current?.contentWindow?.postMessage({
          type: "open-video-editor:time",
          time: next,
        }, "*");
      }
      requestAnimationFrame(tick);
    };
    const id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [duration, playing]);

  function togglePlayback() {
    if (playing) {
      offsetRef.current = time;
      startRef.current = 0;
    } else {
      startRef.current = 0;
    }
    setPlaying(!playing);
  }

  function seek(next) {
    const value = Number(next);
    offsetRef.current = value;
    startRef.current = 0;
    setTime(value);
    frameRef.current?.contentWindow?.postMessage({
      type: "open-video-editor:time",
      time: value,
    }, "*");
  }

  async function renderVideo() {
    setRendering(true);
    setError("");
    try {
      const response = await fetch("/api/render", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ html, duration: Number(duration), fps: Number(fps) }),
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error || "Could not render this composition.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "composition.mp4";
      link.click();
      URL.revokeObjectURL(url);
    } catch (renderError) {
      setError(renderError.message || "Could not render this composition.");
    } finally {
      setRendering(false);
    }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="Open Video Editor home">
          <span className="brand-mark">O</span>
          <span>open<span className="brand-light">video</span></span>
        </a>
        <div className="project-name"><span className="status-dot" /> Untitled composition</div>
        <button className="render-button" onClick={renderVideo} disabled={rendering}>
          {rendering ? <><span className="spinner" /> Rendering locally…</> : <><span>↧</span> Render MP4</>}
        </button>
      </header>

      <section className="workspace">
        <aside className="sidebar">
          <div className="sidebar-heading">PROJECT</div>
          <button className="project-item active"><span className="file-icon">▧</span> Composition 01</button>
          <div className="sidebar-divider" />
          <div className="sidebar-heading">SETTINGS</div>
          <label className="setting-label" htmlFor="duration">Duration <span>seconds</span></label>
          <input id="duration" type="number" min="1" max="60" value={duration}
            onChange={(event) => setDuration(Math.min(60, Math.max(1, Number(event.target.value) || 1)))} />
          <label className="setting-label" htmlFor="fps">Frame rate <span>fps</span></label>
          <select id="fps" value={fps} onChange={(event) => setFps(Number(event.target.value))}>
            {[24, 25, 30, 50, 60].map((rate) => <option key={rate} value={rate}>{rate} fps</option>)}
          </select>
          <div className="sidebar-note">
            <span className="note-icon">✳</span>
            <p>Your composition stays on your device. MP4 rendering happens locally.</p>
          </div>
        </aside>

        <section className="editor-area">
          <div className="preview-toolbar">
            <div className="tab-label"><span className="preview-icon">▣</span> Preview</div>
            <div className="resolution">1280 × 720 <span>·</span> 16:9</div>
          </div>
          <div className="preview-stage">
            <div className="preview-frame" ref={previewFrameRef}>
              <iframe
                ref={frameRef}
                title="Composition preview"
                sandbox="allow-scripts"
                srcDoc={previewHtml}
              />
            </div>
          </div>
          <div className="timeline">
            <div className="transport">
              <button className="play-button" onClick={togglePlayback} aria-label={playing ? "Pause preview" : "Play preview"}>
                {playing ? "Ⅱ" : "▶"}
              </button>
              <span className="timecode">{formatTime(time)} <span>/ {formatTime(duration)}</span></span>
              <div className="timeline-track">
                <input aria-label="Seek preview" type="range" min="0" max={duration} step="0.01"
                  value={Math.min(time, duration)} onChange={(event) => seek(event.target.value)} />
                <div className="track-fill" style={{ width: `${(time / duration) * 100}%` }} />
              </div>
              <span className="fps-label">{fps} FPS</span>
            </div>
          </div>
        </section>

        <section className="code-panel">
          <div className="code-header">
            <div className="code-title"><span className="html-icon">‹›</span> Composition HTML</div>
            <span className="language-badge">HTML</span>
          </div>
          <textarea
            aria-label="Composition HTML"
            spellCheck="false"
            value={html}
            onChange={(event) => setHtml(event.target.value)}
          />
          <div className="code-footer">
            <span><span className="live-dot" /> Live preview</span>
            <span>{html.split("\n").length} lines</span>
          </div>
        </section>
      </section>
      {error && <div className="error-toast" role="alert">{error}</div>}
    </main>
  );
}

function formatTime(seconds) {
  const safe = Number.isFinite(Number(seconds)) ? Math.max(0, Number(seconds)) : 0;
  const minutes = Math.floor(safe / 60).toString().padStart(2, "0");
  const remainder = Math.floor(safe % 60).toString().padStart(2, "0");
  const frames = Math.floor((safe % 1) * 30).toString().padStart(2, "0");
  return `${minutes}:${remainder}:${frames}`;
}

createRoot(document.getElementById("root")).render(<App />);
