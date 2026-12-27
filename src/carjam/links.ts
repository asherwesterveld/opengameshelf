export const CAR_JAM_PATH = '/carjam.html';

export function cardUrl(entry: string, code: string): string {
  return `${entry}?code=${encodeURIComponent(code)}`;
}
