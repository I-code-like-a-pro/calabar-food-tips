# Usage: python mix60.py <script.json> <voice-folder> <out.wav> <seconds>   Places each spoken line at its start time.
import wave, sys, json, numpy as np
lines = json.load(open(sys.argv[1], encoding='utf-8')); T = float(sys.argv[4]); out = None; last = 0
for x in lines:
    w = wave.open(f"{sys.argv[2]}/v{x['id']}.wav"); r = w.getframerate()
    d = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16); k = np.nonzero(np.abs(d) > 300)[0]; d = d[k[0]:k[-1] + r // 20]
    if out is None: out = np.zeros(int(T * r), np.int16)
    s = int(x['at'] * r); e = x['at'] + len(d) / r
    print(x['id'], x['at'], '->', round(e, 2), 'gap before', round(x['at'] - last, 2)); last = e
    assert s + len(d) <= len(out) and not out[s:s + len(d)].any(), 'overlap'
    out[s:s + len(d)] = d
w = wave.open(sys.argv[3], 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(r); w.writeframes(out.tobytes()); w.close()
