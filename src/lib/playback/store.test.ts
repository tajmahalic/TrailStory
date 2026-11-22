import { afterEach, expect, it, vi } from "vitest";
import { PlaybackStore } from "./store";

afterEach(() => vi.unstubAllGlobals());
it("does not reschedule playback when a subscriber pauses during a frame", () => {
  let frame!: FrameRequestCallback;
  const request = vi.fn((callback: FrameRequestCallback) => { frame = callback; return 1; });
  vi.stubGlobal("requestAnimationFrame", request);
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  const store = new PlaybackStore();
  store.setTotal(3); store.play();
  store.subscribe(() => { if (store.getSnapshot().playing) store.pause(); });
  frame(performance.now() + 16);
  expect(store.getSnapshot().playing).toBe(false);
  expect(request).toHaveBeenCalledTimes(1);
});
