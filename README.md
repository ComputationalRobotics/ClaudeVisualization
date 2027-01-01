# Claude Websites

Static result websites of the Computational Robotics group, served by GitHub Pages. The root page (`index.html`) is a menu:
pick a **website**, then its **data** (one entry per published version or data set), and the page opens.

## Layout

```
index.html                      the menu (reads sites.json)
sites.json                      the list of websites and their data entries
<website>/<data>/index.html     one self-contained page per data entry, with its files beside it (relative paths)
```

## Adding a website or a data entry

1. Put the page and every file it references in a new folder `<website>/<data>/` (for example `hand-object-gallery/2026-11-26-55-clips/`).
   Pages made as claude.ai artifacts need a normal document skeleton (`<!doctype html>`, `<head>` with charset and viewport,
   `<body>`) and the small reset the artifact host adds (`[hidden] { display: none !important }`, `body { margin: 0 }`).
   Add a link back to the menu (`../../`).
2. Add the entry to `sites.json`: a new object in `sites` for a new website, or a new item in that website's `data` list
   (`id`, `label`, `date` as YYYY-MM-DD, optional `summary`, `path` ending in `/`).
3. Credit any third-party data shown on the page with its licence.

Files must stay under 100 MB each (GitHub's limit), and the whole site under 1 GB (GitHub Pages' limit).

## Current websites

| Website | Data | Path |
|---|---|---|
| Hand-object gallery | 55 clips: 50-clip test + 5 project-page clips (2026-11-26) | `hand-object-gallery/2026-11-26-55-clips/` |
| Motion masks from optical flow | Ground-truth flow, 3 HOT3D clips (2026-11-26) | `motion-masks/2026-11-26-gt-flow-hot3d/` |
| Motion masks from optical flow | Real video, 4 EgoDex mask-failure clips (2026-11-26) | `motion-masks/2026-11-26-egodex-real/` |
| XM-box: XM for an articulated box | Delivery box opened and flattened, head-camera clip (2026-12-04) | `xm-box/2026-12-04-box-c/` |
| XM-box: XM for an articulated box | Shipping carton and tuck-end box, flaps closed by hand, one page with a box switch (2026-12-09) | `xm-box/2026-12-09-carton-and-tuck-box/` |
| Action Cut Review | Round 3: 30 HOT3D / OakInk2 recordings, cut clips and proposed actions per hand and object, view-only (2026-12-11) | `action-review/2026-12-11-rec3/` |
| GeneralDexTrack | Exp-2 training trajectory repair, force replays and recovery search (2027-01-01) | `generaldextrack/2027-01-01-training-repair/` |
| GeneralDexTrack | Learning to track through contact, a technical report with proofs and three interactive examples (2026-12-31) | `generaldextrack/2026-12-31-tracking-theory/` |
| GeneralDexTrack | Exp-1.2 and Exp-1.3, world models, point encoders and recorded fingertip attention (2026-12-30) | `generaldextrack/2026-12-29-architectures/` |
| GeneralDexTrack | Exp-2, human training data, generalization and failure analysis with 32 matched MuJoCo comparisons (2026-12-29) | `generaldextrack/2026-12-29-exp-2/` |
| GeneralDexTrack | Exp-1 through Exp-1.3, all 93 runs, 27 Soup3 pairs and 179 matched comparisons with policy scans and contact forces (2026-12-30) | `generaldextrack/2026-12-27-exp-1/` |
| Online object pose | Articulated laptop, 8 RBO sequences: base, lid and camera tracked online vs motion capture (2026-12-28) | `online-pose/2026-12-28-articulated-laptop/` |
