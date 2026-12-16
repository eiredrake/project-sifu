import { useEffect, useRef } from 'react';

/** Presents a module's terminal outcome with the available recovery choices. */
export function GameOverDialog({ message, unavailable, disabled, error, onRespawn, onStartNewGame }: {
  message: string;
  unavailable?: string;
  disabled?: boolean;
  error?: string;
  onRespawn: () => void;
  onStartNewGame?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return <dialog ref={dialog} className="text-prompt" aria-label="Game Over"
    onCancel={(event) => event.preventDefault()}>
    <div className="theme-settings">
      <h2>Game Over</h2>
      <p>{message}</p>
      {unavailable && <p>{unavailable}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="module-form-actions">
        <button type="button" disabled={disabled || Boolean(unavailable)} onClick={onRespawn}>Respawn</button>
        <button type="button" disabled={disabled || !onStartNewGame} onClick={onStartNewGame}>Start New Game</button>
      </div>
    </div>
  </dialog>;
}
