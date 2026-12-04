# OliveTrack V2.1 — reference design and implementation log

## Contract approved by the user
The GO 1 reference is the accepted home proposal in the 9.9 discussion: warm off-white canvas, deep olive green stock hero, two financial cards, today's team and harvest in one white group with a progress line, one prominent "Nouvelle opération" action, quiet five-item bottom navigation, settings icon instead of permanent logout. Use 4/8/12/16/24/32 spacing, 44px touch targets, no gratuitous borders. Keep all data real, no visual-only sample amounts in production.

## Roadmap
- GO 1 (10.0–10.3): UI audit, shared design system, shell/navigation, dashboard.
- GO 2 (10.4–10.5): harvest / workers and payroll.
- GO 3 (10.6): cash / buyers / stock.
- GO 4 (10.7–10.8): reports, form controls, date controls, remove redundant legacy CSS.
- GO 5 (10.9): full audit and iPhone acceptance.

## 10.0 audit
V2 presentation uses styles.css (foundation), field-edition.css (former editorial style), module-specific CSS, mobile-overflow.css (iOS fixes), v2.css (progressive overrides). V2.1 replaces the home component and shell presentation, rather than overriding the former dashboard cards. Legacy modules remain in their current styles until their GO. The old home-dashboard import is removed; orphan file retained until GO 4 if required by tests. Auth and PDF print styles remain unchanged. No schema or permission change. All eight correction RPCs remain.

## 10.1–10.3
design-v21.css provides namespaced design tokens and the new shell/home components, isolated to screen media. Main and fixture import the same style. Home uses existing financeTotals, stock_summary and read-only daily APIs. Daily production = group sacks + individual sack quantities + extra; daily paid workers aren't sacks. Present denominator includes active workers and archived workers with a presence today. Net financial balances explicitly indicate net amounts; negative balances display credits/advances, details retain the existing accounting definitions. Daily actions navigate to today's date regardless of prior selected day; global navigation preserves the selected date. Settings retains logout and access to backups. Footer email removed. Stock and balance cards are direct actions. All campaign financial indicators remain in expandable details. No production data changes.
 
## Validation
Browser tests on 390×844 and 320×844, Chromium and WebKit, 90-worker fixture. Verify the actual daily numbers, financial totals, settings, navigation, absence of overlap, CTA visible, all old tests and PDFs. Inspect screenshots before promoting main. GO 1 requires user approval of actual iPhone appearance before GO 2. 

Additional acceptance: numerical model executed by unit tests; browser checks empty campaign and simulated stock-network error, with unknown values displayed as dashes rather than fake zeros. Fixed an unused icon import caught by TypeScript.

## GO 2 — 10.4–10.5
GO 1 approved by user on iPhone. Field: compact date outside dark daily hero, presence progress, understated tab navigation, grouped roster with explicit status chevron and 44px presence targets, day tools in a sheet, contextual group management, no decorative footer. Production retains all stock-reclassification and remuneration guards. Registry: single row action, real net balances (unknown on error), archive/delete in sheet, active/archived counts. Payroll: no automatically selected worker, dedicated worker detail with back action, visible actual date, accessible collective operation, grouped balances and history. Shared design tokens; print and backend untouched. Browser target: 5 complete roster rows at 390px, 4 at 320px; verify direct registry balance, selection and all existing payment/PDF tests. CSS cleanup planned GO 4.

GO 2 refinement: group creation is a contextual dialog, already recorded production cards show quantities and rates without permanent edit controls, and ungrouped individual production can be searched. Added browser coverage for secondary actions, selection mode, group creation cancellation, production editing disclosure, worker archival cancellation and return from individual payroll. SQL integration workflow also runs on the V2.1 branch.

GO 2 visual audit (first Chromium captures): roster density and collective-payment footer improved; individual long-name title reduced slightly, batch search widened, and status review now uses two explicit status cards and monetary impact rows rather than prose bullets. Destructive actions retain red confirmation styling. Fixed actual SQL branch trigger.

Final mobile review: 320px date uses short localized weekday/month without clipping; roster filter labels stay on one line and the production page avoids duplicated aggregate figures. The full browser test on commit e7e476d passed both engines and all five reports before this final visual polish.

