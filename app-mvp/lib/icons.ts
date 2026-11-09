/**
 * Every icon the site uses, imported from its own file rather than through
 * lucide's barrel.
 *
 * WHY THIS FILE EXISTS. vite.config.ts excludes lucide-react from dependency
 * optimisation, for a good reason explained there. The side effect is that in
 * development Vite serves the barrel unbundled, so `import { Camera } from
 * 'lucide-react'` pulls in a module request for every icon in the library,
 * several thousand of them. The browser gave up with ERR_INSUFFICIENT_RESOURCES,
 * the first render of a page took 38 seconds, and the tab stopped painting.
 *
 * The production build was never affected, because it bundles. But the demo
 * runs on the dev server, so it mattered anyway.
 *
 * Importing from here costs one request per icon actually used. Adding an icon
 * means adding a line here, which is a small price for a dev server that works.
 */

export { default as ArrowLeft } from 'lucide-react/dist/esm/icons/arrow-left.mjs';
export { default as ArrowRight } from 'lucide-react/dist/esm/icons/arrow-right.mjs';
export { default as BarChart3 } from 'lucide-react/dist/esm/icons/bar-chart-3.mjs';
export { default as Boxes } from 'lucide-react/dist/esm/icons/boxes.mjs';
export { default as Camera } from 'lucide-react/dist/esm/icons/camera.mjs';
export { default as Check } from 'lucide-react/dist/esm/icons/check.mjs';
export { default as Download } from 'lucide-react/dist/esm/icons/download.mjs';
export { default as Hammer } from 'lucide-react/dist/esm/icons/hammer.mjs';
export { default as LayoutGrid } from 'lucide-react/dist/esm/icons/layout-grid.mjs';
export { default as Loader } from 'lucide-react/dist/esm/icons/loader.mjs';
export { default as Lock } from 'lucide-react/dist/esm/icons/lock.mjs';
export { default as Menu } from 'lucide-react/dist/esm/icons/menu.mjs';
export { default as MessageCircle } from 'lucide-react/dist/esm/icons/message-circle.mjs';
export { default as MessageSquare } from 'lucide-react/dist/esm/icons/message-square.mjs';
export { default as Minus } from 'lucide-react/dist/esm/icons/minus.mjs';
export { default as MapPin } from 'lucide-react/dist/esm/icons/map-pin.mjs';
export { default as Package } from 'lucide-react/dist/esm/icons/package.mjs';
export { default as Phone } from 'lucide-react/dist/esm/icons/phone.mjs';
export { default as Plus } from 'lucide-react/dist/esm/icons/plus.mjs';
export { default as Ruler } from 'lucide-react/dist/esm/icons/ruler.mjs';
export { default as Send } from 'lucide-react/dist/esm/icons/send.mjs';
export { default as Settings } from 'lucide-react/dist/esm/icons/settings.mjs';
export { default as ShieldCheck } from 'lucide-react/dist/esm/icons/shield-check.mjs';
export { default as ShoppingBag } from 'lucide-react/dist/esm/icons/shopping-bag.mjs';
export { default as Sparkles } from 'lucide-react/dist/esm/icons/sparkles.mjs';
export { default as Trash2 } from 'lucide-react/dist/esm/icons/trash-2.mjs';
export { default as Truck } from 'lucide-react/dist/esm/icons/truck.mjs';
export { default as Users } from 'lucide-react/dist/esm/icons/users.mjs';
export { default as Wallet } from 'lucide-react/dist/esm/icons/wallet.mjs';
export { default as X } from 'lucide-react/dist/esm/icons/x.mjs';
export { default as UserRound } from 'lucide-react/dist/esm/icons/user-round.mjs';
export { default as Clock } from 'lucide-react/dist/esm/icons/clock.mjs';
export { default as FileText } from 'lucide-react/dist/esm/icons/file-text.mjs';
export { default as Copy } from 'lucide-react/dist/esm/icons/copy.mjs';
export { default as RefreshCw } from 'lucide-react/dist/esm/icons/refresh-cw.mjs';
export { default as Volume2 } from 'lucide-react/dist/esm/icons/volume-2.mjs';
export { default as ExternalLink } from 'lucide-react/dist/esm/icons/external-link.mjs';
export { default as Scissors } from 'lucide-react/dist/esm/icons/scissors.mjs';
export { default as MoreHorizontal } from 'lucide-react/dist/esm/icons/more-horizontal.mjs';
export { default as Upload } from 'lucide-react/dist/esm/icons/upload.mjs';
export { default as House } from 'lucide-react/dist/esm/icons/house.mjs';
export { default as Receipt } from 'lucide-react/dist/esm/icons/receipt.mjs';
export { default as Search } from 'lucide-react/dist/esm/icons/search.mjs';
export { default as SlidersHorizontal } from 'lucide-react/dist/esm/icons/sliders-horizontal.mjs';
export { default as Pause } from 'lucide-react/dist/esm/icons/pause.mjs';
export { default as Play } from 'lucide-react/dist/esm/icons/play.mjs';
export { default as ChevronLeft } from 'lucide-react/dist/esm/icons/chevron-left.mjs';
export { default as ChevronRight } from 'lucide-react/dist/esm/icons/chevron-right.mjs';

