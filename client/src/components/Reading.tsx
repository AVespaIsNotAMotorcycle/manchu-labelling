import { manchuForDisplay } from "@manchu-labelling/script";
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

const LARGEST = 160;
const SMALLEST = 40;

/** A reading in large Manchu script. Long words are made smaller so that the whole word always shows. */
export function Reading({ text, wrong }: { text: string; wrong?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const word = useRef<HTMLSpanElement>(null);

  const fit = useCallback(() => {
    if (!box.current || !word.current) return;
    word.current.style.fontSize = `${LARGEST}px`;
    const scale = Math.min(
      1,
      box.current.clientHeight / word.current.offsetHeight,
      box.current.clientWidth / word.current.offsetWidth,
    );
    word.current.style.fontSize = `${Math.max(SMALLEST, Math.floor(LARGEST * scale))}px`;
  }, []);

  useLayoutEffect(fit, [fit, text]);
  useEffect(() => {
    // The word changes size with its box, and when the user picks another Manchu font.
    const resize = new ResizeObserver(fit);
    if (box.current) resize.observe(box.current);
    const font = new MutationObserver(fit);
    font.observe(document.documentElement, { attributeFilter: ["style"] });
    document.fonts.addEventListener("loadingdone", fit);
    return () => {
      resize.disconnect();
      font.disconnect();
      document.fonts.removeEventListener("loadingdone", fit);
    };
  }, [fit]);

  return (
    <div className="reading" ref={box}>
      <span ref={word} className={wrong ? "manchu wrong-reading" : "manchu"} lang="mnc">
        {manchuForDisplay(text)}
      </span>
    </div>
  );
}
