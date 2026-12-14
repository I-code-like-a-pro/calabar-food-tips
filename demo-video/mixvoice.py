# Usage: python mixvoice.py <voice-folder> <out.wav>   Places each spoken line at its scene start in a 40 s track.
import wave, sys, numpy as np
at = {1: .2, 2: 5.6, 3: 10.4, 4: 15.4, 5: 28.0, 6: 32.4}; out = None
for k, t in at.items():
    w = wave.open(f'{sys.argv[1]}/v{k}.wav'); r = w.getframerate(); assert w.getnchannels() == 1 and w.getsampwidth() == 2
    d = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)
    loud = np.nonzero(np.abs(d) > 300)[0]; d = d[loud[0]:loud[-1] + r // 20]
    if out is None: out = np.zeros(40 * r, np.int16)
    s = int(t * r); assert s + len(d) <= len(out) and not out[s:s + len(d)].any(), f'line {k} overlaps'
    out[s:s + len(d)] = d; print(k, 'from', t, 'to', round(t + len(d) / r, 2))
w = wave.open(sys.argv[2], 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(r); w.writeframes(out.tobytes()); w.close()
