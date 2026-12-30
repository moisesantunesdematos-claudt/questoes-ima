/* ===== Etapa 2: registro de estudo, revisões, ciclo e acompanhamento ===== */
const TIPOS=['leitura de apostila','áudio','videoaula','exercícios','flashcards','lei seca','revisão','simulado','mapa mental','resumo próprio','correção de erros'];
const TEORIA=new Set(['leitura de apostila','áudio','videoaula','lei seca','mapa mental','resumo próprio']);
const SEMANA=['domingo','segunda','terça','quarta','quinta','sexta','sábado'];
const PLANO_PADRAO={horas:[0,0,0,0,0,0,0],intervalos:[1,7,30],diaFixo:-1,encurtar:true,bloco:60,posCiclo:0};
const plano=()=>({...PLANO_PADRAO,...D.plano});
const salvarPlano=async d=>{ D.plano={...plano(),...d}; await gravar('config',{chave:'plano',valor:D.plano}); };

/* ----- Datas (sempre no horário do tablet) ----- */
const dataDe=s=>new Date(s+'T12:00');
const somarDias=(s,n)=>{ const d=dataDe(s); d.setDate(d.getDate()+n); return hoje(d); };
const br=s=>dataDe(s).toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'});
const inicioSemana=s=>somarDias(s,-((dataDe(s).getDay()+6)%7));   // semana começa na segunda
const dur=s=>formatarTempo(Math.round(s));   // horas, minutos e segundos
const pct=(a,t)=>t?Math.round(a*100/t):null;
const nomeCurto=a=>ASSUNTOS[a]?.nome||'Sem assunto';
const atividadeDe=c=>c==='simulado'?'simulado':c==='cards'?'flashcards':c.startsWith('lei-')?'lei seca':c.startsWith('pdf-')?'leitura de apostila':c.startsWith('audio-')?'conversa em áudio':'exercícios';

/* ----- Números de um período ----- */
function resumoPeriodo(de,ate){
  const r={seg:0,q:0,ac:0,revisoes:0,ass:new Map(),tipos:new Map()};
  const item=a=>{ if(!r.ass.has(a)) r.ass.set(a,{seg:0,q:0,ac:0,tipos:new Map()}); return r.ass.get(a); };
  const somaTempo=(a,tipo,s)=>{ if(!s) return; r.seg+=s; const i=item(a); i.seg+=s; i.tipos.set(tipo,(i.tipos.get(tipo)||0)+s); r.tipos.set(tipo,(r.tipos.get(tipo)||0)+s); };
  const dentro=d=>d>=de&&d<=ate;
  for(const t of D.tempos) if(dentro(t.data)) somaTempo(t.assunto,atividadeDe(t.caderno),t.seg);
  for(const e of D.estudos) if(dentro(e.data)){ somaTempo(e.assunto,e.tipo,e.seg); if(e.exercicios){ r.q+=e.exercicios; r.ac+=e.acertos; const i=item(e.assunto); i.q+=e.exercicios; i.ac+=e.acertos; } else item(e.assunto); }
  // cada questão conta uma vez por dia (vale a última resposta daquele dia), mesmo que seja refeita
  const doDia=new Map(); for(const x of D.a){ const d=hoje(new Date(x.data)); if(dentro(d)) doDia.set(x.qid+'|'+d,x); }
  for(const x of doDia.values()){ const q=D.q.get(x.qid); if(!q) continue; const i=item(q.assunto), c=acertou(x)?1:0; r.q++; r.ac+=c; i.q++; i.ac+=c; }
  r.revisoes=D.revisoes.filter(v=>v.feitaEm&&dentro(v.feitaEm)).length;
  return r;
}
/* Situação de cada assunto desde o começo (questões: vale a última resposta) */
function porAssunto(){
  const m=new Map(Object.keys(ASSUNTOS).map(a=>[a,{seg:0,q:0,ac:0,teoria:0,exer:0,revisao:0,ultimo:''}]));
  const marcar=(a,d)=>{ const o=m.get(a); if(o&&d>o.ultimo) o.ultimo=d; };
  for(const t of D.tempos){ const o=m.get(t.assunto); if(o){ o.seg+=t.seg; marcar(t.assunto,t.data); } }
  for(const e of D.estudos){ const o=m.get(e.assunto); if(!o) continue; o.seg+=e.seg; marcar(e.assunto,e.data);
    if(TEORIA.has(e.tipo)) o.teoria++; if(e.exercicios||e.tipo==='exercícios'||e.tipo==='simulado') o.exer++; if(e.tipo==='revisão') o.revisao++;
    o.q+=e.exercicios; o.ac+=e.acertos; }
  for(const x of D.ultima.values()){ const q=D.q.get(x.qid), o=q&&m.get(q.assunto); if(!o) continue; o.exer++; o.q++; o.ac+=acertou(x)?1:0; marcar(q.assunto,hoje(new Date(x.data))); }
  for(const v of D.revisoes) if(v.feitaEm){ const o=m.get(v.assunto); if(o) o.revisao++; }
  return m;
}

/* ----- Revisões ----- */
const pendentes=()=>D.revisoes.filter(v=>!v.feitaEm).sort((a,b)=>a.data.localeCompare(b.data)||a.dias-b.dias);
function dataRevisao(base,dias){
  const p=plano(); let d=somarDias(base,dias);
  // dia fixo: a primeira revisão fica na data normal; as demais vão para o próximo dia escolhido
  if(p.diaFixo>=0 && dias>1) d=somarDias(d,(p.diaFixo-dataDe(d).getDay()+7)%7);
  return d;
}
async function agendar(assunto,base){
  if(pendentes().some(v=>v.assunto===assunto)) return 0;     // já tem revisões marcadas
  const l=plano().intervalos;
  for(const dias of l){ const v={assunto,base,dias,data:dataRevisao(base,dias),feitaEm:null}; v.n=await gravar('revisoes',v); D.revisoes.push(v); }
  return l.length;
}
async function concluirRevisao(v,quando,ex=0,ac=0,origem='manual'){
  v.feitaEm=quando; v.origem=origem; v.contando=false; await gravar('revisoes',v);
  if(!plano().encurtar) return '';
  // acerto do dia no assunto: questões do app + as informadas agora
  const dia=resumoPeriodo(quando,quando).ass.get(v.assunto)||{q:0,ac:0};
  const q=Math.max(dia.q,ex), c=dia.q>=ex?dia.ac:ac, p=pct(c,q);
  if(p===null||p>=60) return '';
  const prox=pendentes().find(x=>x.assunto===v.assunto);
  if(!prox) return '';
  const nova=somarDias(quando,Math.max(1,Math.floor(prox.dias/2)));
  if(nova>=prox.data) return '';
  if(!prox.antecipadaPor){ prox.dataAntes=prox.data; prox.antecipadaPor=v.n; }   // guarda a data original, para o Desfazer
  prox.data=nova; await gravar('revisoes',prox);
  return ` Acerto de ${p}%: próxima revisão antecipada para ${br(nova)}.`;
}

