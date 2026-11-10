# Instagram photo sources — 10 November 2026

Photos downloaded from the business's public Instagram posts at the user's request. Originals are preserved, including watermarks and any embedded price labels. Display uses `object-fit: contain` so the whole piece remains visible.

| Local file in public/artwork | Original post | Use |
| --- | --- | --- |
| ig-braided-portrait.jpg | https://www.instagram.com/theframe_shop/p/DdRyJkWjOWe/ | Hero, customer installation, enquiry catalogue |
| ig-coastal-view.jpg | https://www.instagram.com/theframe_shop/p/DdRyJkWjOWe/ | Hero, customer installation, enquiry catalogue |
| ig-decor-shelves.jpg | https://www.instagram.com/decors_store/p/DfcOxXDCOiI/ | Decor hero and customer review photo |
| ig-blue-horse.jpg | https://www.instagram.com/theframe_shop/p/Dfh9lbuDJVV/ | Enquiry catalogue |
| ig-mother-child.jpg | https://www.instagram.com/decors_store/p/DfMggpeoZeR/ | Enquiry catalogue |
| ig-vase-set.jpg | https://www.instagram.com/decors_store/p/DdL-S2QCOMW/ | Enquiry catalogue |

The frame review post describes customer installations. The decor post is captioned “Reviews”. The section uses photos and editorial captions, not invented testimonial quotations, ratings, names or verified-purchase claims.

The horse post says “4x4” and ₦83,000 without a unit. The mother-and-child photo displays ₦35,000 each; the vase photo displays ₦75,000 for the set. The vase caption mentions multiple heights and books priced separately. Current stock, exact variants and measurements have not been confirmed. These five additions therefore appear as enquiries with the source post included in the WhatsApp draft, rather than checkout products. `data/instagram-pieces.ts` owns this selection; they are not yet back-office product records. Existing checkout products and custom-framing prices remain owned by the back office.

Products with no image are excluded by `liveProducts()` from the public catalogue and direct product pages. They remain in the back office so a real photograph can be added without deleting the product.
