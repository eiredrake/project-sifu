import { faPencil } from '@fortawesome/free-solid-svg-icons/faPencil';
import { MenuIcon } from './MenuIcon';

/** Displays the shared pencil control for editing an item. */
export function EditButton({ label, disabled, onClick }: {
  label: string; disabled?: boolean; onClick: () => void;
}) {
  return <button type="button" className="edit-button" aria-label={label}
    disabled={disabled} onClick={onClick}><MenuIcon definition={faPencil} /></button>;
}
