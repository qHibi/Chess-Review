# Smoke test of the Learn screen in headless Chrome. chess.js (CDN) is replaced by a small shim built on safety.js,
# so this checks the screen wiring and flow, not chess.js itself.
import re,sys,time,threading,http.server,socketserver,functools,os
from playwright.sync_api import sync_playwright
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
saf=open(root+'/js/classification/safety.js').read().replace('export ','')
shim=saf+'''
const FL='abcdefgh';
window.Chess=window.Chess||class{
  constructor(f){this._f=f||'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'}
  fen(){return this._f}
  board(){return parse(this._f).b.map(r=>r.map(p=>p?{type:p.type,color:p.color}:null))}
  get(s){const P=parse(this._f);return P.b[8-s[1]][FL.indexOf(s[0])]}
  in_stalemate(){return false}
  history(){return []}
  turn(){return parse(this._f).turn}
  load_pgn(){return false}
  header(){return {}}
  _all(){
    const P=parse(this._f),out=legalMoves(P,P.turn).map(m=>({from:FL[m.f0]+(8-m.r0),to:FL[m.f]+(8-m.r),piece:m.piece,color:m.color,captured:m.captured,flags:m.captured?'c':'n',m}));
    const r=P.turn==='w'?7:0,k=P.b[r][4];
    if(k&&k.type==='k'){
      if(!P.b[r][5]&&!P.b[r][6]&&P.b[r][7]&&P.b[r][7].type==='r')out.push({from:'e'+(8-r),to:'g'+(8-r),piece:'k',color:P.turn,flags:'k',castle:'s'});
      if(!P.b[r][1]&&!P.b[r][2]&&!P.b[r][3]&&P.b[r][0]&&P.b[r][0].type==='r')out.push({from:'e'+(8-r),to:'c'+(8-r),piece:'k',color:P.turn,flags:'q',castle:'l'});
    }
    return out;
  }
  moves(o){return this._all().map(m=>o&&o.verbose?m:m.from+m.to)}
  move(o){
    const m=this._all().find(x=>x.from===o.from&&x.to===o.to);if(!m)return null;
    const P=parse(this._f);let Q;
    if(m.castle){
      const r=P.turn==='w'?7:0;Q={b:P.b.map(x=>x.slice()),turn:P.turn==='w'?'b':'w'};
      const s=m.castle==='s';Q.b[r][4]=null;Q.b[r][s?6:2]={type:'k',color:P.turn};Q.b[r][s?7:0]=null;Q.b[r][s?5:3]={type:'r',color:P.turn};
    }else Q=applyMove(P,m.m);
    const san=m.castle?(m.castle==='s'?'O-O':'O-O-O'):(m.piece==='p'?(m.captured?m.from[0]+'x':'')+m.to:m.piece.toUpperCase()+(m.captured?'x':'')+m.to);
    this._f=toFen(Q)+' KQkq - 0 1';
    return {from:m.from,to:m.to,san,captured:m.captured,flags:m.flags};
  }
};
'''
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
os.chdir(root)
srv=socketserver.TCPServer(('127.0.0.1',0),H);port=srv.server_address[1]
threading.Thread(target=srv.serve_forever,daemon=True).start()
errs=[];fail=0
def ok(c,m):
    global fail
    print(('ok   ' if c else 'FAIL ')+m)
    if not c:fail+=1
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    pg=b.new_page(viewport={'width':1100,'height':900})
    pg.on('pageerror',lambda e:errs.append(str(e)+' @'+(e.stack or '')[:300]))
    pg.add_init_script('(()=>{'+shim+'})()')
    pg.route(re.compile(r'^https://'),lambda r:r.abort())
    pg.goto(f'http://127.0.0.1:{port}/index.html')
    pg.click('#bLearn')
    pg.wait_for_selector('.lrn-res')
    ok(pg.locator('.lrn-res').count()>=5,'popular openings listed')
    pg.fill('#lQ','italian game')
    pg.wait_for_timeout(300)
    ok('Italian' in pg.locator('.lrn-res b').first.inner_text(),'search shows Italian Game')
    pg.locator('.lrn-res',has_text='Giuoco Piano').first.click()
    pg.wait_for_selector('#lBoard .sq',timeout=4000)
    ok(pg.locator('#lBoard .sq').count()==64,'64 squares')
    ok(pg.locator('.lrn-glow').count()==2,'lesson highlights the move to make')
    ok('e4' in pg.locator('.lrn-c.next').inner_text(),'first lesson move is e4')
    ok(pg.locator('.lrn-br li').count()>=3,'branches listed')
    pg.screenshot(path='/tmp/learn-1.png')
    def click(sq):
        pg.locator('#lBoard .sq').nth((8-int(sq[1]))*8+'abcdefgh'.index(sq[0])).click()
    click('e2');click('e4')                       # your move
    pg.wait_for_timeout(1100)                     # opponent answers e5
    ok('e5' in pg.locator('.lrn-c.last').inner_text(),'opponent move explained')
    click('b1');click('a3')                       # wrong move (not a book move)
    print('MSG:',pg.locator('.lrn-msg').all_inner_texts())
    ok('Not that one' in pg.locator('.lrn-msg').inner_text(),'wrong move in the lesson is refused with a message')
    pg.click('[data-a=show]');pg.wait_for_timeout(1100)   # Nf3 for me, opponent plays Nc6
    click('c4') if False else None
    pg.click('[data-a=show]');pg.wait_for_timeout(1100)   # Bc4, opponent Bc5
    ok(pg.locator('.lrn-c.fin').count()==1,'lesson completes at the end of the book line')
    pg.screenshot(path='/tmp/learn-2.png')
    pg.click('[data-a=quiz]');pg.wait_for_timeout(300)
    ok('Move 1 of 3' in pg.locator('.lrn-c.q').inner_text(),'quiz starts')
    click('e2');click('e4');pg.wait_for_timeout(1000)     # right first time
    click('g1');click('h3')                               # wrong (knight to h3)
    ok(pg.locator('.lrn-hints li').count()==1,'first hint appears after a mistake')
    click('g1');click('h3');ok(pg.locator('.lrn-hints li').count()==2,'second hint')
    ok(pg.locator('.lrn-glow').count()==1,'piece highlighted on hint 2')
    pg.screenshot(path='/tmp/learn-3.png')
    click('g1');click('f3');pg.wait_for_timeout(1100)     # correct, with 2 mistakes -> 40
    [pg.click('[data-a=hint]') for _ in range(4)];pg.wait_for_timeout(2600)  # show the move
    ok(pg.locator('.lrn-pct').count()==1,'score screen')
    txt=pg.locator('.lrn-pct').inner_text();print('score',txt)
    ok(txt=='47%','score is (100+40+0)/3 = 47%')
    ok(pg.locator('.lrn-rows li').count()==3,'per-move breakdown')
    pg.screenshot(path='/tmp/learn-4.png',full_page=True)
    ok('chess.learn' in pg.evaluate('Object.keys(localStorage).join()'),'score saved')
    pg.click('#lBack');ok(pg.evaluate('document.body.dataset.screen')=='import','back to import')
    b.close()
print('page errors:',errs)
sys.exit(1 if fail or errs else 0)
