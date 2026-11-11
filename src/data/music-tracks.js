// Background music. Every track was generated for this game by the project owner with
// Google's Lyria 3 Pro music model (Gemini app), from the prompts in docs/music-credits.md,
// then trimmed, loudness-matched by mood and re-encoded to 128 kbps MP3.

const LYRIA = 'Generated with Google Lyria 3 Pro (Gemini app) for YouTD Reforged';

const track = (id, title, mood) => ({ id, title, artist: 'Google Lyria 3 Pro', file: `/music/${id}.mp3`, mood, license: LYRIA });

export const MUSIC_TRACKS = [
  track('dawn-at-the-palisade', 'Dawn at the Palisade', 'calm'),
  track('maps-of-the-ancient-grove', 'Maps of the Ancient Grove', 'calm'),
  track('unbroken-frontline', 'Unbroken Frontline', 'battle'),
  track('blade-against-the-gale', 'Blade Against the Gale', 'battle'),
  track('tide-of-the-iron-horn', 'Tide of the Iron Horn', 'battle'),
  track('siege-of-the-colossal-king', 'Siege of the Colossal King', 'boss'),
  track('beneath-the-obsidian-throne', 'Beneath the Obsidian Throne', 'boss'),
];
