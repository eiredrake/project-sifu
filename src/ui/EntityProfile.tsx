import { ImageControl } from '../engine/controls/image/image';
import { isImageReference } from '../engine/characterImages';
import type { CharacterProfile } from '../engine/character';

/** Displays available profile details with room for text-only entities. */
export function EntityProfile({ name, description, icon, image, iconAlt, imageAlt, imageStyle }: Pick<CharacterProfile, 'name'> &
  Partial<Omit<CharacterProfile, 'name'>>) {
  return <section className="entity-profile" aria-label={name}>
    <h3>{icon && (isImageReference(icon)
      ? <ImageControl className="entity-icon-image" src={icon} alt={iconAlt ?? name + ' icon'} viewerStyle={imageStyle} />
      : <span className="entity-icon" aria-hidden="true">{icon} </span>)}{name}</h3>
    {image && <ImageControl className="entity-portrait" src={image}
      alt={imageAlt ?? name + ' portrait'} viewerStyle={imageStyle} />}
    {description && <p>{description}</p>}
  </section>;
}
