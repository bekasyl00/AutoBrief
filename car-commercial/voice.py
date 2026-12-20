import json,subprocess,concurrent.futures
def voice(item):
 i,(_,_,_,line)=item
 for attempt in range(3):
  if not subprocess.call(['/tmp/voiceab/bin/edge-tts','--voice','en-US-AndrewNeural','--rate=+4%','--text',line.replace('Zcash','Zee Cash'),'--write-media',f'/tmp/voice{i}.mp3']):break
with concurrent.futures.ThreadPoolExecutor(3) as pool:list(pool.map(voice,enumerate(json.load(open('script.json')))))
