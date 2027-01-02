import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import {
  clearGameMenu,
  registerGameMenu,
  type GameMenuConfig,
} from "../shell/gameMenu";

export type GameFrameProps = {
  status?: ReactNode;
  modeLabel?: string;
  statusExtra?: ReactNode;
  actions?: ReactNode;
  className?: string;
  playAreaClassName?: string;
  actionBarClassName?: string;
  adoptSlots?: boolean;
  menu?: GameMenuConfig;
  children: ReactNode;
};

export function GameFrame({
  status,
  modeLabel,
  statusExtra,
  actions,
  className,
  playAreaClassName,
  actionBarClassName,
  adoptSlots = true,
  menu,
  children,
}: GameFrameProps) {
  const slotHostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    registerGameMenu(menu);
    return () => {
      clearGameMenu();
    };
  }, [menu]);

  useLayoutEffect(() => {
    if (!adoptSlots) return;
    const host = slotHostRef.current;
    if (!host) return;
    const send = document.getElementById("send");
    const extra = document.getElementById("extra");
    const adopted: { el: HTMLElement; parent: HTMLElement; next: Node | null }[] = [];
    for (const el of [send, extra]) {
      if (el && el.parentElement && !host.contains(el)) {
        adopted.push({ el, parent: el.parentElement, next: el.nextSibling });
        host.append(el);
      }
    }
    return () => {
      for (const { el, parent, next } of adopted) {
        if (parent.isConnected) {
          parent.insertBefore(el, next && next.parentNode === parent ? next : null);
        }
      }
    };
  }, [adoptSlots]);

  const showStatusStrip = Boolean(status || modeLabel || statusExtra);

  return (
    <div className={className ? `game-frame ${className}` : "game-frame"}>
      {showStatusStrip && (
        <div className="game-status-strip">
          <div className="game-status-main">{status}</div>
          {statusExtra}
          {modeLabel && <span className="game-status-mode">{modeLabel}</span>}
        </div>
      )}
      <div
        className={
          playAreaClassName ? `game-play-area ${playAreaClassName}` : "game-play-area"
        }
      >
        {children}
        {adoptSlots && <div className="game-dom-slots" ref={slotHostRef} />}
      </div>
      {actions !== undefined && actions !== null && actions !== false && (
        <div
          className={
            actionBarClassName
              ? `game-action-bar ${actionBarClassName}`
              : "game-action-bar"
          }
        >
          {actions}
        </div>
      )}
    </div>
  );
}

export default GameFrame;
