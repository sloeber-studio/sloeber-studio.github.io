/* Offline support for all games on this site. Upload next to index.html.
   Online: always loads the newest version. Offline: uses the saved copy. */
const CACHE='family-games-v1';
const isPage=r=>r.mode==='navigate'||r.destination==='document';

async function save(url,opts){
  try{const r=await fetch(url,opts);if(r.ok||r.type==='opaque')await (await caches.open(CACHE)).put(url,r.clone());return r}catch(e){return null}
}
/* save a page together with its Google Fonts and, for Passport Race, its map */
async function savePage(url){
  const r=await save(url,{cache:'reload'});if(!r||!r.ok)return;
  const html=await r.clone().text(),jobs=[];
  for(const m of html.matchAll(/https:\/\/fonts\.googleapis\.com\/css2[^"']+/g))jobs.push((async()=>{
    const css=await save(m[0].replace(/&amp;/g,'&'));if(!css||!css.ok)return;
    const files=[...(await css.clone().text()).matchAll(/url\((https:[^)]+)\)/g)].map(x=>x[1]);
    await Promise.all(files.map(f=>save(f)));
  })());
  if(/countries-50m\.json/.test(html))jobs.push(save(new URL('countries-50m.json',url).href));
  await Promise.all(jobs);
}
self.addEventListener('install',e=>{
  self.skipWaiting();
  e.waitUntil((async()=>{
    const open=await self.clients.matchAll({includeUncontrolled:true,type:'window'});
    await Promise.all(open.map(c=>savePage(c.url.split(/[?#]/)[0])));
  })());
});
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const k of await caches.keys())if(k.startsWith('family-games-')&&k!==CACHE)await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET'||!r.url.startsWith('http'))return;
  if(isPage(r)){
    e.respondWith((async()=>{
      const key=r.url.split(/[?#]/)[0],cache=await caches.open(CACHE),old=await cache.match(key);
      const net=fetch(r).then(async x=>{if(x.ok)await cache.put(key,x.clone());return x});
      if(!old)return net;
      net.catch(()=>{});
      return Promise.race([net.catch(()=>old),new Promise(ok=>setTimeout(()=>ok(old),4000))]);
    })());
    return;
  }
  /* fonts, map data and other files: saved copy first */
  e.respondWith((async()=>{
    const cache=await caches.open(CACHE),old=await cache.match(r.url);if(old)return old;
    const x=await fetch(r);if(x.ok||x.type==='opaque')cache.put(r.url,x.clone());return x;
  })());
});
