export type GameMenuConfig = {
  title?: string;
  rulesText?: string;
  printable?: boolean;
  onNewGame?: () => void;
  onPrint?: () => void;
  onBack?: () => void;
};

let activeMenu: GameMenuConfig | null = null;

export function registerGameMenu(config: GameMenuConfig): void {
  activeMenu = config;
}

export function clearGameMenu(): void {
  activeMenu = null;
}

export function getGameMenu(): GameMenuConfig | null {
  return activeMenu;
}
