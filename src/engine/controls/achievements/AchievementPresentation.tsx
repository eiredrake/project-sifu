import { useEffect, useEffectEvent, useRef, useState, type CSSProperties } from 'react';
import { achievementKey, isAchievementEarned, type AchievementCatalog, type AchievementHistory } from '../../achievements';
import { playSound } from '../../audio/audioRequests';
import type { AudioService } from '../../audio/audioService';
import type { RuntimeEvent } from '../../engineEvents';
import chime from '../../audio/achievement-chime.wav';
import { ImageControl } from '../image/image';
import { ImageDialog } from '../imagePicker/ImagePickerView';
import './achievements.css';

type QueuedEvent = { readonly id: string; readonly event: RuntimeEvent };

/** Hosts one achievement dialog at a time, behind gameplay prompts that still need attention. */
export function AchievementPresentation({ catalog, history, events, audio, blocked, onConsume }: {
  catalog?: AchievementCatalog;
  history?: AchievementHistory;
  events: readonly QueuedEvent[];
  audio: AudioService;
  blocked: boolean;
  onConsume: (ids: readonly string[]) => void;
}) {
  const [open, setOpen] = useState<QueuedEvent>();
  const opening = useRef(false);
  const processedAudio = useRef(new Set<string>());
  const next = events.find(({ event }) => event.type !== 'audioRequested');
  const dispatchAudio = useEffectEvent(() => {
    const live = new Set(events.map(({ id }) => id));
    for (const id of processedAudio.current) if (!live.has(id)) processedAudio.current.delete(id);
    const handled: string[] = [];
    for (const { id, event } of events) {
      if (event.type !== 'audioRequested' || processedAudio.current.has(id)) continue;
      processedAudio.current.add(id);
      audio.dispatch(event.request);
      handled.push(id);
    }
    if (handled.length) onConsume(handled);
  });
  useEffect(() => { dispatchAudio(); }, [events]);

  const openDialog = useEffectEvent(() => {
    if (blocked || open || opening.current || !next || document.querySelector('dialog[open]')) return;
    opening.current = true;
    setOpen(next);
    if (next.event.type === 'achievementUnlocked') {
      audio.dispatch(playSound({ playbackId: next.id, track: 'Achievement', mode: 'once',
        asset: next.event.achievement.celebration?.sound || chime }));
    }
  });
  useEffect(() => {
    if (blocked || open || !next) return;
    const frame = requestAnimationFrame(() => openDialog());
    const observer = new MutationObserver(() => openDialog());
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [blocked, next, open]);

  function close(): void {
    if (!open) return;
    audio.dispatch({ type: 'controlSound', command: 'stop', target: { playbackId: open.id } });
    onConsume([open.id]);
    opening.current = false;
    setOpen(undefined);
  }

  if (!open) return null;
  if (open.event.type === 'achievementUnlocked') {
    const { achievement } = open.event;
    const style = { '--achievement-accent': achievement.celebration?.accent,
      '--achievement-background': achievement.celebration?.background } as CSSProperties;
    const title = catalog?.unlockTitle ?? 'Achievement Unlocked';
    if (catalog?.unlockStyle === 'banner') return <ImageDialog title={title} hideTitle lightDismiss dismissOnContent
      className="achievement-dialog milestone-dialog" style={style} onClose={close}>
      <div className="milestone-banner">
        <span className="milestone-mark" aria-hidden="true">!</span>
        <div className="milestone-copy">
          <small>{title}</small>
          <h3>{achievement.name}</h3>
          <p>{achievement.celebration?.text ?? achievement.description}</p>
        </div>
      </div>
      {achievement.artwork && <ImageControl {...achievement.artwork} className="achievement-artwork" />}
    </ImageDialog>;
    return <ImageDialog title={title} lightDismiss dismissOnContent className="achievement-dialog achievement-unlock"
      style={style} onClose={close}>
      {achievement.artwork && <ImageControl {...achievement.artwork} className="achievement-artwork" />}
      <h3>{achievement.name}</h3>
      <p>{achievement.celebration?.text ?? achievement.description}</p>
    </ImageDialog>;
  }

  return <ImageDialog title={catalog?.title ?? 'Achievements'} lightDismiss className="achievement-dialog" onClose={close}>
    <AchievementList catalog={catalog} history={history} />
  </ImageDialog>;
}

/** Renders the published catalog and the current game's saved progress. */
export function AchievementList({ catalog, history, earnedOnly }: {
  catalog?: AchievementCatalog; history?: AchievementHistory; earnedOnly?: boolean;
}) {
  const visible = catalog?.entries.flatMap((entry) => {
    const record = history?.[achievementKey(catalog, entry.id)];
    const earned = isAchievementEarned(entry, record);
    return (entry.hidden || earnedOnly) && !earned ? [] : [{ entry, record, earned }];
  }) ?? [];
  const ordered = [...visible.filter(({ earned }) => earned), ...visible.filter(({ earned }) => !earned)];
  return <div className="achievement-list">
    {!ordered.length && <p>{earnedOnly ? 'No earned achievements yet.' : 'No achievements to show yet.'}</p>}
    {ordered.map(({ entry, record, earned }) => <article key={entry.id}>
      {entry.artwork && <ImageControl {...entry.artwork} className="achievement-artwork" />}
      <div>
        <h3>{entry.name}</h3>
        <p>{earned ? record?.shortDescription ?? entry.shortDescription ?? entry.description : entry.description}</p>
        {earned ? (record?.unlockDate ? <time dateTime={record.unlockDate}>
          Earned {new Date(record.unlockDate).toLocaleDateString()}
        </time> : <p>Date unavailable</p>) : entry.target !== undefined && entry.showProgress !== false && <>
          <progress aria-label={entry.name + ' progress'} value={record?.progress ?? 0} max={entry.target} />
          <p>{record?.progress ?? 0} / {entry.target}</p>
        </>}
      </div>
    </article>)}
  </div>;
}
