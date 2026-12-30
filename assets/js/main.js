// ============================================================
// SISTEMA 15º BBM — JS PRINCIPAL
// ============================================================

// Esconde o conteúdo até confirmar o login (evita "piscar" dados protegidos).
// Páginas de login/troca de senha não são ocultadas. Fallback revela em 6s.
(function () {
  if (!/(login|trocar-senha)\.html/.test(location.pathname)) {
    document.documentElement.style.visibility = 'hidden';
    setTimeout(() => { document.documentElement.style.visibility = ''; }, 6000);
  }
})();

// --- PWA: manifest + service worker (app instalável) ---
(function () {
  const ROOT = location.pathname.includes('/modulos/') ? '../../' : './';
  if (!document.querySelector('link[rel="manifest"]')) {
    const l = document.createElement('link');
    l.rel = 'manifest'; l.href = ROOT + 'manifest.webmanifest';
    document.head.appendChild(l);
  }
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register(ROOT + 'sw.js').catch(() => {}));
  }
})();

// --- Rótulos das tabelas no mobile (cada célula mostra o nome da coluna) ---
function bbmRotularTabelas(root) {
  (root || document).querySelectorAll('.table-wrap table').forEach(t => {
    const ths = [...t.querySelectorAll('thead th')].map(th => th.textContent.trim());
    if (!ths.length) return;
    t.querySelectorAll('tbody tr').forEach(tr => {
      const cells = [...tr.children];
      cells.forEach((td, i) => {
        if (td.colSpan > 1 || cells.length === 1) { td.setAttribute('data-label', ''); return; }
        td.setAttribute('data-label', ths[i] || '');
      });
    });
  });
}
(function () {
  let agendado = false;
  const run = () => { agendado = false; bbmRotularTabelas(); };
  const obs = new MutationObserver(() => { if (!agendado) { agendado = true; requestAnimationFrame(run); } });
  document.addEventListener('DOMContentLoaded', () => {
    bbmRotularTabelas();
    obs.observe(document.body, { childList: true, subtree: true });
  });
})();

document.addEventListener('DOMContentLoaded', () => {

  // --- DATA/HORA ---
  const formatDate = () => {
    const now = new Date();
    const opts = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
    return now.toLocaleDateString('pt-BR', opts);
  };

  const el = (id) => document.getElementById(id);

  if (el('topbarDate')) el('topbarDate').textContent = formatDate();
  if (el('heroDate')) {
    const now = new Date();
    el('heroDate').innerHTML =
      `<strong>${now.toLocaleDateString('pt-BR', { weekday:'long' })}</strong><br>
       ${now.toLocaleDateString('pt-BR', { day:'2-digit', month:'long', year:'numeric' })}<br>
       ${now.toLocaleTimeString('pt-BR', { hour:'2-digit', minute:'2-digit' })}`;
  }

  // Atualiza hora a cada minuto
  setInterval(() => {
    if (el('topbarDate')) el('topbarDate').textContent = formatDate();
    if (el('heroDate')) {
      const now = new Date();
      el('heroDate').innerHTML =
        `<strong>${now.toLocaleDateString('pt-BR', { weekday:'long' })}</strong><br>
         ${now.toLocaleDateString('pt-BR', { day:'2-digit', month:'long', year:'numeric' })}<br>
         ${now.toLocaleTimeString('pt-BR', { hour:'2-digit', minute:'2-digit' })}`;
    }
  }, 60000);

  // --- SIDEBAR TOGGLE (mobile) com backdrop e bloqueio de scroll ---
  const sidebar = document.getElementById('sidebar');
  const menuToggle = document.getElementById('menuToggle');
  if (menuToggle && sidebar) {
    // cria backdrop dinamicamente (não precisa estar no HTML de cada página)
    let backdrop = document.querySelector('.sidebar-backdrop');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.className = 'sidebar-backdrop';
      document.body.appendChild(backdrop);
    }
    const abrir = () => {
      sidebar.classList.add('open');
      backdrop.classList.add('show');
      document.body.style.overflow = 'hidden';
      menuToggle.setAttribute('aria-expanded', 'true');
    };
    const fechar = () => {
      sidebar.classList.remove('open');
      backdrop.classList.remove('show');
      document.body.style.overflow = '';
      menuToggle.setAttribute('aria-expanded', 'false');
    };
    menuToggle.setAttribute('aria-expanded', 'false');
    menuToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      sidebar.classList.contains('open') ? fechar() : abrir();
    });
    backdrop.addEventListener('click', fechar);
    // fecha ao tocar num link do menu
    sidebar.querySelectorAll('.nav-item').forEach(a => a.addEventListener('click', fechar));
    // fecha com ESC e ao voltar pro desktop
    document.addEventListener('keydown', e => { if (e.key === 'Escape') fechar(); });
    window.addEventListener('resize', () => { if (window.innerWidth > 768) fechar(); });
  }

  // --- MARK ACTIVE NAV ---
  const path = window.location.pathname;
  document.querySelectorAll('.nav-item').forEach(a => {
    if (path.includes(a.getAttribute('href').replace('../','').replace('index.html','')))
      a.classList.add('active');
  });

  // --- STATS (lê do localStorage) ---
  const stats = {
    statViaturas: 'viaturas',
    statEscala:   'escala',
    statMirins:   'mirins',
    statOS:       'os_abertas',
  };

  Object.entries(stats).forEach(([domId, key]) => {
    const elem = el(domId);
    if (!elem) return;
    const data = JSON.parse(localStorage.getItem('bbm_' + key) || '[]');
    elem.textContent = Array.isArray(data) ? data.length : '—';
  });

});

