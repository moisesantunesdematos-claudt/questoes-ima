/* ===== Traz os dados do app antigo ("Questões IMA"). O banco antigo é só lido: nada nele é alterado. ===== */
function converterAntigo(a){
  const qs=a.questoes||[], apelido=new Map();
  qs.forEach(q=>{ apelido.set(q.id,q.id); (q.aliases||[]).forEach(x=>apelido.set(x,q.id)); });
  const porId=new Map(qs.map(q=>[q.id,q]));
  const L={questoes:[],cadernos:[],resumos:[],marcas:[],respostas:[],tempos:[],config:[]};
  for(const q of qs){
    const {id,assunto,banca,ano,orgao,cargo,numero,enunciado,alternativas,gabarito,desatualizada,alerta,tipo}=q;
    L.questoes.push({id,assunto,banca:banca||'',ano,orgao,cargo,numero,enunciado,alternativas,gabarito,desatualizada:!!desatualizada,alerta,tipo,
      codigos:[...new Set([q.codigo,...(q.aliases||[])].filter(Boolean))]});
    if(q.revisar||q.gabaritoManual){ const m={qid:id}; if(q.revisar) m.estrela=true; if(q.gabaritoManual) m.gab={letra:q.gabaritoManual,motivo:'',data:Date.now()}; L.marcas.push(m); }
  }
  const cads=new Map();
  for(const c of [...(a.cadernos||[])].sort((x,y)=>x.criadoEm-y.criadoEm)){
    if(c.tipo==='importado'){
      const cid=idCaderno(c.nome,c.alvo||[]), nums=Object.keys(c.lotes||{}).map(Number);
      const n=cads.get(cid)||{id:cid,nome:c.nome,alvos:c.alvo||[],itens:[],lotes:[],arqs:{},totalLotes:1,criado:c.criadoEm};
      for(const i of c.itens){ const qid=apelido.get(i.qid)||i.qid; if(!n.itens.some(x=>x.qid===qid)) n.itens.push({qid,lote:i.lote||1,ordem:i.ordem||0}); }
      nums.forEach(l=>{ if(!n.lotes.includes(l)) n.lotes.push(l); n.arqs[l]={arquivo:c.lotes[l].arquivo,em:c.lotes[l].em}; });
      n.totalLotes=Math.max(n.totalLotes,c.totalLotes||0,...nums);
      cads.set(cid,n);
    }else cads.set(c.id,{id:c.id,nome:c.nome,alvos:c.alvo||[],itens:c.itens.map((i,k)=>({qid:apelido.get(i.qid)||i.qid,lote:1,ordem:k})),lotes:[1],totalLotes:1,personalizado:true,criado:c.criadoEm});
  }
  L.cadernos=[...cads.values()];
  const resumos=new Map();
  for(const r of [...(a.resumos||[])].sort((x,y)=>(x.importadoEm||0)-(y.importadoEm||0))){
    const qid=apelido.get(r.qid)||r.qid, refs={};
    for(const [n,id] of Object.entries(r.refs||{})) refs[n]=apelido.get(id)||id;
    resumos.set(qid,{...r,qid,refs});      // o mais novo vale
  }
  L.resumos=[...resumos.values()];
  const tempos=new Map();
  for(const t of a.tentativas||[]){
    const qid=apelido.get(t.qid)||t.qid, q=porId.get(qid);
    L.respostas.push({n:t.id,qid,letra:t.resposta,chute:false,data:t.ts,caderno:t.cadernoId});
    if(q&&t.tempoMs){ const id=`${t.dia}|${q.assunto}|a-${q.assunto}`, x=tempos.get(id)||{id,data:t.dia,assunto:q.assunto,caderno:'a-'+q.assunto,ms:0}; x.ms+=t.tempoMs; tempos.set(id,x); }
  }
  L.tempos=[...tempos.values()].map(({ms,...x})=>({...x,seg:Math.round(ms/1000)}));
  const meta=Object.fromEntries((a.meta||[]).map(m=>[m.k,m.v]));
  if(meta.ultimoBackup) L.config.push({chave:'backup',valor:Date.parse(meta.ultimoBackup)});
  return L;
}
function lerBancoAntigo(){
  return new Promise((ok,erro)=>{
    const r=indexedDB.open('ima-questoes');
    r.onerror=()=>erro(r.error);
    r.onupgradeneeded=()=>r.transaction.abort();      // não existe: não cria
    r.onsuccess=async()=>{
      try{
        const db=r.result, dados={};
        for(const n of ['questoes','cadernos','tentativas','resumos','meta'])
          dados[n]=db.objectStoreNames.contains(n)?await pedido(db.transaction(n).objectStore(n).getAll()):[];
        db.close(); ok(dados);
      }catch(e){ erro(e); }
    };
  });
}
async function migrar(){
  if(await pegar('config','migrado') || (await todos('questoes')).length) return;
  if(!(await indexedDB.databases()).some(d=>d.name==='ima-questoes')) return;
  document.getElementById('tela').innerHTML='<div class="cartao">Trazendo suas questões, resumos e respostas do app antigo… não feche.</div>';
  const antigo=await lerBancoAntigo();
  if(!antigo.questoes.length&&!antigo.resumos.length) return;
  const L=converterAntigo(antigo);
  let tema=null,fonte=null; try{ tema=localStorage.getItem('tema'); fonte=+localStorage.getItem('fonte'); }catch{}
  if(tema) L.config.push({chave:'tema',valor:tema==='dark'?'escuro':'claro'});
  if(fonte) L.config.push({chave:'fonte',valor:fonte});
  L.config.push({chave:'migrado',valor:{em:Date.now(),questoes:L.questoes.length,resumos:L.resumos.length,respostas:L.respostas.length}});
  // tudo numa transação só: ou vem tudo, ou nada
  await transacao(Object.entries(L).flatMap(([n,l])=>l.map(v=>[n,v])));
}
