import { carJamEntry } from '../platform';

export const CAR_JAM_PATH = carJamEntry();

export function cardUrl(entry: string, code: string): string {
  return `${entry}?code=${encodeURIComponent(code)}`;
}