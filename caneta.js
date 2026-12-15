/* ===== Modo caneta: desenha sobre a questão. Nada é salvo. ===== */
const Caneta = (()=>{
  let area, cv, cx, barra, obs, ligada=false, ferr='preto', tracos=[], atual=null, viuPen=false;
  let toques=new Map(), penAbaixada=false, penFim=0, modo='auto', larg=0, jan=0;
  const CORES={preto:'#111',vermelho:'#d32f2f',azul:'#1565c0',amarelo:'#ffd600',verde:'#00c853'};
  const escuro=()=>document.documentElement.dataset.tema==='escuro';
  const usaPen=()=> modo==='xiaomi' || (modo==='auto' && viuPen);
  function medir(){
    const w=area.clientWidth,h=area.clientHeight;
    const dpr=Math.min(window.devicePixelRatio||1, Math.sqrt(12e6/Math.max(1,w*h)));  // limite do canvas
    cv.width=w*dpr; cv.height=h*dpr; cv.style.width=w+'px'; cv.style.height=h+'px';
    cx=cv.getContext('2d'); cx.setTransform(dpr,0,0,dpr,0,0); larg=w; desenhar();
  }
  function riscar(t){
    const m=t.f==='amarelo'||t.f==='verde', b=t.f==='borracha';
    cx.save();
    cx.globalCompositeOperation=b?'destination-out':'source-over';
    cx.globalAlpha=m?.38:1;
    cx.strokeStyle=cx.fillStyle= b?'#000': (t.f==='preto'&&escuro()?'#f5f5f5':CORES[t.f]);
    cx.lineWidth=b?26:m?20:2.6; cx.lineCap='round'; cx.lineJoin='round';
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
    atual={f:ferr,id:e.pointerId,p:[ponto(e)]}; desenhar(); e.preventDefault();
  }
  function mover(e){
    if(toques.has(e.pointerId)){
      const [x,y]=toques.get(e.pointerId); toques.set(e.pointerId,[e.clientX,e.clientY]);
      if(!penAbaixada && (usaPen()||toques.size>1)){ window.scrollBy(0,(y-e.clientY)/toques.size); return; }
    }
    if(!atual||atual.id!==e.pointerId) return;
    for(const ev of (e.getCoalescedEvents?.().length?e.getCoalescedEvents():[e])) atual.p.push(ponto(ev));
    desenhar(); e.preventDefault();
  }
  function soltar(e){
    toques.delete(e.pointerId);
    if(e.pointerType==='pen'){ penAbaixada=false; penFim=Date.now(); }
    if(atual&&atual.id===e.pointerId){ tracos.push(atual); atual=null; desenhar(); }
  }
  function montarBarra(){
    barra.innerHTML='';
    const b=(txt,acao,sel,rotulo)=>{ const x=document.createElement('button'); x.textContent=txt; x.title=rotulo||txt; x.setAttribute('aria-label',rotulo||txt); if(sel)x.className='sel'; x.onclick=acao; barra.append(x); };
    b(ligada?'✏️ Desligar':'✏️ Caneta',()=>{ ligada=!ligada; cv.classList.toggle('ativa',ligada); if(ligada&&area.clientWidth!==larg) medir(); montarBarra(); },ligada,'Modo caneta');
    if(!ligada) return;
    [['⚫','preto','Caneta preta'],['🔴','vermelho','Caneta vermelha'],['🔵','azul','Caneta azul'],['🟨','amarelo','Marca-texto amarelo'],['🟩','verde','Marca-texto verde'],['🧽','borracha','Borracha']]
      .forEach(([i,f,r])=>b(i,()=>{ferr=f;montarBarra();},ferr===f,r));
    b('🗑️',()=>{tracos=[];atual=null;desenhar();},false,'Limpar tudo');
  }
  function sair(){ barra?.remove(); obs?.disconnect(); removeEventListener('resize',redim); barra=cv=cx=area=null; tracos=[]; atual=null; ligada=false; toques.clear(); penAbaixada=false; }
  // altura muda quando a barra do Chrome aparece/some: só limpa se a LARGURA mudar
  function redim(){ if(innerWidth!==jan){ jan=innerWidth; limpar(); } }
  function limpar(){ if(!area) return; tracos=[]; atual=null; medir(); }
  function iniciar(el,modoCfg){
    sair(); area=el; modo=modoCfg||'auto'; jan=innerWidth;
    cv=document.createElement('canvas'); area.append(cv);
    cv.addEventListener('pointerdown',baixar); cv.addEventListener('pointermove',mover);
    cv.addEventListener('pointerup',soltar); cv.addEventListener('pointercancel',soltar);
    barra=document.createElement('div'); barra.id='barraCaneta'; document.body.append(barra);
    medir(); montarBarra();
    obs=new ResizeObserver(()=>{ if(area && (area.clientWidth!==larg || Math.abs(area.clientHeight-parseFloat(cv.style.height))>2)) limpar(); });
    obs.observe(area);
    addEventListener('resize',redim);
  }
  return {iniciar,sair,limpar};
})();