// ============================================================
// UTILITÁRIOS GLOBAIS
// ============================================================

window.BBM = {

  toast(msg, type = 'ok') {
    let container = document.querySelector('.toast-container');
    if (!container) {
      container = document.createElement('div');
      container.className = 'toast-container';
      document.body.appendChild(container);
    }
    const t = document.createElement('div');
    t.className = 'toast' + (type === 'error' ? ' error' : '');
    t.textContent = msg;
    container.appendChild(t);
    setTimeout(() => t.remove(), 3200);
  },

  openModal(id) {
    const m = document.getElementById(id);
    if (m) m.classList.add('open');
  },

  closeModal(id) {
    const m = document.getElementById(id);
    if (m) m.classList.remove('open');
  },

  // ---------- CAMADA DE DADOS (localStorage + nuvem) ----------
  _cache: {},                 // cache em memória das coleções na nuvem
  _cloudFail: {},             // coleções que caíram para localStorage (tabela ausente/erro)
  // Retrato (id -> JSON) do que já está na nuvem. Guardado como texto de
  // propósito: load() e refresh() devolvem o próprio array do _cache, então
  // quem altera um item no lugar (lista[i] = {...}) altera o cache junto —
  // comparar referências não detectaria mudança nenhuma.
  _snap: {},

  _snapDe(lista) {
    return new Map((lista || []).map(x => [x.id, JSON.stringify(x)]));
  },

  // mapeia a chave do app para (módulo, coleção) na nuvem; null = fica no localStorage
  _keyMap(key) {
    if (key && key.indexOf('mirim_') === 0) return { modulo: 'bombeiro-mirim', colecao: key.slice(6) };
    if (key && key.indexOf('dat_') === 0) return { modulo: 'dat', colecao: key.slice(4) };
    if (key && key.indexOf('escala_') === 0) return { modulo: 'escala', colecao: key.slice(7) };
    if (key && key.indexOf('estrutura_') === 0) return { modulo: 'estrutura', colecao: key.slice(10) };
    if (key && key.indexOf('viaturas_') === 0) return { modulo: 'viaturas', colecao: key.slice(9) };
    if (key && key.indexOf('almoxarifado_') === 0) return { modulo: 'almoxarifado', colecao: key.slice(13) };
    if (key && key.indexOf('permutas_') === 0) return { modulo: 'permutas', colecao: key.slice(9) };
    if (key && key.indexOf('operacional_') === 0) return { modulo: 'operacional', colecao: key.slice(12) };
    if (key && key.indexOf('taf_') === 0) return { modulo: 'taf', colecao: key.slice(4) };
    return null;
  },

  // pré-carrega coleções da nuvem antes de a página renderizar
  async ready(keys, cb) {
    await this.initAuth();
    // Carrega todas as coleções EM PARALELO (antes era em série, uma após a outra).
    const sb = await this.sb().catch(() => null);
    await Promise.all((keys || []).map(async (k) => {
      const map = this._keyMap(k);
      if (!map) return;
      try {
        if (!sb) throw new Error('sem conexão');
        const { data, error } = await sb.from('app_dados').select('dados')
          .eq('modulo', map.modulo).eq('colecao', map.colecao);
        if (error) throw error;
        this._cache[k] = (data || []).map(r => r.dados);
        this._snap[k] = this._snapDe(this._cache[k]);
      } catch (e) {
        // tabela ainda não criada ou sem acesso → usa localStorage para não quebrar
        this._cloudFail[k] = true;
        try { this._cache[k] = JSON.parse(localStorage.getItem('bbm_' + k)) || []; }
        catch { this._cache[k] = []; }
        this._snap[k] = new Map(); // nada confirmado na nuvem
      }
    }));
    if (cb) cb();
  },

  // rebusca uma coleção da nuvem e mantém o cache coerente.
  // usar sempre que a página precisar de dados frescos — nunca consultar
  // o Supabase por fora, senão _cache fica defasado e o _sync deixa de apagar.
  async refresh(key) {
    const map = this._keyMap(key);
    if (!map) return this.load(key);
    try {
      const sb = await this.sb();
      const { data, error } = await sb.from('app_dados').select('dados')
        .eq('modulo', map.modulo).eq('colecao', map.colecao);
      if (error) throw error;
      this._cache[key] = (data || []).map(r => r.dados);
      this._snap[key] = this._snapDe(this._cache[key]);
      delete this._cloudFail[key]; // nuvem respondeu: volta a sincronizar
      return this._cache[key];
    } catch (e) {
      return this.load(key);
    }
  },

  save(key, data) {
    const map = this._keyMap(key);
    if (!map || this._cloudFail[key]) {
      localStorage.setItem('bbm_' + key, JSON.stringify(data));
      if (map) this._cache[key] = data;
      return Promise.resolve({ ok: false, local: true });
    }
    this._cache[key] = data;
    // sincroniza com a nuvem; retorna promise para o chamador tratar erros
    return this._sync(key, map, data)
      .then(() => ({ ok: true }))
      .catch(e => ({ ok: false, error: e }));
  },

  async _sync(key, map, data) {
    const sb = await this.sb();
    const antes = this._snap[key] || new Map();
    const novoIds = new Set(data.map(x => x.id));
    // Envia só o que mudou. Reenviar a coleção inteira a cada gravação faz o
    // request crescer com o total de dados — um único registro grande (uma
    // foto pesada, p.ex.) estoura o limite e derruba TODAS as gravações,
    // inclusive as de quem não tem nada a ver com ele.
    const alterados = data.filter(x => antes.get(x.id) !== JSON.stringify(x));
    const rows = alterados.map(x => ({
      modulo: map.modulo, colecao: map.colecao, item_id: x.id,
      dados: x, atualizado: new Date().toISOString(),
    }));
    if (rows.length) {
      const { error } = await sb.from('app_dados').upsert(rows, { onConflict: 'modulo,colecao,item_id' });
      if (error) throw error;
    }
    const remover = [...antes.keys()].filter(id => !novoIds.has(id));
    for (const id of remover) {
      const { error } = await sb.from('app_dados').delete()
        .eq('modulo', map.modulo).eq('colecao', map.colecao).eq('item_id', id);
      if (error) throw error;
    }
    // só depois da nuvem confirmar o retrato passa a valer
    this._snap[key] = this._snapDe(data);
  },

  load(key) {
    const map = this._keyMap(key);
    if (map && !this._cloudFail[key]) return this._cache[key] || [];
    try { return JSON.parse(localStorage.getItem('bbm_' + key)) || []; }
    catch { return []; }
  },

  generateId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  },

  formatDate(str) {
    if (!str) return '—';
    const [y, m, d] = str.split('-');
    return `${d}/${m}/${y}`;
  },

  // Padroniza nomes próprios: "MARIA DE LOURDES" -> "Maria de Lourdes"
  padronizarNome(nome) {
    if (!nome) return '';
    const minusculas = ['de','da','do','das','dos','e','di','du','del','von','van'];
    return nome.toLowerCase().trim().replace(/\s+/g, ' ').split(' ').map((p, i) => {
      if (!p) return p;
      if (i > 0 && minusculas.includes(p)) return p;
      // mantém apóstrofos e hífens com capitalização correta (ex: d'Avila, Maria-Clara)
      return p.replace(/(^|['\-])([a-zà-ÿ])/g, (m, sep, ch) => sep + ch.toUpperCase());
    }).join(' ');
  },

  // ===================== CONTROLE DE ACESSO =====================
  MODULOS_SIS: [
    { key:'viaturas',       label:'Viaturas' },
    { key:'almoxarifado',   label:'Patrimônio' },
    { key:'escala',         label:'Escala de Serviço' },
    { key:'operacional',    label:'Livro de Serviço Operacional' },
    { key:'permutas',       label:'Permutas de Serviço' },
    { key:'taf',            label:'TAF — Aptidão Física' },
    { key:'bombeiro-mirim', label:'Bombeiro Mirim' },
    { key:'estrutura',      label:'Estrutura Interna' },
    { key:'manutencao',     label:'Manutenção' },
    { key:'dat',            label:'DAT — Atividades Técnicas' },
  ],

  // ---------- SUPABASE / AUTENTICAÇÃO ----------
  SB_URL: (window.SUPABASE_URL || 'https://czujticzdtmmiugjajgh.supabase.co'),
  SB_KEY: (window.SUPABASE_KEY || 'sb_publishable_YFyNxDKAGSpZiGESF7f55w_3EpkAUB-'),
  // Chave pública VAPID das notificações push (segura para publicar).
  VAPID_PUBLIC: (window.BBM_VAPID_PUBLIC || 'BBJaVvn2cxwxaxXiFgeamagaJWIXOnHP3swimK8cZAxYbBFrkfExv6jyBIyNla8S0Lm-Qwwg_RUVEHwA7nkj8wA'),
  _sb: null,
  _perfil: null,
  _authReady: false,
  _readyCbs: [],

  // cliente Supabase (carregado sob demanda)
  async sb() {
    if (!this._sb) {
      const m = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
      this._sb = m.createClient(this.SB_URL, this.SB_KEY);
    }
    return this._sb;
  },

  // carrega a sessão atual + o perfil do banco (uma vez por página)
  async initAuth() {
    try {
      const sb = await this.sb();
      const { data: { session } } = await sb.auth.getSession();
      if (session) {
        const { data: perfil } = await sb.from('perfis').select('*').eq('id', session.user.id).single();
        this._perfil = this._fmtMilitar(perfil) || null;
      } else {
        this._perfil = null;
      }
    } catch (e) { this._perfil = null; }
    this._authReady = true;
    const u = this._perfil;
    this._readyCbs.splice(0).forEach(cb => { try { cb(u); } catch (_) {} });
    return this._perfil;
  },

  // executa um callback quando a autenticação terminar de carregar
  onReady(cb) { if (this._authReady) cb(this._perfil); else this._readyCbs.push(cb); },

  // perfil do usuário logado (síncrono, disponível após initAuth)
  session() { return this._perfil; },
  currentUser() { return this._perfil; },

  // ---------- PADRONIZAÇÃO DE NOME/POSTO ----------
  // Quadro a partir da categoria: Oficial -> QOCBM; Praça/BC -> QPBM.
  quadro(categoria) {
    const c = (categoria || '').toString().toLowerCase();
    if (c.indexOf('oficial') >= 0) return 'QOCBM';
    if (c.indexOf('praç') >= 0 || c.indexOf('prac') >= 0 || c.indexOf('bc') >= 0) return 'QPBM';
    return '';
  },
  // Posto padronizado: "GRAU ABREV QUADRO" (ex.: "2º TEN QOCBM"). Idempotente.
  postoFmt(posto, categoria) {
    let s = (posto || '').toString().trim();
    const quad = this.quadro(categoria);
    if (!s) return quad;
    // remove quadros e "BM" já existentes (idempotência)
    s = s.replace(/\bQ[A-Z]{2,}BM\b/gi, '').replace(/\bBM\b/gi, '').replace(/\s+/g, ' ').trim();
    const grauM = s.match(/\b([123])\s*[ºo°]/i);
    const grau = grauM ? grauM[1] + 'º' : '';
    const low = ' ' + s.toLowerCase() + ' ';
    let base;
    if (/ten[.\s]*cel|tenente\s+coronel|\btc\b/.test(low)) base = 'TEN CEL';
    else if (/coronel|\bcel\b/.test(low)) base = 'CEL';
    else if (/major|\bmaj\b/.test(low)) base = 'MAJ';
    else if (/capit|\bcap\b/.test(low)) base = 'CAP';
    else if (/tenente|\bten\b/.test(low)) base = 'TEN';
    else if (/aspira|\basp\b/.test(low)) base = 'ASP';
    else if (/cadete|\baluno\b/.test(low)) base = 'CADETE';
    else if (/subtenente|subten|\bst\b/.test(low)) base = 'SUBTEN';
    else if (/sargento|\bsgt\b/.test(low)) base = 'SGT';
    else if (/\bcabo\b|\bcb\b/.test(low)) base = 'CB';
    else if (/soldado|\bsd\b/.test(low)) base = 'SD';
    else if (/bombeiro\s+civil|\bbc\b/.test(low)) base = 'BC';
    else base = s.toUpperCase();
    return [grau, base, quad].filter(Boolean).join(' ');
  },
  // Remove o posto/graduação do início do nome (evita "CAP QOCBM Capitão Oliveira").
  _RANKS: new Set(['coronel','cel','tenente','tenentes','ten','capitao','cap','major','maj','aspirante','asp','subtenente','subten','sub','sargento','sgt','cabo','cb','soldado','sd','bombeiro','civil','bc','bm','tc','qocbm','qpbm','qosbm','qoebm']),
  nomeCurto(nome) {
    if (!nome) return nome || '';
    const words = String(nome).trim().split(/\s+/);
    const norm = w => w.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[.\-]/g, '');
    let i = 0;
    while (i < words.length) {
      const w = norm(words[i]);
      if (this._RANKS.has(w) || /^[123][ºo°]?$/.test(w) || w === '') i++;
      else break;
    }
    const rest = words.slice(i).join(' ');
    return rest || String(nome).trim(); // se sobrar vazio, mantém o original
  },
  // Nome completo padronizado: "2º TEN QOCBM Fulano" (sem duplicar o posto).
  nomeMilitar(p) {
    if (!p) return '';
    const pf = this.postoFmt(p.posto, p.categoria);
    const nm = this.nomeCurto(p.nome);
    return (pf ? pf + ' ' : '') + (nm || '');
  },
  // Enriquecer um registro (perfil/militar): padroniza posto e o nome exibido,
  // guardando os originais (postoRaw/nomeRaw) para as comparações de segurança.
  _fmtMilitar(p) {
    if (!p || p.__fmt) return p;
    p.postoRaw = p.posto;
    p.nomeRaw = p.nome;
    p.posto = this.postoFmt(p.posto, p.categoria);
    p.nome = this.nomeCurto(p.nome);
    p.nomeMilitar = (p.posto ? p.posto + ' ' : '') + (p.nome || '');
    p.__fmt = true;
    return p;
  },

  // login por usuário (mapeado para e-mail interno) via Supabase Auth
  async login(login, senha) {
    const sb = await this.sb();
    const email = (login || '').trim().toLowerCase() + '@15bbm.app';
    const { data, error } = await sb.auth.signInWithPassword({ email, password: senha });
    if (error) return { error: error.message };
    const { data: perfil } = await sb.from('perfis').select('*').eq('id', data.user.id).single();
    this._perfil = this._fmtMilitar(perfil) || null;
    return { perfil: this._perfil };
  },

  async logout() {
    try { const sb = await this.sb(); await sb.auth.signOut(); } catch (_) {}
    this._perfil = null;
  },

  // troca a senha do PRÓPRIO usuário logado (1º acesso ou voluntária)
  async trocarMinhaSenha(novaSenha) {
    const sb = await this.sb();
    const { error } = await sb.auth.updateUser({ password: novaSenha });
    if (error) return { error: error.message };
    await sb.rpc('marcar_senha_trocada');
    if (this._perfil) this._perfil.precisa_trocar = false;
    return { ok: true };
  },

  // raiz relativa (./ no dashboard, ../../ dentro de /modulos/x/)
  root() { return location.pathname.includes('/modulos/') ? '../../' : './'; },

  // módulo atual a partir do caminho
  moduloAtual() {
    const m = location.pathname.match(/\/modulos\/([^\/]+)\//);
    return m ? m[1] : null;
  },

  // lista o efetivo do cadastro central (perfis) — para Escala, Estrutura, etc.
  async militares() {
    try {
      const sb = await this.sb();
      const { data, error } = await sb.rpc('listar_militares');
      if (error) throw error;
      return (data || []).map(m => this._fmtMilitar(m));
    } catch (e) { return []; }
  },

  // nível de acesso do usuário logado ao módulo: 'edicao' | 'visualizacao' | 'nenhum'
  nivel(modKey) {
    const p = this._perfil;
    if (!p) return 'nenhum';
    if (p.role === 'admin') return 'edicao';
    if (modKey === 'acessos') return 'nenhum';
    return (p.permissoes && p.permissoes[modKey]) || 'nenhum';
  },

  // ---------- NOTIFICAÇÕES PUSH ----------
  _b64ToUint8(b64) {
    const pad = '='.repeat((4 - b64.length % 4) % 4);
    const base = (b64 + pad).replace(/-/g, '+').replace(/_/g, '/');
    const raw = atob(base), arr = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
    return arr;
  },
  notificacoesSuportadas() {
    return ('serviceWorker' in navigator) && ('PushManager' in window) && ('Notification' in window);
  },
  // Estado atual: 'ativo' | 'bloqueado' | 'inativo' | 'nao-suportado' | 'sem-chave'
  async estadoNotificacoes() {
    if (!this.notificacoesSuportadas()) return 'nao-suportado';
    if (!this.VAPID_PUBLIC) return 'sem-chave';
    if (Notification.permission === 'denied') return 'bloqueado';
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      return sub ? 'ativo' : 'inativo';
    } catch { return 'inativo'; }
  },
  // Pede permissão, inscreve o aparelho e salva no Supabase.
  async ativarNotificacoes() {
    if (!this.notificacoesSuportadas()) { this.toast('Este aparelho não suporta notificações.', 'error'); return false; }
    if (!this.VAPID_PUBLIC) { this.toast('Notificações ainda não configuradas (falta a chave VAPID).', 'error'); return false; }
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { this.toast('Permissão de notificação negada. Ative nas configurações do navegador.', 'error'); return false; }
    try {
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: this._b64ToUint8(this.VAPID_PUBLIC) });
      await this._salvarInscricao(sub);
      this.toast('Notificações ativadas neste aparelho.');
      return true;
    } catch (e) { console.error(e); this.toast('Não foi possível ativar as notificações.', 'error'); return false; }
  },
  async _salvarInscricao(sub) {
    const u = this.currentUser(); if (!u) return;
    const j = sub.toJSON();
    try {
      const sb = await this.sb();
      await sb.from('push_subscriptions').upsert({
        endpoint: j.endpoint, user_id: u.id,
        p256dh: j.keys.p256dh, auth: j.keys.auth,
        atualizado: new Date().toISOString(),
      }, { onConflict: 'endpoint' });
    } catch (e) { console.warn('salvar inscrição push', e); }
  },
  // Dispara um push para um destinatário. `para` = {login} | {id} | {nome}.
  // Best-effort e silencioso: nunca quebra o fluxo de quem gerou a ação.
  async notificar(para, payload) {
    try {
      const sb = await this.sb();
      await sb.functions.invoke('enviar-push', { body: { para, ...payload } });
    } catch (e) { /* push é opcional */ }
  },

};

