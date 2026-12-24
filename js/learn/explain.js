import {parse,legalMoves,applyMove,inCheck,isAttacked,isPieceSafe,isMate,sqName,VAL} from '../classification/safety.js';

/* ---------- What does a move do? ----------
   Pure board analysis (no chess.js): works out the facts about an opening move from the position before it, then turns the
   facts into a sentence for the lesson and into three escalating hints for the quiz. */
const NAME={p:'pawn',n:'knight',b:'bishop',r:'rook',q:'queen',k:'king'};
const CENTRE=[[3,4],[4,4],[3,3],[4,3]];            // d5 e5 d4 e4  as [file, rank-row]
const FILE='abcdefgh';
const sq=(f,r)=>FILE[f]+(8-r);
const fr=s=>({f:FILE.indexOf(s[0]),r:8-(+s[1])});
const opp=c=>c==='w'?'b':'w';
export const pieceName=t=>NAME[t];
const article=n=>/^[aeiou]/.test(n)?'an':'a';

/* the board after a move, with castling and en passant handled (the safety.js helper has neither) */
export function after(P,m){
  const Q=applyMove(P,m);
  if(m.piece==='k'&&Math.abs(m.f-m.f0)===2){
    const rf=m.f>m.f0?7:0,tf=m.f>m.f0?m.f-1:m.f+1;
    Q.b[m.r][tf]=Q.b[m.r][rf];Q.b[m.r][rf]=null;
  }
  if(m.piece==='p'&&m.f!==m.f0&&!P.b[m.r][m.f]){Q.b[m.r0][m.f]=null}
  return Q;
}
const mobility=(P,color,f,r)=>legalMoves(P,color,{f,r}).length;

export function facts(fen,uci,openName=''){
  const P=parse(fen),a=fr(uci.slice(0,2)),b=fr(uci.slice(2,4));
  const p=P.b[a.r][a.f],color=p.color,home=color==='w'?7:0;
  const m={f0:a.f,r0:a.r,f:b.f,r:b.r,piece:p.type,color,captured:P.b[b.r][b.f]?.type,promotion:uci[4]};
  const ep=p.type==='p'&&a.f!==b.f&&!P.b[b.r][b.f];
  if(ep)m.captured='p';
  const Q=after(P,m);
  const F={piece:p.type,color,from:uci.slice(0,2),to:uci.slice(2,4),captured:m.captured,ep,
    castle:p.type==='k'&&Math.abs(b.f-a.f)===2?(b.f>a.f?'short':'long'):null,
    check:inCheck(Q,opp(color)),mate:isMate(Q,opp(color)),
    develops:(p.type==='n'||p.type==='b')&&a.r===home&&b.r!==home,
    centrePawn:p.type==='p'&&CENTRE.some(([f,r])=>f===b.f&&r===b.r),
    centreNew:[],targets:[],opens:null,offers:false,advance:p.type==='p'?Math.abs(b.r-a.r):0,
    wing:p.type==='p'&&(b.f<=1||b.f>=6)?'edge':p.type==='p'&&(b.f===2||b.f===5)?'bishop':null,fianchetto:false};
  // squares of the centre this piece now watches that nobody of its colour watched before
  CENTRE.forEach(([f,r])=>{if(isAttacked(Q,f,r,color)&&!isAttacked(P,f,r,color)||(F.centrePawn&&f===b.f&&r===b.r))F.centreNew.push(sq(f,r))});
  // enemy pieces the moved piece attacks afterwards
  legalMoves(Q,color,{f:b.f,r:b.r}).forEach(x=>{if(x.captured&&x.captured!=='k')F.targets.push({type:x.captured,sq:sq(x.f,x.r),v:VAL[x.captured]})});
  // pieces of ours that got more room (a pawn move that "opens" a bishop or the queen)
  let best=0;
  for(let r=0;r<8;r++)for(let f=0;f<8;f++){
    const q=P.b[r][f];if(!q||q.color!==color||(f===a.f&&r===a.r)||'bqr'.indexOf(q.type)<0)continue;
    const gain=mobility(Q,color,f,r)-mobility(P,color,f,r);
    if(gain>=2&&gain>best){best=gain;F.opens={type:q.type,sq:sq(f,r),gain}}
  }
  F.offers=!ep&&!F.captured&&!isPieceSafe(Q,{type:p.type,color,f:b.f,r:b.r},m)&&/gambit/i.test(openName);
  F.fianchetto=p.type==='p'&&(F.to[1]==='3'||F.to[1]==='6')&&(F.to[0]==='g'||F.to[0]==='b');
  F.recapture=!!m.captured;
  return F;
}

