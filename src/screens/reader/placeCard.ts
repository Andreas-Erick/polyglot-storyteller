/** The parts of a DOMRect the placement needs, so it can be computed (and tested) without a browser. */
export interface Rect {
  left: number;
  top: number;
  bottom: number;
  width: number;
}

export interface PlaceCardInput {
  /** The word the card belongs to, in viewport coordinates. */
  anchor: Rect;
  /** The page the card is positioned inside, in viewport coordinates. */
  page: Rect;
  card: { width: number; height: number };
  /** Bottom edge of anything stuck to the top of the viewport (the reader bar). */
  barBottom: number;
  /** Space kept between the card and the page edges. */
  edge?: number;
  /** Space between the card and the word. */
  gap?: number;
}

/**
 * Where the floating word card goes, relative to the page: centred over the word and kept inside the page,
 * above the word, or below it when the space between the word and the sticky bar is too small.
 */
export function placeCard({ anchor, page, card, barBottom, edge = 8, gap = 8 }: PlaceCardInput): { left: number; top: number } {
  const centred = anchor.left + anchor.width / 2 - page.left - card.width / 2;
  const left = Math.max(edge, Math.min(centred, page.width - card.width - edge));
  const below = anchor.top - barBottom < card.height + gap + 4;
  const top = below ? anchor.bottom - page.top + gap : anchor.top - page.top - card.height - gap;
  return { left, top };
}
