/**
 * lucide-react ships no declaration files next to its individual icon modules,
 * only alongside the barrel. lib/icons.ts imports the individual files on
 * purpose, for the reason written there, so the types are declared here.
 *
 * The `import type` is erased at compile time, so this costs nothing at runtime
 * and the icons still come from their own files.
 */
declare module 'lucide-react/dist/esm/icons/*.mjs' {
  import type { LucideIcon } from 'lucide-react';
  const icon: LucideIcon;
  export default icon;
}
