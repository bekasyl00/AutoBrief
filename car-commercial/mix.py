import numpy as n, json,subprocess,wave
R=44100
mix=n.zeros((90*R,2))
rng=n.random.default_rng(92)
def put(at,x,pan=0):
 a=int(at*R);b=min(len(mix),a+len(x));mix[a:b]+=x[:b-a,None]*n.array([1-pan,1+pan])
def tone(at,hz,length,gain,release,pan=0,attack=.008):
 t=n.arange(int(R*length))/R
 x=n.sin(6.2831853*hz*t)*n.exp(-t/release)*n.minimum(1,t/attack)*n.minimum(1,(length-t)*10)
 put(at,gain*x,pan)
def wind(at,dur,level,span):
 t=n.arange(int(R*dur))/R
 x=n.interp(t,n.arange(0,dur,span),rng.normal(size=len(n.arange(0,dur,span))))
 put(at,x*level*n.sin(n.pi*t/dur)**2)
for bar in range(36):
 at=bar*2.5; root=[38,34,41,36][bar%4]
 if bar in range(4,8):root=35
 for j,k in enumerate([0,7,12,15 if root==38 else 16,26]):
  f=440*2**((root+k-69)/12)
  for detune in [.998,1.002]:tone(at,f*detune,4,.022,2.1,(j%2-.5)*.7,.47)
 for i,k in enumerate([12,19,26,31,24,19,26,19]):
  pos=at+i*.3125
  if 4<=bar<8 or bar>=33:continue
  if bar>7 or i%3==0:
   tone(pos,440*2**((root+k-69)/12),1.35,.026,.29,.32*(-1)**i)
  if i%2==0 and bar>=8:
   t=n.arange(R//3)/R
   put(pos,.085*n.sin(6.283*(49*t+1.8*(1-n.exp(-32*t))))*n.exp(-14*t))
  if bar>=12:wind(pos,.078,.009,.000025)
wind(0,14,.025,.003);wind(10,12,.017,.001)
t=n.arange(R*12)/R
for k in [1,2,3]:put(0,.024*n.sin(6.283*k*(64*t+2*t*t))*n.sin(n.pi*t/12)**2)
for pos in [10.15,10.65]:tone(pos,877,.44,.076,.18)
for pos in [15.86,16.03]:wind(pos,.15,.14,.0003);tone(pos,170,.2,.06,.05)
for pos in [3.8,20,23,30,37,39.7,42.4,45,58,65,72,77,83,86]:
 wind(pos-.54,.83,.032,.0006);tone(pos,97,.65,.075,.17)
for pos in [48,51.9,62.3,75,80.5]:
 tone(pos,784,.34,.04,.16);tone(pos+.105,1175,.55,.032,.21)
durations=[]
for i,(a,b,title,line) in enumerate(json.load(open('script.json'))):
 def decode(speed):
  return n.frombuffer(subprocess.check_output(['ffmpeg','-loglevel','error','-i',f'/tmp/voice{i}.mp3','-af',f'atempo={speed}','-ar',str(R),'-ac','1','-f','f32le','-']),dtype='float32')
 x=decode(1);x=decode(len(x)/R/5.46 if i==10 else max(.94,len(x)/R/(b-a-.54)))
 delay=min((b-a-len(x)/R)*.45,1.45)
 print(i,round(len(x)/R,2),round(delay,2))
 durations.append([a+delay,len(x)/R])
 put(a+delay,x*.71/max(abs(x)))
json.dump(durations,open('src/times.json','w'))
mix[-R:]*=n.linspace(1,0,R)[:,None]
with wave.open('public/master.wav','wb') as w:
 w.setparams((2,2,R,0,'NONE',''));w.writeframes((n.tanh(mix*1.25)*32500).astype('<i2').tobytes())
