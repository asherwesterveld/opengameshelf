import type { GameRegistryEntry } from "../games/registry";
import type { ShelfSort } from "./storage";

export const SHELF_SORT_OPTIONS: { id: ShelfSort; label: string }[] = [
  { id: "featured", label: "Featured" },
  { id: "az", label: "A–Z" },
  { id: "za", label: "Z–A" },
  { id: "favorites", label: "Favorites first" },
  { id: "played", label: "Most played" },
  { id: "category", label: "Category" },
  { id: "players", label: "Players" },
];

export function sortGames<
  T extends Pick<GameRegistryEntry, "id" | "title" | "category" | "seats">,
>(
  games: T[],
  sort: ShelfSort,
  favs: Set<string>,
  playCounts: Record<string, number> = {},
): T[] {
  const list = [...games];
  if (sort === "featured") return list;
  const order = new Map(games.map((g, i) => [g.id, i]));
  const byOrder = (a: T, b: T) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0);

  switch (sort) {
    case "az":
      return list.sort((a, b) => a.title.localeCompare(b.title));
    case "za":
      return list.sort((a, b) => b.title.localeCompare(a.title));
    case "favorites":
      return list.sort((a, b) => {
        const diff = Number(favs.has(b.id)) - Number(favs.has(a.id));
        return diff !== 0 ? diff : byOrder(a, b);
      });
    case "played":
      return list.sort((a, b) => {
        const diff = (playCounts[b.id] ?? 0) - (playCounts[a.id] ?? 0);
        return diff !== 0 ? diff : byOrder(a, b);
      });
    case "category":
      return list.sort(
        (a, b) =>
          a.category.localeCompare(b.category) || a.title.localeCompare(b.title),
      );
    case "players":
      return list.sort(
        (a, b) =>
          Math.max(...a.seats) - Math.max(...b.seats) ||
          a.title.localeCompare(b.title),
      );
    default:
      return list;
  }
}
