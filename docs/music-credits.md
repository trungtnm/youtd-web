# Music Credits

Every background track in `public/music/` was generated for YouTD Reforged by the project
owner with Google's **Lyria 3 Pro** music model in the Gemini app (Google AI Plus
subscription), from the prompts below. They are not third-party assets. Lyria output
carries Google's inaudible SynthID watermark.

Processing: leading and trailing silence trimmed, loudness normalised by mood (calm
−18 LUFS, battle −16 LUFS, boss −15 LUFS, true peak −1.5 dB), a short fade-in and a
2.5 s fade-out, re-encoded to 128 kbps MP3 without metadata. The game cross-fades
between tracks of the current mood (`src/audio/audio.js`).

The track manifest is `src/catalog/music-tracks.js`; the in-game Credits list the titles.

Every prompt ended with: "Instrumental only, no vocals, no lyrics. Steady tempo and key
from start to end, no fade-in, no fade-out, no long silence; end on a phrase that leads
back into the start so it loops seamlessly. Full mix that sits under game sound effects."
Settings: Standard length, Instrumental.

| Track | Mood | File | Length | Prompt |
|---|---|---|---|---|
| Dawn at the Palisade | calm | `dawn-at-the-palisade.mp3` | 2:57 | Peaceful fantasy strategy game build-phase music: a wooden village at dawn before a siege. Celtic harp and acoustic guitar arpeggios, soft wooden flute melody, warm low strings pad, light hand percussion, 80 BPM, D major, hopeful and calm with a hint of anticipation. |
| Maps of the Ancient Grove | calm | `maps-of-the-ancient-grove.mp3` | 2:33 | Mystical calm fantasy music for planning defenses in an enchanted forest: celesta and music box motifs, airy wordless choir pads, glassy bell textures, gentle pizzicato strings, distant low drum heartbeat, 72 BPM, A minor with Dorian colour, curious and serene. |
| Unbroken Frontline | battle | `unbroken-frontline.mp3` | 2:38 | Driving epic fantasy battle music for waves of monsters marching on a fortress: taiko and war drums ostinato, staccato low strings, bold French horn and trombone melody, snare rolls, 140 BPM, E minor, determined and energetic, heroic not desperate. |
| Blade Against the Gale | battle | `blade-against-the-gale.mp3` | 2:25 | Fast fantasy combat music with elemental magic: galloping cellos and basses in 6/8, frame drums and anvil hits, soaring violin melody answered by brass, wordless choir swells, 150 BPM, G minor, intense and adventurous. |
| Tide of the Iron Horn | battle | `tide-of-the-iron-horn.mp3` | 2:57 | Tribal fantasy battle music for beasts and orc raiders: deep tribal drums and a low drone pad, gritty bowed bass, bone flutes and horn calls, rhythmic stomps and claps, 130 BPM, C minor, primal and relentless with a strong groove. |
| Siege of the Colossal King | boss | `siege-of-the-colossal-king.mp3` | 2:58 | Massive fantasy boss battle music for a giant warlord attacking the last line of defense: full orchestra with pounding timpani and taiko, heavy brass stabs, fast string runs, pipe organ under a dark wordless choir, 160 BPM, D minor, epic and menacing with a climactic heroic counter-theme. |
| Beneath the Obsidian Throne | boss | `beneath-the-obsidian-throne.mp3` | 2:27 | Dark arcane boss music for an undead demon lord: tense col legno strings, deep hybrid orchestral and synth bass, metallic percussion, ominous wordless choir clusters, a sinister harpsichord motif, 145 BPM, B minor, dread building to an overwhelming climax. |

Titles are the ones Gemini gave each track.

The previous playlist (six Kevin MacLeod tracks from incompetech.com, CC BY 4.0) was
removed in favour of this set; it remains in the git history.
