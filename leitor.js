/* ===== Leitor e editor de PDF (funciona offline). Os PDFs e as anotações ficam só neste aparelho. ===== */
const PDF_BD='moises-estuda-pdfs';

/* ----- Banco próprio dos PDFs (separado do banco de estudos; backups não carregam PDFs pesados) ----- */
const pdfBD=()=>pdfBD.p||(pdfBD.p=new Promise((ok,er)=>{
  let preso; const r=indexedDB.open(PDF_BD,2);   // v2: só CRIA as tabelas dos áudios; as antigas não são tocadas
  r.onupgradeneeded=()=>{ for(const n of ['arquivos','dados','notas','audios','audiodados','audioestado']) if(!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n,{keyPath:'id'}); };
  r.onblocked=()=>{ const m=()=>avisar('Feche as outras abas ou janelas deste app para terminar a atualização. Nada foi perdido.'); m(); preso=setInterval(m,3000); };
  r.onsuccess=()=>{ clearInterval(preso); const b=r.result; b.onversionchange=()=>{ b.close(); pdfBD.p=null; }; b.onclose=()=>{ pdfBD.p=null; }; ok(b); };
  r.onerror=()=>{ clearInterval(preso); pdfBD.p=null; er(r.error); };
}));
const pdfOp=async(n,modo,f)=>{ const b=await pdfBD(); return new Promise((ok,er)=>{ const t=b.transaction(n,modo), q=f(t.objectStore(n)); t.oncomplete=()=>ok(q&&q.result); t.onerror=t.onabort=()=>er(t.error); }); };
const pdfTodos=n=>pdfOp(n,'readonly',s=>s.getAll());
const pdfPegar=(n,k)=>pdfOp(n,'readonly',s=>s.get(k));
const pdfGravar=(n,v)=>pdfOp(n,'readwrite',s=>s.put(v));
const pdfApagar=(n,k)=>pdfOp(n,'readwrite',s=>s.delete(k));

/* ----- Bibliotecas (carregadas só quando precisa; ficam no cache do app) ----- */
const libCarregada={};
const carregarLib=src=>libCarregada[src]||(libCarregada[src]=new Promise((ok,er)=>{
  const s=document.createElement('script'); s.src=src; s.onload=ok;
  s.onerror=()=>{ delete libCarregada[src]; er(new Error('Não consegui carregar '+src+'. Abra o app uma vez com internet para atualizar.')); };
  document.head.append(s); }));
async function pdfjs(){ await carregarLib('pdf.min.js'); pdfjsLib.GlobalWorkerOptions.workerSrc='pdf.worker.min.js'; return pdfjsLib; }
function baixarBlob(nome,blob){
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=nomeSeguro(nome);
  document.body.append(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href),15000);
}
const tamanhoLegivel=b=>b>=1048576?(b/1048576).toFixed(1).replace('.',',')+' MB':Math.max(1,Math.round(b/1024))+' KB';

/* ===== Lista de PDFs ===== */
async function telaPdfs(){
  const lista=(await pdfTodos('arquivos')).sort((a,b)=>b.criado-a.criado);
  const tempoDe=id=>D.tempos.filter(t=>t.caderno==='pdf-'+id).reduce((s,t)=>s+t.seg,0);
  tela().innerHTML=`<div class="cartao"><b>📄 Leitor e editor de PDF</b>
      <div class="suave">Os PDFs e as anotações ficam só neste aparelho. O tempo de leitura vai para o assunto que você escolher.</div>
      <div class="linha"><button class="pri" id="novo">➕ Abrir um PDF</button></div></div>
    ${lista.map(p=>`<div class="cartao"><b>${p.audio?'🎧 ':''}${esc(p.nome)}</b>
      <div class="suave">${esc(nomeCurto(p.assunto))} · ${tamanhoLegivel(p.tam||0)} · ${dur(tempoDe(p.id))} de leitura${p.pag>1?` · parou na pág. ${p.pag}`:''}</div>
      <div class="linha"><a class="btn pri" href="#/pdf/${p.id}">📖 Abrir</a><button data-ex="${p.id}">📤 Exportar com anotações</button><button data-au="${p.id}">🎧 ${p.audio?'Trocar áudio':'Áudio'}</button><button data-ed="${p.id}">✏️ Nome e assunto</button><button class="perigo" data-ap="${p.id}">Apagar</button></div></div>`).join('')||'<p class="suave">Nenhum PDF ainda.</p>'}`;
  const $=s=>tela().querySelector(s);
  $('#novo').onclick=()=>{
    const d=janela(`<h3>Abrir PDF</h3><label>Arquivo<br><input type="file" accept="application/pdf,.pdf" data-f></label>
      <label>Assunto (para contar o tempo)<br><select data-as style="max-width:100%">${opAssuntos('')}</select></label>
      <button class="pri" data-ok>Abrir</button>`);
    d.querySelector('[data-ok]').onclick=async()=>{
      const f=d.querySelector('[data-f]').files[0]; if(!f) return avisar('Escolha um arquivo PDF.');
      const cab=new Uint8Array(await f.slice(0,5).arrayBuffer()), ehPdf=String.fromCharCode(...cab).startsWith('%PDF');
      if(!ehPdf) return avisar('Este arquivo não parece ser um PDF.');
      const id=Date.now().toString(36)+Math.random().toString(36).slice(2,6);
      try{
        await pdfGravar('dados',{id,dados:new Blob([await f.arrayBuffer()],{type:'application/pdf'})});
        await pdfGravar('arquivos',{id,nome:f.name.replace(/\.pdf$/i,''),assunto:d.querySelector('[data-as]').value,tam:f.size,criado:Date.now(),pag:1});
      }catch(e){ return avisar('Não consegui guardar o PDF: '+e.message); }
      d.close(); location.hash='#/pdf/'+id;
    };
  };
  tela().querySelectorAll('[data-ex]').forEach(b=>b.onclick=async()=>{ b.disabled=true; try{ await exportarPdf(b.dataset.ex); }catch(e){ avisar('Erro ao exportar: '+e.message); } b.disabled=false; });
  tela().querySelectorAll('[data-ed]').forEach(b=>b.onclick=async()=>{
    const p=await pdfPegar('arquivos',b.dataset.ed);
    const d=janela(`<h3>Nome e assunto</h3><label>Nome<br><input data-n style="width:100%" value="${esc(p.nome)}"></label>
      <label>Assunto<br><select data-as style="max-width:100%">${opAssuntos(p.assunto)}</select></label><button class="pri" data-ok>Salvar</button>`);
    d.querySelector('[data-ok]').onclick=async()=>{ p.nome=d.querySelector('[data-n]').value.trim()||p.nome; p.assunto=d.querySelector('[data-as]').value; await pdfGravar('arquivos',p); d.close(); telaPdfs(); };
  });
  tela().querySelectorAll('[data-ap]').forEach(b=>b.onclick=async()=>{
    if(!confirm('Apagar este PDF e as anotações dele deste aparelho? O tempo de leitura já contado continua.')) return;
    for(const n of ['arquivos','dados','notas']) await pdfApagar(n,b.dataset.ap);
    telaPdfs();
  });
  await Som.naLista(tela(),telaPdfs);
}

