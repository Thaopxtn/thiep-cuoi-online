import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WeddingCard } from "@/data/initialCards";

const harness = vi.hoisted(() => ({
  index: 0,
  slots: [] as any[],
  effects: [] as Array<() => void | (() => void)>,
  card: null as WeddingCard | null,
  save: vi.fn(),
  local: vi.fn(),
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  const same = (a?: unknown[], b?: unknown[]) =>
    Boolean(a && b && a.length === b.length && a.every((value, index) => Object.is(value, b[index])));
  const hooks = {
    useState: (initial: unknown) => {
      const index = harness.index++;
      if (!(index in harness.slots)) {
        harness.slots[index] = { state: typeof initial === "function" ? initial() : initial };
      }
      return [
        harness.slots[index].state,
        (value: unknown) => {
          harness.slots[index].state =
            typeof value === "function" ? value(harness.slots[index].state) : value;
        },
      ];
    },
    useRef: (initial: unknown) => {
      const index = harness.index++;
      if (!(index in harness.slots)) harness.slots[index] = { current: initial };
      return harness.slots[index];
    },
    useCallback: (callback: unknown, deps?: unknown[]) => {
      const index = harness.index++;
      if (!same(harness.slots[index]?.deps, deps)) {
        harness.slots[index] = { value: callback, deps };
      }
      return harness.slots[index].value;
    },
    useEffect: (effect: () => void | (() => void), deps?: unknown[]) => {
      const index = harness.index++;
      if (!same(harness.slots[index]?.deps, deps)) harness.effects.push(effect);
      harness.slots[index] = { deps };
    },
  };
  return { ...actual, ...hooks, default: { ...actual.default, ...hooks } };
});

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "gesture-meta-card" }),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { id: "owner", name: "QA" }, isLoggedIn: true, openLoginModal: vi.fn() }),
}));
vi.mock("@/lib/weddingCardService", () => ({
  getCardByIdOrSlug: () => (harness.card ? structuredClone(harness.card) : undefined),
  fetchCardForEditor: async () => ({
    success: true,
    isOwner: true,
    card: structuredClone(harness.card),
  }),
  saveCard: harness.local,
  saveCardAsync: harness.save,
}));
vi.mock("@/lib/decorativeLockService", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../decorativeLockService")>()),
  repairAndLockDecorativeNodes: (nodes: unknown) => ({ repairedNodes: nodes, repairedCount: 0 }),
  getRealWeddingPhotoSlots: () => [],
}));

import DesignTemplatePage from "@/app/design-template/[id]/page";
import CardNodeRenderer from "@/components/CardNodeRenderer";
import EditorCanvas from "@/components/editor/EditorCanvas";
import { INITIAL_CARDS } from "@/data/initialCards";

function renderPage() {
  harness.index = 0;
  return DesignTemplatePage();
}

function propsWith(root: React.ReactNode, key: string): any {
  if (Array.isArray(root)) {
    for (const item of root) {
      const found = propsWith(item, key);
      if (found) return found;
    }
  } else if (React.isValidElement<Record<string, unknown>>(root)) {
    if (key in root.props) return root.props;
    return propsWith(root.props.children as React.ReactNode, key);
  }
  return undefined;
}

