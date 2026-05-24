# Design System — AC Service Booking

## Colors

| Token | Value | Usage |
|---|---|---|
| `--color-primary` | `#1565C0` | Buttons, step badges, links |
| `--color-primary-hover` | `#0D47A1` | Button hover |
| `--color-primary-light` | `#E3F2FD` | Input backgrounds, highlights |
| `--color-secondary` | `#00BCD4` | Gradient accent |
| `--color-accent` | `#FF6B35` | Confirm CTA |
| `--color-accent-hover` | `#E55A26` | CTA hover |
| `--color-success` | `#43A047` | Install badge, success state |
| `--color-warning` | `#FB8C00` | Repair badge |
| `--color-error` | `#E53935` | Validation errors |
| `--color-bg` | `#F0F4F8` | Page background |
| `--color-surface` | `#FFFFFF` | Card surfaces |
| `--color-border` | `#E0E6ED` | Borders, dividers |
| `--color-text-primary` | `#1A2332` | Headlines, values |
| `--color-text-secondary` | `#546E7A` | Labels, descriptions |
| `--color-text-muted` | `#90A4AE` | Placeholder, hints |

### Service-type Colors
| Service | Color |
|---|---|
| ล้างแอร์ | `#1E88E5` (Blue) |
| ซ่อมแอร์ | `#FB8C00` (Orange) |
| ติดตั้งแอร์ | `#43A047` (Green) |

## Typography

- **Font family**: `Sarabun` (Google Fonts) — excellent Thai language support
- **Scale**:

| Name | Size | Weight | Usage |
|---|---|---|---|
| `2xl` | 28px | 700 | Page titles |
| `xl` | 22px | 700 | Card headings |
| `lg` | 18px | 600 | Section headings |
| `md` | 16px | 600 | Sub-headings |
| `base` | 15px | 400 | Body text |
| `sm` | 13px | 400/600 | Labels, table text |
| `xs` | 12px | 400 | Captions, hints |

## Spacing

`4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48`

## Border Radius

| Token | Value | Usage |
|---|---|---|
| `sm` | 6px | Inputs, table cells |
| `md` | 10px | Badges, distance cards |
| `lg` | 14px | Cards |
| `xl` | 20px | Modals |
| `pill` | 999px | Chips, badges |

## Shadows

| Token | Value | Usage |
|---|---|---|
| `sm` | `0 1px 3px rgba(0,0,0,.08)` | Hover states |
| `md` | `0 4px 12px rgba(0,0,0,.08)` | Cards |
| `lg` | `0 8px 24px rgba(0,0,0,.10)` | Modal, summary panel |

## Components

### Buttons
- `.btn-primary` — Blue fill, primary actions
- `.btn-confirm` — Orange gradient, order confirmation CTA
- `.btn-outline` — Blue outline, secondary actions
- `.btn-success` — Green fill, download action

### Badges
- `.badge-blue` — ล้างแอร์
- `.badge-orange` — ซ่อมแอร์
- `.badge-green` — ติดตั้งแอร์

### Form Inputs
- 1.5px border, `--color-border`
- Focus: `--color-primary` border + soft ring
- Error: `--color-error` border + soft ring

### Cards
- White background, `--radius-lg`, `--shadow-md`
- Card header: `--color-bg` background with bottom border
- Step badge: 28px circle, `--color-primary`

### Distance Options
- 3-column grid of clickable tiles
- Selected state: filled with `--color-primary`

## Layout

- Max width: 1200px, centered
- Two-column: `1fr 340px` (form + sticky summary)
- Gap: 24px
- Responsive breakpoints: 900px (single column), 640px (compact)