/* ===== Geometria e desenho das anotações (tudo em pontos do PDF; y para baixo) ===== */
const f2=n=>Math.round(n*100)/100;
const PALETA=['#111111','#d32f2f','#1565c0','#2e7d32','#ef6c00','#6a1b9a','#ffeb3b','#ffffff'];
const mc=document.createElement('canvas').getContext('2d');
function medirTexto(o){
  mc.font=`${o.s}px Helvetica, Arial, sans-serif`;
  const l=String(o.txt).split('\n'); return [Math.max(...l.map(t=>mc.measureText(t).width),o.s*.5), l.length*o.s*1.2];
}
function caminho(p){
  if(p.length<3) return 'M'+p.map(q=>f2(q[0])+' '+f2(q[1])).join('L')+(p.length===1?`L${f2(p[0][0])} ${f2(p[0][1]+.01)}`:'');
  let d=`M${f2(p[0][0])} ${f2(p[0][1])}`;
  for(let i=1;i<p.length-1;i++) d+=`Q${f2(p[i][0])} ${f2(p[i][1])} ${f2((p[i][0]+p[i+1][0])/2)} ${f2((p[i][1]+p[i+1][1])/2)}`;
  return d+`L${f2(p.at(-1)[0])} ${f2(p.at(-1)[1])}`;
}
const caixaForma=o=>[Math.min(o.x1,o.x2),Math.min(o.y1,o.y2),Math.max(o.x1,o.x2),Math.max(o.y1,o.y2)];
function caixaDe(o){
  switch(o.t){
    case 'pen':{ const xs=o.p.map(q=>q[0]), ys=o.p.map(q=>q[1]), m=o.w/2; return [Math.min(...xs)-m,Math.min(...ys)-m,Math.max(...xs)+m,Math.max(...ys)+m]; }
    case 'hl':{ return [Math.min(...o.r.map(r=>r[0])),Math.min(...o.r.map(r=>r[1])),Math.max(...o.r.map(r=>r[0]+r[2])),Math.max(...o.r.map(r=>r[1]+r[3]))]; }
    case 'txt':{ const [w,h]=medirTexto(o); return [o.x,o.y,o.x+w,o.y+h]; }
    default: return caixaForma(o);
  }
}
/* pontas de seta: triângulo */
function pontaSeta(o){
  const a=Math.atan2(o.y2-o.y1,o.x2-o.x1), L=Math.max(7,o.w*4.5), A=.45;
  return [[o.x2,o.y2],[o.x2-L*Math.cos(a-A),o.y2-L*Math.sin(a-A)],[o.x2-L*Math.cos(a+A),o.y2-L*Math.sin(a+A)]];
}
function svgObj(o){
  const tr=`stroke="${o.c}" stroke-width="${o.w}" stroke-linecap="round" stroke-linejoin="round"`;
  switch(o.t){
    case 'pen': return `<path d="${caminho(o.p)}" fill="none" ${tr} stroke-opacity="${o.a??1}"${(o.a??1)<1?' style="mix-blend-mode:multiply"':''}/>`;
    case 'hl': return `<g style="mix-blend-mode:multiply" fill="${o.c}" fill-opacity="${o.a??.35}">${o.r.map(r=>`<rect x="${f2(r[0])}" y="${f2(r[1])}" width="${f2(r[2])}" height="${f2(r[3])}"/>`).join('')}</g>`;
    case 'rect':{ const [a,b,c,d]=caixaForma(o); return `<rect x="${a}" y="${b}" width="${c-a}" height="${d-b}" ${tr} fill="${o.f?o.c:'none'}" fill-opacity=".22"/>`; }
    case 'ell':{ const [a,b,c,d]=caixaForma(o); return `<ellipse cx="${(a+c)/2}" cy="${(b+d)/2}" rx="${(c-a)/2}" ry="${(d-b)/2}" ${tr} fill="${o.f?o.c:'none'}" fill-opacity=".22"/>`; }
    case 'lin': return `<line x1="${o.x1}" y1="${o.y1}" x2="${o.x2}" y2="${o.y2}" ${tr}/>`;
    case 'seta': return `<line x1="${o.x1}" y1="${o.y1}" x2="${o.x2}" y2="${o.y2}" ${tr}/><polygon points="${pontaSeta(o).map(q=>q.map(f2).join(',')).join(' ')}" fill="${o.c}" stroke="${o.c}" stroke-width="1" stroke-linejoin="round"/>`;
    case 'txt':{ const l=String(o.txt).split('\n'); return `<text font-family="Helvetica, Arial, sans-serif" font-size="${o.s}" fill="${o.c}" style="white-space:pre">${l.map((t,i)=>`<tspan x="${o.x}" y="${f2(o.y+o.s*.8+i*o.s*1.2)}">${esc(t)||' '}</tspan>`).join('')}</text>`; }
  }
  return '';
}
const dSeg=(px,py,ax,ay,bx,by)=>{ const dx=bx-ax,dy=by-ay,l=dx*dx+dy*dy; let t=l?((px-ax)*dx+(py-ay)*dy)/l:0; t=Math.max(0,Math.min(1,t)); return Math.hypot(px-(ax+t*dx),py-(ay+t*dy)); };
function acerta(o,x,y,tol){
  switch(o.t){
    case 'pen':{ const r=tol+o.w/2, p=o.p; if(p.length===1) return Math.hypot(x-p[0][0],y-p[0][1])<=r; for(let i=1;i<p.length;i++) if(dSeg(x,y,p[i-1][0],p[i-1][1],p[i][0],p[i][1])<=r) return true; return false; }
    case 'hl': return o.r.some(([a,b,c,d])=>x>=a-tol&&x<=a+c+tol&&y>=b-tol&&y<=b+d+tol);
    case 'txt':{ const [a,b,c,d]=caixaDe(o); return x>=a-tol&&x<=c+tol&&y>=b-tol&&y<=d+tol; }
    case 'rect':{ const [a,b,c,d]=caixaForma(o), r=tol+o.w/2;
      if(o.f) return x>=a-r&&x<=c+r&&y>=b-r&&y<=d+r;
      return [[a,b,c,b],[c,b,c,d],[c,d,a,d],[a,d,a,b]].some(s=>dSeg(x,y,...s)<=r); }
    case 'ell':{ const [a,b,c,d]=caixaForma(o), rx=(c-a)/2, ry=(d-b)/2, r=tol+o.w/2;
      if(rx<.5||ry<.5) return dSeg(x,y,a,b,c,d)<=r;
      const k=Math.hypot((x-(a+c)/2)/rx,(y-(b+d)/2)/ry);
      return o.f ? k<=1+r/Math.min(rx,ry) : Math.abs(k-1)*Math.min(rx,ry)<=r; }
    case 'lin': case 'seta': return dSeg(x,y,o.x1,o.y1,o.x2,o.y2)<=tol+o.w/2;
  }
  return false;
}
const alcasDe=o=>{
  if(['rect','ell'].includes(o.t)) return [[o.x1,o.y1],[o.x2,o.y1],[o.x1,o.y2],[o.x2,o.y2]];
  if(['lin','seta'].includes(o.t)) return [[o.x1,o.y1],[o.x2,o.y2]];
  return [];
};
function moverObj(o,dx,dy){
  if(o.p) o.p=o.p.map(q=>[q[0]+dx,q[1]+dy]);
  else if(o.r) o.r=o.r.map(r=>[r[0]+dx,r[1]+dy,r[2],r[3]]);
  else if(o.t==='txt'){ o.x+=dx; o.y+=dy; }
  else{ o.x1+=dx; o.x2+=dx; o.y1+=dy; o.y2+=dy; }
}

/* ===== Leitor ===== */
let E=null;
window.sairLeitor=()=>{
  if(!E) return;
  const e=E; E=null; clearTimeout(e.tSalvar); clearTimeout(e.tPag);
  if(e.sujo) pdfGravar('notas',e.notas);
  pdfGravar('arquivos',e.meta); e.io?.disconnect(); e.ro?.disconnect();
  document.removeEventListener('selectionchange',e.aoSelecionar); removeEventListener('resize',e.aoRedim); document.removeEventListener('visibilitychange',e.aoOculto); screen.orientation?.removeEventListener?.('change',e.aoRedim);
  document.body.classList.remove('lendo');
  e.doc?.destroy?.(); tela().classList.remove('largo'); Som.aoSairPdf();
};

