# Unity UI / UX design system

## Product character
- Quiet Luxury × Modern Community × Intelligent Operations.
- Unity is an ordinary cafe / hobby / community experience. Avoid dating-app, sales-funnel, gamified-dashboard, or generic SaaS-admin visual language.
- The interface should feel calm, considered, trustworthy, and immediately understandable rather than decorative.

## Visual language for the web console
- Core palette: deep forest `#24382F`, warm ivory `#F5F2EA`, off-white surface `#FFFDF8`, muted sage `#879B87`, champagne `#C8B991`, restrained terracotta `#A96D53`, charcoal `#292D28`.
- Use contrast, whitespace, thin dividers, restrained radii, and typography to establish hierarchy. Avoid excessive cards, gradients, neon, dashboard chrome, and decorative icon noise.
- Desktop: persistent grouped sidebar, contextual page heading, status / safety controls, focused content canvas.
- iPhone: compact horizontal navigation, visible page title, full-width controls, no horizontal page overflow, no dense multi-column metrics.
- Keep interactive targets at least 44px, preserve visible focus, reduced-motion preferences, semantic headings, and explicit text labels for status.

## Information architecture
- Overview: overall status → measured values and denominators → next action → supporting detail.
- Operations: tasks, agents, approvals.
- Records: activity history, integrations, audit trail, settings.
- A count or warning should lead to the screen where it can be resolved. Do not imply that a click performed a real operation before its response confirms success.
- Preserve the distinction between measured facts, fixed rules, and unverified AI suggestions. Null means unknown, never zero.

## Discord-native experience
- Discord UI must use supported native message components / Components V2 only. Custom CSS and arbitrary fonts are not available inside native Discord messages. Use the supported Container accent color sparingly for Unity forest green (`#24382F`) and a native separator before action rows.
- Prefer concise sections, clear headings, separators, one obvious primary action, and a return path. Avoid overloading action rows or requiring command memorization.
- Keep participant-facing guidance welcoming and low-pressure: first-time and solo participants are welcome; self-introduction is optional; official signup remains on the official event page.
- Keep operator-only actions behind existing guild/application and permission checks.

## Validation
- Inspect at 390px and 1280px; include iPhone Safari behavior where available.
- Check keyboard focus, reduced motion, long Japanese text, loading / error / empty / stopped states, and no horizontal overflow.
- If only mocked data or source-level checks are available, state that limitation. Do not claim live authenticated UI or full accessibility verification without evidence.


## Action-first operator workflow
- Keep key work visible above the fold: unresolved counts, due / overdue work, human-review queue, and the next useful navigation.
- Use direct shortcuts to navigate; do not convert summary metrics or remote content into execution.
- Search task titles / IDs and filter by explicit status. Preserve the newest-50 cap and clearly state when more matches exist.
- Empty, unknown, failed, stopped, and pending states must remain distinguishable.
