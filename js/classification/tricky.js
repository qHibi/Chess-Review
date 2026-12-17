import {CFG} from '../config.js';
import {lineWin} from './winPercentage.js';

/* ---------- Tricky moves ----------
   A tricky move SETS A TRAP: it leaves the opponent something tempting to take (a piece offered as a deflection, a pawn that looks free,
   a poisoned capture) where accepting is a mistake, and the right reply is something else. If they had accepted, they would have regretted it.
   The move itself only has to be decent (Best / Excellent / Good / Inaccuracy): a loss of win% is a loose limit, and plenty of tricky moves
   are the best move in the position, just not brilliant enough (no real sacrifice) to be Brilliant. Great and Brilliant are decided first.

   Finding the trap takes two steps because the engine only shows its top lines, and a bad capture is never among them:
     1. baitCandidates(): the opponent's captures that win material at face value (the captured piece is worth more than what can be
        lost back by the recapture) and are NOT the engine's own best reply.
     2. the engine searches the position after each bait (see trapPass in analysis.js), or reuses its line if it already has one.
   The move is Tricky when taking a bait costs the opponent at least CFG.tricky.trapDrop win% against their best reply AND leaves the
   mover clearly better (CFG.tricky.trapMinWin%), so the capture really was a mistake, not just one of several fine moves. */
export const ELIGIBLE=['best','excellent','good','inaccuracy'];
const VAL={p:1,n:3,b:3,r:5,q:9,k:0};

/* captures available to the side to move in `fenAfter` that look winning at first glance, most tempting first.
   Each: {uci, fen (position after taking it), gain}. `best` is the uci of the engine's best reply (never a bait: taking it is right). */
export function baitCandidates(fenAfter,best){
  const T=CFG.tricky,out=[];
  const g=new Chess(fenAfter);
  for(const m of g.moves({verbose:true})){
    if(!m.captured)continue;
    const uci=m.from+m.to+(m.promotion||'');
    if(uci===best)continue;
    const h=new Chess(fenAfter);
    if(!h.move({from:m.from,to:m.to,promotion:m.promotion||'q'}))continue;
    const back=h.moves({verbose:true}).some(r=>r.to===m.to&&r.captured);          // can the piece be taken back?
    const gain=VAL[m.captured]-(back&&m.piece!=='k'?VAL[m.piece]:0);
    if(gain>0)out.push({uci,fen:h.fen(),gain});
  }
  out.sort((a,b)=>b.gain-a.gain);
  return out.slice(0,T.maxBaits||2);
}

/* `evals`: the engine lines (white's view) for the baits that were looked at. Tricky if any of them is clearly bad for the opponent. */
export function trickyMove({B,white,evals}){
  const T=CFG.tricky;if(!T||!T.on||!B||!B.length||!evals||!evals.length)return false;
  const opp=l=>white?100-lineWin(l):lineWin(l),best=opp(B[0]);
  return evals.some(e=>{const o=opp(e);return o<=best-T.trapDrop&&100-o>=T.trapMinWin});
}
