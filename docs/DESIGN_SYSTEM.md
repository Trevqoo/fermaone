# FermaOne — Design System Specification

## 1. Visual Identity & Color Palette
Contemporary agricultural SaaS — warm, calm, crisp, high contrast (WCAG AA), zero flashy AI gradients.

| Token | Hex | Usage |
|---|---|---|
| `--bg-canvas` | `#F8F7F2` | Warm cream main background |
| `--bg-surface` | `#FFFFFF` | Elevated cards, dialogs, tables |
| `--bg-sand` | `#E7DDC8` | Subtle secondary surfaces, warm callouts |
| `--brand-forest` | `#174B3A` | Deep forest green sidebar, primary headings, high-contrast badges |
| `--brand-primary` | `#28785A` | Primary actions, active links, verified state |
| `--brand-sage` | `#8FAF96` | Gentle accents, progress tracks, soft borders |
| `--text-primary` | `#26332E` | Neutral charcoal body text (`> 11:1` contrast on `#F8F7F2`) |
| `--text-muted` | `#54645D` | Secondary labels & timestamps (`> 5.4:1` contrast) |
| `--status-warning` | `#D9A441` | Warnings, due soon, low stock (paired with `#5C4009` text on `#FEF7E6` bg) |
| `--status-danger` | `#C45D54` | Overdue, mortality, isolation alert, blocked |

Dark mode swaps surfaces to deep slate-pine (`#111916`, `#182420`, `#20302A`) with crisp `#EFF4F1` text while maintaining brand green recognition and WCAG AA contrast.

## 2. Typography & Spacing
- **Font:** `Inter` (loaded via `next/font/google` with system fallback), tabular numbers (`font-variant-numeric: tabular-nums`) on all animal counts, stock quantities, and money figures.
- **Border Radius:** Cards `14px`, Inputs/Buttons `10px`, Badges/Pills `9999px`.
- **Touch Targets:** Minimum `44px × 44px` on all interactive mobile controls, buttons, and tabs.
- **Motion:** Subtle `150ms` CSS transitions; honors `prefers-reduced-motion: reduce`.

## 3. Custom SVG Assets
- **Editable FermaOne Logo (`public/brand/fermaone-logo.svg` & `fermaone-icon.svg`):** Modern geometric `F` monogram integrated with a sprouting agricultural leaf inside a rounded forest-green badge, legible at `24px` mobile app icon size.
- **Custom Livestock Universe SVGs (`src/components/icons/SpeciesIcon.tsx`):** Purpose-drawn vector icons for Pigs, Poultry, Cattle, Sheep, Goats, Fish, and Custom Species — never relying on color alone (always accompanied by written status labels).
