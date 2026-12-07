# Smart Target Line 4 and Product allergens

## 1. Smart Target: Line 4, 07 Dec 2026, Day
- Inspect the actual 05:30 iTouch queue snapshot for Line 4: SKU order, queue position, status and quantities.
- Trace how Smart Target selected ABE250BR while CRE250 was the block that ran; check queue position, running-versus-queued selection, line mapping, snapshot freshness and SKU matching.
- Change the selection logic only if the snapshot proves a code bug. Add a regression for the exact queue shape and correct only plans/targets affected by that bug, naming every affected line.
- If the production snapshot contained only ABE250BR for Line 4, leave the logic and saved targets unchanged and report exactly what the snapshot held.
- Do not use the old Cloud fallback as evidence about production.

## 2. Product allergens page
- Add **Production → Product allergens** at `/dashboard/product-allergens`, with the same existing `sku.manage` access as SKU Products.
- List every SKU with code, product name, active state and stored allergens; the page is read-only.
- Show **Contains allergens**, **Not confirmed** and **None confirmed**, with counts and filters for each state.
- Add search by SKU, product or allergen and a filter for each of the 14 UK allergens.
- Reuse the existing colour-coded badges, paginate results and provide a phone-friendly layout.

## Technical checks
- Add focused tests for Smart Target only when a code defect is proven, plus tests for allergen status/filtering and the updated navigation order.
- No allergen database, migration, function, environment or product-data changes.
- Run focused tests and inspect authenticated screens where the available session permits; do not claim production verification without production evidence.
