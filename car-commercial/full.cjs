const {chromium}=require('playwright'),fs=require('fs')
;(async()=>{
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
try{
const p=await b.newPage()
p.on('pageerror',e=>console.error(e))
await p.route('**/studiofilm',r=>r.fulfill({contentType:'text/html',body:'<body></body>'}))
await p.goto('http://127.0.0.1:3000/studiofilm')
await p.addScriptTag({path:'/tmp/ab-full.js'})
for(const [name,file,pt,n] of [['explode','car','ice',210],['ice','car','ice',80],['hybrid','crossover-hybrid','hybrid',80],['ev','minivan-ev','ev',80]]){
await p.evaluate(([file,pt])=>window.load(file,pt),[file,pt])
for(let i=0;i<n;i++){
const img=await p.evaluate(([t,name])=>window.draw(t,name),[i/(n-1),name])
fs.writeFileSync('public/full/'+name+i+'.jpg',Buffer.from(img,'base64'))
if(i%25===0)console.log(name,i)
}
}
}finally{await b.close()}
})()
