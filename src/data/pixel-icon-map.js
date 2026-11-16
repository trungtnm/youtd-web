// Curated pixel-art icon for every tower family (keyed by its first tier's name)
// and every item. Values are row indices in the Pixel Art Atlas dataset
// (https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m, CC0 1.0): the
// row in tokens.npy, captions.json and objects.json of its ZIP release. The
// comment is the row's caption. After editing, run `npm run import:pixel-icons`
// to rebuild public/icons/pixel/atlas.png, src/catalog/pixel-icons.js and
// docs/pixel-icon-credits.md.
//
// Pick a sprite that shows what the name says and, for towers, fits the
// element's colors: unlike the glyphs, pixel icons are not tinted.

export const PIXEL_TOWER_MAP = {
  "Abandoned Pit": 1163807, // dirt pile with a dug hole
  "Abominable Snowman": 984912, // frosty snow golem
  "Afflicted Obelisk": 129906, // mossy menhir with a tiny flower
  "Ancient Energy Converter": 147713, // old energy cell with a glowing blue core
  "Annoyed Tree": 403130, // enchanted haunted tree
  "Arcane Storm": 399401, // lightning elemental with a storm cloud
  "Area Roaster": 2388, // fire pit
  "Ash Geyser": 736108, // dark ash pile with a small flame
  "Astral Lantern": 197816, // lantern with an orange glow
  "Astral Rift": 378252, // glowing cosmic orb
  "Baby Plant": 1387701, // three-quarter-view newborn seedling sprout with two leaves
  "Baby Tuskin": 729378, // cute walrus with broken tusks
  "Ball Lightning Accelerator": 133870, // cute lightning elemental with a glowing core
  "Basic Knowledge": 165970, // glowing open book
  "Black Dragon Roost": 378872, // dragon helmet
  "Black Rock Totem": 97702, // carved totem with glowing runes
  "Bomb Turret": 184390, // steel cannon
  "Bone Shrine": 860101, // three-quarter-view crossed bone charm with a skull carving in flat colors
  "Bonk, the Living Mountain": 397834, // mossy boulder with a tiny flower
  "Broken Cage": 82736, // broken cage
  "Broken Circle of Wind": 1040847, // spiraling wind gust
  "Broken Fire Pit": 1334365, // fire pit with crackling flames
  "Broken Lightning Rod": 399244, // menacing lightning elemental with electric arcs
  "Bronze Dragon Roost": 52728, // bronze dragon statue
  "Buried Soul": 1012489, // ghost with hollow eyes
  "Burning Watchtower": 192628, // blazing fire pillar
  "Burrow": 365427, // burrowing mole
  "Caged Fire": 655226, // sprung cage trap
  "Cenarion": 208823, // majestic stag with a tiny crown
  "Chaining Storm": 116796, // magical chain lightning
  "Chaos Warlock": 1282637, // warlock
  "Charged Obelisk": 402820, // giant lightning elemental with electric arcs
  "Chilled Spire": 1301888, // spiked ice elemental
  "Cloud Warrior": 40079, // storm cloud with sparkles
  "Cloudy Temple of Absorption": 181331, // glowing storm cloud
  "Coconut Sapling": 268869, // fresh coconut with a small leaf
  "Coin Machine": 669082, // green slot machine with a coin tray
  "Cold Obelisk": 149510, // obelisk with snow on top
  "Cold Troll": 1228190, // frosty gray ice troll
  "Contraption": 47710, // iron gearbox
  "Crimson Wyrm": 892702, // fire wyvern
  "Cruel Fire": 914471, // flame
  "Cursed Grounds": 345275, // colorful haunted house
  "Cute Small Spider": 410074, // cute spider on a green leaf
  "Dark Battery": 222983, // black car battery
  "Dark Fire Pit": 709508, // lit dark fire pit with orange flames
  "Death Knight": 430139, // black demon knight with a horned helmet in bright colors
  "Dimensional Flux Collector": 989848, // vortex blue portal swirl marker with scattered specks
  "Dragon Sorcerer": 1124971, // breathing fire dragon
  "Drake Whisperer": 382099, // fierce crystal dragon with a glowing aura
  "Dreadlord": 1099401, // vampire lord
  "Dutchman's Grave": 124924, // weathered pirate ship
  "Dwarven Forgery": 158544, // dwarven steel anvil
  "Ebonfrost Crystal": 344998, // frosted crystal cluster with an inner light
  "Embershell Turtle Hatchling": 162947, // cute tortoise on a small rock
  "Energy Junction": 2579, // giant silver circuit board
  "Essence of Fury": 289548, // angry spirit flame with glowing eyes
  "Felweed": 1315052, // overgrown plant elemental with thorny knuckles
  "Fenced Flames": 982371, // cage
  "Fiery Dog": 1292929, // blazing fire hound with burning paws
  "Fiery Pebble": 221528, // glowing rock
  "Fire Battery": 154880, // burnt-out battery pack
  "Fire Star": 322740, // giant shooting star with sparkles
  "Firestorm Cell": 1083790, // fireball with flame spikes
  "Fisherman": 1031274, // fisherman
  "Forest Archer": 915231, // bow-drawn green archer
  "Forest Protectress": 549669, // wood elf with a leafy cloak
  "Forest Troll": 948680, // roaring green troll with a tree-trunk club
  "Frost Root": 290244, // snowy plum tree with exposed roots
  "Frosty Rock": 37420, // frozen iceberg
  "Frozen Well": 162249, // ancient stone well with snow on top
  "Garden of Eden": 79038, // apple tree
  "Gatling Gun": 162451, // polished steel minigun
  "Genis Sage": 1385980, // mage
  "Geothermal Extractor": 662757, // fuel pump
  "Glaive Master": 368082, // cursed iron glaive
  "Glowing Solar Orb": 294978, // radiant light orb
  "Gnoll Thunder Mage": 781324, // skulking hyena with a raised head in bright colors
  "Goblin Stronghold": 970686, // goblin
  "Grab-o-Bot": 817145, // robot hand
  "Green Dragon Roost": 824516, // earth dragon
  "Green Lightning": 9173, // green chain lightning
  "Greyfang": 965483, // majestic warg with huge fangs
  "Gryphon Rider": 13001, // glowing griffin
  "Hall of Souls": 223480, // purple ghost
  "Harby": 1239157, // top-down animal claw with three talons in flat colors
  "Harpy Witch": 818820, // teal winged demon with a long whip tail
  "Haunted Rubble": 79491, // weathered castle
  "Healing Obelisk": 210976, // glowing rune obelisk
  "Helicopter Zone": 319037, // futuristic silver helicopter
  "Holy Energy": 76537, // glowing star icon with a sparkle
  "Ice Battery": 788559, // ice cube with a frosted top
  "Icy Core": 551641, // frosted blue ice orb
  "Icy Skulls": 345777, // frozen skull helmet
  "Icy Spirit": 402570, // icy frost spirit
  "Igloo": 155794, // igloo
  "Inexperienced Huntress": 19750, // green bow and arrow
  "Inflamed Stone": 260572, // glowing stacked stones
  "Initiate Elementalist": 679980, // front-view arms-raised blue wizard
  "It": 188550, // cursed eye orb
  "Jungle Stalker": 66000, // majestic tiger with a leaf on its head
  "Kraken": 625729, // side-view tentacles-raised kraken
  "Lesser Astral Defender": 326281, // glowing energy shield
  "Lesser Dark Defender": 55717, // gray skull shield
  "Lesser Elemental Ghost": 262714, // spooky spirit flame
  "Lesser Flamy Defender": 254258, // flaming iron shield
  "Lesser Ice Defender": 1267704, // frosty ice elemental with huge fists
  "Lesser Iron Defender": 404357, // iron metal golem
  "Lesser Natural Defender": 404116, // friendly stone golem
  "Lesser Priest": 767242, // palm-striking blue warrior monk with a shaved head
  "Lesser Skeletal Mage": 588408, // top-down skeleton king with a scepter in muted colors
  "Lesser Storm Defender": 82151, // blue spiked shield
  "Lesser Wolves Den": 40492, // wolf
  "Library of Alexandria": 194162, // oak bookshelf
  "Lich King": 290130, // skull crown
  "Lightning Eye": 858778, // top-down staring eye key with an eyeball bow
  "Lightning Generator": 348592, // brand new electric generator with a lightning bolt symbol
  "Lightning Totem": 122966, // glowing totem pole with a carved emblem
  "Little Phoenix": 826912, // sleepy phoenix with flame-tipped wings
  "Living Volcano": 1312031, // magma elemental with a volcano head
  "Lunar Emitter": 7171, // crescent moon with a soft glow
  "Lunar Sentinel": 119591, // crescent moon with sparkles
  "Magic Battery": 284386, // dusty yellow aa battery with a lightning bolt symbol
  "Magic Mushroom": 410455, // enchanted crystal mushroom with a small leaf
  "Magna Warrior": 423984, // snowy woolly mammoth with frosty breath
  "Mana-Touched Drake": 283909, // sleepy fairy dragon with a glowing aura
  "Marine": 770932, // tactical helmet
  "Meteor Totem": 573058, // totem pole
  "Militia Watchtower": 612511, // siege tower with battlements
  "Miner": 1234088, // digging miner
  "Minor Magic Ruin": 328403, // ancient stone pillar
  "Mister Fireflies": 243377, // glowing jar of fireflies
  "Monolith of Chaos": 76386, // radiant obsidian rune amulet with glowing runes
  "Morphling": 307006, // blue slime with a leaf on its head
  "Mossy Acid Sprayer": 1088401, // acid gun
  "Mud Golem": 548296, // blocky sand golem
  "Nature Sprites": 1086944, // flying fairy with a leaf skirt in earthy colors
  "Necromantic Altar": 1037050, // necromancer with a skull-topped staff
  "Nortrom the Silencer": 386317, // glowing velvet mage hood
  "Nuclear Missile Launcher": 456587, // missile turret
  "Obelisk of Fortuity": 404263, // otherworldly four leaf clover
  "Owl of Wisdom": 739281, // owl wizard
  "Particle Accelerator": 194878, // vintage silver atom model
  "Phantom": 886155, // mystic
  "Plagued Crypt": 402614, // black coffin with faded colors
  "Planar Gate": 1075347, // vortex green portal swirl marker
  "Poison Battery": 317517, // cursed emerald green antidote bottle
  "Polar Bear Cub": 420155, // polar bear with frosty breath
  "Portal to Swine Purgatory": 349883, // angry pig with big eyes
  "Prince of Lightning": 182405, // royal spiked crown
  "Princess of Light": 328998, // glowing tiara
  "Razorboar Thornweaver": 111804, // majestic wild boar
  "Red Ball Lightning": 29971, // glowing red ball lightning with light rays
  "Regenerating Well": 79539, // fountain with moss growing on it
  "Rooted Chasm": 52556, // cracked rock cluster with grass tufts
  "Rotted Flashing Grave": 82105, // tombstone with a sparkle
  "Rowing Boat": 123901, // sturdy rowboat
  "Ruined Monolith": 292795, // damaged stone block
  "Ruined Storm Cap": 602765, // toppled fluted column with a plain capital
  "Ruined Sun Pedestal": 43310, // glowing white fluted column with a sparkle
  "Ruined Wind Tower": 296216, // ruined castle tower
  "Rundown Iron Sentry": 709499, // sentry turret
  "Sacred Altar": 211729, // white stone pillar with a carved emblem
  "Sacrificial Lamb": 1338202, // lying down gray sheep in high contrast
  "Safiron's Cold Grave": 383920, // old tombstone
  "Scales": 589451, // tall gray balance scales
  "Sea Turtle": 84510, // cute sea turtle with water droplets
  "Servant of the Twin Flames": 637025, // blazing ring of fire with flame tongues
  "Sewer Connection": 228693, // dripping iron pipe
  "Shadow": 803102, // hooded figure
  "Shaman": 487494, // masked shaman
  "Shard of Souls": 409496, // dusty obsidian shard with sparkles
  "Silver Knight": 1144481, // iron royal knight with fluted armor
  "Skink": 401397, // cute gecko with shiny scales
  "Small Brazier": 157947, // tiny brazier with a flickering flame
  "Small Bug Nest": 1125721, // top-down tiny wasp nest with a bottom hole in bright colors
  "Small Cactus": 187920, // tiny star cactus
  "Small Fire Sprayer": 332817, // flamethrower
  "Small Frost Fire": 219508, // blue flame
  "Small Frozen Mushroom": 1230726, // frozen frost mushroom
  "Small Ice Mine": 412455, // frozen sapphire ore on a small rock
  "Small Light": 11194, // tiny purple candle with a warm glow
  "Small Pocket Rocket": 261759, // tiny rocket with a gold trim
  "Small Ray Blaster": 227448, // retro steel ray gun
  "Small Serpent Ward": 362709, // serpent amulet with glowing runes
  "Small Torch": 185625, // tiny torch
  "Sniper": 3213, // steel sniper rifle
  "Snowy Pebble": 244695, // limestone pebble with snow on top
  "Solar Collector": 217864, // solar panel
  "Solar Emitter": 410199, // glowing sun with sparkles
  "Sorceress": 426937, // sorceress
  "Soul Vault": 365630, // purple spirit orb with glowing eyes
  "Soulflame Device": 91011, // glowing purple floating skull
  "Spell Collector": 1218478, // bar magnet
  "Spider Queen": 1073549, // spider with many eyes in flat colors
  "Star Gazer": 361837, // telescope
  "Storm Battery": 373688, // yellow battery pack with a lightning bolt symbol
  "Storm Coil": 485171, // tesla coil with arcing sparks
  "Storm Focus": 95088, // black archery target with a lightning bolt decal
  "Stormy Dog": 1146958, // jumping dog with a spiked collar
  "Sun Crusader": 177380, // glowing knight shield with a star emblem
  "Taita, The Hermit": 1294557, // barefoot hermit
  "Teacher": 1029882, // student with a pencil in bright colors
  "Tentacle Spawn": 1120612, // lunging tentacle monster in bright colors
  "The Conduit": 945492, // dusty wire coil with layered loops
  "The Council of Demons": 699887, // demon with burning eyes
  "The Fire Lord": 1220638, // blazing fire demon with flaming hair
  "The Frozen Wyrm": 580801, // ice dragon
  "The Furnace": 1173911, // iron smelting furnace with flames inside
  "The Omnislasher": 111738, // flaming black crossed swords
  "The Steam Engine": 369243, // wooden toy train engine
  "Thief Apprentice": 1152261, // ninja apprentice
  "Tidewater Stream": 133734, // frozen water splash
  "Time Manipulator": 101025, // magic hourglass with a soft blue glow
  "Timevault": 170504, // radiant magic hourglass with glowing runes
  "Tiny Shrub": 399802, // tiny leafy bush
  "Tiny Storm Lantern": 36214, // old magic lantern
  "Tombstone": 466325, // tombstone
  "Trash Heap": 183093, // trash can
  "Tree Stump": 181468, // mossy tree stump
  "Tundra Stalker": 653686, // arctic wolf
  "Undisturbed Crypt": 4398, // dusty stone archway
  "Valor": 61597, // polished silver medal
  "Village Witch": 516705, // hooded witch with a broomstick
  "Void Drake": 295192, // glowing shadow dragon
  "Vulshok, the Berserker": 896957, // wild-eyed crimson dwarf berserker
  "Warrior of Light": 329456, // glowing sword
  "Wild Warbeast": 167096, // gray bull with a flower on its head
  "Witch Doctor": 605610, // button-eyed cursed doll with a stitched mouth in bright colors
  "Wooden Trap": 339471, // rusty iron bear trap
  "Xeno Research Facility": 1054504, // alien
  "Ymir": 514778, // frost giant
  "Young Northern Troll": 709848, // frosty ice troll
  "Zealot": 1387561, // top-down preaching robed healer with a sun-topped staff
  "Zeus": 19113, // glowing silver hero's sword
};