/* ----- Revisão contada pelas questões: 25 questões do assunto, a partir do dia em que a revisão foi programada ----- */
const META_QUESTOES=25;
const inicioDoDia=s=>new Date(s+'T00:00').getTime();
function questoesDaRevisao(v){
  if(!v.contando) return 0;
  const ini=Math.max(inicioDoDia(v.data), v.zeradoEm||0), feitas=new Set();
  for(const x of D.a){
    if(x.data<ini || D.q.get(x.qid)?.assunto!==v.assunto) continue;
    feitas.add(x.qid+'|'+hoje(new Date(x.data)));      // uma questão conta uma vez por dia
  }
  return feitas.size;
}
/* botão 📚 Questões: liga a contagem desta revisão */
async function iniciarContagem(v){
  if(v.contando) return;
  v.contando=true; await gravar('revisoes',v);
}
/* chamada depois de cada resposta: conclui as revisões que chegaram às 25 questões */
async function verificarContagens(){
  const avisos=[];
  for(const v of pendentes().filter(v=>v.contando && questoesDaRevisao(v)>=META_QUESTOES)){
    const msg=await concluirRevisao(v,hoje(),0,0,'questoes');
    avisos.push(`Revisão de ${nomeCurto(v.assunto)} contada: ${META_QUESTOES} questões feitas.`+msg);
  }
  return avisos;
}
/* Desfazer: a revisão volta a ficar pendente, a contagem recomeça do zero
   e a próxima revisão volta para a data que tinha antes de ser antecipada */
async function desfazerRevisao(v){
  v.feitaEm=null; delete v.origem; v.contando=false; v.zeradoEm=Date.now(); await gravar('revisoes',v);
  const prox=D.revisoes.find(x=>x.antecipadaPor===v.n && !x.feitaEm);
  if(prox){ prox.data=prox.dataAntes; delete prox.antecipadaPor; delete prox.dataAntes; await gravar('revisoes',prox); }
}

/* ----- Ciclo e sugestão ----- */
function pesos(){
  const outras=MATERIAS.slice(4).reduce((s,m)=>s+m[2].length,0);
  return MATERIAS.map(([nome,,l],i)=>({nome,lista:l.map(x=>x[0]),peso:i<4?6:36*l.length/outras}));
}
function ciclo(){
  const d=porAssunto();
  const ms=pesos().map(m=>{ const q=m.lista.reduce((s,a)=>s+d.get(a).q,0), ac=m.lista.reduce((s,a)=>s+d.get(a).ac,0), p=pct(ac,q);
    return {...m,p,w:m.peso*(p===null?1:p<50?1.5:p<70?1.2:1),atual:0}; });
  const total=ms.reduce((s,m)=>s+m.w,0), seq=[];
  for(let i=0;i<16;i++){   // alterna as matérias na proporção dos pesos
    ms.forEach(m=>m.atual+=m.w); const x=ms.reduce((a,b)=>b.atual>a.atual?b:a); x.atual-=total; seq.push(x); }
  return seq;
}
function assuntoDaVez(lista,d=porAssunto()){
  return [...lista].sort((a,b)=>{ const x=d.get(a),y=d.get(b);
    return (x.ultimo?1:0)-(y.ultimo?1:0) || (pct(x.ac,x.q)??101)-(pct(y.ac,y.q)??101) || x.ultimo.localeCompare(y.ultimo) || ASSUNTOS[a].ordem-ASSUNTOS[b].ordem; })[0];
}
function sugestao(){
  const h=hoje(), rev=pendentes().filter(v=>v.data<=h);
  if(rev.length) return {assunto:rev[0].assunto,tipo:'revisão',motivo:rev[0].data<h?`revisão atrasada desde ${br(rev[0].data)}`:'revisão marcada para hoje'};
  const seq=ciclo(), m=seq[plano().posCiclo%seq.length], d=porAssunto(), a=assuntoDaVez(m.lista,d), o=d.get(a);
  const motivo=`vez de ${m.nome} no ciclo · ${!o.ultimo?'assunto ainda não estudado':pct(o.ac,o.q)===null?'sem exercícios neste assunto':`seu acerto nele é ${pct(o.ac,o.q)}%`}`;
  return {assunto:a,tipo:!o.teoria?'leitura de apostila':'exercícios',motivo};
}

/* ----- Peças de tela ----- */
const opAssuntos=sel=>MATERIAS.map(([m,,l])=>`<optgroup label="${m}">${l.map(([c,n])=>`<option value="${c}" ${c===sel?'selected':''}>${esc(n)}</option>`).join('')}</optgroup>`).join('');
const barra=(v,max)=>`<div class="barra"><i style="width:${max?Math.min(100,v*100/max):0}%"></i></div>`;
const linhaBarra=(rot,v,max,txt)=>`<div class="lb"><div class="linha entre"><span>${esc(rot)}</span><span class="suave">${txt}</span></div>${barra(v,max)}</div>`;
function colunas(dados,fmt){
  const max=Math.max(...dados.map(d=>d[1]||0),1);
  return `<div class="colunas">${dados.map(([r,v])=>`<div><small>${v===null?'–':v?fmt(v):''}</small><i style="height:${(v||0)*100/max}px"></i><span>${r}</span></div>`).join('')}</div>`;
}

