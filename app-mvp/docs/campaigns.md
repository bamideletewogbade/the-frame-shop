# Collections and announcements

Manage the current campaign at `/admin/campaigns` (Admin → More → Campaigns).

- The November 16, 2026, 09:00 WAT launch is a disabled, editable default draft. Confirm the time before enabling.
- Enable the campaign, optionally enable its banner, edit the copy and upload a poster from a phone.
- All dates use Africa/Lagos (UTC+1), independent of the administrator's device timezone.
- Announcement start → teaser with calendar download; collection launch → selected published products; optional end → promotion hidden. End is exclusive at the exact entered minute.
- The main campaign switch hides the banner, homepage feature and collection content. The banner switch hides only the strip.
- Add products using the existing product drawer, select them, then save the campaign. Draft/hidden/image-less products never appear. Product ordering follows selection order.
- Campaign dates govern promotion visibility, not product publication or discount prices. Product prices and discounts are managed in the product editor; published products remain in the normal catalogue.
- No selected live products: the collection offers a WhatsApp enquiry, without invented prices or packages.
- Changes persist in the existing `shop_settings` campaign key. No migration is required. Existing admin authentication protects editing and uploads.
- Open customer pages check a small state signature every 30 seconds while visible. Settings cache expires after 15 seconds; changes can take approximately 45 seconds to reach open pages.

## Supplied media

Imported from `C:\Users\HP\Downloads\tfs\new`:
- Materials guide → `public/artwork/frame-materials.jpg`
- Styling cover → `public/artwork/wall-art-guide.jpg`
- Customer room photo → `public/artwork/customer-room.jpg`
- Buying guide → `public/video/frame-buying-guide.mp4` (19.6 seconds, 720 × 1280)
- Video poster extracted from the supplied clip → `public/artwork/frame-buying-poster.jpg`

These appear on `/inspiration`, linked from the homepage. Video uses controls, inline playback and `preload="none"`.

The original November 16 announcement poster was subsequently supplied from the parent `tfs` folder and added as `public/artwork/december-collection-launch.jpg`. It is now the default draft's poster, displayed in full without cropping, with descriptive alt text. The typographic fallback remains available when the admin removes the poster. Existing saved campaigns are not overwritten by this default change. The product/figurine carousel files remain missing; no products or prices were inferred from them.

## Verification

- `node --test tests/campaign.test.mjs`: schedule boundaries, date validation, poster validation, admin save handler and calendar generation.
- `node tests/campaign-browser-check.mjs`: requires the local dev server on port 3000 and local admin credentials. Reads the existing database but intercepts campaign writes, so it does not publish or change a saved campaign. Exercises mobile form saving, product selection, drawer opening, authentication and responsive widths.
- `npm run build` and `npx tsc --noEmit`.

No production deployment or live campaign activation is part of these changes. Browser saves use intercepted responses; a real database campaign write has not been exercised by this QA.
