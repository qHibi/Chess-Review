import {S,MAIN} from './state.js';
import {NAG} from './pgn.js';

/* ---------- Annotated PGN export ----------
   Writes the game with, per move: the classification (a standard glyph like $3 / $4 where one exists, otherwise {[%cls name]}),
   the engine score {[%eval 0.35]} / {[%eval #-3]}, and the clock {[%clk]} if the game had one. Reading the file back through the
   importer restores the same classifications (see parsePgn), so a game can be analysed, saved as a file and reopened later. */
const NAG_OF=Object.fromEntries(Object.entries(NAG).map(([n,k])=>[k,+n]));
const clk=s=>{s=Math.max(0,s);const h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=s-h*3600-m*60;return`${h}:${String(m).padStart(2,'0')}:${x<10?'0':''}${x.toFixed(1).replace(/\.0$/,'')}`};
const evalStr=l=>!l?null:l.mate!=null?'#'+l.mate:l.v.toFixed(2);

export function buildPgn(){
  const H=Object.assign({},S.headers||{});
  const book=MAIN.book||S.book,last=book&&book.filter(b=>b&&b.opening).pop();
  if(last&&last.opening&&!H.Opening){const m=last.opening.match(/^([A-E]\d\d)\s+(.*)$/);if(m){H.ECO=H.ECO||m[1];H.Opening=m[2]}}
  const order=['Event','Site','Date','Round','White','Black','Result','WhiteElo','BlackElo','TimeControl','ECO','Opening','FEN','SetUp'];
  const keys=[...order.filter(k=>H[k]!=null),...Object.keys(H).filter(k=>!order.includes(k))];
  if(!H.Event&&!keys.includes('Event'))keys.unshift('Event');
  const out=keys.map(k=>`[${k} "${String(H[k]!=null?H[k]:k==='Event'?'Analysis':'?').replace(/"/g,"'")}"]`).join('\n')+'\n\n';
  const start=S.startFen?+S.startFen.split(' ')[5]*2-(S.startFen.split(' ')[1]==='w'?2:1):0;     // ply offset for a custom start
  const parts=[];
  MAIN.moves.forEach((m,k)=>{
    const i=k+1,white=m.color==='w';
    const num=white?`${Math.floor((start+k)/2)+1}. `:(k===0?`${Math.floor((start+k)/2)+1}... `:'');
    let t=num+m.san;
    const c=MAIN.cls[i]&&MAIN.cls[i].k;
    if(c&&NAG_OF[c])t+=' $'+NAG_OF[c];
    const c2=[];
    if(c&&!NAG_OF[c])c2.push(`[%cls ${c}]`);
    const ev=MAIN.P[i]&&MAIN.P[i][0]?evalStr(MAIN.P[i][0]):null;if(ev)c2.push(`[%eval ${ev}]`);
    const ck=MAIN.clocks&&MAIN.clocks[i];if(ck!=null)c2.push(`[%clk ${clk(ck)}]`);
    if(c2.length)t+=` {${c2.join(' ')}}`;
    parts.push(t);
  });
  return out+parts.join(' ')+' '+(H.Result||'*')+'\n';
}

export async function copyPgn(){
  const t=buildPgn();
  try{await navigator.clipboard.writeText(t);return true}catch(e){
    const a=document.createElement('textarea');a.value=t;a.style.cssText='position:fixed;opacity:0';document.body.append(a);a.select();
    let ok=false;try{ok=document.execCommand('copy')}catch(e2){}a.remove();return ok;
  }
}
export function downloadPgn(){
  const H=S.headers||{},name=`${(H.White||'white')}-vs-${(H.Black||'black')}`.replace(/[^\w.-]+/g,'_')+'.pgn';
  const url=URL.createObjectURL(new Blob([buildPgn()],{type:'application/x-chess-pgn'}));
  const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}