/* ----- Início ----- */
async function telaInicio(){
  const h=hoje(), dias=Math.round((dataDe(DATA_PROVA)-dataDe(h))/864e5);
  const erros=idsDoCaderno('erros').length, cardsHoje=paraHoje(D.f).length, cardsAtr=D.f.filter(c=>c.prox&&c.prox<h).length, sim=(await pegar('config','simulado'))?.valor;
  const ultimo=(await pegar('config','ultimo'))?.valor, bk=(await pegar('config','backup'))?.valor, cr=(await pegar('config','estudando'))?.valor;
  const trazido=(await pegar('config','migrado'))?.valor;
  const desempenho=bloco=>{ const u=[...D.ultima.values()].filter(r=>ASSUNTOS[D.q.get(r.qid)?.assunto]?.bloco===bloco);
    if(!u.length) return 'sem respostas ainda';
    const p=pct(u.filter(acertou).length,u.length); return `${p}% ${p>=50?'✅ acima do corte':'⚠️ abaixo do corte'} (${u.length} questões)`; };
  const pen=pendentes(), deHoje=pen.filter(v=>v.data===h), atras=pen.filter(v=>v.data<h);
  const nomes=l=>[...new Set(l.map(v=>nomeCurto(v.assunto)))].map(esc).join('; ');
  const s=sugestao(), meta=plano().horas[dataDe(h).getDay()]*3600, feito=resumoPeriodo(h,h);
  const semana=resumoPeriodo(inicioSemana(h),h), metaS=plano().horas.reduce((a,b)=>a+b,0)*3600;
  tela().innerHTML=`
    ${trazido&&Date.now()-trazido.em<3*864e5?`<div class="cartao certo">✅ Dados trazidos do app antigo: ${trazido.questoes} questões, ${trazido.resumos} resumos e ${trazido.respostas} respostas.</div>`:''}
    <div class="cartao"><span class="grande">${Math.max(0,dias)}</span> ${dias>0?'dias para a prova (14/02/2027)':'— é dia de prova ou ela já passou'}
      ${linhaBarra('Hoje',feito.seg,meta,meta?`${feito.seg?dur(feito.seg):'nada'} de ${dur(meta)}`:feito.seg?dur(feito.seg):'nada ainda')}
      ${metaS?linhaBarra('Semana',semana.seg,metaS,`${semana.seg?dur(semana.seg):'nada'} de ${dur(metaS)}`):'<div class="suave"><a href="#/acompanhar/plano">Informe suas horas por dia</a> para ter metas.</div>'}</div>
    ${D.q.size&&(!bk||Date.now()-bk>7*864e5)?'<div class="alerta">💾 '+(bk?'Seu último backup tem mais de 7 dias.':'Você ainda não fez backup.')+' <a href="#/backup">Fazer agora</a></div>':''}
    <a class="cartao" href="#/revisoes"><b>🔁 Revisões</b>
      <div>Hoje: <b>${deHoje.length}</b>${deHoje.length?' · '+nomes(deHoje):''}</div>
      <div class="${atras.length?'aviso-txt':''}">Atrasadas: <b>${atras.length}</b>${atras.length?' · '+nomes(atras):''}</div>
      <div class="suave">Próximas: ${pen.length-deHoje.length-atras.length}</div></a>
    <a class="cartao" href="#/${cardsHoje?'estudar/hoje':'flashcards'}"><b>🃏 Flashcards</b><div>Para hoje: <b>${cardsHoje}</b> · atrasados: <b>${cardsAtr}</b></div></a>
    ${sim?'<div class="alerta">📝 Simulado em andamento. <a href="#/simulado">Voltar a ele</a></div>':''}
    <div class="cartao"><b>🎯 O que estudar agora</b><div>${esc(nomeCurto(s.assunto))}</div><div class="suave">${esc(s.tipo)} — ${esc(s.motivo)}</div>
      <div class="linha"><a class="btn pri" href="#/registrar/${s.assunto}">⏱ Estudar este</a>
      ${[...D.q.values()].some(q=>q.assunto===s.assunto)?`<a class="btn" href="#/c/a-${s.assunto}">📚 Questões</a>`:''}</div></div>
    <div class="linha"><a class="btn pri" href="#/registrar">${cr?'⏱ Estudo em andamento':'➕ Registrar estudo'}</a>
      ${ultimo&&D.q.has(ultimo.qid)?'<button id="cont">▶ Continuar de onde parei</button>':''}</div>
    <div class="cartao"><b>Corte (mínimo 50%)</b><div>Gerais: ${desempenho('G')}</div><div>Específicos: ${desempenho('E')}</div></div>
    <div class="grade">
      ${link('#/acompanhar','📈 Acompanhamento',semana.seg?`${dur(semana.seg)} nesta semana`:'semana, mês e ciclo')}
      ${link('#/revisoes','🔁 Revisões',`${atras.length} atrasadas · ${deHoje.length} para hoje`)}
      ${link('#/cadernos','📚 Cadernos',`${D.q.size} questões`)}
      ${link('#/flashcards','🃏 Flashcards',`${D.f.length} cartões · ${cardsHoje} para hoje`)}
      ${link('#/resumos','📝 Resumos',`${D.r.size} resumos`)}
    </div>
    <h2>Mais</h2><div class="grade">
      ${link('#/pdfs','📄 Leitor e editor de PDF','ler, anotar e exportar')}
      ${link('#/leis','⚖️ Lei seca',`${LEIS.length} leis e decretos`)}
      ${link('#/simulado','📝 Simulados','60 questões')}
      ${link('#/hoje','📅 Hoje',[feito.seg&&dur(feito.seg),feito.q&&`${feito.q} questões`].filter(Boolean).join(' · ')||'nada ainda')}
      ${link('#/c/erros','❌ Caderno de erros',`${erros} questões para refazer`)}
      ${link('#/favoritos','♥ Favoritos',`${D.fav.size} itens`)}
      ${link('#/busca','🔎 Busca','questões e resumos')}
    </div>
    <h2></h2><div class="grade">
      ${link('#/importar','⬆️ Importar','questões e resumos')}
      ${link('#/backup','💾 Backup',bk?'último: '+new Date(bk).toLocaleDateString('pt-BR'):'nunca feito')}
      ${link('#/ajuda','❓ Ajuda','fluxo, revisões, instalação')}
    </div>`;
  const c=document.getElementById('cont');
  if(c) c.onclick=()=>{ const x=D.c.get(ultimo.caderno); abrirCaderno(x&&!x.personalizado?'a-'+D.q.get(ultimo.qid).assunto:ultimo.caderno,ultimo.qid); };
}

