/** Splits camelCase, lowercases, and turns separators into single spaces: "userName", "user_name" → "user name". */
export function normalize(text: string): string {
  return text.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/İ/g, 'i').toLowerCase().normalize('NFC').replace(/[\s_\-.:/[\]]+/g, ' ').trim();
}
