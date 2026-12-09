const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>m.type()==='error'&&errs.push(m.text()));
await p.goto('file:///Users/dakshinamurthybm/Commonplace/.sdlc/ask-collection/prototype/v2/index.html');
await p.click('text=How do I remember what I read?');await p.waitForSelector('text=Every sentence comes',{timeout:5000});
await p.click('button.cite >> nth=0');await p.waitForSelector('aside.note.open');await p.keyboard.press('Escape');
await p.click('text=Make a micro course');await p.click('nav >> text=Library');await p.waitForSelector('text=to start >> nth=1',{timeout:6000});
await p.click('[data-openitem="L4"]');await p.check('[data-pick="1"]');await p.click('[data-nextlesson]');
await p.click('nav >> text=Library');await p.click('[data-openitem="L2"]');await p.click('[data-card="1"]');await p.click('[data-sources]');await p.click('.srcpanel a >> nth=0');
await p.click('nav >> text=Ask & Learn');await p.click('text=What is quantum tunnelling? (no match)');await p.waitForSelector('text=No results found',{timeout:3000});
await p.selectOption('#vLayout','B');await p.selectOption('#vCite','list');await p.click('nav >> text=Learn');await p.fill('#lt','negotiation');await p.click('[data-fmt=deck]');await p.click('text=Generate');
await p.click('nav >> text=Library');await p.click('[data-ftag=work]');await p.click('[data-fstatus=completed]');
console.log('ok, errors:',errs);await b.close()})().catch(e=>{console.error('FAIL',e.message);process.exit(1)})
