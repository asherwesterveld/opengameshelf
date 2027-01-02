import type { ReactNode, Ref } from "react";

export type PrivacyVeilProps = {
  playerNumber: number;
  title?: string;
  subtitle?: string;
  buttonText?: string;
  buttonId?: string;
  hideButton?: boolean;
  headingLevel?: 3 | 4;
  headingRef?: Ref<HTMLHeadingElement>;
  detail?: ReactNode;
  onReady?: () => void;
};

export function PrivacyVeil({
  playerNumber,
  title,
  subtitle,
  buttonText,
  buttonId,
  hideButton = false,
  headingLevel,
  headingRef,
  detail,
  onReady,
}: PrivacyVeilProps) {
  const headingText = title ?? `Pass phone to Player ${playerNumber}`;
  const subText = subtitle ?? "Other player, look away.";
  const btnText = buttonText ?? "Tap when ready";

  return (
    <div
      className="privacy-veil"
      role="region"
      aria-label={`Pass device to Player ${playerNumber}`}
    >
      <span aria-hidden="true" className="privacy-veil-seal">
        ◇
      </span>
      {headingLevel === 3 ? (
        <h3
          ref={headingRef}
          tabIndex={headingRef ? -1 : undefined}
          className="privacy-veil-title"
        >
          {headingText}
        </h3>
      ) : headingLevel === 4 ? (
        <h4
          ref={headingRef}
          tabIndex={headingRef ? -1 : undefined}
          className="privacy-veil-title"
        >
          {headingText}
        </h4>
      ) : (
        <p role="status" className="privacy-veil-title">
          {headingText}
        </p>
      )}
      <p className="privacy-veil-sub">{subText}</p>
      {detail && <div className="privacy-veil-detail">{detail}</div>}
      {!hideButton && onReady && (
        <button
          id={buttonId}
          type="button"
          className="cta-primary privacy-veil-btn"
          onClick={onReady}
        >
          {btnText}
        </button>
      )}
    </div>
  );
}

export default PrivacyVeil;
