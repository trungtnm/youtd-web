// Pixel-art icons from public/icons/pixel/atlas.png (see pixel-icon-map.js): the
// inline CSS variables that place a tower's or item's cell in the atlas, or '' when
// it has no sprite.

import { PIXEL_ATLAS, PIXEL_TOWER_CELLS, PIXEL_ITEM_CELLS } from '../catalog/pixel-icons.js';

const pixelCell = (cell) => {
  if (cell == null) return '';
  const { cols, rows } = PIXEL_ATLAS;
  const x = ((cell % cols) / (cols - 1)) * 100, y = (Math.floor(cell / cols) / Math.max(1, rows - 1)) * 100;
  return `--px:${x.toFixed(3)}% ${y.toFixed(3)}%;--pxs:${cols * 100}% ${rows * 100}%`;
};
export const towerPixelIcon = (familyHead) => pixelCell(PIXEL_TOWER_CELLS[familyHead]);
export const itemPixelIcon = (name) => pixelCell(PIXEL_ITEM_CELLS[name]);
