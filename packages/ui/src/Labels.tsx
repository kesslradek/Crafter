import type { ReactNode } from 'react';
import type { IconName } from './generated/icons.tsx';
import type { WoodName } from './generated/woods.tsx';
import { IconSlot, WoodSlot } from './Icon.tsx';

/** The layers of a plan (brand book, "Layers"), each with a swatch class and an icon. */
export type Layer = 'base' | 'wood' | 'electrical' | 'stone' | 'finish' | 'safety';

/** A layer's icon. The safety layer is marked with `warning`, as on its chip. */
export const layerIcon = (layer: Layer): IconName => {
  switch (layer) {
    case 'base':
      return 'layer-base';
    case 'wood':
      return 'layer-wood';
    case 'electrical':
      return 'layer-electrical';
    case 'stone':
      return 'layer-stone';
    case 'finish':
      return 'layer-finish';
    case 'safety':
      return 'warning';
  }
};

/** A layer's colour mark (`cr-swatch cr-swatch-<layer>`). Never shown without the icon and the name. */
export function LayerSwatch({ layer }: { layer: Layer }) {
  return <span className={`cr-swatch cr-swatch-${layer}`}></span>;
}

/** Names a layer inline (`cr-layer`): its swatch, its icon at 16 and its name. */
export function LayerLabel({ layer, name }: { layer: Layer; name: string }) {
  return (
    <span className="cr-layer">
      <LayerSwatch layer={layer} />
      <IconSlot name={layerIcon(layer)} />
      {name}
    </span>
  );
}

/**
 * Names a material inline (`cr-mat`): a wood's pictogram at 20, then its name and what
 * follows it (its thickness, a count), as type-styled text. A material that is not a wood
 * has no pictogram.
 */
export function MaterialLabel({ wood, children }: { wood?: WoodName; children: ReactNode }) {
  return (
    <span className="cr-mat">
      {wood === undefined ? null : <WoodSlot wood={wood} />}
      {children}
    </span>
  );
}
