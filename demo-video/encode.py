# Usage: python encode.py <frames-dir> <out.mp4>   Joins frames into an H.264 video at 30 fps.
import cv2, sys, glob, os
fs = sorted(glob.glob(os.path.join(sys.argv[1], '[0-9]*.jpg')))
w = cv2.VideoWriter(sys.argv[2], cv2.CAP_MSMF, cv2.VideoWriter_fourcc(*'H264'), 30, (1280, 720))
assert w.isOpened(), 'no H.264 encoder'
for f in fs: w.write(cv2.imread(f))
w.release()
c = cv2.VideoCapture(sys.argv[2]); n = 0
while c.read()[0]: n += 1
cc = int(c.get(cv2.CAP_PROP_FOURCC)).to_bytes(4, 'little')
print(len(fs), 'frames in;', n, 'read back; codec', cc, 'fps', c.get(cv2.CAP_PROP_FPS), 'bytes', os.path.getsize(sys.argv[2]))
