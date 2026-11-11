// Small DOM helpers shared by the HUD and the profile screens.

import { RARITIES, ELEMENTS } from '../data/constants.js';
import { PIXEL_UI_KEYS } from '../data/pixel-icons.js';
import { FAMILIES } from '../data/towers.js';
import { AI_TOWER_ICONS } from '../world/ai-models.js';

// Escapes text for safe use inside HTML built with template strings.
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Tower icon: the family's AI concept art when it has an AI model, else the
// pixel-art sprite with an element-colored glow, else the glyph (SVG used as a CSS
// mask so currentColor tints it) for a tower without a sprite.
export const towerIcon = (def, size = '') => {
  const ai = AI_TOWER_ICONS[FAMILIES[def.family]?.names[0]];
  return `<span class="ico ${size}${def.pixel ? ' px' : ''}${ai ? ' ai' : ''}" style="--icon:url('${def.icon}');${def.pixel}${ai ? `;--ai:url('${ai}')` : ''}"></span>`;
};

// Item icons glow or are tinted by rarity and sized relative to the surrounding font.
export const itemIcon = (d) => `<span class="ico item${d.pixel ? ' px' : ''}" style="--icon:url('${d.icon}');${d.pixel};color:${RARITIES[d.rarity].css}"></span>`;

// Interface icon from the pixel atlas (.pxi-<key> in src/pixel-icons.css). The
// text inside is the original symbol, shown instead when the key has no sprite
// yet (a new perk or ability before it is curated).
export const pxi = (key, alt) => (PIXEL_UI_KEYS.has(key) ? `<i class="pxi pxi-${key}">${alt}</i>` : alt);
export const elementIcon = (e) => pxi(`element-${e}`, ELEMENTS[e].glyph);
