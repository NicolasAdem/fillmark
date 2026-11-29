# Fillmark design system

**Feel:** calm, premium, warm. Linear meets a beautifully made paper planner. Off-white
canvas, ink text, one confident accent (deep indigo-violet), generous whitespace.

Tokens live in `app/globals.css` (Tailwind v4: the CSS file _is_ the Tailwind config).
Components live in `components/ui`. Token names follow shadcn/ui, so `npx shadcn add <x>`
picks up the brand automatically.

## Colour

Use tokens, never hex, in components. Light and dark are both first-class; every token has
a dark value under `.dark` (toggled by next-themes, defaulting to the system setting).

| Token (Tailwind)                                   | Role                                                                   |
| -------------------------------------------------- | ---------------------------------------------------------------------- |
| `bg-background`                                    | Warm off-white canvas (`oklch(0.985 0.004 85)`); dark: deep ink-violet |
| `text-foreground`                                  | Ink                                                                    |
| `text-muted-foreground`                            | Secondary text                                                         |
| `text-subtle-foreground`                           | Tertiary text, placeholders                                            |
| `bg-card`, `bg-popover`                            | Raised paper                                                           |
| `bg-muted`, `bg-secondary`, `bg-accent`            | Quiet surfaces and hovers (not a second brand colour)                  |
| `border`, `border-hairline`                        | Borders; hairline for planner rules and grid lines                     |
| `bg-primary` / `text-primary-foreground`           | **The** accent: deep indigo-violet (`oklch(0.46 0.2 285)`)             |
| `bg-primary-soft` / `text-primary-soft-foreground` | Tinted accent surfaces (selected, icons)                               |
| `ring`                                             | Focus rings                                                            |
| `destructive`, `success`, `warning`                | Feedback only                                                          |

One accent. If a screen has two primary buttons, one of them isn't.

## Availability states

Every state has a colour **and** a non-colour cue, so it reads in greyscale and for
colour-blind people. Use `StateSwatch`, `StateIcon` and `STATE_CLASSES` from
`components/ui/availability-state.tsx`; never restyle states locally.

| State              | Stored               | Look                          | Tokens                                      |
| ------------------ | -------------------- | ----------------------------- | ------------------------------------------- |
| Available          | not stored (default) | blank cell, hairline border   | `bg-card border`                            |
| Prefer to work     | `PW`                 | soft green + **check**        | `state-pw`, `state-pw-soft`, `state-pw-ink` |
| Prefer not to work | `PN`                 | amber + **diagonal hatching** | `bg-hatch` utility, `state-pn-*`            |
| Unavailable        | `U`                  | muted red, solid + **x**      | `state-u`, `state-u-ink`                    |

`state-u` is `oklch(0.55 0.12 22)` in both themes so the white x and any white text on it
reach 5.1:1 (WCAG AA); `lib/brand.test.ts` checks it against `app/globals.css`.

## People

