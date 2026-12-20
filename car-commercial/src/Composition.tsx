import {AbsoluteFill,Composition,Img,staticFile,useCurrentFrame,Html5Audio} from 'remotion'
import caps from './caps.json'
const ice='#acdfff', gold='#ffc474', mint='#79e6be'
const clamp=(x:number)=>Math.min(1,Math.max(0,x))
const ease=(x:number)=>1-(1-clamp(x))**3
function Film(){
 const f=useCurrentFrame(), t=f/30
 const rise=(a:number)=>({opacity:ease((t-a)*2),transform:'translateY('+60*(1-ease((t-a)*1.5))+'px)'})
 const title=(a:number,label:string,text:string,color=ice)=><div style={{position:'absolute',top:160,left:72,right:65,...rise(a)}}>
 <div style={{fontSize:30,letterSpacing:5,color,fontWeight:650,textTransform:'uppercase'}}>{label}</div>
 <div style={{fontWeight:650,fontSize:90,letterSpacing:-5,lineHeight:1.04,marginTop:26}}>{text}</div></div>
 const photo=(n:number,a:number,b:number)=>{
 const q=(t-a)/(b-a),size=1960+q*200
 return <><div style={{position:'absolute',width:size,height:size,left:540-size*([.51,.447,.485,.455,.66,.55,.61,.5][n]+.025*(q-.5)),top:960-size*.5,overflow:'hidden'}}><Img src={staticFile('film.png')} style={{position:'absolute',width:'400%',height:'200%',left:-100*(n%4)+'%',top:n<4?0:'-100%'}}/></div>
 <AbsoluteFill style={{background:'linear-gradient(transparent 46%,#060c1466 73%,#04080edb)'}}/></>}
 const device=(name:string,a:number,w:number,y:number,h:number,offset=0)=>{
 const p=ease((t-a)*1.45),q=t-a
 return <div style={{position:'absolute',top:y,left:540-w/2,width:w,height:h,overflow:'hidden',border:'8px solid #717c86',borderRadius:64,boxShadow:'0 0 0 3px #9ca8b4,0 0 0 8px #12181e,0 55px 110px #000a',background:'#0b1017',opacity:p,transform:`perspective(2700px) translateY(${140*(1-p)-q*5}px) rotateY(${-18*(1-p)+4-q*1.2}deg) rotateX(${7*(1-p)}deg) scale(${.965+q*.009})`}}>
 <Img src={staticFile(name+'.png')} style={{width:'100%',position:'absolute',top:-offset,left:0}}/><AbsoluteFill style={{background:`linear-gradient(118deg,transparent ${q*45-55}%,#cfeaff15 ${q*45-35}%,transparent ${q*45-12}%)`}}/></div>}
 const car=(name:string,i:number,size=1110,y=390)=><Img src={staticFile('hd/'+name+i+'.jpg')} style={{position:'absolute',top:y,left:540-size/2,width:size,maskImage:'linear-gradient(transparent,black 20%,black 78%,transparent)'}}/>
 const cap=caps.find(([a,b])=>t>=+a&&t<+b)
 function shot(){
 if(t<20){
 const cuts=[0,3.8,7,10,13,16,20],n=cuts.findIndex(x=>x>t)-1
 return <>{photo(n,cuts[n],cuts[n+1])}
 {n===5&&<div style={{position:'absolute',bottom:450,left:75,...rise(16.1)}}><span style={{color:gold,fontSize:33,letterSpacing:4}}>TURBO REPLACEMENT</span><div style={{fontSize:115,letterSpacing:-6,fontWeight:650}}>650,000 KZT</div></div>}</>
 }
 if(t<22)return photo(6,20,22)
 if(t<25)return device('home',22,715,116,1480)
 if(t<28)return <>{title(25,'01   /   Driver','Describe the issue.')}{device('details',25,805,435,1155,409)}</>
 if(t<30)return <>{title(28,'02   /   Estimate','Add a file.')}{device('upload',28,925,615,452,78)}</>
 if(t<37)return <>{title(30,'03   /   Interactive 3D','Under the hood.')}{car('explode',f-900,1040,410)}
 <div style={{position:'absolute',top:1420,left:85,right:85,height:3,background:'#39434e'}}><div style={{width:100*clamp((t-30)/4.93)+'%',background:ice,height:4}}/><div style={{display:'flex',justifyContent:'space-between',marginTop:28,fontSize:33}}><span>Assembled</span><span>Exploded view</span></div></div></>
 if(t<45){
 const j=Math.floor((f-1110)/80),i=(f-1110)%80,a=37+80*j/30
 return <>{title(a,'0'+(j+1)+'   /   03     Body style',['Sedan','Crossover','Minivan'][j])}{car(['ice','hybrid','ev'][j],i,1120,335)}
 <div style={{position:'absolute',left:80,top:1390,fontSize:60,letterSpacing:-2,...rise(a+.12)}}><span style={{color:ice}}>↳ </span>{['Gasoline','Hybrid','Electric'][j]}</div></>
 }
 if(t<58)return <>{title(t<52?45:52,'04   /   AI Support',t<52?'Ask a question.':'Get a second opinion.')}
 {t<52?device(t<47.7?'chat':'reply',45,840,455,1130,297):device('reply',52,982,540,796,341)}
 {t>=52&&<div style={{position:'absolute',top:1390,textAlign:'center',width:'100%',fontSize:42,color:gold,...rise(53)}}>Always confirm with a mechanic.</div>}</>
 if(t<65)return <>{title(58,'05   /   Vehicle history','Buying a used car?')}{device('upload',58,919,505,1015,516)}
 <div style={{position:'absolute',top:1550,left:92,color:ice,fontSize:30}}>Sample VIN · Simulated lookup</div></>
 if(t<72)return <>{title(65,'Simulated VIN report','Follow the evidence.',gold)}
 {car('ice',Math.min(79,Math.floor((t-65)*12)),790,300)}
 <div style={{position:'absolute',left:266,top:767,width:96,height:96,borderRadius:90,border:'4px solid '+gold,boxShadow:'0 0 0 '+(10+12*Math.sin(t*5))+'px #ffa63733',background:'#ffa63755',opacity:ease(t-65)}}/>
 <div style={{position:'absolute',top:1010,left:110,borderLeft:'2px solid #48515c'}}>{[['22 MAR 2023','Frontal impact','118,400 km'],['11 MAY 2023','Salvage auction','118,450 km'],['02 NOV 2024','Mileage discrepancy','79,500 km']].map(([d,v,m],i)=><div key={d} style={{position:'relative',paddingLeft:55,width:850,height:185,...rise(65.25+i*1.24)}}><span style={{position:'absolute',left:-10,top:13,width:19,height:19,borderRadius:20,background:gold}}/><div style={{fontSize:30,color:gold,letterSpacing:3}}>{d}</div><div style={{fontSize:44,letterSpacing:-1,marginTop:12}}>{v}<span style={{float:'right',fontSize:35,color:'#aebccc'}}>{m}</span></div></div>)}</div></>
 if(t<77)return <>{title(72,'06   /   Privacy','Who sees what?')}{device('privacy',72,746,450,1130)}</>
 if(t<83)return <>{title(77,'07   /   Simulated payment','Expert review.',gold)}
 <div style={{position:'absolute',top:595,width:'100%',textAlign:'center',...rise(77.25)}}>
 <svg width="220" height="220" viewBox="0 0 32 32"><circle cx="16" cy="16" r="16" fill="#F4B728"/><path d="M14.8 6.5h2.4v3h4.6v2.9l-7.2 8.7h7.2v3.4h-4.6v3h-2.4v-3h-4.6v-2.9l7.2-8.7h-7.2V9.5h4.6z" fill="#1b1708"/></svg>
 <div style={{fontSize:115,letterSpacing:-6,fontWeight:650,marginTop:60}}>0.01 ZEC</div>
 <div style={{fontSize:43,color:t<80.5?gold:mint,marginTop:40}}>{t<80.5?'Awaiting confirmation':'✓  Payment confirmed'}</div>
 <div style={{...rise(80.65),marginTop:110,fontSize:54}}>Report and files unlocked</div></div></>
 if(t<86)return photo(7,83,86)
 return <div style={{position:'absolute',top:735,width:'100%',textAlign:'center',...rise(86)}}>
 <div style={{display:'flex',alignItems:'center',justifyContent:'center',gap:28,fontSize:128,letterSpacing:-7,fontWeight:700}}>
 <svg width={150} height={150} viewBox="0 0 28 28"><rect x="1" y="1" width="26" height="26" rx="8" fill="#151f29" stroke="#324050"/><g fill="none" strokeLinecap="round" strokeLinejoin="round"><path d="M9 8.5h10M9 12.5h7" stroke="#a5b5c2" strokeWidth="2"/><path d="M8.5 17.6l3 3 7-7.4" stroke={ice} strokeWidth="2.4"/></g></svg>AutoBrief</div>
 <div style={{marginTop:36,fontSize:55,letterSpacing:-2}}>Know your car better.</div><div style={{...rise(86.6),fontSize:41,marginTop:155,color:ice}}>Check your estimate →</div></div>
 }
 return <AbsoluteFill style={{background:t>=30&&t<45||t>=65&&t<72?'#0b1017':'radial-gradient(ellipse at 50% 42%,#20364a,#080d13 69%)',color:'#f5f9ff',fontFamily:'Onest,sans-serif'}}>
 <style>{`@font-face{font-family:Onest;src:url(${staticFile('font.woff2')})}`}</style>
 <Html5Audio src={staticFile('master.wav')}/>
 {shot()}
 {cap&&<div style={{position:'absolute',top:1640,width:'100%',display:'flex',justifyContent:'center'}}><div style={{maxWidth:910,textAlign:'center',textWrap:'balance',fontSize:48,fontWeight:520,lineHeight:1.22,letterSpacing:-1,background:'#05090ed9',borderRadius:23,padding:'15px 30px'}}>{cap[2]}</div></div>}
 <AbsoluteFill style={{background:'black',opacity:Math.max(1-clamp(t*2),clamp((t-89.45)*2))}}/>
 </AbsoluteFill>
}
export const MyComposition=()=> <Composition id="AutoBrief" component={Film} durationInFrames={2700} fps={30} width={1080} height={1920}/>
