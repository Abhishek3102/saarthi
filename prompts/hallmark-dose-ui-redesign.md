# Hallmark `Dose` UI Redesign & Polish

## Goal

Redesign Saarthi’s frontend UI across all routes and shared components using the Hallmark **`Dose`** theme (`modern-minimal`, `app screen` scope), resolving current visual, token, contrast, typography, and accessibility issues while preserving 100% of existing API wiring, routes, form fields, handlers, and product/privacy boundaries from `AGENTS.md`.

## Why `Dose`

- **Domain & voice fit**: `Dose` is designed for family health, care, routines, and calm trust (*"trustworthy because it is exact and unhurried, and it lives in a kitchen, not a clinic. It is not a clinical blue portal, not a wellness pastel and not an alarm"*), aligning directly with Saarthi’s *"No Family Fights Alone"* companion ethos.
- **System**:
  - **Paper & surfaces**: Warm morning paper (`oklch(97.6% 0.011 88)`), subtle green-tinted secondary surfaces, `1px` `--color-rule` hairlines, `14px` card radius, `10px` input/control radius, `999px` pill tags.
  - **Ink & accent**: Green-black ink (`oklch(21% 0.025 170)`), muted slate-sage (`oklch(49% 0.024 165)`), one primary pharmacy green (`oklch(50% 0.13 160)`) + mint (`oklch(88% 0.08 160)`), with `--color-ink` dark bands for high-emphasis contrast and a controlled semantic `--color-danger` token reserved strictly for real destructive/error states (never decorative gradients).
  - **Typography**: `Schibsted Grotesk` (700) for display headings, `Instrument Sans` (400, 500, 600) for body and sentence-case labels, and `DM Mono` (400, 500, `tabular-nums`) for rupee figures (`inr()`), discharge clocks, EMI schedules, and case/document identifiers.

## Scope

1. **Design tokens, base CSS, and typography (`app/`)**
   - Create `app/tokens.css` and `app/base.css` with the Hallmark stamp (`shape: app screen · theme: Dose · deal: manual · v2.0.0`), `:root` semantic tokens, `overflow-x: clip` on `html, body`, instant `:focus-visible` outlines, and `prefers-reduced-motion: reduce` fallbacks.
   - Update `app/globals.css` to import `tokens.css` and `base.css` and map Tailwind `@theme inline` tokens cleanly; remove the mismatched `@media (prefers-color-scheme: dark)` / `.dark` overrides that conflict with hardcoded light surfaces.
   - Update `app/layout.tsx` to load `Schibsted Grotesk`, `Instrument Sans`, and `DM Mono` via `next/font/google`, apply font CSS variables, and set `viewport.colorScheme` to `'light'` with matching theme color.

2. **Shared shell & UI primitives (`components/`)**
   - `components/ui/button.tsx`: Replace `transition-all` and `outline-none` with `transition-[transform,background-color,border-color,box-shadow]` and `:focus-visible` ring using `--color-focus`, tactile 40–44px app-density sizing, and Dose surface/accent tokens.
   - `components/app-shell.tsx`: Replace `bg-slate-50`, `bg-indigo-700`, `bg-indigo-50` with semantic Dose tokens; keep all `NAV` links, `ProfileGate`, `SaathiDrawer`, and `logout()` wiring intact; ensure responsive mobile nav wraps/scrolls cleanly without horizontal overflow.
   - `components/profile-gate.tsx`: Replace `from-indigo-50 to-white`, `uppercase tracking-wide` eyebrow, `outline-none`, and `slate-*` classes with Dose surface tokens, sentence-case heading, and accessible form inputs.
   - `components/rejection-shield.tsx` and `components/saathi-drawer.tsx`: Align drawer, chat bubbles, badges, inputs, and buttons to Dose tokens, tabular numerals, and `:focus-visible` states.

3. **Auth routes (`app/(auth)/`)**
   - `app/(auth)/login/page.tsx` and `app/(auth)/register/page.tsx`: Replace the `from-indigo-950 via-indigo-900 to-slate-900` gradient backdrop with Dose warm morning paper, framed card stock, sentence-case demo persona selector (removing `uppercase tracking-wide` and glued `→` arrows), and accessible `:focus-visible` inputs.

4. **Main app routes (`app/(app)/`)**
   - `app/(app)/page.tsx`: Replace `emerald/amber/rose` entry cards, `from-rose-600 to-rose-800` / `from-slate-800 to-slate-950` / `from-indigo-700 to-indigo-900` gradient blocks, `uppercase tracking-wide` stage labels, and glued `→` arrows with Dose semantic surfaces, `--color-ink` band for the Saarthi promise, clean stage progress bars, and `tabular-nums` figures.
   - `app/(app)/sos/page.tsx`, `app/(app)/radar/page.tsx`, `app/(app)/vault/page.tsx`, `app/(app)/privacy/page.tsx`: Unify card/panel hierarchy, tabular numerals for all currency/EMI/rate figures, accessible form controls, and consistent loading/empty/error states. Preserve exact `/api/privacy/wipe` wording and DPDP/consent disclaimers.

5. **Case journey routes (`app/(app)/case/[id]/`)**
   - `app/(app)/case/[id]/layout.tsx`: Replace the `from-indigo-700 to-indigo-900` header gradient and `uppercase tracking-wide` label with a Dose ink/paper case header and clean tab navigation.
   - `upload/page.tsx`, `estimate/page.tsx`, `hospital/page.tsx`, `audit/page.tsx`, `cover/page.tsx`: Replace hardcoded `indigo-*`/`slate-*`/gradient classes, tracked-caps labels, and glued arrows with Dose tokens, `DM Mono` `tabular-nums` for rupee amounts and discharge clocks, and consistent button/input styling.

## Acceptance criteria

- Zero hardcoded `bg-indigo-*`, `from-indigo-*`, `from-rose-*`, `bg-gradient-*`, `transition-all`, `outline-none`, or `uppercase tracking-*` UI anti-patterns remain in `app/` and `components/`.
- Every color and font flows through `:root` tokens in `app/tokens.css` and `app/globals.css`.
- All interactive elements have `:focus-visible` indicators, `prefers-reduced-motion: reduce` is respected, and `html, body` use `overflow-x: clip`.
- All currency values, percentages, and timers use `tabular-nums` (`DM Mono` / `.fig`).
- Every existing route, `apiFetch` call, form field `id`/`name`/`htmlFor`, `useAuth` flow, and disclaimer/consent text remains intact and functional.
- `pnpm exec tsc --noEmit` and `pnpm run build` pass with zero errors after the final edit.

## Checks

- Run `pnpm exec tsc --noEmit` and `pnpm run build` in the workspace.
- Run a recursive static scan across `app/` and `components/` for remaining anti-patterns (`bg-gradient`, `transition-all`, `outline-none`, `uppercase`, `tracking-`, `indigo-`, glued `→`).
- Clearly report that browser visual/interactive verification was not run unless a dev server + browser check is executed.

## Approval gate

Do not modify application code until the user approves this prompt.
