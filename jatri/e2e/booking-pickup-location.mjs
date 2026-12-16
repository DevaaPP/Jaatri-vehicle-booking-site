// Run against the locally served production build only. All positions and responses are fixtures.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(import.meta.url);
const deps = process.env.AUDIT_DEPS ? createRequire(resolve(process.env.AUDIT_DEPS, "package.json")) : require;
const { chromium } = deps("playwright-core");
const host = "http://127.0.0.1:" + (process.env.AUDIT_PORT || "3514");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const point = [26.15, 91.76], drop = [26.16, 91.77];
const json = (r, body, status=200) => r.fulfill({json:body,status,headers:{'access-control-allow-origin':'*'}});
const tile = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');

(async () => {
 const b = await chromium.launch({ executablePath:process.env.AUDIT_CHROMIUM, headless:true, args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'] });
 try {
  const all=[];
  for (const [width, theme, reducedMotion, outcome] of [[360,'dark','reduce','fast'],[390,'light','no-preference','manual'],[1280,'light','no-preference','denied'],[390,'dark','reduce','coarse']]) {
   const mobile=width<768;
   const ctx=await b.newContext({viewport:{width,height:mobile?780:850},isMobile:mobile,hasTouch:mobile,colorScheme:theme,reducedMotion,serviceWorkers:"block"});
   await ctx.routeWebSocket(/.*/, socket => socket.close());
   await ctx.addInitScript(({outcome, theme})=>{
    try { localStorage.setItem('theme', theme); } catch {}
    window.fakeLocationCalls=[];
    Object.defineProperty(navigator,'geolocation',{ value:{getCurrentPosition(ok,fail,opts){
      window.fakeLocationCalls.push(opts);
      const coarse=outcome==='coarse';
      setTimeout(()=>{
        if (outcome==='denied') fail({code:1});
        else ok({coords:{latitude:26.15,longitude:91.76,accuracy:coarse?424:18},timestamp:Date.now()});
      },outcome==='manual'?950:125);
    }}});
   },{outcome,theme});
   const pg=await ctx.newPage();
   let reverseStarted=false, reverseSent=false;
   const errors=[];
   pg.on('pageerror',e=>errors.push(e.message));
   await pg.route('**/*',async r=>{
    const u=new URL(r.request().url()), p=u.pathname;
    if (u.hostname==='tile.openstreetmap.org') return r.fulfill({body:tile,contentType:'image/png',headers:{'access-control-allow-origin':'*'}});
    if (u.hostname==='router.project-osrm.org') return json(r,{code:'Ok',routes:[{distance:1740,duration:280,geometry:{coordinates:[[point[1],point[0]],[drop[1],drop[0]]]}}]});
    if(u.origin!==host) return r.abort();
    if (p==='/api/places') {
      const query=u.searchParams.get('input')||'';
      if (u.searchParams.get('action')==='geocode') {
        reverseStarted=true;
        await sleep(2200);
        reverseSent=true;
        return json(r,{results:[{formatted_address:'Resolved Fixture Pickup',name:'Fixture Pickup',city:'Guwahati',state:'Assam',postalCode:'781001',address_components:[]}]}).catch(()=>{});
      }
      if (u.searchParams.get('action')==='details') return json(r,{status:'ZERO_RESULTS'});
      return json(r,{status:'OK',predictions:query.toLowerCase().startsWith('manual')?[{place_id:'recent-fixture',description:'Manual Test Junction',title:'Manual Test Junction',lat:26.153,lng:91.761,city:'Guwahati',state:'Assam',postalCode:'781001'}]:[]});
    }
    if (p.startsWith('/api/')) {
      if(p.includes('/auth/session')) return json(r,null);
      return json(r,{success:true,bookings:[],rides:[],vehicles:[],rates:[],spots:[],data:[]});
    }
    return r.continue();
   });
   await pg.goto(host+'/book?fresh=true',{timeout:120000,waitUntil:'domcontentloaded'});
   const gps = pg.getByRole('button',{name:'Use current location',exact:true}).filter({visible:true});
   const pickup=pg.getByRole('textbox',{name:'Pickup location',exact:true}).filter({visible:true});
   await gps.waitFor({timeout:120000});
   const initialCookie=pg.getByRole('button',{name:'Essential only',exact:true});
   if(await initialCookie.isVisible()) await initialCookie.click();
   const bounds=await gps.boundingBox();
   assert.ok(bounds.height>=43.9 && bounds.width>=43.9,JSON.stringify(bounds));
   assert.equal(await pg.evaluate(()=>window.fakeLocationCalls.length),0,'permission is not requested on mount');
   const start=Date.now();
   await gps.click();
   if(outcome==='fast'){
    await pg.getByText('Pickup set. Check the pin on the map.',{exact:true}).filter({visible:true}).waitFor();
    assert.equal(await pickup.inputValue(),'Current location');
    assert.equal(reverseSent,false,'pin must be usable before lookup returns');
    await pg.waitForFunction(()=>[...document.querySelectorAll('input[aria-label="Pickup location"]')].some(e=>e.value==='Resolved Fixture Pickup'));
    assert.equal(await pg.evaluate(()=>window.fakeLocationCalls.length),1);
    all.push({width,outcome,clickToResolvedAddressMs:Date.now()-start,reverseStarted});
   }
   if(outcome==='manual'){
    await pg.getByText('Finding your location…',{exact:true}).filter({visible:true}).waitFor();
    await pickup.fill('Manual');
    await pg.getByRole('button',{name:/Manual Test Junction/}).filter({visible:true}).click();
    await sleep(1050);
    assert.equal(await pickup.inputValue(),'Manual Test Junction');
    assert.equal(reverseStarted,false);
    all.push({width,outcome});
   }
   if(outcome==='denied'){
    await pg.getByText(/Location access is off/).filter({visible:true}).waitFor();
    assert.equal(await pg.evaluate(()=>window.fakeLocationCalls.length),1);
    assert.equal(await pickup.inputValue(),'');
    all.push({width,outcome});
   }
   if(outcome==='coarse'){
    await pg.getByText(/too approximate for pickup/).filter({visible:true}).waitFor();
    assert.equal(await pg.evaluate(()=>window.fakeLocationCalls.length),2);
    assert.equal(await pickup.inputValue(),'');
    all.push({width,outcome});
   }
   assert.ok(await pg.evaluate(()=>document.documentElement.scrollWidth<=innerWidth), 'no horizontal page overflow');
   assert.deepEqual(errors,[]);
   await ctx.close();
  }
  console.log(JSON.stringify(all));
 } finally {await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
