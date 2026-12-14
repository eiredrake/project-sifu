/** Renders a module-provided list of items, optionally with a capacity summary. */
export function ItemSummary({ items, summary }: {
  readonly items: readonly string[];
  readonly summary?: string | number;
}) {
  return <div className="item-summary">
    {summary !== undefined && <p>{summary}</p>}
    {items.length ? <ul>{items.map((item, index) => <li key={index}>{item}</li>)}</ul> : <p>None</p>}
  </div>;
}
