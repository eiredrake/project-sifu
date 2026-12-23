import type { ControlSound, PlaySound } from './audioRequests';

type Playback = {
  readonly sound: HTMLAudioElement;
  readonly track: string;
  wanted: boolean;
  blocked: boolean;
  attempt: number;
};

/** Owns live playback for one game. The player controls every track through the master settings. */
export class AudioService {
  private readonly playing = new Map<string, Playback>();
  private volume = 0.65;
  private muted = false;

  constructor(private readonly createAudio = (source: string) => new Audio(source)) {}

  setMaster(volume: number, muted: boolean): void {
    this.volume = Math.min(1, Math.max(0, volume));
    this.muted = muted;
    for (const { sound } of this.playing.values()) this.applyMaster(sound);
  }

  private applyMaster(sound: HTMLAudioElement): void {
    sound.volume = this.volume;
    sound.muted = this.muted;
  }

  dispatch(request: PlaySound | ControlSound): void {
    if (request.type === 'controlSound') {
      for (const [id, playback] of this.playing) {
        const { target } = request;
        if ('playbackId' in target ? target.playbackId !== id : target.track !== playback.track) continue;
        if (request.command === 'stop') this.stop(id);
        else if (request.command === 'pause') {
          playback.attempt++;
          playback.wanted = false;
          playback.sound.pause();
        } else if (!playback.wanted || playback.blocked) {
          playback.wanted = true;
          this.start(id, playback);
        }
      }
      return;
    }
    const { playbackId, track, asset, mode, replaceTrack } = request;
    const existing = this.playing.get(playbackId);
    if (!playbackId.trim() || !track.trim() || !asset.trim() ||
        (existing && (!replaceTrack || existing.track !== track))) return;
    if (replaceTrack) this.dispatch({ type: 'controlSound', command: 'stop', target: { track } });
    try {
      const sound = this.createAudio(asset);
      sound.loop = mode === 'loop';
      this.applyMaster(sound);
      const playback = { sound, track, wanted: true, blocked: false, attempt: 0 };
      this.playing.set(playbackId, playback);
      const retire = () => {
        if (this.playing.get(playbackId) === playback) this.stop(playbackId);
      };
      sound.addEventListener('ended', retire, { once: true });
      sound.addEventListener('error', retire, { once: true });
      this.start(playbackId, playback);
    } catch {
      this.stop(playbackId);
    }
  }

  /** Browsers can defer play until a trusted pointer or keyboard gesture. */
  retryBlocked(): void {
    for (const [id, playback] of this.playing) {
      if (playback.wanted && playback.blocked) this.start(id, playback);
    }
  }

  private start(id: string, playback: Playback): void {
    const attempt = ++playback.attempt;
    playback.blocked = false;
    try {
      void playback.sound.play()?.catch((error: unknown) => {
        if (this.playing.get(id) !== playback || playback.attempt !== attempt) return;
        if (error instanceof DOMException && error.name === 'NotAllowedError') playback.blocked = true;
        else this.stop(id);
      });
    } catch {
      this.stop(id);
    }
  }

  private stop(id: string): void {
    const playback = this.playing.get(id);
    if (!playback) return;
    this.playing.delete(id);
    playback.sound.pause();
    playback.sound.removeAttribute('src');
    playback.sound.load();
  }

  stopAll(): void {
    for (const id of this.playing.keys()) this.stop(id);
  }
}
