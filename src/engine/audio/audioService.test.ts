import { expect, test, vi } from 'vitest';
import { playSound } from './audioRequests';
import { AudioService } from './audioService';

class TestAudio extends EventTarget {
  volume = 1;
  muted = false;
  loop = false;
  play = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  pause = vi.fn();
  load = vi.fn();
  removeAttribute = vi.fn();
}

function setup() {
  const sounds = new Map<string, TestAudio>();
  const audio = new AudioService((source) => {
    const sound = new TestAudio();
    sounds.set(source, sound);
    return sound as unknown as HTMLAudioElement;
  });
  return { audio, sounds };
}

test('plays independent tracks, applies master settings, and stops only the requested playback', () => {
  const { audio, sounds } = setup();
  audio.setMaster(.35, true);
  for (const [track, mode] of [['Ambience', 'loop'], ['Effects', 'once'], ['Achievement', 'once']] as const) {
    audio.dispatch(playSound({ playbackId: track, track, mode, asset: track }));
    expect(sounds.get(track)).toMatchObject({ muted: true, volume: .35, loop: mode === 'loop' });
    expect(sounds.get(track)?.play).toHaveBeenCalledOnce();
  }
  audio.dispatch({ type: 'controlSound', command: 'pause', target: { track: 'Ambience' } });
  audio.dispatch({ type: 'controlSound', command: 'resume', target: { playbackId: 'Ambience' } });
  expect(sounds.get('Ambience')?.play).toHaveBeenCalledTimes(2);
  audio.dispatch({ type: 'controlSound', command: 'stop', target: { playbackId: 'Ambience' } });
  expect(sounds.get('Ambience')?.load).toHaveBeenCalledOnce();
  expect(sounds.get('Effects')?.pause).not.toHaveBeenCalled();
  expect(sounds.get('Achievement')?.pause).not.toHaveBeenCalled();
  audio.dispatch(playSound({ playbackId: 'replacement', track: 'Effects', asset: 'replacement',
    mode: 'once', replaceTrack: true }));
  expect(sounds.get('Effects')?.load).toHaveBeenCalledOnce();
  expect(sounds.get('Achievement')?.pause).not.toHaveBeenCalled();
  audio.stopAll();
  expect(sounds.get('Achievement')?.load).toHaveBeenCalledOnce();
  expect(sounds.get('replacement')?.load).toHaveBeenCalledOnce();
});

test('retries browser-blocked audio on interaction and discards stopped requests', async () => {
  const blocked = new TestAudio();
  blocked.play.mockRejectedValueOnce(new DOMException('Blocked', 'NotAllowedError'));
  const audio = new AudioService(() => blocked as unknown as HTMLAudioElement);
  audio.dispatch(playSound({ playbackId: 'blocked', track: 'Effects', mode: 'once', asset: '/effect.wav' }));
  await Promise.resolve();
  audio.retryBlocked();
  expect(blocked.play).toHaveBeenCalledTimes(2);
  audio.stopAll();
  audio.retryBlocked();
  expect(blocked.play).toHaveBeenCalledTimes(2);
});
