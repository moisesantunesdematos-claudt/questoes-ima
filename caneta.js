/* ===== Modo caneta: desenha sobre a questão (caneta, marca-texto, borracha). Nada é salvo em disco: some ao sair dos cadernos. =====
   Funciona com dedo, caneta capacitiva simples e caneta Xiaomi. */
const Caneta = (()=>{
  let area, cv, cx, barra, obs, ligada=false, ferr='preto', tracos=[], atual=null, viuPen=false;
  let toques=new Map(), penAbaixada=false, penFim=0, modo='auto', larg=0, jan=0;
  let formaK='rect', corForma='vermelho', ultPen='preto';
  const guardadas=new Map(); let chave=null;   // anotações de cada questão, enquanto estiver nos cadernos
  const larguras={pen:2.6,marc:20,forma:2.6,borracha:26};
  const CORES={preto:'#111',vermelho:'#d32f2f',azul:'#1565c0',amarelo:'#ffd600',verde:'#00c853'};
  const ehMarc=f=>f==='amarelo'||f==='verde';
  const chaveL=f=>f==='borracha'?'borracha':f==='forma'?'forma':ehMarc(f)?'marc':'pen';
  const escuro=()=>document.documentElement.dataset.tema==='escuro';
  const usaPen=()=> modo==='xiaomi' || (modo==='auto' && viuPen);
  function medir(){
    const w=area.clientWidth,h=area.clientHeight;
    const dpr=Math.min(window.devicePixelRatio||1, Math.sqrt(12e6/Math.max(1,w*h)));  // limite do canvas
    cv.width=w*dpr; cv.height=h*dpr; cv.style.width=w+'px'; cv.style.height=h+'px';
    cx=cv.getContext('2d'); cx.setTransform(dpr,0,0,dpr,0,0); larg=w; desenhar();
  }
  function figura(t){
    const [x1,y1]=t.a,[x2,y2]=t.b; cx.beginPath();
    if(t.k==='rect') cx.rect(Math.min(x1,x2),Math.min(y1,y2),Math.abs(x2-x1),Math.abs(y2-y1));
    else if(t.k==='ell') cx.ellipse((x1+x2)/2,(y1+y2)/2,Math.abs(x2-x1)/2,Math.abs(y2-y1)/2,0,0,7);
    else{
      cx.moveTo(x1,y1); cx.lineTo(x2,y2);
      if(t.k==='seta'){ const a=Math.atan2(y2-y1,x2-x1), L=Math.max(10,t.w*4.5);
        cx.moveTo(x2-L*Math.cos(a-.45),y2-L*Math.sin(a-.45)); cx.lineTo(x2,y2); cx.lineTo(x2-L*Math.cos(a+.45),y2-L*Math.sin(a+.45)); }
    }
    cx.stroke();
  }
  function riscar(t){
    const b=t.f==='borracha', fm=t.f==='forma', cor=fm?t.cor:t.f, m=ehMarc(cor)&&!b;
    cx.save();
    cx.globalCompositeOperation=b?'destination-out':'source-over';
    cx.globalAlpha=m&&!fm?.38:1;
    cx.strokeStyle=cx.fillStyle= b?'#000': (cor==='preto'&&escuro()?'#f5f5f5':CORES[cor]);
    cx.lineWidth=t.w; cx.lineCap='round'; cx.lineJoin='round';
    if(fm){ figura(t); cx.restore(); return; }
    const p=t.p; cx.beginPath();
    if(p.length<3){ cx.arc(p[0][0],p[0][1],cx.lineWidth/2,0,7); cx.fill(); }
    else{
      cx.moveTo(p[0][0],p[0][1]);
      for(let i=1;i<p.length-1;i++) cx.quadraticCurveTo(p[i][0],p[i][1],(p[i][0]+p[i+1][0])/2,(p[i][1]+p[i+1][1])/2);
      cx.lineTo(p.at(-1)[0],p.at(-1)[1]); cx.stroke();
    }
    cx.restore();
  }
  function desenhar(){ if(!cx) return; cx.clearRect(0,0,cv.width,cv.height); tracos.forEach(riscar); if(atual) riscar(atual); }
  const ponto=e=>{ const r=cv.getBoundingClientRect(); return [e.clientX-r.left,e.clientY-r.top]; };
  function baixar(e){
    if(!ligada) return;
    if(e.pointerType==='pen'){ viuPen=true; if(modo==='simples'){} else penAbaixada=true; }
    if(e.pointerType==='touch'){
      if(penAbaixada || Date.now()-penFim<500) return;              // palma
      toques.set(e.pointerId,[e.clientX,e.clientY]);
      if(usaPen()) return;                                           // dedo só rola
      if(toques.size>1){ atual=null; desenhar(); return; }           // dois dedos rolam
    } else if(e.button>0) return;
    cv.setPointerCapture(e.pointerId);
    const p=ponto(e);
    atual= ferr==='forma' ? {f:'forma',k:formaK,cor:corForma,w:larguras.forma,id:e.pointerId,a:p,b:p}
                          : {f:ferr,w:larguras[chaveL(ferr)],id:e.pointerId,p:[p]};
    desenhar(); e.preventDefault();
  }
  function mover(e){
    if(toques.has(e.pointerId)){
      const [x,y]=toques.get(e.pointerId); toques.set(e.pointerId,[e.clientX,e.clientY]);
      if(!penAbaixada && (usaPen()||toques.size>1)){ window.scrollBy(0,(y-e.clientY)/toques.size); return; }
    }
    if(!atual||atual.id!==e.pointerId) return;
    if(atual.f==='forma') atual.b=ponto(e);
    else for(const ev of (e.getCoalescedEvents?.().length?e.getCoalescedEvents():[e])) atual.p.push(ponto(ev));
    desenhar(); e.preventDefault();
  }
  function soltar(e){
    toques.delete(e.pointerId);
    if(e.pointerType==='pen'){ penAbaixada=false; penFim=Date.now(); }
    if(atual&&atual.id===e.pointerId){
      const t=atual; atual=null;
      if(!(t.f==='forma' && Math.hypot(t.b[0]-t.a[0],t.b[1]-t.a[1])<4)) tracos.push(t);
      desenhar();
    }
  }
  const ROTULO_MODO={auto:'Automático',simples:'Dedo / caneta simples',xiaomi:'Caneta Xiaomi'};
  function montarBarra(){
    barra.innerHTML='';
    const b=(txt,acao,sel,rotulo)=>{ const x=document.createElement('button'); x.textContent=txt; x.title=rotulo||txt; x.setAttribute('aria-label',rotulo||txt); if(sel)x.className='sel'; x.onclick=acao; barra.append(x); return x; };
    b(ligada?'✏️ Desligar':'✏️ Caneta',()=>{ ligada=!ligada; cv.classList.toggle('ativa',ligada); if(ligada&&area.clientWidth!==larg) medir(); montarBarra(); },ligada,'Modo caneta');
    if(!ligada) return;
    [['⚫','preto','Caneta preta'],['🔴','vermelho','Caneta vermelha'],['🔵','azul','Caneta azul'],['🟨','amarelo','Marca-texto amarelo'],['🟩','verde','Marca-texto verde']]
      .forEach(([i,f,r])=>b(i,()=>{ if(ferr==='forma') corForma=f; else{ ferr=f; ultPen=f; } montarBarra(); },ferr==='forma'?corForma===f:ferr===f,r));
    b('🧽',()=>{ferr='borracha';montarBarra();},ferr==='borracha','Borracha');
    b('🖊',()=>{ferr=ultPen;montarBarra();},ferr!=='forma'&&ferr!=='borracha','Voltar à caneta');
    b('↶',()=>{ tracos.pop(); atual=null; desenhar(); },false,'Desfazer o último traço');
    b('🗑️',()=>{tracos=[];atual=null;desenhar();},false,'Limpar tudo');
    const lb=document.createElement('label'); lb.className='slidCaneta'; const k=chaveL(ferr);
    lb.innerHTML=`Grossura <input type="range" min="1" max="${k==='borracha'||k==='marc'?60:20}" step="0.5" value="${larguras[k]}"> <b>${larguras[k]}</b>`;
    lb.querySelector('input').oninput=e=>{ larguras[k]=+e.target.value; lb.querySelector('b').textContent=e.target.value; };
    barra.append(lb);
    b('👆 '+ROTULO_MODO[modo],()=>{ modo=modo==='auto'?'simples':modo==='simples'?'xiaomi':'auto'; try{ gravar('config',{chave:'caneta',valor:modo}); }catch{} montarBarra(); },false,'Tipo de caneta: toque para trocar');
  }
  function sair(){ if(chave&&cv) guardadas.set(chave,{tracos:tracos.slice(),larg}); chave=null; barra?.remove(); obs?.disconnect(); removeEventListener('resize',redim); barra=cv=cx=area=null; tracos=[]; atual=null; ligada=false; toques.clear(); penAbaixada=false; }
  // altura muda quando a barra do Chrome aparece/some: só limpa se a LARGURA mudar
  function redim(){ if(innerWidth!==jan){ jan=innerWidth; limpar(); } }
  function limpar(){ if(!area) return; tracos=[]; atual=null; medir(); }
  function iniciar(el,modoCfg,id){
    sair(); area=el; modo=modoCfg||'auto'; jan=innerWidth; chave=id||null;
    cv=document.createElement('canvas'); area.append(cv);
    cv.addEventListener('pointerdown',baixar); cv.addEventListener('pointermove',mover);
    cv.addEventListener('pointerup',soltar); cv.addEventListener('pointercancel',soltar);
    barra=document.createElement('div'); barra.id='barraCaneta'; document.body.append(barra);
    medir(); montarBarra();
    const g=chave&&guardadas.get(chave); if(g&&g.larg===larg){ tracos=g.tracos.slice(); desenhar(); }
    obs=new ResizeObserver(()=>{ if(!area) return; if(area.clientWidth!==larg) limpar(); else if(Math.abs(area.clientHeight-parseFloat(cv.style.height))>2) medir(); });
    obs.observe(area);
    addEventListener('resize',redim);
  }
  return {iniciar,sair,limpar,esquecer:()=>guardadas.clear()};
})();