async function telaPdf(id){
  const meta=await pdfPegar('arquivos',id);
  if(!meta){ tela().innerHTML='<p class="cartao">PDF não encontrado.</p><a class="btn" href="#/pdfs">Voltar</a>'; return; }
  tela().innerHTML='<p class="suave">Abrindo o PDF…</p>';
  let lib,dado,notas,cfgSalva;
  try{ [lib,dado,notas,cfgSalva]=await Promise.all([pdfjs(),pdfPegar('dados',id),pdfPegar('notas',id),pegar('config','pdfcfg')]); }
  catch(e){ tela().innerHTML=`<div class="cartao errado">${esc(e.message)}</div>`; return; }
  let doc;
  try{ doc=await lib.getDocument({data:new Uint8Array(await dado.dados.arrayBuffer())}).promise; }
  catch(e){ tela().innerHTML=`<div class="cartao errado">Não consegui abrir este PDF: ${esc(e.message)}</div>`; return; }
  const cfgPadrao={pen:{c:'#111111',w:1.5},marc:{c:'#ffeb3b',w:14,reto:false},forma:{k:'rect',c:'#d32f2f',w:2,f:false},texto:{c:'#111111',s:14},
    barra:{fix:['ler','pen','marc','borracha','desf'],lado:'topo',presa:false,bx:.97,by:.12}};
  const cfg={}; for(const k in cfgPadrao) cfg[k]={...cfgPadrao[k],...(cfgSalva?.valor?.[k]||{})};
  E={id,meta,doc,n:doc.numPages,notas:notas||{id,paginas:{},seq:0},cfg,ferr:'ler',z:1,sc:1,versao:0,pgs:[],und:[],red:[],sel:null,op:null,ptrs:new Map(),gesto:null,pagAtual:1,ultimaSel:null,ultimaEdicao:0};
  const p1=await doc.getPage(1); E.W1=p1.getViewport({scale:1}).width; E.H1=p1.getViewport({scale:1}).height;
  tela().classList.add('largo');
  document.body.classList.add('lendo');   // esconde o topo do app: os botões dele ficam em "Mais"
  tela().innerHTML=`<div class="leitor" id="leitor">
    <div class="lbarra" id="lb"></div>
    <div class="lcol"><div id="faixa"></div><div id="mais" hidden></div><div id="parea"><div id="paginas"></div></div></div>
    <div id="balao" hidden><div class="linha" id="opcs"></div></div>
    <div id="bola" hidden><button id="bolaSom" data-s="play" aria-label="Tocar" hidden>▶</button><button id="bolaAbrir" title="Mostrar a barra" aria-label="Mostrar a barra">☰</button></div></div>`;
  const $=s=>tela().querySelector(s), area=$('#parea'), cont=$('#paginas');
  E.area=area; E.cont=cont;
  const deitado=()=>screen.width>screen.height;   // o teclado virtual não muda isto
  const naLateral=()=>E.cfg.barra.lado==='lateral'&&deitado();
  const ajustarAltura=()=>{ area.style.height=Math.max(220,innerHeight-area.getBoundingClientRect().top-4)+'px'; };
  // na lateral, desconta sempre a barra: assim a tela cheia não muda o zoom
  const larguraUtil=()=>$('#leitor').clientWidth-(naLateral()?60:0)-(area.offsetWidth-area.clientWidth);
  const calcEscala=()=>{ E.sc=Math.max(.1,(larguraUtil()-24)/E.W1*E.z); };

  /* --- páginas --- */
  for(let i=1;i<=E.n;i++){
    const el=document.createElement('div'); el.className='pg'; el.dataset.n=i;
    el.innerHTML='<canvas></canvas><div class="textLayer"></div><svg class="anot" xmlns="http://www.w3.org/2000/svg"></svg>';
    cont.append(el);
    E.pgs.push({el,canvas:el.firstChild,tdiv:el.children[1],svg:el.children[2],vis:false,v:-1,W:0,H:0});
  }
  const dimensionar=()=>{ calcEscala(); for(const pg of E.pgs){ const w=(pg.W||E.W1)*E.sc, h=(pg.H||E.H1)*E.sc; pg.el.style.width=w+'px'; pg.el.style.height=h+'px'; } };
  const objs=n=>(E.notas.paginas[n] ||= []);
  const pintarSvg=n=>{
    const pg=E.pgs[n-1]; if(!pg.W) return;
    const o=E.sel&&E.sel.n===n?objs(n).find(x=>x.i===E.sel.i):null;
    let h=objs(n).map(svgObj).join('');
    if(o&&['forma','editar','texto'].includes(E.ferr)){
      const [a,b,c,d]=caixaDe(o), s=1/E.sc, m=4*s;
      h+=`<rect x="${a-m}" y="${b-m}" width="${c-a+2*m}" height="${d-b+2*m}" fill="none" stroke="#1e6eff" stroke-width="${1.3*s}" stroke-dasharray="${5*s} ${4*s}"/>`;
      h+=alcasDe(o).map(q=>`<circle cx="${q[0]}" cy="${q[1]}" r="${8*s}" fill="#fff" stroke="#1e6eff" stroke-width="${2.2*s}"/>`).join('');
    }
    pg.svg.innerHTML=h;
    if(E.op?.t==='traco'&&E.op.n===n) prevEl(pg).append(E.op.el);   // traço em andamento sobrevive ao redesenho
  };
  E.pintarSvg=pintarSvg;
  async function desenhar(n){
    const pg=E.pgs[n-1], token=E.versao; if(pg.v===token&&pg.ok) return; pg.v=token; pg.ok=false;
    try{
      const page=await E.doc.getPage(n); if(!E||pg.v!==token) return;
      const base=page.getViewport({scale:1}); pg.W=base.width; pg.H=base.height;
      const vp=page.getViewport({scale:E.sc});
      pg.el.style.width=vp.width+'px'; pg.el.style.height=vp.height+'px';
      pg.svg.setAttribute('viewBox',`0 0 ${pg.W} ${pg.H}`); pg.svg.setAttribute('preserveAspectRatio','none');
      let q=Math.min(devicePixelRatio||1,2.5); if(vp.width*vp.height*q*q>14e6) q=Math.sqrt(14e6/(vp.width*vp.height));
      pg.canvas.width=Math.floor(vp.width*q); pg.canvas.height=Math.floor(vp.height*q);
      pintarSvg(n);
      pg.tarefa?.cancel();
      pg.tarefa=page.render({canvasContext:pg.canvas.getContext('2d'),viewport:page.getViewport({scale:E.sc*q})});
      await pg.tarefa.promise; if(!E||pg.v!==token) return;
      pg.tdiv.innerHTML=''; pg.tdiv.style.setProperty('--scale-factor',vp.scale);
      const tl=lib.renderTextLayer({textContentSource:await page.getTextContent(),container:pg.tdiv,viewport:vp,textDivs:[]});
      await tl.promise; if(!E||pg.v!==token) return;
      pg.ok=true;
    }catch(e){ if(e?.name!=='RenderingCancelledException') console.error(e); }
  }
  const liberar=n=>{ const pg=E.pgs[n-1]; pg.tarefa?.cancel(); pg.canvas.width=1; pg.canvas.height=1; pg.tdiv.innerHTML=''; pg.ok=false; pg.v=-1; };
  E.io=new IntersectionObserver(es=>{ for(const en of es){ const n=+en.target.dataset.n, pg=E.pgs[n-1]; pg.vis=en.isIntersecting; if(pg.vis) desenhar(n); else liberar(n); } },{root:area,rootMargin:'1400px 0px'});
  E.pgs.forEach(p=>E.io.observe(p.el));

  /* --- zoom e navegação --- */
  const zoom=z=>{
    z=Math.min(6,Math.max(.4,z)); const rl=area.scrollLeft/(area.scrollWidth||1);
    let na=0; while(na<E.n-1&&E.pgs[na+1].el.offsetTop<=area.scrollTop) na++;
    const pa=E.pgs[na].el, fr=(area.scrollTop-pa.offsetTop)/(pa.offsetHeight||1);   // guarda o ponto exato da página
    E.z=z; E.versao++; dimensionar(); area.scrollTop=pa.offsetTop+fr*pa.offsetHeight; area.scrollLeft=rl*area.scrollWidth;
    E.pgs.forEach((p,i)=>{ p.ok=false; if(p.vis) desenhar(i+1); }); mostrarZoom();
  };
  const irPara=n=>{ n=Math.min(E.n,Math.max(1,Math.round(n)||1)); area.scrollTop=E.pgs[n-1].el.offsetTop-6; };
  const paginaVisivel=()=>{ const y=area.scrollTop+area.clientHeight*.3; let n=1; for(let i=0;i<E.n;i++){ if(E.pgs[i].el.offsetTop<=y) n=i+1; else break; } return n; };
  area.addEventListener('scroll',()=>{ clearTimeout(E.tScroll); E.tScroll=setTimeout(()=>{ const n=paginaVisivel(); if(n!==E.pagAtual){ E.pagAtual=n; E.meta.pag=n; clearTimeout(E.tPag); E.tPag=setTimeout(()=>E&&pdfGravar('arquivos',E.meta),800); const i=$('#pnum'); if(i&&document.activeElement!==i) i.value=n; } },150); },{passive:true});

  /* --- salvar e desfazer --- */
  const salvar=()=>{ E.sujo=true; clearTimeout(E.tSalvar); E.tSalvar=setTimeout(async()=>{ if(!E) return; E.sujo=false; await pdfGravar('notas',E.notas); },500); };
  const salvarCfg=()=>gravar('config',{chave:'pdfcfg',valor:E.cfg});
  const snap=n=>{ E.und.push({n,v:JSON.stringify(objs(n))}); if(E.und.length>80) E.und.shift(); E.red=[]; atualizarBotoes(); E.ultimaEdicao=Date.now(); };
  const desfazer=()=>{ const a=E.und.pop(); if(!a) return; E.red.push({n:a.n,v:JSON.stringify(objs(a.n))}); E.notas.paginas[a.n]=JSON.parse(a.v); E.sel=null; pintarSvg(a.n); salvar(); montarOpcs(); atualizarBotoes(); };
  const refazer=()=>{ const a=E.red.pop(); if(!a) return; E.und.push({n:a.n,v:JSON.stringify(objs(a.n))}); E.notas.paginas[a.n]=JSON.parse(a.v); E.sel=null; pintarSvg(a.n); salvar(); montarOpcs(); atualizarBotoes(); };
  const itens=i=>tela().querySelectorAll(`[data-i="${i}"]`);
  const atualizarBotoes=()=>{ itens('desf').forEach(b=>b.disabled=!E.und.length); itens('refaz').forEach(b=>b.disabled=!E.red.length); };

  const selObj=()=>E.sel?objs(E.sel.n).find(x=>x.i===E.sel.i):null;
  const selecionar=(n,o)=>{ const ant=E.sel; E.sel=o?{n,i:o.i}:null; if(ant&&(!E.sel||ant.n!==n)) pintarSvg(ant.n); pintarSvg(n); montarOpcs(); };
  const novoObj=(n,o)=>{ o.i=++E.notas.seq; snap(n); objs(n).push(o); salvar(); return o; };

  /* --- caixa de texto (teclado virtual) --- */
  const dialogoTexto=(inicial,aoOk)=>{
    const d=janela(`<h3>Texto</h3><textarea data-t rows="4" style="width:100%" placeholder="Digite aqui">${esc(inicial)}</textarea><div class="linha"><button class="pri" data-ok>OK</button></div>`);
    const t=d.querySelector('[data-t]'); setTimeout(()=>{ t.focus(); t.setSelectionRange(t.value.length,t.value.length); },60);
    d.querySelector('[data-ok]').onclick=()=>{ const v=t.value; d.close(); aoOk(v); };
  };
  const editarTexto=(n,o)=>dialogoTexto(o.txt,v=>{ if(!v.trim()){ snap(n); E.notas.paginas[n]=objs(n).filter(x=>x!==o); E.sel=null; } else { snap(n); o.txt=v; } pintarSvg(n); salvar(); montarOpcs(); });

  /* --- ferramentas e opções --- */
  const FERRS=[['ler','✋','Ler e selecionar texto'],['pen','✏️','Caneta'],['marc','🖍','Marca-texto'],['forma','⬜','Formas'],['texto','🔤','Texto'],['borracha','🧽','Borracha'],['editar','👆','Mover e editar']];
  const chaveCfg=f=>({ler:'marc',pen:'pen',marc:'marc',forma:'forma',texto:'texto'}[f]);
  const mudarFerr=f=>{
    E.ferr=f; E.op=null; if(f!=='forma'&&f!=='editar'&&f!=='texto'&&E.sel){ const n=E.sel.n; E.sel=null; pintarSvg(n); } else if(E.sel) pintarSvg(E.sel.n);
    cont.classList.toggle('desenhando',f!=='ler'); montarBarra(); montarOpcs();
  };
  /* Tocar numa ferramenta escolhe; tocar de novo abre (ou fecha) o balão de cor e grossura */
  const tocarFerr=f=>{
    if(E.ferr===f) return balao($('#balao').hidden);
    mudarFerr(f); if(!E.cfg.barra.presa) abrirMais(false);
    balao(f==='forma');
  };
  const SIMB={rect:'▭',ell:'◯',lin:'╱',seta:'➚'}, NOMEF={rect:'Retângulo',ell:'Elipse',lin:'Linha',seta:'Seta'};
  /* Tudo o que pode ficar à mostra na barra: chave, símbolo, nome, ação */
  const ITENS=[...FERRS.map(([k,t,n])=>[k,t,n,()=>tocarFerr(k)]),
    ['desf','↶','Desfazer',()=>desfazer()],['refaz','↷','Refazer',()=>refazer()],
    ['pant','◀','Página anterior',()=>irPara(paginaVisivel()-1)],['pprox','▶','Próxima página',()=>irPara(paginaVisivel()+1)],
    ['zmenos','−','Diminuir zoom',()=>zoom(E.z/1.25)],['zmais','＋','Aumentar zoom',()=>zoom(E.z*1.25)],['zfit','↔','Ajustar à largura',()=>zoom(1)],
    ['pausa','⏸','Pausar o tempo de estudo',()=>{ Crono.pausado=!Crono.pausado; Crono.salvar(); mostrarPausa(); }],
    ['bexp','📤','Exportar com anotações',()=>exportar()],['bcfg','⚙️','Assunto do tempo',()=>mudarAssunto()]];
  const item=k=>ITENS.find(x=>x[0]===k);
  const SOSIMB=new Set(['pant','pprox','zmenos','zmais']), CURTO={zfit:'Ajustar',pausa:'Pausar',bexp:'Exportar',bcfg:'Assunto'};   // rótulos dentro de "Mais"
  const htmlItem=(k,comNome)=>{
    const [,t,n]=item(k), c=chaveCfg(k), cor=c&&k!=='ler'?E.cfg[c].c:'', ferr=FERRS.some(x=>x[0]===k);
    return `<button data-i="${k}" class="${ferr?'ferr ':''}${E.ferr===k?'sel':''}" title="${n}" aria-label="${n}"${ferr?` aria-pressed="${E.ferr===k}"`:''}><span class="simb">${k==='forma'?SIMB[E.cfg.forma.k]:t}</span>${cor?`<i class="corferr" style="background:${cor}"></i>`:''}${comNome&&!SOSIMB.has(k)?`<span>${CURTO[k]||n}</span>`:''}</button>`;
  };
  const ligarItens=raiz=>raiz.querySelectorAll('[data-i]').forEach(b=>b.onclick=()=>item(b.dataset.i)[3]());
  const montarBarra=()=>{
    const fix=E.cfg.barra.fix.filter(item), vis=FERRS.some(x=>x[0]===E.ferr)&&!fix.includes(E.ferr)?[...fix,E.ferr]:fix;   // a ferramenta em uso sempre aparece
    const lb=$('#lb'), rol=lb.querySelector('.lferrs'), st=rol?[rol.scrollLeft,rol.scrollTop]:[0,0];
    lb.innerHTML=`<a class="btn" id="bvoltar" href="#/pdfs" title="Voltar aos PDFs" aria-label="Voltar aos PDFs">←</a>
      <div class="lferrs">${vis.map(k=>htmlItem(k)).join('')}</div><span id="slotaudio"></span>
      <label class="lpag" title="Página"><input type="number" id="pnum" min="1" max="${E.n}" value="${E.pagAtual}" aria-label="Página atual"><span>/${E.n}</span></label>
      <button id="bmais" title="Mais ferramentas" aria-label="Mais ferramentas" aria-expanded="${!$('#mais').hidden}">⋯<small>Mais</small></button>
      <button id="bcheia" title="Tela cheia" aria-label="Tela cheia">⛶</button>`;
    const r2=lb.querySelector('.lferrs'); r2.scrollLeft=st[0]; r2.scrollTop=st[1];
    ligarItens(lb); $('#pnum').onchange=e=>irPara(+e.target.value);
    $('#bmais').onclick=()=>{ balao(false); const abrir=$('#mais').hidden; if(!abrir&&E.cfg.barra.presa){ E.cfg.barra.presa=false; salvarCfg(); } abrirMais(abrir); };
    $('#bcheia').onclick=()=>telaCheia(true);
    montarMais(vis); atualizarBotoes(); mostrarPausa(); Som.encaixar();
  };
  const montarMais=vis=>{
    const m=$('#mais'), fora=l=>l.filter(k=>!vis.includes(k)).map(k=>htmlItem(k,true)).join(''), b=E.cfg.barra;
    const grupo=(n,h)=>h?`<div class="lgrupo"><small>${n}</small><div>${h}</div></div>`:'';
    m.innerHTML=grupo('Ferramentas',fora(['ler','pen','marc','borracha','texto','editar','desf','refaz']))
      +grupo('Formas',Object.keys(SIMB).map(k=>`<button data-k2="${k}" class="${E.ferr==='forma'&&E.cfg.forma.k===k?'sel':''}"><span class="simb">${SIMB[k]}</span><span>${NOMEF[k]}</span></button>`).join(''))
      +grupo('Página',fora(['pant','pprox']))
      +grupo('Zoom',`${fora(['zmenos'])}<b id="zval" class="lval">${Math.round(E.z*100)}%</b>${fora(['zmais','zfit'])}`)
      +grupo('Tempo de estudo',`<span class="lval">⏱ <b id="tmp">${formatarTempo(Crono.reg?Crono.total:0)}</b></span>${fora(['pausa'])}`)
      +grupo('Este PDF',fora(['bexp','bcfg']))
      +grupo('Barra',`<button id="bfav">⭐ Favoritas</button><button id="bpresa" class="${b.presa?'sel':''}" aria-pressed="${b.presa}">📌 Manter aberta</button>${deitado()?`<button id="blado">${b.lado==='lateral'?'⬆ Barra em cima':'⬅ Barra na lateral'}</button>`:''}<button id="bcheia2">⛶ Tela cheia</button>`)
      +grupo('Aplicativo',`<a class="btn" href="#/pdfs">← PDFs</a><a class="btn" href="#/">🏠 Início</a><button data-topo="fonteMenos" aria-label="Diminuir fonte">A−</button><button data-topo="fonteMais" aria-label="Aumentar fonte">A+</button><button data-topo="tema" aria-label="Modo claro ou escuro">🌓</button>`);
    ligarItens(m);
    m.querySelectorAll('[data-k2]').forEach(x=>x.onclick=()=>{ E.cfg.forma.k=x.dataset.k2; salvarCfg(); if(E.sel){ const n=E.sel.n; E.sel=null; pintarSvg(n); } mudarFerr('forma'); if(!b.presa) abrirMais(false); balao(true); });
    m.querySelectorAll('[data-topo]').forEach(x=>x.onclick=()=>document.getElementById(x.dataset.topo).click());
    $('#bpresa').onclick=()=>{ b.presa=!b.presa; salvarCfg(); abrirMais(true); montarBarra(); };
    $('#blado')?.addEventListener('click',()=>{ b.lado=b.lado==='lateral'?'topo':'lateral'; salvarCfg(); abrirMais(b.presa); arrumar(); });
    $('#bcheia2').onclick=()=>telaCheia(true); $('#bfav').onclick=escolherFavoritas;
  };
  const abrirMais=v=>{ const m=$('#mais'); m.hidden=!v; m.classList.toggle('presa',E.cfg.barra.presa); $('#bmais')?.setAttribute('aria-expanded',v); $('#bmais')?.classList.toggle('sel',v); ajustarAltura(); };
  const escolherFavoritas=()=>{
    const d=janela(`<h3>Ferramentas sempre à mostra</h3><p class="suave">As outras continuam em "⋯ Mais".</p>${ITENS.map(([k,t,n])=>`<label class="op"><input type="checkbox" value="${k}" ${E.cfg.barra.fix.includes(k)?'checked':''}> ${t} ${n}</label>`).join('')}<div class="linha"><button class="pri" data-ok>Salvar</button><button data-pad>Voltar ao padrão</button></div>`);
    const fim=l=>{ E.cfg.barra.fix=l; salvarCfg(); d.close(); montarBarra(); };
    d.querySelector('[data-ok]').onclick=()=>fim([...d.querySelectorAll('input:checked')].map(x=>x.value));
    d.querySelector('[data-pad]').onclick=()=>fim([...cfgPadrao.barra.fix]);
  };
  /* Balão de cor e grossura, ao lado do botão da ferramenta */
  function balao(v){
    const b=$('#balao'); if(!v||E.cheia&&!E.sel){ b.hidden=true; return; }
    b.hidden=false; b.style.left=b.style.top='0px';
    const alvo=[...itens(E.ferr)].find(x=>x.offsetParent)||$('#bmais'), q=E.cheia?{left:8,right:8,top:8,bottom:2}:alvo.getBoundingClientRect(), t=b.getBoundingClientRect(), lat=naLateral()&&!E.cheia&&$('#lb').contains(alvo);
    let x=lat?q.right+8:q.left, y=lat?q.top:q.bottom+6;
    x=Math.max(6,Math.min(x,innerWidth-t.width-6)); y=Math.max(6,Math.min(y,innerHeight-t.height-6));
    const o=selObj();   // não cobrir o desenho que está sendo editado
    if(o&&E.ferr==='editar'){ const r=E.pgs[E.sel.n-1].svg.getBoundingClientRect(), [a,c,d2,e]=caixaDe(o).map(u=>u*E.sc);
      if(r.left+d2+14>x&&r.left+a-14<x+t.width&&r.top+e+14>y&&r.top+c-14<y+t.height) y=r.top+c-14>innerHeight-t.height-14?y:innerHeight-t.height-10; }
    b.style.left=x+'px'; b.style.top=y+'px';
  }
  /* Tela cheia: só o PDF e uma bolinha que pode ser arrastada */
  const porBola=()=>{ const b=$('#bola'), c=E.cfg.barra, w=b.offsetWidth||56, h=b.offsetHeight||56; b.style.left=Math.max(4,Math.min(innerWidth-w-4,c.bx*innerWidth-w/2))+'px'; b.style.top=Math.max(4,Math.min(innerHeight-h-4,c.by*innerHeight-h/2))+'px'; };
  const telaCheia=v=>{ E.cheia=v; balao(false); $('#leitor').classList.toggle('cheia',v); $('#bola').hidden=!v; if(v) porBola(); else abrirMais(E.cfg.barra.presa); ajustarAltura(); };
  { const b=$('#bola'); let g=null;
    b.addEventListener('pointerdown',e=>{ const r=b.getBoundingClientRect(); g={id:e.pointerId,dx:e.clientX-r.left,dy:e.clientY-r.top,x:e.clientX,y:e.clientY,m:false}; });
    b.addEventListener('pointermove',e=>{ if(!g||g.id!==e.pointerId) return; if(!g.m&&Math.hypot(e.clientX-g.x,e.clientY-g.y)<8) return; if(!g.m){ g.m=true; b.setPointerCapture(e.pointerId); }
      E.cfg.barra.bx=(e.clientX-g.dx+b.offsetWidth/2)/innerWidth; E.cfg.barra.by=(e.clientY-g.dy+b.offsetHeight/2)/innerHeight; porBola(); });
    const fim=()=>{ if(g?.m){ E.bolaMoveu=Date.now(); salvarCfg(); } g=null; };
    b.addEventListener('pointerup',fim); b.addEventListener('pointercancel',fim);
    b.addEventListener('click',e=>{ if(Date.now()-(E.bolaMoveu||0)<350){ e.stopPropagation(); e.preventDefault(); } },true);
    $('#bolaAbrir').onclick=()=>telaCheia(false); }
  // tocar no PDF fecha o balão e o "Mais" (se não estiver fixado), sem atrapalhar o traço
  area.addEventListener('pointerdown',()=>{ $('#balao').hidden=true; if(!$('#mais').hidden&&!E.cfg.barra.presa) abrirMais(false); },true);
  const mostrarZoom=()=>{ const z=$('#zval'); if(z) z.textContent=Math.round(E.z*100)+'%'; };
  const mostrarPausa=()=>{ itens('pausa').forEach(b=>{ b.querySelector('.simb').textContent=Crono.pausado?'▶':'⏸'; const n=Crono.pausado?'Continuar o tempo de estudo':'Pausar o tempo de estudo'; b.title=n; b.setAttribute('aria-label',n); const t=b.querySelectorAll('span')[1]; if(t) t.textContent=Crono.pausado?'Continuar':'Pausar'; }); $('#bmais')?.classList.toggle('pausado',Crono.pausado); };
  /* Aplica o lugar da barra (em cima ou na lateral) e redesenha o que depende dele */
  const arrumar=()=>{ $('#leitor').classList.toggle('lateral',naLateral()); montarBarra(); ajustarAltura(); if(!$('#bola').hidden) porBola(); const w=larguraUtil(); if(w!==E.largAnt){ E.largAnt=w; zoom(E.z); } };
  const aplicar=(prop,val)=>{
    const f=E.ferr, o=selObj(), usaSel=o&&['editar','forma','texto'].includes(f);
    const ok=!o||{c:1,w:o.t!=='txt'&&o.t!=='hl',f:['rect','ell'].includes(o?.t),s:o?.t==='txt'}[prop];
    if(usaSel&&ok){ if(Date.now()-E.ultimaEdicao>1500) snap(E.sel.n); E.ultimaEdicao=Date.now(); o[prop]=val; pintarSvg(E.sel.n); salvar(); }
    const k=chaveCfg(f); if(k&&!(f==='editar')){ E.cfg[k][prop]=val; salvarCfg(); if(prop==='c'&&k===f) itens(f).forEach(b=>{ const i=b.querySelector('.corferr'); if(i) i.style.background=val; }); }
  };
  const valor=(prop)=>{ const o=selObj(), f=E.ferr; if(o&&['editar','forma','texto'].includes(f)&&o[prop]!==undefined) return o[prop]; const k=chaveCfg(f); return k?E.cfg[k][prop]:undefined; };
  const montarOpcs=()=>{
    const f=E.ferr, o=selObj(), div=$('#opcs'), cor=valor('c');
    const pal=()=>`<span class="paleta">${PALETA.map(c=>`<button class="cor ${c===cor?'sel':''}" data-c="${c}" style="background:${c}" aria-label="Cor ${c}"></button>`).join('')}<input type="color" value="${/^#[0-9a-f]{6}$/i.test(cor||'')?cor:'#111111'}" data-cc aria-label="Outra cor" class="corlivre"></span>`;
    const larg=()=>{ const w=valor('w'); return `<label class="slid">Grossura <input type="range" min="0.5" max="40" step="0.5" value="${w}" data-w> <b data-wv>${w}</b></label>`; };
    let h='';
    const nome=`<b class="nomeferr">${FERRS.find(x=>x[0]===f)[2]}</b>`;
    if(f==='ler') h=`<button id="bmarcar" class="pri">🖍 Marcar o texto selecionado</button><button id="bcopiar">📋 Copiar</button>${pal()}<span class="suave">Segure no texto para selecionar.</span>`;
    else if(f==='pen') h=pal()+larg();
    else if(f==='marc') h=pal()+larg()+`<label class="op"><input type="checkbox" data-reto ${E.cfg.marc.reto?'checked':''}> Linha reta</label>`;
    else if(f==='forma') h=`<span>${[['rect','▭'],['ell','◯'],['lin','╱'],['seta','➚']].map(([k,t])=>`<button data-k="${k}" class="${E.cfg.forma.k===k?'sel':''}" aria-label="${k}">${t}</button>`).join('')}</span>`+pal()+larg()+((!o||['rect','ell'].includes(o.t))?`<label class="op"><input type="checkbox" data-fill ${valor('f')?'checked':''}> Preencher</label>`:'')+`<span class="suave">Arraste na página. Depois ajuste pelas bolinhas.</span>`;
    else if(f==='texto') h=pal()+`<label class="slid">Tamanho <input type="range" min="6" max="72" step="1" value="${valor('s')}" data-s> <b data-sv>${valor('s')}</b></label><span class="suave">Toque na página para escrever (ou num texto para editar).</span>`;
    else if(f==='borracha') h='<span class="suave">Passe o dedo ou a caneta sobre o que quer apagar.</span>';
    else if(f==='editar'){
      if(!o) h='<span class="suave">Toque num desenho para selecionar. Arraste para mover.</span>';
      else{ h=pal();
        if(o.t==='txt') h+=`<label class="slid">Tamanho <input type="range" min="6" max="72" step="1" value="${o.s}" data-s> <b data-sv>${o.s}</b></label><button id="bedt">✏️ Editar texto</button>`;
        else if(o.t!=='hl') h+=larg();
        if(['rect','ell'].includes(o.t)) h+=`<label class="op"><input type="checkbox" data-fill ${o.f?'checked':''}> Preencher</label>`;
        h+='<button id="bdup">📋 Duplicar</button><button class="perigo" id="bdel">🗑 Apagar</button>'; }
    }
    div.innerHTML=nome+h; if(f==='editar'&&!o) $('#balao').hidden=true;
    div.querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>{ aplicar('c',b.dataset.c); montarOpcs(); });
    div.querySelector('[data-cc]')?.addEventListener('input',e=>aplicar('c',e.target.value));
    div.querySelector('[data-cc]')?.addEventListener('change',()=>montarOpcs());
    div.querySelector('[data-w]')?.addEventListener('input',e=>{ const v=+e.target.value; aplicar('w',v); div.querySelector('[data-wv]').textContent=v; });
    div.querySelector('[data-s]')?.addEventListener('input',e=>{ const v=+e.target.value; aplicar('s',v); div.querySelector('[data-sv]').textContent=v; });
    div.querySelector('[data-fill]')?.addEventListener('change',e=>aplicar('f',e.target.checked));
    div.querySelector('[data-reto]')?.addEventListener('change',e=>{ E.cfg.marc.reto=e.target.checked; salvarCfg(); });
    div.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>{ E.cfg.forma.k=b.dataset.k; salvarCfg(); montarOpcs(); montarBarra(); });
    $('#bedt')?.addEventListener('click',()=>editarTexto(E.sel.n,o));
    $('#bdel')?.addEventListener('click',()=>{ const n=E.sel.n; snap(n); E.notas.paginas[n]=objs(n).filter(x=>x!==o); E.sel=null; pintarSvg(n); salvar(); montarOpcs(); });
    $('#bdup')?.addEventListener('click',()=>{ const n=E.sel.n, c=JSON.parse(JSON.stringify(o)); moverObj(c,12,12); const novo=novoObj(n,c); selecionar(n,novo); });
    $('#bcopiar')?.addEventListener('click',()=>{ const t=String(getSelection()||'')||E.ultimaSel?.texto||''; if(!t) return avisar('Selecione um texto primeiro.'); navigator.clipboard?.writeText(t).then(()=>avisar('Texto copiado.'),()=>avisar('Não consegui copiar.')); });
    $('#bmarcar')?.addEventListener('click',marcarSelecao);
  };

  /* --- marcar texto selecionado --- */
  const lerSelecao=()=>{
    const s=getSelection(); if(!s||s.isCollapsed||!s.rangeCount) return null;
    const rg=s.getRangeAt(0), por={};
    for(const pg of E.pgs){
      if(!pg.ok||!rg.intersectsNode(pg.tdiv)) continue;
      const pr=pg.el.getBoundingClientRect(), k=pg.W/pr.width, rs=[];
      for(const sp of pg.tdiv.querySelectorAll('span')){
        if(!rg.intersectsNode(sp)) continue;
        const sub=document.createRange(); sub.selectNodeContents(sp);
        if(sp.contains(rg.startContainer)) try{ sub.setStart(rg.startContainer,rg.startOffset); }catch{}
        if(sp.contains(rg.endContainer)) try{ sub.setEnd(rg.endContainer,rg.endOffset); }catch{}
        const r=sub.getBoundingClientRect(); if(r.width<1||r.height<1) continue;
        rs.push([(r.left-pr.left)*k,(r.top-pr.top)*k,r.width*k,r.height*k]);
      }
      if(rs.length) por[pg.el.dataset.n]=rs;
    }
    return Object.keys(por).length?{por,texto:s.toString()}:null;
  };
  E.aoSelecionar=()=>{ if(E?.ferr!=='ler') return; const r=lerSelecao(); if(!r) return; E.ultimaSel=r;
    clearTimeout(E.tSel); E.tSel=setTimeout(()=>{ if(E?.ferr==='ler'&&E.ultimaSel&&$('#balao')?.hidden) balao(true); },400); };   // com texto selecionado, oferece marcar e copiar
  document.addEventListener('selectionchange',E.aoSelecionar);
  function marcarSelecao(){
    const r=lerSelecao()||E.ultimaSel; if(!r) return avisar('Selecione um texto primeiro (segure no texto e arraste).');
    for(const [n,rs] of Object.entries(r.por)) novoObj(+n,{t:'hl',c:E.cfg.marc.c,a:.35,r:rs.map(x=>x.map(f2))}), pintarSvg(+n);
    getSelection()?.removeAllRanges(); E.ultimaSel=null; balao(false); avisar('Texto marcado.');
  }

  /* --- ponteiros (dedo, caneta capacitiva e caneta Xiaomi funcionam igual) --- */
  const ponto=(e,pg)=>{ const r=pg.svg.getBoundingClientRect(); return [(e.clientX-r.left)*pg.W/r.width,(e.clientY-r.top)*pg.H/r.height]; };
  const tolerancia=()=>11/E.sc;
  const prevEl=pg=>{ let g=pg.svg.querySelector('.prev'); if(!g){ g=document.createElementNS('http://www.w3.org/2000/svg','g'); g.setAttribute('class','prev'); pg.svg.append(g); } return g; };
  const formaTemp=(a,b)=>{ const k=E.cfg.forma; return {t:k.k,c:k.c,w:k.w,f:k.f,x1:a[0],y1:a[1],x2:b[0],y2:b[1]}; };
  const cancelarOp=()=>{ if(E.op){ const n=E.op.n; E.op=null; pintarSvg(n); } };
  const iniciarGesto=()=>{ const ps=[...E.ptrs.values()]; E.gesto={cx:(ps[0].x+ps[1].x)/2,cy:(ps[0].y+ps[1].y)/2,d:Math.hypot(ps[0].x-ps[1].x,ps[0].y-ps[1].y)||1,r:1}; };
  cont.addEventListener('pointerdown',e=>{
    if(E.ferr==='ler') return;
    const pgEl=e.target.closest?.('.pg'); if(!pgEl) return;
    E.ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(E.ptrs.size>=2){ cancelarOp(); iniciarGesto(); return; }
    if(e.pointerType==='mouse'&&e.button>0) return;
    const n=+pgEl.dataset.n, pg=E.pgs[n-1]; if(!pg.W) return;
    e.preventDefault(); try{ pg.svg.setPointerCapture(e.pointerId); }catch{}
    const p=ponto(e,pg), f=E.ferr, so=selObj();
    // alças da forma selecionada têm prioridade
    if(so&&E.sel.n===n&&['forma','editar'].includes(f)){
      const al=alcasDe(so).findIndex(q=>Math.hypot(q[0]-p[0],q[1]-p[1])<=16/E.sc);
      if(al>=0){ E.op={t:'alca',n,id:e.pointerId,alca:al,o:so,tomou:false}; return; }
    }
    if(f==='pen'||f==='marc'){
      const c=E.cfg[f]; const el=document.createElementNS('http://www.w3.org/2000/svg','path');
      el.setAttribute('fill','none'); el.setAttribute('stroke',c.c); el.setAttribute('stroke-width',c.w); el.setAttribute('stroke-linecap','round'); el.setAttribute('stroke-linejoin','round');
      if(f==='marc'){ el.setAttribute('stroke-opacity','.35'); el.style.mixBlendMode='multiply'; }
      prevEl(pg).append(el); E.op={t:'traco',n,id:e.pointerId,pts:[p],el,f};
      el.setAttribute('d',caminho([p]));
    }else if(f==='forma'){ E.op={t:'forma',n,id:e.pointerId,a:p,b:p,moveu:false}; }
    else if(f==='borracha'){ E.op={t:'apagar',n,id:e.pointerId,snapOk:false}; apagarEm(n,p); }
    else if(f==='texto'){ E.op={t:'toque',n,id:e.pointerId,p,x:e.clientX,y:e.clientY}; }
    else if(f==='editar'){
      const lista=objs(n); let alvo=null; for(let i=lista.length-1;i>=0;i--) if(acerta(lista[i],p[0],p[1],tolerancia())){ alvo=lista[i]; break; }
      if(alvo){ if(!E.sel||E.sel.i!==alvo.i||E.sel.n!==n) selecionar(n,alvo); E.op={t:'mover',n,id:e.pointerId,a:p,ini:JSON.stringify(alvo),o:alvo,tomou:false}; }
      else if(E.sel) selecionar(n,null);
    }
  });
  function apagarEm(n,p){
    const lista=objs(n), t=tolerancia(), antes=lista.length, resto=lista.filter(o=>!acerta(o,p[0],p[1],t));
    if(resto.length!==antes){ if(!E.op.snapOk){ snap(n); E.op.snapOk=true; } E.notas.paginas[n]=resto; if(E.sel&&!resto.some(o=>o.i===E.sel.i)) E.sel=null; pintarSvg(n); salvar(); }
  }
  cont.addEventListener('pointermove',e=>{
    if(E.ptrs.has(e.pointerId)){ E.ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY}); }
    if(E.gesto&&E.ptrs.size>=2){
      const ps=[...E.ptrs.values()], cx=(ps[0].x+ps[1].x)/2, cy=(ps[0].y+ps[1].y)/2, g=E.gesto;
      area.scrollLeft-=cx-g.cx; area.scrollTop-=cy-g.cy; g.cx=cx; g.cy=cy; g.r=Math.hypot(ps[0].x-ps[1].x,ps[0].y-ps[1].y)/g.d; e.preventDefault(); return;
    }
    const op=E.op; if(!op||op.id!==e.pointerId) return;
    const pg=E.pgs[op.n-1]; e.preventDefault();
    const evs=e.getCoalescedEvents?.().length?e.getCoalescedEvents():[e];
    if(op.t==='traco'){
      for(const ev of evs){ const p=ponto(ev,pg); if(E.cfg[op.f].reto&&op.f==='marc') op.pts=[op.pts[0],[p[0],op.pts[0][1]]]; else{ const u=op.pts.at(-1); if(Math.hypot(p[0]-u[0],p[1]-u[1])*E.sc>1.2) op.pts.push(p); } }
      op.el.setAttribute('d',caminho(op.pts));
    }else if(op.t==='forma'){ op.b=ponto(e,pg); op.moveu=true; const g=prevEl(pg); g.innerHTML=svgObj(formaTemp(op.a,op.b)); }
    else if(op.t==='apagar'){ for(const ev of evs) apagarEm(op.n,ponto(ev,pg)); }
    else if(op.t==='toque'){ if(Math.hypot(e.clientX-op.x,e.clientY-op.y)>8) E.op=null; }
    else if(op.t==='mover'){
      const p=ponto(e,pg); if(!op.tomou){ if(Math.hypot(p[0]-op.a[0],p[1]-op.a[1])*E.sc<4) return; op.tomou=true; E.notas.paginas[op.n]=objs(op.n); E.und.push({n:op.n,v:JSON.stringify(objs(op.n).map(o=>o===op.o?JSON.parse(op.ini):o))}); E.red=[]; atualizarBotoes(); }
      const base=JSON.parse(op.ini); moverObj(base,p[0]-op.a[0],p[1]-op.a[1]); Object.assign(op.o,base); pintarSvg(op.n);
    }else if(op.t==='alca'){
      const p=ponto(e,pg), o=op.o;
      if(!op.tomou){ op.tomou=true; E.und.push({n:op.n,v:JSON.stringify(objs(op.n).map(x=>x===o?{...o}:x))}); E.red=[]; atualizarBotoes(); }
      if(['lin','seta'].includes(o.t)){ if(op.alca===0){ o.x1=p[0]; o.y1=p[1]; } else { o.x2=p[0]; o.y2=p[1]; } }
      else{ const [a,b,c,d]=caixaForma(o); const dx=op.alca%2===0?'x1':'x2', dy=op.alca<2?'y1':'y2'; // cantos: 0=(x1,y1) 1=(x2,y1) 2=(x1,y2) 3=(x2,y2)
        o[dx]=p[0]; o[dy]=p[1]; void a,b,c,d; }
      pintarSvg(op.n);
    }
  });
  const fimPonteiro=e=>{
    E.ptrs.delete(e.pointerId);
    if(E.gesto){ if(E.ptrs.size<2){ const r=E.gesto.r; E.gesto=null; if(Math.abs(r-1)>.07) zoom(E.z*r); } return; }
    const op=E.op; if(!op||op.id!==e.pointerId) return;
    if(e.type==='pointercancel'&&!(op.t==='traco'&&op.pts.length>2)){ cancelarOp(); return; }   // girar a tela no meio do traço não o apaga
    E.op=null; const pg=E.pgs[op.n-1];
    if(op.t==='traco'){
      const c=E.cfg[op.f], pts=op.pts.map(q=>[f2(q[0]),f2(q[1])]);
      novoObj(op.n,{t:'pen',c:c.c,w:c.w,a:op.f==='marc'?.35:1,p:pts}); pintarSvg(op.n);
    }else if(op.t==='forma'){
      pg.svg.querySelector('.prev')?.remove();
      if(op.moveu&&(Math.abs(op.b[0]-op.a[0])>2||Math.abs(op.b[1]-op.a[1])>2)){ const o=novoObj(op.n,{...formaTemp(op.a,op.b)}); selecionar(op.n,o); }
    }else if(op.t==='toque'){
      const lista=objs(op.n); const alvo=[...lista].reverse().find(o=>o.t==='txt'&&acerta(o,op.p[0],op.p[1],tolerancia()));
      if(alvo){ selecionar(op.n,alvo); editarTexto(op.n,alvo); }
      else dialogoTexto('',v=>{ if(!v.trim()) return; const c=E.cfg.texto; const o=novoObj(op.n,{t:'txt',c:c.c,s:c.s,x:f2(op.p[0]),y:f2(op.p[1]),txt:v}); selecionar(op.n,o); });
    }else if(op.t==='mover'||op.t==='alca'){ if(op.tomou) salvar(); pintarSvg(op.n); montarOpcs(); if(E.ferr==='editar') balao(true); }
  };
  cont.addEventListener('pointerup',fimPonteiro); cont.addEventListener('pointercancel',fimPonteiro);

  /* --- barra de navegação, tempo e exportação --- */
  const exportar=async()=>{ itens('bexp').forEach(b=>b.disabled=true); try{ if(E.sujo){ await pdfGravar('notas',E.notas); E.sujo=false; } await exportarPdf(E.id); }catch(x){ avisar('Erro ao exportar: '+x.message); } itens('bexp').forEach(b=>b.disabled=false); };
  const mudarAssunto=()=>{
    const d=janela(`<h3>${esc(E.meta.nome)}</h3><label>Assunto que recebe o tempo de leitura<br><select data-as style="max-width:100%">${opAssuntos(E.meta.assunto)}</select></label><button class="pri" data-ok>Salvar</button>`);
    d.querySelector('[data-ok]').onclick=async()=>{ E.meta.assunto=d.querySelector('[data-as]').value; await pdfGravar('arquivos',E.meta); d.close(); await iniciarTempo(); avisar('Assunto atualizado.'); };
  };
  const iniciarTempo=async()=>{
    await Crono.parar();
    await Crono.iniciar('pdf-'+E.id,E.meta.assunto,s=>{ const t=document.getElementById('tmp'); if(t) t.textContent=formatarTempo(s); });
    if(Crono.reg) Crono.reg.nome=E.meta.nome;
    if(E) mostrarPausa();
  };
  E.aoRedim=()=>{ if(!E) return; $('#balao').hidden=true;
    const d=deitado(); if(d!==E.deitAnt){ E.deitAnt=d; return arrumar(); }   // girou o tablet
    ajustarAltura(); if(!$('#bola').hidden) porBola(); const w=larguraUtil(); if(w!==E.largAnt){ E.largAnt=w; zoom(E.z); } };
  addEventListener('resize',E.aoRedim); screen.orientation?.addEventListener?.('change',E.aoRedim);
  E.aoOculto=()=>{ if(document.hidden&&E){ if(E.sujo){ E.sujo=false; pdfGravar('notas',E.notas); } pdfGravar('arquivos',E.meta); } };
  document.addEventListener('visibilitychange',E.aoOculto);
  E.ro=new ResizeObserver(ajustarAltura); E.ro.observe($('#lb')); E.ro.observe($('#mais')); E.ro.observe($('#faixa'));

  E.deitAnt=deitado(); $('#leitor').classList.toggle('lateral',naLateral()); montarBarra(); montarOpcs(); abrirMais(E.cfg.barra.presa); E.largAnt=larguraUtil(); dimensionar();
  if(E.meta.pag>1) setTimeout(()=>E&&irPara(E.meta.pag),50);
  await Promise.all([iniciarTempo(),Som.aoAbrirPdf(E.meta)]);
}

