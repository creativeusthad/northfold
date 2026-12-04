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

Each scene lives in `public/rooms/<scene>/<tier>/NNN.webp`, described by `public/rooms/manifest.json`.

| Tier | Size | Use |
| --- | --- | --- |
| `d` | 1920 x 1080 | Desktop, wider than 820 px |
| `v` | 1080 x 1920 | Phones and tablets, 820 px and narrower |
| `s` | 640 x 360, 14 frames | Previews and pick cards |

Until the real renders arrive, `npm run frames:placeholder` (Python 3 + Pillow) generates labelled stand-ins.

## Structure

```text
content/en.json         all copy
index.html              page markup with {{ content }} placeholders
src/main.ts             entry
src/lib/                helpers (word splitting for reveals)
src/styles/tokens.css   colours, type, space, depth, motion
src/styles/components/  one file per component
tools/                  content plugin, frame tools
public/rooms/           frame sequences
```

## Deploy

Vercel detects Vite automatically. Set `VITE_FORM_ENDPOINT` (see `.env.example`) for the contact form.

## Licences

Instrument Serif, Inter Tight, Geist and Geist Mono are under the SIL Open Font License and bundled from Fontsource. GSAP, Lenis, Three.js and Matter.js are used under their own licences.
