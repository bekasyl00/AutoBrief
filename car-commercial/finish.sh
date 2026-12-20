#!/bin/bash
set -e
ffmpeg -loglevel error -y -i out/silent.mp4 -i public/master.wav -map 0:v -map 1:a -c:v copy -af loudnorm=I=-16:TP=-1.5:LRA=9 -ar 48000 -c:a aac -b:a 192k -t 90 -metadata title="AutoBrief | Know your car better" -metadata comment="$(cat out/Vehicle-credits.txt)" -movflags +faststart out/AutoBrief-EN.mp4
ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate,duration,nb_frames out/AutoBrief-EN.mp4
ffmpeg -loglevel error -y -i out/AutoBrief-EN.mp4 -vf 'fps=1/3,scale=180:320,tile=6x5' -frames:v 1 out/Storyboard.jpg
