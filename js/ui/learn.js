import {$} from '../util.js';
import {PIECE_URL} from '../config.js';
import {showScreen} from '../screens.js';
import {loadOpenings,OPEN} from '../openings.js';
import {sfx,moveSfx} from '../sound.js';
import {searchOpenings,buildLesson,defaultSide,pgnOf,pointsFor,summarize,loadScores,saveScore,lineKey,MAX_EVENTS,isBookMove,bookInfo} from '../learn/core.js';
import {pieceName} from '../learn/explain.js';

/* ---------- Learn openings: search -> guided lesson -> quiz ---------- */
const L={row:null,lesson:null,side:'w',mode:'lesson',ply:0,chess:null,sel:null,busy:false,
  events:0,results:[],hintsShown:[],hintSq:[],last:null,msg:'',lastText:null,timer:0,flip:false};
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const FILES='abcdefgh';
const step=()=>L.lesson.steps[L.ply];
const mine=()=>L.ply<L.lesson.steps.length&&step().color===L.side;
const done=()=>L.ply>=L.lesson.steps.length;
const SIDE=c=>c==='w'?'White':'Black';

export function initLearn(){
  $('bLearn').onclick=openLearn;
  $('lBack').onclick=()=>{clearTimeout(L.timer);showScreen('import')};
  $('lOther').onclick=()=>{clearTimeout(L.timer);$('lPlay').hidden=true;$('lSearch').hidden=false;renderResults()};
  $('lRestart').onclick=()=>L.mode==='quiz'?startQuiz():startLesson();
  $('lSide').onclick=()=>{L.side=L.side==='w'?'b':'w';L.flip=L.side==='b';L.mode==='quiz'?startQuiz():startLesson()};
  let t=0;$('lQ').oninput=()=>{clearTimeout(t);t=setTimeout(renderResults,120)};
}
async function openLearn(){
  showScreen('learn');
  if(!OPEN.ok){$('lMsg').textContent='Loading the opening list…';await loadOpenings()}
  if(!OPEN.ok){$('lMsg').textContent='openings.txt could not be loaded, so there is nothing to search.';return}
  if(L.row&&!$('lPlay').hidden)return;
  $('lSearch').hidden=false;renderResults();$('lQ').focus({preventScroll:true});
}

/* ---------- search ---------- */
const POPULAR=['Italian Game','Sicilian Defense','Queen\'s Gambit','Ruy Lopez','French Defense','Caro-Kann Defense','London System','King\'s Indian Defense','Scotch Game','Vienna Game'];
function renderResults(){
  const q=$('lQ').value.trim(),box=$('lRes'),sc=loadScores();
  box.replaceChildren();
  let rows;
  if(q)rows=searchOpenings(q);
  else rows=POPULAR.map(n=>OPEN.list.find(r=>r.name===n)).filter(Boolean);
  $('lMsg').textContent=q?(rows.length?`${rows.length}${rows.length>=40?'+':''} lines found. The shortest ones come first.`:'No opening matches that. Try a shorter name or an ECO code like B20.'):'Popular openings (or type to search all '+OPEN.list.length+' lines):';
  rows.forEach(r=>{
    const b=document.createElement('button');b.type='button';b.className='imp-g lrn-res';
    const s=sc[lineKey(r)];
    b.innerHTML=`<span class="lrn-rt"><b>${esc(r.name)}</b><small>${esc(r.eco)} · ${esc(pgnOf(r,Math.min(r.san.length,8)))}${r.san.length>8?' …':''}</small></span>`+
      `<small class="lrn-rn">${r.uci.length} moves${s?` · best ${s.best}%`:''}</small>`;
    b.onclick=()=>openLine(r);
    box.appendChild(b);
  });
}
function openLine(row){
  L.row=row;L.lesson=buildLesson(row);L.side=defaultSide(row);L.flip=L.side==='b';
  $('lSearch').hidden=true;$('lPlay').hidden=false;
  $('lTitle').textContent=row.name;
  $('lSub').textContent=`${row.eco} · ${pgnOf(row)}`;
  scrollTo(0,0);startLesson();
}

/* ---------- game flow ---------- */
function reset(mode){
  clearTimeout(L.timer);
  L.mode=mode;L.ply=0;L.chess=new Chess();L.sel=null;L.busy=false;L.events=0;L.results=[];L.hintsShown=[];L.hintSq=[];L.last=null;L.msg='';L.lastText=null;
  $('lSide').textContent='Playing '+SIDE(L.side);
}
function startLesson(){reset('lesson');paint();afterMove()}
function startQuiz(){reset('quiz');paint();afterMove()}

