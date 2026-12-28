/* ===== Conversa em áudio: ouvir enquanto rabisca no leitor de PDF (funciona offline) =====
   Arquivo igual nos dois apps. Os áudios ficam no banco dos PDFs (leitor.js), fora do backup, só neste aparelho. */
const Som=(()=>{
  const FORMATO='estuda-audio-v1', MARCA='ESTUDAAUDIO1', DONO='estuda-audio-v1';
  const el=document.createElement('audio'); el.id='som'; el.preload='metadata'; document.body.append(el);   // único e fora de #tela
  let A=null, S=null, L=[], url='', pdf=null, voltarPdf=null, mini=false, espera=false, dormir=null, alvoVolta=null, tVolta=0, arraste=null, aba='texto', rolou=0;
  const q=(s,r=document)=>r.querySelector(s);
  const hms=s=>{ s=Math.max(0,Math.floor(s||0)); const h=Math.floor(s/3600), m=Math.floor(s%3600/60), x=String(s%60).padStart(2,'0'); return h?`${h}:${String(m).padStart(2,'0')}:${x}`:`${m}:${x}`; };
  const novoId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);

  /* ----- Banco: grava em várias tabelas de uma vez (ou tudo, ou nada) ----- */
  const tx=async(ns,f)=>{ const b=await pdfBD(); return new Promise((ok,er)=>{ const t=b.transaction(ns,'readwrite'); f(n=>t.objectStore(n)); t.oncomplete=()=>ok(); t.onerror=t.onabort=()=>er(t.error||new Error('não consegui gravar')); }); };
  const semEspaco=e=>e?.name==='QuotaExceededError'||/quota|space/i.test(e?.message||'');
  async function conferirEspaco(tam){
    const e=await navigator.storage?.estimate?.().catch(()=>null); if(!e?.quota) return;
    const livre=e.quota-e.usage; if(livre<tam*1.1+5e6) throw new Error(`falta espaço no aparelho: o áudio tem ${tamanhoLegivel(tam)} e o app só pode usar mais ${tamanhoLegivel(Math.max(0,livre))}. Apague áudios antigos na lista de PDFs`);
  }

  /* ----- Dois motores com os mesmos controles: arquivo de áudio e voz do tablet ----- */
  const arquivo={
    play:()=>el.play(), pause:()=>el.pause(), tocando:()=>!el.paused&&!el.ended,
    t:()=>el.readyState?el.currentTime:(S?.pos||0), ir:t=>{ el.currentTime=t; }, vel:v=>{ el.playbackRate=v; el.defaultPlaybackRate=v; }
  };
  const voz=(()=>{
    let on=false, i=0, ini=0, base=0, vel=1, vez=0;
    const escolher=()=>{ const l=speechSynthesis.getVoices().filter(v=>/^pt/i.test(v.lang)).sort((a,b)=>/BR/i.test(b.lang)-/BR/i.test(a.lang)); return {ANA:l.find(v=>/femi|francisca|maria|luciana|female/i.test(v.name))||l[0], BETO:l.find(v=>/masc|antonio|daniel|felipe|male\b/i.test(v.name)&&!/female/i.test(v.name))||l[1]||l[0], igual:l.length<2}; };
    const falar=()=>{
      const f=L[i], n=++vez; if(!f){ on=false; mudou(); return; }
      base=f.t; ini=Date.now();
      const seguir=()=>{ if(n!==vez||!on) return; i++; falar(); };
      if(f.pausa){ if(S.pausa==='espera'){ i++; base=L[i]?.t??fimDe(f); on=false; espera=true; S.pos=base; mudou(); return; } setTimeout(seguir,f.pausa*1000); return; }
      const u=new SpeechSynthesisUtterance(f.texto), v=escolher(); u.lang='pt-BR'; u.rate=vel; u.voice=v[f.quem]||null; if(v.igual) u.pitch=f.quem==='BETO'?.75:1.15;
      u.onstart=()=>{ if(n===vez) ini=Date.now(); }; u.onend=seguir; u.onerror=e=>{ if(n===vez&&!['canceled','interrupted'].includes(e.error)){ on=false; avisar('A voz do tablet parou: '+e.error); mudou(); } };
      speechSynthesis.speak(u);
    };
    const t=()=>on?Math.min(base+(Date.now()-ini)/1000*vel,fimDe(L[i])-.05):base;
    return { play:()=>{ if(on) return; on=true; i=indice(base+.01); speechSynthesis.cancel(); falar(); mudou(); }, pause:()=>{ if(!on) return; base=L[i]?.t||0; on=false; vez++; speechSynthesis.cancel(); mudou(); },
      tocando:()=>on, t, ir:x=>{ i=indice(x+.01); base=L[i]?.t||0; if(on){ vez++; speechSynthesis.cancel(); falar(); } }, vel:v=>{ vel=v; if(on){ vez++; speechSynthesis.cancel(); falar(); } } };
  })();
  const M=()=>A?.tipo==='voz'?voz:arquivo;
  const tocando=()=>!!A&&M().tocando(), agora=()=>A?M().t():0, dur=()=>A?.dur||el.duration||0;

  /* ----- Blocos e falas ----- */
  const montarLinhas=()=>{ L=[]; (A?.blocos||[]).forEach((b,bi)=>(b.falas||[]).forEach(f=>L.push({...f,b:bi}))); };
  const indice=t=>{ let a=0,b=L.length-1,r=0; while(a<=b){ const m=(a+b)>>1; if(L[m].t<=t+.02){ r=m; a=m+1; } else b=m-1; } return r; };
  const fimDe=f=>{ const n=L[L.indexOf(f)+1]; return n?n.t:dur(); };
  const blocoEm=t=>{ let r=0; (A?.blocos||[]).forEach((b,i)=>{ if(b.t<=t+.05) r=i; }); return r; };
  const nomeBloco=i=>{ const b=A?.blocos?.[i]; return b?(b.n?`${b.n}. ${b.titulo}`:b.titulo):A?.nome||''; };

  /* ----- Carregar, tocar, pausar, saltar ----- */
  async function carregar(id){
    if(A?.id===id) return true;
    if(A){ await pausar(); }
    const [a,s]=await Promise.all([pdfPegar('audios',id),pdfPegar('audioestado',id)]); if(!a){ A=null; mudou(); return false; }
    if(url){ el.removeAttribute('src'); el.load(); URL.revokeObjectURL(url); url=''; }
    S={id,pos:0,vel:1,pausa:'segue',marcas:[],paradoEm:0,...s};
    if(a.tipo!=='voz'){
      const d=await pdfPegar('audiodados',id); if(!d){ avisar('O arquivo deste áudio não está mais no aparelho.'); A=null; mudou(); return false; }
      url=URL.createObjectURL(d.blob); el.src=url;
      await new Promise(ok=>{ const f=()=>{ clearTimeout(x); ok(); }, x=setTimeout(ok,8000); el.addEventListener('loadedmetadata',f,{once:true}); el.addEventListener('error',f,{once:true}); });
      if(el.error){ avisar('Não consegui abrir este áudio.'); }
    }
    A=a; espera=false; alvoVolta=null; montarLinhas(); M().vel(S.vel); M().ir(Math.min(S.pos,Math.max(0,dur()-1))); mudou(true); return true;
  }
  const guardar=()=>{ if(!A||!S) return; S.pos=agora(); return pdfGravar('audioestado',{...S}).catch(e=>console.error(e)); };
  async function tocar(){
    if(!A) return;
    let t=agora();
    if(t>=dur()-.4) M().ir(0);
    else if(!espera&&S.paradoEm&&Date.now()-S.paradoEm>300000) M().ir(Math.max(0,t-5));   // retomou depois de 5 minutos: volta um pouco
    espera=false; S.paradoEm=0;
    try{ await M().play(); }catch(e){ if(e.name!=='AbortError') avisar('Não consegui tocar: '+e.message); }
    midia(); mudou();
  }
  async function pausar(){ if(!A) return; const t=tocando(); M().pause(); if(t) S.paradoEm=Date.now(); contar(); await Promise.all([guardar(),descarregarTempo()]); mudou(); }
  const alternar=()=>tocando()?pausar():tocar();
  function saltar(t,grande){
    if(!A) return; const de=agora(); t=Math.max(0,Math.min(t,Math.max(0,dur()-.3)));
    if(grande&&Math.abs(t-de)>60){ alvoVolta=de; clearTimeout(tVolta); tVolta=setTimeout(()=>{ alvoVolta=null; mudou(); },25000); }
    espera=false; M().ir(t); S.paradoEm=tocando()?0:Date.now(); if(!tocando()) S.pos=t; guardar(); mudou();
  }
  const pular=s=>{ if(!A) return; if(A.tipo==='voz'){ const i=indice(agora()+s+.01), j=indice(agora()+.01); return saltar(L[i===j?Math.max(0,Math.min(L.length-1,j+Math.sign(s))):i]?.t||0); } saltar(agora()+s); };
  const irBloco=d=>{ const t=agora(), i=blocoEm(t), b=A?.blocos||[]; if(d<0&&t-(b[i]?.t||0)>4) return saltar(b[i].t,true); const x=b[i+d]; if(x) saltar(x.t,true); };
  const velocidade=v=>{ S.vel=v; M().vel(v); guardar(); mudou(); };

  /* ----- Relógio: pausa automática, temporizador, posição e tempo de estudo ----- */
  let ult=0, pend=0, oculto=document.hidden, ultGuardar=0;
  const telaJaConta=()=>{ if(Crono.timer&&Crono.pausado) return true; return !oculto&&(!!Crono.timer||/^#\/simulado/.test(location.hash)); };
  function contar(){
    const n=Date.now(); if(!tocando()){ if(ult&&A&&!telaJaConta()) pend+=Math.min((n-ult)/1000,oculto?70:3); ult=0; return; }
    const d=ult?(n-ult)/1000:0; ult=n; if(d>0&&!telaJaConta()) pend+=Math.min(d,oculto?70:3);   // tempo real, não o do áudio acelerado
    if(pend>=5) descarregarTempo();
  }
  async function descarregarTempo(){
    const seg=Math.floor(pend); if(!seg||!A||typeof BD==='undefined'||!BD) return; pend-=seg;
    const c='audio-'+A.id, data=hoje(), id=`${data}|${A.assunto}|${c}`, base={id,data,assunto:A.assunto,caderno:c,seg:0,nome:A.nome};
    await new Promise(ok=>{ const t=BD.transaction('tempos','readwrite'), s=t.objectStore('tempos'), r=s.get(id); r.onsuccess=()=>{ const v=r.result||base; v.seg+=seg; s.put(v); }; t.oncomplete=ok; t.onerror=t.onabort=()=>{ pend+=seg; ok(); }; });
  }
  function bater(){
    contar(); if(!A||!tocando()) return;
    const t=agora(), f=L[indice(t)];
    if(A.tipo!=='voz'&&f?.pausa){
      if(S.pausa==='espera'&&t>=f.t){ el.pause(); el.currentTime=fimDe(f); espera=true; S.paradoEm=0; guardar(); mudou(); return; }
      if(el.playbackRate!==1) el.playbackRate=1;   // o tempo para responder não acelera
    }else if(A.tipo!=='voz'&&el.playbackRate!==S.vel) el.playbackRate=S.vel;
    if(dormir?.em&&Date.now()>=dormir.em||dormir?.bloco!==undefined&&blocoEm(t)!==dormir.bloco){ dormir=null; pausar(); avisar('Temporizador: áudio pausado.'); return; }
    if(Date.now()-ultGuardar>5000){ ultGuardar=Date.now(); guardar(); posMidia(); }
    if(!document.hidden) pintar();
  }
  setInterval(bater,250); el.addEventListener('timeupdate',bater);
  for(const e of ['play','pause','ended','seeked','ratechange']) el.addEventListener(e,()=>{ if(e==='pause'&&A&&S&&!espera){ S.paradoEm=Date.now(); contar(); guardar(); descarregarTempo(); } mudou(); });
  el.addEventListener('error',()=>{ if(A&&el.src) avisar('O áudio parou por um erro de leitura.'); });
  document.addEventListener('visibilitychange',()=>{ contar(); oculto=document.hidden; descarregarTempo(); if(oculto) guardar(); else mudou(); });
  addEventListener('pagehide',()=>{ guardar(); descarregarTempo(); });

  /* ----- Tela bloqueada e fone ----- */
  function midia(){
    const m=navigator.mediaSession; if(!m||!A) return;
    try{ m.metadata=new MediaMetadata({title:nomeBloco(blocoEm(agora())),artist:A.nome,album:document.title,artwork:[{src:'icon-192.png',sizes:'192x192',type:'image/png'}]}); }catch{}
    const h={play:tocar,pause:pausar,seekbackward:()=>pular(-10),seekforward:()=>pular(10),previoustrack:()=>irBloco(-1),nexttrack:()=>irBloco(1),seekto:d=>saltar(d.seekTime)};
    for(const k in h) try{ m.setActionHandler(k,h[k]); }catch{}
    posMidia();
  }
  let blMidia=-1;
  function posMidia(){ const m=navigator.mediaSession; if(!m||!A||!dur()) return; try{ m.playbackState=tocando()?'playing':'paused'; m.setPositionState?.({duration:dur(),position:Math.min(agora(),dur()),playbackRate:S.vel}); const b=blocoEm(agora()); if(b!==blMidia){ blMidia=b; midia(); } }catch{} }

  /* ===== Interface ===== */
  const faixa=el0(`<div class="som" id="faixasom"><button data-s="m10" class="ssalto" aria-label="Voltar 10 segundos">−10</button><button data-s="play" class="splay" aria-label="Tocar">▶</button><button data-s="p10" class="ssalto" aria-label="Avançar 10 segundos">+10</button>
    <div class="smeio" role="slider" tabindex="0" aria-label="Ponto do áudio" aria-valuemin="0"><span class="stit"></span><div class="strilho"><i></i><b></b></div></div><span class="stempo"></span><button data-s="fone" aria-label="Conversa em áudio" title="Conversa em áudio">🎧</button></div>`);
  const balaoT=el0('<div id="balaosom" hidden></div>'), volta=el0('<button id="voltasom" hidden></button>'), barrinha=el0('<div id="minisom" hidden><button data-s="play" class="splay" aria-label="Tocar">▶</button><a class="mtit" href="#/pdfs"></a><button data-s="fechar" aria-label="Fechar o áudio">✕</button></div>'), painel=el0('<section id="painelsom" hidden aria-label="Conversa em áudio"></section>');
  document.body.append(balaoT,volta,barrinha,painel);
  function el0(h){ const t=document.createElement('template'); t.innerHTML=h.trim(); return t.content.firstChild; }
  const acoes={m10:()=>pular(-10),p10:()=>pular(10),m30:()=>pular(-30),p30:()=>pular(30),play:alternar,ant:()=>irBloco(-1),prox:()=>irBloco(1),fone:()=>A?abrirPainel(painel.hidden):escolher(),fechar:async()=>{ await pausar(); mini=false; mudou(); }};
  document.addEventListener('click',e=>{ const b=e.target.closest?.('[data-s]'); if(b&&acoes[b.dataset.s]) acoes[b.dataset.s](); });
  volta.onclick=()=>{ const t=alvoVolta; alvoVolta=null; saltar(t); mudou(); };
  /* Barra de tempo: arrastar mostra o ponto num balão; só pula ao soltar. Um toque no título abre o painel. */
  { const m=q('.smeio',faixa), tr=q('.strilho',faixa);
    const tempoDe=x=>{ const r=tr.getBoundingClientRect(); return Math.max(0,Math.min(1,(x-r.left)/r.width))*dur(); };
    m.addEventListener('pointerdown',e=>{ if(!A||e.button>0) return; e.preventDefault(); e.stopPropagation(); m.setPointerCapture(e.pointerId); arraste={id:e.pointerId,x:e.clientX,topo:e.clientY-m.getBoundingClientRect().top<m.offsetHeight*.42,moveu:false,t:agora()}; });
    m.addEventListener('pointermove',e=>{ const a=arraste; if(!a||a.id!==e.pointerId) return; if(!a.moveu&&Math.abs(e.clientX-a.x)<6) return; a.moveu=true; a.t=tempoDe(e.clientX);
      const r=m.getBoundingClientRect(); balaoT.textContent=`${hms(a.t)} · ${nomeBloco(blocoEm(a.t))}`; balaoT.hidden=false; balaoT.style.left=Math.max(6,Math.min(innerWidth-balaoT.offsetWidth-6,e.clientX-balaoT.offsetWidth/2))+'px'; balaoT.style.top=r.bottom+10+'px'; pintar(); });
    const fim=e=>{ const a=arraste; if(!a||a.id!==e.pointerId) return; arraste=null; balaoT.hidden=true; if(e.type==='pointerup'){ if(a.moveu) saltar(a.t,true); else if(a.topo) abrirPainel(painel.hidden); else saltar(tempoDe(e.clientX),true); } mudou(); };
    m.addEventListener('pointerup',fim); m.addEventListener('pointercancel',fim);
    m.addEventListener('keydown',e=>{ if(e.key==='ArrowLeft') pular(-10); else if(e.key==='ArrowRight') pular(10); else if(e.key==='Enter') abrirPainel(true); });
  }
  function pintar(){
    if(!A) return; const d=dur()||1, t=arraste?.moveu?arraste.t:agora(), p=Math.min(100,t/d*100)+'%';
    q('.strilho i',faixa).style.width=p; q('.strilho b',faixa).style.left=p;
    const bl=nomeBloco(blocoEm(t)), ti=q('.stit',faixa); if(ti.textContent!==bl) ti.textContent=bl; q('.stempo',faixa).textContent=`${hms(t)} / ${hms(d)}`;
    const m=q('.smeio',faixa); m.setAttribute('aria-valuemax',Math.round(d)); m.setAttribute('aria-valuenow',Math.round(t)); m.setAttribute('aria-valuetext',`${hms(t)}, ${bl}`);
    if(!painel.hidden) pintarPainel(t);
    if(!barrinha.hidden){ const x=`${hms(t)} · ${A.nome}`, y=q('.mtit',barrinha); if(y.textContent!==x) y.textContent=x; }
  }
  function mudou(novo){
    const on=tocando(), rot=on?'Pausar':'Tocar';
    document.querySelectorAll('[data-s=play]').forEach(b=>{ b.textContent=on?'⏸':'▶'; b.setAttribute('aria-label',rot); });
    faixa.classList.toggle('vazia',!A); encaixar();
    barrinha.hidden=!(A&&!pdf&&(on||mini)); document.body.classList.toggle('commini',!barrinha.hidden); q('.mtit',barrinha).href=voltarPdf?'#/pdf/'+voltarPdf:'#/pdfs';
    volta.hidden=alvoVolta===null||!A; if(alvoVolta!==null) volta.textContent=`↩ Voltar para onde eu estava (${hms(alvoVolta)})`;
    if(!A||!pdf) painel.hidden=true; else if(novo&&!painel.hidden) montarPainel();
    pintar(); posMidia();
  }
  /* Encaixa a faixa na barra do leitor (que é refeita a cada troca de ferramenta) */
  function encaixar(){
    const lt=q('#leitor'); if(!lt) return; const onde=A&&lt.classList.contains('lateral')?q('#faixa'):q('#slotaudio');
    if(onde&&faixa.parentNode!==onde) onde.append(faixa);
    lt.classList.toggle('comsom',!!A);
    const b=q('#bolaSom'); if(b) b.hidden=!A;
  }

  /* ----- Painel completo (não cobre a tela toda: dá para continuar riscando) ----- */
  const VELS=[.75,.8,.9,1,1.1,1.2,1.25,1.3,1.4,1.5,1.75,2];
  function abrirPainel(v){ if(!A) return escolher(); painel.hidden=!v; if(v) montarPainel(); }
  function montarPainel(){
    const outro=pdf?.audio&&pdf.audio!==A.id;
    painel.innerHTML=`<div class="linha entre"><b class="pnome">${esc(A.nome)}</b><button data-fp aria-label="Fechar o painel">✕</button></div>
      ${outro?'<div class="alerta">Este PDF tem outro áudio vinculado. <button data-outro>Usar o áudio deste PDF</button></div>':''}${A.tipo==='voz'?'<div class="suave">Voz do tablet: os saltos e a barra são aproximados e vão sempre para o começo de uma fala. Pode parar com a tela apagada.</div>':''}
      <div class="linha pctl"><button data-s="ant" aria-label="Bloco anterior">⏮</button><button data-s="m30" aria-label="Voltar 30 segundos">−30</button><button data-s="play" class="splay">${tocando()?'⏸':'▶'}</button><button data-s="p30" aria-label="Avançar 30 segundos">+30</button><button data-s="prox" aria-label="Próximo bloco">⏭</button>
        <select data-vel aria-label="Velocidade">${[...new Set([...VELS,S.vel])].sort((a,b)=>a-b).map(v=>`<option value="${v}" ${v===S.vel?'selected':''}>${String(v).replace('.',',')}x</option>`).join('')}</select><button data-marca aria-label="Marcar este ponto" title="Marcar este ponto">🔖</button></div>
      <div class="linha pabas">${[['texto','Texto'],['blocos','Blocos'],['marcas','Marcadores'],['ajustes','Ajustes']].map(([k,n])=>`<button data-aba="${k}" class="${aba===k?'pri':''}">${n}</button>`).join('')}</div><div class="pcorpo"></div>`;
    q("[data-fp]",painel).onclick=()=>abrirPainel(false);
    q('[data-outro]',painel)?.addEventListener('click',async()=>{ await carregar(pdf.audio); montarPainel(); });
    q('[data-vel]',painel).onchange=e=>velocidade(+e.target.value);
    q('[data-marca]',painel).onclick=marcar;
    painel.querySelectorAll('[data-aba]').forEach(b=>b.onclick=()=>{ aba=b.dataset.aba; montarPainel(); });
    const c=q('.pcorpo',painel); for(const ev of ['pointerdown','wheel','touchmove']) c.addEventListener(ev,()=>{ rolou=Date.now(); },{passive:true});
    rolou=0;
    if(aba==='texto') c.innerHTML=L.length?(A.estimado?'<div class="suave">O texto acompanha por estimativa.</div>':'')+A.blocos.map((b,bi)=>`<h3>${esc(nomeBloco(bi))}</h3>`+L.map((f,i)=>f.b!==bi?'':f.pausa?`<button class="fala fpausa" data-i="${i}">⏳ pausa para responder</button>`:`<button class="fala f${f.quem==='BETO'?'b':'a'}" data-i="${i}"><b>${f.quem==='BETO'?'Beto':'Ana'}</b> ${esc(f.texto)}</button>`).join('')).join(''):'<p class="suave">Este áudio veio sem o texto. Em Ajustes, dá para ligar o PDF da conversa.</p>';
    else if(aba==='blocos') c.innerHTML=(A.blocos||[]).map((b,i)=>`<button class="fala" data-b="${i}"><b>${hms(b.t)}</b> ${esc(nomeBloco(i))}</button>`).join('')||'<p class="suave">Este áudio não tem blocos.</p>';
    else if(aba==='marcas') c.innerHTML=S.marcas.map((m,i)=>`<div class="linha entre mk"><button class="fala" data-m="${i}"><b>${hms(m.t)}</b> ${esc(m.nome)}</button><button class="perigo" data-mx="${i}" aria-label="Apagar marcador">🗑</button></div>`).join('')||'<p class="suave">Toque em 🔖 para guardar o ponto atual.</p>';
    else{
      c.innerHTML=`<label>Nas pausas para responder<br><select data-pa><option value="segue">seguir sozinho depois de alguns segundos</option><option value="espera">esperar eu tocar</option></select></label>
        <label>Desligar sozinho<br><select data-dm><option value="">não</option>${[5,10,15,30,45,60].map(m=>`<option value="${m}">em ${m} minutos</option>`).join('')}<option value="b">no fim deste bloco</option></select></label>
        <div class="linha"><button data-x="trocar">🔁 Trocar de áudio</button>${A.tipo==='voz'?'':'<button data-x="exp">📤 Exportar áudio</button>'}<button data-x="as">⚙️ Assunto do tempo</button>${A.tipo!=='voz'&&(!L.length||A.estimado)?'<button data-x="txt">📄 Ligar o texto da conversa</button>':''}</div>
        <p class="suave">${A.tipo==='voz'?'Voz do tablet':tamanhoLegivel(A.tam||0)} · ${hms(dur())} · tempo fora do leitor vai para ${esc(nomeCurto(A.assunto))}</p>`;
      const pa=q('[data-pa]',c), dm=q('[data-dm]',c); pa.value=S.pausa; pa.onchange=()=>{ S.pausa=pa.value; guardar(); };
      dm.value=dormir?.bloco!==undefined?'b':dormir?String(dormir.min):''; dm.onchange=()=>{ dormir=!dm.value?null:dm.value==='b'?{bloco:blocoEm(agora())}:{min:+dm.value,em:Date.now()+dm.value*60000}; if(dormir) avisar('Temporizador ligado.'); };
      const X={trocar:()=>escolher(),exp:()=>exportar(A.id),as:()=>mudarAssunto(A.id),txt:ligarTexto}; c.querySelectorAll('[data-x]').forEach(b=>b.onclick=()=>X[b.dataset.x]());
    }
    c.querySelectorAll('[data-i]').forEach(b=>b.onclick=()=>{ rolou=0; saltar(L[+b.dataset.i].t,true); });
    c.querySelectorAll('[data-b]').forEach(b=>b.onclick=()=>saltar(A.blocos[+b.dataset.b].t,true));
    c.querySelectorAll('[data-m]').forEach(b=>b.onclick=()=>saltar(S.marcas[+b.dataset.m].t,true));
    c.querySelectorAll('[data-mx]').forEach(b=>b.onclick=()=>{ S.marcas.splice(+b.dataset.mx,1); guardar(); montarPainel(); });
    painel.dataset.i=''; pintarPainel(agora());
  }
  function pintarPainel(t){
    const k=aba==='texto'?indice(t):aba==='blocos'?blocoEm(t):-1; if(k<0||painel.dataset.i===String(k)&&Date.now()-rolou<8000) return;
    const c=q('.pcorpo',painel), n=q(`[data-${aba==='texto'?'i':'b'}="${k}"]`,c); if(!n) return;
    if(painel.dataset.i!==String(k)){ q('.agora',c)?.classList.remove('agora'); n.classList.add('agora'); painel.dataset.i=k; }
    if(Date.now()-rolou>8000){ const y=n.offsetTop-c.clientHeight*.35; if(Math.abs(c.scrollTop-y)>c.clientHeight*.25) c.scrollTop=y; }
  }
  function marcar(){
    const t=agora(), d=janela(`<h3>Marcador em ${hms(t)}</h3><label>Nome (opcional)<br><input type="text" data-n maxlength="80" style="width:100%"></label><button class="pri" data-ok>Guardar</button>`);
    q('[data-ok]',d).onclick=()=>{ S.marcas.push({t,nome:q('[data-n]',d).value.trim()||nomeBloco(blocoEm(t))}); S.marcas.sort((a,b)=>a.t-b.t); guardar(); d.close(); avisar('Marcador guardado.'); if(!painel.hidden) montarPainel(); };
  }

  /* ===== Texto da conversa: anexo roteiro.json ou o texto do próprio PDF ===== */
  const txt=(v,n)=>String(v??'').replace(/[\u0000-\u001f]+/g,' ').trim().slice(0,n);
  function limparBlocos(bs,comTempo){
    if(!Array.isArray(bs)) return []; let ant=0;
    return bs.slice(0,2000).map((b,i)=>{ const falas=(Array.isArray(b?.falas)?b.falas:[]).slice(0,5000).map(f=>{
        const o=Number(f?.pausa)>0?{pausa:Math.min(120,+f.pausa)}:{quem:/^beto$/i.test(f?.quem)?'BETO':'ANA',texto:txt(f?.texto,5000)}; if(comTempo){ o.t=ant=Math.max(ant,Number(f?.t)||0); } return o; }).filter(f=>f.pausa||f.texto);
      const r={n:Math.floor(Number(b?.n))||i+1,titulo:txt(b?.titulo,200)||'Bloco '+(i+1),falas}; if(comTempo) r.t=Math.max(0,Number(b?.t)||0); return r; });
  }
  async function lerRoteiro(bytes){
    const lib=await pdfjs(); let doc;
    try{ doc=await lib.getDocument({data:bytes}).promise; }catch{ throw new Error('este arquivo não é um PDF que eu consiga abrir'); }
    try{
      const an=await doc.getAttachments(), a=an&&Object.values(an).find(x=>/roteiro\.json$/i.test(x.filename));
      if(a){ let j=null; try{ j=JSON.parse(new TextDecoder().decode(a.content)); }catch{} if(j?.formato==='moises-estuda-roteiro-v1'){ const b=limparBlocos(j.blocos).filter(x=>x.falas.length); if(b.length) return {titulo:txt(j.titulo,200),blocos:b}; } }
      // sem anexo: lê as linhas do texto
      const pags=[], vezes={};
      for(let p=1;p<=doc.numPages;p++){
        const its=(await (await doc.getPage(p)).getTextContent()).items, ls=[]; let y=null;
        for(const i of its){ if(!i.str) continue; if(y===null||Math.abs(i.transform[5]-y)>3){ ls.push(''); y=i.transform[5]; } ls[ls.length-1]+=(ls.at(-1)&&!/\s$/.test(ls.at(-1))&&!/^\s/.test(i.str)?' ':'')+i.str; }
        const l=ls.map(x=>x.replace(/\s+/g,' ').trim()).filter(Boolean); pags.push(l);
        for(const x of new Set(l.map(x=>x.replace(/\d+/g,'#')))) vezes[x]=(vezes[x]||0)+1;
      }
      const blocos=[]; let b=null,f=null;
      for(const l of pags.flat()){
        const chave=l.replace(/\d+/g,'#'); let m;
        if(!/^(ANA|BETO|NOTA)\s*:|^\[PAUSA\]/.test(l)&&vezes[chave]>=Math.max(3,doc.numPages*.5)) continue;   // cabeçalho e rodapé
        if(m=l.match(/^BLOCO\s+(\d+)\s*[:.–-]\s*(.*)/)){ blocos.push(b={n:+m[1],titulo:m[2],falas:[]}); f=null; }
        else if(/^NOTA\s*:/.test(l)) f=null;
        else if(!b) continue;
        else if(/^\[PAUSA\]/.test(l)){ b.falas.push({pausa:6}); f=null; }
        else if(m=l.match(/^(ANA|BETO)\s*:\s*(.*)/)) b.falas.push(f={quem:m[1],texto:m[2]});
        else if(f) f.texto+=' '+l;
      }
      const r=limparBlocos(blocos).filter(x=>x.falas.length);
      if(r.reduce((s,x)=>s+x.falas.length,0)<2) throw new Error('este PDF não é uma conversa: não achei o anexo roteiro.json nem linhas "BLOCO 1: …", "ANA:" e "BETO:"');
      return {titulo:'',blocos:r};
    }finally{ doc.destroy(); }
  }
  /* Sem tempos exatos: divide a duração pelo tamanho de cada fala */
  function estimar(blocos,total){
    const peso=f=>f.pausa?0:f.texto.length+7, fs=blocos.flatMap(b=>b.falas), pau=fs.reduce((s,f)=>s+(f.pausa||0),0), ps=fs.reduce((s,f)=>s+peso(f),0)||1, k=total?Math.max(.01,(total-pau)/ps):1/15; let t=0;
    for(const b of blocos){ b.t=t; for(const f of b.falas){ f.t=t; t+=f.pausa||peso(f)*k; } } return t;
  }

  /* ===== Arquivo único: o áudio leva dentro os blocos, os títulos e o texto ===== */
  const enc=new TextEncoder(), dec=new TextDecoder();
  const u32=(d,p)=>d[p]*16777216+d[p+1]*65536+d[p+2]*256+d[p+3], syn=(d,p)=>d[p]*2097152+d[p+1]*16384+d[p+2]*128+d[p+3];
  const tipoDe=c=>{ const s=String.fromCharCode(...c); return s.startsWith('ID3')||c[0]===255&&(c[1]&224)===224?'audio/mpeg':s.startsWith('RIFF')&&s.slice(8,12)==='WAVE'?'audio/wav':s.slice(4,8)==='ftyp'?'audio/mp4':s.startsWith('OggS')?'audio/ogg':c[0]===0x1a&&c[1]===0x45?'audio/webm':''; };
  const lerJson=s=>{ try{ const j=JSON.parse(s); return j?.formato===FORMATO?j:null; }catch{ return null; } };
  async function separar(blob,tipo){   // devolve o áudio puro e as informações
    if(tipo==='audio/mpeg'){
      const h=new Uint8Array(await blob.slice(0,10).arrayBuffer()); if(String.fromCharCode(h[0],h[1],h[2])!=='ID3') return {som:blob,info:null};
      const tam=syn(h,6), d=new Uint8Array(await blob.slice(10,10+Math.min(tam,3e7)).arrayBuffer()); let p=0,info=null;
      while(p+10<=d.length&&d[p]){ const id=String.fromCharCode(...d.slice(p,p+4)), n=h[3]>=4?syn(d,p+4):u32(d,p+4); if(n<=0||p+10+n>d.length) break;
        if(id==='PRIV'){ const c=d.subarray(p+10,p+10+n), z=c.indexOf(0); if(dec.decode(c.subarray(0,z))===DONO) info=lerJson(dec.decode(c.subarray(z+1))); } p+=10+n; }
      return {som:blob.slice(10+tam,blob.size,tipo),info};
    }
    const f=new Uint8Array(await blob.slice(-(MARCA.length+10)).arrayBuffer()), s=dec.decode(f);
    if(!s.endsWith(MARCA)) return {som:blob,info:null};
    const n=+s.slice(0,10), ini=blob.size-MARCA.length-10-n; if(!(n>0)||ini<0) return {som:blob,info:null};
    return {som:blob.slice(0,ini,tipo),info:lerJson(await blob.slice(ini,ini+n).text())};
  }
  function juntar(som,a){
    const j=enc.encode(JSON.stringify({formato:FORMATO,uid:a.uid||a.id,nome:a.nome,dur:a.dur,estimado:!!a.estimado,blocos:a.blocos||[]}));   // sem posição, marcadores nem histórico
    if(a.mime!=='audio/mpeg') return new Blob([som,j,enc.encode(String(j.length).padStart(10,'0')+MARCA)],{type:a.mime});
    const quadro=(id,c)=>{ const h=new Uint8Array(10); h.set(enc.encode(id)); new DataView(h.buffer).setUint32(4,c.length); return [h,c]; };
    const tit=new Uint8Array(3+a.nome.length*2); tit.set([1,255,254]); [...Array(a.nome.length)].forEach((_,i)=>{ const c=a.nome.charCodeAt(i); tit[3+i*2]=c&255; tit[4+i*2]=c>>8; });
    const dono=enc.encode(DONO+'\0'), priv=new Uint8Array(dono.length+j.length); priv.set(dono); priv.set(j,dono.length);
    const c=[...quadro('TIT2',tit),...quadro('PRIV',priv)], n=c.reduce((s,x)=>s+x.length,0);
    return new Blob([new Uint8Array([73,68,51,3,0,0,n>>21&127,n>>14&127,n>>7&127,n&127]),...c,som],{type:a.mime});
  }
  const medir=b=>new Promise((ok,er)=>{ const x=new Audio(), u=URL.createObjectURL(b), f=(g,v)=>{ URL.revokeObjectURL(u); g(v); }; x.preload='metadata'; x.onloadedmetadata=()=>isFinite(x.duration)?f(ok,x.duration):(x.currentTime=1e7,x.ontimeupdate=()=>f(ok,x.duration)); x.onerror=()=>f(er,new Error('o navegador não conseguiu ler este áudio. Use MP3, WAV ou M4A')); x.src=u; });
  async function importar(f,assunto,aviso=()=>{}){
    const tipo=tipoDe(new Uint8Array(await f.slice(0,12).arrayBuffer())); if(!tipo) throw new Error('este arquivo não é um áudio que eu reconheça. Use MP3, WAV ou M4A');
    await conferirEspaco(f.size);
    const partes=[]; for(let p=0;p<f.size;p+=8e6){ partes.push(new Blob([await f.slice(p,p+8e6).arrayBuffer()])); aviso(`Copiando… ${Math.min(100,Math.round((p+8e6)/f.size*100))}%`); }   // em pedaços, sem encher a memória
    const {som,info}=await separar(new Blob(partes,{type:tipo}),tipo), uid=/^[\w-]{4,64}$/.test(info?.uid||'')?info.uid:novoId();
    const ja=(await pdfTodos('audios')).find(x=>x.uid===uid); if(ja) return ja;
    const d=await medir(som), blocos=info?limparBlocos(info.blocos,true).filter(b=>b.t<d):[];
    const a={id:novoId(),uid,nome:txt(info?.nome,200)||f.name.replace(/\.[^.]+$/,''),tipo:'arquivo',mime:tipo,assunto,tam:som.size,dur:d,criado:Date.now(),estimado:!!info?.estimado,blocos};
    try{ await tx(['audios','audiodados'],s=>{ s('audiodados').put({id:a.id,blob:som}); s('audios').put(a); }); }
    catch(e){ throw semEspaco(e)?new Error('faltou espaço no aparelho para guardar o áudio. Nada foi gravado'):e; }
    return a;
  }
  async function exportar(id){
    try{ const [a,d]=await Promise.all([pdfPegar('audios',id),pdfPegar('audiodados',id)]); if(!d) return avisar('A voz do tablet não gera arquivo para exportar.');
      baixarBlob(a.nome+({'audio/mpeg':'.mp3','audio/wav':'.wav','audio/mp4':'.m4a','audio/ogg':'.ogg','audio/webm':'.webm'}[a.mime]||'.mp3'),juntar(d.blob,a)); avisar('Áudio exportado com os blocos e o texto.'); }catch(e){ avisar('Não consegui exportar: '+e.message); }
  }
  async function apagarAudio(id){
    if(A?.id===id){ await pausar(); el.removeAttribute('src'); el.load(); if(url) URL.revokeObjectURL(url); url=''; A=null; S=null; L=[]; mini=false; }
    const ps=(await pdfTodos('arquivos')).filter(p=>p.audio===id);
    await tx(['arquivos','audios','audiodados','audioestado'],s=>{ for(const n of ['audios','audiodados','audioestado']) s(n).delete(id); for(const p of ps){ delete p.audio; s('arquivos').put(p); } });
    if(pdf?.audio===id) delete pdf.audio; mudou();
  }
  async function vincular(pid,aid){
    const p=pdf?.id===pid?pdf:await pdfPegar('arquivos',pid); if(!p) return; if(aid) p.audio=aid; else delete p.audio; await pdfGravar('arquivos',p);
  }
  function mudarAssunto(id){
    pdfPegar('audios',id).then(a=>{ const d=janela(`<h3>${esc(a.nome)}</h3><label>Assunto que recebe o tempo quando eu ouço fora do leitor<br><select data-as style="max-width:100%">${opAssuntos(a.assunto)}</select></label><button class="pri" data-ok>Salvar</button>`);
      q('[data-ok]',d).onclick=async()=>{ a.assunto=q('[data-as]',d).value; if(A?.id===id){ contar(); await descarregarTempo(); A.assunto=a.assunto; } await pdfGravar('audios',a); d.close(); avisar('Assunto atualizado.'); if(!painel.hidden) montarPainel(); }; });
  }
  /* Semelhança de nomes, para sugerir a conversa certa */
  const palavras=s=>new Set(norm(s).split(/[^a-z0-9]+/).filter(x=>x&&!['conversa','anotado','audio','de','da','do','das','dos','e'].includes(x)));
  const parecido=(a,b)=>{ const x=palavras(a), y=palavras(b); let n=0; x.forEach(p=>{ if(y.has(p)) n++; }); return n/(x.size+y.size-n||1); };
  const opPdfs=async nome=>(await pdfTodos('arquivos')).map(p=>({p,v:parecido(nome,p.nome)+(/conversa/i.test(p.nome)?.5:0)})).sort((a,b)=>b.v-a.v).map(({p})=>`<option value="${p.id}">${esc(p.nome)}</option>`).join('');
  const bytesDe=async(sel,arq)=>{ if(arq) return new Uint8Array(await arq.arrayBuffer()); const d=sel&&await pdfPegar('dados',sel); if(!d) throw new Error('escolha o PDF da conversa'); return new Uint8Array(await d.dados.arrayBuffer()); };
  async function ligarTexto(){
    const id=A.id, d=janela(`<h3>Ligar o texto da conversa</h3><label>PDF já guardado no app<br><select data-p style="max-width:100%"><option value="">escolha…</option>${await opPdfs(A.nome)}</select></label><label>…ou do tablet<br><input type="file" accept="application/pdf,.pdf" data-f></label><p class="suave">O áudio precisa ser dessa conversa inteira. Os tempos são estimados.</p><button class="pri" data-ok>Ligar</button><div data-r></div>`);
    q('[data-ok]',d).onclick=async()=>{ try{ const r=await lerRoteiro(await bytesDe(q('[data-p]',d).value,q('[data-f]',d).files[0])); estimar(r.blocos,A.dur); A.blocos=r.blocos; A.estimado=true; await pdfGravar('audios',{...A}); d.close(); montarLinhas(); mudou(); montarPainel(); }catch(e){ q('[data-r]',d).innerHTML=`<div class="alerta">Não deu: ${esc(e.message)}.</div>`; } };
  }
  /* ----- Escolher ou trocar o áudio de um PDF ----- */
  async function escolher(alvo=pdf,depois=()=>{}){
    if(!alvo) return; const as=(await pdfTodos('audios')).map(a=>({a,v:parecido(alvo.nome,a.nome)})).sort((x,y)=>y.v-x.v||y.a.criado-x.a.criado);
    const d=janela(`<h3>🎧 Áudio para "${esc(alvo.nome)}"</h3>
      ${as.length?'<b>Já guardados</b>'+as.map(({a,v},i)=>`<div class="linha entre"><span>${esc(a.nome)}${i===0&&v>.3?' <span class="selo certo">sugerido</span>':''}${alvo.audio===a.id?' <span class="selo">em uso</span>':''}<br><span class="suave">${hms(a.dur)} · ${a.tipo==='voz'?'voz do tablet':tamanhoLegivel(a.tam)}</span></span><button data-u="${a.id}" class="${i===0&&v>.3?'pri':''}">Usar</button></div>`).join('')+'<hr>':''}
      <b>Importar áudio</b><div class="suave">Arquivo MP3, WAV ou M4A. Se veio pronto para o app, os blocos e o texto entram junto.</div><input type="file" data-f accept="audio/*,.mp3,.wav,.m4a,.ogg"><div class="linha"><button class="pri" data-imp>Importar</button></div>
      <details><summary>Sem arquivo? Usar a voz do tablet</summary><p class="suave">Lê o PDF da conversa com a voz do aparelho. A qualidade é menor e pode parar com a tela apagada.</p><label>PDF da conversa<br><select data-p style="max-width:100%">${await opPdfs(alvo.nome)}</select></label><label>…ou do tablet<br><input type="file" accept="application/pdf,.pdf" data-pf></label><div class="linha"><button data-voz>Preparar leitura</button></div></details>
      ${alvo.audio?'<div class="linha"><button data-des>Desvincular deste PDF</button></div>':''}<div data-r></div>`);
    const r=q('[data-r]',d), usar=async id=>{ await vincular(alvo.id,id); if(pdf?.id===alvo.id){ await carregar(id); voltarPdf=pdf.id; if(!painel.hidden) montarPainel(); } d.close(); avisar('Áudio vinculado a este PDF.'); depois(); };
    const tentar=async(b,f)=>{ b.disabled=true; try{ await f(); }catch(e){ console.warn(e); r.innerHTML=`<div class="alerta">Não deu: ${esc(e.message)}.</div>`; } b.disabled=false; };
    d.querySelectorAll('[data-u]').forEach(b=>b.onclick=()=>tentar(b,()=>usar(b.dataset.u)));
    q('[data-imp]',d).onclick=e=>tentar(e.target,async()=>{ const f=q('[data-f]',d).files[0]; if(!f) throw new Error('escolha o arquivo de áudio'); const a=await importar(f,alvo.assunto,m=>{ r.textContent=m; }); r.textContent=''; await usar(a.id); });
    q('[data-voz]',d).onclick=e=>tentar(e.target,async()=>{
      if(!('speechSynthesis' in window)) throw new Error('este navegador não tem voz própria');
      const sel=q('[data-p]',d), arq=q('[data-pf]',d).files[0], x=await lerRoteiro(await bytesDe(sel.value,arq)), dr=estimar(x.blocos,0);
      const a={id:novoId(),nome:x.titulo||(arq?arq.name.replace(/\.pdf$/i,''):sel.selectedOptions[0]?.text)||'Conversa',tipo:'voz',assunto:alvo.assunto,tam:0,dur:dr,criado:Date.now(),estimado:true,blocos:x.blocos}; a.uid=a.id;
      await pdfGravar('audios',a); await usar(a.id); });
    const x=q('[data-des]',d); if(x) x.onclick=async()=>{ await vincular(alvo.id,null); if(pdf?.id===alvo.id&&!tocando()){ A=null; mudou(); } d.close(); avisar('Áudio desvinculado. Ele continua guardado.'); depois(); };
  }

  /* ===== Ligação com o leitor e com a lista de PDFs ===== */
  return {
    encaixar:()=>{ encaixar(); pintar(); },
    async aoAbrirPdf(meta){
      pdf=meta; mini=false; if(tocando()){ voltarPdf=meta.id; mudou(true); return; }
      if(meta.audio){ voltarPdf=meta.id; await carregar(meta.audio); } else if(A){ A=null; }
      mudou(true);
    },
    aoSairPdf(){ if(!pdf) return; if(tocando()) mini=true; pdf=null; painel.hidden=true; faixa.remove(); arraste=null; balaoT.hidden=true; mudou(); },
    async naLista(tela,refazer){
      const [as,ps]=await Promise.all([pdfTodos('audios'),pdfTodos('arquivos')]);
      tela.querySelectorAll('[data-au]').forEach(b=>b.onclick=()=>escolher(ps.find(p=>p.id===b.dataset.au),refazer));
      if(!as.length) return; const s=as.reduce((x,a)=>x+(a.tam||0),0);
      const c=el0(`<div><h2>🎧 Áudios guardados · ${tamanhoLegivel(s)}</h2>${as.sort((a,b)=>b.criado-a.criado).map(a=>{ const n=ps.filter(p=>p.audio===a.id); return `<div class="cartao"><b>${esc(a.nome)}</b><div class="suave">${hms(a.dur)} · ${a.tipo==='voz'?'voz do tablet':tamanhoLegivel(a.tam)} · ${esc(nomeCurto(a.assunto))}<br>${n.length?'Vinculado a: '+n.map(p=>esc(p.nome)).join('; '):'Sem PDF vinculado'}</div>
        <div class="linha">${a.tipo==='voz'?'':`<button data-aex="${a.id}">📤 Exportar áudio</button>`}<button data-aas="${a.id}">⚙️ Assunto</button><button class="perigo" data-aap="${a.id}">Apagar</button></div></div>`; }).join('')}</div>`);
      tela.append(c);
      c.querySelectorAll('[data-aex]').forEach(b=>b.onclick=()=>exportar(b.dataset.aex)); c.querySelectorAll('[data-aas]').forEach(b=>b.onclick=()=>mudarAssunto(b.dataset.aas));
      c.querySelectorAll('[data-aap]').forEach(b=>b.onclick=async()=>{ if(!confirm('Apagar este áudio do aparelho? Os PDFs e as anotações continuam.')) return; await apagarAudio(b.dataset.aap); refazer(); });
    },
    estado:()=>({id:A?.id,tocando:tocando(),pos:agora(),dur:dur(),vel:S?.vel,bloco:blocoEm(agora()),espera,marcas:S?.marcas}), lerRoteiro, importar, exportar, saltar, tocar, pausar
  };
})();
