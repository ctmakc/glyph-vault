// Registers Glyph Vault's operations with the agent runtime. Only the names in
// agent-manifest.json "actions.agentTools" become model tools, called website_<name>.
// Every action wraps a method of App.page in vault.js; no business rule lives here.
// No action returns the password or the content: only sizes, grid, hashes of the glyph
// image and pass/fail.
import { App } from "./vault.js";
import { CELL_SIZES } from "./capacity.js";

const NO_ARGS = { type: "object", properties: {}, additionalProperties: false };

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.getVaultState());
    actions.register(SiteActions.estimateCapacity());
    actions.register(SiteActions.setCellSize());
    actions.register(SiteActions.sealGlyph());
    actions.register(SiteActions.verifyGlyph());
    actions.register(SiteActions.damageTest());
  }

  static getVaultState() {
    return {
      name: "get_vault_state",
      description: "Read the page: version, how many bytes the visitor typed or picked (never the content), file name, cell size and allowed sizes, whether a password is typed (true/false only), the last glyph (grid, image px, sealed bytes, glyph SHA-256, self-check), tested damage limits and links. Call it before answering about the visitor's backup, and again in each turn that needs it: the visitor also uses the page.",
      effect: "read",
      inputSchema: NO_ARGS,
      execute: () => App.page.getState(),
    };
  }

  static estimateCapacity() {
    return {
      name: "estimate_capacity",
      description: "Work out, with the codec's own layout code, the grid, image pixels and printed size for content of a given size, whether it fits the 4096 px limit and one sheet of paper, the most bytes each cell size holds, and the same for every cell size. Changes nothing. Use it to plan before anything is typed; the result is an upper bound (text often compresses).",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["bytes"],
        properties: {
          bytes: { type: "integer", minimum: 0, maximum: 2000000, description: "Content size in bytes: from website_get_vault_state, or estimated from what the visitor describes (one ASCII character is one byte)." },
          cell_px: { type: "integer", enum: CELL_SIZES, description: "Image pixels per cell. Default 6." },
          dpi: { type: "integer", minimum: 72, maximum: 1200, description: "Printer resolution the visitor gave. Default 300." },
          paper: { type: "string", enum: ["a4", "letter"], description: "Paper size. Default a4." },
        },
      },
      execute: (args) => App.page.estimateCapacity(args),
    };
  }

  static setCellSize() {
    return {
      name: "set_cell_size",
      description: "Set the page's cell size. Call it only when the visitor asks, or agrees to a size you proposed. Larger cells print and scan more reliably; smaller ones hold more. Returns the new version and capacity, or ok false with a reason.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["cell_px"],
        properties: {
          cell_px: { type: "integer", enum: CELL_SIZES, description: "Image pixels per cell." },
        },
      },
      execute: (args) => App.page.setCellSize(args.cell_px),
    };
  }

  static sealGlyph() {
    return {
      name: "seal_glyph",
      description: "Seal what the visitor typed in the page's text box (or the file they picked) with the password in the page's password field, show the PNG for download and self-check it. You never see or pass the content or password. In the turn you call it, first call website_get_vault_state and wait for its result: pass its version. The browser asks the visitor to confirm. Refuses when the page has no content or no password, or the version is stale. Returns metadata only.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["expectedVersion"],
        properties: {
          expectedVersion: { type: "integer", minimum: 0, description: "The version from website_get_vault_state in this turn, or from website_set_cell_size if called after it." },
        },
      },
      execute: (args) => App.page.seal(args),
    };
  }

  static verifyGlyph() {
    return {
      name: "verify_glyph",
      description: "Read the last sealed glyph back with the password now in the page's field and compare it with what was sealed. Returns verified true/false, size, whether the SHA-256 matches and bytes repaired; never the content. Changes nothing.",
      effect: "read",
      inputSchema: NO_ARGS,
      execute: () => App.page.verify(),
    };
  }

  static damageTest() {
    return {
      name: "damage_test",
      description: "Damage a copy of the last glyph and try to read it back with the page's password: blot (level = side in cells, 1-40, painted in the middle), noise (level = percent of cells repainted at random, 0.1-10) or jpeg (level = quality 10-100, browser only). Returns survived true/false and bytes repaired. Small glyphs have one Reed-Solomon block (at most 16 bad bytes) and tolerate less than large ones, so test the real glyph instead of quoting general limits. The page's glyph is not changed.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "level"],
        properties: {
          kind: { type: "string", enum: ["blot", "noise", "jpeg"], description: "Kind of damage." },
          level: { type: "number", minimum: 0.1, maximum: 100, description: "Blot side in cells, noise percent, or JPEG quality." },
        },
      },
      execute: (args) => App.page.damageTest(args),
    };
  }
}

export const registerActions = SiteActions.registerActions;
