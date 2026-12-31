/** Only the shape of the logo, so that web pages can import it too. */

/** The hexagon of the DevRoots marks, on a 200 × 200 grid. */
const HEXAGON =
  "M87.88 25Q100 18 112.12 25L158.89 52Q171.01 59 171.01 73V127Q171.01 141 158.89 148L112.12 175Q100 182 87.88 175L41.11 148Q28.99 141 28.99 127V73Q28.99 59 41.11 52Z";
const BAR = 11;

/** A round-ended sound bar around the middle line. */
function bar(x, height) {
  const r = BAR / 2;
  const [top, bottom] = [100 - height / 2, 100 + height / 2];
  return `M${x - r} ${top}A${r} ${r} 0 0 1 ${x + r} ${top}V${bottom}A${r} ${r} 0 0 1 ${x - r} ${bottom}Z`;
}

/** The mark as one path; the bars are holes, so fill it with the "evenodd" rule. */
export const MARK_PATH =
  HEXAGON + [bar(56, 36), bar(78, 74), bar(100, 108), bar(122, 74), bar(144, 36)].join("");
