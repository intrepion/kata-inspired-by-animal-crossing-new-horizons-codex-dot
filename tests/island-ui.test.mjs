import { JSDOM } from "jsdom";
import { afterEach, expect, test, vi } from "vitest";
import {
  createGame,
  furniture,
  resources,
  neighbors,
  home,
  workshop,
} from "../src/game";
import { SAVE_KEY, encodeSave } from "../src/save";

const ports = vi.hoisted(() => ({
  draw: vi.fn(),
  dispose: vi.fn(),
  label: vi.fn(),
}));
vi.mock("../src/vendor/three/three.module.min.js", async (original) => {
  const actual = await original();
  return {
    ...actual,
    WebGLRenderer: class {
      constructor() {
        if (ports.webglDenied) throw new Error("No WebGL");
      }
      setPixelRatio() {}
      setSize() {}
      render = ports.draw;
      dispose = ports.dispose;
    },
  };
});

let dom;
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  dom?.window.close();
});

async function visit({
  path = "/?view=classic",
  saved,
  denyRead = false,
  denyAudio = false,
  reduced = false,
  webglDenied = false,
} = {}) {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(2026, 11, 5, 12));
  ports.webglDenied = webglDenied;
  for (const key of ["draw", "dispose", "label"]) ports[key].mockClear();
  dom = new JSDOM('<div id="app"></div>', { url: `http://127.0.0.1${path}` });
  const { window } = dom;
  const { document, location, localStorage } = window;
  if (saved)
    localStorage.setItem(
      SAVE_KEY,
      typeof saved === "string" ? saved : encodeSave(saved),
    );
  const denied = () => {
    throw new window.DOMException("Denied", "SecurityError");
  };
  if (denyRead)
    vi.spyOn(window.Storage.prototype, "getItem").mockImplementation(denied);
  window.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  window.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  window.HTMLElement.prototype.setPointerCapture = vi.fn();
  let width = 1200,
    height = 850,
    now = 100,
    frame;
  window.HTMLCanvasElement.prototype.getBoundingClientRect = () => ({
    width,
    height,
    left: 0,
    top: 0,
  });
  Object.defineProperties(window.HTMLCanvasElement.prototype, {
    clientWidth: { get: () => width },
    clientHeight: { get: () => height },
  });
  const context = {
    fillText: ports.label,
    measureText: (text) => ({ width: text.length * 7 }),
    createLinearGradient: () => ({ addColorStop() {} }),
  };
  for (const key of [
    "beginPath",
    "bezierCurveTo",
    "clearRect",
    "closePath",
    "ellipse",
    "fill",
    "fillRect",
    "lineTo",
    "moveTo",
    "restore",
    "rotate",
    "roundRect",
    "save",
    "scale",
    "setTransform",
    "stroke",
    "translate",
  ])
    context[key] = () => {};
  window.HTMLCanvasElement.prototype.getContext = () => context;

  const chimes = vi.fn();
  class Audio {
    constructor() {
      if (denyAudio) throw new Error("Audio unavailable");
    }
    currentTime = 0;
    resume() {}
    createOscillator() {
      return { frequency: {}, connect() {}, start: chimes, stop() {} };
    }
    createGain() {
      return {
        gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
      };
    }
  }
  const blobs = [];
  const download = vi
    .spyOn(window.HTMLAnchorElement.prototype, "click")
    .mockImplementation(function () {
      blobs.at(-1).name = this.download;
    });
  class MemoryURL extends URL {
    static createObjectURL(blob) {
      blobs.push({ blob });
      return "blob:fixture";
    }
    static revokeObjectURL() {}
  }
  vi.spyOn(performance, "now").mockImplementation(() => now);
  for (const [key, value] of Object.entries({
    window,
    document,
    location,
    localStorage,
    devicePixelRatio: 1,
    AudioContext: Audio,
    URL: MemoryURL,
    matchMedia: () => ({ matches: reduced }),
    requestAnimationFrame(fn) {
      frame = fn;
    },
  }))
    vi.stubGlobal(key, value);
  await import("../src/main");
  await vi.dynamicImportSettled();
  const $ = (s) => document.querySelector(s);
  const state = () => JSON.parse(localStorage.getItem(SAVE_KEY));
  return {
    $,
    window,
    localStorage,
    state,
    chimes,
    download,
    blobs,
    click(s) {
      $(s).click();
    },
    text(s) {
      return $(s).textContent;
    },
    key(key, repeat = false) {
      window.dispatchEvent(
        new window.KeyboardEvent("keydown", {
          key,
          repeat,
          bubbles: true,
          cancelable: true,
        }),
      );
    },
    release(key) {
      window.dispatchEvent(new window.KeyboardEvent("keyup", { key }));
    },
    pointer(type, selector, x = 0, y = 0) {
      $(selector).dispatchEvent(
        new window.PointerEvent(type, {
          pointerId: 1,
          clientX: x,
          clientY: y,
          bubbles: true,
          cancelable: true,
        }),
      );
    },
    tick(n = 1) {
      for (let i = 0; i < n; i++) frame((now += 50));
    },
    blur() {
      window.dispatchEvent(new window.Event("blur"));
    },
    hidden(value) {
      Object.defineProperty(document, "hidden", { configurable: true, value });
      document.dispatchEvent(new window.Event("visibilitychange"));
    },
    resize(w, h) {
      width = w;
      height = h;
    },
    denyWrite() {
      vi.spyOn(window.Storage.prototype, "setItem").mockImplementation(denied);
    },
    async load(read) {
      const input = $("#import");
      Object.defineProperty(input, "files", {
        configurable: true,
        value: [{ text: read }],
      });
      input.dispatchEvent(new window.Event("change", { bubbles: true }));
      await Promise.resolve();
      await Promise.resolve();
    },
  };
}

