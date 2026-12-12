# NEXUS — Master Design & Layout System

A comprehensive UI/UX specification for building unified chat, video conferencing, and collaborative workspace applications. Use this document as the single source of truth across design, frontend development, and AI-assisted code generation.

---

## 1. Color System & Elevation Tokens

The interface relies on a **layered dark-mode architecture** rather than heavy drop shadows. Elevation is communicated by stepping up background luminance across structural panes.

| Token Name | Hex / Value | Usage |
| :--- | :--- | :--- |
| `--bg-app-shell` | `#121316` | Outermost window frame, global icon rail |
| `--bg-sidebar` | `#181A1F` | Secondary navigation drawer, channel & contact lists |
| `--bg-canvas` | `#1E2026` | Primary workspace, video grid background, chat feed |
| `--bg-surface-elevated` | `#272A32` | Chat bubbles, floating control dock, cards, inputs |
| `--bg-surface-hover` | `#31353F` | Interactive hover states, active list items |
| `--border-subtle` | `rgba(255, 255, 255, 0.08)` | `1px` structural dividers between panes and cards |
| `--border-active` | `#6366F1` | Active speaker ring, focused inputs, selected tabs |
| `--accent-primary` | `#6366F1` | Primary brand actions, active indicators, AI highlights |
| `--accent-ai-gradient` | `linear-gradient(135deg, #6366F1, #A855F7)` | AI Summary badges, AI Assistant triggers, smart tags |
| `--status-live` | `#EF4444` | "LIVE" call pills, recording dots, end-call button |
| `--status-online` | `#22C55E` | Active user presence dots, healthy device status |
| `--text-primary` | `#F3F4F6` | Headings, active speaker names, primary message text |
| `--text-secondary` | `#9CA3AF` | Timestamps, secondary labels, inactive tab text |
| `--text-muted` | `#6B7280` | Placeholders, disabled icons, subtle metadata |

---

## 2. Typography & Hierarchy

Use a clean geometric sans-serif (**Inter** or **Plus Jakarta Sans**) paired with a monospace font (**JetBrains Mono**) for code snippets, call timers, and technical data.

* **App / Room Title:** `16px` (`1rem`), SemiBold (`600`), letter-spacing `-0.01em`
* **Section Headers:** `12px` (`0.75rem`), SemiBold (`600`), uppercase or title-case, `--text-secondary`
* **Body / Chat Messages:** `14px` (`0.875rem`), Regular (`400`), line-height `1.5`, `--text-primary`
* **UI Controls & Nav Items:** `13px` (`0.8125rem`), Medium (`500`)
* **Metadata / Timestamps / Badges:** `11px` (`0.6875rem`), Medium (`500`), `--text-secondary`
* **Timers & Counters (e.g., `01:24`):** `13px`, Monospace, `font-variant-numeric: tabular-nums` (prevents layout jitter as seconds tick)

---

## 3. Master Structural Grid (Desktop Shell)

Every desktop screen follows a strict **4-Zone Fixed Viewport Layout** (`100vw` × `100vh`, `overflow: hidden`) so the app never scrolls as a whole—only internal panes scroll independently.

```text
+-------+-----------------+-----------------------------------+--------------------+
| Rail  | Context Sidebar |           Main Canvas             | Contextual Drawer  |
| 64px  |     240px       |         1fr (Flexible)            |       320px        |
| Fixed |   Collapsible   |        Min-width: 480px           |    Collapsible     |
+-------+-----------------+-----------------------------------+--------------------+
```

### Zone Specifications
1. **Zone 1 — Global Navigation Rail (`64px` fixed):**
   * Houses the app logo at the top, 5–6 core module icons in the center (Home, DMs, Channels, Video, Calendar, AI), and user avatar + Settings pinned to the bottom.
   * Active icon gets a `36px × 36px` rounded container (`--bg-surface-elevated`) with a `2px` left pill indicator (`--accent-primary`).
2. **Zone 2 — Context Sidebar (`240px` fixed, collapsible):**
   * Displays sub-navigation relevant to the active module (channel list, direct contacts, or settings categories).
   * Top header height is locked at `56px` with a `1px solid var(--border-subtle)` bottom border.
3. **Zone 3 — Main Workspace Canvas (`1fr` fluid):**
   * **Top Header (`56px` height):** Displays room/channel name, live metadata, and primary view actions (e.g., AI Summary toggle).
   * **Content Body:** Houses the primary activity (Video Grid, Chat Stream, Calendar Grid, or Kanban Board).
   * **Floating Action Dock (Video/Canvas views):** Centered `24px` from the bottom edge, floating above content with `backdrop-filter: blur(12px)`.
