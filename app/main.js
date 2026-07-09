// deno-lint-ignore no-import-prefix
import * as pdfjs from "https://cdn.jsdelivr.net/npm/pdfjs-dist@5.4.54/build/pdf.mjs";

const pdfjsBase = "https://cdn.jsdelivr.net/npm/pdfjs-dist@5.4.54";
const pdfjsDocumentOptions = {
  cMapUrl: `${pdfjsBase}/cmaps/`,
  cMapPacked: true,
  iccUrl: `${pdfjsBase}/icc/`,
  standardFontDataUrl: `${pdfjsBase}/standard_fonts/`,
  wasmUrl: `${pdfjsBase}/wasm/`,
  useWorkerFetch: true,
  useWasm: true,
  maxImageSize: -1,
  canvasMaxAreaInBytes: -1,
  isOffscreenCanvasSupported: true,
  isImageDecoderSupported: false,
  verbosity: pdfjs.VerbosityLevel.INFOS,
};

pdfjs.GlobalWorkerOptions.workerSrc = `${pdfjsBase}/build/pdf.worker.mjs`;

const channel = new BroadcastChannel("tardigrade-session");
const params = new URLSearchParams(location.search);
const viewMode = params.get("view") === "audience" ? "audience" : "presenter";

const initialState = {
  page: 1,
  pageCount: 0,
  fileName: "",
  startedAt: 0,
  elapsedBeforeStart: 0,
  isTimerRunning: false,
};

let state = { ...initialState };
let pdfDocument = null;
let pdfBytes = null;
let currentRenderRun = 0;
let draggedRole = null;

const template = document.createElement("template");
template.innerHTML = `
  <main class="app-shell">
    <section class="topbar" aria-label="Presentation controls">
      <div class="brand">
        <div class="mark" aria-hidden="true">T</div>
        <div>
          <h1>Tardigrade</h1>
          <p data-file-label>No PDF loaded</p>
        </div>
      </div>
      <div class="actions" data-presenter-only>
        <label class="file-button">
          <input data-open-file type="file" accept="application/pdf">
          <span>Open PDF</span>
        </label>
        <button data-open-audience type="button">Audience Window</button>
        <button data-fullscreen type="button">Fullscreen</button>
      </div>
    </section>

    <section class="presenter-layout" data-presenter-view>
      <article class="stage-panel primary-slide" aria-label="Current slide">
        <header>
          <span>Current</span>
          <strong data-page-label>-- / --</strong>
        </header>
        <pdf-page data-current-page></pdf-page>
      </article>

      <aside class="side-rail">
        <article class="stage-panel next-slide" aria-label="Next slide">
          <header>
            <span>Next</span>
            <strong data-next-label>--</strong>
          </header>
          <pdf-page data-next-page></pdf-page>
        </article>

        <article class="control-panel">
          <div class="timer">
            <span>Elapsed</span>
            <strong data-timer>00:00</strong>
          </div>
          <div class="button-grid">
            <button data-prev type="button">Prev</button>
            <button data-next type="button">Next</button>
            <button data-timer-toggle type="button">Start</button>
            <button data-timer-reset type="button">Reset</button>
          </div>
        </article>

        <article class="dispatch-panel">
          <header>
            <span>Screen dispatch</span>
            <button data-detect-screens type="button">Detect</button>
          </header>
          <div class="role-palette" aria-label="Views to place">
            <button class="role-chip presenter-chip" data-role-chip="presenter" draggable="true" type="button">
              Presenter
            </button>
            <button class="role-chip audience-chip" data-role-chip="audience" draggable="true" type="button">
              Audience
            </button>
          </div>
          <div class="screen-grid" data-screen-grid></div>
          <button class="apply-dispatch" data-apply-dispatch type="button">
            Apply Dispatch
          </button>
          <p class="dispatch-status" data-dispatch-status></p>
        </article>
      </aside>
    </section>

    <section class="audience-layout" data-audience-view>
      <pdf-page data-audience-page></pdf-page>
    </section>
  </main>
`;

class PdfPage extends HTMLElement {
  connectedCallback() {
    this.innerHTML = `
      <div class="pdf-page">
        <canvas></canvas>
        <div class="empty-state">Open a PDF in the presenter window</div>
      </div>
    `;
    this.canvas = this.querySelector("canvas");
    this.empty = this.querySelector(".empty-state");
  }