/* ----- Registrar estudo ----- */
let relogio=null;
const segundos=c=>Math.floor((c.acum+(c.ini?Date.now()-c.ini:0))/1000);
const tempoApp=(data,a)=>D.tempos.filter(t=>t.data>=data&&t.assunto===a).reduce((s,t)=>s+t.seg,0);
async function telaRegistrar(sugerido,tipoPedido){
  let c=(await pegar('config','estudando'))?.valor || null;
  const s=ASSUNTOS[sugerido]?{assunto:sugerido,tipo:pendentes().some(v=>v.assunto===sugerido&&v.data<=hoje())?'revisão':'leitura de apostila'}:sugestao();
  const a=c?.assunto||s.assunto, tipo=c?.tipo||(TIPOS.includes(tipoPedido)?tipoPedido:s.tipo);
  tela().innerHTML=`<div class="cartao">
      <label>Matéria e assunto<br><select id="as" style="max-width:100%">${opAssuntos(a)}</select></label><br>
      <label>Tipo de estudo<br><select id="tp">${TIPOS.map(t=>`<option ${t===tipo?'selected':''}>${t}</option>`).join('')}</select></label></div>
    <div class="cartao"><b>Cronômetro</b><div class="grande" id="rel">0s</div>
      <div class="linha"><button class="pri" id="ligar"></button><button id="zerar">Zerar</button></div></div>
    <div class="cartao"><b>…ou digite o tempo</b><div class="linha"><label><input type="number" id="hh" min="0" max="23" style="width:90px"> h</label><label><input type="number" id="mm" min="0" max="59" style="width:90px"> min</label><label><input type="number" id="ss" min="0" max="59" style="width:90px"> s</label></div>
      <label>Data <input type="date" id="dt" value="${c?.data||hoje()}" max="${hoje()}"></label></div>
    <div class="cartao"><b>Exercícios feitos fora do app</b><div class="suave">As questões respondidas aqui já são contadas sozinhas.</div>
      <div class="linha"><label>Quantidade <input type="number" id="ex" min="0" style="width:100px"></label><label>Acertos <input type="number" id="ac" min="0" style="width:100px"></label></div></div>
    <label class="op"><input type="checkbox" id="rv" checked> Agendar revisões deste assunto</label>
    <div class="linha"><button class="pri" id="salvar">Salvar estudo</button></div>`;
  const $=x=>tela().querySelector(x);
  const pintar=()=>{ const t=c?segundos(c):0; $('#rel').textContent=formatarTempo(t); $('#ligar').textContent=c?.ini?'⏸ Pausar':t?'▶ Continuar':'▶ Iniciar'; $('#zerar').disabled=!t; };
  const guardar=()=>c?gravar('config',{chave:'estudando',valor:c}):apagar('config','estudando');
  clearInterval(relogio); relogio=setInterval(pintar,1000); pintar();
  $('#ligar').onclick=async()=>{
    if(!c) c={ini:Date.now(),acum:0,assunto:$('#as').value,tipo:$('#tp').value,data:hoje(),app:tempoApp(hoje(),$('#as').value),doAssunto:$('#as').value};
    else if(c.ini){ c.acum+=Date.now()-c.ini; c.ini=0; } else c.ini=Date.now();
    await guardar(); pintar();
  };
  $('#zerar').onclick=async()=>{ if(!confirm('Zerar o cronômetro?')) return; c=null; await guardar(); pintar(); };
  $('#as').onchange=$('#tp').onchange=async()=>{ if(!c) return; c.assunto=$('#as').value; c.tipo=$('#tp').value;
    if(c.doAssunto!==c.assunto){ c.doAssunto=c.assunto; c.app=tempoApp(c.data,c.assunto); } await guardar(); };
  $('#salvar').onclick=async()=>{
    const assunto=$('#as').value, tp=$('#tp').value, data=$('#dt').value||hoje();
    const digitado=(+$('#hh').value||0)*3600+(+$('#mm').value||0)*60+(+$('#ss').value||0);
    let seg=digitado, ja=0;
    if(!digitado&&c){ seg=segundos(c); ja=Math.min(seg,Math.max(0,tempoApp(c.data,assunto)-c.app)); seg-=ja; }  // não conta duas vezes
    const ex=Math.max(0,Math.round(+$('#ex').value||0)), ac=Math.max(0,Math.round(+$('#ac').value||0));
    if(ac>ex) return avisar('Há mais acertos do que exercícios.');
    if(!seg&&!ex&&!ja && !confirm('Sem tempo nem exercícios. Registrar mesmo assim como estudado?')) return;
    const b=$('#salvar'); b.disabled=true;
    const e={data,assunto,tipo:tp,seg,exercicios:ex,acertos:ac,criado:Date.now()}; e.n=await gravar('estudos',e); D.estudos.push(e);
    let msg='Estudo salvo.';
    if(ja) msg+=` ${dur(ja)} já estavam contados automaticamente.`;
    if(tp==='revisão'){ const v=pendentes().find(x=>x.assunto===assunto&&x.data<=data)||pendentes().find(x=>x.assunto===assunto); if(v) msg+=' Revisão concluída.'+await concluirRevisao(v,data,ex,ac); }
    else if($('#rv').checked && await agendar(assunto,data)) msg+=' Revisões agendadas.';
    const seq=ciclo(), p=plano().posCiclo%seq.length;
    if(seq[p].lista.includes(assunto)) await salvarPlano({posCiclo:p+1});
    if(!digitado&&c){ c=null; await guardar(); }
    avisar(msg); location.hash='#/';
  };
}

