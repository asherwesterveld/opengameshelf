import type { ReactNode } from "react";

export function PrivacyVeil({
  playerNumber,
  buttonId,
  detail,
  onReady,
}: {
  playerNumber: number;
  buttonId?: string;
  detail?: ReactNode;
  onReady: () => void;
}) {
  return (
    <div className="privacy-veil" role="region" aria-label={`Pass device to Player ${playerNumber}`}>
      <span aria-hidden="true" className="privacy-veil-seal">
        ◇
      </span>
      <p role="status" className="privacy-veil-title">
        Pass phone to Player {playerNumber}
      </p>
      <p className="privacy-veil-sub">Other player, look away.</p>
      {detail && <div className="privacy-veil-detail">{detail}</div>}
      <button
        id={buttonId}
        type="button"
        className="cta-primary privacy-veil-btn"
        onClick={onReady}
      >
        Tap when ready
      </button>
    </div>
  );
}