  async render(pageNumber, renderRun) {
    if (!pdfDocument || pageNumber < 1 || pageNumber > pdfDocument.numPages) {
      this.canvas.hidden = true;
      this.empty.hidden = false;
      return;
    }

    this.empty.hidden = true;
    this.canvas.hidden = false;

    const page = await pdfDocument.getPage(pageNumber);
    if (renderRun !== currentRenderRun) return;

    const viewportBox = this.getBoundingClientRect();
    const natural = page.getViewport({ scale: 1 });
    const fit = Math.min(
      viewportBox.width / natural.width,
      viewportBox.height / natural.height,
    );
    const dpr = globalThis.devicePixelRatio || 1;
    const scale = Math.max(0.1, fit) * dpr;
    const viewport = page.getViewport({ scale });

    this.canvas.width = Math.floor(viewport.width);
    this.canvas.height = Math.floor(viewport.height);
    this.canvas.style.width = `${Math.floor(viewport.width / dpr)}px`;
    this.canvas.style.height = `${Math.floor(viewport.height / dpr)}px`;

    await page.render({
      canvasContext: this.canvas.getContext("2d"),
      viewport,
    }).promise;
  }
}

customElements.define("pdf-page", PdfPage);

class TardigradeApp extends HTMLElement {
  connectedCallback() {
    this.append(template.content.cloneNode(true));
    this.bindElements();
    this.applyViewMode();
    this.bindEvents();
    this.screenTargets = [];
    this.assignments = { presenter: null, audience: null };
    this.render();
    this.detectScreens();
    setInterval(() => this.updateTimer(), 250);
  }

  bindElements() {
    this.fileInput = this.querySelector("[data-open-file]");
    this.fileLabel = this.querySelector("[data-file-label]");
    this.pageLabel = this.querySelector("[data-page-label]");
    this.nextLabel = this.querySelector("[data-next-label]");
    this.timer = this.querySelector("[data-timer]");
    this.timerToggle = this.querySelector("[data-timer-toggle]");
    this.currentPage = this.querySelector("[data-current-page]");
    this.nextPage = this.querySelector("[data-next-page]");
    this.audiencePage = this.querySelector("[data-audience-page]");
    this.screenGrid = this.querySelector("[data-screen-grid]");
    this.dispatchStatus = this.querySelector("[data-dispatch-status]");
  }

  applyViewMode() {
    document.body.dataset.view = viewMode;
  }

  bindEvents() {
    this.fileInput?.addEventListener("change", (event) => {
      const file = event.target.files?.[0];
      if (file) this.openPdf(file);
    });

    this.querySelector("[data-prev]")?.addEventListener(
      "click",
      () => this.previous(),
    );
    this.querySelector("[data-next]")?.addEventListener(
      "click",
      () => this.next(),
    );
    this.querySelector("[data-timer-toggle]")?.addEventListener(
      "click",
      () => this.toggleTimer(),
    );
    this.querySelector("[data-timer-reset]")?.addEventListener(
      "click",
      () => this.resetTimer(),
    );
    this.querySelector("[data-detect-screens]")?.addEventListener(
      "click",
      () => this.detectScreens(),
    );
    this.querySelector("[data-apply-dispatch]")?.addEventListener(
      "click",
      () => this.applyDispatch(),
    );
    this.querySelector("[data-fullscreen]")?.addEventListener("click", () => {
      document.documentElement.requestFullscreen?.();
    });
    this.querySelector("[data-open-audience]")?.addEventListener(
      "click",
      () => {
        globalThis.open(
          "/?view=audience",
          "tardigrade-audience",
          "popup,width=1280,height=720",
        );
        setTimeout(() => {
          this.broadcastPdfBytes();
          this.broadcastState();
        }, 500);
      },
    );

    this.querySelectorAll("[data-role-chip]").forEach((chip) => {
      chip.addEventListener("dragstart", (event) => {
        draggedRole = chip.dataset.roleChip;
        event.dataTransfer?.setData("text/plain", draggedRole);
      });
    });

    document.addEventListener("keydown", (event) => this.onKeydown(event));
    addEventListener("resize", () => this.renderPages());

    channel.addEventListener("message", (event) => {
      if (event.data.type === "state") {
        state = { ...state, ...event.data.state };
        this.render();
      }
      if (event.data.type === "pdf-bytes" && viewMode === "audience") {
        this.loadPdfBytes(event.data.bytes, event.data.fileName);
      }
    });
  }

