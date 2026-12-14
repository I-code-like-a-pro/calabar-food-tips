# Usage: python extract.py <clip.mp4> <out-folder>   Saves the clip as 1280x720 pictures at 30 fps and lists scene cuts.
import cv2, sys, os, numpy as np
c = cv2.VideoCapture(sys.argv[1]); fps = c.get(5); fr = []; prev = None; cuts = []
print('source', int(c.get(3)), 'x', int(c.get(4)), 'fps', fps)
while True:
    ok, f = c.read()
    if not ok: break
    f = cv2.resize(f, (1280, 720), interpolation=cv2.INTER_AREA); s = cv2.resize(f, (64, 36)).astype(int)
    if prev is not None and np.abs(s - prev).mean() > 25: cuts.append(round(len(fr) / fps, 2))
    prev = s; fr.append(f)
n = int(len(fr) / fps * 30)
for i in range(n): cv2.imwrite(os.path.join(sys.argv[2], f'{i:05d}.jpg'), fr[min(len(fr) - 1, round(i * fps / 30))], [1, 95])
print('frames', len(fr), 'seconds', round(len(fr) / fps, 2), 'saved', n, 'cuts at', cuts)