function equippedAt(point, overrides = {}) {
  const state = createGame();
  return { ...state, player: point, ...overrides };
}

test("discover island menus, move with keys and touch, and cancel navigation", async () => {
  const v = await visit();
  expect(v.text("#quest")).toMatch(/gather 4 driftwood/i);
  v.key("i");
  expect(v.text("#dialog-title")).toMatch(/pocketful/i);
  v.key("c");
  expect(v.text("#dialog-title")).toMatch(/pocketful/i);
  v.click("#close-dialog");
  v.key("c");
  expect(v.$('[data-craft="bench"]').disabled).toBe(true);
  v.click("#close-dialog");
  v.key("f");
  expect(v.text("#dialog-body")).toMatch(/uncharted waters/i);
  v.click("#close-dialog");
  v.key("j");
  expect(v.text("#dialog-title")).toMatch(/island journal/i);
  v.click('#dialog-body [data-walk="workshop"]');
  v.tick(2);
  expect(v.text("#interact")).toMatch(/walking/i);
  v.click("#interact");
  expect(v.text("#toast")).toMatch(/spot to pause/i);
  v.key("d", true);
  v.tick(3);
  v.release("d");
  v.pointer("pointerdown", '[data-dir="down"]');
  v.tick(2);
  v.pointer("pointercancel", '[data-dir="down"]');
  v.blur();
  expect(v.state().player.x).toBeGreaterThan(520);
  expect(v.state().player.y).toBeGreaterThan(480);
  v.hidden(false);
  v.hidden(true);
  v.click("#zoom");
  expect(v.$("#zoom").getAttribute("aria-pressed")).toBe("true");
  v.resize(450, 600);
  v.tick();
  v.click("#zoom");
  expect(v.text("#zoom")).toBe("Zoom in");
  v.click("#rod");
  expect(v.text("#toast")).toMatch(/craft a fishing rod/i);
  v.click("#sound");
  expect(v.chimes).toHaveBeenCalledTimes(3);
  v.click("#sound");
});

test("worktable crafts and trades; placement preview can cancel, place and reclaim", async () => {
  const s = equippedAt({ x: 580, y: 372 });
  Object.assign(s.bag, { wood: 9, stone: 4, fiber: 4, fish: 1 });
  const v = await visit({ saved: s, reduced: true });
  v.click('[data-menu="craft"]');
  expect(v.$('[data-craft="bench"]').disabled).toBe(false);
  v.click('[data-craft="bench"]');
  v.click('[data-craft="rod"]');
  v.click('[data-command="sell"]');
  expect(v.state().bag).toMatchObject({
    bench: 1,
    rod: 1,
    fish: 0,
    shells: 23,
  });
  v.click("#close-dialog");
  v.key("b");
  v.click('[data-place="bench"]');
  expect(v.$("#placement").hidden).toBe(false);
  v.key("Escape");
  expect(v.$("#placement").hidden).toBe(true);
  v.key("b");
  v.click('[data-place="bench"]');
  v.tick();
  v.pointer("pointermove", "#world", 610, 375);
  v.tick();
  v.pointer("pointerdown", "#world", 645, 366);
  expect(v.state().decorations).toMatchObject([
    { kind: "bench", x: 645, y: 366 },
  ]);
  expect(v.$("#placement").hidden).toBe(true);
  v.key("b");
  v.click("[data-reclaim]");
  expect(v.state().decorations).toEqual([]);
  expect(v.state().bag.bench).toBe(1);
});

test("speaking with Pip completes a placed-bench project and a valid favor", async () => {
  const s = equippedAt(
    { x: neighbors[0].x, y: neighbors[0].y + 4 },
    {
      decorations: [{ kind: "bench", id: 5, x: 460, y: 390 }],
      nextId: 6,
    },
  );
  s.bag.fruit = 3;
  const v = await visit({ saved: s });
  v.click("#interact");
  expect(v.text("#dialog-title")).toMatch(/pip/i);
  v.click('[data-gift="pip"]');
  expect(v.$('[data-gift="pip"]').disabled).toBe(true);
  expect(v.state().fulfilled).toEqual(["pip"]);
  expect(v.state().welcomed).toBe(true);
  expect(v.text("#quest")).toMatch(/bay is blooming/i);
});

