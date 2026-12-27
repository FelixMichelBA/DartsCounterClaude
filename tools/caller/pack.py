"""Packt out/*.wav als MP3 in audio/caller.bin und schreibt das Verzeichnis audio/caller.json."""
import json, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from gen import KEYS

out = Path(sys.argv[1])
target = Path(__file__).parents[2] / 'audio'

def mp3(key):
    return subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', out / f"{key.replace(':', '_')}.wav", '-ac', '1',
        '-ar', '24000', '-c:a', 'libmp3lame', '-b:a', '32k', '-map_metadata', '-1', '-id3v2_version', '0', '-f', 'mp3', '-'],
        check=True, capture_output=True).stdout

with ThreadPoolExecutor(4) as pool:
    parts = list(pool.map(mp3, KEYS))
index, position = {}, 0
for key, part in zip(KEYS, parts):
    index[key] = [position, len(part)]
    position += len(part)
target.mkdir(exist_ok=True)
(target / 'caller.bin').write_bytes(b''.join(parts))
(target / 'caller.json').write_text(json.dumps(index, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
print(len(KEYS), 'Ansagen,', round(position / 1e6, 1), 'MB')