/* after any move: let the opponent answer, or finish */
function afterMove(){
  if(done())return finish();
  if(!mine()){
    L.busy=true;paint();
    L.timer=setTimeout(()=>{play(step().uci,true);L.busy=false;L.events=0;L.hintsShown=[];L.hintSq=[];L.msg='';afterMove()},L.ply===0?350:650);
    return;
  }
  L.busy=false;paint();
}
function play(uci,byOpp){
  const st=step(),mv=L.chess.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]||'q'});
  if(!mv)return false;
  L.last={from:mv.from,to:mv.to};L.slide=uci.slice(0,2);
  moveSfx(mv.san,L.chess.fen());
  if(byOpp&&L.mode==='lesson')L.lastText={st,who:'Opponent'};
  else if(byOpp)L.lastText={st,who:'Opponent',brief:true};
  else if(L.mode==='lesson')L.lastText={st,who:'You'};
  L.ply++;L.sel=null;
  return true;
}
function finish(){
  paint();
  if(L.mode==='quiz'){
    const s=summarize(L.results);saveScore(L.row,s.pct);sfx('done');
  }
}

/* ---------- the board ---------- */
function paintBoard(){
  const el=$('lBoard'),ch=L.chess,bd=ch.board(),prevMoves=L.last;
  const legal=(L.sel&&mine()&&!L.busy)?ch.moves({verbose:true}).filter(m=>m.from===L.sel):[];
  const guide=L.mode==='lesson'&&mine()&&!L.busy&&!done()?[step().uci.slice(0,2),step().uci.slice(2,4)]:[];
  const hs=L.mode==='quiz'?L.hintSq:[];
  el.replaceChildren();
  for(let r=0;r<8;r++)for(let f=0;f<8;f++){
    const rr=L.flip?7-r:r,ff=L.flip?7-f:f,name=FILES[ff]+(8-rr),p=bd[rr][ff];
    const sq=document.createElement('div');sq.className='sq '+((rr+ff)%2===0?'l':'d');
    if(L.sel===name)sq.classList.add('sel');
    const tgt=legal.find(m=>m.to===name);
    if(tgt)sq.classList.add(tgt.captured||tgt.flags.includes('e')?'cap':'dot');
    if(prevMoves&&(name===prevMoves.from||name===prevMoves.to)){const h=document.createElement('div');h.className='hl';h.style.background='#7aa6ff';h.style.opacity='.35';sq.appendChild(h)}
    if(guide.includes(name)||hs.includes(name)){const h=document.createElement('div');h.className='lrn-glow'+(guide.length&&name===guide[1]?' to':'');sq.appendChild(h)}
    if(f===0){const t=document.createElement('span');t.className='co r';t.textContent=8-rr;sq.appendChild(t)}
    if(r===7){const t=document.createElement('span');t.className='co f';t.textContent=FILES[ff];sq.appendChild(t)}
    if(p){
      const img=new Image();img.crossOrigin='anonymous';img.className='pc';img.draggable=false;img.alt=p.color+p.type;
      img.src=PIECE_URL(p.color,p.type.toUpperCase());
      img.onerror=()=>{img.remove();const s=document.createElement('div');s.className='pc-fb';s.textContent={k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'}[p.type];sq.appendChild(s)};
      sq.appendChild(img);
      if(prevMoves&&L.slide&&name===prevMoves.to){
        const a=L.slide,fx=FILES.indexOf(a[0]),fy=8-(+a[1]),dx=L.flip?7-fx:fx,dy=L.flip?7-fy:fy;
        img.style.transform=`translate(${(dx-f)*100}%,${(dy-r)*100}%)`;
        requestAnimationFrame(()=>requestAnimationFrame(()=>{img.classList.add('sliding');img.style.transform=''}));
      }
    }
    sq.onclick=()=>onSquare(name);
    el.appendChild(sq);
  }
  L.slide=null;
}
function onSquare(name){
  if(L.busy||done()||!mine())return;
  const ch=L.chess,pc=ch.get(name);
  if(L.sel){
    const m=ch.moves({verbose:true}).find(x=>x.from===L.sel&&x.to===name);
    if(m){const from=L.sel;return attempt(from+name+(m.promotion?'q':''),from)}
  }
  L.sel=pc&&pc.color===L.side?name:null;
  paintBoard();
}
function attempt(uci,from){
  const st=step();
  if(uci===st.uci||(st.uci.length===5&&uci.slice(0,4)===st.uci.slice(0,4))){
    const wasEvents=L.events;
    if(L.mode==='quiz')L.results.push({san:st.san,events:wasEvents,color:st.color});
    L.slide=from;
    play(st.uci,false);L.events=0;L.hintsShown=[];L.hintSq=[];L.msg='';
    return afterMove();
  }
  // a different move
  L.sel=null;shake();
  const path=L.lesson.steps.slice(0,L.ply).map(s=>s.uci);
  const book=isBookMove(path,uci)?bookInfo(path,uci):null;
  if(L.mode==='lesson'){
    L.msg=book?`That is a real book move too (${book.san}${book.name?', '+book.name:''}), but this lesson follows ${st.san}. Play the glowing piece.`:`Not that one. Play the glowing ${pieceName(st.F.piece)} from ${st.F.from} to ${st.F.to}.`;
    return paint();
  }
  L.events++;
  const pre=book?`${book.san} is a known book move${book.name?' ('+book.name+')':''}, but it is not the main line we are drilling. `:'That is not the main-line move. ';
  if(L.events>=MAX_EVENTS)return reveal(pre);
  L.msg=pre+(L.events<MAX_EVENTS-1?'Here is a hint.':'Last hint, then I will show it.');
  showHints(L.events);paint();
}
function showHints(n){
  const h=step().hints;L.hintsShown=h.slice(0,Math.min(n,3));
  L.hintSq=n>=3?[step().F.from,step().F.to]:n>=2?[step().F.from]:[];
}
function reveal(pre=''){
  const st=step();
  L.results.push({san:st.san,events:MAX_EVENTS,color:st.color});
  L.msg=pre+`The move was ${st.san}. ${st.text}`;
  L.slide=st.F.from;
  const keep=L.msg;
  play(st.uci,false);L.events=0;L.hintsShown=[];L.hintSq=[];
  L.msg=keep;
  L.busy=true;paint();
  L.timer=setTimeout(()=>{L.busy=false;L.msg=keep;afterMove()},1600);
}
function hintBtn(){
  if(L.mode!=='quiz'||!mine()||L.busy)return;
  L.events++;
  if(L.events>=MAX_EVENTS)return reveal('');
  showHints(L.events);L.msg='';paint();
}
function shake(){const b=$('lBoard');b.classList.remove('shake');void b.offsetWidth;b.classList.add('shake')}

/* ---------- side panel ---------- */
const card=(cls,html)=>`<div class="lrn-c ${cls}">${html}</div>`;
function branchesHtml(st,title,open=true){
  if(!st.branches.length)return card('br',`<h4>${title}</h4><p>This is the only book move here. The line has no side branches at this point.</p>`);
  const rows=st.branches.map(b=>`<li><b>${esc(b.san)}</b> <span>${esc(b.name)}</span><small>${esc(b.note)}</small></li>`).join('');
  return `<details class="lrn-c br"${open?' open':''}><summary>${title}</summary><ul class="lrn-br">${rows}</ul></details>`;
}
function dots(){
  const st=L.lesson.steps,mineIdx=[];st.forEach((s,i)=>{if(s.color===L.side)mineIdx.push(i)});
  $('lDots').innerHTML=st.map((s,i)=>{
    let c='d';if(i<L.ply)c+=' ok';else if(i===L.ply)c+=' now';
    const r=L.mode==='quiz'&&i<L.ply&&s.color===L.side?L.results[mineIdx.indexOf(i)]:null;
    if(r)c=c.replace(' ok','')+(r.events===0?' ok':r.events>=MAX_EVENTS?' bad':' mid');
    return `<i class="${c}" title="${esc((i%2?'':(i/2+1)+'. ')+s.san)}"></i>`;
  }).join('');
}
function paint(){
  paintBoard();dots();
  $('lBarTop').textContent=`${SIDE(L.flip?'w':'b')}${L.side===(L.flip?'w':'b')?' (you)':' (opponent)'}`;
  $('lBarBot').textContent=`${SIDE(L.flip?'b':'w')}${L.side===(L.flip?'b':'w')?' (you)':' (opponent)'}`;
  const body=$('lBody'),mode=L.mode;
  let h='';
  h+=`<div class="lrn-tabs"><span class="${mode==='lesson'?'on':''}">1 · Lesson</span><span class="${mode==='quiz'?'on':''}">2 · Quiz</span></div>`;
  if(mode==='lesson')h+=lessonHtml();else h+=quizHtml();
  body.innerHTML=h;
  body.querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>act(b.dataset.a));
}
function lessonHtml(){
  let h='';
  if(L.lastText){
    const {st,who}=L.lastText;
    h+=card('last',`<h4>${who==='You'?'You played':'Opponent played'} <b>${esc(st.san)}</b></h4><p>${esc(st.text)}</p>`);
  }
  if(done()){
    const o=L.lesson.steps.filter(s=>s.open).pop();
    h+=card('fin',`<h4>Lesson complete</h4><p>You have reached the end of the book line${o?': <b>'+esc(o.open)+'</b>':''}. Now see how much of it you remember.</p>`+
      `<div class="lrn-btns"><button class="primary" data-a="quiz">Start the quiz</button><button data-a="again">Replay the lesson</button></div>`);
    return h;
  }
  if(!mine()){return h+card('wait','<p>Opponent is thinking…</p>')}
  const st=step();
  h+=card('next',`<h4>Your move: <b>${esc(st.san)}</b></h4><p>${esc(st.text)}</p><p class="lrn-do">Make it on the board: move the glowing ${pieceName(st.F.piece)} from <b>${st.F.from}</b> to <b>${st.F.to}</b>.</p>`+
    (L.msg?`<p class="lrn-msg">${esc(L.msg)}</p>`:'')+`<div class="lrn-btns"><button data-a="show">Play it for me</button></div>`);
  h+=branchesHtml(st,st.branches.length?'Other book moves here (the branches)':'Branches');
  if(L.lastText&&L.lastText.who==='Opponent'&&L.lastText.st.branches.length)h+=branchesHtml(L.lastText.st,'What the opponent could have played instead',false);
  return h;
}
function quizHtml(){
  let h='';
  const total=L.lesson.steps.filter(s=>s.color===L.side).length;
  if(L.busy)return h+card('wait',`<p>${L.msg?esc(L.msg):'Opponent plays…'}</p>`);
  if(done()){
    const s=summarize(L.results),best=loadScores()[lineKey(L.row)];
    h+=card('score',`<div class="lrn-pct">${s.pct}%</div><div class="lrn-grade">${esc(s.grade)}</div>`+
      `<p>${s.perfect} of ${s.total} moves first try, no hints. Score = average of points per move compared with the main line (100 first try, 70, 40, 15 after each hint or mistake, 0 if the move had to be shown).</p>`+
      (best?`<p class="lrn-best">Best: ${best.best}% · attempts: ${best.tries}</p>`:''));
    h+=card('rows',`<h4>Move by move</h4><ol class="lrn-rows">${L.results.map((r,i)=>`<li class="${r.events===0?'ok':r.events>=MAX_EVENTS?'bad':'mid'}"><b>${esc(r.san)}</b><span>${r.events===0?'First try':r.events>=MAX_EVENTS?'Shown':r.events+(r.events===1?' hint/mistake':' hints/mistakes')}</span><em>${pointsFor(r.events)}</em></li>`).join('')}</ol>`);
    h+=`<div class="lrn-btns"><button class="primary" data-a="quiz">Try again</button><button data-a="lesson">Back to the lesson</button><button data-a="other">Other opening</button></div>`;
    return h;
  }
  const n=L.results.length+(L.busy?0:1),live=L.results.length?summarize(L.results).pct:null;
  const st=step();
  h+=card('q',`<h4>Move ${Math.min(n,total)} of ${total}</h4><p>${L.busy?'':`Play the best move of the line as ${SIDE(L.side)}.`}</p>`+
    (L.msg?`<p class="lrn-msg">${esc(L.msg)}</p>`:'')+
    (L.hintsShown.length?`<ol class="lrn-hints">${L.hintsShown.map(x=>`<li>${esc(x)}</li>`).join('')}</ol>`:'')+
    (L.busy?'':`<div class="lrn-btns"><button data-a="hint">${L.events>=MAX_EVENTS-1?'Show the move':L.events?'Another hint':'Hint'}</button></div>`)+
    (live!==null?`<p class="lrn-live">Score so far: ${live}%</p>`:''));
  return h;
}
function act(a){
  if(a==='show'&&mine()){const st=step();L.slide=st.F.from;play(st.uci,false);L.msg='';afterMove()}
  else if(a==='quiz')startQuiz();
  else if(a==='again'||a==='lesson')startLesson();
  else if(a==='hint')hintBtn();
  else if(a==='other')$('lOther').click();
}
