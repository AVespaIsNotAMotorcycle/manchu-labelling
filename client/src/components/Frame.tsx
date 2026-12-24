import type { ReactNode } from "react";

/**
 * The page's printed border, as in a woodblock book: a thick and a thin line around ruled columns, with a
 * folded edge on the right that holds the title and a count. Direct children become the columns.
 */
export function Frame({ children, count, caption }: { children: ReactNode; count?: number; caption?: string }) {
  return (
    <main className="frame">
      <div className="frame-inner">
        <div className="columns">{children}</div>
        <div className="spine">
          <div className="spine-end" />
          <svg className="fishtail" aria-hidden="true" viewBox="0 0 76 38" preserveAspectRatio="none">
            <path d="M0 0H76V38L38 8L0 38Z" />
          </svg>
          <span className="manchu spine-title" lang="mnc" aria-hidden="true">
            ᠮᠠᠨᠵᡠ ᡥᡝᡵᡤᡝᠨ
          </span>
          {count !== undefined && (
            <p className="spine-count">
              <strong>{count}</strong> {caption}
            </p>
          )}
          <svg className="fishtail" aria-hidden="true" viewBox="0 0 76 38" preserveAspectRatio="none">
            <path d="M0 38H76V0L38 30L0 0Z" />
          </svg>
          <div className="spine-end" />
        </div>
      </div>
    </main>
  );
}

/** One wide column, for pages that are read rather than worked through side by side. */
export function Sheet({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`column sheet ${className}`}>{children}</div>;
}
