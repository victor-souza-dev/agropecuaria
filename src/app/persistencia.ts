// persistencia.ts — persistência da DEMO em IndexedDB puro (API nativa, ZERO dependências
// novas). Store único "mundo" com UM registro { seedVersion, salvoEm, estado } contendo as
// fatias de ESTADO DE MUNDO do protótipo (nunca estado de UI: abas, modais, toasts, steps,
// loading, busca/filtros). Tolerante a falhas: IndexedDB indisponível/bloqueado (modo
// privado, quota) → toda operação devolve null/false e o protótipo segue no comportamento
// atual (seeds em memória) — sem erro não tratado no console.
//
// seedVersion: constante em código. Se o registro persistido tiver seedVersion diferente da
// vigente, é DESCARTADO e o mundo re-semeia — protege o cliente contra seeds velhos quando
// editamos os seeds de demonstração.

export const SEED_VERSION = "demo-2026-12-07-a";

const DB_NAME = "rastreabilidade-brincos";
const DB_VERSION = 1;
const STORE = "mundo";
const REGISTRO_ID = "mundo-atual";

export type RegistroMundo = {
  seedVersion: string;
  salvoEm: string;
  /** Fatias de estado de mundo — chaves definidas pelo Prototype (composeEstadoMundo) */
  estado: Record<string, unknown>;
};

// Conexão única reutilizada; em qualquer falha o cache é descartado e a próxima chamada
// tenta reabrir (IndexedDB pode ficar indisponível no meio da sessão — modo privado).
let dbCache: IDBDatabase | null = null;

function bancoDisponivel(): boolean {
  try {
    return typeof indexedDB !== "undefined" && indexedDB !== null;
  } catch {
    return false;
  }
}

function abrirBanco(): Promise<IDBDatabase> {
  if (dbCache) return Promise.resolve(dbCache);
  return new Promise((resolve, reject) => {
    const pedido = indexedDB.open(DB_NAME, DB_VERSION);
    pedido.onupgradeneeded = () => {
      const db = pedido.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    pedido.onsuccess = () => {
      dbCache = pedido.result;
      // O browser pode invalidar a conexão (eviction/modo privado) — descarta o cache
      pedido.result.onclose = () => {
        dbCache = null;
      };
      resolve(pedido.result);
    };
    pedido.onerror = () => reject(pedido.error ?? new Error("IndexedDB indisponível"));
    pedido.onblocked = () => reject(new Error("IndexedDB bloqueado"));
  });
}

// structuredClone com fallback JSON — os estados são dados simples (arrays/objetos/strings)
export function clonarProfundo<T>(valor: T): T {
  try {
    if (typeof structuredClone === "function") return structuredClone(valor);
  } catch {
    /* cai no fallback */
  }
  return JSON.parse(JSON.stringify(valor)) as T;
}

/** Lê o registro do mundo — null se não há registro OU se IndexedDB não está disponível */
export async function carregarMundo(): Promise<RegistroMundo | null> {
  if (!bancoDisponivel()) return null;
  try {
    const db = await abrirBanco();
    return await new Promise<RegistroMundo | null>((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const pedido = tx.objectStore(STORE).get(REGISTRO_ID);
      tx.oncomplete = () => resolve((pedido.result as RegistroMundo | undefined) ?? null);
      tx.onerror = () => reject(tx.error ?? new Error("Falha ao ler o mundo"));
      tx.onabort = () => reject(tx.error ?? new Error("Leitura abortada"));
    });
  } catch {
    return null;
  }
}

/** Grava o estado do mundo com a seedVersion vigente — false se IndexedDB indisponível */
export async function salvarMundo(estado: Record<string, unknown>): Promise<boolean> {
  if (!bancoDisponivel()) return false;
  try {
    const db = await abrirBanco();
    const registro: RegistroMundo = {
      seedVersion: SEED_VERSION,
      salvoEm: new Date().toISOString(),
      estado,
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(registro, REGISTRO_ID);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Falha ao salvar o mundo"));
      tx.onabort = () => reject(tx.error ?? new Error("Gravação abortada"));
    });
    return true;
  } catch {
    return false;
  }
}

/** Limpa o mundo (usado pelo "Reiniciar demonstração" e pelo descarte de seedVersion velha) */
export async function limparMundo(): Promise<boolean> {
  if (!bancoDisponivel()) return false;
  try {
    const db = await abrirBanco();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Falha ao limpar o mundo"));
      tx.onabort = () => reject(tx.error ?? new Error("Limpeza abortada"));
    });
    return true;
  } catch {
    return false;
  }
}