  async openPdf(file) {
    pdfBytes = await file.arrayBuffer();
    await this.loadPdfBytes(pdfBytes, file.name);
    this.broadcastPdfBytes();
  }

  async loadPdfBytes(bytes, fileName) {
    pdfDocument = await pdfjs.getDocument({
      ...pdfjsDocumentOptions,
      data: new Uint8Array(bytes.slice(0)),
    }).promise;
    state = {
      ...state,
      fileName,
      page: 1,
      pageCount: pdfDocument.numPages,
    };
    this.broadcastState();
    this.render();
  }

  async detectScreens() {
    try {
      const details = "getScreenDetails" in globalThis
        ? await globalThis.getScreenDetails()
        : null;
      const screens = details?.screens?.length
        ? Array.from(details.screens)
        : [globalThis.screen];

      this.screenTargets = screens.map((screen, index) => ({
        id: String(index),
        label: screen.isInternal
          ? `Built-in display`
          : screen.isPrimary
          ? `Primary display`
          : `Display ${index + 1}`,
        left: Number(screen.left ?? 0),
        top: Number(screen.top ?? 0),
        width: Number(screen.availWidth ?? screen.width),
        height: Number(screen.availHeight ?? screen.height),
        isCurrent: screen === details?.currentScreen,
        isPrimary: Boolean(screen.isPrimary),
        isInternal: Boolean(screen.isInternal),
      }));

      this.assignDefaultScreens();
      this.renderScreenDispatch();
      this.setDispatchStatus(
        details?.screens?.length
          ? `${this.screenTargets.length} displays detected`
          : "Only the current display is visible to this runtime",
      );

      details?.addEventListener?.("screenschange", () => this.detectScreens());
    } catch (error) {
      this.screenTargets = [fallbackScreenTarget()];
      this.assignDefaultScreens();
      this.renderScreenDispatch();
      this.setDispatchStatus(
        `Screen detection unavailable: ${error.message ?? error}`,
      );
    }
  }

  assignDefaultScreens() {
    const current = this.screenTargets.find((screen) => screen.isCurrent) ??
      this.screenTargets.find((screen) => screen.isInternal) ??
      this.screenTargets.find((screen) => screen.isPrimary) ??
      this.screenTargets[0];
    const external = this.screenTargets.find((screen) => screen !== current) ??
      current;

    this.assignments.presenter = current?.id ?? null;
    this.assignments.audience = external?.id ?? null;
  }

  renderScreenDispatch() {
    if (!this.screenGrid) return;
    this.screenGrid.innerHTML = "";

    for (const screen of this.screenTargets) {
      const target = document.createElement("button");
      target.type = "button";
      target.className = "screen-target";
      target.dataset.screenId = screen.id;
      target.innerHTML = `
        <span>${screen.label}</span>
        <strong>${screen.width} x ${screen.height}</strong>
        <small>${
        this.rolesForScreen(screen.id).join(" + ") || "Drop a view here"
      }</small>
      `;
      target.addEventListener("dragover", (event) => event.preventDefault());
      target.addEventListener("drop", (event) => {
        event.preventDefault();
        const role = event.dataTransfer?.getData("text/plain") || draggedRole;
        this.assignRole(role, screen.id);
      });
      target.addEventListener("click", () => {
        const role = this.assignments.presenter === screen.id
          ? "audience"
          : "presenter";
        this.assignRole(role, screen.id);
      });
      this.screenGrid.append(target);
    }
  }

  rolesForScreen(screenId) {
    return Object.entries(this.assignments)
      .filter(([, assignedScreen]) => assignedScreen === screenId)
      .map(([role]) => role === "presenter" ? "Presenter" : "Audience");
  }

  assignRole(role, screenId) {
    if (role !== "presenter" && role !== "audience") return;
    this.assignments[role] = screenId;
    this.renderScreenDispatch();
  }

