export const paths: Record<string, string> = {
  solo: "green-light",
  triplet: "triplet",
  duel: "tide-vault",
  race: "snakes-and-ladders",
  dice: "high-five",
  sonar: "echo-fleet",
  trail: "mine-trail",
  words: "word-compass",
  digits: "dial-lock",
  draft: "twelve",
  pebbles: "pebble-banks",
  edges: "edge-market",
  veil: "veil-run",
  orbit: "orbit-lines",
  salvo: "salvo-fleet",
  car: "carjam",
};
export function gameAt(path: string) {
  return Object.keys(paths).find(
    (id) => path.replace(/\/(index\.html)?$/, "") === "/" + paths[id],
  );
}
