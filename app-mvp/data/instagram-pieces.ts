import type { Aisle } from './catalogue';

// Source photographs and descriptive names. Enquiries only: no inferred stock,
// measurements or checkout prices. Promote to back-office products once confirmed.
export const instagramPieces: { name: string; aisle: Aisle; image: string; source: string; detail: string }[] = [
  { name: 'Golden portrait', aisle: 'frames', image: 'ig-braided-portrait.jpg', source: 'https://www.instagram.com/theframe_shop/p/DdRyJkWjOWe/', detail: 'Warm gold tones in a black frame' },
  { name: 'Coastal escape', aisle: 'frames', image: 'ig-coastal-view.jpg', source: 'https://www.instagram.com/theframe_shop/p/DdRyJkWjOWe/', detail: 'A bright ocean view for your wall' },
  { name: 'Blue and gold horse', aisle: 'frames', image: 'ig-blue-horse.jpg', source: 'https://www.instagram.com/theframe_shop/p/Dfh9lbuDJVV/', detail: 'A bold square artwork in a gold frame' },
  { name: 'Mother and child', aisle: 'decor', image: 'ig-mother-child.jpg', source: 'https://www.instagram.com/decors_store/p/DfMggpeoZeR/', detail: 'Shown in gold, and black with gold details. Sold individually.' },
  { name: 'Black and gold vase set', aisle: 'decor', image: 'ig-vase-set.jpg', source: 'https://www.instagram.com/decors_store/p/DdL-S2QCOMW/', detail: 'Two sculpted vases to style together or apart. Books sold separately.' },
];
