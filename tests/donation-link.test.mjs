import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';

const file=(path)=>new URL('../'+path,import.meta.url);
const html=readFileSync(file('public/index.html'),'utf8');
const css=readFileSync(file('public/project.css'),'utf8');
const SUMUP='https://pay.sumup.com/r/s/Q6ZLJJLY';

test('new masjid project has one prominent direct SumUp card payment link',()=>{
 const section=html.match(/<section class="new-masjid-section"[\s\S]*?<\/section>/)?.[0];
 assert.ok(section,'New masjid project section must remain on homepage');
 assert.equal(section.split(SUMUP).length-1,1,'Exactly one official SumUp donation link is published');
 assert.match(section,/class="new-masjid-donate-cta"/);
 assert.match(section,/Donate securely by card/);
 assert.match(section,/target="_blank" rel="noopener noreferrer"/);
 assert.match(section,/opens in a new tab/);
 assert.match(section,/We do not collect or store your card details on this website/);
 assert.match(section,/Registered charity in England/);
});

test('old bank transfer details and copy UI are completely removed',()=>{
 for(const obsolete of ['DONATE BY BANK TRANSFER','data-copy-bank=','copyBankDetails','bankCopyStatus',
    'Copy all bank details','72268922','40-12-25','src="project.js"']){
  assert.ok(!html.includes(obsolete),'Old bank transfer UI remains: '+obsolete);
 }
 assert.ok(!existsSync(file('public/project.js')),'Unused bank-copy script should be deleted');
});

test('new donation card retains responsive navy and gold website styling',()=>{
 assert.match(css,/\.new-masjid-donate\{/);
 assert.match(css,/\.new-masjid-donate-cta\{/);
 assert.match(css,/\.new-masjid-donate-cta:focus-visible\{/);
 assert.match(css,/@media\(max-width:860px\)/);
 assert.doesNotMatch(css,/\.new-masjid-bank\{/);
 const links=html.match(/href="#give"/g)||[];
 assert.ok(links.length>=1,'Main donation navigation still reaches the new card');
});
