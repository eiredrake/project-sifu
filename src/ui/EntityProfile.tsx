import { isImageReference } from '../engine/characterImages';
import type { CharacterProfile } from '../engine/character';

/** Displays available profile details with room for text-only entities. */
export function EntityProfile({ name, description, icon, image }: Pick<CharacterProfile, 'name'> &
  Partial<Omit<CharacterProfile, 'name'>>) {
  return <section className="entity-profile" aria-label={name}>
    <h3>{icon && (isImageReference(icon)
      ? <img className="entity-icon-image" src={icon} alt="" />
      : <span className="entity-icon" aria-hidden="true">{icon} </span>)}{name}</h3>
    {image && <img className="entity-portrait" src={image} alt={name + ' portrait'} />}
    {description && <p>{description}</p>}
  </section>;
}
