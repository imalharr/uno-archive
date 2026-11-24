# Design Reference

`uno-table-mockup.html` is the locked visual reference for UNO Archive's game table (used from Phase 3 onward; not shipped in the production bundle).

## What it shows

A dim dungeon-library scene rendered as an SVG table: an old wood tabletop over the library backdrop (`backdrop-library.webp`), warm candlelight, a hanging wooden room-name plaque, players seated along a curve around the table, a faint dashed direction arrow arcing over the seated players (never in the centre), and UNO cards with a kraft-paper texture multiplied over them.

## Parts to reuse in Phase 3+

- **Card faces (`card`)**: white border, slanted white oval, bold centre numeral/symbol, top-left and 180-degree rotated bottom-right corner indices, with the kraft-paper texture (`tex` / `#pp`) multiplied on top. Flip and No Mercy palettes will extend this template.
- **Card backs (`back`)**: scaled, rotated card-back geometry for draw piles and opponent fans.
- **Seats (`seat`)**: curved player seating around the table with initials/nameplate, card count, and status tag.
- **Candles (`candle`)**: warm ambient candlelight accents on the table.
- **Plaque**: hanging wooden room-name plaque at the top of the table.
- **Direction arrow**: faint dashed arc over the opponents showing clockwise/counter-clockwise play.
- **Filters and patterns (`#pp`, `#wd`, vignette)**: SVG `<pattern>` definitions for paper (`paper.webp`) and wood (`wood.webp`), plus the table vignette. Use `backdrop-library.webp` only (no bookshelf backdrop and no backdrop toggle).
