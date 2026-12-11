/** Prices are stored in cents. This is the only place they are turned into text. */
export function formatPrice(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

/** "2d 03:04:05", "03:04:05" or "04:05". */
export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  const two = (value: number) => String(value).padStart(2, '0');
  if (days > 0) return `${days}d ${two(hours)}:${two(minutes)}:${two(rest)}`;
  if (hours > 0) return `${two(hours)}:${two(minutes)}:${two(rest)}`;
  return `${two(minutes)}:${two(rest)}`;
}

/** A time in the player's local zone. The server and the database use UTC; only the display is local. */
export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

const CATEGORY_LABELS: Record<string, string> = {
  currency_pack: 'Currency pack',
  skin: 'Skin',
  bundle: 'Bundle',
};

export function categoryLabel(category: string): string {
  return CATEGORY_LABELS[category] ?? category;
}