test("harvesting and calendar rollover update local resources without losing progress", async () => {
  const s = equippedAt(
    { x: resources[0].x, y: resources[0].y + 8 },
    { calendarDay: "2026-12-05" },
  );
  const v = await visit({ saved: s });
  v.key("e");
  expect(v.state().gathered).toContain("tree-1");
  v.tick(2);
  vi.setSystemTime(new Date(2026, 11, 6, 12));
  v.key("i");
  v.tick(22);
  expect(v.state().day).toBe(2);
  expect(v.state().gathered).toEqual([]);
  expect(v.text("#toast")).toMatch(/new local day/i);
});

test("resting at home and importing or exporting a save keep changes explicit", async () => {
  const v = await visit({ saved: equippedAt({ x: home.x + 8, y: home.y }) });
  v.click("#interact");
  v.click('[data-command="rest"]');
  expect(v.state().day).toBe(2);
  v.click('[data-menu="settings"]');
  v.click('[data-export="save"]');
  expect(v.download).toHaveBeenCalledOnce();
  expect(v.blobs[0].name).toBe("driftwood-bay-day-2.json");
  await v.load(async () => "{broken");
  expect(v.$('[role="alert"]')).not.toBeNull();
  expect(v.state().day).toBe(2);
  await v.load(async () => {
    throw new Error("Unreadable");
  });
  expect(v.text("#toast")).toMatch(/could not read/i);
  await v.load(async () => encodeSave({ ...createGame(), day: 7 }));
  expect(v.state().day).toBe(7);
  expect(v.$("#dialog").open).toBe(false);
});

test("unreadable saves are preserved and exportable until an explicit new island", async () => {
  const v = await visit({ saved: "{unreadable", denyAudio: true });
  expect(v.localStorage.getItem(SAVE_KEY)).toBe("{unreadable");
  v.click("#sound");
  expect(v.chimes).not.toHaveBeenCalled();
  v.click('[data-menu="settings"]');
  v.click('[data-export="raw"]');
  expect(v.blobs[0].name).toBe("driftwood-bay-day-1-original.json");
  expect(await v.blobs[0].blob.text()).toBe("{unreadable");
  v.click("[data-reset]");
  expect(v.state().day).toBe(1);
  v.denyWrite();
  v.blur();
  expect(v.text("#save-status")).toMatch(/could not save/i);
});

test("fishing distinguishes nibbles and submergence and saves a collection entry", async () => {
  const s = equippedAt({ x: 784, y: 375 }, { calendarDay: "2026-12-05" });
  s.bag.rod = 1;
  const v = await visit({ saved: s });
  v.tick();
  expect(v.text("#interact")).toMatch(/equip rod/i);
  v.key("r");
  v.pointer("pointerdown", "#world", 905, 375);
  v.key("e");
  expect(v.text("#toast")).toMatch(/fish noticed/i);
  v.tick(20);
  expect(v.text("#interact")).toMatch(/nibble/i);
  v.tick(40);
  expect(v.text("#interact")).toMatch(/under/i);
  v.key("e");
  expect(v.state().catches).toBe(1);
  v.key("f");
  expect(v.text("#dialog-body")).toMatch(/1 catch/i);
  v.click("#close-dialog");
  v.key("r");
  expect(v.text("#toast")).toMatch(/put away/i);
});

test("Three island renders in both views and gracefully falls back after a denied context", async () => {
  const v = await visit({
    path: "/",
    saved: equippedAt(
      { x: resources[0].x + 5, y: resources[0].y },
      {
        decorations: furniture.map((kind, index) => ({
          kind,
          id: index + 1,
          x: 520 + index * 44,
          y: 530,
        })),
        nextId: 10,
        gathered: ["tree-1", "rock-1", "flower-1", "shell-1"],
      },
    ),
  });
  expect(v.$("#world-three")).not.toBeNull();
  v.tick();
  v.click("#zoom");
  v.pointer("pointermove", "#world", 600, 420);
  v.pointer("pointerdown", "#world", 600, 420);
  v.tick();
  expect(ports.draw).toHaveBeenCalled();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  v.window.close();
  const other = await visit({ path: "/", webglDenied: true, denyRead: true });
  expect(warn).toHaveBeenCalledWith(
    expect.stringMatching(/original view/i),
    expect.any(Error),
  );
  expect(other.$("#world-three")).toBeNull();
  other.tick();
  expect(ports.label).toHaveBeenCalled();
});

test("the close island view redraws the line through nibble, submergence, and a missed bite", async () => {
  const s = equippedAt({ x: 784, y: 375 }, { calendarDay: "2026-12-05" });
  s.bag.rod = 1;
  const v = await visit({ path: "/", saved: s, reduced: true });
  v.key("r");
  v.key("e");
  expect(v.text("#toast")).toMatch(/fish noticed/i);
  v.tick(20);
  expect(v.text("#interact")).toMatch(/nibble/i);
  v.tick(40);
  expect(v.text("#interact")).toMatch(/under/i);
  v.tick(19);
  expect(v.text("#toast")).toMatch(/fish escaped/i);
  expect(v.state().catches).toBe(0);
  expect(ports.draw).toHaveBeenCalled();
});
