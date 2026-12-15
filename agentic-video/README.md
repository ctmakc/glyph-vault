# Demo video: Glyph Vault agentic edition (Open Agentic Web Challenge)

A screen recording of the agentic site (`../agentic/`) in headless Chromium, with a **live model**: every chat
answer, tool call, confirmation dialog and verification result in the video comes from a real model run on the
page. Nothing in the chat is scripted. The narration is synthesized (edge-tts, voice en-US-AndrewNeural).

## How the model is connected
The page's settings get a saved setup (as **AI model settings → Save and start** would store it) whose provider URL
is the made-up host `https://llm.local.test/v1`. Playwright routes that host (`llm-route.mjs`): each request is
forwarded from Node to our local OpenAI-compatible router (`http://127.0.0.1:8377/v1`) and answered with CORS
headers. The recorded take used the router's model `minimax-m3.1-flash`; the router served its calls with
qwen/qwen3.8-27b, openai/gpt-oss-120b and solar-pro4 (the page's green "real LLM" badge names the model of each
reply). With `minimax-m3` (MiniMaxAI/MiniMax-M3) planning, verifying and damage tests worked, but in about half
the takes the model answered "sealed" without calling `seal_glyph` at all; those takes were rejected. `out/llm-log.json` keeps what the model
called and answered in the recorded take. `record.mjs` rejects a take in which the model did not call the tools
the narration describes; `take.sh` records again (up to 4 times).

The content sealed in the video is an obviously fake sample (made-up codes, the BIP-39 test-vector phrase).

## Steps (Node 22, from this folder)
```shell
node <agentify-website skill>/scripts/serve_site.mjs ../agentic --port 8094   # local copy of the site, no CSP
python3 voice.py                      # narration.json -> out/voice/<scene>.mp3 + .srt, prints durations
MODEL=minimax-m3.1-flash ./take.sh            # out/scenes/<scene>/ frames + ffconcat, out/gallery/*.png, out/llm-log.json
node probe.mjs "<question>"           # optional: one chat turn, prints the model and tool calls
python3 build.py                      # out/glyph-vault-agentic-demo.mp4 + .srt
```

Each scene lasts at least as long as its narration. When the live model took longer than the narration, `build.py`
plays that scene faster to fit (at most ×3) and shows a "Live model run, sped up ×N" badge while it plays.
The closing scene opens the published files on https://glyph-agents.mmix.biz/ (network JSON, bridge actions).
Set `PLAYWRIGHT=<path to the playwright package>` if the default path in the scripts does not exist.
