import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../'+path, import.meta.url),'utf8');
const script = read('public/hero-photo.js');
const html = read('public/index.html');
const styles = read('public/styles.css');
const photoId = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';

async function renderHero({items=[],feedFails=false,cached=null,imageFails=false}={}){
  const added=[];
  const hero={classList:{add(name){added.push(name);}}};
  const background={style:{backgroundImage:'concept',backgroundPosition:''}};
  const heroCredit={textContent:'Concept imagery: Cambridge Mosque'};
  const footerCredit={textContent:'Concept photography'};
  const nodes={
    '.hero':hero,'.hero-photography':background,
    '.hero-photo-credit':heroCredit,'.footer-credit':footerCredit
  };
  const cache = new Map(cached?[[ 'at-towfiiq-verified-hero-photo-v1',cached ]]:[]);
  const requests=[];
  const logs=[];
  class MockImage{
    naturalWidth=1800;
    set src(path){
      requests.push(path);
      queueMicrotask(()=>imageFails?this.onerror?.():this.onload?.());
    }
  }
  const context={
    document:{querySelector(selector){return nodes[selector]||null;}},
    Image:MockImage,
    localStorage:{
      getItem(key){return cache.get(key)||null;},
      setItem(key,value){cache.set(key,value);},
      removeItem(key){cache.delete(key);}
    },
    fetch:async (url,options)=>{
      assert.equal(url,'/api/public/gallery');
      assert.equal(options?.headers?.Accept,'application/json');
      if(feedFails)throw Error('Photo feed temporarily unavailable');
      return {ok:true,json:async()=>({items})};
    },
    console:{warn(...args){logs.push(args)}},
    Promise,Error,queueMicrotask
  };
  vm.runInNewContext(script,context,{timeout:1000});
  await new Promise(resolve=>setTimeout(resolve,10));
  return {hero,background,heroCredit,footerCredit,added,cache,requests,logs};
}

test('published featured prayer-hall photo restores the real masjid hero without any gallery UI',async()=>{
  const primary='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
  const r=await renderHero({items:[
    {id:photoId,title:'Another published masjid photo',featured:false},
    {id:primary,title:'Inside the prayer hall',featured:true}
  ]});
  assert.deepEqual(r.added,['hero--real-photo']);
  assert.equal(r.requests[0],'/api/public/gallery/photo/'+primary);
  assert.ok(r.background.style.backgroundImage.includes(primary));
  assert.equal(r.background.style.backgroundPosition,'64% 48%');
  assert.match(r.heroCredit.textContent,/Inside Masjid At-Towfiq/);
  assert.match(r.footerCredit.textContent,/published with permission/);
  assert.equal(r.cache.get('at-towfiiq-verified-hero-photo-v1'),primary);
  assert.ok(html.includes('src="hero-photo.js"'));
  assert.ok(!html.includes('id="masjidGallery"'),'Removed Gallery section must stay removed');
});

test('if photo feed is unavailable, the previously saved real hall photo still loads',async()=>{
  const r=await renderHero({feedFails:true,cached:photoId});
  assert.ok(r.added.includes('hero--real-photo'));
  assert.match(r.background.style.backgroundImage,/api\/public\/gallery\/photo/);
  assert.ok(r.requests.includes('/api/public/gallery/photo/'+photoId));
});

test('photo endpoint failure preserves the existing designed fallback without false attribution',async()=>{
  const r=await renderHero({items:[{id:photoId,title:'Prayer hall',featured:true}],imageFails:true});
  assert.equal(r.added.length,0);
  assert.equal(r.background.style.backgroundImage,'concept');
  assert.match(r.heroCredit.textContent,/Concept imagery/);
});

test('real-photo CSS makes image visible and suppresses illustration with mobile treatment',()=>{
  assert.match(styles,/\.hero\.hero--real-photo \.hero-photography\{opacity:1/);
  assert.match(styles,/\.hero\.hero--real-photo \.hero-art\{display:none\}/);
  assert.match(styles,/\.hero\.hero--real-photo \.hero-geometry\{opacity:\.08\}/);
  assert.match(styles,/@media\(max-width:800px\)[\s\S]*?\.hero\.hero--real-photo \.hero-photography/);
  assert.match(script,/\/api\/public\/gallery/);
  assert.match(script,/const url = baseUrl \+ encodeURIComponent\(id\)/);
});
