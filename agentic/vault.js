// Glyph Vault page (English, agentic edition). One page object, App.page, owns the page
// state; the page's own buttons and the assistant's actions call the same methods.
// Secrets never leave this module: the password is read from the page's password field
// at the moment it is needed and is never stored, returned or logged; the content is
// never returned either. Methods return only metadata (sizes, grid, hashes of the glyph
// image, ok/fail).
import { encodeToGlyph, decodeFromGlyph, PALETTE, FORMAT } from "./codec.js";
import { CELL_SIZES, MAX_SIDE, estimate, sideFor, maxContentBytes, printed, OVERHEAD } from "./capacity.js";

const enc = new TextEncoder();
const hasCanvas = () => typeof ImageData !== "undefined" && typeof document !== "undefined" && typeof window !== "undefined";

/** Hex SHA-256 of bytes, with WebCrypto (browser and Node). */
export async function sha256Hex(bytes) {
  const h = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", bytes));
  return [...h].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const fmtBytes = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB` : `${(n / 1048576).toFixed(1)} MB`);

/** Small seeded PRNG, so a damage test is repeatable. */
function prng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Plain-English reason for a codec failure, without any secret. */
function failReason(err) {
  if (err && err.code === "BAD_PASSWORD") return "wrong password, or the glyph was altered";
  if (err && /^rs:/.test(err.message)) return "damage beyond what error correction can repair";
  if (err && /^(frame|header)/.test(err.message)) return "no glyph frame found in the image";
  return "could not decode";
}

async function rgbaToPng(img) {
  const c = document.createElement("canvas");
  c.width = img.width;
  c.height = img.height;
  c.getContext("2d").putImageData(new ImageData(img.rgba, img.width, img.height), 0, 0);
  const blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("png"))), "image/png"));
  c.width = c.height = 0;
  return blob;
}

async function blobToRgba(blob) {
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const c = document.createElement("canvas");
  c.width = bmp.width;
  c.height = bmp.height;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0);
  const d = ctx.getImageData(0, 0, bmp.width, bmp.height);
  c.width = c.height = 0;
  bmp.close?.();
  return { rgba: d.data, width: d.width, height: d.height };
}

async function jpegRoundTrip(img, quality) {
  const c = document.createElement("canvas");
  c.width = img.width;
  c.height = img.height;
  c.getContext("2d").putImageData(new ImageData(img.rgba, img.width, img.height), 0, 0);
  const blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("jpeg"))), "image/jpeg", quality / 100));
  c.width = c.height = 0;
  return blobToRgba(blob);
}

export class VaultPage {
  /**
   * :param doc: The page document (a real one, or the tests' stand-in).
   */
  constructor(doc) {
    this.doc = doc;
    this.source = "text";
    this.file = null;
    this.cellPx = 6;
    this.version = 0;
    this.lastKey = null;
    this.glyph = null; // last sealed glyph, in memory only
    this.urls = { seal: null, open: null };
    this.openBlob = null;
  }

  $(id) {
    return this.doc.getElementById(id);
  }

  /* ───────── state ───────── */

  /** A private fingerprint of everything a seal depends on. Never leaves this object. */
  key() {
    const pass = this.$("sealPass").value || "";
    const content = this.source === "text" ? this.$("sealText").value || "" : this.file ? `${this.file.name}\u0000${this.file.size}\u0000${this.file.lastModified || 0}` : "";
    return `${this.source}\u0001${content}\u0001${pass}\u0001${this.cellPx}`;
  }

  /** Bump the version when the content, the password, the source or the cell size changed. */
  syncVersion() {
    const k = this.key();
    if (k !== this.lastKey) {
      this.lastKey = k;
      this.version += 1;
    }
    return this.version;
  }

  /** What would be sealed: name and size only. */
  contentInfo() {
    if (this.source === "text") {
      const text = this.$("sealText").value || "";
      return { name: "backup.txt", size: enc.encode(text).length };
    }
    return this.file ? { name: this.file.name, size: this.file.size } : { name: "", size: 0 };
  }

  async contentBytes() {
    if (this.source === "text") return enc.encode(this.$("sealText").value || "");
    return new Uint8Array(await this.file.arrayBuffer());
  }

  /** Public summary of the last glyph: metadata only. */
  glyphSummary() {
    const g = this.glyph;
    if (!g) return null;
    return {
      sealed_at_version: g.version,
      file_name: g.name,
      content_bytes: g.contentBytes,
      sealed_bytes: g.streamBytes,
      compressed: g.compressed,
      cell_px: g.cellPx,
      grid: `${g.layout.n}×${g.layout.n}`,
      reed_solomon_blocks: g.layout.blocks,
      image_px: `${g.width}×${g.height}`,
      png_bytes: g.pngBytes,
      glyph_sha256: g.glyphSha256,
      glyph_sha256_of: g.glyphShaOf,
      printed_at_300dpi_mm: printed(g.width, g.cellPx, 300).side_mm,
      self_check_ok: g.selfCheckOk,
      content_matches_page_now: this.glyphMatchesPage(),
    };
  }

  glyphMatchesPage() {
    return !!this.glyph && this.glyph.version === this.syncVersion();
  }

  /** The state reader for the assistant: no password, no content. */
  getState() {
    const version = this.syncVersion();
    const info = this.contentInfo();
    return {
      version,
      source: this.source,
      content_bytes: info.size,
      file_name: info.name || null,
      cell_px: this.cellPx,
      allowed_cell_px: [...CELL_SIZES],
      max_content_bytes_at_cell: maxContentBytes(this.cellPx, enc.encode(info.name).length),
      password_set: (this.$("sealPass").value || "").length > 0,
      last_glyph: this.glyphSummary(),
      page_facts: {
        cipher: `PBKDF2-SHA256 ${FORMAT.pbkdf2Iterations} iterations → AES-256-GCM`,
        error_correction: `Reed–Solomon, ${FORMAT.nsym} parity bytes per block of up to 255 bytes, interleaved`,
        bits_per_cell: FORMAT.bitsPerCell,
        max_image_side_px: MAX_SIDE,
        tested_survives: this.$("survives").textContent.trim(),
        tested_fails: this.$("fails").textContent.trim(),
        source_code: this.$("repoLink").getAttribute("href"),
        original_site: this.$("liveLink").getAttribute("href"),
      },
    };
  }

  estimateCapacity(args) {
    return estimate(args);
  }

  /* ───────── writes ───────── */

  setCellSize(cellPx) {
    if (!CELL_SIZES.includes(cellPx)) {
      return { ok: false, reason: `Cell size must be one of ${CELL_SIZES.join(", ")} px.`, field: "cell_px" };
    }
    this.cellPx = cellPx;
    this.$("cellSize").value = String(cellPx);
    this.renderInfo();
    return { ok: true, cell_px: cellPx, version: this.syncVersion(), max_content_bytes_at_cell: maxContentBytes(cellPx) };
  }

  setSource(source) {
    if (source !== "text" && source !== "file") return { ok: false, reason: "source must be text or file", field: "source" };
    this.source = source;
    this.$("srcText").setAttribute("aria-selected", String(source === "text"));
    this.$("srcFile").setAttribute("aria-selected", String(source === "file"));
    this.$("sealText").hidden = source !== "text";
    this.$("sealDrop").hidden = source !== "file";
    this.renderInfo();
    return { ok: true, source };
  }

  setFile(file) {
    this.file = file || null;
    this.renderInfo();
  }

  renderInfo() {
    const info = this.contentInfo();
    const max = maxContentBytes(this.cellPx, enc.encode(info.name).length);
    this.$("sealInfo").textContent = info.size
      ? `${info.name} · ${fmtBytes(info.size)} of at most ${fmtBytes(max)} at ${this.cellPx} px cells`
      : `Up to ${fmtBytes(max)} at ${this.cellPx} px cells`;
  }

  /* ───────── seal ───────── */

  /**
   * Read-only check for sealing. Changes nothing.
   *
   * :param args: {expectedVersion}
   * :return: {ok: true, ...details} or {ok: false, reason, field}
   */
  checkSeal({ expectedVersion } = {}) {
    const version = this.syncVersion();
    const info = this.contentInfo();
    if (!info.size) {
      return { ok: false, reason: this.source === "text" ? "There is nothing to seal: type the secret into the page's text box (not into the chat)." : "There is nothing to seal: pick a file on the page.", field: "content" };
    }
    if (!(this.$("sealPass").value || "")) {
      return { ok: false, reason: "No password yet: type one into the page's password field (never into the chat).", field: "password" };
    }
    if (expectedVersion !== version) {
      return { ok: false, reason: `The page changed since it was read (version ${version}, not ${expectedVersion}). Read the vault state again.`, field: "expectedVersion" };
    }
    const nameBytes = enc.encode(info.name).length;
    const est = estimate({ bytes: info.size, cell_px: this.cellPx, name_bytes: nameBytes });
    if (!est.fits_max_side) {
      return { ok: false, reason: `${fmtBytes(info.size)} does not fit at ${this.cellPx} px cells: the image would exceed ${MAX_SIDE} px. Use a smaller cell size or less content (at most ${fmtBytes(est.max_content_bytes_at_this_cell)}).`, field: "cell_px" };
    }
    return {
      ok: true,
      version,
      file_name: info.name,
      content_bytes: info.size,
      cell_px: this.cellPx,
      grid_at_most: est.grid,
      image_px_at_most: est.image_px,
      printed_side_mm_at_300dpi_at_most: est.printed_side_mm,
    };
  }

  /**
   * Seal what the visitor typed (or picked) with the page's password, verify it, and
   * show the PNG with a download link. Returns metadata only.
   */
  async seal({ expectedVersion } = {}) {
    this.say("sealMsg", "");
    const check = this.checkSeal({ expectedVersion });
    if (!check.ok) return check;
    const bytes = await this.contentBytes();
    const name = check.file_name;
    // Read the password now; it is not kept.
    const img = await encodeToGlyph({ name, bytes, password: this.$("sealPass").value, cellPx: this.cellPx });
    if (img.width > MAX_SIDE) {
      return { ok: false, reason: `The image came out ${img.width} px, over ${MAX_SIDE}. Use a smaller cell size.`, field: "cell_px" };
    }
    const contentSha = await sha256Hex(bytes);
    let png = null;
    if (hasCanvas()) png = await rgbaToPng(img);
    const glyphSha256 = await sha256Hex(png ? new Uint8Array(await png.arrayBuffer()) : img.rgba);
    // Self-check: read the glyph back (from the PNG file when there is one).
    let selfCheckOk = false;
    try {
      const pixels = png ? await blobToRgba(png) : img;
      const back = await decodeFromGlyph({ ...pixels, password: this.$("sealPass").value });
      selfCheckOk = (await sha256Hex(back.bytes)) === contentSha && back.name === name;
    } catch {
      selfCheckOk = false;
    }
    this.glyph = {
      version: check.version,
      name,
      cellPx: this.cellPx,
      rgba: img.rgba,
      width: img.width,
      height: img.height,
      layout: img.layout,
      streamBytes: img.streamBytes,
      compressed: img.compressed,
      contentBytes: bytes.length,
      contentSha, // private: compared, never returned
      png,
      pngBytes: png ? png.size : null,
      glyphSha256,
      glyphShaOf: png ? "png file" : "raw pixels (no PNG encoder here)",
      selfCheckOk,
    };
    this.renderSeal();
    return { ok: true, ...this.glyphSummary() };
  }

  renderSeal() {
    const g = this.glyph;
    if (png(g) && typeof URL !== "undefined" && URL.createObjectURL) {
      if (this.urls.seal) URL.revokeObjectURL(this.urls.seal);
      this.urls.seal = URL.createObjectURL(g.png);
      this.$("sealImg").src = this.urls.seal;
      this.$("sealDl").href = this.urls.seal;
      this.$("sealDl").setAttribute("download", `${g.name.replace(/\.[^.]+$/, "") || "backup"}.glyph.png`);
    }
    const p = printed(g.width, g.cellPx, 300);
    this.facts("sealFacts", [
      ["Content", `${g.name} · ${fmtBytes(g.contentBytes)}${g.compressed ? " (deflate helped)" : ""}`],
      ["Grid", `${g.layout.n}×${g.layout.n} cells, ${g.layout.blocks} Reed–Solomon block(s)`],
      ["Image", `${g.width}×${g.height} px${g.pngBytes ? ` · PNG ${fmtBytes(g.pngBytes)}` : ""}`],
      ["Printed at 300 dpi", `${p.side_mm} mm square (${p.side_in} in), cell ${p.cell_mm} mm`],
      ["Glyph SHA-256", g.glyphSha256],
      ["Self-check", g.selfCheckOk ? "passed: read back byte for byte" : "FAILED: do not rely on this glyph"],
    ]);
    this.$("sealResult").hidden = false;
    this.say("sealMsg", g.selfCheckOk ? "Sealed and verified. Download the PNG and keep the password somewhere else." : "Sealed, but the self-check failed.", g.selfCheckOk ? "okmsg" : "err");
  }

  /* ───────── reads on the last glyph ───────── */

  glyphOrRefusal() {
    if (!this.glyph) return { ok: false, reason: "No glyph has been sealed on this page yet.", field: "glyph" };
    if (!(this.$("sealPass").value || "")) return { ok: false, reason: "The page's password field is empty: type the password there to check the glyph.", field: "password" };
    return null;
  }

  /** Decode the last glyph with the page's password. Metadata only. */
  async verify() {
    const refusal = this.glyphOrRefusal();
    if (refusal) return refusal;
    const g = this.glyph;
    const pixels = g.png && hasCanvas() ? await blobToRgba(g.png) : g;
    try {
      const back = await decodeFromGlyph({ rgba: pixels.rgba, width: pixels.width, height: pixels.height, password: this.$("sealPass").value });
      const match = (await sha256Hex(back.bytes)) === g.contentSha;
      return { ok: true, verified: match, content_bytes: back.bytes.length, sha256_match: match, bytes_fixed: back.fixed, read_from: g.png && hasCanvas() ? "png file" : "pixels in memory" };
    } catch (err) {
      return { ok: true, verified: false, sha256_match: false, failure: failReason(err) };
    }
  }

  /** Damage a copy of the last glyph and try to read it back. The page's glyph is untouched. */
  async damageTest({ kind, level } = {}) {
    const refusal = this.glyphOrRefusal();
    if (refusal) return refusal;
    const g = this.glyph;
    const c = g.cellPx;
    let img = { rgba: g.rgba.slice(), width: g.width, height: g.height };
    let applied = "";
    if (kind === "blot") {
      if (!Number.isInteger(level) || level < 1 || level > 40) return { ok: false, reason: "For a blot, level is its side in cells, 1 to 40.", field: "level" };
      const cx = Math.floor(g.width / 2);
      const cy = Math.floor(g.height / 2);
      const s = Math.min(level * c, g.width - cx, g.height - cy);
      const [r, gg, b] = PALETTE.paper;
      for (let y = cy; y < cy + s; y++) for (let x = cx; x < cx + s; x++) {
        const p = (y * g.width + x) * 4;
        img.rgba[p] = r; img.rgba[p + 1] = gg; img.rgba[p + 2] = b;
      }
      applied = `a ${level}×${level}-cell blot of paper colour in the middle`;
    } else if (kind === "noise") {
      if (typeof level !== "number" || level < 0.1 || level > 10) return { ok: false, reason: "For noise, level is the percent of cells to repaint, 0.1 to 10.", field: "level" };
      const cells = Math.floor(g.width / c);
      const rnd = prng(20261215);
      const count = Math.round(cells * cells * (level / 100));
      for (let k = 0; k < count; k++) {
        const gx = 3 + Math.floor(rnd() * (cells - 6));
        const gy = 4 + Math.floor(rnd() * (cells - 7));
        const col = [Math.floor(rnd() * 256), Math.floor(rnd() * 256), Math.floor(rnd() * 256)];
        for (let y = gy * c; y < gy * c + c; y++) for (let x = gx * c; x < gx * c + c; x++) {
          const p = (y * g.width + x) * 4;
          img.rgba[p] = col[0]; img.rgba[p + 1] = col[1]; img.rgba[p + 2] = col[2];
        }
      }
      applied = `${count} random cells (${level}%) repainted with random colours`;
    } else if (kind === "jpeg") {
      if (!Number.isInteger(level) || level < 10 || level > 100) return { ok: false, reason: "For JPEG, level is the quality, 10 to 100.", field: "level" };
      if (!hasCanvas()) return { ok: false, reason: "The JPEG test needs a browser canvas.", field: "kind" };
      img = await jpegRoundTrip(img, level);
      applied = `re-saved as JPEG at quality ${level}`;
    } else {
      return { ok: false, reason: "kind must be blot, noise or jpeg.", field: "kind" };
    }
    try {
      const back = await decodeFromGlyph({ ...img, password: this.$("sealPass").value });
      const match = (await sha256Hex(back.bytes)) === g.contentSha;
      return { ok: true, kind, level, damage: applied, survived: match, bytes_fixed: back.fixed };
    } catch (err) {
      return { ok: true, kind, level, damage: applied, survived: false, failure: failReason(err) };
    }
  }

  /* ───────── open (page only, never an agent action) ───────── */

  async openGlyph() {
    this.say("openMsg", "");
    this.$("openResult").hidden = true;
    const pass = this.$("openPass").value || "";
    if (!this.openBlob) return this.say("openMsg", "Choose a glyph image first.", "err");
    if (!pass) return this.say("openMsg", "Type the password.", "err");
    try {
      const img = await blobToRgba(this.openBlob);
      const res = await decodeFromGlyph({ ...img, password: pass });
      if (this.urls.open) URL.revokeObjectURL(this.urls.open);
      this.urls.open = URL.createObjectURL(new Blob([res.bytes]));
      this.$("openDl").href = this.urls.open;
      this.$("openDl").setAttribute("download", res.name || "file.bin");
      const looksText = res.bytes.length < 20000 && /\.(txt|md|csv|json)$/i.test(res.name);
      this.$("openText").hidden = !looksText;
      this.$("openText").textContent = looksText ? new TextDecoder().decode(res.bytes) : "";
      this.facts("openFacts", [
        ["File", `${res.name} · ${fmtBytes(res.bytes.length)}`],
        ["File SHA-256", await sha256Hex(res.bytes)],
        ["Bytes repaired", String(res.fixed)],
        ["Grid", `${res.layout.n}×${res.layout.n}`],
      ]);
      this.$("openResult").hidden = false;
      this.say("openMsg", "Password accepted, file restored.", "okmsg");
    } catch (err) {
      this.say("openMsg", `Could not open: ${failReason(err)}.`, "err");
    }
  }

  /* ───────── helpers ───────── */

  say(id, text, kind = "") {
    const el = this.$(id);
    el.textContent = text;
    el.className = `msg ${kind}`.trim();
  }

  facts(id, rows) {
    const el = this.$(id);
    const nodes = [];
    for (const [k, v] of rows) {
      const dt = this.doc.createElement("dt");
      dt.textContent = k;
      const dd = this.doc.createElement("dd");
      dd.textContent = v;
      nodes.push(dt, dd);
    }
    el.replaceChildren(...nodes);
  }

  /** Wire the page's own controls to the same methods the assistant calls. */
  bind() {
    this.$("cellSize").addEventListener("change", () => this.setCellSize(Number(this.$("cellSize").value)));
    this.$("srcText").addEventListener("click", () => this.setSource("text"));
    this.$("srcFile").addEventListener("click", () => this.setSource("file"));
    this.$("sealText").addEventListener("input", () => this.renderInfo());
    this.$("sealFile").addEventListener("change", () => this.setFile(this.$("sealFile").files?.[0]));
    this.$("sealForm").addEventListener("submit", (e) => this.onSealSubmit(e));
    this.$("verifyBtn").addEventListener("click", () => this.onVerifyClick());
    this.$("openFile").addEventListener("change", () => {
      const f = this.$("openFile").files?.[0];
      if (f) {
        this.openBlob = f;
        this.$("openFileInfo").textContent = `${f.name} · ${fmtBytes(f.size)}`;
      }
    });
    this.$("useSample").addEventListener("click", async () => {
      this.openBlob = await (await fetch("tablichka.png")).blob();
      this.$("openFileInfo").textContent = "tablichka.png · the sample glyph above";
      this.$("openPass").value = "клинопись";
    });
    this.$("openForm").addEventListener("submit", (e) => {
      e?.preventDefault?.();
      return this.openGlyph();
    });
    this.$("cellSize").value = String(this.cellPx);
    this.renderInfo();
  }

  async onSealSubmit(e) {
    e?.preventDefault?.();
    const btn = this.$("sealBtn");
    btn.disabled = true;
    this.say("sealMsg", "Deriving the key (600,000 PBKDF2 rounds) and drawing the glyph…");
    try {
      const res = await this.seal({ expectedVersion: this.syncVersion() });
      if (!res.ok) this.say("sealMsg", res.reason, "err");
      return res;
    } finally {
      btn.disabled = false;
    }
  }

  async onVerifyClick() {
    const res = await this.verify();
    if (!res.ok) return this.say("verifyMsg", res.reason, "err");
    this.say("verifyMsg", res.verified ? `Verified: ${fmtBytes(res.content_bytes)} read back, SHA-256 matches.` : `Not verified: ${res.failure || "content differs"}.`, res.verified ? "okmsg" : "err");
    return res;
  }
}

function png(g) {
  return !!(g && g.png);
}

export class App {
  /** The one page object. */
  static page = new VaultPage(document);
}

App.page.bind();

/* Browser-only decoration: sticky call-to-action from the second screen. */
if (typeof window !== "undefined" && typeof IntersectionObserver !== "undefined") {
  const b = document.getElementById("stickyCta");
  let footIn = false;
  const upd = () => b.classList.toggle("on", window.scrollY > window.innerHeight * 0.6 && !footIn);
  new IntersectionObserver(([en]) => { footIn = en.isIntersecting; upd(); }, { threshold: 0.2 }).observe(document.getElementById("contact"));
  addEventListener("scroll", upd, { passive: true });
  upd();
  requestAnimationFrame(() => document.documentElement.classList.add("ready"));
}

export { OVERHEAD, sideFor };