4. **Zone 4 — Contextual Workspace Drawer (`320px` fixed, toggleable):**
   * Keeps secondary collaboration tools accessible without leaving the main view.
   * Uses a horizontal sub-tab bar (`Chat` | `Notes` | `Files` | `Tasks`) at the top (`56px` height) and a sticky input box at the bottom.

---

## 4. Spacing, Radius & Border Rules

Consistent geometry keeps dense multi-pane screens looking structured rather than cluttered.

* **Base Spacing Unit:** `4px` (`0.25rem`). All margins, paddings, and gaps must be multiples of `4` (`8px`, `12px`, `16px`, `20px`, `24px`).
* **Pane Padding:** `16px` standard internal padding for sidebars and drawers; `20px–24px` for the main workspace canvas.
* **Grid & Card Gaps:** `12px` between video tiles; `16px` between dashboard cards; `8px` between list items.
* **Border Radius Scale:**
  * **Outer Window / Modals:** `16px`
  * **Video Tiles / Content Cards:** `12px`
  * **Floating Control Dock:** `14px`
  * **Buttons / Inputs / Active Nav Items:** `8px`
  * **Status Badges / Tags / Pills:** `9999px` (full pill)
* **Dividers:** Always use `1px solid var(--border-subtle)`. Never use heavy `2px` solid lines or pure black borders.

---

## 5. Component & Interaction Rules

### Video Grid & Participant Tiles
* **Aspect Ratio:** Lock participant tiles to `16:9` (or `4:3` on compact viewports) with `object-fit: cover`.
* **Active Speaker State:** Apply a `2px solid var(--border-active)` outline and a subtle outer glow (`0 0 16px rgba(99, 102, 241, 0.25)`) to the tile of whoever is currently speaking.
* **Nameplate Pill:** Position at bottom-left (`8px` inset) with `rgba(18, 19, 22, 0.75)` background and `backdrop-filter: blur(8px)`. Include a live audio waveform icon when unmuted.

### Chat & Threading
* **Message Grouping:** Consecutive messages from the same user within 3 minutes collapse the avatar and header, leaving a `4px` vertical gap. New speaker blocks get a `16px` top margin.
* **Rich Attachments:** File cards, code blocks, and voice notes render inside `--bg-surface-elevated` containers (`max-width: 420px`) with `1px solid var(--border-subtle)` and clear file-type iconography.
* **Thread Split:** Clicking "Reply in thread" opens Zone 4 (Contextual Drawer) rather than navigating away from the main channel.

### AI & Smart Features
* **Visual Distinction:** Any AI-generated element (summaries, action items, smart reply suggestions) must carry a subtle purple/indigo accent border (`rgba(168, 85, 247, 0.3)`) or a sparkle icon so users can immediately distinguish AI synthesis from human messages.

---

## 6. Responsive Breakpoints (Desktop to Mobile)

* **Desktop Large (`≥ 1280px`):** Full 4-zone layout visible simultaneously.
* **Laptop / Tablet Landscape (`768px – 1279px`):** Zone 4 (Contextual Drawer) collapses into a slide-over overlay triggered by header icons; Zone 2 (Context Sidebar) remains visible or collapsible.
* **Mobile (`< 768px`):**
  * Zones 1 & 2 merge into a **Bottom Navigation Bar** (`56px` height, 4–5 primary tabs).
  * Video calls switch to a **2-tile vertical split** (Speaker + Self/Screen) with a horizontal swipeable carousel for additional participants.
  * Contextual Drawer becomes a swipe-up **Bottom Sheet** (`60vh` / `90vh` snap points).

---

## 7. Developer Pre-Flight Checklist

Verify these 5 rules on every new page or module before shipping:

- [ ] **Background Hierarchy:** Main canvas uses `#1E2026`, sidebar uses `#181A1F`, and every card/input uses `#272A32`.
- [ ] **Header Alignment:** Top bars across all columns align cleanly at `56px` height.
- [ ] **No Orphan Scrollbars:** Outer app shell stays locked to `100vh` with independent internal scrolling in feeds and lists.
- [ ] **Interactive States:** Every clickable row, button, and icon includes a `--bg-surface-hover` state with a `150ms ease` transition.
- [ ] **Contrast Check:** Primary labels use `#F3F4F6` and secondary metadata uses `#9CA3AF` for WCAG AA readability.