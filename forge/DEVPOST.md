# Devpost submission: Glyph Vault for Confluence and Jira

Second entry of the same entrant (Devpost account ctmakc) in Codegeist 2026. The first entry, Change Evidence Guardian, is a Jira compliance checker with a Rovo agent and MCP tools; this one is a browser-side encryption tool for attachments with no backend, so the two share no code, module or use case.

## Project name

Glyph Vault for Confluence and Jira

## Elevator pitch

Seal a password or a small file into a picture with a passphrase, attach it to a Confluence page or Jira issue, and open it in the browser. Atlassian stores only the image.

## About the project

### Inspiration

Handover pages in team wikis share a weak spot, since somebody pastes the client’s Instagram password or the payroll recovery codes straight into the page or a ticket comment, where page history, search and exports keep it long after the handover is over. Around four thousand years ago merchants in Mesopotamia and Anatolia solved a similar problem with clay, as they wrapped a contract tablet in a clay envelope, rolled their seals over it and left it closed until someone had a reason to break it. Glyph Vault takes that old habit into Confluence and Jira, where the envelope is a picture of coloured wedges and the seal is a passphrase that never touches the server.

### What it does

On a Confluence page the Glyph Vault macro has two tabs. In the Seal tab a person types the secret or picks a file of up to about 190 KB, enters a passphrase twice and presses Seal into glyph, after which the macro draws a PNG of triangles in four inks and attaches it to the page with one click. In the Open tab anyone who can see the page selects a glyph from the page attachments, sees the exact picture Atlassian stores, types the passphrase and gets the text back, or a Save file button for a file, while a wrong passphrase is refused. The same two tabs run as a Jira issue panel, so the payroll recovery codes for a new finance lead can travel on the issue that tracks the handover.

The secret and the passphrase stay inside the app frame in the browser. Atlassian receives a PNG attachment through its own REST API, stored under the page or issue permissions like any other file, and that picture reads as noise without the passphrase. A downloaded glyph can also be opened from a computer file, which helps when it has been forwarded or re-compressed on the way.

### How we built it

The app is a Forge Custom UI with two modules, a Confluence `macro` and a `jira:issuePanel`, which share one static resource. The codec is the same dependency-free JavaScript module that runs our public page glyph.mmix.biz: PBKDF2-SHA256 with 600,000 iterations derives a key, AES-256-GCM seals the file name and bytes with the 40-byte header bound as additional data, and the stream is cut into interleaved Reed–Solomon blocks of up to 255 bytes with 32 parity bytes each. Every cell carries 4 bits as one of four inks times four triangle orientations, a calibration row teaches the reader the colours, and a dashed frame tells it the grid size. The Forge app adds the Atlassian side, as it lists, uploads and downloads attachments through `@forge/bridge` (`requestConfluence` and `requestJira`) on behalf of the signed-in user, follows the host theme with design tokens and bundles everything with esbuild into a single module.

The app has no backend functions, no storage and no egress, and `forge eligibility` reports the production version as eligible for Runs on Atlassian.

### Challenges we ran into

`@forge/bridge` throws as soon as it loads outside a product frame, so we import it lazily and give the UI an in-memory attachment store, which lets the whole seal, attach and open flow run under an automated browser test without Atlassian. The Confluence attachments API can lag a few seconds behind an upload, so a freshly attached glyph is kept in the list until the search catches up. Uploads go through the bridge’s multipart support, which needed the file field to be named exactly `file`.

### Accomplishments that we’re proud of

The app works end to end on a real Confluence and Jira Cloud site: a text secret sealed in the macro, attached, refused with a wrong passphrase and opened with the right one, and a binary file sealed in the Jira panel and saved back byte for byte. It needs no server of its own, so there is nothing for us to run, patch or breach.

### What we learned

Forge Custom UI is a good home for client-side cryptography, since WebCrypto, canvas and DecompressionStream all work inside the frame and the bridge already carries files both ways.

### What’s next

We plan to add reading a glyph from a phone camera photo, a passphrase strength meter, a Confluence page-tree view that finds every glyph in a space, and a Marketplace listing.

## Built with

forge, custom-ui, javascript, webcrypto, aes-gcm, reed-solomon, esbuild, confluence, jira

## Try it out

- Source: https://github.com/ctmakc/glyph-vault (folder `forge/`)
- Codec demo outside Atlassian: https://glyph.mmix.biz

## Installation link

INSTALL_URL

## Testing instructions

1. Open the installation link as a site admin and install Glyph Vault on your Confluence and Jira Cloud site (two products, one link). The app needs no configuration, keys or external accounts.
2. Confluence: open or create a page, type `/Glyph Vault` in the editor, insert the macro and publish the page. In the Seal tab keep Text, type any secret, enter a passphrase of at least 8 characters twice, press Seal into glyph, then Attach to this page.
3. Switch to the Open tab, select the `.glyph.png` attachment, type a wrong passphrase and press Open glyph (it is refused), then type the right one (the secret appears). The page attachments now hold only the PNG.
4. Jira: open any issue, press the apps button under the summary and choose Glyph Vault. Choose File, pick a small file, seal it, attach it to the issue, then open it in the Open tab and press Save file. The saved file matches the original.
5. Optional robustness check: press Download PNG, re-save the picture as JPEG at high quality in any editor, then use “Or open a PNG from your computer” in the Open tab.

## How the project meets the technology requirement

Glyph Vault is a Forge app with a manifest and two Forge modules, a Confluence `macro` and a `jira:issuePanel`, both built with Custom UI and deployed to the Forge platform. It integrates with Confluence and Jira through the product REST APIs via `@forge/bridge`, and it runs entirely on Atlassian infrastructure with no egress.

## Category

Apps for Business Teams

## Bonus prizes

None selected.

## Video

VIDEO_URL
