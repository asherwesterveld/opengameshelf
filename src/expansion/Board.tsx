import type { CSSProperties } from 'react';

type Path = readonly (number | null)[];

export const boardColumns = (columns: number, rows?: number) =>
  ({
    '--ex-cols': columns,
    ...(rows ? { '--ex-rows': rows } : {}),
  }) as CSSProperties;

export function Threads({ path, rows }: { path: Path; rows: number }) {
  const x = (column: number) => ((column + 0.5) * 100) / path.length;
  const y = (row: number) => ((row + 0.5) * 100) / rows;
  return (
    <svg className="ex-threads" aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
      {path.map((row, column) => {
        const prev = path[column - 1];
        if (column === 0 || row == null || prev == null) return null;
        return (
          <line
            key={column}
            className={Math.abs(row - prev) > 1 ? 'ex-broken' : undefined}
            strokeLinecap="round"
            x1={x(column - 1)}
            x2={x(column)}
            y1={y(prev)}
            y2={y(row)}
          />
        );
      })}
    </svg>
  );
}
