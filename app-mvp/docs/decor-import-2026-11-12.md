# Décor import — 12 November 2026

Four live catalogue entries were added through the authenticated local admin API, using the three JPGs supplied in `C:\Users\HP\Downloads\tfs\decors`. This changes the connected database; there is no source deployment in this task. Images are stored in `product_images`, not temporary local paths, and the products can be edited in Admin → Products.

| Product | Price from supplied artwork | Unit |
|---|---|---|
| Embrace Sculpture — Black & Gold | ₦25,000 | One sculpture; photo shows two |
| Black & Gold Fluted Vase Set | ₦75,000 | Both vases |
| Ivory Wave Vase — Tall | ₦45,000 | Left-hand vase only |
| Ivory Wave Vase — Rounded | ₦45,000 | Right-hand vase only |

Names are descriptive catalogue labels. No measurements, material composition, waterproof suitability, discounts or stock counts were inferred. Unknown dimensions use zero internally (never presented as measurements) and are excluded from size-filter results. Preview remains disabled. Existing stock conventions treat uncounted published products as available; the admin can set actual stock counts or hide a piece.

`node scripts/import-decors.mjs` checks for existing names/slugs and previews additions. `--apply` uploads images and creates only missing entries. The import completed successfully. The prior Instagram-only vase set reference was removed to avoid calling a purchasable product unavailable.

Validation: four focused measurement/filter tests, TypeScript, and browser checks for four purchasable cards, loaded images, the set price, no space-preview link, and responsive widths 320/390/768/1440.
