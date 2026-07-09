const ROOT = Deno.cwd();
const APP_DIR = `${ROOT}/app`;

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
};

function extension(path: string): string {
  const dot = path.lastIndexOf(".");
  return dot === -1 ? "" : path.slice(dot);
}

function appPath(url: URL): string {
  const pathname = url.pathname === "/" ? "/index.html" : url.pathname;
  const decoded = decodeURIComponent(pathname);
  const segments = decoded.split("/");
  if (segments.includes("..") || decoded.includes("\\")) {
    return `${APP_DIR}/index.html`;
  }
  return `${APP_DIR}${decoded}`;
}

Deno.serve(async (request) => {
  const url = new URL(request.url);
  const filePath = appPath(url);

  try {
    const body = await Deno.readFile(filePath);
    const contentType = MIME_TYPES[extension(filePath)] ??
      "application/octet-stream";
    return new Response(body, { headers: { "content-type": contentType } });
  } catch (error) {
    if (error instanceof Deno.errors.NotFound) {
      return new Response("Not found", { status: 404 });
    }
    console.error(error);
    return new Response("Internal server error", { status: 500 });
  }
});

type BrowserWindowConstructor = new (
  options?: {
    title?: string;
    width?: number;
    height?: number;
    x?: number;
    y?: number;
    resizable?: boolean;
    alwaysOnTop?: boolean;
  },
) => {
  bind(name: string, handler: (...args: unknown[]) => unknown): void;
  executeJs(script: string): Promise<unknown>;
  focus(): void;
  navigate(url: string): void;
  setAlwaysOnTop(value: boolean): void;
  setPosition(x: number, y: number): void;
  setSize(width: number, height: number): void;
};

type BrowserWindow = InstanceType<BrowserWindowConstructor>;

type ScreenRole = "presenter" | "audience";

type ScreenAssignment = {
  role: ScreenRole;
  left: number;
  top: number;
  width: number;
  height: number;
};

const windows: Partial<Record<ScreenRole, BrowserWindow>> = {};

function desktopBaseUrl(): string | undefined {
  const address = Deno.env.get("DENO_SERVE_ADDRESS");
  const port = address?.split(":").pop();
  return port ? `http://127.0.0.1:${port}` : undefined;
}

function bindDesktopControls(window: BrowserWindow) {
  window.bind("dispatchWindows", async (assignments: unknown) => {
    if (!Array.isArray(assignments)) return { ok: false };

    for (const assignment of assignments as ScreenAssignment[]) {
      if (
        assignment.role !== "presenter" &&
        assignment.role !== "audience"
      ) continue;

      const target = windows[assignment.role];
      if (!target) continue;

      target.setPosition(assignment.left, assignment.top);
      target.setSize(assignment.width, assignment.height);
      if (assignment.role === "audience") {
        target.setAlwaysOnTop(true);
        await target.executeJs(
          "document.documentElement.requestFullscreen?.()",
        );
      }
    }

    windows.presenter?.focus();
    return { ok: true };
  });
}

function openDesktopWindows() {
  const BrowserWindow = (Deno as unknown as {
    BrowserWindow?: BrowserWindowConstructor;
  }).BrowserWindow;
  const baseUrl = desktopBaseUrl();
  if (!BrowserWindow || !baseUrl) return;

  const presenter = new BrowserWindow({
    title: "Tardigrade Presenter",
    width: 1440,
    height: 950,
  });
  windows.presenter = presenter;
  bindDesktopControls(presenter);
  presenter.navigate(`${baseUrl}/?view=presenter`);

  const audience = new BrowserWindow({
    title: "Tardigrade Audience",
    width: 1280,
    height: 720,
    alwaysOnTop: true,
  });
  windows.audience = audience;
  bindDesktopControls(audience);
  audience.navigate(`${baseUrl}/?view=audience`);
}

queueMicrotask(openDesktopWindows);
