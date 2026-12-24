import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";

import { getContext, type PageContext } from "../api.ts";

const MIN_ZOOM = 1;
const MAX_ZOOM = 6;
const ZOOM_STEP = 1.5;
/** How far "Find word" zooms in, if the page is not already closer. */
const WORD_ZOOM = 3;

interface Point {
  x: number;
  y: number;
}

/** The page an image comes from, once it has loaded. */
export function usePageContext(imageId: string): { context: PageContext | null; error: string } {
  const [context, setContext] = useState<PageContext | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    getContext(imageId)
      .then((next) => current && setContext(next))
      .catch((failure: Error) => current && setError(failure.message));
    return () => {
      current = false;
    };
  }, [imageId]);
  return { context, error };
}

/** The full page with the word's box drawn on it. It can be zoomed, and dragged or scrolled to move. */
export function PageViewer({ context }: { context: PageContext }) {
  const { box, width, height } = context;
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const view = useRef<HTMLDivElement>(null);
  /** Where the view is looking, as fractions of the page. Null means at the word. */
  const center = useRef<Point | null>(null);
  /** Where the page was last put by `place`, to tell the user's scrolling from our own. */
  const placed = useRef<Point>({ x: 0, y: 0 });
  const pan = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const percent = (value: number, total: number) => `${(value / total) * 100}%`;

  function place() {
    const element = view.current;
    if (!element) return;
    const target = center.current ?? { x: (box.x + box.width / 2) / width, y: (box.y + box.height / 2) / height };
    element.scrollLeft = target.x * element.scrollWidth - element.clientWidth / 2;
    element.scrollTop = target.y * element.scrollHeight - element.clientHeight / 2;
    placed.current = { x: element.scrollLeft, y: element.scrollTop };
  }
  useLayoutEffect(place, [zoom, context]);

  function rememberCenter() {
    const element = view.current;
    if (!element) return;
    const moved =
      Math.abs(element.scrollLeft - placed.current.x) >= 2 || Math.abs(element.scrollTop - placed.current.y) >= 2;
    if (!moved) return;
    center.current = {
      x: (element.scrollLeft + element.clientWidth / 2) / element.scrollWidth,
      y: (element.scrollTop + element.clientHeight / 2) / element.scrollHeight,
    };
  }

  function startPan(event: PointerEvent<HTMLDivElement>) {
    // Touch already scrolls the page by dragging.
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    const { scrollLeft, scrollTop } = event.currentTarget;
    pan.current = { x: event.clientX, y: event.clientY, left: scrollLeft, top: scrollTop };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function movePan(event: PointerEvent<HTMLDivElement>) {
    if (!pan.current) return;
    event.currentTarget.scrollLeft = pan.current.left + pan.current.x - event.clientX;
    event.currentTarget.scrollTop = pan.current.top + pan.current.y - event.clientY;
  }

  function endPan() {
    pan.current = null;
  }

  function findWord() {
    center.current = null;
    if (zoom >= WORD_ZOOM) place();
    else setZoom(WORD_ZOOM);
  }

  return (
    <div className="page-viewer">
      <div
        ref={view}
        className={zoom > MIN_ZOOM ? "page-window zoomed" : "page-window"}
        style={{ aspectRatio: `${width} / ${height}` }}
        tabIndex={0}
        role="region"
        aria-label="Whole page, drag or scroll to move"
        onScroll={rememberCenter}
        onPointerDown={startPan}
        onPointerMove={movePan}
        onPointerUp={endPan}
        onPointerCancel={endPan}
      >
        <div className="page-sheet" style={{ width: `${zoom * 100}%`, aspectRatio: `${width} / ${height}` }}>
          <img
            src={context.pageImageUrl}
            alt="The page this word comes from, with the word outlined in red"
            draggable={false}
          />
          <div
            className="word-box"
            data-testid="word-box"
            style={{
              left: percent(box.x, width),
              top: percent(box.y, height),
              width: percent(box.width, width),
              height: percent(box.height, height),
            }}
          />
        </div>
      </div>
      <div className="page-controls" role="group" aria-label="Page zoom">
        <button
          type="button"
          className="square"
          aria-label="Zoom out on the page"
          disabled={zoom <= MIN_ZOOM}
          onClick={() => setZoom(Math.max(MIN_ZOOM, zoom / ZOOM_STEP))}
        >
          −
        </button>
        <span className="zoom-level">{Math.round(zoom * 100)}%</span>
        <button
          type="button"
          className="square"
          aria-label="Zoom in on the page"
          disabled={zoom >= MAX_ZOOM}
          onClick={() => setZoom(Math.min(MAX_ZOOM, zoom * ZOOM_STEP))}
        >
          +
        </button>
        <button type="button" className="link" onClick={findWord}>
          Find word
        </button>
      </div>
    </div>
  );
}

/** The page beside a crop, small at first, with a button to see it larger. */
export function PagePreview({ context }: { context: PageContext }) {
  const [large, setLarge] = useState(false);
  return (
    <figure className={large ? "page-preview large" : "page-preview"}>
      <figcaption className="with-action">
        On the page
        <button type="button" className="link" onClick={() => setLarge(!large)}>
          {large ? "Smaller" : "Larger"}
        </button>
      </figcaption>
      <PageViewer context={context} />
    </figure>
  );
}
