// Game time (plan section 10): seconds since the career began, on the ship's chronometer, and
// time compression from 1× to 4096× in doublings.
export const EPOCH = Date.UTC(1908, 3, 14, 6, 0); // 14 April 1908, 06:00
export const MAX_COMPRESSION = 4096;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const dateAt = (t) => new Date(EPOCH + t * 1000);

/** Day of the year, 0 to 365, with a fraction. */
export function dayOfYear(t) {
  const d = dateAt(t);
  return (d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000;
}

/** "14 April 1908" */
export function formatDate(t) {
  const d = dateAt(t);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "06:00" */
export function formatTime(t) {
  const d = dateAt(t);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

/** The next doubling up or down, within 1 to 4096. */
export const faster = (c) => Math.min(MAX_COMPRESSION, c * 2);
export const slower = (c) => Math.max(1, c / 2);

/** How long one fixed step of the simulation is at a compression (plan: 10 s up to 256×, 60 s above). */
export const stepFor = (c) => (c > 256 ? 60 : 10);
