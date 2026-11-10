/**
 * Orders placed on this device, remembered in the browser.
 *
 * WHY. A guest has no account, so without this they would lose the way back to
 * their order the moment they closed the tab. The order itself lives in the
 * database like any other; this only keeps its id (the unguessable key to its
 * pay page), its reference and the email they gave for the receipt, so the
 * account page can list "orders on this device" and the pay page does not ask
 * for the email twice.
 *
 * Browser storage can be empty or blocked (private windows), so every read
 * and write is guarded and nothing depends on it.
 */

const KEY = 'tfs-device-orders';

export type DeviceOrder = { claimToken?: string; id: string; reference: string; placedAt: string; email?: string; totalMinor?: number };

export function deviceOrders(): DeviceOrder[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]') as DeviceOrder[];
    return Array.isArray(list) ? list.filter((entry) => entry && entry.id && entry.reference) : [];
  } catch {
    return [];
  }
}

export function rememberOrder(order: DeviceOrder) {
  try {
    const next = [order, ...deviceOrders().filter((entry) => entry.id !== order.id)].slice(0, 20);
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
}

/** The receipt email given at checkout for this order, if any. */
export const deviceEmail = (orderId: string) => deviceOrders().find((entry) => entry.id === orderId)?.email ?? '';

export function forgetDeviceOrders() {
  try { localStorage.removeItem(KEY); } catch {}
}
