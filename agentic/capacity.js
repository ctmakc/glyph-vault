// Capacity and print-size math for Glyph Vault. Pure functions over the codec's own
// layout code (gridLayout, chooseGrid), so the page, the assistant and other agent sites
// get the same numbers the encoder will really produce. No DOM, no secrets.
import { gridLayout, chooseGrid, FORMAT } from "./codec.js";

/** Largest image side this page will draw, in pixels. */
export const MAX_SIDE = 4096;
/** Cell sizes the page offers, in image pixels per cell. */
export const CELL_SIZES = [4, 6, 10];
/** Paper sizes for the "does it fit on one sheet" check, in millimetres. */
export const PAPERS = {
  a4: { w: 210, h: 297, label: "A4 (210 × 297 mm)" },
  letter: { w: 215.9, h: 279.4, label: "US Letter (8.5 × 11 in)" },
};
/** Margin kept free on every side of the sheet, in millimetres. */
export const MARGIN_MM = 10;
/** Bytes the container adds to the content: header, AES-GCM tag, flags and name length. */
export const OVERHEAD = FORMAT.headerLen + 16 + 2;

const round = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;

/** Image side in pixels for a sealed stream of this size at this cell size. */
export function sideFor(streamBytes, cellPx) {
  const layout = chooseGrid(streamBytes);
  return { layout, side: (layout.n + 2 + 2 * FORMAT.quiet) * cellPx };
}

/** Largest content, in bytes, that fits in a MAX_SIDE image at this cell size (no compression). */
export function maxContentBytes(cellPx, nameBytes = 0) {
  let n = Math.floor(MAX_SIDE / cellPx) - 2 - 2 * FORMAT.quiet;
  if (n % 2 === 0) n -= 1;
  return Math.max(0, gridLayout(n).capacity - OVERHEAD - nameBytes);
}

/** Printed size of an image side at a print resolution. */
export function printed(sidePx, cellPx, dpi) {
  const mm = (sidePx / dpi) * 25.4;
  return { side_mm: round(mm), side_in: round(sidePx / dpi, 2), cell_mm: round((cellPx / dpi) * 25.4, 2) };
}

/**
 * Estimate the glyph for content of a given size. Upper bound: the encoder compresses
 * text with deflate when that helps, so a real glyph can be smaller, never larger.
 *
 * :param args: {bytes, cell_px = 6, dpi = 300, paper = "a4", name_bytes = 0}
 * :return: The estimate, or {ok: false, reason, field}.
 */
export function estimate({ bytes, cell_px = 6, dpi = 300, paper = "a4", name_bytes = 0 } = {}) {
  if (!Number.isInteger(bytes) || bytes < 0 || bytes > 2_000_000) {
    return { ok: false, reason: "bytes must be a whole number from 0 to 2000000.", field: "bytes" };
  }
  if (!CELL_SIZES.includes(cell_px)) {
    return { ok: false, reason: `cell_px must be one of ${CELL_SIZES.join(", ")}.`, field: "cell_px" };
  }
  if (!Number.isInteger(dpi) || dpi < 72 || dpi > 1200) {
    return { ok: false, reason: "dpi must be a whole number from 72 to 1200.", field: "dpi" };
  }
  if (!Object.hasOwn(PAPERS, paper)) {
    return { ok: false, reason: `paper must be one of ${Object.keys(PAPERS).join(", ")}.`, field: "paper" };
  }
  const sheet = PAPERS[paper];
  const usable = Math.min(sheet.w, sheet.h) - 2 * MARGIN_MM;
  const stream = bytes + name_bytes + OVERHEAD;
  const option = (cell) => {
    const { layout, side } = sideFor(stream, cell);
    const p = printed(side, cell, dpi);
    return {
      cell_px: cell,
      grid: `${layout.n}×${layout.n}`,
      image_px: `${side}×${side}`,
      side_mm: p.side_mm,
      cell_mm: p.cell_mm,
      fits_max_side: side <= MAX_SIDE,
      fits_on_one_sheet: side <= MAX_SIDE && p.side_mm <= usable,
      max_content_bytes: maxContentBytes(cell, name_bytes),
    };
  };
  const { layout, side } = sideFor(stream, cell_px);
  const p = printed(side, cell_px, dpi);
  return {
    ok: true,
    content_bytes: bytes,
    sealed_bytes_upper_bound: stream,
    cell_px,
    dpi,
    paper: sheet.label,
    grid: `${layout.n}×${layout.n}`,
    reed_solomon_blocks: layout.blocks,
    image_px: `${side}×${side}`,
    printed_side_mm: p.side_mm,
    printed_side_in: p.side_in,
    printed_cell_mm: p.cell_mm,
    fits_max_side: side <= MAX_SIDE,
    max_side_px: MAX_SIDE,
    usable_sheet_mm: usable,
    fits_on_one_sheet: side <= MAX_SIDE && p.side_mm <= usable,
    max_content_bytes_at_this_cell: maxContentBytes(cell_px, name_bytes),
    by_cell_size: CELL_SIZES.map(option),
    note: "Upper bound without compression; text usually compresses, so the real glyph can only be smaller.",
  };
}
