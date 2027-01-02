import { GAME_PATHS } from "./games/registry";

export const paths: Record<string, string> = GAME_PATHS;

export function gameAt(path: string) {
  return Object.keys(paths).find(
    (id) => path.replace(/\/(index\.html)?$/, "") === "/" + paths[id],
  );
}