  async applyDispatch() {
    const assignments = ["presenter", "audience"].map((role) => {
      const screen = this.screenTargets.find((target) =>
        target.id === this.assignments[role]
      );
      return screen ? { role, ...screen } : null;
    }).filter(Boolean);

    const nativeBindings = globalThis.bindings;
    if (nativeBindings?.dispatchWindows) {
      await nativeBindings.dispatchWindows(assignments);
      this.setDispatchStatus("Windows dispatched through Deno Desktop");
      return;
    }

    const audience = assignments.find((assignment) =>
      assignment.role === "audience"
    );
    if (audience) {
      globalThis.open(
        "/?view=audience",
        "tardigrade-audience",
        `popup,left=${audience.left},top=${audience.top},width=${audience.width},height=${audience.height}`,
      );
      setTimeout(() => {
        this.broadcastPdfBytes();
        this.broadcastState();
      }, 500);
    }
    this.setDispatchStatus("Opened audience window with browser placement");
  }

  setDispatchStatus(message) {
    if (this.dispatchStatus) this.dispatchStatus.textContent = message;
  }

  onKeydown(event) {
    if (["ArrowRight", "PageDown", " ", "n"].includes(event.key)) {
      event.preventDefault();
      this.next();
    }
    if (["ArrowLeft", "PageUp", "Backspace", "p"].includes(event.key)) {
      event.preventDefault();
      this.previous();
    }
    if (event.key === "f") document.documentElement.requestFullscreen?.();
    if (event.key === "Escape" && document.fullscreenElement) {
      document.exitFullscreen();
    }
  }

  previous() {
    state.page = Math.max(1, state.page - 1);
    this.broadcastState();
    this.render();
  }

  next() {
    state.page = Math.min(state.pageCount || 1, state.page + 1);
    this.broadcastState();
    this.render();
  }

  toggleTimer() {
    if (state.isTimerRunning) {
      state.elapsedBeforeStart = this.elapsedMs();
      state.startedAt = 0;
      state.isTimerRunning = false;
    } else {
      state.startedAt = Date.now();
      state.isTimerRunning = true;
    }
    this.broadcastState();
    this.render();
  }

  resetTimer() {
    state.startedAt = state.isTimerRunning ? Date.now() : 0;
    state.elapsedBeforeStart = 0;
    this.broadcastState();
    this.render();
  }

  elapsedMs() {
    return state.elapsedBeforeStart +
      (state.isTimerRunning ? Date.now() - state.startedAt : 0);
  }

  updateTimer() {
    this.timer.textContent = formatElapsed(this.elapsedMs());
  }

  broadcastState() {
    channel.postMessage({ type: "state", state });
  }

  broadcastPdfBytes() {
    if (!pdfBytes || !state.fileName) return;
    channel.postMessage({
      type: "pdf-bytes",
      bytes: pdfBytes.slice(0),
      fileName: state.fileName,
    });
  }

  render() {
    this.fileLabel.textContent = state.fileName || "No PDF loaded";
    this.pageLabel.textContent = state.pageCount
      ? `${state.page} / ${state.pageCount}`
      : "-- / --";
    this.nextLabel.textContent = state.page < state.pageCount
      ? String(state.page + 1)
      : "End";
    this.timerToggle.textContent = state.isTimerRunning ? "Pause" : "Start";
    this.updateTimer();
    this.renderPages();
  }

  renderPages() {
    currentRenderRun += 1;
    const run = currentRenderRun;
    this.currentPage?.render(state.page, run);
    this.nextPage?.render(state.page + 1, run);
    this.audiencePage?.render(state.page, run);
  }
}

customElements.define("tardigrade-app", TardigradeApp);

function formatElapsed(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function fallbackScreenTarget() {
  return {
    id: "0",
    label: "Current display",
    left: Number(globalThis.screen?.availLeft ?? 0),
    top: Number(globalThis.screen?.availTop ?? 0),
    width: Number(globalThis.screen?.availWidth ?? globalThis.innerWidth),
    height: Number(globalThis.screen?.availHeight ?? globalThis.innerHeight),
    isCurrent: true,
    isPrimary: true,
    isInternal: false,
  };
}