/* ----- Revisões ----- */
function telaRevisoes(){
  const h=hoje(), pen=pendentes();
  const card=v=>`<div class="cartao"><b>${esc(nomeCurto(v.assunto))}</b>
      <div class="suave">${esc(ASSUNTOS[v.assunto]?.materia||'')} · revisão de ${v.dias} dia(s) · ${br(v.data)}</div>
      ${v.contando?`<div class="suave">Contagem: ${questoesDaRevisao(v)}/${META_QUESTOES} questões</div>`:''}
      <div class="linha"><button class="pri" data-ok="${v.n}">✔ Concluir</button><button data-re="${v.n}">📅 Reagendar</button>
      ${[...D.q.values()].some(q=>q.assunto===v.assunto)?`<button data-cont="${v.n}">📚 Questões</button>`:''}<a class="btn" href="#/registrar/${v.assunto}">⏱</a></div></div>`;
  const grupo=(tit,l,vazio)=>`<h2>${tit} (${l.length})</h2>`+(l.map(card).join('')||`<p class="suave">${vazio}</p>`);
  const feitas=D.revisoes.filter(v=>v.feitaEm).sort((a,b)=>b.feitaEm.localeCompare(a.feitaEm)||b.n-a.n).slice(0,30);
  tela().innerHTML=grupo('Atrasadas',pen.filter(v=>v.data<h),'Nenhuma atrasada.')+grupo('Hoje',pen.filter(v=>v.data===h),'Nada para hoje.')+grupo('Próximas',pen.filter(v=>v.data>h),'Registre um estudo para agendar revisões.')+
    `<h2>Concluídas recentemente (${feitas.length})</h2>`+(feitas.map(v=>`<div class="cartao"><b>${esc(nomeCurto(v.assunto))}</b>
      <div class="suave">revisão de ${v.dias} dia(s) · feita em ${br(v.feitaEm)} · ${v.origem==='questoes'?'contada pelas questões':'marcada por você'}</div>
      <div class="linha"><button data-undo="${v.n}">↩ Desfazer</button></div></div>`).join('')||'<p class="suave">Nenhuma revisão concluída ainda.</p>')+
    '<div class="linha"><a class="btn" href="#/acompanhar/plano">⚙️ Intervalos e dia fixo</a></div>';
  const achar=n=>D.revisoes.find(v=>v.n===+n);
  tela().querySelectorAll('[data-ok]').forEach(b=>b.onclick=async()=>{ b.disabled=true; const v=achar(b.dataset.ok); const msg=await concluirRevisao(v,h); avisar('Revisão concluída.'+msg); telaRevisoes(); });
  tela().querySelectorAll('[data-cont]').forEach(b=>b.onclick=async()=>{
    const v=achar(b.dataset.cont); await iniciarContagem(v);
    const msgs=await verificarContagens();
    if(msgs.length){ avisar(msgs.join(' ')); return telaRevisoes(); }
    avisar(`Contagem iniciada: ${META_QUESTOES} questões de ${nomeCurto(v.assunto)}.`);
    location.hash='#/c/a-'+v.assunto;
  });
  tela().querySelectorAll('[data-undo]').forEach(b=>b.onclick=async()=>{ b.disabled=true; const v=achar(b.dataset.undo); await desfazerRevisao(v); avisar('Revisão voltou a ficar pendente.'); telaRevisoes(); });
  tela().querySelectorAll('[data-re]').forEach(b=>b.onclick=()=>{
    const v=achar(b.dataset.re), d=janela(`<h3>Reagendar</h3><p>${esc(nomeCurto(v.assunto))}</p><input type="date" data-d value="${v.data<h?h:v.data}" min="${h}"><button class="pri" data-s>Salvar</button>`);
    d.querySelector('[data-s]').onclick=async()=>{ const x=d.querySelector('[data-d]').value; if(!x) return; v.data=x; await gravar('revisoes',v); d.close(); telaRevisoes(); };
  });
}

/* ----- Hoje (com edição de tudo) ----- */
const campoTempo=s=>{ s=Math.round(s); const h=Math.floor(s/3600), m=Math.floor(s%3600/60), x=s%60;
  return `<div class="linha"><label><input type="number" data-h min="0" value="${h}" style="width:80px"> h</label><label><input type="number" data-m min="0" max="59" value="${m}" style="width:80px"> min</label><label><input type="number" data-s min="0" max="59" value="${x}" style="width:80px"> s</label></div>`; };
