/**
 * The layers of a domain, and what each may use besides itself. A domain only has the layers it
 * needs. The service project (`<root>.Api`) is not a layer: it uses Feature, Model and Provide.
 */
export const LAYERS = ['Model', 'Data', 'Feature', 'Api', 'Provide'] as const;

export type Layer = (typeof LAYERS)[number];

export const LAYER_USES: Readonly<Record<Layer, readonly Layer[]>> = {
  Model: [],
  Data: ['Model'],
  Feature: ['Data', 'Model'],
  Api: ['Feature', 'Model'],
  Provide: ['Model', 'Data', 'Feature', 'Api'],
};

export function isLayer(value: string): value is Layer {
  return (LAYERS as readonly string[]).includes(value);
}

/** Whether code in layer `from` may use layer `to`. */
export function layerMayUse(from: Layer, to: Layer): boolean {
  return from === to || LAYER_USES[from].includes(to);
}

/** The layers `from` may not use. */
export function layersDisallowed(from: Layer): Layer[] {
  return LAYERS.filter((to) => !layerMayUse(from, to));
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * NsDepCop's pattern for the given layers of every domain under `rootNamespace`, at any depth
 * (`Catalog.Model`, `ProductTypes.Wire.Model`), leaving out the service's own namespaces.
 *
 * A regular expression, because NsDepCop's `*` also matches no levels: `Root.*.Api.*` would take in
 * `Root.Api.*`, the service.
 */
export function layerPattern(
  rootNamespace: string,
  layers: readonly Layer[],
  serviceSegment: string,
): string {
  const root = escapeRegex(rootNamespace);
  const service = escapeRegex(serviceSegment);
  const layer = layers.length === 1 ? layers[0] : `(${layers.join('|')})`;
  return `/^${root}\\.(?!${service}(\\.|$)).+\\.${layer}(\\..+)?$/`;
}

/** One `<Disallowed>` line per layer that may not use something, in table order. */
export function layerRules(rootNamespace: string, serviceSegment: string): string[] {
  return LAYERS.filter((from) => layersDisallowed(from).length > 0).map(
    (from) =>
      `<Disallowed From="${layerPattern(rootNamespace, [from], serviceSegment)}" To="${layerPattern(rootNamespace, layersDisallowed(from), serviceSegment)}" />`,
  );
}
