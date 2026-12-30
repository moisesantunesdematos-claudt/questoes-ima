/* ===== Tela da questão, cronômetro, gabarito e resumos ===== */
const esc = s => String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const hoje = (d=new Date()) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const nomeAssunto = c => ASSUNTOS[c]?.nome || 'Sem assunto';
const tela = () => document.getElementById('tela');
function el(html){ const t=document.createElement('template'); t.innerHTML=html.trim(); return t.content.firstChild; }
function avisar(t){ const a=document.getElementById('aviso'); a.textContent=t; a.hidden=false; clearTimeout(a.t); a.t=setTimeout(()=>a.hidden=true,3500); }
function janela(html){
  const d=el(`<dialog>${html}<div class="linha"><button data-fechar>Fechar</button></div></dialog>`);
  document.body.append(d); d.querySelector('[data-fechar]').onclick=()=>d.close(); d.onclose=()=>d.remove(); d.showModal(); return d;
}

/* Balão com a questão inteira: dá para ver tudo e trocar a alternativa marcada */
function janelaResposta(x,depois){
  const q=D.q.get(x.qid), g=gab(q);
  const d=janela(`<h3>${esc(nomeAssunto(q.assunto))}</h3><div class="suave">${esc([q.banca,q.ano,q.orgao].filter(Boolean).join(' · '))} <small>· ${esc(q.id)}</small></div>
    <div class="cartao enunciado">${esc(q.enunciado)}</div><div data-alts></div><div data-info></div>
    <p class="suave">Toque na alternativa que você queria marcar para corrigir a sua resposta.</p>`);
  const info=d.querySelector('[data-info]'), pintar=()=>{
    d.querySelectorAll('.opc').forEach(o=>{ o.classList.toggle('certo',o.dataset.l===g); o.classList.toggle('errado',o.dataset.l===x.letra&&o.dataset.l!==g); o.classList.toggle('marcada',o.dataset.l===x.letra); });
    info.innerHTML=`<div class="cartao ${acertou(x)?'certo':'errado'}"><b>${acertou(x)?'✅ Certo':'❌ Errado'}</b> · você marcou ${esc(rotulo(q,x.letra))} · gabarito ${esc(rotulo(q,g))}${x.editada?' · corrigida':''}</div>`; };
  for(const [l,t] of Object.entries(q.alternativas)){
    const b=el(`<div class="alt"><button class="opc" data-l="${l}">${ehCE(q)?'':`<b>${l})</b> `}${esc(t)}</button></div>`);
    b.querySelector('.opc').onclick=async()=>{
      if(x.letra===l) return;
      x.letraAntes=x.letra; x.letra=l; x.editada=Date.now(); if(acertou(x)) delete x.motivo;
      await gravar('respostas',x); pintar(); avisar('Resposta corrigida.'); if(depois) depois();
    };
    d.querySelector('[data-alts]').append(b);
  }
  pintar(); return d;
}

/* Dados carregados uma vez por tela */
let D={};
async function carregar(){
  const [q,c,r,m,a,tempos,estudos,revisoes,f,fav]=await Promise.all(['questoes','cadernos','resumos','marcas','respostas','tempos','estudos','revisoes','flashcards','favoritos'].map(todos));
  const plano=(await pegar('config','plano'))?.valor;
  D={ q:new Map(q.map(x=>[x.id,x])), c:new Map(c.map(x=>[x.id,x])), r:new Map(r.map(x=>[x.qid,x])), m:new Map(m.map(x=>[x.qid,x])), a, tempos, estudos, revisoes, plano, f, fav:new Map(fav.map(x=>[x.id,x])) };
  D.ultima=new Map(); a.forEach(x=>D.ultima.set(x.qid,x));   // última resposta de cada questão
}
const gab = q => D.m.get(q.id)?.gab?.letra || q.gabarito;
const ehCE = q => q.alternativas.C==='Certo' && q.alternativas.E==='Errado';
const rotulo = (q,l) => ehCE(q) ? q.alternativas[l]||l : l;
const acertou = resp => { const q=D.q.get(resp.qid); return q && resp.letra===gab(q); };
const errada = id => D.ultima.has(id) && !acertou(D.ultima.get(id));
const deHoje = r => !!r && hoje(new Date(r.data))===hoje();
const paraRevisar = id => !!(D.m.get(id)?.estrela || D.m.get(id)?.chute);
async function marcar(qid,dados){
  const m={...(D.m.get(qid)||{qid}),...dados}; D.m.set(qid,m); await gravar('marcas',m);
}