const lerTempo=d=>Math.max(0,Math.round((+d.querySelector('[data-h]').value||0)*3600+(+d.querySelector('[data-m]').value||0)*60+(+d.querySelector('[data-s]').value||0)));
const dataOk=s=>/^\d{4}-\d\d-\d\d$/.test(s)&&s<=hoje();
/* sem nenhum estudo do assunto, as revisões ainda não feitas saem junto */
async function limparRevisoes(assunto){
  if(D.estudos.some(x=>x.assunto===assunto)) return;
  for(const v of pendentes().filter(v=>v.assunto===assunto)){ await apagar('revisoes',v.n); D.revisoes=D.revisoes.filter(x=>x!==v); }
}
function editarEstudo(e,dia){
  const d=janela(`<h3>Editar registro de estudo</h3>
    <label>Matéria e assunto<br><select data-as style="max-width:100%">${opAssuntos(e.assunto)}</select></label>
    <label>Tipo de estudo<br><select data-tp>${TIPOS.map(t=>`<option ${t===e.tipo?'selected':''}>${t}</option>`).join('')}</select></label>
    <b>Tempo</b>${campoTempo(e.seg)}
    <label>Data <input type="date" data-dt value="${e.data}" max="${hoje()}"></label>
    <b>Exercícios</b><div class="linha"><label>Quantidade <input type="number" data-ex min="0" value="${e.exercicios||0}" style="width:100px"></label><label>Acertos <input type="number" data-ac min="0" value="${e.acertos||0}" style="width:100px"></label></div>
    <button class="pri" data-ok>Salvar</button>`);
  d.querySelector('[data-ok]').onclick=async()=>{
    const ex=Math.max(0,Math.round(+d.querySelector('[data-ex]').value||0)), ac=Math.max(0,Math.round(+d.querySelector('[data-ac]').value||0)), data=d.querySelector('[data-dt]').value;
    if(ac>ex) return avisar('Há mais acertos do que exercícios.');
    if(!dataOk(data)) return avisar('Data inválida.');
    const antes=e.assunto; e.assunto=d.querySelector('[data-as]').value; e.tipo=d.querySelector('[data-tp]').value; e.seg=lerTempo(d); e.data=data; e.exercicios=ex; e.acertos=ac; e.editado=Date.now();
    await gravar('estudos',e); let msg='Registro atualizado.';
    if(antes!==e.assunto){ await limparRevisoes(antes); if(e.tipo!=='revisão' && await agendar(e.assunto,e.data)) msg+=' Revisões do novo assunto agendadas.'; }
    d.close(); avisar(msg); telaHoje(dia);
  };
}
function editarTempo(t,dia){
  const d=janela(`<h3>Editar tempo</h3><div class="suave">${esc(atividadeDe(t.caderno))}${(D.c.get(t.caderno)?.nome||t.nome)?' · '+esc(D.c.get(t.caderno)?.nome||t.nome):''}</div>
    <label>Matéria e assunto<br><select data-as style="max-width:100%">${opAssuntos(t.assunto)}</select></label>
    <b>Tempo</b>${campoTempo(t.seg)}
    <label>Data <input type="date" data-dt value="${t.data}" max="${hoje()}"></label>
    <button class="pri" data-ok>Salvar</button>`);
  d.querySelector('[data-ok]').onclick=async()=>{
    const data=d.querySelector('[data-dt]').value, assunto=d.querySelector('[data-as]').value, seg=lerTempo(d);
    if(!dataOk(data)) return avisar('Data inválida.');
    const novoId=`${data}|${assunto}|${t.caderno}`, igual=novoId===t.id?null:D.tempos.find(x=>x.id===novoId);
    if(novoId!==t.id){ await apagar('tempos',t.id); D.tempos=D.tempos.filter(x=>x!==t); }
    if(igual){ igual.seg+=seg; await gravar('tempos',igual); }              // já havia tempo igual nesse dia: soma
    else if(seg){ t.id=novoId; t.data=data; t.assunto=assunto; t.seg=seg; await gravar('tempos',t); if(!D.tempos.includes(t)) D.tempos.push(t); }
    else if(novoId===t.id){ await apagar('tempos',t.id); D.tempos=D.tempos.filter(x=>x!==t); }
    d.close(); avisar('Tempo atualizado.'); telaHoje(dia);
  };
}
/* Certo ↔ Errado: muda a letra marcada, então o app inteiro passa a enxergar o novo resultado */
async function inverterResposta(x){
  const q=D.q.get(x.qid), g=gab(q);
  if(acertou(x)){ const o=x.letraAntes&&x.letraAntes!==g&&q.alternativas[x.letraAntes]!==undefined?x.letraAntes:Object.keys(q.alternativas).find(l=>l!==g); x.letraAntes=x.letra; x.letra=o; }
  else { x.letraAntes=x.letra; x.letra=g; }
  x.editada=Date.now(); await gravar('respostas',x);
}
function telaHoje(dia){
  const h=hoje(); dia=/^\d{4}-\d\d-\d\d$/.test(dia)&&dia<=h?dia:h;
  const r=resumoPeriodo(dia,dia), regs=D.estudos.filter(e=>e.data===dia), tmp=D.tempos.filter(t=>t.data===dia&&t.seg),
        resp=D.a.filter(x=>D.q.get(x.qid)&&hoje(new Date(x.data))===dia);
  tela().innerHTML=`<div class="linha entre"><a class="btn" href="#/hoje/${somarDias(dia,-1)}">◀</a><b>${dia===h?'Hoje':SEMANA[dataDe(dia).getDay()]}, ${br(dia)}</b>
      ${dia<h?`<a class="btn" href="#/hoje/${somarDias(dia,1)}">▶</a>`:'<button disabled>▶</button>'}</div>
    <div class="cartao"><span class="grande">${dur(r.seg)}</span><div>${r.q} questões · ${r.ac} acertos · ${r.q-r.ac} erros${r.q?` · ${pct(r.ac,r.q)}%`:''}</div></div>
    <h2>Por assunto</h2>${[...r.ass].sort((a,b)=>b[1].seg-a[1].seg).map(([a,v])=>`<div class="cartao"><b>${esc(nomeCurto(a))}</b><div class="suave">${[v.seg&&dur(v.seg),v.q&&`${v.q} questões · ${v.ac} acertos · ${v.q-v.ac} erros`].filter(Boolean).join(' · ')}</div></div>`).join('')||'<p class="suave">Nada registrado neste dia.</p>'}
    ${regs.length?'<h2>Registros feitos por mim</h2>'+regs.map(e=>`<div class="cartao linha entre"><span>${esc(e.tipo)} · ${esc(nomeCurto(e.assunto))}<br><span class="suave">${dur(e.seg)}${e.exercicios?` · ${e.acertos}/${e.exercicios} exercícios`:''}</span></span><span class="linha"><button data-ee="${e.n}">✏️ Editar</button><button class="perigo" data-n="${e.n}">Apagar</button></span></div>`).join(''):''}
    ${tmp.length?'<h2>Tempos medidos pelo app</h2>'+tmp.map(t=>`<div class="cartao linha entre"><span>${esc(atividadeDe(t.caderno))} · ${esc(nomeCurto(t.assunto))}<br><span class="suave">${dur(t.seg)}${(D.c.get(t.caderno)?.nome||t.nome)?' · '+esc(D.c.get(t.caderno)?.nome||t.nome):''}</span></span><span class="linha"><button data-et="${esc(t.id)}">✏️ Editar</button><button class="perigo" data-dt="${esc(t.id)}">Apagar</button></span></div>`).join(''):''}
    ${resp.length?`<details><summary><b>Questões respondidas (${resp.length})</b></summary>`+resp.map(x=>{ const q=D.q.get(x.qid), ok=acertou(x); return `<div class="cartao ${ok?'certo':'errado'}"><div class="suave">${esc(nomeCurto(q.assunto))} · marcou ${esc(rotulo(q,x.letra))}${x.editada?' · editada':''}</div><div data-v="${x.n}" style="cursor:pointer">${esc(String(q.enunciado).slice(0,110))}…</div>
      <div class="linha"><b>${ok?'✔ Certo':'✘ Errado'}</b><button data-v="${x.n}">🔍 Ver questão inteira</button>${gab(q)?`<button data-i="${x.n}">Mudar para ${ok?'Errado':'Certo'}</button>`:''}<button class="perigo" data-ar="${x.n}">Apagar</button></div></div>`; }).join('')+'</details>':''}`;
  const $$=s=>tela().querySelectorAll(s);
  $$('[data-n]').forEach(b=>b.onclick=async()=>{
    if(!confirm('Apagar este registro de estudo?')) return;
    const e=D.estudos.find(x=>x.n===+b.dataset.n); await apagar('estudos',e.n); D.estudos=D.estudos.filter(x=>x!==e);
    await limparRevisoes(e.assunto); telaHoje(dia);
  });
  $$('[data-ee]').forEach(b=>b.onclick=()=>editarEstudo(D.estudos.find(x=>x.n===+b.dataset.ee),dia));
  $$('[data-et]').forEach(b=>b.onclick=()=>editarTempo(D.tempos.find(x=>x.id===b.dataset.et),dia));
  $$('[data-dt]').forEach(b=>b.onclick=async()=>{ if(!confirm('Apagar este tempo?')) return; await apagar('tempos',b.dataset.dt); D.tempos=D.tempos.filter(x=>x.id!==b.dataset.dt); telaHoje(dia); });
  $$('[data-i]').forEach(b=>b.onclick=async()=>{ await inverterResposta(D.a.find(x=>x.n===+b.dataset.i)); telaHoje(dia); tela().querySelector('details')&&(tela().querySelector('details').open=true); });
  $$('[data-v]').forEach(b=>b.onclick=()=>janelaResposta(D.a.find(x=>x.n===+b.dataset.v),()=>{ telaHoje(dia); const dt=tela().querySelector('details'); if(dt) dt.open=true; }));
  $$('[data-ar]').forEach(b=>b.onclick=async()=>{
    if(!confirm('Apagar esta resposta? Ela deixa de contar nos acertos, erros e revisões.')) return;
    await apagar('respostas',+b.dataset.ar); D.a=D.a.filter(x=>x.n!==+b.dataset.ar); D.ultima=new Map(); D.a.forEach(x=>D.ultima.set(x.qid,x));
    telaHoje(dia); tela().querySelector('details')&&(tela().querySelector('details').open=true);
  });
}

