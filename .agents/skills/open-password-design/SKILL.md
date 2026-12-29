---
name: open-password-design
description: Apply the existing Open Password website design to this project's web, desktop, mobile and extension interfaces, including typography, color, layout and motion. Use the actual apps/web sources instead of generic Apple styling.
---

# Open Password design

Use the website as the visual reference. Preserve the user's requested mobile layout and native behavior; adapt the visual language to each surface.

## Source of truth

Paths below are relative to the repository root (three directories above this skill folder). Read relevant sources before substantial changes:

- `apps/web/src/styles/globals.css`: colors and typography.
- `apps/web/src/components/Motion.tsx`: EASE, Reveal, Lines, Rule, Sq and hover treatments.
- `apps/web/src/components/Hero.tsx`: display hierarchy and illustration.
- `apps/web/src/components/PageParts.tsx`: spacing and layout variants.
- `apps/web/src/components/Halftone.tsx`: dotted artwork.
- `apps/web/src/pages/_document.tsx`: actual font loading.

## Color

Use semantic roles with the website's OKLCH values:

| Role | OKLCH |
| --- | --- |
| paper | 90.5% 0.004 286 |
| paper-2 | 84% 0.006 286 |
| paper-3 | 80.5% 0.007 286 |
| card | 98.5% 0.003 286 |
| dot | 62% 0.01 286 |
| ink | 15% 0.01 286 |
| muted | 38% 0.01 286 |
| accent | 41% 0.27 286 |
| accent-hi | 60% 0.25 288 |
| accent-ink | 99% 0.006 295 |
| accent-muted | 86% 0.07 292 |

Paper is the default canvas; card is a functional surface; ink anchors the text. Accent marks primary actions and active navigation. Dark sections deliberately invert ink/paper. Preserve contrast when adapting an existing dark theme. Danger and success colors convey status only.

## Typography and composition

Body is Instrument Sans; display is Bricolage Grotesque in medium weight; technical values use JetBrains Mono. Use available local/system fallbacks; desktop must work offline without font downloads.

Website body baseline is 17px/1.55; compact product surfaces can use 13–15px. Display tracking is about -0.035em (hero -0.055em), with compact leading and deliberate line breaks. Scale headings to the surface.

Use generous spacing, editorial hierarchy, concise labels, flat tonal surfaces and one dominant action. The website container is max 1440px with 16/24/64px responsive padding; adapt these proportions to smaller surfaces.

For desktop and mobile product surfaces, the user prefers fully rounded controls: pill buttons, fields, chips and navigation; circular icon actions and toggles; generous 24–28px corners for cards and multiline areas. Keep the outer native window and tray shell square (no outer radius or inset frame); this does not affect rounded controls inside. Keep the website palette and typography. This product preference overrides the website's square Sq controls. Use the actual brand assets rendered by scripts/gen-logo.mjs (the bare mark on the website and inside every app; the white ring only for the extension's icon and the website favicon, and the white tile only for the desktop and mobile app icons) rather than a hand-drawn replacement; preserve its aspect ratio and native artwork. Halftone art is optional context, never noise behind controls. Internal separators are useful; frameless tray windows should have no visible outer outline or duplicate native/webview borders. Use a clean clipped silhouette.

## Motion

Website easing: cubic-bezier(0.23, 1, 0.32, 1).

Source reveals fade and rise 14–18px over 700ms; headline lines use 850ms; rules use 900ms; hover arrows nudge 4px over 220ms. Adapt tray openings to 180–260ms with 8–12px travel and only a small scale change. Replay on every native open event, including the same mounted view; do not remount the unlocked vault to animate it.

Animate opacity/transform, retain immediate input, cancel obsolete animations and respect prefers-reduced-motion. Keep the final state visible with motion disabled. Avoid ornamental bounce and long staged delays in utility surfaces.

## Review

Check keyboard focus, contrast, long titles, small viewports and locked/empty/search states. Verify native framing and webview clipping do not form a second outline. Distinguish build/type checks from actual visual inspection in the report.