/* ===== Exportar PDF com as anotações ===== */
async function exportarPdf(id){
  await carregarLib('pdf-lib.min.js');
  const {PDFDocument,rgb,StandardFonts,degrees,LineCapStyle}=PDFLib;
  const [meta,dado,notas]=await Promise.all([pdfPegar('arquivos',id),pdfPegar('dados',id),pdfPegar('notas',id)]);
  const doc=await PDFDocument.load(await dado.dados.arrayBuffer(),{ignoreEncryption:true});
  const fonte=await doc.embedFont(StandardFonts.Helvetica), pags=doc.getPages(), conj=new Set(fonte.getCharacterSet?.()||[]);
  const cor=h=>{ const m=/^#?([0-9a-f]{6})$/i.exec(h||''); const v=m?parseInt(m[1],16):0; return rgb((v>>16&255)/255,(v>>8&255)/255,(v&255)/255); };
  let total=0;
  for(const [ns,lista] of Object.entries(notas?.paginas||{})){
    const pg=pags[+ns-1]; if(!pg||!lista.length) continue;
    const cb=pg.getCropBox?pg.getCropBox():pg.getMediaBox(), rot=((pg.getRotation().angle%360)+360)%360, W0=cb.width, H0=cb.height;
    // ponto da tela (pt, y para baixo) -> espaço do PDF
    const mp=(X,Y)=>rot===90?[cb.x+Y,cb.y+X]:rot===180?[cb.x+W0-X,cb.y+Y]:rot===270?[cb.x+W0-Y,cb.y+H0-X]:[cb.x+X,cb.y+H0-Y];
    const trilha=(pts,fecha)=>pts.map((q,i)=>{ const [u,v]=mp(q[0],q[1]); return (i?'L':'M')+f2(u)+' '+f2(-v); }).join('')+(fecha?'Z':'');
    const tracar=(d,o,ex={})=>pg.drawSvgPath(d,{x:0,y:0,borderColor:cor(o.c),borderWidth:o.w,borderOpacity:o.a??1,borderLineCap:LineCapStyle.Round,...ex});
    const encher=(d,o,op)=>pg.drawSvgPath(d,{x:0,y:0,color:cor(o.c),opacity:op,borderWidth:0});
    for(const o of lista){
      total++;
      if(o.t==='pen'){ const p=o.p.length===1?[o.p[0],[o.p[0][0],o.p[0][1]+.01]]:o.p; tracar(trilha(p),o); }
      else if(o.t==='hl'){ for(const [x,y,w,h] of o.r) encher(trilha([[x,y],[x+w,y],[x+w,y+h],[x,y+h]],true),o,o.a??.35); }
      else if(o.t==='rect'){ const [a,b,c,d]=caixaForma(o), pts=[[a,b],[c,b],[c,d],[a,d]]; if(o.f) encher(trilha(pts,true),o,.22); tracar(trilha(pts,true),o); }
      else if(o.t==='ell'){ const [a,b,c,d]=caixaForma(o), pts=Array.from({length:72},(_,i)=>[(a+c)/2+(c-a)/2*Math.cos(i*Math.PI/36),(b+d)/2+(d-b)/2*Math.sin(i*Math.PI/36)]); if(o.f) encher(trilha(pts,true),o,.22); tracar(trilha(pts,true),o); }
      else if(o.t==='lin'||o.t==='seta'){ tracar(trilha([[o.x1,o.y1],[o.x2,o.y2]]),o); if(o.t==='seta') encher(trilha(pontaSeta(o),true),o,1); }
      else if(o.t==='txt'){
        String(o.txt).split('\n').forEach((l,i)=>{ const t=[...l].map(ch=>conj.size&&!conj.has(ch.codePointAt(0))?'?':ch).join(''); if(!t.trim()) return;
          const [u,v]=mp(o.x,o.y+o.s*.8+i*o.s*1.2); pg.drawText(t,{x:u,y:v,size:o.s,font:fonte,color:cor(o.c),rotate:degrees(rot)}); });
      }
    }
  }
  const bytes=await doc.save();
  baixarBlob(`${meta.nome}-anotado.pdf`,new Blob([bytes],{type:'application/pdf'}));
  avisar(total?`PDF exportado com ${total} anotações.`:'PDF exportado (sem anotações).');
}
