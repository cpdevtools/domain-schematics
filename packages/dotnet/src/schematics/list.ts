/** A comma-separated option, or an array of them (`--layers Model,Feature`). */
export function list(value: string | string[] | undefined): string[] {
  const items = Array.isArray(value) ? value : [value ?? ''];
  return items
    .flatMap((item) => item.split(','))
    .map((s) => s.trim())
    .filter((s) => s !== '');
}
