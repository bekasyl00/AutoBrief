const {chromium}=require('playwright'),fs=require('fs')
;(async()=>{
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
try{
const p=await b.newPage()
p.on('pageerror',e=>console.error(e))
await p.route('**/studiofilm',r=>r.fulfill({contentType:'text/html',body:'<body></body>'}))
await p.goto('http://127.0.0.1:3000/studiofilm')
await p.addScriptTag({path:'/tmp/ab-previews.js'})
for(const filename of fs.readdirSync('../frontend/public/models').filter(f=>f.endsWith('.glb'))){
const file=filename.slice(0,-4)
await p.evaluate(file=>window.load(file,file.endsWith('hybrid')?'hybrid':file.endsWith('ev')?'ev':'ice'),file)
const img=await p.evaluate(()=>window.draw(.5,'still'))
fs.writeFileSync('../frontend/public/previews/'+file+'.webp',Buffer.from(img,'base64'))
console.log(file)
}
}finally{await b.close()}
})()