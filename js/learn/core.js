import {OPEN} from '../openings.js';
import {parse,toFen} from '../classification/safety.js';
import {facts,explain,hints,after} from './explain.js';

/* ---------- Learn openings: data side (no DOM, no chess.js) ---------- */
export const START='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const POINTS=[100,70,40,15,0];          // points for a move solved with 0,1,2,3 mistakes/hints; 4 means it had to be shown
export const MAX_EVENTS=POINTS.length-1;
const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9 ]+/g,' ');

/* rows matching every word of the query (name or ECO code); short lines first, so the main families come before deep variations */
export function searchOpenings(q,limit=40){
  const t=norm(q).split(/\s+/).filter(Boolean);
  if(!t.length)return[];
  const out=[];
  for(const row of OPEN.list){
    const hay=row._h||(row._h=norm(row.eco+' '+row.name));
    if(t.every(w=>hay.includes(w))){
      const first=hay.startsWith(t[0])||hay.includes(' '+t[0]);
      out.push({row,k:(first?0:1000)+row.uci.length});
    }
  }
  out.sort((a,b)=>a.k-b.k||a.row.name.length-b.row.name.length);
  return out.slice(0,limit).map(x=>x.row);
}
export function pgnOf(row,upTo=row.san.length){
  let s='';for(let i=0;i<upTo;i++)s+=(i%2===0?(i/2+1)+'. ':'')+row.san[i]+' ';
  return s.trim();
}
/* the side you most likely want: Defences are played with Black, everything else with White */
export const defaultSide=row=>/defen[cs]e|sicilian|french|caro|pirc|modern|scandinavian|alekhine|nimzo|benoni|dutch|gr.nfeld|indian|philidor|petrov|petroff/i.test(row.name)?'b':'w';

const note=(fen,k)=>{try{return explain(facts(fen,k.uci,''),k.san,null).split(/(?<=\.) /)[0]}catch(e){return''}};
/* every step of a line: the move, what it does, and the other book moves that were possible instead */
export function buildLesson(row){
  const steps=[];let fen=START;const path=[];
  for(let i=0;i<row.uci.length;i++){
    const uci=row.uci[i],key=path.join(' '),kids=OPEN.kids.get(key);
    const hit=OPEN.path.get(path.concat(uci).join(' '));
    const F=facts(fen,uci,row.name);
    const branches=kids?[...kids.values()].filter(k=>k.uci!==uci).sort((a,b)=>b.n-a.n).slice(0,5)
      .map(k=>({uci:k.uci,san:k.san,n:k.n,name:k.name||OPEN.list[k.row].name,note:note(fen,k)})):[];
    steps.push({i,uci,san:row.san[i],color:i%2===0?'w':'b',fen,F,branches,
      open:hit?hit.eco+' '+hit.name:null,text:explain(F,row.san[i],hit?hit.name:null),hints:hints(F),siblings:kids?kids.size:1});
    const P=parse(fen);
    const a={f:'abcdefgh'.indexOf(uci[0]),r:8-uci[1]},b={f:'abcdefgh'.indexOf(uci[2]),r:8-uci[3]},pc=P.b[a.r][a.f];
    const Q=after(P,{f0:a.f,r0:a.r,f:b.f,r:b.r,piece:pc.type,color:pc.color,promotion:uci[4]});
    fen=toFen(Q)+' - - 0 1';path.push(uci);
  }
  return{row,steps,end:fen};
}
export const isBookMove=(path,uci)=>{const k=OPEN.kids.get(path.join(' '));return !!k&&k.has(uci)};
export const bookInfo=(path,uci)=>{const k=OPEN.kids.get(path.join(' '));return k&&k.get(uci)||null};

/* ---------- quiz scoring ---------- */
export const pointsFor=events=>POINTS[Math.min(events,MAX_EVENTS)];
export function summarize(results){          // results: [{san,events}]
  const pts=results.map(r=>pointsFor(r.events));
  const pct=pts.length?Math.round(pts.reduce((a,b)=>a+b,0)/pts.length):0;
  const perfect=results.filter(r=>r.events===0).length;
  const grade=pct>=95?'Mastered':pct>=80?'Strong':pct>=60?'Getting there':pct>=30?'Needs practice':'Just starting';
  return{pct,perfect,total:results.length,grade,pts};
}
/* best score per line, remembered between visits */
const KEY='chess.learn';
export const lineKey=row=>row.eco+'|'+row.uci.join(' ');
export function loadScores(){try{return JSON.parse(localStorage.getItem(KEY))||{}}catch(e){return{}}}
export function saveScore(row,pct){
  const all=loadScores(),k=lineKey(row),old=all[k];
  all[k]={best:Math.max(pct,old?old.best:0),last:pct,tries:(old?old.tries:0)+1};
  try{localStorage.setItem(KEY,JSON.stringify(all))}catch(e){}
  return all[k];
}
