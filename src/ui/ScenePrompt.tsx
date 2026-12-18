import { useEffect, type CSSProperties, type ReactNode } from 'react';
import type { ActiveToast } from '../engine/controls/toast/ToastViewport';
import './scenePrompt.css';

/** Keeps the current scene prompt in one viewport panel and times message-only results. */
export function ScenePrompt({ title, detail, facts, result, durationSeconds, onDismiss, style, children }: {
  title?: string;
  detail?: string;
  facts?: readonly string[];
  result?: ActiveToast;
  durationSeconds: number;
  onDismiss: (id: number) => void;
  style?: CSSProperties;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!result) return;
    const timer = window.setTimeout(() => onDismiss(result.id), durationSeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [durationSeconds, onDismiss, result]);

  return <div className="scene-prompt-layer">
    {result && <button type="button" className="scene-prompt-dismiss" aria-label="Dismiss scene result"
      onClick={() => onDismiss(result.id)} />}
    <section className="scene-prompt" aria-label="Scene prompt" style={style}>
      <div aria-live="polite" aria-atomic="true">
        <h2>{result?.message ?? title}</h2>
        {(result ? result.detail : detail) && <p>{result ? result.detail : detail}</p>}
      </div>
      {!result && facts?.length ? <div className="scene-prompt-facts">
        {facts.map((fact) => <div key={fact}>{fact}</div>)}
      </div> : null}
      {!result && children}
    </section>
  </div>;
}
