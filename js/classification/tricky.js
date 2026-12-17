import {CFG} from '../config.js';
import {lineWin} from './winPercentage.js';
import {parse,attackersOn,defendersOf,hasMateInOne} from './safety.js';

/* ---------- Tricky moves ----------
   A tricky move SETS A TRAP: it leaves the opponent something tempting to take (a piece offered as a deflection, a pawn that looks free,
   a poisoned capture) where accepting is a mistake, and the right reply is something else. If they had accepted, they would have regretted it.
   The move itself only has to be decent (Best / Excellent / Good / Inaccuracy): a loss of win% is a loose limit, and plenty of tricky moves
   are the best move in the position, just not brilliant enough (no real sacrifice) to be Brilliant. Great and Brilliant are decided first.

   The bait is not only a capture. It is any reply that looks good at face value: a capture that wins material, a check, a mate threat or a
   move that attacks something (this is what chess.com means by the move "creating threats": it gives the opponent something to react to).
   Finding the trap takes two steps because the engine only shows its top lines, and a bad bait is never among them:
     1. baitCandidates(): the opponent's tempting replies (see there), never the engine's own best reply.
     2. the engine searches the position after each bait (see trapPass in analysis.js), or reuses its line if it already has one.
   The move is Tricky when playing a bait costs the opponent at least CFG.tricky.trapDrop win% against their best reply AND leaves the
   mover clearly better (CFG.tricky.trapMinWin%), so the tempting move really was a mistake, not just one of several fine moves. */
export const ELIGIBLE=['best','excellent','good','inaccuracy'];
const VAL={p:1,n:3,b:3,r:5,q:9,k:0};
const other=c=>c==='w'?'b':'w';

/* squares of `by`'s opponent pieces (not pawns / kings) that `by` attacks and that are worth threatening: more valuable than the cheapest
   attacker, or undefended */
function targets(P,by){
  const out=[],foe=other(by);
  for(let r=0;r<8;r++)for(let f=0;f<8;f++){
    const p=P.b[r][f];if(!p||p.color!==foe||p.type==='k'||p.type==='p')continue;
    const att=attackersOn(P,f,r,by,false);if(!att.length)continue;
    const low=Math.min(...att.map(a=>VAL[a.type]));
    if(VAL[p.type]>low||!defendersOf(P,{f,r,type:p.type,color:foe}).length)out.push(f+','+r);
  }
  return out;
}
/* does the piece that just moved to (f,r) lose material at face value (taken by something cheaper, or by anything while undefended)? */
function hangs(P,f,r){
  const p=P.b[r][f];if(!p||p.type==='k')return false;
  const att=attackersOn(P,f,r,other(p.color),false);if(!att.length)return false;
  return Math.min(...att.map(a=>VAL[a.type]))<VAL[p.type]||!defendersOf(P,{f,r,type:p.type,color:p.color}).length;
}
const sqf=s=>'abcdefgh'.indexOf(s[0]),sqr=s=>8-(+s[1]);

/* Every tempting reply for the side to move in `fenAfter`, most tempting first. "Tempting" means it looks good at face value:
     - a capture that wins material (the captured piece is worth more than what the recapture can win back),
     - a check,
     - a counter-threat: a mate threat, or a move that newly attacks pieces (a fork scores higher than a single attack).
   Quiet moves that simply leave their own piece hanging are not tempting, and the engine's own best reply is never a bait (accepting it is right).
   Each: {uci, fen (the position after it), score, kind}. */
export function baitCandidates(fenAfter,best){
  const T=CFG.tricky,out=[];
  const g=new Chess(fenAfter),P0=parse(fenAfter),me=P0.turn;
  const before=new Set(targets(P0,me));
  for(const m of g.moves({verbose:true})){
    const uci=m.from+m.to+(m.promotion||'');
    if(uci===best)continue;
    const h=new Chess(fenAfter);
    if(!h.move({from:m.from,to:m.to,promotion:m.promotion||'q'}))continue;
    const P1=parse(h.fen());
    let score=0,kind='';
    if(m.captured){
      const back=h.moves({verbose:true}).some(r=>r.to===m.to&&r.captured);
      const gain=VAL[m.captured]-(back&&m.piece!=='k'?VAL[m.piece]:0);
      if(gain>0){score=gain*3+3;kind='capture'}
    }
    if(!score||kind!=='capture'){                                             // non-captures must at least not hang the piece that moved
      if(hangs(P1,sqf(m.to),sqr(m.to)))continue;
    }
    const check=h.in_check();
    if(check)score+=4,kind=kind||'check';
    if(!check){const Q=parse(h.fen());Q.turn=me;try{if(hasMateInOne(Q,me)){score+=6;kind=kind||'mate threat'}}catch(e){}}
    const fresh=targets(P1,me).filter(t=>!before.has(t));
    if(fresh.length){score+=fresh.length>=2?5:2;kind=kind||(fresh.length>=2?'fork':'attack')}
    if(score>=2)out.push({uci,fen:h.fen(),score,kind});
  }
  out.sort((a,b)=>b.score-a.score);
  return out.slice(0,T.maxBaits||3);
}

/* `evals`: the engine lines (white's view) for the baits that were looked at. Tricky if any of them is clearly bad for the opponent. */
export function trickyMove({B,white,evals}){
  const T=CFG.tricky;if(!T||!T.on||!B||!B.length||!evals||!evals.length)return false;
  const opp=l=>white?100-lineWin(l):lineWin(l),best=opp(B[0]);
  return evals.some(e=>{const o=opp(e);return o<=best-T.trapDrop&&100-o>=T.trapMinWin});
}
