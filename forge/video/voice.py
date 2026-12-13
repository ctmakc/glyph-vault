#!/usr/bin/env python3
"""Synthesize narration.json with edge-tts (retries: the service drops some requests), print durations."""
import json, subprocess, sys, time, pathlib
HERE = pathlib.Path(__file__).parent; OUT = HERE / 'out' / 'voice'; OUT.mkdir(parents=True, exist_ok=True)
VOICE = sys.argv[1] if len(sys.argv) > 1 else 'en-US-AndrewNeural'
for s in json.load(open(HERE / 'narration.json')):
    mp3, srt = OUT / f"{s['id']}.mp3", OUT / f"{s['id']}.srt"
    if mp3.exists() and mp3.stat().st_size > 1000 and srt.exists():
        pass
    else:
        for i in range(12):
            r = subprocess.run(['/data/venvs/edge-tts/bin/edge-tts', '--voice', VOICE, '--rate=+4%', '--text', s['text'],
                                '--write-media', str(mp3), '--write-subtitles', str(srt)], capture_output=True, text=True)
            if r.returncode == 0: break
            time.sleep(2)
        else:
            sys.exit(f"{s['id']}: edge-tts failed 12 times")
    d = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(mp3)], capture_output=True, text=True).stdout.strip()
    print(s['id'], d)
