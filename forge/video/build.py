#!/usr/bin/env python3
"""Assemble the demo video from recorded scenes (record.mjs) and narration (voice.py).

Each scene: screencast frames (variable frame rate, ffconcat) -> 30 fps, narration starts 0.5 s into the scene.
Subtitles come from the edge-tts timings, long cues are split by length; burned in and exported as SRT for YouTube.
Usage: python3 video/build.py  ->  video/out/glyph-vault-demo.mp4 (+ .srt)
"""
import json, pathlib, re, subprocess

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE / 'out'
FINAL = OUT / 'glyph-vault-demo.mp4'
LEAD = 0.5
W, H = 1440, 900


def run(cmd):
    subprocess.run(cmd, check=True)


def srt_time(s):
    h, m, rest = s.split(':'); sec, ms = rest.split(',')
    return int(h) * 3600 + int(m) * 60 + int(sec) + int(ms) / 1000


def read_srt(p):
    cues = []
    for block in p.read_text().strip().split('\n\n'):
        lines = block.strip().splitlines()
        if len(lines) < 3: continue
        a, b = [srt_time(x.strip()) for x in lines[1].split('-->')]
        cues.append((a, b, ' '.join(lines[2:]).strip()))
    return cues


def split_cue(a, b, text, limit=84):
    """Split a long cue into balanced parts of at most `limit` characters, timed by length."""
    import math
    words = text.split(); n = max(1, math.ceil(len(text) / limit)); parts = []
    while True:
        target = len(text) / n; parts, cur = [], ''
        for w in words:
            if cur and len(cur) + 1 + len(w) > target + 6 and len(parts) < n - 1:
                parts.append(cur); cur = w
            else:
                cur = f'{cur} {w}'.strip()
        parts.append(cur)
        if max(len(p) for p in parts) <= limit or n > 6: break
        n += 1
    total = sum(len(p) for p in parts); t = a; out = []
    for p in parts:
        d = (b - a) * len(p) / total; out.append((t, t + d, p)); t += d
    return out


def ts(t, sep='.'):
    if sep == ',':
        ms = int(round(t * 1000)); return f'{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}'
    cs = int(round(t * 100)); return f'{cs // 360000}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}'


def main():
    scenes = json.loads((HERE / 'narration.json').read_text())
    clips, cues, offset = [], [], 0.0
    for s in scenes:
        sid = s['id']; d = OUT / 'scenes' / sid
        meta = json.loads((d / 'meta.json').read_text()); dur = meta['seconds']
        clip = OUT / 'clips' / f'{sid}.mp4'; clip.parent.mkdir(exist_ok=True)
        run(['ffmpeg', '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', str(d / 'list.ffconcat'),
             '-i', str(OUT / 'voice' / f'{sid}.mp3'),
             '-filter_complex', f'[0:v]scale={W}:{H}:flags=lanczos,fps=30,format=yuv420p,trim=0:{dur:.3f},setpts=PTS-STARTPTS[v];'
                                f'[1:a]aresample=48000,adelay={int(LEAD * 1000)}:all=1,apad,atrim=0:{dur:.3f}[a]',
             '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-c:a', 'aac', '-b:a', '160k',
             '-t', f'{dur:.3f}', str(clip)])
        for a, b, text in read_srt(OUT / 'voice' / f'{sid}.srt'):
            cues += split_cue(offset + LEAD + a, offset + LEAD + b, text)
        clips.append(clip); offset += dur
    lst = OUT / 'clips' / 'list.txt'; lst.write_text(''.join(f"file '{c.name}'\n" for c in clips))
    joined = OUT / 'clips' / 'joined.mp4'
    run(['ffmpeg', '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', str(lst), '-c', 'copy', str(joined)])
    # no overlapping cues
    cues.sort(); fixed = []
    for i, (a, b, t) in enumerate(cues):
        if i + 1 < len(cues): b = min(b, cues[i + 1][0] - 0.02)
        fixed.append((a, b, t))
    (OUT / 'glyph-vault-demo.srt').write_text(''.join(f'{i + 1}\n{ts(a, ",")} --> {ts(b, ",")}\n{t}\n\n' for i, (a, b, t) in enumerate(fixed)))
    ass = OUT / 'subs.ass'
    ass.write_text('[Script Info]\nScriptType: v4.00+\nPlayResX: 1440\nPlayResY: 900\nWrapStyle: 0\n\n[V4+ Styles]\n'
                   'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n'
                   'Style: Default,Noto Sans,30,&H00FFFFFF,&H00FFFFFF,&H00181A21,&H9A181A21,0,0,0,0,100,100,0,0,3,10,0,2,120,120,34,1\n\n'
                   '[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n'
                   + ''.join(f'Dialogue: 0,{ts(a)},{ts(b)},Default,,0,0,0,,{t.replace(chr(10), " ")}\n' for a, b, t in fixed))
    run(['ffmpeg', '-y', '-v', 'error', '-i', str(joined), '-vf', f'ass={ass}', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19',
         '-c:a', 'copy', '-movflags', '+faststart', str(FINAL)])
    print(FINAL, f'{offset:.1f} s')


if __name__ == '__main__':
    main()