describe("Studio gesture coalescing, unified metadata history, and renderer parity", () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    harness.index = 0;
    harness.slots = [];
    harness.effects = [];
    harness.save.mockReset().mockResolvedValue({ success: true });
    harness.local.mockReset();
    harness.card = {
      ...INITIAL_CARDS[0],
      id: "gesture-meta-card",
      slug: "gesture-meta-slug",
      userId: "owner",
      showWishes: true,
      album: ["https://example.test/photo-1.webp"],
      musicTitle: "Initial Song",
      musicUrl: "https://example.test/song-1.mp3",
      nodes: {
        ROOT: { type: { resolvedName: "GeometricBox" }, props: { width: 500, height: 1400 }, nodes: ["one", "two"] },
        one: { type: { resolvedName: "TextBox" }, parent: "ROOT", props: { text: "Layer 1", left: 20, top: 40, width: 200, height: 50 } },
        two: { type: { resolvedName: "TextBox" }, parent: "ROOT", props: { text: "Layer 2", left: 50, top: 140, width: 200, height: 50 } },
      },
    };
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn(), length: 0 });
    vi.stubGlobal("window", {
      innerWidth: 1200,
      location: { search: "", pathname: "/design-template/gesture-meta-card" },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    });
    renderPage();
    harness.effects.splice(0).forEach((effect) => effect());
    await Promise.resolve();
    await Promise.resolve();
    renderPage();
    harness.save.mockClear();
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("coalesces continuous drag updates into one undo step and one autosave on commit", async () => {
    const page = renderPage();
    const updateProps = propsWith(page, "onUpdateElementProps").onUpdateElementProps;
    const commitHistory = propsWith(page, "onCommitHistory").onCommitHistory;

    for (let step = 1; step <= 10; step++) {
      updateProps("one", { left: 20 + step * 5, top: 40 + step * 3 }, { recordHistory: false });
    }
    expect(propsWith(renderPage(), "nodes").nodes.one.props).toMatchObject({ left: 70, top: 70 });
    // Nothing pushed to history or autosaved until gesture commit
    expect(propsWith(renderPage(), "canUndo").canUndo).toBe(false);
    expect(harness.save).not.toHaveBeenCalled();

    commitHistory();
    expect(propsWith(renderPage(), "canUndo").canUndo).toBe(true);

    // One single Undo returns directly to initial pre-drag coordinates
    propsWith(renderPage(), "onUndo").onUndo();
    expect(propsWith(renderPage(), "nodes").nodes.one.props).toMatchObject({ left: 20, top: 40 });
    expect(propsWith(renderPage(), "canUndo").canUndo).toBe(false);

    // Redo restores final dragged coordinates
    propsWith(renderPage(), "onRedo").onRedo();
    expect(propsWith(renderPage(), "nodes").nodes.one.props).toMatchObject({ left: 70, top: 70 });

    await vi.advanceTimersByTimeAsync(1500);
    expect(harness.save).toHaveBeenCalledTimes(1);
    expect(harness.save.mock.calls[0][0].nodes.one.props).toMatchObject({ left: 70, top: 70 });
  });

  it("unifies card metadata (fixed modules, album, music) into undo/redo and autosave", async () => {
    propsWith(renderPage(), "onToggleFixedModule").onToggleFixedModule("showWishes", false);
    propsWith(renderPage(), "onUpdateAlbum").onUpdateAlbum([]);
    propsWith(renderPage(), "onChangeMusic").onChangeMusic("New Song", "https://example.test/song-2.mp3");

    let latest = propsWith(renderPage(), "card").card;
    expect(latest.showWishes).toBe(false);
    expect(latest.album).toEqual([]);
    expect(latest.musicTitle).toBe("New Song");

    // Undo music
    propsWith(renderPage(), "onUndo").onUndo();
    latest = propsWith(renderPage(), "card").card;
    expect(latest.musicTitle).toBe("Initial Song");
    expect(latest.album).toEqual([]);

    // Undo album
    propsWith(renderPage(), "onUndo").onUndo();
    latest = propsWith(renderPage(), "card").card;
    expect(latest.album).toEqual(["https://example.test/photo-1.webp"]);
    expect(latest.showWishes).toBe(false);

    // Undo fixed module toggle
    propsWith(renderPage(), "onUndo").onUndo();
    latest = propsWith(renderPage(), "card").card;
    expect(latest.showWishes).toBe(true);

    await vi.advanceTimersByTimeAsync(1500);
    expect(harness.save).toHaveBeenCalled();
    expect(harness.save.mock.calls.at(-1)?.[0]).toMatchObject({
      showWishes: true,
      album: ["https://example.test/photo-1.webp"],
      musicTitle: "Initial Song",
    });
  });

  it("commits batch layer lock/unlock actions as a single undo step", () => {
    const batchUpdate = propsWith(renderPage(), "onBatchUpdateElementProps").onBatchUpdateElementProps;
    batchUpdate([
      { id: "one", props: { locked: true } },
      { id: "two", props: { locked: true } },
    ]);

    const lockedNodes = propsWith(renderPage(), "nodes").nodes;
    expect(lockedNodes.one.props.locked).toBe(true);
    expect(lockedNodes.two.props.locked).toBe(true);

    propsWith(renderPage(), "onUndo").onUndo();
    const restoredNodes = propsWith(renderPage(), "nodes").nodes;
    expect(restoredNodes.one.props.locked).toBeUndefined();
    expect(restoredNodes.two.props.locked).toBeUndefined();
  });

  it("renders blendMode in CardNodeRenderer and gold-foil-shimmer in EditorCanvas", () => {
    const sharedNodes = {
      ROOT: { props: { width: 500, height: 1200 } },
      fxText: {
        type: { resolvedName: "TextBox" },
        props: {
          text: "Gold Blend",
          top: 40,
          left: 40,
          width: 240,
          height: 60,
          blendMode: "multiply",
          goldFoil: true,
        },
      },
    };
    const viewerHtml = renderToStaticMarkup(<CardNodeRenderer nodes={sharedNodes} />);
    expect(viewerHtml).toContain("mix-blend-mode:multiply");
    expect(viewerHtml).toContain("gold-foil-shimmer");

    const noop = () => {};
    const editorHtml = renderToStaticMarkup(
      <EditorCanvas
        nodes={sharedNodes}
        selectedElement={null}
        zoomLevel={1}
        onSelectElement={noop}
        onUpdateElementProps={noop}
        onDeleteElement={noop}
        onDuplicateElement={noop}
        onZoomIn={noop}
        onZoomOut={noop}
        onResetZoom={noop}
        onQuickReplacePhoto={noop}
      />
    );
    expect(editorHtml).toContain("mix-blend-mode:multiply");
    expect(editorHtml).toContain("gold-foil-shimmer");
  });
});
