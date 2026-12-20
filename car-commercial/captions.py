import json
segments=[]
def stamp(t):
 ms=round(t*1000)
 return f'00:{ms//60000:02}:{ms//1000%60:02},{ms%1000:03}'
with open('out/AutoBrief.en.srt','w') as out, open('out/Storyboard.md','w') as doc:
 print('# AutoBrief | 90 seconds · English\n\n1080 × 1920 · 30 fps · H.264\n\nOriginal stills, project GLBs, English browser captures, simulated history and payment, synthetic Andrew narration, original electronic score and effects.\n',file=doc)
 shots=['Mountain wide / wheel detail at 3.8 / driver at 7','Amber warning / stop at 13 / open hood at 16','Phone at 20 / app at 22 / problem at 25 / upload at 28','Arc around engine and separate assemblies','Sedan / crossover at 39.67 / minivan at 42.33','Support composer / submitted question and answer','Push in on the answer / inspection reminder','Shopping scenario / VIN input / lookup','Salvage and auction timeline with front impact','Driver and mechanic access matrix','Simulated invoice / confirmation at 80.5','Driver with phone / brand at 86']
 for (a,b,title,line),(t,d),shot in zip(json.load(open('script.json')),json.load(open('src/times.json')),shots):
  print(f'## {a}–{b}s · {title}\n\n{shot}\n\nVO — {line}\n',file=doc)
  words=line.split(); start=0; p=0
  while words:
   k=min(8,len(words))
   while len(' '.join(words[:k]))>45:k-=1
   k=next((j for j in range(3,k+1) if words[j-1][-1] in '.?,!' and len(words)-j!=1),k)
   if len(words)-k==1:k-=1
   s=' '.join(words[:k]);words=words[k:];p+=len(s)+1
   end=p/(len(line)+1)
   x=t+d*start;y=t+d*end
   segments.append([x,y,s]); print(len(segments),stamp(x)+' --> '+stamp(y),s,'',sep='\n',file=out);start=end
json.dump(segments,open('src/caps.json','w'))
