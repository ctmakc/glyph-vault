# Glyph Vault: paper backups your agent can plan, but never read

An open agentic website (Worldwide Agentic Web MVP spec, built with the `agentify-website` skill) for
[Glyph Vault](https://glyph.mmix.biz), the open-source (Apache-2.0) codec that turns a file or text plus a
password into a printable PNG of coloured triangles: PBKDF2-SHA256 (600,000 rounds) → AES-256-GCM →
interleaved Reed–Solomon → 4 bits per cell, and back from a PNG or a JPEG scan.

Network URL: `https://glyph-agents.mmix.biz/glyph_vault` (site root = this folder).

## Use case
Planning an offline paper backup kit: 2FA recovery codes, a seed phrase, instructions for heirs. The assistant
estimates capacity and printed size for the visitor's printer and paper, picks the cell size, seals what the
visitor typed **into the page**, verifies the round trip, damage-tests the real glyph, and drafts plain-English
recovery instructions for whoever opens it later.

## Private context (the point)
The secret and the password never reach the model. They live only in the page's own text box / file picker and
password field. No action takes them as arguments or returns them: actions return byte counts, grid size, image
size, a SHA-256 of the glyph image (ciphertext) and ok/fail. The tests type a secret and a password into the page
and assert that no result, refusal or dialog contains either. The agent is told to never ask for, repeat or quote
them, and to send people back to the page fields if they paste one into the chat.
What *does* go to the visitor's LLM provider: their chat messages and that metadata.

## Agents and actions
`glyph_vault.hocon` (source of truth) → `glyph_vault.network.json` (generated).

- `glyph_vault_guide` (front agent): all `website_*` tools.
- `recovery_instructions_writer` (no tools): drafts the heir's instructions from metadata only (separate workflow).

| Action | Effect | What it does (page method in `vault.js`) |
| --- | --- | --- |
| `get_vault_state` | read | version, content bytes, file name, cell size, `password_set` (boolean), last glyph summary, tested limits (`getState`) |
| `estimate_capacity` | read | grid, image px, printed mm/in at a dpi, fits 4096 px / one A4 or Letter sheet, max bytes per cell size, from the codec's own layout code (`capacity.js`) |
| `set_cell_size` | write | sets 4, 6 or 10 px (`setCellSize`) |
| `seal_glyph` | irreversible | seals the page content with the page password after the visitor confirms a dialog (bytes, cell size, output size); refuses with no content, no password or a stale version (`checkSeal` + `seal`) |
| `verify_glyph` | read | decodes the last glyph (from the PNG file in a browser) with the page password: verified, size, SHA-256 match (`verify`) |
| `damage_test` | read | blot / random-cell noise / JPEG re-save on a copy, then decode: survived, bytes repaired (`damageTest`) |

Not supported (the agent says so): camera reading, cloud storage or sending, seeing the content, recovering a lost password.

Shared with other agent sites through `bridge/bridge-actions.js`: `estimate_capacity` only, `callerOrigins: ["*"]`
(public arithmetic, no visitor data), so a password-manager or estate-planning site's assistant can size a paper
backup. Calling sites get no other tools; sealing happens only on this page. This site calls no partners.

Model calls: BYOK (Otari by default, OpenRouter / OpenAI / Anthropic / Groq / Gemini in settings), browser-only, no server.
`write` actions run without a dialog (runtime gap vs. spec §3.1); only `seal_glyph` asks first.

## Files
`index.html`, `style.css`, `vault.js` (page object `App.page`), `capacity.js`, `codec.js` (unchanged copy from `site/`),
`site.js` (assistant mount + seal dialog), `site-actions.js`, `glyph_vault.hocon`, generated `glyph_vault.network.json`,
`agent-manifest.json`, `links.json`, generated `agent-mcp.json` and `.well-known/nsdeploy*.json`, `bridge/` (generated
`action-bridge.html` + `agent-manifest.json`, hand-written `bridge-actions.js`), `runtime/` (skill runtime, unchanged),
`tests/`, `_headers` (CORS on public agent files, sandbox-worker CSP, page CSP). Deploy config: `../wrangler.agentic.jsonc`.

## Run and test (from the worktree root, Node 22, SKILL_DIR = the agentify-website skill folder)
```shell
node SKILL_DIR/scripts/build_network.mjs agentic/glyph_vault.hocon --manifest agentic/agent-manifest.json --check
node --test "agentic/tests/*.test.mjs"
node SKILL_DIR/scripts/serve_site.mjs agentic --port 8093
node SKILL_DIR/scripts/check_partner.mjs http://127.0.0.1:8093/glyph_vault
```
To try it live, add your own key in **AI model settings** (a low-limit key on localhost); afterwards delete the saved setup and close the tab.

## Built during the submission period
The codec existed before (Russian site glyph.mmix.biz). Built for this challenge: this whole agentic layer (network,
six site actions, private-context design, confirmation dialog, bridge share of `estimate_capacity`), the English UI,
the `capacity.js` print planner, the damage-test action (blot / noise / JPEG on the visitor's real glyph), the tests.
Finding from it: a short secret fits one Reed–Solomon block and does not survive a 6×6 blot that an 8,000-byte glyph does,
so the agent tests the real glyph instead of quoting general limits.