/* ----- Ordem fixa: FURB, FEPESE, Fundatec, demais; ano mais novo; ordem original ----- */
const postoBanca = b => { const i=BANCAS.indexOf(norm(b).toUpperCase().split(' ')[0]); return i<0?BANCAS.length:i; };
const comparar = (a,b) => { const x=D.q.get(a.qid),y=D.q.get(b.qid);
  return postoBanca(x.banca)-postoBanca(y.banca) || (y.ano||0)-(x.ano||0) || a.lote-b.lote || a.ordem-b.ordem; };
/* Erros que ainda valem: último resultado errado e não respondido hoje (todos, ou só de um assunto) */
function idsDosErros(assunto){
  return [...D.q.keys()].filter(i=>(!assunto||D.q.get(i).assunto===assunto)&&errada(i)&&!deHoje(D.ultima.get(i))).map(qid=>({qid,lote:1,ordem:0})).sort(comparar).map(x=>x.qid);
}
function idsDoCaderno(id){
  if(id==='erros') return idsDosErros();
  if(id.startsWith('e-')) return idsDosErros(id.slice(2));
  if(id.startsWith('uma-')) return D.q.has(id.slice(4))?[id.slice(4)]:[];
  if(id.startsWith('a-')) return idsDoAssunto(id.slice(2));
  const c=D.c.get(id); if(!c) return [];
  const itens=c.itens.filter(x=>D.q.has(x.qid));
  if(!c.personalizado) itens.sort(comparar);       // personalizado já foi gravado na ordem escolhida
  return itens.map(x=>x.qid);
}
/* Um caderno por assunto: junta tudo, de todas as bancas e arquivos */
function idsDoAssunto(a){
  const pos=new Map();
  [...D.c.values()].filter(c=>!c.personalizado).sort((x,y)=>x.nome.localeCompare(y.nome,'pt'))
    .forEach((c,n)=>c.itens.forEach(i=>{ if(!pos.has(i.qid)) pos.set(i.qid,{lote:n*1000+i.lote,ordem:i.ordem}); }));
  return [...D.q.values()].filter(q=>q.assunto===a).map(q=>({qid:q.id,...(pos.get(q.id)||{lote:1e9,ordem:0})})).sort(comparar).map(x=>x.qid);
}
const nomeDoCaderno = id => id.startsWith('a-')?nomeAssunto(id.slice(2)): id.startsWith('e-')?'Erros · '+nomeAssunto(id.slice(2)): id==='erros'?'Caderno de erros': id.startsWith('uma-')?'Questão avulsa': D.c.get(id)?.nome||'Caderno';

/* ----- Cronômetro (por caderno; o tempo vai para o assunto da questão) ----- */
function formatarTempo(s){
  const h=Math.floor(s/3600), m=Math.floor(s%3600/60), x=s%60, z=n=>String(n).padStart(2,'0');
  return h? `${h}h ${z(m)}min ${z(x)}s` : m? `${m}min ${z(x)}s` : `${x}s`;
}
const Crono={ timer:null, pausado:false, reg:null, total:0, vez:0,
  async iniciar(caderno,assunto,mostrar){
    await this.parar(); const vez=this.vez; this.pausado=false;
    const chave=caderno.startsWith('uma-')?'avulsas':caderno, id=`${hoje()}|${assunto}|${chave}`;
    this.total=(await todos('tempos')).filter(t=>chave.startsWith('a-')?t.assunto===chave.slice(2):t.caderno===chave).reduce((s,t)=>s+t.seg,0);
    this.reg=await pegar('tempos',id)||{id,data:hoje(),assunto,caderno:chave,seg:0};
    if(vez!==this.vez) return;
    mostrar(this.total);
    this.timer=setInterval(()=>{ if(this.pausado||document.hidden) return; this.reg.seg++; this.total++; mostrar(this.total); if(this.reg.seg%5===0) this.salvar(); },1000);
  },
  salvar(){ return this.reg?.seg ? gravar('tempos',{...this.reg}) : null; },
  async parar(){ this.vez++; clearInterval(this.timer); this.timer=null; await this.salvar(); this.reg=null; }
};
document.addEventListener('visibilitychange',()=>{ if(document.hidden) Crono.salvar(); });

