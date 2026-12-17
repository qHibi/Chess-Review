import {CFG} from '../config.js';
import {lineWin} from './winPercentage.js';
import {parse,inCheck,legalMoves,hasMateInOne,isDiscoveredCheck,attackersOn,defendersOf,VAL} from './safety.js';

/* ---------- Tricky moves ----------
   A "tricky" move is a decent one (Good or Inaccuracy) that sets the opponent a problem. It is only awarded when ALL of these hold:
     1. it creates a threat (a mate threat, a discovered check, or a fork: two pieces newly attacked) or it is a real sacrifice;
     2. the opponent has to find a hard reply: of all their legal moves, fewer than CFG.tricky.goodShare (25%) keep the position
        (the engine lines within CFG.tricky.within win% of the best reply count as good; if every shown line is good, their number is only
        a lower bound, which is still enough when the opponent has plenty of legal moves);
     3. the best reply is not obvious: not forced, not a check they must simply answer, and not just taking the piece that moved;
     4. it makes them think: a sacrifice, two threats at once, or a trap (the natural capture loses).
   Everything is judged from the engine lines of the position after the move (B), opponent's best reply first. */
const NONE={tricky:false};
const other=c=>c==='w'?'b':'w';

/* squares of opponent pieces (not pawns/kings) attacked by `by` that are worth threatening: more valuable than the cheapest attacker, or undefended */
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

export function trickyMove({fenBefore,fenAfter,mv,B,white,sacrifice}){
  const T=CFG.tricky;if(!T||!T.on||!B||!B.length)return false;
  const mover=white?'w':'b',foe=other(mover);
  const P2=parse(fenAfter),legal=legalMoves(P2,foe).length;
  if(!legal)return false;                                                      // mate / stalemate: nothing to find
  const check=inCheck(P2,foe);
  if(check&&legal<=3)return false;                                             // answering a check is obvious

  // 1. threats
  let threats=0;
  if(!check){const Q=parse(fenAfter);Q.turn=mover;if(hasMateInOne(Q,mover))threats++}   // "if it were my move again, I mate"
  if(isDiscoveredCheck(fenAfter,mv))threats++;
  else if(check)threats++;                                                      // a check they have several ways to meet still sets a problem
  const before=new Set(targets(parse(fenBefore),mover));
  const fresh=targets(P2,mover).filter(t=>!before.has(t));
  threats+=fresh.length>=2?2:fresh.length;                                      // a fork counts as two threats
  if(!threats&&!sacrifice)return false;

  // 2. hard to find: the share of good replies
  const oppWin=l=>white?100-lineWin(l):lineWin(l),best=oppWin(B[0]);
  const good=B.filter(l=>oppWin(l)>=best-T.within).length;
  if(good/legal>=T.goodShare)return false;

  // 3. not obvious: taking the piece that just moved is the natural reply
  const reply=B[0].pv&&B[0].pv[0];
  if(reply&&reply.slice(2,4)===mv.to)return false;

  // 4. makes the opponent think
  const trap=B.some(l=>l.pv&&l.pv[0]&&l.pv[0].slice(2,4)===mv.to&&oppWin(l)<=best-T.trapDrop);   // accepting the piece is a mistake
  return T.needThink?!!(sacrifice||threats>=2||trap):true;
}
