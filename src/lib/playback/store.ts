/**
 * Journey playback engine. `progress` is a float stop index: integer k means
 * "arrived at stop k". The engine travels between stops, then dwells at each
 * so the photo can be shown. Exposed as an external store so the map can
 * subscribe imperatively at 60fps without re-rendering React.
 */

export interface PlaybackState {
  progress: number;
  playing: boolean;
  speed: number;
  total: number;
}

const TRAVEL_MS = 1900;
const DWELL_MS = 1500;

type Listener = () => void;

export class PlaybackStore {
  private state: PlaybackState = { progress: 0, playing: false, speed: 1, total: 0 };
  private listeners = new Set<Listener>();
  private raf = 0;
  private last = 0;
  private dwell = 0;

  getSnapshot = (): PlaybackState => this.state;

  subscribe = (fn: Listener): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private set(patch: Partial<PlaybackState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  setTotal(total: number) {
    this.stopLoop();
    this.dwell = 0;
    this.set({ total, progress: total ? total - 1 : 0, playing: false });
  }

  play() {
    const { total, progress } = this.state;
    if (total < 2) return;
    const restart = progress >= total - 1;
    this.dwell = DWELL_MS;
    this.set({ playing: true, progress: restart ? 0 : progress });
    this.last = performance.now();
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.tick);
  }

  pause() {
    this.stopLoop();
    if (this.state.playing) this.set({ playing: false });
  }

  toggle() {
    if (this.state.playing) this.pause();
    else this.play();
  }

  seek(progress: number) {
    const p = Math.max(0, Math.min(progress, Math.max(0, this.state.total - 1)));
    this.dwell = 0;
    this.set({ progress: p });
  }

  step(delta: number) {
    const target = delta > 0 ? Math.floor(this.state.progress + 1e-6) + delta : Math.ceil(this.state.progress - 1e-6) + delta;
    this.seek(target);
  }

  setSpeed(speed: number) {
    this.set({ speed });
  }

  private stopLoop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private tick = (now: number) => {
    if (!this.state.playing) return;
    const dt = Math.min(64, now - this.last) * this.state.speed;
    this.last = now;
    let { progress } = this.state;
    const end = this.state.total - 1;

    if (this.dwell > 0) {
      this.dwell -= dt;
    } else {
      const next = Math.floor(progress + 1e-6) + 1;
      progress = Math.min(next, progress + dt / TRAVEL_MS);
      if (progress >= next - 1e-6) {
        progress = next;
        this.dwell = DWELL_MS;
      }
    }

    if (progress >= end && this.dwell <= 0) {
      this.set({ progress: end, playing: false });
      this.stopLoop();
      return;
    }
    this.set({ progress });
    // A subscriber can pause synchronously while processing this update.
    if (this.state.playing) this.raf = requestAnimationFrame(this.tick);
  };
}

/** The stop currently "shown": the last stop reached. */
export const activeStopIndex = (progress: number) => Math.floor(progress + 1e-6);
