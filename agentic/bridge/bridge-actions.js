// The action Glyph Vault shares with other agent sites, through its action bridge.
// The build names this file in bridge/agent-manifest.json. It runs in a hidden frame on
// this site's origin, with no page: only the pure capacity math is shared. Nothing here
// can see a visitor's content, password or glyph.
import { CELL_SIZES, estimate } from "../capacity.js";

/**
 * Shares the paper-backup sizing read, so a password-manager or estate-planning site's
 * assistant can ask how big a printed glyph would be.
 */
class BridgeActions {
  /**
   * Every site on the web: estimate_capacity takes only a byte count and print settings
   * and returns arithmetic from the public codec, nothing a visitor typed.
   */
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register(BridgeActions.estimateCapacityAction());
  }

  static estimateCapacityAction() {
    return {
      // Same name and input as the page's own action, so the network's instructions fit both.
      name: "estimate_capacity",
      description: "Work out, with Glyph Vault's codec layout code, the grid, image pixels and printed size of a paper backup glyph for content of a given size, whether it fits the 4096 px limit and one sheet of paper, and the most bytes each cell size holds. Changes nothing. The result is an upper bound (text often compresses). Sealing happens only on Glyph Vault's own page.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["bytes"],
        properties: {
          bytes: { type: "integer", minimum: 0, maximum: 2000000, description: "Content size in bytes (one ASCII character is one byte)." },
          cell_px: { type: "integer", enum: CELL_SIZES, description: "Image pixels per cell. Default 6." },
          dpi: { type: "integer", minimum: 72, maximum: 1200, description: "Printer resolution. Default 300." },
          paper: { type: "string", enum: ["a4", "letter"], description: "Paper size. Default a4." },
        },
      },
      execute: (args) => estimate(args),
    };
  }
}

export const registerActions = BridgeActions.registerActions;