/* ----- Markdown simples para os resumos ----- */
function md(texto){
  const fmt=s=>esc(s).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/\*(.+?)\*/g,'<i>$1</i>').replace(/`(.+?)`/g,'<code>$1</code>');
  let h='', aberta='';
  const fechar=()=>{ if(aberta) h+=`</${aberta}>`; aberta=''; };
  const abrir=t=>{ if(aberta!==t){ fechar(); h+=`<${t}>`; aberta=t; } };
  for(const l of texto.split('\n')){
    let m;
    if(/^\s*\|.*\|\s*$/.test(l)){ if(/^[\s|:-]+$/.test(l)) continue; abrir('table'); h+='<tr>'+l.trim().slice(1,-1).split('|').map(c=>`<td>${fmt(c.trim())}</td>`).join('')+'</tr>'; }
    else if(m=l.match(/^\s*(\d+)[.)]\s+(.*)/)){ abrir('ol'); h+=`<li value="${m[1]}">${fmt(m[2])}</li>`; }
    else if(m=l.match(/^\s*[-*•]\s+(.*)/)){ abrir('ul'); h+=`<li>${fmt(m[1])}</li>`; }
    else { fechar(); if(m=l.match(/^#+\s*(.*)/)) h+=`<h3>${fmt(m[1])}</h3>`; else if(l.trim()) h+=`<p>${fmt(l)}</p>`; }
  }
  fechar(); return h;
}
/* Resumo que remete a outro: "Mesmo resumo da …", "ver [id]" ou texto idêntico */
const corpoDe = r => norm(r.texto.replace(/^\s*\*\*.*\*\*\s*$/m,''));
let IGUAIS={de:null,m:null};
function primeiroIgual(r){
  if(IGUAIS.de!==D.r.size){ IGUAIS={de:D.r.size,m:new Map()}; for(const o of D.r.values()){ const k=corpoDe(o); if(k.length>40&&!IGUAIS.m.has(k)) IGUAIS.m.set(k,o.qid); } }
  const id=IGUAIS.m.get(corpoDe(r)); return id&&id!==r.qid&&D.r.has(id)?id:null;
}
function remissao(r){
  const m=r.texto.match(/mesmo\s+resumo\s+d[aeo]s?\s+quest[ãa]o\s+(\d+)/i);
  if(m && D.r.has(r.refs?.[+m[1]])) return r.refs[+m[1]];
  const re=/(?:mesmo\s+resumo\s+d[aeo]s?|\bver)\s*:?\s*(?:a\s+)?(?:quest[ãa]o\s*)?\[\s*([\w-]{2,})\s*\]/gi;
  for(const x of r.texto.matchAll(re)) if(x[1]!==r.qid && D.r.has(x[1])) return x[1];
  return primeiroIgual(r);
}
/* Texto do resumo, com toque nas citações a outras questões */
function corpoResumo(r){
  const box=el(`<div>${md(r.texto).replace(/(quest[ãa]o\s+)(\d+)|\[([A-Za-z0-9][\w-]{2,})\]|\b(Q\d{5,})\b/gi,(tudo,pre,n,id,cod)=>{
    const alvo=n?r.refs?.[+n]:(id||cod); return alvo&&D.r.has(alvo)&&alvo!==r.qid?`<a href="#" data-ref="${esc(alvo)}">${tudo}</a>`:tudo; })}</div>`);
  box.querySelectorAll('[data-ref]').forEach(a=>a.onclick=e=>{ e.preventDefault(); abrirResumo(a.dataset.ref); });
  return box;
}
function abrirResumo(id){
  const d=janela(`<h3>Resumo da questão ${esc(id)}</h3><div data-c></div>${D.q.has(id)?'<div class="linha"><button data-i>Abrir a questão</button></div>':''}`);
  d.querySelector('[data-c]').append(corpoResumo(D.r.get(id)));
  const b=d.querySelector('[data-i]'); if(b) b.onclick=()=>{ d.close(); location.hash=`#/q/uma-${encodeURIComponent(id)}/0`; };
}
function blocoResumo(q){
  const r=D.r.get(q.id);
  const caixa=el('<div class="cartao resumo"></div>');
  if(!r){ caixa.innerHTML='<p class="suave">Esta questão ainda não tem resumo.</p>'; return caixa; }
  if(r.gabarito!==gab(q)){
    const av=el(`<div class="alerta">⚠️ O resumo indica gabarito ${esc(rotulo(q,r.gabarito))}, mas a questão está com ${esc(rotulo(q,gab(q)))}. ${q.alternativas[r.gabarito]?`<button>Usar ${esc(rotulo(q,r.gabarito))} (do resumo)</button>`:''}</div>`);
    const b=av.querySelector('button');
    if(b) b.onclick=async()=>{ await marcar(q.id,{gab:r.gabarito===q.gabarito?null:{letra:r.gabarito,motivo:'do resumo',data:Date.now()}}); avisar('Gabarito atualizado.'); rotear(); };
    caixa.append(av);
  }
  const areaR=el('<div class="areaCaneta"></div>'); areaR.append(corpoResumo(r)); caixa.append(areaR);
  const acoes=el('<div class="linha"><button data-fc>🃏 Flashcard do resumo</button></div>');
  acoes.prepend(botaoFav('r:'+q.id));
  acoes.querySelector('[data-fc]').onclick=()=>editarCartao({assunto:q.assunto,qid:q.id,frente:q.enunciado,verso:r.texto});
  caixa.append(acoes);
  const ref=remissao(r);
  if(ref){
    const av=el('<div class="alerta">Este assunto foi resumido em outra questão <div class="linha"><button data-b>💬 Ver o resumo</button><button data-i>Ir para a questão</button></div></div>');
    av.querySelector('[data-b]').onclick=()=>abrirResumo(ref);
    av.querySelector('[data-i]').onclick=()=> D.q.has(ref) ? location.hash=`#/q/uma-${encodeURIComponent(ref)}/0` : avisar('Essa questão ainda não foi importada.');
    caixa.append(av);
  }
  return caixa;
}

/* ----- Tela da questão ----- */
let sessao={id:null,ids:[]};
async function telaQuestao(cid,idx){
  if(sessao.id!==cid || cid.startsWith('uma-')) sessao={id:cid,ids:idsDoCaderno(cid)};
  sessao.ids=sessao.ids.filter(i=>D.q.has(i));
  const q=D.q.get(sessao.ids[idx]);
  if(!q){ tela().innerHTML='<p class="cartao">Não há questões aqui.</p>'; return; }
  const avulsa=cid.startsWith('uma-'), m=D.m.get(q.id)||{}, ant=D.ultima.get(q.id);
  if(!avulsa){ await gravar('config',{chave:'pos:'+cid,valor:q.id}); await gravar('config',{chave:'ultimo',valor:{caderno:cid,qid:q.id}}); }
  const cab=[q.banca,q.ano,q.orgao,q.cargo,nomeAssunto(q.assunto),`questão ${idx+1}/${sessao.ids.length}`].filter(Boolean).map(esc).join(' · ');
  tela().innerHTML=`
    ${avulsa?'<button id="retorno">↩ Voltar para onde eu estava</button>':''}
    <p class="suave">${cab} <small>· ${esc(q.id)}${(q.codigos||[]).filter(c=>c!==q.id).length?' (também '+q.codigos.filter(c=>c!==q.id).map(esc).join(', ')+')':''}</small></p>
    <div class="linha"><span>⏱ <b id="tempo">0s</b></span><button id="pausa">⏸ Pausar</button>
      <button id="estrela"></button><button id="card">🃏 Criar flashcard</button><button id="trocar">🔁 Alterar gabarito</button><button id="excluir" class="perigo">🗑 Excluir questão</button></div>
    ${q.desatualizada?'<div class="alerta">⚠️ Questão desatualizada.</div>':''}
    ${q.alerta?`<div class="alerta">⚠️ ${esc(q.alerta)}</div>`:''}
    ${m.gab?`<div class="alerta">Gabarito alterado por você (original: ${esc(rotulo(q,q.gabarito))}).${m.gab.motivo?' Motivo: '+esc(m.gab.motivo):''}</div>`:''}
    ${ant?`<p class="suave">Última resposta: ${acertou(ant)?'✅ certa':'❌ errada'}${ant.chute?' (chute)':''}.</p>`:''}
    <div class="areaCaneta" id="area"><div class="cartao enunciado">${esc(q.enunciado)}</div><div id="alts"></div></div>
    <label class="op"><input type="checkbox" id="chutei"> Chutei</label>
    <div class="linha"><button class="pri" id="responder" disabled>Responder</button></div>
    <div id="resultado"></div>
    <details><summary>📝 Rascunho (não é salvo)</summary><textarea></textarea></details>
    <div class="linha"><button id="ante">◀ Anterior</button><button id="prox">Próxima ▶</button></div>`;
  const $=s=>tela().querySelector(s);
  const modoCan=(await pegar('config','caneta'))?.valor;   // modo da caneta (vale também para os resumos)
  let escolha=null, resposta=null;
  for(const [l,t] of Object.entries(q.alternativas)){
    const linha=el(`<div class="alt"><button class="tesoura" aria-label="Eliminar alternativa ${l}" ${ehCE(q)?'hidden':''}>✂️</button><button class="opc" data-l="${l}">${ehCE(q)?'':`<b>${l})</b> `}${esc(t)}</button></div>`);
    linha.querySelector('.tesoura').onclick=()=>linha.classList.toggle('cortada');
    linha.querySelector('.opc').onclick=()=>{ if(resposta) return; escolha=l; tela().querySelectorAll('.opc').forEach(o=>o.classList.toggle('marcada',o.dataset.l===l)); $('#responder').disabled=false; };
    $('#alts').append(linha);
  }
  const pintarEstrela=()=>$('#estrela').textContent=D.m.get(q.id)?.estrela?'★ Revisar depois':'☆ Revisar depois';
  pintarEstrela(); $('#estrela').onclick=async()=>{ await marcar(q.id,{estrela:!D.m.get(q.id)?.estrela}); pintarEstrela(); };
  $('#card').after(botaoFav('q:'+q.id));
  const mostrarResposta=()=>{
    CanetaResumo.sair();   // guarda o desenho do resumo anterior antes de trocar
    const chute=resposta.chute; escolha=resposta.letra;
    $('#responder').disabled=true;
    const certo=acertou(resposta), res=$('#resultado'); res.innerHTML='';
    tela().querySelectorAll('.opc').forEach(o=>{ o.classList.remove('certo','errado'); o.classList.toggle('marcada',o.dataset.l===escolha); if(o.dataset.l===gab(q)) o.classList.add('certo'); else if(o.dataset.l===escolha) o.classList.add('errado'); });
    res.append(el(`<div class="cartao ${certo?'certo':'errado'}"><b>${certo?'✅ Certo!':'❌ Errado.'}</b> Gabarito: ${rotulo(q,gab(q))}${chute?' · marcada para revisar':''}${resposta.editada?' · corrigida':''}</div>`));
    const fix=el('<div class="linha"><button data-fix>✏️ Marquei sem querer? Corrigir minha resposta</button></div>');
    fix.querySelector('button').onclick=()=>janelaResposta(resposta,mostrarResposta);
    res.append(fix);
    if(!certo){
      const mot=el('<div class="linha"><span>Motivo:</span></div>');
      ['não sabia','confundi','desatenção','chute'].forEach(t=>{ const b=el(`<button class="${resposta.motivo===t?'pri':''}">${t}</button>`); b.onclick=async()=>{ resposta.motivo=t; await gravar('respostas',resposta); mot.querySelectorAll('button').forEach(x=>x.classList.toggle('pri',x===b)); }; mot.append(b); });
      res.append(mot);
    }
    res.append(blocoResumo(q));
    const areaRes=res.querySelector('.resumo .areaCaneta');
    if(areaRes) CanetaResumo.iniciar(areaRes,modoCan,'r:'+q.id);
  };
  $('#responder').onclick=async()=>{
    $('#responder').disabled=true;
    const chute=$('#chutei').checked;
    resposta={qid:q.id,letra:escolha,chute,data:Date.now(),caderno:cid};
    resposta.n=await gravar('respostas',resposta); D.a.push(resposta); D.ultima.set(q.id,resposta);
    await marcar(q.id,{chute});
    const feitas=await verificarContagens(); if(feitas.length) avisar(feitas.join(' '));
    mostrarResposta();
  };
  if(deHoje(ant)){
    resposta=ant; $('#chutei').checked=!!ant.chute;
    $('#responder').hidden=true;
    $('#resultado').before(el('<div class="alerta">Você já respondeu esta questão hoje. Ela volta a ficar disponível amanhã.</div>'));
    mostrarResposta();
  }
  $('#chutei').onchange=async e=>{ if(resposta){ resposta.chute=e.target.checked; await gravar('respostas',resposta); await marcar(q.id,{chute:resposta.chute}); } };
  const ir=i=>location.replace(`#/q/${encodeURIComponent(cid)}/${i}`);
  $('#ante').disabled=idx<=0; $('#prox').disabled=idx>=sessao.ids.length-1;
  $('#ante').onclick=()=>ir(idx-1); $('#prox').onclick=()=>ir(idx+1);
  if(avulsa) $('#retorno').onclick=()=>history.back();
  $('#card').onclick=()=>{
    const r=D.r.get(q.id);
    const d=janela(`<h3>Novo flashcard</h3><label>Frente<textarea data-f>${esc(q.enunciado)}</textarea></label><label>Verso<textarea data-v>${esc(q.alternativas[gab(q)]+(r?'\n\n'+r.texto:''))}</textarea></label><button class="pri" data-s>Salvar cartão</button>`);
    d.querySelector('[data-s]').onclick=async()=>{ await gravar('flashcards',{assunto:q.assunto,qid:q.id,frente:d.querySelector('[data-f]').value,verso:d.querySelector('[data-v]').value,criado:Date.now()}); d.close(); avisar('Cartão salvo.'); };
  };
  $('#excluir').onclick=async()=>{
    if(!confirm('Excluir esta questão do app? Ela sai dos cadernos, junto com as respostas, o resumo, as marcas e os flashcards dela. Não volta ao importar os mesmos arquivos.')) return;
    const ops=[['questoes',q.id,true],['marcas',q.id,true],['resumos',q.id,true]];
    for(const x of D.a) if(x.qid===q.id) ops.push(['respostas',x.n,true]);
    for(const f of D.f) if(f.qid===q.id) ops.push(['flashcards',f.n,true]);
    for(const c of D.c.values()) if(c.itens.some(x=>x.qid===q.id)){ c.itens=c.itens.filter(x=>x.qid!==q.id); ops.push(['cadernos',c]); }
    if(D.fav.has('q:'+q.id)) ops.push(['favoritos','q:'+q.id,true]);
    const excl=(await pegar('config','excluidas'))?.valor||[];
    ops.push(['config',{chave:'excluidas',valor:[...new Set([...excl,...(q.codigos||[])])]}]);
    await transacao(ops);
    avisar('Questão excluída.'); location.hash='#/cadernos';
  };
  $('#trocar').onclick=()=>{
    const d=janela(`<h3>Alterar gabarito</h3><p>Original: <b>${esc(q.gabarito)}</b></p>
      <label>Novo gabarito <select data-g>${Object.keys(q.alternativas).map(l=>`<option value="${l}" ${l===gab(q)?'selected':''}>${rotulo(q,l)}</option>`).join('')}</select></label>
      <label>Motivo (opcional)<input type="text" data-mo placeholder="ex.: lei desatualizada" value="${esc(m.gab?.motivo||'')}"></label>
      <div class="linha"><button class="pri" data-s>Salvar</button>${m.gab?'<button data-u>Desfazer alteração</button>':''}</div>`);
    const aplicar=async g=>{ await marcar(q.id,{gab:g}); d.close(); avisar('Acertos e erros recalculados.'); rotear(); };
    d.querySelector('[data-s]').onclick=()=>{ const l=d.querySelector('[data-g]').value; aplicar(l===q.gabarito?null:{letra:l,motivo:d.querySelector('[data-mo]').value.trim(),data:Date.now()}); };
    const u=d.querySelector('[data-u]'); if(u) u.onclick=()=>aplicar(null);
  };
  await Crono.iniciar(cid,q.assunto,s=>{ const t=document.getElementById('tempo'); if(t) t.textContent=formatarTempo(s); });
  $('#pausa').onclick=()=>{ Crono.pausado=!Crono.pausado; Crono.salvar(); $('#pausa').textContent=Crono.pausado?'▶ Continuar':'⏸ Pausar'; };
  Caneta.iniciar($('#area'),(await pegar('config','caneta'))?.valor,q.id);
}