export const PIXEL_ITEM_MAP = {
  "Amulet of Strength": 348827, // enchanted necklace with filigree
  "Ancient Figurine": 281739, // ornate jade sphinx statuette
  "Ancient Inscribed Bark": 149322, // ancient slate sigil stone
  "Aqueous Vapor": 72754, // wet steam vent
  "Arcane Book of Power": 74266, // flaming spellbook
  "Arcane Eye": 781457, // top-down round floating eye
  "Arcane Oil of Accuracy": 1183955, // wide erlenmeyer flask
  "Arcane Oil of Exuberance": 120500, // enchanted red round potion flask
  "Arcane Oil of Lore": 98447, // emerald green round-bottom flask
  "Arcane Oil of Magic": 311000, // swirling square potion bottle
  "Arcane Oil of Sharpness": 94164, // cracked conical flask with rising bubbles
  "Arcane Oil of Sorcery": 232090, // glowing magical olive oil bottle
  "Arcane Oil of Swiftness": 255782, // swirling violet spiral potion bottle
  "Arcane Script": 503080, // scroll with lines of script
  "Archer's Hood": 853888, // lean hooded archer
  "Arms Dealer": 391112, // dueling pistol
  "Artifact of Skadi": 242723, // frozen ice orb
  "Assassination Arrow": 227356, // barbed arrow
  "Axe of Decapitation": 259486, // ancient steel executioner's axe
  "Backpack": 1138362, // backpack
  "Ball Lightning": 15426, // ball lightning
  "Bartuc's Spirit": 458157, // waving ghost
  "Basic Wand": 219833, // orb wand
  "Basics of Calculus": 1300777, // calculator
  "Battle Suit": 260183, // suit of armor
  "Beast Head": 924123, // wolf helmet
  "Bhaal's Essence": 382626, // mystic witch bottle with a blue bead
  "Blaster Staff": 366589, // skull staff
  "Blessed Holy Scepter": 794751, // scepter with a winged head
  "Blood Crown": 364804, // royal crown
  "Bloodthirsty Axe": 55322, // battle-worn hooked axe
  "Bloodthirsty Wheel of Fortune": 110042, // roulette wheel with a sparkle
  "Bloody Key": 365544, // cursed heart key
  "Blunderbuss Rifle": 217487, // musket
  "Blunt Club": 74018, // throwing club
  "Blunt Dagger": 819554, // dagger blade
  "Bomb Shells": 74844, // artillery shell
  "Bones of Essence": 110513, // bone
  "Bonk's Face": 1315952, // green goblin with a long hooked nose
  "Book of Force": 863552, // storm tome with a bolt emblem
  "Book of Knowledge": 155268, // open book
  "Brimstone Helmet": 334368, // horned helmet
  "Ceremonial Skull": 980603, // horned skull crown
  "Chameleon Glaive": 354383, // crescent sword
  "Chameleons Soul": 149203, // chameleon
  "Charged Disk": 362837, // broken compact disc
  "Chrono Jumper": 75586, // hourglass
  "Circle of Power": 1201055, // wide magic swirl
  "Claws of Attack": 625678, // tiger claws
  "Claws of Ursus": 1271801, // dire bear with huge claws in bright colors
  "Claws of Wisdom": 412620, // glowing magical animal claw
  "Claws of the Bear": 884862, // triple claw marks
  "Collection of Stories": 301045, // fancy stack of books
  "Combat Gloves": 371924, // tactical gloves
  "Commander": 269154, // battle-worn crowned helm
  "Consumable Chicken": 882941, // white chicken
  "Consumable Hobbit": 890584, // top-down circular round door with vines climbing it
  "Consumable Piggy": 37356, // pig
  "Consumable Plant": 297650, // seedling sprout
  "Crescent Stone": 254957, // crescent moon
  "Crit Blade": 374883, // saber
  "Cruel Torch": 1179447, // lit torch
  "Crystal Staff": 275880, // crystal magic staff
  "Crystalline Arrow": 329737, // frozen arrow
  "Crystallized Scales": 1202132, // teal mermaid scale with a scalloped edge
  "Currency Converter": 78351, // gold token coin
  "Cursed Claw": 40836, // cursed hand claws with glowing runes
  "Dagger of Bane": 569428, // diagonal dagger
  "Dark Matter Trident": 186580, // black trident
  "Deep Shadows": 73191, // shadow dragon
  "Demonic Orb": 383694, // swirling soul orb
  "Diamond of Greed": 517, // cursed diamond
  "Distorted Idol": 1271007, // carved totem
  "Divine Book of Omnipotence": 1315, // white book
  "Divine Oil of Accuracy": 256901, // clear vial
  "Divine Oil of Magic": 483571, // top-down squat golden square potion bottle
  "Divine Oil of Sharpness": 1191825, // golden cooking oil bottle with a wide body in high contrast
  "Divine Oil of Sorcery": 21440, // purple round potion flask
  "Divine Oil of Swiftness": 252, // perfume flask
  "Divine Shield": 331008, // gold shield
  "Doom's Ensign": 249010, // tattered rolled-up banner with a skull emblem
  "Dowsing Rod": 1051883, // needled pine branch with a forked tip
  "Dragon Claws": 160408, // glowing dragon claw
  "Dragon's Heart": 872181, // dragon heart with a gem lodged in
  "Dull Axe": 60971, // woodcutting axe
  "Dull Gem": 373955, // garnet round-cut gem
  "Dumpster": 806917, // dumpster
  "El Bastardo": 1352841, // bastard sword
  "Electrified Horseshoe": 426025, // lucky horseshoe with a sparkle
  "Elegant Ring": 390461, // flower ring with a sparkling diamond
  "Elite Sharp Shooter": 1088908, // red archery target with a bullseye
  "Elunes Bow": 255817, // bow and arrow
  "Elunes Quiver": 268858, // quiver of arrows
  "Enchanted Bird Figurine": 42033, // owl figurine with a painted bird motif
  "Enchanted Gear": 193924, // gold gear cog
  "Enchanted Knives": 20748, // enchanted iron throwing knife
  "Enchanted Mining Pick": 6754, // enchanted diamond pickaxe
  "Enchanted Telescope": 145863, // ornate telescope
  "Essence of Rot": 1074484, // staggering zombie
  "Eternium Blade": 290335, // steel broadsword
  "Even More Magical Hammer": 186939, // enchanted battle hammer
  "Excalibur": 255004, // crystal sword
  "Expanding Mind": 1203952, // floating brain
  "Faded Gloves": 184854, // faded wool winter glove
  "Fairy's Wand": 147226, // fairy wand
  "Faithful Staff": 182834, // ornate serpent staff
  "Fancy Lights": 192400, // festive paper lantern
  "Fiery Assassination Arrow": 366860, // flaming explosive arrow
  "Fist of Doom": 374252, // power fist
  "Flag of the Allegiance": 148891, // flag on pole
  "Flaming Arrow": 295707, // flaming steel arrow
  "Flawless Sapphire": 255144, // flawless sapphire
  "Floating Mark": 458506, // floating fishing spot marker with ripple rings
  "Forcefield Generator": 377954, // sparking energy shield
  "Fragmentation Round": 795245, // mushroomed hollow-point bullet
  "Frog Pipe": 1385999, // frog
  "Gargoyle Wing": 1218462, // bat wing
  "Gift of the Wild": 326270, // bright paw print icon
  "Glaive of Supreme Follow Up": 25246, // gold glaive
  "Glowing Gauntlets": 976, // glowing skeletal gauntlet
  "Golden Decoration": 241175, // gleaming medal on ribbon
  "Golden Trident": 1234460, // heavy gold trident
  "Grand Seal of Pickiness": 943575, // wax seal
  "Granite Hammer": 378837, // obsidian war hammer
  "Grounding Gloves": 1133249, // gloves
  "Hand of Ruin": 1382827, // cursed dragon claw with three talons
  "Haunted Hand": 1031714, // cursed hand claws with a wrist strap
  "Heavy Crossbow": 371100, // heavy crossbow
  "Heavy Gun": 110550, // minigun
  "Helm of Insanity": 257729, // cursed visored helmet
  "Hermit Staff": 13272, // wooden crescent staff
  "Hippogryph Egg": 188989, // dinosaur egg
  "Holy Axe": 341991, // gold axe
  "Holy Hand Grenade": 74673, // armed gold smoke grenade
  "Hunting Map": 569615, // paper map with a dotted trail
  "Inscribed Bark": 1129496, // clay tablet with a seal impression
  "Inscribed Pebble": 124962, // ancient rune pebble
  "Iron Leg": 770525, // robot leg
  "Jah'Rakal's Fury": 695964, // towering red battle mech
  "Jewels of the Moon": 261808, // necklace with a blue gem
  "Jungle Stalker's Doll": 220486, // shimmering carved totem
  "Knowing Mind": 449937, // three-quarter-view lurking tentacled eye with eyelids like petals
  "Land Mine": 1130573, // naval mine
  "Ledger": 1270961, // ledger
  "Libram of Grace": 305807, // cloth hardcover book with a heart emblem
  "Lich Mask": 185534, // skull mask
  "Lightning Boots": 308819, // gold spiked boots
  "Liquid Gold": 1241869, // round gold nugget
  "Love Potion": 108877, // heart-shaped potion bottle
  "Lucky Dice": 223248, // six-sided die
  "Lucky Gem": 186630, // gem icon
  "Lunar Essence": 220783, // full moon with sparkles
  "M.E.F.I.S. Rocket": 757, // rocket
  "Magic Branch": 119274, // wooden magic rod with a pink ribbon
  "Magic Conductor": 936549, // small tesla coil
  "Magic Flower": 227476, // enchanted lotus flower
  "Magic Gloves": 131957, // enchanted gloves
  "Magic Hammer": 289898, // enchanted war hammer
  "Magic Link": 1237154, // short gem key with a chain loop
  "Magic Vial": 41730, // glass vial
  "Magical Essence": 295728, // potion vial with a floating sparkle
  "Magician's Doorkey": 110280, // door key with glowing runes
  "Magnetic Field": 223110, // giant horseshoe magnet
  "Mana Shell": 1123058, // periwinkle shell with spiral bands
  "Mana Stone": 2459, // mana crystal
  "Mark of the Claw": 1180541, // tiger claws with a side blade
  "Mark of the Talon": 636407, // sharp animal claw with three talons
  "Mask of Sanity": 933648, // tragedy mask
  "Master Thief's Shroud": 259518, // assassin hood
  "Medallion of Opulence": 914940, // medallion with a star emblem
  "Mighty Tree's Acorns": 621964, // giant acorn with an oak leaf
  "Mindleecher": 447070, // lumpy tentacle monster
  "Minds Key": 367989, // gold key pendant
  "Mine Cart": 290132, // mine cart
  "Mini Forest Troll": 444295, // tall forest troll
  "Mini Sheep": 268602, // sheep
  "Mini Tank": 1334000, // army tank
  "Mining Lamp": 578868, // lit miner's lamp
  "Mining Tools": 1283421, // pickaxe-raised miner with a shovel
  "Monocle": 1057038, // monocle
  "Moonsilver Circlet": 111482, // royal silver tiara
  "Morgul Slave": 1381786, // shambling zombie with torn trousers
  "Mystical Shell": 870086, // nautilus with a striped shell
  "Naga Trident": 209140, // trident with runes on the head
  "Never-ending Keg": 524554, // stout keg
  "Ninja Glaive": 339417, // glaive
  "Obsidian Figurine": 5777, // obsidian sphinx statuette
  "Ogre Battle Axe": 362013, // battle axe
  "Ogre Staff of Wisdom": 89150, // green crescent staff
  "Oil of Accuracy": 1119403, // round potion bottle
  "Oil of Exuberance": 231542, // cream oil bottle
  "Oil of Lore": 27751, // perfume flask with a dragon motif
  "Oil of Magic": 2804, // potion bottle
  "Oil of Sharpness": 424125, // cooking oil bottle with soft shading
  "Oil of Sorcery": 274195, // handmade witch bottle with glowing runes
  "Oil of Swiftness": 871285, // square oil bottle
  "Old Crystal Ball": 46320, // ancient crystal ball
  "Old Hunter": 41225, // old hunting horn
  "Old Spear": 1039311, // spear
  "Optimist's Preserved Face": 1378760, // top-down unraveling mummy with sunken eyes
  "Orb of Souls": 190675, // magic orb
  "Orc War Spear": 362065, // barbed spear
  "Outworn Spell Book": 254818, // spellbook
  "Overcharge Shot": 563955, // plasma ball with a bolt inside
  "Panda Dress": 272538, // fancy dress
  "Pendant of Mana Supremacy": 137133, // platinum pendant necklace with a blue gem
  "Pendant of Promptness": 163316, // ornate pendant necklace
  "Periscope": 83968, // periscope
  "Phase Gloves": 301283, // glowing gloves with a silver buckle
  "Phoenix Egg": 301016, // glowing phoenix egg
  "Piece of Meat": 60615, // meat on a bone
  "Pillage Tools": 111556, // crowbar
  "Pirate Map": 444534, // old treasure map with a coastline sketch
  "Plain Staff": 1070655, // diagonal oak bo staff
  "Pocket Emporium": 1013598, // shop counter
  "Polarisator": 1024214, // tilted star crystal
  "Portable Tombstone": 400963, // tombstone with a stone base
  "Priest Figurine": 505268, // cleric with a sun-emblem tabard
  "Primitive Flute": 325947, // pan flute
  "Pure Aether": 144753, // empty bottle
  "Purifying Gloves": 7636, // gardening glove
  "Quicktrigger Blade": 1386698, // utility knife with a snap-off blade
  "Railgun": 116692, // sparking railgun
  "Razor Sharp Dagger": 863548, // wide-bladed dagger
  "Ring of Chance": 42793, // royal band ring
  "Ring of Luck": 1189468, // winged ring
  "Ritual Talisman": 134856, // ornate carved totem with sparkles around it
  "Runed Wood": 327892, // wooden log
  "Rusted Rifle": 319445, // worn steel rifle
  "Rusty Mining Pick": 368983, // steel horseman's pick with runes
  "Sacred Halo": 3527, // spiked crown
  "Sage's Mask": 1042887, // regal burial mask
  "Scarab Amulet": 103187, // gold scarab statuette
  "Scepter of the Lunar Light": 638513, // moon wand with a star on the crescent
  "Scroll of Myths": 1115164, // unfurled scroll
  "Scroll of Piercing Magic": 1331779, // enchanted spell scroll with a spiral sigil
  "Scroll of Speed": 1296755, // unfurled scroll with knobbed rollers
  "Scroll of Strength": 87078, // rolled scroll with a string tie
  "Secret Tome of Magic": 1023826, // closed magic tome
  "Secret Tome of Mana": 296517, // legendary magic tome
  "Seeker's Arcane Oil": 125001, // oil bottle
  "Seeker's Oil": 183175, // oil drum
  "Shackles of Time": 399033, // ancient magic compass
  "Shadowfoot's Mantle": 152375, // enchanted shadow cloak
  "Share Knowledge": 253244, // bee
  "Shimmerweed": 399204, // lush ivy vine
  "Shining Rock": 91468, // glowing rock with a small crystal
  "Shiny Emerald": 9665, // emerald
  "Short Sword": 362711, // short sword
  "Shrapnel Ammunition": 1323892, // hollow-point bullet
  "Sign of Energy Infusion": 84513, // glowing lightning bolt
  "Silver Armor": 111211, // silver chest armor
  "Skull Trophy": 444608, // skull helmet
  "Sleeve of Rage": 982516, // sleeveless crimson trucker jacket
  "Small Orb": 207800, // tiny energy orb
  "Small Stone": 133581, // marble flat stone with small pebbles around
  "Sniper": 152694, // worn sniper rifle
  "Soul Collector's Scythe": 323991, // legendary blue war scythe with runes on the blade
  "Soul Collectors Cloak": 186266, // legendary velvet hooded cloak
  "Soul Extractor": 1347910, // soul orb with a heart inside
  "Sparkling Staff": 337596, // sparkling wooden magic wand
  "Spear of Loki": 267532, // bone barbed spear
  "Spear of the Malphai": 371932, // ancient silver spear
  "Speed Demon's Reward": 1374473, // speedometer
  "Spellbook of Item Mastery": 222558, // enchanted spellbook
  "Spider Broach": 187634, // black widow spider
  "Spider Silk": 1165644, // spider web
  "Spiderling": 779682, // long-legged spider
  "Spiked Club": 83205, // spiked mace
  "Staff of Essence": 429093, // orb staff
  "Staff of the Wild Equus": 125855, // ancient unicorn
  "Stasis Trap": 1389883, // net trap
  "Strange Item": 113840, // crackling purple magic sparkle
  "Stunner": 291792, // grenade
  "Support Column": 217343, // fluted column
  "Survival Kit": 795509, // first aid kit
  "Sword of Decay": 77470, // battle-worn jagged sword
  "Sword of Reckoning": 1088083, // sword blade
  "Tears of the Gods": 528773, // teardrop water drop
  "The Divine Wings of Tragedy": 85964, // sinister gold winged amulet
  "The Sucona": 269236, // magic oil lamp
  "Thick Tree Branch": 398198, // large tree branch
  "Thunder Gloves": 698964, // gold gauntlets with spiked knuckles
  "Tiny Rabbit": 162151, // tiny rabbit
  "Tome of Shadow Magic": 84632, // shadow tome
  "Tooth Trophy": 105396, // shark tooth
  "Touch of a Spirit": 495113, // raised blue waving hand
  "Toxic Chemicals": 268965, // oxygen tank
  "Toy Boy": 76152, // toy robot
  "Training Manual": 197904, // book
  "Tree Branch": 217751, // tree branch
  "Troll Charm": 152245, // bone charm
  "Troll Voodoo Mask": 1004920, // burial mask
  "Undead Claws": 157424, // steel claw hammer
  "Undead Spiked Claws": 189006, // enchanted hand claws
  "Unstable Current": 297546, // unstable electric arc with light rays
  "Unyielding Maul": 1019526, // war hammer with a flat round face
  "Vampiric Skull": 785559, // fanged animal skull with a lower jaw
  "Veteran's Tome of Battle": 313038, // black battle tome with a star emblem
  "Void Vial": 204590, // fizzing glass potion vial
  "Voodoo Doll": 533971, // small cursed doll
  "Vulshok's Claws": 112995, // steel hand claws
  "Wand of Mana Zap": 80986, // crystal magic wand with sparkles
  "Wanted List": 1337308, // complete checklist
  "War Drum": 590699, // war drum
  "Wine of Aluqah": 40980, // wine bottle
  "Wise Man's Cooking Recipe": 112305, // cooking pot
  "Wizard Staff": 327619, // magic staff
  "Wizard's Soul": 1348332, // faceted soul orb with a heart inside
  "Wooden Leg": 758267, // carved peg leg
  "Workbench": 26833, // workbench
  "Writer's Knowledge": 1292934, // ink bottle with a quill in it
  "Young Thief's Cloak": 297973, // cloak
  "Zombie Hand": 361815, // ancient hand claws
  "Zombie Head": 547754, // zombie
};

