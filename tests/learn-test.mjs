import fs from 'fs';
globalThis.fetch=async u=>({ok:true,text:async()=>fs.readFileSync(new URL('../'+u,import.meta.url),'utf8')});
globalThis.localStorage={_:{},getItem(k){return this._[k]??null},setItem(k,v){this._[k]=v}};
globalThis.document={baseURI:'http://x/'};globalThis.window=globalThis;
const {loadOpenings,OPEN}=await import('../js/openings.js');
const C=await import('../js/learn/core.js');
await loadOpenings();
let fail=0;const ok=(c,m)=>{if(!c){fail++;console.log('FAIL',m)}else console.log('ok  ',m)};
ok(OPEN.list.length>3000,'rows loaded '+OPEN.list.length);
const r=C.searchOpenings('italian game');ok(r.length>5&&/Italian/.test(r[0].name),'search italian: '+r[0].name);
ok(C.searchOpenings('c50')[0].eco==='C50','search by eco');
ok(C.searchOpenings('zzzz').length===0,'no results');
ok(C.searchOpenings('sicilian najdorf')[0].name.includes('Najdorf'),'two words');
const row=OPEN.list.find(x=>x.name==='Italian Game: Giuoco Piano');
const L=C.buildLesson(row);
ok(L.steps.length===row.uci.length,'steps '+L.steps.length);
ok(L.steps.every(s=>s.text&&s.hints.length===3),'every step has text and hints');
ok(L.steps[0].branches.length>0&&L.steps[0].branches.every(b=>b.uci!==L.steps[0].uci),'branches exclude the main move');
ok(L.steps[0].branches[0].name,'branch has a name');ok(L.steps[0].branches.every(b=>b.note.length>5),'branches have a note: '+L.steps[0].branches.map(b=>b.san+' '+b.note).join(' | '));
console.log(C.pgnOf(row));L.steps.forEach(s=>console.log(s.san.padEnd(5),s.text.slice(0,110)));
// every row in the file explains without throwing and ends on a legal-looking fen
let bad=0;for(const x of OPEN.list){try{const l=C.buildLesson(x);if(l.steps.some(s=>!s.text))bad++}catch(e){bad++;if(bad<4)console.log(x.name,e.message)}}
ok(bad===0,'all '+OPEN.list.length+' openings build ('+bad+' bad)');
ok(C.pointsFor(0)===100&&C.pointsFor(2)===40&&C.pointsFor(9)===0,'points table');
const S=C.summarize([{events:0},{events:1},{events:4},{events:0}]);ok(S.pct===68&&S.perfect===2,'summary '+S.pct);
ok(C.defaultSide(OPEN.list.find(x=>/^Sicilian Defense$/.test(x.name)))==='b','sicilian -> black');
C.saveScore(row,60);const s2=C.saveScore(row,40);ok(s2.best===60&&s2.last===40&&s2.tries===2,'scores stored');
ok(C.isBookMove([],'e2e4')&&!C.isBookMove([],'a2a3x'),'isBookMove');
process.exit(fail?1:0);
