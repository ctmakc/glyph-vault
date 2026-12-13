# Glyph Vault for Confluence and Jira: privacy policy

Last updated: 13 December 2026.

Glyph Vault is a Forge app that runs inside your Atlassian site. This policy covers the app only.

## What the app processes

- The secret text or file you choose to seal, and the password you type. Both are processed only in your browser, inside the app's frame. They are never sent to Atlassian, to the developer or to anyone else.
- The sealed PNG picture. When you press "Attach", the browser uploads the picture to the current Confluence page or Jira issue through Atlassian's own REST API, as you. It is stored by Atlassian like any other attachment, under your site's permissions and retention rules.
- When you open a glyph, the browser downloads the attachment through the same API and decrypts it in the frame. The decrypted content stays in that browser tab until you close it, press "Hide" or "Forget".

## What the app does not do

- It has no backend functions, no storage of its own and no outbound network access (no egress in the manifest). Atlassian reports it as eligible for "Runs on Atlassian".
- It collects no analytics, no logs of your content and no personal data. The developer cannot see your secrets, passwords or pictures.

## Contact

Maksym Stepanenko, ctmakc@gmail.com. Source code: github.com/ctmakc/glyph-vault (Apache-2.0).
