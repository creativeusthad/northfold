# Northfold

A scroll-driven walk through a fictional design studio, built as a portfolio piece. Four rooms (brand identity; content, motion and video; web and app; print and packaging) play as canvas frame sequences, linked by five transitions, followed by case studies, a contact form, FAQ and a physics footer.

The interaction model and layout follow a reference site studied for this project. No files, copy or branding from that site are used here.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build into dist/
npm run preview    # serve dist/ on http://localhost:4173
```

Node 20 or newer.

## Edit the words

All visible copy lives in `content/en.json`. Headlines are lists of lines; wrap words in `*asterisks*` to set them in the orange sans voice. The text is written into the HTML at build time, so it is real, indexable HTML.

## Frames

The rooms use free stock footage from Pexels (no attribution required), cut with `tools/cut-frames.sh`: arrival = 15201563 (hotel corridor, 49.8-63.1 s), brand = 9583764 (living room), video = 7820463 (reception check-in), web = 7820504 (reception), print = 8486621 (lounge reader). The clips stay in the project folder, outside the repository. These scenes have no screens, so `quads.json` is empty and the room pieces start from the middle of the screen; `tools/placeholders.py` would overwrite them with the old numbered stand-ins.

### Earlier stand-ins

Each scene lives in `public/rooms/<scene>/<tier>/NNN.webp`, described by `public/rooms/manifest.json`.

| Tier | Size        | Use                                                                 |
| ---- | ----------- | ------------------------------------------------------------------- |
| `d`  | 1920 x 1080 | Desktop, wider than 820 px                                          |
| `v`  | 1080 x 1920 | Phones and tablets, 820 px and narrower                             |
| `s`  | 640 x 360   | Small film for `d`, same frame count: drawn while big frames decode |
| `sv` | 360 x 640   | Small film for `v`, same frame count                                |

Scrolling decodes a window of frames that leans the way the visitor scrolls, as in the reference (`src/engine/frames.ts`). Neighbouring frames blend over the middle fifth of each step, so a slow scroll glides instead of stepping.

Until the real renders arrive, `npm run frames:placeholder` (Python 3 + Pillow) generates labelled stand-ins.

### Screens in the renders

Interface pieces are pinned onto screens in the renders (the laptop and phone in the web room, the studio screen in the brand room, the press screen in the print room). `public/rooms/quads.json` holds the four corners of each screen in every frame, per tier. The stand-in generator writes them for the stand-ins; for real renders, run `npm run dev` and open `/tools/corners.html`. Pick the scene, tier and screen name, then click the corners on a few frames. The tool fills in the frames between, and **Download quads.json** gives the merged file to put in `public/rooms/`.

## Room media

The reels, site pages and brand-book pages the rooms show are listed in `content/media.json` and live in `public/media/`. Until the real work arrives, `npm run media:placeholder` (Python 3 with Pillow, numpy, fonttools and brotli, plus ffmpeg) generates labelled stand-ins. Their words come from `content/en.json` (`work.reels`, `work.sites`, `brandRoom`, `cases`). The case study pictures live in `public/media/cases/<case>-<n>.webp`, one per tab.

## Sound, sharing image and icons

Made in code, nothing licensed: `python3 tools/sounds.py` writes the 72 s ambient loop and the four effects to `public/sound/` (numpy, scipy, ffmpeg); `python3 tools/brandart.py` (run from `tools/`) writes `public/og.jpg` and the app icons. To use your own music, replace `public/sound/music-01.mp3` and set `MUSIC_LEN` in `src/ui/sound.ts` to its length in seconds.

## Structure

```text
content/en.json         all copy
index.html              page markup with {{ content }} placeholders
src/main.ts             entry
src/engine/             timeline, frame store, film canvas, transitions, screen corners
src/walk/               the scroll walk and its text blocks
src/rooms/              each room's interaction (drum, sites, brand cards, print pieces, screen light)
src/after/              after the walk: pick board, case studies, links form, questions, footer tiles,
                        sending leads (doc.ts runs them all from the walk's loop)
src/ui/                 loader, pointer, work dialog, services sheet, start-a-project drawer
src/lib/                helpers (word reveals, four-corner pinning)
src/styles/tokens.css   colours, type, space, depth, motion
src/styles/components/  one file per component
tools/                  content plugin, stand-in generators, screen corner tool
public/rooms/           frame sequences and screen corners
public/media/           reels, site pages and brand-book pages
```

## Deploy

Vercel detects Vite automatically. Set `VITE_FORM_ENDPOINT` (see `.env.example`) to a Formspree form: both the Start a project drawer and the Send your links form post there. Until it is set, both forms say so and point to the email address in `content/en.json` (`site.email`).

Canonical link, sharing tags and the sitemap use `SITE_URL` (for example `https://northfold.studio`) when it is set, otherwise the production address Vercel gives the build. Turn on Web Analytics in the Vercel project to collect visits (no cookies).

## Licences

Instrument Serif, Inter Tight, Geist and Geist Mono are under the SIL Open Font License and bundled from Fontsource. GSAP, Lenis, Three.js and Matter.js are used under their own licences.
