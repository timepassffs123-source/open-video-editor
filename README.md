# Open Video Editor

An open-source, HTML-first video editor. Write a composition in HTML and JavaScript, preview it in Studio, and render an MP4 locally.

## Requirements

- Node.js 20+
- npm

## Run Studio

```sh
npm install
npm run install-browser
npm run dev
```

Open the local URL printed by Vite. Studio runs on your machine; video rendering uses a local Chromium browser and FFmpeg.

## Create a composition

The composition is a regular HTML document rendered at 1280×720. Define `window.renderFrame(time)` to draw a deterministic frame for the given time in seconds. You can use HTML, CSS, SVG, canvas, and JavaScript:

```html
<!doctype html>
<html>
  <body style="margin:0;background:#111;color:white;font:64px sans-serif">
    <main id="title" style="padding:120px">Hello, video</main>
    <script>
      window.renderFrame = (time) => {
        document.querySelector("#title").style.transform =
          `translateX(${Math.sin(time * 2) * 80}px)`;
      };
    </script>
  </body>
</html>
```

CSS animations are also supported. Studio pauses them and seeks to the matching time for each rendered frame. For precise, repeatable output, use `renderFrame(time)`.

Choose a duration and frame rate in Studio, then select **Render MP4**. Rendering runs locally and downloads an H.264 MP4. Durations are limited to 60 seconds and frame rates to 60 fps.

## Notes

- The render service listens only on `127.0.0.1`.
- External network requests made by a composition are blocked while rendering.
- This is an early editor focused on HTML-authored compositions; it does not yet include a multitrack timeline or media importer.

## License

MIT