## GO 3 — 10.6
Cash defaults to a banking-style dashboard: net cash flow, receipts and paid expenses including workers, three contextual operations, buyers, detailed metrics, chronological ledger. Sale valuations explicitly excluded from cash-flow signs. Transactions open a detail sheet before correction/reversal; original RPCs and idempotency preserved. Successful writes return to ledger. New-entry fields locked while retry pending. Stock uses shared hero, filtered movements and contextual detail/adjustment sheets. No schema or production-data changes. Browser tests expanded to detail, adjustment cancellation and cash overview; unit test verifies financial signs including reversals.

GO 3 refinement: stock tab hides unrelated daily metrics, keeps selected date for adjustment, delivery verification remains prominent without extra button row. Browser tests exercise receipt and expense confirmations and transaction correction/reversal cancellation. Tests use mocked RPCs; SQL workflow separately verifies actual persistence and guards.

First WebKit visual inspection: cash dashboard, delivery, transaction sheet and stock adjustment are legible and consistent with GO 1. Compacted buyer summary and removed the harvest date from the campaign stock screen; adjustment opens with today's date, editable inside its sheet. Corrected test expectation for the existing fr-MA thousands separator (dot).

Updated the legacy stock integration assertion to expect the current local date as the default adjustment date; the stock route remains within Récolte. Added focused 320px cash/stock and empty-cash browser coverage.

## GO 4 — 10.7–10.8
Reports redesigned as a grouped type list, compact period presets, bounded shared DateControl, explicit invalid-period validation, and focused ready state with print action and collapsed iPhone instructions. Preview width is measured from its actual container; print geometry remains A4, with its original data and pagination. Stale report is hidden as soon as kind or dates change. Standard date fields in finance, payroll, stock and corrections share a native input component; the harvest day navigator retains its specialized short/long date presentation. Application report controls moved out of report-print.css; obsolete date-specific CSS removed, legacy static tests replaced with shared-component assertions and real field geometry checks. Journal filter row compacted at 320px. No DB changes.

GO 4 consolidation: audited obsolete classes against all TSX modules. Removed 126 obsolete selector branches (9086 source characters), including old home, finance tabs, journal-link and roster layouts; removed the unused home-dashboard stylesheet. Split the V2.1 stylesheet at its existing cascade boundaries into shell/home, field/payroll, finance/stock, shared forms/reports. Main and test fixture import the same order. Retained foundational/auth CSS and the specialized harvest day date navigator; a full rewrite of the active legacy compatibility layer would add unnecessary risk. Print controls are tested absent from PDF; added actual date field bounds for sale, payment, correction, adjustment, and reports, backup cancellation and report failure.

First visual review: the initial report controls still inherited a two-column legacy grid, compressing presets and date text. The consolidation explicitly sets a single-column period card. Final polish shortens the screen heading to Bilans, improves list density, adds a preview-only page gap and tests date text truncation plus minimum column width. Print page margins remain unchanged.

## GO 5 — 10.9 audit
Production metadata checked read-only: 13 RLS tables, 3 security-invoker views, no anon SELECT or RPC EXECUTE, owner-only policies, stock control active and historical stock nonnegative. Auth callback verification deferred outside Supabase lock; stale async responses ignored, local logout and missing session handled. Navigation guards protect in-memory retry state while the page is open; browser refresh/close uses beforeunload (not guaranteed on iOS). No production writes. Buyer pagination uses stable tie-breaking. A durable cross-restart outbox is not implemented.

New browser acceptance uses actual App login with a mocked Auth endpoint (incorrect password, unauthorized account, owner login, reload, logout), and 503 responses for payments and expenses to test identical idempotency keys and navigation protection. SQL integration independently exercises real database writes and retries.

GO 5 extra acceptance: realistic five-worker SQL campaign with collective rounding, individual sacks, daily wages, extra physical production, sale correction, buyer receipt, expense, advance, partial and final payment, collective payment and reversal reconciliation; transaction rolled back in disposable CI. Browser retry fixture now simulates a committed write whose response is lost and checks recalculated amounts after retry. Large campaign (1,440 earnings) verifies pagination and actual JSON download for all 13 tables.
