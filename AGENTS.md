# Working on Fillmark

Read `docs/SPEC.md` before your first change. It has the product, the contract, folder
ownership, string namespaces, commit style and how to request contract changes. Design rules
are in `docs/BRAND.md`.

Non-negotiables:

- Hostinger plain Node: no Edge runtime, no Vercel-only features, no background workers;
  every request well under 120 s.
- Never edit contract files in a feature branch (`lib/types.ts`, `lib/solver-contract.json`,
  `lib/validate.ts`, `lib/rules/registry.ts`, the init migration). Write a change request in
  your report.
- Stay in your folders (SPEC §6) and your message namespaces (SPEC §7).
- Every user-facing string goes in `messages/en.json`. People appear by name; nobody is an
  "admin".
- Use `components/ui` and design tokens; dates are `YYYY-MM-DD` strings in UTC (`lib/dates.ts`).
- Build against demo mode first: `/t/demo` works without a database.
- Before pushing: `pnpm check && pnpm build`. Commits: `feat(<area>): …`.