/* ----- Acompanhamento ----- */
function telaAcompanhar(aba){
  aba=['graficos','mapa','plano'].includes(aba)?aba:'resultados';
  const abas=`<div class="linha abas">${[['resultados','Semana e mês'],['graficos','Gráficos'],['mapa','Mapa do edital'],['plano','Planejamento']].map(([k,r])=>`<a class="btn ${aba===k?'pri':''}" href="#/acompanhar/${k}">${r}</a>`).join('')}</div>`;
  ({graficos:abaGraficos,mapa:abaMapa,resultados:abaResultados,plano:abaPlano})[aba](abas);
}
function abaGraficos(abas){
  const h=hoje(), dias=Array.from({length:14},(_,i)=>somarDias(h,i-13));
  const sem=Array.from({length:8},(_,i)=>somarDias(inicioSemana(h),(i-7)*7));
  const s=sem.map(d=>resumoPeriodo(d,somarDias(d,6))), tudo=resumoPeriodo('2000-01-01',h);
  const tipos=[...tudo.tipos].sort((a,b)=>b[1]-a[1]);
  tela().innerHTML=abas+`<div class="cartao"><b>Total</b><div>${dur(tudo.seg)} · ${tudo.q} questões${tudo.q?` · ${pct(tudo.ac,tudo.q)}% de acerto`:''}</div></div>
    <div class="cartao"><b>Horas por dia (14 dias)</b>${colunas(dias.map(d=>[dataDe(d).getDate(),resumoPeriodo(d,d).seg/3600]),v=>v.toFixed(1))}</div>
    <div class="cartao"><b>Horas por semana</b>${colunas(sem.map((d,i)=>[br(d),s[i].seg/3600]),v=>v.toFixed(1))}</div>
    <div class="cartao"><b>Acerto por semana (%)</b>${colunas(sem.map((d,i)=>[br(d),pct(s[i].ac,s[i].q)]),v=>v)}</div>
    <div class="cartao"><b>Tempo por tipo de estudo</b>${tipos.map(([t,v])=>linhaBarra(t,v,tipos[0][1],dur(v))).join('')||'<p class="suave">Sem registros ainda.</p>'}</div>
    <div class="linha"><a class="btn" href="#/revisoes">🔁 Revisões</a><a class="btn" href="#/hoje">📅 Hoje</a></div>`;
}
function abaMapa(abas){
  const d=porAssunto(), tot=Object.keys(ASSUNTOS).length;
  const feitos=[...d.values()].reduce((s,o)=>s+!!o.teoria+!!o.exer+!!o.revisao,0);
  const m=(v,t)=>`<span class="selo ${v?'certo':''}">${v?'✔':'○'} ${t}</span>`;
  tela().innerHTML=abas+`<div class="cartao">${linhaBarra('Edital coberto',feitos,tot*3,`${pct(feitos,tot*3)}% · faltam ${tot*3-feitos} de ${tot*3} marcas`)}</div>`+
    MATERIAS.map(([nome,,l])=>`<h2>${nome}</h2>`+l.map(([c,n])=>{ const o=d.get(c);
      return `<a class="cartao" href="#/registrar/${c}"><b>${esc(n)}</b><div>${m(o.teoria,'teoria')}${m(o.exer,'exercícios')}${m(o.revisao,'revisão')}</div>
        <div class="suave">${[o.seg&&dur(o.seg),o.q&&`${pct(o.ac,o.q)}% em ${o.q} questões`].filter(Boolean).join(' · ')}</div></a>`; }).join('')).join('');
}
/* ----- Resultados por semana, mês ou ciclo completo ----- */
const escolha={modo:'semana',ini:null};
const DESDE='2026-11-01';   // começo do ciclo de estudo para o concurso
const inicioDe=(modo,d)=>modo==='semana'?inicioSemana(d):d.slice(0,8)+'01';
const fimDe=(modo,ini)=>{ if(modo==='semana') return somarDias(ini,6); const d=dataDe(ini); d.setMonth(d.getMonth()+1,0); return hoje(d); };
const nomePeriodo=(modo,ini)=>modo==='semana'?`${br(ini)} a ${br(fimDe(modo,ini))}`
  :dataDe(ini).toLocaleDateString('pt-BR',{month:'long',year:'numeric'}).replace(/^./,c=>c.toUpperCase());
