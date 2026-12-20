const {chromium}=require('playwright');
(async()=>{
const b=await chromium.launch({args:['--disable-webgl']})
try{
const p=await b.newPage({viewport:{width:410,height:850},deviceScaleFactor:2,reducedMotion:'reduce'})
await p.addInitScript(()=>localStorage.setItem('autobrief:lang','en'))
await p.goto('http://localhost:3001');console.log(await p.title())
await p.goto('http://127.0.0.1:3000');p.setDefaultTimeout(5500)
const click=name=>p.getByRole('button',{name,exact:true}).first().press('Enter')
const shot=async name=>{await p.waitForTimeout(400);await p.screenshot({path:'public/'+name+'.png',style:'nextjs-portal,.support-fab{display:none!important}'})}
await p.getByText('See an example',{exact:true}).first().waitFor()
void 0
await p.keyboard.press('Escape');await click('See an example')
await click('Next');await p.locator('#in-description').fill('Loss of power. The shop recommends replacing the turbocharger for 650,000 KZT.');await shot('details');return
console.log((await p.locator('body').innerText()).slice(-1100))
await p.locator('.hist-intake-opt summary').press('Enter')
await p.locator('#in-hist-vin').fill('1FA6P8CF9H5000202')
await p.locator('.hist-intake-opt').evaluate(e=>e.scrollIntoView({block:'center'}))
await shot('upload')
await click('Analyse the estimate')
await p.getByRole('tab',{name:'Questions'}).click({timeout:15000});await p.locator('.hist-events').waitFor({timeout:15000})
console.log(await p.locator('.hist-panel').innerText())
await p.locator('.hist-panel').screenshot({path:'public/history.png'})
await p.locator('.hist-events').screenshot({path:'public/events.png'})
console.log((await p.locator('body').innerText()).slice(-800))
await p.getByRole('tab',{name:'Text for mechanic'}).click();await click('What will the mechanic see?');await p.locator('.pv-matrix').screenshot({path:'public/privacy.png',style:'nextjs-portal,.support-fab{display:none!important}'})
}finally{await b.close()}
})()
