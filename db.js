/* Banco local (IndexedDB). Atualizações só podem CRIAR tabelas, nunca apagar. */
const LOJAS = {
  questoes:'id', cadernos:'id', resumos:'qid', marcas:'qid', config:'chave', tempos:'id',
  respostas:'+', flashcards:'+',
  // já criadas para as próximas etapas
  estudos:'+', revisoes:'+', leis:'id', anotacoes:'+', links:'+', favoritos:'id'
};
let BD;
function abrirBD(){
  return new Promise((ok,erro)=>{
    const r = indexedDB.open('moises-estuda',1);
    r.onupgradeneeded = () => {
      for(const [nome,chave] of Object.entries(LOJAS))
        if(!r.result.objectStoreNames.contains(nome))
          r.result.createObjectStore(nome, chave==='+' ? {keyPath:'n',autoIncrement:true} : {keyPath:chave});
    };
    r.onsuccess = () => { BD = r.result; ok(); };
    r.onerror = () => erro(r.error);
  });
}
const pedido = r => new Promise((ok,erro)=>{ r.onsuccess=()=>ok(r.result); r.onerror=()=>erro(r.error); });
const loja = (n,modo='readonly') => BD.transaction(n,modo).objectStore(n);
const MEMORIA={}, MEMORIZAR=['questoes','cadernos','resumos'];
const esquecer = n => delete MEMORIA[n];
const todos = async n => {
  if(!MEMORIZAR.includes(n)) return pedido(loja(n).getAll());
  MEMORIA[n] ||= pedido(loja(n).getAll());
  return (await MEMORIA[n]).slice();
};
const pegar = (n,k) => pedido(loja(n).get(k));
const gravar = (n,v) => { esquecer(n); return pedido(loja(n,'readwrite').put(v)); };
const apagar = (n,k) => { esquecer(n); return pedido(loja(n,'readwrite').delete(k)); };
/* Grava várias tabelas numa única transação: ou tudo, ou nada. */
function transacao(operacoes, limpar=[]){
  return new Promise((ok,erro)=>{
    const nomes = [...new Set([...limpar, ...operacoes.map(o=>o[0])])];
    if(!nomes.length) return ok();
    nomes.forEach(esquecer);
    const t = BD.transaction(nomes,'readwrite');
    limpar.forEach(n=>t.objectStore(n).clear());
    operacoes.forEach(([n,v,del])=> del ? t.objectStore(n).delete(v) : t.objectStore(n).put(v));
    t.oncomplete = ok; t.onerror = () => erro(t.error); t.onabort = () => erro(t.error);
  });
}