const datasComEstudo=()=>[...D.tempos.filter(t=>t.seg).map(t=>t.data),...D.estudos.map(e=>e.data),...D.a.map(x=>hoje(new Date(x.data)))].sort();
const numeros=r=>[r.seg&&dur(r.seg),r.q&&`${r.q} questões · ${pct(r.ac,r.q)}% de acerto`].filter(Boolean).join(' · ')||'nada registrado';
function atividades(tipos){ const l=[...tipos].sort((a,b)=>b[1]-a[1]); return l.map(([t,v])=>linhaBarra(t,v,l[0][1],dur(v))).join(''); }
function abaResultados(abas){
  const h=hoje(), datas=datasComEstudo(), modo=escolha.modo;
  let de, ate, lista=[];
  if(modo==='ciclo'){ de=datas[0]&&datas[0]<DESDE?datas[0]:DESDE; ate=h; }
  else{
    // todos os períodos desde novembro, mesmo os sem registro
    lista=[]; const desde=datas[0]&&datas[0]<DESDE?datas[0]:DESDE;
    for(let i=inicioDe(modo,desde); i<=h; i=somarDias(fimDe(modo,i),1)) lista.unshift(i);
    if(!lista.length) lista=[inicioDe(modo,h)];
    if(!lista.includes(escolha.ini)) escolha.ini=lista[0];
    de=escolha.ini; ate=fimDe(modo,de);
  }
  const r=resumoPeriodo(de,ate);
  const materias=MATERIAS.map(([nome,,l])=>{ const m={nome,seg:0,q:0,ac:0,tipos:new Map()};
    for(const [c] of l){ const x=r.ass.get(c); if(!x) continue; m.seg+=x.seg; m.q+=x.q; m.ac+=x.ac; for(const [t,v] of x.tipos) m.tipos.set(t,(m.tipos.get(t)||0)+v); }
    return m; }).filter(m=>m.seg||m.q);
  const botoes=[['semana','Semana'],['mes','Mês'],['ciclo','Ciclo completo']].map(([k,n])=>`<button data-modo="${k}" class="${modo===k?'pri':''}">${n}</button>`).join('');
  tela().innerHTML=abas+`<div class="linha">${botoes}</div>
    ${modo==='ciclo'?`<p class="suave">De ${br(de)} até hoje · prova em 14/02/2027</p>`
      :`<label>${modo==='semana'?'Escolha a semana':'Escolha o mês'}<br><select id="per">${lista.map(i=>`<option value="${i}" ${i===de?'selected':''}>${nomePeriodo(modo,i)}</option>`).join('')}</select></label>`}
    <div class="cartao">${r.seg?`<span class="grande">${dur(r.seg)}</span> estudando`:''}
      ${r.q?`<div>${r.q} questões · ${r.ac} acertos · ${r.q-r.ac} erros · <b>${pct(r.ac,r.q)}% de acerto</b></div>`:''}
      ${r.revisoes?`<div>${r.revisoes} revisões feitas</div>`:''}
      ${r.seg||r.q?'':'Nada registrado neste período.'}</div>
    ${r.tipos.size?`<div class="cartao"><b>Por atividade</b>${atividades(r.tipos)}</div>`:''}
    ${materias.length?'<h2>Por matéria</h2>':''}${materias.map(m=>`<div class="cartao materia"><div class="linha entre"><b>${esc(m.nome)}</b>${m.q?`<b>${pct(m.ac,m.q)}% de acerto</b>`:''}</div>
      <div class="suave">${[m.q&&`${m.ac} de ${m.q} questões certas`,m.seg&&`${dur(m.seg)} no total`].filter(Boolean).join(' · ')}</div>${atividades(m.tipos)}</div>`).join('')}
    ${lista.length>1?`<h2>${modo==='semana'?'Todas as semanas':'Todos os meses'}</h2>${lista.map(i=>`<button class="cartao periodo" data-ini="${i}" style="display:block;width:100%;text-align:left"><b>${nomePeriodo(modo,i)}</b><br><span class="suave">${numeros(resumoPeriodo(i,fimDe(modo,i)))}</span></button>`).join('')}`:''}`;
  tela().querySelectorAll('[data-modo]').forEach(b=>b.onclick=()=>{ escolha.modo=b.dataset.modo; escolha.ini=null; abaResultados(abas); });
  tela().querySelectorAll('[data-ini]').forEach(b=>b.onclick=()=>{ escolha.ini=b.dataset.ini; abaResultados(abas); window.scrollTo(0,0); });
  const s=document.getElementById('per'); if(s) s.onchange=()=>{ escolha.ini=s.value; abaResultados(abas); };
}
function abaPlano(abas){
  const p=plano(), seq=ciclo(), pos=p.posCiclo%seq.length;
  tela().innerHTML=abas+`<form id="f"><div class="cartao"><b>Horas disponíveis em cada dia</b>
      ${[1,2,3,4,5,6,0].map(i=>`<div class="linha entre"><span>${SEMANA[i]}</span><input type="number" name="h${i}" value="${p.horas[i]||''}" min="0" max="16" step="0.5" style="width:110px"></div>`).join('')}</div>
    <div class="cartao"><b>Revisões</b><div class="linha"><label>Intervalos (dias) <input type="text" name="int" value="${p.intervalos.join(', ')}"></label></div>
      <div class="linha"><label>Dia fixo semanal <select name="fixo"><option value="-1">não usar</option>${SEMANA.map((d,i)=>`<option value="${i}" ${p.diaFixo===i?'selected':''}>${d}</option>`).join('')}</select></label></div>
      <label class="op"><input type="checkbox" name="enc" ${p.encurtar?'checked':''}> Antecipar a próxima quando o acerto for menor que 60%</label>
      <div class="suave">Vale para as revisões agendadas daqui em diante.</div></div>
    <div class="linha"><button class="pri">Salvar</button></div></form>
    <h2>Ciclo de estudos</h2><p class="suave">Matérias alternadas pelo peso na prova, com reforço onde o acerto está baixo. O peso das específicas além de Legislação Ambiental é estimado pela quantidade de assuntos.</p>
    <div class="cartao">${seq.map((m,i)=>`<div class="lb ${i===pos?'vez':''}">${i+1}. ${esc(m.nome)}${i===pos?' ← agora':''}</div>`).join('')}</div>
    <div class="linha"><button id="pular">⏭ Pular a da vez</button></div>`;
  document.getElementById('f').onsubmit=async e=>{
    e.preventDefault(); const f=new FormData(e.target);
    const int=[...new Set(String(f.get('int')).split(/[^0-9]+/).map(Number).filter(n=>n>0&&n<366))].sort((a,b)=>a-b);
    await salvarPlano({horas:[0,1,2,3,4,5,6].map(i=>Math.max(0,+f.get('h'+i)||0)),intervalos:int.length?int:[1,7,30],diaFixo:+f.get('fixo'),encurtar:!!f.get('enc')});
    avisar('Planejamento salvo.'); abaPlano(abas);
  };
  document.getElementById('pular').onclick=async()=>{ await salvarPlano({posCiclo:pos+1}); abaPlano(abas); };
}
