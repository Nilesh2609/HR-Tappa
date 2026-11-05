const URL_SAFE =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/**
 * 24 random URL-safe characters for the sticker link (CLAUDE.md §5).
 * The alphabet has exactly 64 characters, so `byte % 64` is unbiased.
 */
export function randomTagToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => URL_SAFE[b % 64]).join("");
}
