/* ===== Importação de questões (JSON) e resumos (Markdown) ===== */
const norm = s => String(s??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
function hash(s){ let a=2166136261,b=5381; for(const c of s){ a=Math.imul(a^c.codePointAt(0),16777619)>>>0; b=(Math.imul(b,33)^c.codePointAt(0))>>>0; } return a.toString(36)+b.toString(36); }
const chaveProva = q => (q.banca&&q.ano&&q.orgao&&q.cargo&&q.numero!=null) ? norm([q.banca,q.ano,q.orgao,q.cargo,q.numero].join('|')) : null;
const chaveTexto = q => norm(q.enunciado)+'|'+Object.values(q.alternativas).map(norm).join('|')+'|'+q.gabarito;

/* Acha todos os objetos JSON dentro de um texto qualquer (com conversa em volta). */
function extrairJSON(texto){
  const blocos=[], falhas=[];
  let ini=-1, prof=0, emTexto=false, esc=false;
  for(let i=0;i<texto.length;i++){
    const c=texto[i];
    if(emTexto){ if(esc) esc=false; else if(c==='\\') esc=true; else if(c==='"') emTexto=false; continue; }
    if(c==='"' && prof) emTexto=true;
    else if(c==='{'){ if(!prof) ini=i; prof++; }
    else if(c==='}' && prof){ if(!--prof){
      const t=texto.slice(ini,i+1);
      try{ const o=JSON.parse(t.replace(/,\s*([}\]])/g,'$1')); if(o.questoes) blocos.push(o); }
      catch(e){ if(/"questoes"/.test(t)) falhas.push(e.message); }
    } }
  }
  if(prof && /"questoes"/.test(texto.slice(ini))) falhas.push('bloco incompleto (texto cortado)');
  return {blocos,falhas};
}

