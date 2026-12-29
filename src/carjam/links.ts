export const CAR_JAM_PATH = '/carjam/';

export function cardUrl(entry: string, code: string): string {
  return `${entry}?code=${encodeURIComponent(code)}`;
}