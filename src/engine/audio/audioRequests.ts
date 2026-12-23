/** A module can keep the returned ID or provide an ID from its own state. */
export type PlaySound = {
  readonly type: 'playSound';
  readonly playbackId: string;
  readonly asset: string;
  readonly track: string;
  readonly mode: 'once' | 'loop';
  readonly replaceTrack?: boolean;
};

export type ControlSound = {
  readonly type: 'controlSound';
  readonly command: 'pause' | 'resume' | 'stop';
  readonly target: { readonly playbackId: string } | { readonly track: string };
};

export function playSound(options: Omit<PlaySound, 'type' | 'playbackId'> & { playbackId?: string }): PlaySound {
  return { ...options, type: 'playSound', playbackId: options.playbackId ?? crypto.randomUUID() };
}
