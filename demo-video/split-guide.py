# Usage: python split-guide.py <full-voice.wav> <out.wav> [pieces-folder]
# Cuts the full Nigerian voice into sentences, adds breathing room, raises the volume, and writes timing-guide.js.
import sys, json, os, numpy as np
from scipy.io import wavfile
r, d = wavfile.read(sys.argv[1]); d = d.astype(float)
# line: the sentences in it, in seconds of the original recording
CUT = {1: [(.33, 4.38)], 2: [(4.66, 9.71), (9.90, 11.05)], 3: [(11.47, 14.73), (15.19, 17.57)], 4: [(17.76, 23.10)], 5: [(23.27, 24.29), (24.53, 27.75)],
 6: [(28.53, 30.32)], 7: [(30.84, 31.84), (32.12, 33.90), (34.24, 35.84), (36.46, 41.75), (42.00, 45.07)], 8: [(45.35, 48.20)], 9: [(48.48, 52.79)],
 10: [(53.14, 55.24), (55.66, 59.22)], 11: [(59.44, 63.16)], 12: [(63.90, 66.98)], 13: [(67.28, 69.72), (70.01, 74.44), (74.89, 77.67), (77.82, 80.16)],
 14: [(80.52, 82.46), (82.75, 85.78)], 15: [(86.02, 87.04), (87.20, 88.44), (89.03, len(d) / r)]}
GAP = {1: 1, 2: 1.5, 3: 1.5, 4: 1.8, 5: 5, 6: 7, 7: 3.5, 8: 2.5, 9: 4, 10: 2, 11: 4.5, 12: 3.5, 13: 4, 14: 2, 15: 3}   # quiet time after each line, to read the screen
IN = .65; t = 1.0; parts = []; R = []
for i, cs in CUT.items():
    say = t
    for k, (a, b) in enumerate(cs):
        x = d[max(0, int((a - .06) * r)):int((b + .07) * r)].copy(); f = int(.02 * r); x[:f] *= np.linspace(0, 1, f); x[-f:] *= np.linspace(1, 0, f)
        parts.append((t, x)); t += len(x) / r + (IN if k < len(cs) - 1 else 0)
    R.append({'id': i, 'say': round(say, 2), 'len': round(t - say, 2), 'start': 0 if i == 1 else round(say - .4, 2)}); t += GAP[i]
T = np.ceil(t); out = np.zeros(int(T * r))
for s, x in parts: out[int(s * r):int(s * r) + len(x)] += x
# raise the volume, rounding off the few loudest peaks
loud = np.sqrt((out[np.abs(out) > 100] ** 2).mean()); out = np.tanh(out * (4200 / loud) / 27000) * 27000
wavfile.write(sys.argv[2], r, out.astype(np.int16))
open('timing-guide.js', 'w').write('window.TIMING=' + json.dumps({'total': float(T), 'scenes': R}))
print('total', T, 'peak', np.abs(out).max())
for x in R: print(x)
