#!/bin/bash
set -e
node_modules/.bin/remotion render AutoBrief out/$1.mp4 --browser-executable="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --gl=angle --timeout=110000 --scale=$2 --concurrency=2 --muted --x264-preset=veryfast --crf=17 --jpeg-quality=95
