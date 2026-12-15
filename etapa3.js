/* ===== Etapa 3: flashcards, simulados, lei seca, busca e favoritos ===== */
const porMateria = fn => MATERIAS.map(([m,,l])=>{ const h=l.map(([c,n])=>fn(c,n)).filter(Boolean).join(''); return h?`<h2>${m}</h2>${h}`:''; }).join('');
const temQuestao = a => [...D.q.values()].some(q=>q.assunto===a);

/* ----- Favoritos ----- */
const ehFav = id => D.fav.has(id);
async function alternarFav(id){
  if(D.fav.has(id)){ D.fav.delete(id); await apagar('favoritos',id); }
  else{ const f={id,criado:Date.now()}; D.fav.set(id,f); await gravar('favoritos',f); }
}
function botaoFav(id){
  const b=el('<button></button>'), pintar=()=>b.textContent=ehFav(id)?'♥ Favorito':'♡ Favoritar';
  pintar(); b.onclick=async()=>{ await alternarFav(id); pintar(); }; return b;
}

/* ----- Flashcards ----- */
const vence = c => c.prox||hoje();                      // cartão novo é para hoje
const paraHoje = l => l.filter(c=>vence(c)<=hoje());
const chaveCartao = c => [c.assunto,norm(c.frente),norm(c.verso)].join('|');
function codigoAssunto(t){
  const x=norm(t); if(!x) return null;
  return Object.keys(ASSUNTOS).find(c=>norm(c)===x) || Object.keys(ASSUNTOS).find(c=>norm(ASSUNTOS[c].nome)===x) || null;
}
function lerCartoes(texto){
  const cartoes=[], erros=[]; let assunto=null, rotuloAssunto='', c=null, campo=null;
  const fechar=()=>{ if(c){ const f=c.frente.trim(), v=c.verso.trim();
    if(!c.assunto) erros.push(`"${f.slice(0,40)}": assunto ${rotuloAssunto?'desconhecido ('+rotuloAssunto+')':'não informado'}`);
    else if(!f||!v) erros.push(`"${(f||v).slice(0,40)}": falta ${f?'o verso (V:)':'a frente (F:)'}`);
    else cartoes.push({assunto:c.assunto,frente:f,verso:v}); } c=null; campo=null; };
  for(const linha of texto.replace(/\r/g,'').split('\n')){
    let m;
    if(m=linha.match(/^\s*[#*]*\s*ASSUNTO\s*:\s*(.+?)\**\s*$/i)){ fechar(); rotuloAssunto=m[1].trim(); assunto=codigoAssunto(rotuloAssunto); }
    else if(/^\s*-{3,}\s*$/.test(linha)) fechar();
    else if(m=linha.match(/^\s*\**F\**\s*:\**\s*(.*)$/)){ fechar(); c={assunto,frente:m[1],verso:''}; campo='frente'; }
    else if((m=linha.match(/^\s*\**V\**\s*:\**\s*(.*)$/))&&c){ campo='verso'; c.verso=m[1]; }
    else if(c&&campo) c[campo]+='\n'+linha;
  }
  fechar(); return {cartoes,erros};
}
async function importarFlashcards(textos){
  const tem=new Set((await todos('flashcards')).map(chaveCartao)), rel={novos:0,repetidos:0,erros:[]}, ops=[];
  for(const [origem,t] of textos){
    const {cartoes,erros}=lerCartoes(t);
    rel.erros.push(...erros.map(e=>`${origem}: ${e}`));
    if(!cartoes.length&&!erros.length) rel.erros.push(`${origem}: nenhum cartão (use ASSUNTO:, F: e V:)`);
    for(const c of cartoes){ const k=chaveCartao(c); if(tem.has(k)){ rel.repetidos++; continue; } tem.add(k); ops.push(['flashcards',{...c,criado:Date.now()}]); rel.novos++; }
  }
  await transacao(ops); return rel;
}
function editarCartao(c,depois){
  const d=janela(`<h3>${c.n?'Editar cartão':'Novo cartão'}</h3><label>Assunto<br><select data-a style="max-width:100%">${opAssuntos(c.assunto)}</select></label>
    <label>Frente<textarea data-f>${esc(c.frente||'')}</textarea></label><label>Verso<textarea data-v>${esc(c.verso||'')}</textarea></label><button class="pri" data-s>Salvar cartão</button>`);
  d.querySelector('[data-s]').onclick=async()=>{
    const n={...c,assunto:d.querySelector('[data-a]').value,frente:d.querySelector('[data-f]').value.trim(),verso:d.querySelector('[data-v]').value.trim()};
    if(!n.frente||!n.verso) return avisar('Preencha frente e verso.');
    if(D.f.some(x=>x.n!==n.n&&chaveCartao(x)===chaveCartao(n))) return avisar('Esse cartão já existe.');
    n.criado||=Date.now(); await gravar('flashcards',n); d.close(); avisar('Cartão salvo.'); await carregar(); depois?.();
  };
}
function telaFlashcards(){
  const devidos=paraHoje(D.f), atras=D.f.filter(c=>c.prox&&c.prox<hoje());
  tela().innerHTML=`<div class="cartao"><b>${D.f.length} cartões</b><div>Para hoje: ${devidos.length} (${atras.length} atrasados)</div>
      <div class="linha">${devidos.length?'<a class="btn pri" href="#/estudar/hoje">▶ Estudar os de hoje</a>':''}<button id="novo">➕ Novo</button>
      <a class="btn" href="#/importar/flashcards">📥 Importar em lote</a><a class="btn" href="#/exportarf">📤 Exportar assunto</a></div></div>`+
    porMateria((c,n)=>{ const l=D.f.filter(x=>x.assunto===c); return l.length?link('#/baralho/'+c,esc(n),`${l.length} cartões · ${paraHoje(l).length} para hoje`):''; });
  document.getElementById('novo').onclick=()=>editarCartao({assunto:'LP'},telaFlashcards);
}
function telaBaralho(a){
  const l=D.f.filter(x=>x.assunto===a);
  tela().innerHTML=`<div class="cartao"><b>${esc(nomeAssunto(a))}</b><div class="suave">${l.length} cartões · ${paraHoje(l).length} para hoje</div>
    <div class="linha">${paraHoje(l).length?`<a class="btn pri" href="#/estudar/${a}">▶ Estudar os de hoje</a>`:''}${l.length?`<a class="btn" href="#/estudar/${a}-todos">Estudar todos</a>`:''}<button id="novo">➕ Novo</button></div></div><div id="l"></div>`;
  document.getElementById('novo').onclick=()=>editarCartao({assunto:a},()=>telaBaralho(a));
  for(const c of l){
    const x=el(`<div class="cartao"><b class="enunciado">${esc(c.frente)}</b><div class="suave enunciado">${esc(c.verso)}</div><div class="suave">próxima: ${br(vence(c))}</div><div class="linha"><button data-e>Editar</button><button class="perigo" data-x>Apagar</button></div></div>`);
    x.querySelector('.linha').append(botaoFav('f:'+c.n));
    x.querySelector('[data-e]').onclick=()=>editarCartao(c,()=>telaBaralho(a));
    x.querySelector('[data-x]').onclick=async()=>{ if(!confirm('Apagar este cartão?')) return; await apagar('flashcards',c.n); await carregar(); telaBaralho(a); };
    document.getElementById('l').append(x);
  }
}
async function telaEstudar(qual){
  const [a,todosOs]=qual.split('-');
  let fila=D.f.filter(c=>a==='hoje'||c.assunto===a);
  if(!todosOs) fila=paraHoje(fila);
  fila=fila.sort(()=>Math.random()-.5);
  let vistos=0;
  const mostrar=async()=>{
    const c=fila[0];
    if(!c){ await Crono.parar(); tela().innerHTML=`<div class="cartao"><b>Fim.</b> ${vistos} respostas nesta rodada.</div><a class="btn pri" href="#/flashcards">Voltar aos baralhos</a>`; return; }
    tela().innerHTML=`<p class="suave">${esc(nomeAssunto(c.assunto))} · faltam ${fila.length}</p><div class="cartao frente enunciado">${esc(c.frente)}</div>
      <div id="v"></div><div class="linha" id="b"><button class="pri" id="virar">🔄 Virar</button></div>`;
    if(ASSUNTOS[c.assunto]) Crono.iniciar('cards',c.assunto,()=>{});
    document.getElementById('virar').onclick=()=>{
      document.getElementById('v').innerHTML=`<div class="cartao frente resumo">${md(c.verso)}</div>`;
      const b=document.getElementById('b'); b.innerHTML='<button class="errado" data-r="0">Errei</button><button data-r="1">Difícil</button><button class="certo" data-r="2">Fácil</button>';
      b.querySelectorAll('button').forEach(x=>x.onclick=async()=>{
        b.querySelectorAll('button').forEach(y=>y.disabled=true);
        const r=+x.dataset.r, i=c.intervalo||0;
        c.intervalo= r===0?0 : r===1?Math.min(30,Math.max(1,Math.round(i*1.2))) : Math.min(30,Math.max(3,Math.round(i*2.5)));
        c.prox=somarDias(hoje(),c.intervalo); await gravar('flashcards',c); vistos++;
        fila.shift(); if(r===0) fila.push(c); await mostrar();
      });
    };
  };
  await mostrar();
}
function telaExportarCartoes(){
  tela().innerHTML=`<p>Gera um arquivo por assunto marcado, com as questões e os resumos, para você enviar ao Claude e pedir os flashcards.</p>
    <form id="f">${listaAssuntos()}<div class="linha"><button class="pri">Exportar</button></div></form>`;
  document.getElementById('f').onsubmit=async e=>{
    e.preventDefault(); let n=0;
    for(const a of new FormData(e.target).getAll('as')){
      const ids=idsDoAssunto(a); if(!ids.length) continue;
      const o=JSON.parse(paraResumir(nomeAssunto(a),ids));
      delete o.instrucoes; delete o.cabecalho_esperado;
      o.questoes.forEach(q=>{ const r=D.r.get(q.id); if(r) q.resumo=r.texto; });
      o.pedido=`Crie flashcards sobre este assunto e devolva só neste formato:\nASSUNTO: ${a}\nF: pergunta\nV: resposta\n---`;
      baixarArquivo('flashcards - '+nomeAssunto(a),JSON.stringify(o,null,1)); n++;
      await new Promise(r=>setTimeout(r,500));
    }
    avisar(n?`${n} arquivo(s) baixado(s).`:'Nada para exportar.');
  };
}

/* ----- Simulados ----- */
const GRUPOS_SIM=[['Língua Portuguesa',6,['Língua Portuguesa']],['Raciocínio Lógico-Matemático',6,['Raciocínio Lógico-Matemático']],
  ['Noções de Administração Pública',6,['Noções de Administração Pública']],['Legislação Ambiental Aplicada',6,['Legislação Ambiental Aplicada']],
  ['Demais específicas',36,MATERIAS.slice(4).map(m=>m[0])]];
function sortear(){
  const ids=[], faltas=[];
  for(const [nome,qt,materias] of GRUPOS_SIM){
    const baldes=new Map();
    for(const q of D.q.values()){ if(q.desatualizada||q.assunto==='SAX'||!materias.includes(ASSUNTOS[q.assunto]?.materia)) continue;
      if(!baldes.has(q.assunto)) baldes.set(q.assunto,{n:0,l:[]});
      baldes.get(q.assunto).l.push({id:q.id,k:[D.ultima.has(q.id)?1:0,postoBanca(q.banca),Math.random()]}); }
    const cmp=(a,b)=>a.k[0]-b.k[0]||a.k[1]-b.k[1]||a.k[2]-b.k[2];
    baldes.forEach(b=>b.l.sort(cmp));
    let n=0;
    for(;n<qt;n++){   // primeiro o assunto menos usado; no empate, a questão de maior prioridade
      const v=[...baldes.values()].filter(b=>b.l.length).sort((a,b)=>a.n-b.n||cmp(a.l[0],b.l[0]))[0];
      if(!v) break; ids.push(v.l.shift().id); v.n++; }
    if(n<qt) faltas.push(`${nome}: ${n} de ${qt}`);
  }
  return {ids,faltas};
}
async function telaSimulado(){
  const s=(await pegar('config','simulado'))?.valor;
  if(s) return rodarSimulado(s);
  const hist=(await pegar('config','simulados'))?.valor||[];
  tela().innerHTML=`<div class="cartao"><p>60 questões: 6 de Português, 6 de Raciocínio Lógico, 6 de Administração Pública, 6 de Legislação Ambiental e 36 das demais específicas. As não resolvidas entram primeiro.</p>
    <div class="linha"><label>Duração (minutos) <input type="number" id="dur" value="240" min="10" style="width:110px"></label><button class="pri" id="ini" ${D.q.size?'':'disabled'}>▶ Começar</button></div></div>`+
    (hist.length?'<h2>Anteriores</h2>'+hist.map((h,i)=>link('#/resultado/'+i,br(h.data)+' · '+h.acertos+' de '+h.ids.length,dur(h.seg))).reverse().join(''):'');
  document.getElementById('ini').onclick=async()=>{
    const {ids,faltas}=sortear(), min=Math.max(10,+document.getElementById('dur').value||240);
    if(!ids.length) return avisar('Importe questões primeiro.');
    if(faltas.length&&!confirm('Faltam questões para completar: '+faltas.join('; ')+'. Começar assim mesmo?')) return;
    const n={ids,resp:{},pos:0,ini:Date.now(),fim:Date.now()+min*60000};
    await gravar('config',{chave:'simulado',valor:n}); rodarSimulado(n);
  };
}
function rodarSimulado(s){
  s.ids=s.ids.filter(i=>D.q.has(i));
  const salvar=()=>gravar('config',{chave:'simulado',valor:s});
  let acabou=false;
  const finalizar=async()=>{
    if(acabou) return; acabou=true; clearInterval(relogio);
    const data=hoje(), seg=Math.round((Math.min(Date.now(),s.fim)-s.ini)/1000), ops=[];
    let acertos=0;
    for(const id of s.ids){ const q=D.q.get(id), letra=s.resp[id]; if(!letra) continue; if(letra===gab(q)) acertos++;
      ops.push(['respostas',{qid:id,letra,chute:false,data:Date.now(),caderno:'simulado'}]); }
    // o tempo do simulado é repartido entre os assuntos das questões
    const por={}; s.ids.forEach(id=>{ const a=D.q.get(id).assunto; por[a]=(por[a]||0)+1; });
    for(const [a,n] of Object.entries(por)){ const id=`${data}|${a}|simulado`, t=D.tempos.find(x=>x.id===id)||{id,data,assunto:a,caderno:'simulado',seg:0};
      t.seg+=Math.round(seg*n/s.ids.length); ops.push(['tempos',t]); }
    const hist=(await pegar('config','simulados'))?.valor||[];
    hist.push({data,seg,ids:s.ids,resp:s.resp,acertos});
    ops.push(['config',{chave:'simulados',valor:hist}],['config','simulado',true]);
    await transacao(ops); location.hash='#/resultado/'+(hist.length-1);
  };
  const desenhar=()=>{
    const id=s.ids[s.pos], q=D.q.get(id);
    tela().innerHTML=`<div class="linha entre"><b>⏱ <span id="rest"></span></b><span class="suave">${Object.keys(s.resp).length} de ${s.ids.length} respondidas</span><button class="perigo" id="fim">Finalizar</button></div>
      <p class="suave">Questão ${s.pos+1} · ${esc(q.banca)} ${q.ano||''} · ${esc(ASSUNTOS[q.assunto].materia)}</p>
      <div class="cartao enunciado">${esc(q.enunciado)}</div><div id="alts"></div>
      <div class="linha entre"><button id="ante" ${s.pos?'':'disabled'}>◀ Anterior</button><button id="prox" ${s.pos<s.ids.length-1?'':'disabled'}>Próxima ▶</button></div>
      <div class="mapaq">${s.ids.map((x,i)=>`<button data-i="${i}" class="${s.resp[x]?'feita':''} ${i===s.pos?'atual':''}">${i+1}</button>`).join('')}</div>`;
    const $=x=>tela().querySelector(x);
    for(const [l,t] of Object.entries(q.alternativas)){
      const linha=el(`<div class="alt"><button class="tesoura" ${ehCE(q)?'hidden':''}>✂️</button><button class="opc ${s.resp[id]===l?'marcada':''}">${ehCE(q)?'':`<b>${l})</b> `}${esc(t)}</button></div>`);
      linha.querySelector('.tesoura').onclick=()=>linha.classList.toggle('cortada');
      linha.querySelector('.opc').onclick=async()=>{ if(s.resp[id]===l) delete s.resp[id]; else s.resp[id]=l; await salvar(); desenhar(); };
      $('#alts').append(linha);
    }
    const ir=async i=>{ s.pos=i; await salvar(); desenhar(); scrollTo(0,0); };
    $('#ante').onclick=()=>ir(s.pos-1); $('#prox').onclick=()=>ir(s.pos+1);
    tela().querySelectorAll('[data-i]').forEach(b=>b.onclick=()=>ir(+b.dataset.i));
    $('#fim').onclick=()=>{ if(confirm(`Finalizar o simulado? ${s.ids.length-Object.keys(s.resp).length} sem resposta.`)) finalizar(); };
    tique();
  };
  const tique=()=>{ const r=Math.max(0,Math.round((s.fim-Date.now())/1000)), e=document.getElementById('rest'); if(e) e.textContent=formatarTempo(r); if(!r){ avisar('Tempo esgotado.'); finalizar(); } };
  clearInterval(relogio); relogio=setInterval(tique,1000); desenhar();
}
async function telaResultado(i){
  const h=((await pegar('config','simulados'))?.valor||[])[+i];
  if(!h){ tela().innerHTML='<p class="cartao">Simulado não encontrado.</p>'; return; }
  const ids=h.ids.filter(x=>D.q.has(x)), certa=x=>h.resp[x]===gab(D.q.get(x));
  const conta=f=>{ const l=ids.filter(f); return [l.filter(certa).length,l.length]; };
  const linha=(n,[a,t])=>`<div class="linha entre"><span>${esc(n)}</span><b>${a} de ${t}</b></div>`;
  const bloco=(n,b)=>{ const [a,t]=conta(x=>ASSUNTOS[D.q.get(x).assunto]?.bloco===b); return `<div class="alerta ${a*2>=t?'certo':'errado'}">${n}: ${a} de ${t} — ${a*2>=t?'✅ acima':'⚠️ abaixo'} do corte (mínimo ${Math.ceil(t/2)})</div>`; };
  tela().innerHTML=`<div class="cartao"><b>Simulado de ${br(h.data)}</b><div class="suave">${dur(h.seg)}</div>${bloco('Gerais','G')}${bloco('Específicos','E')}
    ${MATERIAS.map(([m])=>[m,conta(x=>ASSUNTOS[D.q.get(x).assunto]?.materia===m)]).filter(x=>x[1][1]).map(x=>linha(...x)).join('')}</div><h2>Gabarito</h2><div id="l"></div>`;
  ids.forEach((id,n)=>{
    const q=D.q.get(id), r=h.resp[id];
    const d=el(`<details class="cartao"><summary>${n+1}. ${certa(id)?'✅':r?'❌':'⬜'} ${esc(nomeAssunto(q.assunto))} · gabarito ${esc(rotulo(q,gab(q)))}${r?' · você: '+esc(rotulo(q,r)):' · em branco'}</summary></details>`);
    d.ontoggle=()=>{ if(!d.open||d.dataset.ok) return; d.dataset.ok=1;
      d.append(el(`<div><p class="enunciado">${esc(q.enunciado)}</p>${Object.entries(q.alternativas).map(([l,t])=>`<p class="enunciado ${l===gab(q)?'certo':l===r?'errado':''}">${ehCE(q)?'':l+') '}${esc(t)}</p>`).join('')}</div>`), blocoResumo(q)); };
    document.getElementById('l').append(d);
  });
}

/* ----- Lei seca (links conferidos em 14/12/2026) ----- */
const PL='https://www.planalto.gov.br/ccivil_03/', ALESC='https://leis.alesc.sc.gov.br/ato-normativo/';
const LEIS=[
  ['cf','Constituição Federal de 1988',PL+'constituicao/constituicaocompilado.htm',['ADM1','ADM2','LA1']],
  ['lc140','Lei Complementar 140/2011',PL+'leis/lcp/lcp140.htm',['LA1']],
  ['l6938','Lei 6.938/1981 – Política Nacional do Meio Ambiente',PL+'leis/l6938compilada.htm',['LA2']],
  ['l15190','Lei 15.190/2025 – Lei Geral do Licenciamento Ambiental',PL+'_ato2023-2026/2025/lei/l15190.htm',['LA3']],
  ['l9605','Lei 9.605/1998 – Crimes ambientais',PL+'leis/l9605.htm',['LA4']],
  ['d6514','Decreto 6.514/2008 – Infrações ambientais',PL+'_ato2007-2010/2008/decreto/d6514compilado.htm',['LA4']],
  ['l12651','Lei 12.651/2012 – Código Florestal',PL+'_ato2011-2014/2012/lei/l12651compilado.htm',['LA5']],
  ['l9985','Lei 9.985/2000 – SNUC',PL+'leis/l9985.htm',['LA6']],
  ['l11428','Lei 11.428/2006 – Mata Atlântica',PL+'_ato2004-2006/2006/lei/l11428.htm',['LA7']],
  ['d6660','Decreto 6.660/2008 – Mata Atlântica',PL+'_ato2007-2010/2008/decreto/d6660.htm',['LA7']],
  ['l12305','Lei 12.305/2010 – Resíduos Sólidos',PL+'_ato2007-2010/2010/lei/l12305.htm',['LA8']],
  ['l9433','Lei 9.433/1997 – Recursos Hídricos',PL+'leis/l9433.htm',['LA9']],
  ['sc9748','Lei SC 9.748/1994 – Recursos Hídricos',ALESC+'11221',['LA9']],
  ['sc14675','Lei SC 14.675/2009 – Código Estadual do Meio Ambiente',ALESC+'16618',['LA10'],'Na página, escolha a versão "Compilada".'],
  ['sc17354','Lei SC 17.354/2017 – Criação do IMA',ALESC+'19985',['LA11']],
  ['l9784','Lei 9.784/1999 – Processo administrativo',PL+'leis/l9784.htm',['ADM6']],
  ['l12527','Lei 12.527/2011 – Acesso à informação',PL+'_ato2011-2014/2011/lei/l12527.htm',['ADM7']],
  ['l8429','Lei 8.429/1992 – Improbidade administrativa',PL+'leis/l8429compilada.htm',['ADM9']],
  ['l13709','Lei 13.709/2018 – Proteção de dados',PL+'_ato2015-2018/2018/lei/l13709compilado.htm',['ADM11']],
  ['consema250','Resolução CONSEMA 250/2024','https://www.legisweb.com.br/legislacao/?id=463092',['LIC3'],'Este link é de um site particular (LegisWeb), não é fonte oficial.'],
  ['l14785','Lei 14.785/2023 – Agrotóxicos',PL+'_ato2023-2026/2023/lei/l14785.htm',['AGT4']],
  ['d4074','Decreto 4.074/2002 – Agrotóxicos',PL+'decreto/2002/d4074compilado.htm',['AGT4']],
  ['l14119','Lei 14.119/2021 – Pagamento por Serviços Ambientais',PL+'_ato2019-2022/2021/lei/l14119.htm',['AGE4']]
].map(([id,nome,url,assuntos,obs])=>({id,nome,url,assuntos,obs}));
const artigos=t=>t.replace(/\r/g,'').split(/\n(?=[ \t]*Art\.?[ \t ]*\d)/).filter(x=>x.trim());
const nomeArtigo=(t,i)=>t.trim().match(/^Art\.?\s*\d+[\dº°A-Z.-]*/)?.[0]?.replace(/\.$/,'')||(i?'Trecho '+(i+1):'Início');
async function telaLeis(){
  const meus=new Map((await todos('leis')).map(l=>[l.id,l]));
  tela().innerHTML='<p class="suave">"Texto oficial" abre o Planalto ou a ALESC (precisa de internet). Em "Meu texto" você cola a lei e ela fica no tablet.</p>'+
    LEIS.map(l=>{ const m=meus.get(l.id); return `<div class="cartao"><b>${esc(l.nome)}</b><div class="suave">${l.assuntos.map(nomeAssunto).map(esc).join(' · ')}${m?` · ${m.lidos.length} de ${artigos(m.texto).length} lidos`:''}</div>
      ${l.obs?`<div class="suave">${l.obs}</div>`:''}<div class="linha"><a class="btn" href="${l.url}" target="_blank" rel="noopener">🌐 Texto oficial</a><a class="btn ${m?'pri':''}" href="#/lei/${l.id}">📄 Meu texto</a><a class="btn" href="#/registrar/${l.assuntos[0]}/lei seca">⏱</a></div></div>`; }).join('');
}
async function telaLei(id){
  const l=LEIS.find(x=>x.id===id); if(!l){ location.hash='#/leis'; return; }
  const m=await pegar('leis',id);
  if(!m){
    tela().innerHTML=`<div class="cartao"><b>${esc(l.nome)}</b><p>Abra o <a href="${l.url}" target="_blank" rel="noopener">texto oficial</a>, selecione o texto da lei, copie e cole abaixo.</p><textarea id="t" style="min-height:260px"></textarea><div class="linha"><button class="pri" id="s">Guardar no app</button></div></div>`;
    document.getElementById('s').onclick=async()=>{ const t=document.getElementById('t').value.trim(); if(!t) return avisar('Cole o texto da lei.'); await gravar('leis',{id,texto:t,lidos:[],marcas:[]}); telaLei(id); };
    return;
  }
  const arts=artigos(m.texto);
  tela().innerHTML=`<div class="cartao"><b>${esc(l.nome)}</b><div class="linha"><b>⏱ <span id="tempo">0s</span></b><button id="pausa">⏸ Pausar</button></div><div class="suave" id="cont"></div><div class="suave">Selecione um trecho e toque em "Marcar". Toque numa marcação para tirá-la.</div>
    <div class="linha"><a class="btn" href="${l.url}" target="_blank" rel="noopener">🌐 Texto oficial</a><button class="perigo" id="troca">Trocar o texto</button></div></div><div id="l"></div><button class="pri flutua" id="marcar">🖍 Marcar</button>`;
  const contar=()=>document.getElementById('cont').textContent=`${m.lidos.length} de ${arts.length} artigos lidos`;
  const salvar=()=>gravar('leis',m);
  const texto=(box,t,i)=>{
    const ms=m.marcas.filter(x=>x.a===i).sort((a,b)=>a.i-b.i); let h='', p=0;
    for(const x of ms){ if(x.f<=p) continue; const ini=Math.max(p,x.i); h+=esc(t.slice(p,ini))+`<mark data-m="${m.marcas.indexOf(x)}">${esc(t.slice(ini,x.f))}</mark>`; p=x.f; }
    box.innerHTML=h+esc(t.slice(p));
    box.querySelectorAll('mark').forEach(k=>k.onclick=async()=>{ if(String(getSelection())) return; m.marcas.splice(+k.dataset.m,1); await salvar(); document.querySelectorAll('[data-art]').forEach(b=>texto(b,arts[+b.dataset.art],+b.dataset.art)); });
  };
  arts.forEach((t,i)=>{
    const x=el(`<section class="cartao" id="art${i}"><div class="enunciado" data-art="${i}"></div><div class="linha"><button data-l></button></div></section>`);
    texto(x.querySelector('[data-art]'),t,i);
    const b=x.querySelector('[data-l]'), pintar=()=>{ const lido=m.lidos.includes(i); b.textContent=lido?'✔ Lido':'Marcar como lido'; x.classList.toggle('lido',lido); };
    pintar(); b.onclick=async()=>{ m.lidos=m.lidos.includes(i)?m.lidos.filter(n=>n!==i):[...m.lidos,i]; await salvar(); pintar(); contar(); };
    x.querySelector('.linha').append(botaoFav(`l:${id}:${i}`));
    document.getElementById('l').append(x);
  });
  contar();
  await Crono.iniciar('lei-'+id,l.assuntos?.[0]??l[3][0],s=>{ const t=document.getElementById('tempo'); if(t) t.textContent=formatarTempo(s); });
  document.getElementById('pausa').onclick=e=>{ Crono.pausado=!Crono.pausado; Crono.salvar(); e.target.textContent=Crono.pausado?'▶ Continuar':'⏸ Pausar'; };
  // guarda a seleção antes que o toque no botão a desfaça
  let sel=null;
  document.onselectionchange=()=>{
    const s=getSelection(); if(!s.rangeCount||s.isCollapsed) return;
    const r=s.getRangeAt(0), box=(r.startContainer.nodeType===3?r.startContainer.parentElement:r.startContainer).closest?.('[data-art]');
    if(!box) return;
    const pre=document.createRange(); pre.selectNodeContents(box); pre.setEnd(r.startContainer,r.startOffset);
    const i=pre.toString().length, a=+box.dataset.art;
    sel={a,i,f:Math.min(arts[a].length,i+r.toString().length),box};
  };
  document.getElementById('marcar').onclick=async()=>{
    if(!sel) return avisar('Selecione um trecho primeiro.');
    m.marcas.push({a:sel.a,i:sel.i,f:sel.f}); await salvar(); texto(sel.box,arts[sel.a],sel.a); getSelection().removeAllRanges(); sel=null;
  };
  document.getElementById('troca').onclick=async()=>{ if(!confirm('Trocar o texto apaga as marcações e os artigos lidos desta lei.')) return; await apagar('leis',id); telaLei(id); };
}

/* ----- Busca ----- */
let termoBusca='';
async function telaBusca(){
  tela().innerHTML=`<input type="text" id="b" placeholder="Palavra nas questões ou resumos" style="width:100%" value="${esc(termoBusca)}"><div id="r"></div>`;
  const cx=document.getElementById('b');
  const buscar=()=>{
    termoBusca=cx.value; const ps=norm(cx.value).split(' ').filter(Boolean), r=document.getElementById('r');
    if(norm(cx.value).length<3){ r.innerHTML='<p class="suave">Digite pelo menos 3 letras.</p>'; return; }
    const tem=t=>{ const x=norm(t); return ps.every(p=>x.includes(p)); };
    const corte=t=>esc(t.length>160?t.slice(0,160)+'…':t);
    const qs=[...D.q.values()].filter(q=>tem(q.enunciado+' '+Object.values(q.alternativas).join(' ')));
    const rs=[...D.r.values()].filter(x=>D.q.has(x.qid)&&tem(x.texto));
    const item=(id,q,t)=>link('#/q/uma-'+encodeURIComponent(id)+'/0',esc(nomeAssunto(q.assunto))+' · '+esc(q.banca)+' '+(q.ano||''),corte(t));
    r.innerHTML=`<h2>Questões (${qs.length})</h2>${qs.slice(0,40).map(q=>item(q.id,q,q.enunciado)).join('')}${qs.length>40?'<p class="suave">Mostrando 40. Escreva mais uma palavra para refinar.</p>':''}
      <h2>Resumos (${rs.length})</h2>${rs.slice(0,40).map(x=>item(x.qid,D.q.get(x.qid),x.texto)).join('')}`;
  };
  let espera; cx.oninput=()=>{ clearTimeout(espera); espera=setTimeout(buscar,300); }; buscar();
}

/* ----- Favoritos ----- */
async function telaFavoritos(){
  const leis=new Map((await todos('leis')).map(l=>[l.id,l]));
  const g={Questões:[],Resumos:[],'Artigos de lei':[],Cartões:[]};
  for(const {id} of [...D.fav.values()].sort((a,b)=>b.criado-a.criado)){
    const t=id[0], ref=id.slice(2);
    if(t==='q'||t==='r'){ const q=D.q.get(ref); if(q) g[t==='q'?'Questões':'Resumos'].push([id,'#/q/uma-'+encodeURIComponent(ref)+'/0',nomeAssunto(q.assunto),t==='r'?(D.r.get(ref)?.texto||''):q.enunciado]); }
    else if(t==='l'){ const [lei,i]=ref.split(':'), m=leis.get(lei), a=m&&artigos(m.texto)[+i]; if(a) g['Artigos de lei'].push([id,'#/lei/'+lei,LEIS.find(x=>x.id===lei).nome+' · '+nomeArtigo(a,+i),a]); }
    else{ const c=D.f.find(x=>x.n===+ref); if(c) g.Cartões.push([id,'#/baralho/'+c.assunto,c.frente,c.verso]); }
  }
  tela().innerHTML=Object.entries(g).map(([n,l])=>`<h2>${n} (${l.length})</h2>`+l.map(([,href,tit,txt])=>link(href,esc(tit),esc(txt.slice(0,160)))).join('')).join('');
}