// Interface icons: elements, resources, perks, boss rewards, active abilities,
// achievements, creep sizes and the lock. The importer turns each key into a
// CSS class (.pxi-<key>) in src/pixel-icons.css, so HTML and templates use
// <i class="pxi pxi-<key>">fallback</i> and the fallback text shows when pixel
// icons are off. Keys follow the source ids (PERKS, BOSS_SPOILS, tower-skills
// actives, ACHIEVEMENTS, creep sizes).
export const PIXEL_UI_MAP = {
  "element-nature": 1155968, // green leaf spirit in bright colors
  "element-fire": 914471, // flame
  "element-ice": 1163564, // ice orb with a snowflake inside in flat colors
  "element-storm": 335615, // purple lightning bolt
  "element-iron": 314334, // iron gear cog
  "element-astral": 376085, // glowing star sparkle
  "element-darkness": 7171, // crescent moon with a soft glow
  "res-gold": 294426, // gold coin
  "res-tomes": 449889, // thick blue summoning tome
  "res-food": 638057, // tall castle with corner towers
  "res-lives": 255602, // blue mana crystal
  "perk-brutal": 819554, // dagger blade
  "perk-swift": 40259, // wind gust icon
  "perk-keen": 973950, // archery target with a bullseye
  "perk-reach": 847729, // three-quarter-view spyglass with a glinting lens
  "perk-arcanist": 331412, // purple spirit orb with sparkles
  "perk-wellspring": 197294, // water drop
  "perk-prospector": 152387, // pickaxe
  "perk-scholar": 301045, // fancy stack of books
  "perk-giantslayer": 362013, // battle axe
  "perk-swarmbane": 1165644, // spider web
  "perk-trigger": 111553, // lightning bolt
  "perk-rhythm": 590699, // war drum
  "perk-overload": 805008, // trident
  "perk-ascendant": 679119, // tall gold crown
  "perk-apex": 491092, // roaring lion head ring
  "perk-legend": 410073, // sleepy star with sparkles
  "perk-might": 1067853, // muscular strength bicep symbol with a bent arm
  "perk-fervor": 1352904, // exploding flame burst
  "perk-lethality": 444608, // skull helmet
  "perk-patience": 75586, // hourglass
  "skill-soulrevenge": 302861, // spooky floating skull
  "skill-lunargrace": 398593, // glowing crescent moon with a cute face
  "skill-timefield": 762849, // old red hourglass with sand trickling
  "skill-shock": 364718, // pulsing spark burst
  "skill-thornspray": 228173, // glowing magical prickly pear cactus
  "skill-charge": 1119113, // battery pack with a charge gauge
  "skill-demonicFire": 957118, // blazing fire demon
  "skill-windshear": 370346, // angry tornado
  "skill-snakecharm": 268379, // cobra
  "skill-iceclaw": 219497, // frozen tiger claws
  "skill-jolt": 376169, // tiny green lightning bolt
  "skill-maledict": 327094, // sinister eye amulet
  "skill-absorb": 162385, // glowing energy orb
  "skill-freezinggust": 202950, // angry wind gust
  "skill-sparks": 37692, // crackling magic sparkle
  "skill-hammerfall": 878516, // massive steel great hammer
  "skill-lovepotion": 324847, // dusty pink heart-shaped potion bottle
  "skill-release": 352226, // glowing energy burst
  "skill-thunderstorm": 147369, // glowing thundercloud
  "skill-stim": 75249, // syringe
  "skill-conversion": 46144, // glowing yellow gem icon with a sparkle
  "skill-lightmare": 402744, // dark storm cloud icon
  "skill-sunlightburst": 383409, // sun icon
  "skill-soullink": 748804, // chain with round links
  "skill-blaze": 233546, // blazing fireball
  "skill-bolt": 330617, // blue lightning bolt
  "skill-roots": 374341, // ancient pine tree with exposed roots
  "skill-darkness": 203521, // angry storm cloud
  "skill-dimlink": 11596, // blazing purple flame orb
  "skill-undying": 254707, // cursed obsidian sword
  "skill-overload": 159103, // sparking battery
  "skill-trap": 662741, // bear trap
  "skill-thundershock": 621001, // striking lightning bolt
  "skill-surge": 326878, // electric orb
  "skill-sacrifice": 326099, // blood drop icon
  "skill-soulchill": 483232, // frosted animal skull with a cracked dome
  "skill-trance": 305945, // wet crystal mushroom
  "skill-bloodlust": 181883, // red axe
  "skill-gift": 946073, // flying fairy
  "skill-unleash": 76964, // energy burst
  "skill-awaken": 839652, // huge floating eye with a ring of small eyes in warm colors
  "skill-intenseHeat": 1144327, // molten magma elemental
  "skill-glaivesaw": 446730, // circular saw blade
  "skill-shatter": 1311141, // cracked ice crystal icon with three shards
  "skill-blizzard": 978698, // snow cloud with big snowflakes
  "skill-teachings": 312092, // glowing brown picture book
  "skill-burningMark": 228686, // fire dragon
  "skill-darkcurse": 17455, // cursed skull helmet
  "skill-golden": 590794, // pile of gold coins
  "skill-extract": 50223, // spirit orb with sparkles
  "skill-attraction": 967396, // large cosmic orb with a comet inside
  "skill-magneticsurge": 217046, // horseshoe magnet
  "skill-replenish": 105316, // blue potion vial
  "skill-awakening": 1230243, // vampire bat
  "skill-eruption": 1348021, // erupting magma elemental with a volcano head
  "skill-edenWrath": 49347, // ancient oak tree with a grassy base
  "skill-forthegod": 1019384, // crossed swords
  "spoil-gold": 367888, // treasure chest
  "spoil-tomes": 1275149, // bookshelf
  "spoil-wisdom": 117183, // graduation cap
  "spoil-oil": 1111171, // round potion flask
  "spoil-mend": 125188, // crystal shard
  "spoil-hero": 282281, // gold trophy cup
  "skill-entangle": 552294, // thorny rooted vine symbol with sprouting leaves
  "skill-blessing": 401802, // glowing leaf spirit
  "skill-overgrowth": 408420, // giant redwood tree
  "skill-ward": 38530, // wooden shield
  "skill-rebirth": 1289687, // phoenix with flame-tipped wings
  "skill-cinders": 1387199, // flaming meteor
  "skill-forgefire": 1274595, // squat blacksmith anvil marker with a hammer on top
  "skill-deepfreeze": 377733, // ice cube
  "skill-glacialnova": 130085, // ice crystal icon
  "skill-permafrost": 404206, // chilly snow cloud icon
  "skill-overcharge": 3786, // battery with a lightning bolt symbol
  "skill-thunderclap": 1263708, // towering thundercloud with rain streaks
  "skill-rhythm": 750503, // toy drum
  "skill-tempest": 500784, // tornado
  "skill-staticfield": 42198, // bright electric orb
  "skill-goldentouch": 257098, // bag of gold coins
  "skill-overdrive": 336540, // gear cog
  "skill-mastery": 110868, // war hammer
  "skill-solarflare": 186196, // sun
  "skill-foresight": 933700, // floating eye
  "skill-starfall": 978543, // fast shooting star
  "skill-grace": 397065, // winged circlet
  "skill-doombrand": 174891, // cursed skull crown with glowing runes
  "skill-harvest": 369891, // reaper scythe
  "skill-horizon": 666718, // spiral cosmic orb
  "skill-oblivion": 320250, // purple cybernetic eye with orange warning stripes
  "proc-shop": 608129, // shopping cart
  "proc-chrono": 886828, // pocket watch
  "ach-first-stand": 118992, // round shield
  "ach-holding-line": 560743, // brick wall segment
  "ach-deep-defense": 592500, // castle
  "ach-portal-keeper": 267492, // old brass heart key
  "ach-warden": 946915, // heraldic banner with a fleur-de-lis
  "ach-endless-vigil": 363300, // infinity symbol icon
  "ach-medium-victory": 375991, // bronze medal
  "ach-hard-victory": 61597, // polished silver medal
  "ach-extreme-victory": 92081, // gold medal
  "ach-ascended": 1257893, // jeweled crystal crown key
  "ach-trinity": 1234460, // heavy gold trident
  "ach-champion-carry": 450353, // dumbbell with a weight number
  "ach-clean-thirty": 72567, // magic sparkle
  "ach-untouchable": 3566, // diamond gem
  "ach-spellweaver": 230833, // magic wand
  "ach-lean-defense": 398015, // white feather
  "ach-glass-portal": 371637, // sparkling crystal shard
  "ach-no-interest": 149493, // copper coin
  "ach-swarm-breaker": 253244, // bee
  "ach-bare-hands": 374252, // power fist
  "ach-stacked-odds": 307485, // magic dice
  "ach-elementalist": 184745, // rainbow
  "ach-hoarder": 1138362, // backpack
  "ach-unique-taste": 1006081, // wine glass
  "ach-transmuter": 221813, // sooty cooking cauldron
  "ach-bounty-hunter": 1103311, // small wanted poster
  "ach-veteran": 230324, // medal on ribbon
  "ach-gambler": 496988, // playing card
  "ach-impatient": 147908, // running shoe
  "ach-scholar-of-war": 2464, // paper rolled scroll
  "ach-close-call": 974608, // trembling fear face symbol with sweat drops
  "ach-speed-run": 1248417, // stopwatch
  "size-mass": 76699, // tiny stick insect
  "size-normal": 648056, // battle-ready soldier
  "size-air": 458008, // fruit bat with webbed wings
  "size-boss": 1169855, // horned demon with a heavy jaw
  "size-champion": 294121, // knight helmet
  "size-challenge": 706045, // tiered red star rank badge
  "ui-draft": 113700, // old black face-down playing card
  "ui-lock": 1080619, // tiny padlock
};
