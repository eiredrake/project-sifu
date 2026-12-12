/** A stable tag ID in the form `module-id:tag-name`. */
export type Tag = `${string}:${string}`;

/** Optional, serializable metadata that any entity can carry. */
export type Taggable = {
  readonly tags?: readonly Tag[];
};

/**
 * Tests for an exact tag ID match.
 * @param entity - The entity to inspect. Missing tags count as an empty set.
 * @param tag - The module-scoped ID to find.
 * @returns Whether the entity has that tag.
 */
export function hasTag(entity: Taggable, tag: Tag): boolean {
  return entity.tags?.includes(tag) ?? false;
}

/**
 * Tests whether every requested tag is present.
 * @param entity - The entity to inspect. Missing tags count as an empty set.
 * @param tags - The IDs to match. An empty query always matches.
 * @returns Whether all requested IDs are present.
 */
export function hasAllTags(entity: Taggable, tags: readonly Tag[]): boolean {
  return tags.every((tag) => hasTag(entity, tag));
}

/**
 * Tests whether any requested tag is present.
 * @param entity - The entity to inspect. Missing tags count as an empty set.
 * @param tags - The IDs to match. An empty query never matches.
 * @returns Whether at least one requested ID is present.
 */
export function hasAnyTag(entity: Taggable, tags: readonly Tag[]): boolean {
  return tags.some((tag) => hasTag(entity, tag));
}