Eight colour-blind-safe colours (Paul Tol's "muted" scheme). Stored in `members.color`.
Values and text colours are in `lib/brand.ts` (`PERSON_PALETTE`); contrast of initials on
each fill is unit-tested to WCAG AA.

| Key      | Fill      | Initials |
| -------- | --------- | -------- |
| `indigo` | `#332288` | white    |
| `sky`    | `#88CCEE` | ink      |
| `teal`   | `#44AA99` | ink      |
| `forest` | `#117733` | white    |
| `olive`  | `#999933` | ink      |
| `sand`   | `#DDCC77` | ink      |
| `rose`   | `#CC6677` | ink      |
| `wine`   | `#882255` | white    |

People are always shown with initials (`Avatar`), never colour alone. Use
`teamInitials(names)` so "Ben" and "Bea" become "Ben"/"Bea" instead of "B"/"B". New members
get `nextPersonColor(used)`. Tailwind: `bg-person-<key>`.

People appear by name. Nobody is ever labelled "admin", "owner" or "manager".

## Type

Geist Sans (UI) and Geist Mono (codes, numbers in tables), self-hosted as Latin subsets in
`app/_fonts` (from the `geist` package; `app/fonts.ts` has the command), no network at
build. Only Sans is preloaded; the landing page sticks to Sans (`.tabular` for figures). Tight tracking on headings (`tracking-tight`), `text-balance`
on titles, `text-pretty` on paragraphs, `.tabular` for numbers that line up.

| Use           | Class                                                                 |
| ------------- | --------------------------------------------------------------------- |
| Page title    | `text-2xl sm:text-[28px] font-semibold tracking-tight` (`PageHeader`) |
| Section title | `text-lg font-semibold tracking-tight`                                |
| Body          | `text-sm` / `text-base`                                               |
| Meta          | `text-xs text-muted-foreground`                                       |

## Shape, depth, space

- Radius **10 px** (`rounded-lg`). Cards and sheets `rounded-xl`/`rounded-2xl`; chips and
  avatars fully round; day cells `rounded-[5px]`.
- Shadows are soft and low (`shadow-xs` on cards, `shadow-lg` on dialogs). Borders do most
  of the work.
- Generous whitespace: page gutters `px-4 sm:px-6`, max width `max-w-6xl`, sections `gap-6+`.
- `bg-planner` utility: faint dot grid for empty states and canvases.

## Motion

- 100–200 ms, ease-out (`--ease-out: cubic-bezier(0.22, 1, 0.36, 1)`; it's Tailwind's
  default transition timing).
- Pressed buttons scale to **0.97** (`press` utility, built into `Button`).
- Framer Motion via `motion/react`; `MotionConfig reducedMotion="user"` is global.
- `prefers-reduced-motion` collapses all CSS animations and transitions.
- Confetti (canvas-confetti) only for the "everyone approved" moment, and not under reduced
  motion.

## Components (`components/ui`)

| Component                                                        | Notes                                                                                                                                                         |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button`                                                         | Variants `primary`, `secondary`, `outline`, `ghost`, `soft`, `destructive`, `link`; sizes `sm`, `md`, `lg`, `icon`, `icon-sm`; `loading`; `asChild` for links |
| `Card` (+ `Header`, `Title`, `Description`, `Content`, `Footer`) | `interactive` adds hover lift                                                                                                                                 |
| `Avatar`, `AvatarStack`                                          | Initials chip in person colour; `done` shows the homework tick                                                                                                |
| `Chip`                                                           | Variants `neutral`, `outline`, `primary`, `success`, `warning`, `danger`; optional `icon`                                                                     |
| `StateSwatch`, `StateIcon`, `STATE_CLASSES`                      | The four availability states                                                                                                                                  |
| `Toaster`, `toast`, `useUndoToast()`                             | Sonner; undo pattern for optimistic edits. `Toaster` `id` (own lane) and `position` (`default`, `aboveDock`: clears a floating toolbar / phone dock)          |
| `Field`, `TextInput`, `SelectInput`, `InlineSelect`              | `components/ui/fields.tsx`; `Field` is a render prop that wires `id`, hint and error                                                                          |
| `NumberStepper`, `InlineNumber`                                  | Big +/- stepper (wizard); a number inside a sentence (rule cards)                                                                                             |
| `Dialog` (+ parts)                                               | Radix; desktop modal                                                                                                                                          |
| `BottomSheet` (+ parts)                                          | Vaul; phone pickers and quick actions                                                                                                                         |
| `Stepper`                                                        | Wizard progress; completed steps are clickable                                                                                                                |
| `Toggle`                                                         | Switch with optional label + description                                                                                                                      |
| `Skeleton`                                                       | Shimmer placeholder (static under reduced motion)                                                                                                             |
| `EmptyState`                                                     | Icon, title, one witty line, one action                                                                                                                       |
| `PageHeader`                                                     | Title, subtitle, actions                                                                                                                                      |
| `RuleIcon`                                                       | Icon for a rule template (`registry.icon`)                                                                                                                    |
| `Logo`, `LogoMark`                                               | The mark: a calendar cell, half filled                                                                                                                        |
| `ThemeToggle`                                                    | System → light → dark                                                                                                                                         |

## Voice

Fast, beautiful, witty, professional. Never childish, never sarcastic about people.

- Lead with the outcome: "Your shifts", not "Shift management".
- One idea per sentence. Short words. No exclamation marks in errors.
- Wit lives in empty states, confirmations and the occasional subtitle, never in buttons or
  errors that block someone.
- Speak to "you"; refer to others by name ("Ben requested changes"), never by role.
- Errors say what happened and what to do: "This invite is for anna@… Sign in with that
  address."
- Buttons are verbs: "Paint my year", "Approve", "Request changes", "Homework done".

Examples in `messages/en.json`: "Two minutes now saves a year of spreadsheet diplomacy.",
"Once everyone's done their homework, your shifts appear here. Until then, enjoy the quiet.",
"This page took a day off".

## Accessibility

- Contrast: text ≥ 4.5:1; state and person colours always paired with icon/pattern/initials.
- Focus: visible `outline-ring` on every interactive element (global `:focus-visible`).
- Touch targets ≥ 40 px (`size-10`), bottom tab bar on phones (64 px).
- Every icon-only button has an `aria-label` from messages.
- Respect reduced motion; never convey meaning through motion alone.
