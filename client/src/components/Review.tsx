import { useState } from "react";

import type { ReviewCounts } from "../api.ts";
import { DisputeReview } from "./DisputeReview.tsx";
import { HeldBackReview } from "./HeldBackReview.tsx";
import { Frame, Sheet } from "./Frame.tsx";
import { LabelReview } from "./LabelReview.tsx";
import { Reference } from "./Reference.tsx";

const SECTIONS = [
  ["labels", "Labels", "labels"],
  ["disputes", "Disputes", "disputes"],
  ["held-back", "Held-back answers", "heldBack"],
] as const;

type Section = (typeof SECTIONS)[number][0];

/** The work that reviewers and admins do. Each tab shows how much is waiting in it. */
export function Review({ counts, onChange }: { counts: ReviewCounts | null; onChange: () => void }) {
  const [section, setSection] = useState<Section>("labels");
  return (
    <Frame>
      <Sheet className="review">
        <nav className="tabs" aria-label="Review">
          {SECTIONS.map(([value, name, count]) => (
            <button
              key={value}
              type="button"
              aria-current={section === value ? "page" : undefined}
              onClick={() => setSection(value)}
            >
              {name}
              {counts && counts[count] > 0 && ` (${counts[count]})`}
            </button>
          ))}
        </nav>
        {section === "labels" && <LabelReview onChange={onChange} />}
        {section === "disputes" && <DisputeReview onChange={onChange} />}
        {section === "held-back" && <HeldBackReview onChange={onChange} />}
      </Sheet>
      <Reference />
    </Frame>
  );
}
