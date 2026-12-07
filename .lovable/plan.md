# Product allergens page

## What you will see
- A new **Production → Product allergens** page at `/dashboard/product-allergens`, next to SKU Products and using the same existing `sku.manage` access.
- Every SKU listed with its code, product name, active state and stored allergens; no product data is edited on this page.
- Clear states: **Contains allergens**, **Not confirmed** and **None confirmed**. Products with allergens are the alert view.
- Search by SKU, product or allergen, a filter for each of the 14 UK allergens, and status filters for all products, allergen alerts, not confirmed and none confirmed.
- The same colour-coded UK allergen badges already used on SKU Products, with paginated results and a phone-friendly layout.

## Technical work
- Add a small pure helper for product allergen status/filtering and focused tests covering populated, empty and unconfirmed allergen values.
- Add the read-only page using the existing paginated `sku_products` query and `ukAllergens` mapping; no migrations, functions, environment files or production data changes.
- Register the lazy route, page title and sidebar entry; update the existing navigation-order test.
- Reuse the existing allergen badge presentation, run focused tests and inspect the preview if an authenticated session is available.