const limpo = v => { const t=v==null?'':String(v).trim(); return t&&!/^(null|none|-)$/i.test(t)?t:null; };
function validar(q){
  const assunto=String(q.assunto??'').trim().toUpperCase();
  if(!ASSUNTOS[assunto]) return 'assunto desconhecido: '+(assunto||'vazio');
  if(!String(q.enunciado??'').trim()) return 'sem enunciado';
  const alts={};
  if(Array.isArray(q.alternativas)) q.alternativas.forEach((v,i)=>alts['ABCDE'[i]||'Z']=v);
  else for(const [k,v] of Object.entries(q.alternativas||{})) alts[String(k).trim().toUpperCase().replace(/[^A-Z]/g,'')]=v;
  let letras=Object.keys(alts).sort().join('');
  const vals=Object.values(alts).map(norm);
  const ce=letras==='CE'||letras==='CERTOERRADO'||(vals.length===2&&vals.includes('certo')&&vals.includes('errado'));
  let alternativas;
  if(ce){ alternativas={C:'Certo',E:'Errado'}; letras='CE'; }
  else{
    if(letras!=='ABCD'&&letras!=='ABCDE') return 'precisa ter alternativas A–D, A–E ou Certo/Errado';
    alternativas={};
    for(const l of letras){ const t=String(alts[l]??'').trim(); if(!t) return `alternativa ${l} vazia`; alternativas[l]=t; }
  }
  let gab=String(q.gabarito??'').trim().toUpperCase();
  if(ce&&(gab==='CERTO'||gab==='ERRADO')) gab=gab[0];
  if(!alternativas[gab]) return 'gabarito inválido: '+(gab||'vazio');
  return {codigo:limpo(q.codigo), assunto, banca:limpo(q.banca)||'', ano:parseInt(q.ano,10)||null,
    orgao:limpo(q.orgao), cargo:limpo(q.cargo), numero:parseInt(q.numero,10)||null, enunciado:String(q.enunciado).trim(),
    alternativas, gabarito:gab, tipo:ce?'ce':'me', desatualizada:!!q.desatualizada, alerta:limpo(q.alerta)};
}
/* Nome do caderno: mesma regra do app antigo, para os lotes novos caírem no mesmo caderno. */
const normCad = s => String(s??'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'')
  .replace(/[\/_·•,\-–—:*?"<>|\\]+/g,' ').replace(/\s+/g,' ').trim();
function nomeCaderno(bloco, alvos){
  const nome=String(bloco.caderno||'').trim().replace(/\s+/g,' ');
  if(alvos.length>1) return nome||'Caderno misto';
  const a=ASSUNTOS[alvos[0]]; if(!a) return nome||'Caderno sem nome';
  const curta=a.materia.replace(/^Agronomia – /,''), semAssunto=alvos[0]==='LP';
  const prefixo=semAssunto?`IMA · ${a.materia}`:`IMA · ${curta} · ${a.nome}`;
  if(!nome) return prefixo;
  if(nome.includes(a.nome)&&!nome.includes('_')) return nome;
  const conhecidas=new Set(['ima',normCad(a.materia),normCad(curta),normCad(a.nome)]);
  const sufixo=nome.split(/\s*[·•]\s*/).filter(p=>p&&!conhecidas.has(normCad(p))).map(p=>p.replace(/(\d)_(\d)/g,'$1/$2')).join(' · ');
  return sufixo?`${prefixo} · ${sufixo}`:prefixo;
}
const idCaderno = (nome,alvos) => hash(normCad(nome)+'|'+[...alvos].sort().join(','));

async function importarQuestoes(textos){
  const rel={importadas:0,existentes:0,recusadas:[],faltam:[],cadernos:new Set()};
  const blocos=[];
  for(const [origem,texto] of textos){
    const r=extrairJSON(texto);
    r.blocos.forEach(b=>b._arquivo=origem);
    blocos.push(...r.blocos);
    r.falhas.forEach(f=>rel.recusadas.push(`${origem}: JSON ilegível (${f})`));
    if(!r.blocos.length && !r.falhas.length) rel.recusadas.push(`${origem}: nenhum bloco de questões`);
  }
  const questoes=new Map((await todos('questoes')).map(q=>[q.id,q]));
  const excluidas=new Set((await pegar('config','excluidas'))?.valor||[]);   // questões que o usuário apagou não voltam
  const porCodigo=new Map(), porProva=new Map(), porTexto=new Map();
  const indexar=q=>{ (q.codigos||[]).forEach(c=>porCodigo.set(c,q.id)); if(chaveProva(q)) porProva.set(chaveProva(q),q.id); porTexto.set(chaveTexto(q),q.id); };
  questoes.forEach(indexar);
  const cadernos=new Map((await todos('cadernos')).map(c=>[c.id,c]));
  const novas=[], tocados=new Set(), apelidos=[];
  const nLote=b=>{ const m=String(b.lote??'').match(/(\d+)\s*(?:\/|_|-|de)\s*(\d+)/i); return m?[+m[1],+m[2]]:[parseInt(b.lote,10)||1,1]; };
  blocos.sort((a,b)=>(nLote(a)[0]||1)-(nLote(b)[0]||1));
  for(const b of blocos){
    // no v3 (Kauan Estuda) os códigos têm outro significado
    if(b.formato==='ima-questoes-v3'){ rel.recusadas.push(`${b.caderno||'Bloco sem nome'}: este arquivo é do Kauan Estuda (v3) e não entra aqui`); continue; }
    let alvos=[].concat(b.assunto_alvo||[]).map(s=>String(s).trim().toUpperCase()).filter(x=>ASSUNTOS[x]);
    if(!alvos.length){ const n={}; (b.questoes||[]).forEach(q=>{ const c=String(q?.assunto??'').trim().toUpperCase(); if(ASSUNTOS[c]) n[c]=(n[c]||0)+1; });
      const top=Object.entries(n).sort((x,y)=>y[1]-x[1])[0]; if(top) alvos=[top[0]]; }
    const nome=nomeCaderno(b,alvos);
    const cid=idCaderno(nome,alvos);
    const [lote=1,total=1]=nLote(b);
    const cad=cadernos.get(cid)||{id:cid,nome,alvos,itens:[],lotes:[],totalLotes:1,criado:Date.now()};
    let usados=0;
    (b.questoes||[]).forEach((orig,i)=>{
      const q=validar(orig);
      if(typeof q==='string'){ rel.recusadas.push(`${nome}, questão ${orig.ordem??i+1}: ${q}`); return; }
      if(q.codigo && excluidas.has(q.codigo)) return;
      let id = q.codigo && porCodigo.get(q.codigo);
      for(const cand of [chaveProva(q)&&porProva.get(chaveProva(q)), porTexto.get(chaveTexto(q))]){
        if(id || !cand) continue;
        const o=questoes.get(cand);
        // dois códigos diferentes com textos diferentes são questões diferentes
        if(q.codigo && o.codigos?.length && norm(o.enunciado)!==norm(q.enunciado)) continue;
        id=cand;
      }
      if(id){
        rel.existentes++;
        const o=questoes.get(id);
        if(q.codigo && !(o.codigos||=[]).includes(q.codigo)){ o.codigos.push(q.codigo); indexar(o); novas.push(o); }
        if(q.codigo && q.codigo!==id) apelidos.push([q.codigo,id]);
      }else{
        id=q.codigo || 'k'+hash(chaveProva(q) || chaveTexto(q));
        while(questoes.has(id)) id+='x';
        const o={...q,id,codigos:q.codigo?[q.codigo]:[]};
        delete o.codigo;
        questoes.set(id,o); indexar(o); novas.push(o); rel.importadas++;
      }
      if(!cad.itens.some(x=>x.qid===id)) cad.itens.push({qid:id,lote,ordem:Number(orig.ordem)||i+1});
      usados++;
    });
    if(!usados) continue;
    if(!cad.lotes.includes(lote)) cad.lotes.push(lote);
    (cad.arqs||={})[lote]={arquivo:b._arquivo,em:Date.now()};
    cad.totalLotes=Math.max(cad.totalLotes,total||1);
    cadernos.set(cid,cad); tocados.add(cid);
  }
  // resumo que chegou antes, ligado ao código da repetida, passa para a questão que ficou
  const resumos=new Map((await todos('resumos')).map(r=>[r.qid,r])), mover=[];
  for(const [codigo,id] of apelidos){ const r=resumos.get(codigo);
    if(r && !resumos.has(id)){ resumos.set(id,r); resumos.delete(codigo); mover.push(['resumos',{...r,qid:id}],['resumos',codigo,true]); } }
  await transacao([...novas.map(q=>['questoes',q]), ...[...tocados].map(c=>['cadernos',cadernos.get(c)]), ...mover]);
  tocados.forEach(id=>{
    const c=cadernos.get(id); rel.cadernos.add(c.nome);
    const falta=Array.from({length:c.totalLotes},(_,i)=>i+1).filter(n=>!c.lotes.includes(n));
    if(falta.length) rel.faltam.push(`${c.nome}: falta o lote ${falta.map(n=>n+'/'+c.totalLotes).join(', ')}`);
  });
  return rel;
}

/* ===== Resumos ===== */
const CAB_RESUMO=/^(?:quest[ãa]o\s*(?:n[º°o.]?\s*)?(\d+)\s*[:.\-–—]?\s*)?\[\s*([^\]\s]+)\s*\]\s*[\-–—−:|·.]*\s*gabarito\s*[:\-–—]?\s*(certo|errado|[a-e])\b/i;
const semMarca = l => l.replace(/\*\*/g,'').replace(/^\s*(?:#{1,6}|>)\s*/,'').trim();
const letraGab = s => /^certo$/i.test(s)?'C':/^errado$/i.test(s)?'E':s.toUpperCase();
function lerResumos(texto){
  const blocos=[]; let bloco=null, atual=null;
  for(const bruta of texto.replace(/\r/g,'').split('\n')){
    const l=semMarca(bruta); let m;
    if((m=l.match(/^(assunto|caderno)\s*:\s*(.+)$/i))){ bloco={contexto:`${m[1][0].toUpperCase()+m[1].slice(1).toLowerCase()}: ${m[2].trim()}`,itens:[]}; blocos.push(bloco); atual=null; continue; }
    if((m=l.match(CAB_RESUMO))){
      if(!bloco){ bloco={contexto:'',itens:[]}; blocos.push(bloco); }
      atual={num:m[1]?+m[1]:null,qid:m[2],gabarito:letraGab(m[3]),linhas:[]}; bloco.itens.push(atual); continue;
    }
    if(atual && !/^\s*-{3,}\s*$/.test(bruta)) atual.linhas.push(bruta);
  }
  return blocos.flatMap(b=>{
    const porNum={}; b.itens.forEach((it,i)=>{ porNum[i+1]=it.qid; }); b.itens.forEach(it=>{ if(it.num) porNum[it.num]=it.qid; });
    return b.itens.map(it=>{
      const texto=it.linhas.join('\n').trim(), refs={};
      for(const m of texto.matchAll(/quest[ãa]o\s+(\d+)/gi)) if(porNum[+m[1]]) refs[+m[1]]=porNum[+m[1]];
      return {qid:it.qid,gabarito:it.gabarito,texto,tema:(texto.split('\n')[0]||'').replace(/\*\*/g,'').trim(),refs,contexto:b.contexto};
    });
  }).filter(r=>r.texto);
}
async function importarResumos(textos){
  const rel={ligados:0,semQuestao:0,repetidos:0,divergentes:[]};
  const questoes=await todos('questoes');
  const porId=new Map(); questoes.forEach(q=>{ porId.set(q.id,q); (q.codigos||[]).forEach(c=>porId.set(c,q)); });
  const atuais=new Map((await todos('resumos')).map(r=>[r.qid,r]));
  const gravarR=new Map();
  for(const [,texto] of textos) for(const r of lerResumos(texto)){
    const q=porId.get(r.qid);
    if(q) r.qid=q.id;
    for(const [n,id] of Object.entries(r.refs)) r.refs[n]=porId.get(id)?.id||id;
    if(atuais.get(r.qid)?.texto===r.texto){ rel.repetidos++; continue; }
    r.importadoEm=Date.now(); atuais.set(r.qid,r); gravarR.set(r.qid,r);
    if(!q) rel.semQuestao++; else { rel.ligados++; if(q.gabarito!==r.gabarito) rel.divergentes.push(q.id); }
  }
  await transacao([...gravarR.values()].map(r=>['resumos',r]));
  return rel;
}
async function importarTexto(textos){
  const js=textos.filter(([,t])=>/"questoes"/.test(t));
  const md=textos.filter(([,t])=>t.split('\n').some(l=>CAB_RESUMO.test(semMarca(l))));
  const rq=js.length?await importarQuestoes(js):null;
  const rr=md.length?await importarResumos(md):null;
  const nada=textos.filter(t=>!js.includes(t)&&!md.includes(t)).map(t=>t[0]);
  return {rq,rr,nada};
}