/* one or two plain sentences about the move */
export function explain(F,san,open){
  const nm=NAME[F.piece],out=[];
  if(F.castle)out.push(`Castles ${F.castle}: the king hops to safety and the rook comes into play, so both leave the first rank.`);
  else if(F.captured){
    out.push(`${F.piece==='p'?'The pawn':'The '+nm} takes the ${NAME[F.captured]} on ${F.to}${F.ep?' (en passant)':''}.`);
    if(F.piece==='p'&&F.centrePawn)out.push('Taking with a pawn keeps a grip on the centre.');
  }else if(F.piece==='p'){
    if(F.centrePawn)out.push(`A centre pawn to ${F.to}: it stakes a claim on the middle of the board and opens lines for the ${F.opens?NAME[F.opens.type]+' on '+F.opens.sq:'bishop and queen'}.`);
    else if(F.fianchetto)out.push(`${san} prepares to put the bishop on the long diagonal (a fianchetto), where it looks down the board from a safe home.`);
    else if(F.wing==='bishop')out.push(`The ${F.to[0]}-pawn advances to ${F.to}: it fights for the centre from the side without committing a central pawn.`);
    else out.push(`A pawn move to ${F.to}: it gains space${F.opens?` and gives the ${NAME[F.opens.type]} on ${F.opens.sq} more room`:''}.`);
  }else if(F.develops){
    const w=F.to[0]==='a'||F.to[0]==='h';
    out.push(`Develops the ${nm} to ${F.to}${w?', on the edge, where it is less active':F.centreNew.length?`, where it watches ${F.centreNew.join(' and ')} in the centre`:', an active square'}.`);
  }else if(F.piece==='q')out.push(`The queen comes out to ${F.to}. Early queen moves are risky, but here it serves a clear purpose.`);
  else if(F.piece==='r')out.push(`The rook moves to ${F.to}, using the lines that are now open.`);
  else if(F.piece==='k')out.push(`The king steps to ${F.to}, giving up castling but sidestepping something.`);
  else out.push(`The ${nm} goes to ${F.to}.`);
  const big=F.targets.filter(t=>!F.captured||t.sq!==F.to).sort((x,y)=>y.v-x.v).slice(0,2);
  if(big.length&&!F.castle)out.push(`It now attacks the ${big.map(t=>NAME[t.type]+' on '+t.sq).join(' and the ')}.`);
  if(F.opens&&F.piece!=='p')out.push(`It also frees the ${NAME[F.opens.type]} on ${F.opens.sq}.`);
  if(F.mate)out.push('That is checkmate.');else if(F.check)out.push('It gives check.');
  if(F.offers)out.push('This pawn is offered as a gambit: material is traded for faster development and the initiative.');
  if(open)out.push(`Position name: ${open}.`);
  return out.join(' ');
}

/* three escalating hints for the quiz. 1: a question about the idea, 2: which piece, 3: which squares */
export function hints(F){
  const nm=NAME[F.piece];
  let q;
  const t=F.targets.filter(x=>!F.captured||x.sq!==F.to).sort((x,y)=>y.v-x.v)[0];
  if(F.castle)q='Your king is still in the middle. How can you tuck it away and connect your rooks in one move?';
  else if(F.captured)q=`Is there something you can capture? What takes the ${NAME[F.captured]} on ${F.to}?`;
  else if(F.mate||F.check)q='Can you give check here? Which piece can do it?';
  else if(F.piece==='p'&&F.centrePawn)q='Which pawn can stake a claim in the centre (d4, e4, d5 or e5)?';
  else if(F.piece==='p'&&F.opens)q=`How do you open up the ${NAME[F.opens.type]} on ${F.opens.sq}? Which pawn is in its way?`;
  else if(F.fianchetto)q='Which pawn move prepares a bishop for the long diagonal?';
  else if(F.piece==='p')q='Which pawn move gains space and supports your plan without leaving anything loose?';
  else if(t)q=`Which of your pieces can attack the ${NAME[t.type]} on ${t.sq}?`;
  else if(F.develops)q=`You still have a ${NAME[F.piece]} on its starting square. Where would it control the centre?`;
  else q='Think about what is still undeveloped, who controls the centre and where the king is. What improves your position most?';
  return [
    q,
    `It is a ${nm} move${F.piece==='p'?`: the pawn on the ${F.from[0]}-file`:' with the '+nm+' on '+F.from}.`,
    `Move the ${nm} from ${F.from} to ${F.to}.`];
}
