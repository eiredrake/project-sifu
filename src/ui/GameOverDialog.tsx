import { ImageDialog } from '../engine/controls/imagePicker/ImagePickerView';

/** Presents a module's terminal outcome with the available recovery choices. */
export function GameOverDialog({ message, unavailable, disabled, error, onRespawn, onStartNewGame, onDismiss }: {
  message: string;
  unavailable?: string;
  disabled?: boolean;
  error?: string;
  onRespawn: () => void;
  onDismiss: () => void;
  onStartNewGame?: () => void;
}) {
  return <ImageDialog title="Game Over" hideTitle className="text-prompt" lightDismiss onClose={onDismiss}>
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
  </ImageDialog>;
}
