const {chromium}=require('playwright'),fs=require('fs')
;(async()=>{
const code=fs.readFileSync('src/Composition.tsx','utf8').split('\n').slice(1).join('\n').split('export const MyComposition')[0]
const js=require('esbuild').buildSync({stdin:{contents:`import {createRoot} from 'react-dom/client'
import {flushSync} from 'react-dom'
const Img='img', Html5Audio=()=>null, staticFile=s=>s,useCurrentFrame=()=>window.frame
const AbsoluteFill=({style,children})=><div style={{position:'absolute',inset:0,...style}}>{children}</div>
${code}
const root=createRoot(document.querySelector('main'))
window.draw=async f=>{window.frame=f;flushSync(()=>root.render(<Film/>));await Promise.all([...document.images].map(i=>i.decode()));await document.fonts.ready}
`,loader:'tsx',resolveDir:process.cwd()+'/src'},jsx:'automatic',bundle:true,write:false,minify:true}).outputFiles[0].text
const b=await chromium.launch()
try{
const p=await b.newPage({viewport:{width:720,height:1280}})
await p.goto('file://'+process.cwd()+'/public/qc.html')
await p.setContent('<style>body{margin:0}main{position:absolute;width:1080px;height:1920px;transform-origin:0 0;transform:scale(.66666667);overflow:hidden}</style><main></main>')
await p.addScriptTag({content:js})
for(const t of [2,5,8,11,14,18,21,23,27,29,32,36,39,41,44,46,49,54,61,69,75,79,82,84,88]){
await p.evaluate(t=>window.draw(t*30),t)
await p.screenshot({path:'/tmp/testab'+String(t).padStart(2,'0')+'.jpg'})
}
}finally{await b.close()}
})()
