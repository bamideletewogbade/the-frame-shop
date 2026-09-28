import { createContext, type Context } from 'react';

/**
 * A React context that survives hot reload, created once per name.
 *
 * THE BUG THIS FIXES, and it only ever happened in development. Editing a file
 * made Vite re-run the module that calls createContext, which produced a
 * brand new context object. Components reloaded by that edit looked up the new
 * one; the provider already on the page, rendered from the layout, still held
 * the old one. Each side saw nothing, and the page died with "useCart used
 * outside CartProvider" or "useAccount used outside AccountProvider" even
 * though the provider was right there. A hard refresh cleared it until the
 * next edit.
 *
 * Fast Refresh cannot save these modules itself, because they export hooks
 * (useCart, useAccount) alongside components, and a module like that is not a
 * refresh boundary: the update falls through and the module runs again.
 *
 * Parking the context on globalThis means every run of the module gets the
 * same object back. In production the module runs once, so this changes
 * nothing there. On the server the object is shared between requests, which is
 * fine: a context is only an identity, and the values come from providers.
 */
export function stableContext<T>(name: string, fallback: T): Context<T> {
  const store = globalThis as unknown as Record<string, Context<T> | undefined>;
  const key = `__tfs_context_${name}`;
  return (store[key] ??= createContext<T>(fallback));
}
