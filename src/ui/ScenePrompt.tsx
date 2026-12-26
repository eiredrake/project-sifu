import { useEffect, type CSSProperties, type ReactNode } from 'react';
import type { ActiveToast } from '../engine/controls/toast/ToastViewport';
import { faMagnifyingGlass } from '@fortawesome/free-solid-svg-icons/faMagnifyingGlass';
import { faPhone } from '@fortawesome/free-solid-svg-icons/faPhone';
import { faWalkieTalkie } from '@fortawesome/free-solid-svg-icons/faWalkieTalkie';
import { MenuIcon } from './MenuIcon';
import './scenePrompt.css';

/** Keeps the current scene prompt in one viewport panel and times message-only results. */
export function ScenePrompt({ title, detail, facts, result, durationSeconds, onDismiss, onDismissChoices, style, children }: {
  title?: string;
  detail?: string;
  facts?: readonly string[];
  result?: ActiveToast;
  durationSeconds: number;
  onDismiss: (id: number) => void;
  onDismissChoices?: () => void;
  style?: CSSProperties;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!result) return;
    const timer = window.setTimeout(() => onDismiss(result.id), durationSeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [durationSeconds, onDismiss, result]);

  useEffect(() => {
    if (!onDismissChoices && !result) return;
    /** Dismisses the choice view without selecting any module action. */
    function dismissOnEscape(event: KeyboardEvent): void {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('dialog[open]')) {
        event.preventDefault();
        if (result) onDismiss(result.id);
        else onDismissChoices?.();
      }
    }
    document.addEventListener('keydown', dismissOnEscape);
    return () => document.removeEventListener('keydown', dismissOnEscape);
  }, [onDismiss, onDismissChoices, result]);

  return <div className="scene-prompt-layer">
    {(result || onDismissChoices) && <button type="button" className="scene-prompt-dismiss"
      aria-label={result ? 'Dismiss scene result' : 'Dismiss scene choices'}
      onClick={() => result ? onDismiss(result.id) : onDismissChoices?.()} />}
    <section className="scene-prompt" aria-label="Scene prompt" style={style}
      onClick={(event) => {
        if (result && event.target instanceof Element && !event.target.closest('button, a, input, select, textarea')) {
          onDismiss(result.id);
        }
      }}>
      <div aria-live="polite" aria-atomic="true">
        {result?.channel && <p className="scene-prompt-channel"><MenuIcon definition={result.channel === 'radio' ? faWalkieTalkie : faPhone} />{' '}
          {result.channel === 'radio' ? 'Radio transmission' : 'Cellphone call'}</p>}
        <h2>{result?.icon === 'magnifying-glass' && <><MenuIcon definition={faMagnifyingGlass} />{' '}</>}
          {result?.message ?? title}</h2>
        {(result ? result.detail : detail) && <p className="scene-prompt-detail">{result ? result.detail : detail}</p>}
      </div>
      {!result && facts?.length ? <div className="scene-prompt-facts">
        {facts.map((fact) => <div key={fact}>{fact}</div>)}
      </div> : null}
      {!result && children}
    </section>
  </div>;
}
