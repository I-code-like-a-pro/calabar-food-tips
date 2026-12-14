# Usage: python timing.py <script.json> <voice-folder> <total-seconds> <out.wav>
# Reads how long each spoken line is, spaces the lines to fill the total time, writes timing.js and the joined voice.
import wave, sys, json, numpy as np
L = json.load(open(sys.argv[1], encoding='utf-8')); T = float(sys.argv[3]); A = []
for x in L:
    w = wave.open(f"{sys.argv[2]}/v{x['id']}.wav"); r = w.getframerate(); d = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)
    k = np.nonzero(np.abs(d) > 300)[0]; A.append(d[k[0]:k[-1] + r // 20])
talk = sum(len(d) for d in A) / r; end = 2.5; gap = (T - talk - .5 - end) / (len(L) - 1)
print('talking', round(talk, 1), 's, gap between lines', round(gap, 2), 's'); assert gap > .5, 'script too long'
out = np.zeros(int(T * r), np.int16); t = .5; R = []
for x, d in zip(L, A):
    s = int(t * r); out[s:s + len(d)] = d; R.append({'id': x['id'], 'say': round(t, 2), 'len': round(len(d) / r, 2)}); t += len(d) / r + gap
for i, x in enumerate(R): x['start'] = 0 if i == 0 else round(x['say'] - min(.6, gap / 2), 2)
open('timing.js', 'w').write('window.TIMING=' + json.dumps({'total': T, 'scenes': R}))
w = wave.open(sys.argv[4], 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(r); w.writeframes(out.tobytes()); w.close()
for x in R: print(x)