// ============================================================
// GUARD DE PERMISSÃO + MENU DE CONTA (roda em todas as páginas)
// ============================================================
document.addEventListener('DOMContentLoaded', async () => {
  const ROOT = BBM.root();
  const ehLogin = /login\.html(?:$|\?)/.test(location.pathname);
  const ehTroca = /trocar-senha\.html(?:$|\?)/.test(location.pathname);

  await BBM.initAuth();
  const user = BBM.currentUser();

  // páginas de autenticação cuidam do próprio fluxo
  if (ehLogin || ehTroca) { document.documentElement.style.visibility = ''; return; }

  // exige login
  if (!user) { location.replace(ROOT + 'login.html'); return; }
  // primeiro acesso: força definir senha pessoal
  if (user.precisa_trocar) { location.replace(ROOT + 'trocar-senha.html'); return; }

  // libera o conteúdo (estava oculto para evitar flash antes da checagem)
  document.documentElement.style.visibility = '';

  // ---- Menu de conta na top bar ----
  const right = document.querySelector('.topbar-right');
  if (right) {
    const wrap = document.createElement('div');
    wrap.className = 'acct';
    const iniciais = (user.nome || '?').split(' ').filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase();
    wrap.innerHTML = `
      <button class="acct-btn" id="acctBtn" aria-haspopup="true" aria-expanded="false">
        <span class="acct-avatar">${iniciais}</span>
        <span class="acct-name">${user.nome}${user.role === 'admin' ? ' <span class="acct-tag">ADMIN</span>' : ''}</span>
        <span class="acct-chev">▾</span>
      </button>
      <div class="acct-menu" id="acctMenu">
        ${user.role === 'admin' ? `<a href="${ROOT}modulos/acessos/index.html">⚙ Controle de Acessos</a>` : ''}
        <a href="${ROOT}trocar-senha.html">🔑 Trocar minha senha</a>
        <button id="acctLogout">⎋ Sair</button>
      </div>`;
    right.appendChild(wrap);
    const btn = wrap.querySelector('#acctBtn');
    const menu = wrap.querySelector('#acctMenu');
    btn.addEventListener('click', e => { e.stopPropagation(); menu.classList.toggle('open'); btn.setAttribute('aria-expanded', menu.classList.contains('open')); });
    document.addEventListener('click', () => menu.classList.remove('open'));
    wrap.querySelector('#acctLogout').addEventListener('click', async () => {
      await BBM.logout(); location.href = ROOT + 'login.html';
    });
  }

  // ---- Menu lateral: reconstruído a partir de UMA lista única ----
  // Antes cada página tinha seu próprio HTML de menu (que divergia: DAT
  // duplicado, Permutas no fim). Agora o menu é sempre idêntico e vem daqui.
  const navEl = document.querySelector('.sidebar-nav');
  if (navEl) {
    const IC = {
      viaturas:'<rect x="1" y="8" width="22" height="10" rx="2"/><path d="M5 8V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v2"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
      almoxarifado:'<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
      escala:'<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
      permutas:'<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
      'bombeiro-mirim':'<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>',
      estrutura:'<rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>',
      operacional:'<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
      manutencao:'<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
      dat:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
      taf:'<path d="M6.5 6.5h11M6.5 17.5h11M4 6.5v11M20 6.5v11M2 9v6M22 9v6"/>',
    };
    // key = pasta do módulo; gated = só aparece com acesso.
    const MENU = [
      { key:'viaturas',       folder:'viaturas',       label:'Viaturas' },
      { key:'almoxarifado',   folder:'almoxarifado',   label:'Patrimônio' },
      { key:'escala',         folder:'escala',         label:'Escala de Serviço' },
      { key:'bombeiro-mirim', folder:'bombeiro-mirim', label:'Bombeiro Mirim' },
      { key:'estrutura',      folder:'estrutura',      label:'Estrutura Interna' },
      { key:'manutencao',     folder:'manutencao',     label:'Manutenção' },
      { key:'dat',            folder:'dat',            label:'DAT',               gated:true },
      { key:'operacional',    folder:'operacional',    label:'Livro Operacional', gated:true },
      { key:'taf',            folder:'taf',            label:'TAF',               gated:true },
    ];
    const atual = BBM.moduloAtual();
    const mkItem = (m, sub) => {
      const a = document.createElement('a');
      a.className = 'nav-item' + (atual === m.folder ? ' active' : '');
      a.href = ROOT + 'modulos/' + m.folder + '/index.html';
      a.dataset.mod = m.key;
      if (sub) { a.style.paddingLeft = '2.6rem'; a.style.fontSize = '.86rem'; }
      a.innerHTML = '<span class="nav-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">'
        + (IC[m.key] || '') + '</svg></span><span class="nav-text">' + m.label + '</span><span class="nav-arrow">›</span>';
      return a;
    };
    // limpa os itens que vieram no HTML estático (fonte única: MENU)
    navEl.querySelectorAll('a.nav-item').forEach(a => a.remove());
    const visiveis = MENU.filter(m => !m.gated || BBM.nivel(m.key) !== 'nenhum')
      .sort((x, y) => x.label.localeCompare(y.label, 'pt', { sensitivity: 'base' }));
    visiveis.forEach(m => {
      const a = mkItem(m);
      navEl.appendChild(a);
      // Permutas fica fixo logo abaixo de Escala de Serviço
      if (m.key === 'escala' && BBM.nivel('permutas') !== 'nenhum') {
        navEl.appendChild(mkItem({ key:'permutas', folder:'permutas', label:'Permutas' }, true));
      }
    });
  }

  // ---- Enforcement de acesso ao módulo ----
  const modAtual = BBM.moduloAtual();
  if (user.role !== 'admin' && modAtual) {
    const nivel = BBM.nivel(modAtual);
    if (nivel === 'nenhum') { location.replace(ROOT + 'index.html'); return; }
    if (nivel === 'visualizacao') {
      document.body.classList.add('somente-leitura');
      const content = document.querySelector('.content');
      if (content) {
        const b = document.createElement('div');
        b.className = 'view-banner';
        b.innerHTML = '👁 <strong>Modo somente leitura</strong> — você pode visualizar, mas não editar este módulo.';
        content.insertBefore(b, content.firstChild);
      }
      const intent = /(nov[oa]|adicion|cadastr|lan[çc]|registr|movimenta|agendar|gerar|abrir|editar|excluir|salvar|remover|importar)/i;
      const sweep = () => {
        document.querySelectorAll('.content .btn-primary, .content .action-btn, .modal .btn-primary').forEach(b => b.style.display = 'none');
        document.querySelectorAll('.content .btn-ghost, .content button').forEach(b => {
          if (intent.test(b.textContent || '') && !/voltar/i.test(b.textContent || '')) b.style.display = 'none';
        });
      };
      sweep();
      const mo = new MutationObserver(() => sweep());
      mo.observe(document.querySelector('.content') || document.body, { childList: true, subtree: true });
    }
  }

  // página de acessos: somente admin
  if (location.pathname.includes('/modulos/acessos/') && user.role !== 'admin') {
    location.replace(ROOT + 'index.html');
  }
});
