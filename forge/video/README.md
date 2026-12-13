# Demo video

`voice.py` synthesizes `narration.json` with edge-tts, `record.mjs` records each scene on a live Atlassian site with a CDP screencast (page pixels only, a drawn cursor), and `build.py` joins scenes, narration and burned-in subtitles into `out/glyph-vault-demo.mp4` with an SRT for YouTube. `assets.mjs` draws the card glyph with the real codec.

```
python3 video/voice.py
PNGJS=<path to pngjs> node video/assets.mjs
STATE=<storageState.json> SITE=https://<site>.atlassian.net PAGE_ID=<page id> ISSUE=<KEY-1> node video/record.mjs [scene ...]
python3 video/build.py
```

Every scene checks its own result while recording: the Confluence round trip, the Jira file round trip (bytes compared) and the damaged JPEG copy.
