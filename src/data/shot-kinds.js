// Which shot a tower family fires, and how fast it flies. The upstream data has one
// projectile per element, so every tower of an element would throw the same thing at
// the same speed. The kind is picked from the family's first tier name, then from its
// element and damage type, then from a small override table for names that read wrong.
//
// The simulation flies a tower's shots at SHOT_SPEED[kind] (homing, so speed only sets
// when the hit lands); the view draws each kind's head, flight and impact
// (src/world/fx-shots.js). Heavy throws are slow on purpose: a rock or bomb has to be
// readable in flight, as the meteor is.

// Ordered: the first rule that matches the family's first tier name wins. Word starts
// are matched so "embershell" is not a shell and "lightning" is not light.
const RULES = [
  ['bone', /\b(bone|skull|skelet)/],
  ['coin', /\b(coin|treasure|gold machine|wealth|luxurious)/],
  ['spear', /\b(spear|javelin|lance|harpoon|ballista|trident|pike|fisherman)/],
  ['missile', /\b(missile|rocket|helicopter)/],
  ['bomb', /\b(bomb|cannon|mortar|grenade|shell\b|goblin|boat|frigate|battleship|destroyer|artillery)/],
  ['bullet', /\b(gatling|marine|sniper|blaster|militia|sentry|gun\b|accelerator|smasher|supercollider)/],
  ['stone', /\b(stone|rock|golem|boulder|pebble|mountain|cliff|peak|quarry|pit\b|hole|mining|miner|heap|rubble|debris|bonk)/],
  ['arrow', /\b(arrow|archer|bow\b|hunter|huntress|ranger|amazon|stalker|forest troll)/],
  ['blade', /\b(blade|sword|scythe|slash|glaive|razor|thief|knife|dagger|axe\b|reaper|knight|berserker|zealot)/],
  ['holy', /\b(holy|light\b|angel|sun|solar|priest|divine|radiant|paladin|crusader|princess|queen of)/],
  ['snowball', /\b(snow|igloo|polar|bear|yeti|tuskin|ymir|northern|abominable)/],
  ['shard', /\b(ice|icy|frost|frozen|crystal|glacier|cold|chill|freez)/],
  ['venom', /\b(venom|poison|spider|toxic|acid|plague|sewer|chemical|contaminated|mossy|bug|mutating|spore|mushroom|afflicted|skink|serpent|viper|nest|slime)/],
  ['water', /\b(water|tide|tidewater|stream|sea|kraken|lake|wave|rain|aqua|well\b)/],
  ['leaf', /\b(leaf|vine|tree|shrub|plant|garden|flower|root|weed|ivy|creeper|forest|sprite|nature|chasm)/],
  ['thorn', /\b(cactus|thorn|boar|needle|spike|wolves|greyfang)/],
  ['spark', /\b(lightning|storm|thunder|zeus|tempest|hurricane|cloud|wind|coil|rod\b|volt|electr|conduit|harpy|gryphon|monolith of lightning)/],
  ['soul', /\b(soul|ghost|spirit|phantom|wraith|haunt|crypt|tomb|grave|necro|lich|void|wisp|shadow|dark|death|demon|chaos|tentacle)/],
  ['star', /\b(star|moon|lunar|astral)/],
  ['orb', /\b(arcane|magic|mage|wizard|sorcer|witch|mana|elementalist|teacher|librar|knowledge|wisdom|owl|clever|time|rift|gate|lens)/],
  ['fireball', /\b(fire|flame|ember|torch|brazier|inferno|furnace|phoenix|hound|volcano|lava|magma|geyser)/],
];

// An element's stone is not grey: fire throws molten rock, ice throws a chunk of ice.
const STONE_BY_ELEMENT = { fire: 'magma', ice: 'shard' };

const ELEMENT_KIND = { nature: 'leaf', fire: 'fireball', ice: 'shard', storm: 'spark', iron: 'bullet', astral: 'star', darkness: 'soul' };

// Families that the rules above get wrong, keyed by first tier name (lower case).
const OVERRIDES = {
  'green dragon roost': 'venom',
  'bronze dragon roost': 'fireball',
  'black dragon roost': 'soul',
  'mud golem': 'stone',
  'trash heap': 'stone',
  'the steam engine': 'bomb',
  'abandoned pit': 'stone',
  'dark fire pit': 'soul',
  'haunted rubble': 'soul',
  'small frost fire': 'soul',
  'death knight': 'soul',
  'razorboar thornweaver': 'thorn',
  'wooden trap': 'thorn',
  'fire star': 'fireball',
  'dragon sorcerer': 'fireball',
  'obelisk of fortuity': 'coin',
  'healing obelisk': 'holy',
};

// World units per second. At the median range (about 9.5) a stone is in the air for
// about 0.7 s and a bullet for about 0.2 s.
export const SHOT_SPEED = {
  stone: 13, magma: 12, bomb: 12, snowball: 14, venom: 15, water: 16, soul: 14, leaf: 15,
  bone: 16, coin: 17, orb: 17, fireball: 17, star: 19, missile: 20, blade: 22, shard: 24,
  spear: 24, thorn: 26, holy: 30, arrow: 30, spark: 34, bullet: 42,
};

// Shot kind of a family, from its first tier ({ name, element, attack }).
export function shotKindFor(head) {
  const first = head.name.trim().toLowerCase();
  if (OVERRIDES[first]) return OVERRIDES[first];
  for (const [kind, re] of RULES) {
    if (!re.test(first)) continue;
    return kind === 'stone' ? STONE_BY_ELEMENT[head.element] || 'stone' : kind;
  }
  if (head.element === 'astral' && head.attack === 'arcane') return 'orb';
  return ELEMENT_KIND[head.element] || 'orb';
}
