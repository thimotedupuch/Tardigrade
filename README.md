# Tardigrade

First Deno Desktop prototype for a PDF presenter console.

## Run in a browser

```sh
deno task dev
```

Open <http://127.0.0.1:8000/> for the presenter view.

The **Audience Window** button opens `/?view=audience`, which is the view to
place on the projector. Use **Fullscreen** or press `f` in that window.

Use the **Screen dispatch** panel to detect displays, drag **Presenter** and
**Audience** onto the desired displays, then apply the assignment.

## Run as a desktop app

```sh
deno task desktop
```

This uses Deno Desktop with the CEF backend configured in `deno.json`, which is
the safer default for consistent PDF rendering across Linux, macOS, and Windows.

## Controls

- `Right`, `PageDown`, `Space`, `n`: next slide
- `Left`, `PageUp`, `Backspace`, `p`: previous slide
- `f`: fullscreen

## Current scope

- Open a local PDF from the presenter view.
- Render current and next slides with PDF.js.
- Keep presenter and audience windows synchronized with `BroadcastChannel`.
- Timer controls and drag/drop screen dispatch.
