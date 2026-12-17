// ══════════════════════════════════════════════════════════
// HUB — a porta de entrada dos universos
// ══════════════════════════════════════════════════════════
// A tela inicial é só isto:
//   1. Saudação com data e atalhos (novo contato, nova negociação)
//   2. Resultados do mês em destaque (mesma fonte do Dashboard)
//   3. Um cartão por marca (Chute, Rips, Sortudão...) com os macro resultados
//      do mês. Clicar entra no universo da marca (js/shell.js).
//   4. Hoje no calendário: entregas marcadas para hoje (abaixo das marcas)
// Números do cartão (mês corrente):
//   · Pipeline: negociações em aberto, leads novos no mês, negócios fechados no mês
//   · Parceiros: em operação, entregas feitas/previstas no mês, atrasadas
//   · Resultado: investimento fixo mensal, FTDs e depósitos dos parceiros
// Reconstrói sempre que os widgets são reconstruídos (dados chegaram/mudaram).
// ══════════════════════════════════════════════════════════
(function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const WEEK = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  let _ptnRequested = false, _crmTry = 0, _crmTimer = null;

  // Marcas: do CRM quando carregado; antes disso, da lista guardada no navegador
  // (o Início é montado antes de shell.js carregar, então lê o cache direto aqui).
  const _cachedProducts = () => { try { return JSON.parse(localStorage.getItem('3c_cache_brands') || 'null')?.products || []; } catch (_) { return []; } };
  const products = () => {
    const src = window.crmProducts ? crmProducts() : (STATE.crm?.products?.length ? STATE.crm.products : _cachedProducts());
    const list = src.filter(p => p.status !== 'inactive');
    if (window.sortProducts) return sortProducts(list);
    const ORDER = ['rips', 'naipe', 'chute', 'sortudao'], rk = (p) => { const i = ORDER.indexOf(slug(p.name)); return i < 0 ? 99 : i; };
    return [...list].sort((a, b) => (rk(a) - rk(b)) || String(a.name).localeCompare(String(b.name), 'pt-BR'));
  };
  const slug = (n) => String(n || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_');
  const fmtInt = (v) => Math.round(Number(v) || 0).toLocaleString('pt-BR');
  const fmtBRL = (v) => {
    const n = Number(v) || 0;
    if (Math.abs(n) >= 1e6) return 'R$ ' + (n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mi';
    if (Math.abs(n) >= 1e4) return 'R$ ' + (n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil';
    return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  };

  // ── Números de uma marca no mês ───────────────────────────
  function _stats(pr, today) {
    const ym = today.slice(0, 7);
    const sc = slug(pr.name);
    const stages = new Map((STATE.crm?.stages || []).map(s => [s.id, s]));
    const cards = (STATE.crm?.cards || []).filter(c => c.product_id === pr.id || c.scope === sc);
    const isWon = (c) => stages.get(c.stage_id)?.is_won;
    const isLost = (c) => stages.get(c.stage_id)?.is_lost || !!c.lost_at;
    const inMonth = (ts) => String(ts || '').slice(0, 7) === ym;
    const P = (STATE.crm?.partners || []).filter(p => p.product_id === pr.id && p.status !== 'ended');
    const ids = new Set(P.map(p => p.id));
    const D = (STATE.crm?.partnerDeliveries || []).filter(d => ids.has(d.partner_id) && d.status !== 'rejected');
    const month = D.filter(d => (d.due_date || '').slice(0, 7) === ym);
    const done = (d) => d.status === 'delivered' || d.status === 'approved';
    // Resultado dos parceiros pela mesma fonte do Dashboard (AFF): backoffice diário
    // (link + cupom) e, nos meses sem ele, o lançado à mão
    const R = window.AFF ? AFF.all().filter(r => r.partner && ids.has(String(r.affiliateId).slice(4)) && String(r.date).slice(0, 7) === ym) : [];
    const sum = (k) => R.reduce((t, r) => t + (Number(r[k]) || 0), 0);
    const m0 = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1);
    const live = P.filter(p => !window.PTN?.activeIn || PTN.activeIn(p, m0));
    return {
      open: cards.filter(c => !isWon(c) && !isLost(c)).length,
      newLeads: cards.filter(c => inMonth(c.created_at)).length,
      won: cards.filter(c => isWon(c) && inMonth(c.closed_at || c.updated_at)).length,
      partners: P.length,
      delivDone: month.filter(done).length, delivAll: month.length,
      // % do escopo cumprido (média dos parceiros em operação com escopo)
      scope: (() => { if (!window.PTN?.progress) return null; const pr = live.map(p => PTN.progress(p, m0)).filter(x => x.target); return pr.length ? Math.round(pr.reduce((t, x) => t + x.pct, 0) / pr.length) : null; })(),
      late: D.filter(d => d.status === 'planned' && d.due_date && d.due_date < today).length,
      // a pagar no mês (Fixo = valor; Mínimo garantido = o maior entre mínimo e % da receita)
      invest: live.reduce((t, p) => t + (window.PTN?.payOf ? PTN.payOf(p, m0).value : (Number(p.monthly_value) || 0)), 0),
      registrations: sum('registrations'), ftd: sum('ftd'), deposits: sum('deposits'), hasResults: R.length > 0,
    };
  }

  // ── Cartão de uma marca ───────────────────────────────────
  function _card(pr, today) {
    const meta = window.brandMeta ? brandMeta(pr) : { slug: 'custom', logo: pr.logo_url, accent: prodColor(pr) };
    const logo = meta.logo || pr.logo_url;
    const logoDark = meta.logoDark || logo;
    const mark = logo ? `<img class="brand-h-dark" src="${esc(logo)}" alt="${esc(pr.name)}"><img class="brand-h-light" src="${esc(logoDark)}" alt="${esc(pr.name)}">` : `<b>${esc(pr.name)}</b>`;
    const ld = !STATE.crm?.ptnLoaded;
    const ldCrm = !STATE.crm?.loaded; // pipeline ainda carregando: mostra "–", não 0
    const vc = (x) => (ldCrm ? '–' : x);
    const s = _stats(pr, today);
    const v = (x) => (ld ? '–' : x);
    // Rótulo curto (cartão estreito, ex.: notebook) e completo; o CSS escolhe pelo tamanho do cartão
    const stat = (val, label, cls = '', short = '') => `<span class="${cls}"><b>${val}</b><small>${short ? `<span class="lf">${label}</span><span class="ls">${short}</span>` : label}</small></span>`;
    return `<button class="hubt-brand" data-b="${esc(meta.slug)}" style="--pc:${esc(meta.accent || prodColor(pr))}" onclick="enterBrand('${pr.id}')" title="Entrar no universo ${esc(pr.name)}">
      <span class="hubt-brand-head"><span class="hubt-brand-logo">${mark}</span><span class="hubt-brand-go">Entrar <i data-lucide="arrow-right"></i></span></span>
      <span class="hubt-brand-sec hubt-brand-res"><span class="hubt-brand-lbl">Resultado do mês</span><span class="hubt-brand-stats s4">
        ${stat(v(s.invest ? fmtBRL(s.invest) : '—'), 'a pagar')}${stat(v(s.hasResults ? fmtInt(s.registrations) : '—'), 'cadastros')}${stat(v(s.hasResults ? fmtInt(s.ftd) : '—'), 'FTDs')}${stat(v(s.hasResults ? fmtBRL(s.deposits) : '—'), 'depósitos')}</span></span>
      <span class="hubt-brand-sec"><span class="hubt-brand-lbl">Pipeline</span><span class="hubt-brand-stats">
        ${stat(vc(fmtInt(s.open)), 'em aberto')}${stat(vc(fmtInt(s.newLeads)), 'novos no mês', '', 'novos')}${stat(vc(fmtInt(s.won)), 'fechados no mês', '', 'fechados')}</span></span>
      <span class="hubt-brand-sec"><span class="hubt-brand-lbl">Parceiros</span><span class="hubt-brand-stats">
        ${stat(v(fmtInt(s.partners)), 'em operação')}${stat(v(s.scope == null ? '—' : `${s.scope}%`), 'escopo cumprido', '', 'escopo')}${stat(v(fmtInt(s.late)), s.late === 1 ? 'atrasada' : 'atrasadas', s.late && !ld ? 'late' : '')}</span></span>
    </button>`;
  }

  // ── Painel de uma marca (Início) ──────────────────────────
  // Resultados da marca inteira (mesma fonte do Dashboard: relatórios + parceiros),
  // mês até hoje × mesmo trecho do mês anterior, com o dia a dia de cadastros.
  function _panel(pr, today) {
    const meta = window.brandMeta ? brandMeta(pr) : { slug: 'custom', logo: pr.logo_url, accent: prodColor(pr) };
    const logo = meta.logo || pr.logo_url, logoDark = meta.logoDark || logo;
    const mark = logo ? `<img class="brand-h-dark" src="${esc(logo)}" alt="${esc(pr.name)}"><img class="brand-h-light" src="${esc(logoDark)}" alt="${esc(pr.name)}">` : `<b>${esc(pr.name)}</b>`;
    const ld = !STATE.crm?.ptnLoaded, ldCrm = !STATE.crm?.loaded;
    const s = _stats(pr, today);
    const now = new Date(today + 'T12:00:00');
    const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
    const name = String(pr.name || '').toLowerCase();
    const mine = (rows) => rows.filter(r => String(r.brand || '').toLowerCase() === name);
    const K = (dt) => AFF.dateKey(dt);
    const lastPrev = new Date(y, m, 0).getDate();
    const curRows = window.AFF ? mine(AFF.rows(K(new Date(y, m, 1)), K(now))) : [];
    const prevRows = window.AFF ? mine(AFF.rows(K(new Date(y, m - 1, 1)), K(new Date(y, m - 1, Math.min(d, lastPrev))))) : [];
    const cur = window.AFF ? AFF.sum(curRows) : { deposits: 0, registrations: 0, ftd: 0, ngr: 0, affiliates: new Set() };
    const prev = window.AFF ? AFF.sum(prevRows) : cur;
    const has = curRows.length > 0;
    const brl = (v) => { const n = Number(v) || 0; return Math.abs(n) >= 1e6 ? 'R$ ' + (n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' mi' : Math.abs(n) >= 1e4 ? 'R$ ' + (n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }); };
    const delta = (c, p) => {
      if (!has) return '<em>&nbsp;</em>';
      if (!(p > 0)) return '<em>sem base no mês anterior</em>';
      const v = Math.round((c - p) / p * 100);
      return `<em class="${v > 0 ? 'up' : v < 0 ? 'down' : ''}">${v > 0 ? '+' : ''}${v}% vs ${MONTHS[(m + 11) % 12].slice(0, 3)}</em>`;
    };
    const kpi = (lbl, val, sub, cls = '') => `<div class="hubp-kpi ${cls}"><small>${lbl}</small><b>${val}</b>${sub}</div>`;
    // Cadastros por dia no mês (barras)
    const days = new Date(y, m + 1, 0).getDate();
    const byDay = new Array(days).fill(0);
    curRows.forEach(r => { const dd = Number(String(r.date).slice(8, 10)); if (dd >= 1 && dd <= days) byDay[dd - 1] += Number(r.registrations) || 0; });
    const max = Math.max(1, ...byDay);
    const bars = byDay.map((v, i) => `<i class="${i + 1 > d ? 'fut' : ''}" style="height:${Math.max(v ? 6 : 2, Math.round(v / max * 100))}%" title="${i + 1}/${m + 1}: ${fmtInt(v)} cadastros"></i>`).join('');
    const mini = (lbl, val, cls = '') => `<span class="${cls}"><b>${val}</b>${lbl}</span>`;
    const v = (x) => (ld ? '–' : x), vc = (x) => (ldCrm ? '–' : x);
    return `<button class="hubp" style="--pc:${esc(meta.accent || prodColor(pr))}" onclick="enterBrand('${pr.id}')" title="Entrar no universo ${esc(pr.name)}">
      <div class="hubp-head">
        <span class="hubp-logo">${mark}</span>
        <span class="hubp-sub">${has ? `${cur.affiliates.size} afiliado${cur.affiliates.size === 1 ? '' : 's'} com resultado em ${MONTHS[m]}` : `sem resultado lançado em ${MONTHS[m]}`}</span>
        <span class="hubp-go">Entrar <i data-lucide="arrow-right"></i></span>
      </div>
      <div class="hubp-body">
        <div class="hubp-kpis">
          ${kpi('Depósitos', has ? brl(cur.deposits) : '—', delta(cur.deposits, prev.deposits), 'big')}
          ${kpi('Cadastros', has ? fmtInt(cur.registrations) : '—', delta(cur.registrations, prev.registrations))}
          ${kpi('FTDs', has ? fmtInt(cur.ftd) : '—', delta(cur.ftd, prev.ftd))}
          ${kpi('NGR', has && cur.ngr ? brl(cur.ngr) : '—', has && cur.ngr ? delta(cur.ngr, prev.ngr) : '<em>&nbsp;</em>', cur.ngr < 0 ? 'neg' : '')}
          ${kpi('A pagar', v(s.invest ? brl(s.invest) : '—'), `<em>${v(fmtInt(s.partners))} parceiro${s.partners === 1 ? '' : 's'} em operação</em>`)}
        </div>
        <div class="hubp-chart" aria-label="Cadastros por dia em ${MONTHS[m]}"><small>Cadastros por dia</small><div class="hubp-bars">${bars}</div></div>
      </div>
      <div class="hubp-foot">
        <span class="hubp-grp"><small>Pipeline</small>${mini('em aberto', vc(fmtInt(s.open)))}${mini('novos no mês', vc(fmtInt(s.newLeads)))}${mini('fechados no mês', vc(fmtInt(s.won)))}</span>
        <span class="hubp-grp"><small>Parceiros</small>${mini('escopo cumprido', v(s.scope == null ? '—' : s.scope + '%'))}${mini(s.late === 1 ? 'atrasada' : 'atrasadas', v(fmtInt(s.late)), s.late && !ld ? 'late' : '')}</span>
      </div>
    </button>`;
  }

  // ── Resultados (topo do Início) ───────────────────────────
  // Mesma fonte do Dashboard (AFF: relatórios das casas + resultados dos parceiros).
  // Mês atual até hoje × mesmo trecho do mês anterior; sem lançamento no mês, mostra
  // o último mês com dados. Investimento = "a pagar" aos parceiros no mês.
  function _results(now) {
    if (!window.AFF) return '';
    const key = (d) => AFF.dateKey(d);
    const range = (y, m, uptoDay) => {
      const last = new Date(y, m + 1, 0).getDate();
      return [key(new Date(y, m, 1)), key(new Date(y, m, Math.min(uptoDay || last, last)))];
    };
    let y = now.getFullYear(), m = now.getMonth(), upto = now.getDate();
    let label = `${MONTHS[m]} até hoje`;
    let cur = AFF.sum(AFF.rows(...range(y, m, upto)));
    const empty = (t) => !t.deposits && !t.registrations && !t.ftd && !t.ngr;
    if (empty(cur)) {
      const lastKey = AFF.all().map(r => String(r.date || '').slice(0, 10)).filter(Boolean).sort().pop();
      if (lastKey) {
        const d = new Date(lastKey + 'T12:00:00');
        y = d.getFullYear(); m = d.getMonth(); upto = null;
        cur = AFF.sum(AFF.rows(...range(y, m)));
        label = `${MONTHS[m]} de ${y} · último mês com dados`;
      }
    }
    const pm = new Date(y, m - 1, 1);
    const prev = AFF.sum(AFF.rows(...range(pm.getFullYear(), pm.getMonth(), upto)));
    // Investimento é sempre o do mês corrente (o que a 3C paga agora)
    const m0 = new Date(now.getFullYear(), now.getMonth(), 1);
    const P = (STATE.crm?.partners || []).filter(p => p.status !== 'ended' && (!window.PTN?.activeIn || PTN.activeIn(p, m0)));
    const invest = P.reduce((t, p) => t + (window.PTN?.payOf ? PTN.payOf(p, m0).value : (Number(p.monthly_value) || 0)), 0);
    const delta = (c, p) => { if (!(p > 0)) return ''; const v = Math.round((c - p) / p * 100); return v ? `<em class="${v > 0 ? 'up' : 'down'}">${v > 0 ? '+' : ''}${v}% vs mês anterior</em>` : '<em>igual ao mês anterior</em>'; };
    const brl = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
    const kpi = (lbl, val, sub, cls = '') => `<div class="hubr-kpi ${cls}"><small>${lbl}</small><b>${val}</b>${sub || '<em>&nbsp;</em>'}</div>`;
    const n = cur.affiliates.size;
    return `<section class="hubr" aria-label="Resultados">
      <div class="hubt-sec-hdr"><span>Resultados</span><i>${label}${n ? ` · ${n} afiliado${n === 1 ? '' : 's'}` : ''}</i>
        <button class="hubt-more" onclick="go3C('dashboard')">Ver no Dashboard</button></div>
      <div class="hubr-grid">
        ${kpi('Depósitos', brl(cur.deposits), delta(cur.deposits, prev.deposits), 'big')}
        ${kpi('FTDs', fmtInt(cur.ftd), delta(cur.ftd, prev.ftd))}
        ${kpi('Cadastros', fmtInt(cur.registrations), delta(cur.registrations, prev.registrations))}
        ${kpi('NGR', brl(cur.ngr), delta(cur.ngr, prev.ngr), cur.ngr < 0 ? 'neg' : '')}
        ${kpi('Investimento', brl(invest), `<em>${P.length} parceiro${P.length === 1 ? '' : 's'} · a pagar em ${MONTHS[now.getMonth()]}</em>`)}
      </div>
    </section>`;
  }

  // ── Render ────────────────────────────────────────────────
  window.buildHubToday = () => {
    const stage = document.querySelector('#hub .hub-stage');
    const strip = document.getElementById('hub-widget-strip');
    if (!stage || !strip || !STATE.user) return;
    // Sessão restaurada (F5) não passa pelo login, que é quem carrega o CRM, e o
    // boot ainda restaura o STATE depois. Por isso a checagem é a cada render
    // (com intervalo mínimo), e não uma vez só.
    if (!STATE.crm?.loaded && window.CRM?.loadAll && window.sb && Date.now() - _crmTry > 3000) {
      _crmTry = Date.now();
      CRM.loadAll().then(() => {
        if (!STATE.crm?.loaded) return;
        window.buildHubWidgets ? buildHubWidgets() : window.buildHubToday();
        if (window.updateHubHero) updateHubHero();
      }).catch(() => {});
    } else if (!STATE.crm?.loaded && !_crmTimer) {
      _crmTimer = setTimeout(() => { _crmTimer = null; window.buildHubToday(); }, 3100);
    }
    // Parceiros, entregas e resultados vêm do módulo Parceiros: carrega uma vez.
    if (!STATE.crm?.ptnLoaded && !_ptnRequested && window.CRM?.loadPartners) {
      _ptnRequested = true;
      CRM.loadPartners().then(ok => { if (ok) window.buildHubToday(); }).catch(() => {});
    }
    const now = new Date(), today = iso(now);

    const sub = document.getElementById('hub-hero-sub');
    if (sub) sub.innerHTML = `<span class="hubt-date">${WEEK[now.getDay()]}, ${now.getDate()} de ${MONTHS[now.getMonth()]}</span>`;
    const cta = document.getElementById('hub-hero-cta');
    if (cta) cta.innerHTML = `<button class="hubt-btn" onclick="window._hubNew('contact')"><i data-lucide="user-plus"></i><span><span class="hubt-btn-v">Novo </span>contato</span></button>
        <button class="hubt-btn p" onclick="window._hubNew('deal')"><i data-lucide="plus"></i><span><span class="hubt-btn-v">Nova </span>negociação</span></button>`;

    let el = document.getElementById('hub-today');
    if (!el) {
      el = document.createElement('div');
      el.id = 'hub-today';
      stage.insertBefore(el, strip);
    }
    const list = products();
    // Sem total geral no topo: resultados ficam separados por marca (somar marcas distorce)
    el.innerHTML = (list.length
      ? `<div class="hubt-sec-hdr hubt-brands-hdr"><span>Marcas</span><i>${MONTHS[now.getMonth()]} até hoje · clique para entrar</i></div>
         <section class="hubp-list" aria-label="Marcas">${list.map(pr => _panel(pr, today)).join('')}</section>
         ${_todayDeliveries(today)}`
      : `<div class="hubt-empty">Nenhuma marca cadastrada. Cadastre em Configurações › Produtos.</div>`);
    if (window.renderSide) renderSide();
    if (window.lucide) lucide.createIcons();
  };

  // ── Hoje no calendário: entregas marcadas (previstas) para hoje ──
  // Mesma fonte do Calendário (STATE.crm.partnerDeliveries). Clicar abre a entrega.
  function _todayDeliveries(today) {
    const partners = new Map((STATE.crm?.partners || []).map(p => [p.id, p]));
    const prods = new Map(products().map(pr => [pr.id, pr]));
    const P = window.PTN;
    const its = (STATE.crm?.partnerDeliveries || [])
      .filter(d => d.due_date === today && d.status !== 'rejected')
      .map(d => ({ d, p: partners.get(d.partner_id) }))
      .filter(x => x.p && prods.has(x.p.product_id))
      .sort((a, b) => products().findIndex(pr => pr.id === a.p.product_id) - products().findIndex(pr => pr.id === b.p.product_id) || a.p.name.localeCompare(b.p.name, 'pt-BR'));
    const isDone = (d) => P ? P.isDone(d) : (d.status === 'delivered' || d.status === 'approved');
    const nDone = its.filter(x => isDone(x.d)).length;
    const hdr = `<div class="hubt-sec-hdr hubt-today-hdr"><span>Hoje no calendário</span><i>${its.length ? `${its.length} entrega${its.length === 1 ? '' : 's'} · ${nDone} feita${nDone === 1 ? '' : 's'}` : 'nenhuma entrega marcada'}</i>
      <button class="hubt-today-all" onclick="(window.go3C||openMod)('calendar')"><span class="hubt-today-all-v">Abrir </span>calendário <i data-lucide="arrow-right"></i></button></div>`;
    if (!STATE.crm?.ptnLoaded && !its.length) return hdr + `<section class="hubt-today"><div class="hubt-today-empty">Carregando entregas...</div></section>`;
    if (!its.length) {
      const next = (STATE.crm?.partnerDeliveries || []).filter(d => d.due_date > today && d.status === 'planned' && partners.has(d.partner_id)).map(d => d.due_date).sort()[0];
      const nx = next ? (() => { const [y, m, dd] = next.split('-').map(Number); const dt = new Date(y, m - 1, dd); return `${WEEK[dt.getDay()]}, ${dd} de ${MONTHS[m - 1]}`; })() : '';
      return hdr + `<section class="hubt-today"><div class="hubt-today-empty"><i data-lucide="calendar-check"></i><span>Nenhuma entrega prevista para hoje.${nx ? ` Próxima: <b>${nx}</b>.` : ''}</span></div></section>`;
    }
    const row = ({ d, p }) => {
      const pr = prods.get(p.product_id);
      const m = window.brandMeta ? brandMeta(pr) : { accent: prodColor(pr) };
      const k = P ? P.kindOf(d.kind) : { label: d.kind || 'Entrega' };
      const st = P ? P.D_STATUS[P.dStatus(d)] : { label: d.status, color: 'var(--text3)' };
      const detail = [k.label, d.platform, d.title].filter(Boolean).map(esc).join(' · ');
      return `<button class="hubt-today-row ${isDone(d) ? 'done' : ''}" style="--pc:${esc(m.accent)}" onclick="window._ptnOpenDelivery&&_ptnOpenDelivery('${d.id}')" title="Abrir entrega">
        <span class="hubt-today-brand"><i></i>${esc(pr.name)}</span>
        <b class="hubt-today-name">${esc(p.name)}</b>
        <span class="hubt-today-kind" title="${detail}">${detail}</span>
        <span class="ptn-chip" style="--c:${st.color}">${esc(st.label)}</span>
      </button>`;
    };
    return hdr + `<section class="hubt-today" aria-label="Entregas de hoje">${its.map(row).join('')}</section>`;
  }

  // ── Ações ─────────────────────────────────────────────────
  window._hubNew = (kind) => {
    if (kind === 'contact') { (window.go3C || openMod)('contacts'); setTimeout(() => window._ctcOpenNew && _ctcOpenNew(), 450); return; }
    // As pipelines moram dentro das marcas: pergunta em qual
    const brands = products().filter(pr => window.brandMeta && (window.crmStages ? crmStages() : (STATE.crm?.stages || [])).some(st => st.scope === slug(pr.name)));
    const go = (pid, sc) => `closeModal();${pid ? `enterBrand('${pid}','pipeline')` : `go3C('pipeline')`};setTimeout(()=>window._pcrmOpenNewCard&&_pcrmOpenNewCard('${sc}'),550)`;
    openModal('Nova negociação', `<div class="hubn-hint">Em qual pipeline?</div>
      <div class="hubn-grid">${brands.map(pr => { const m = brandMeta(pr); const lg = m.logo || pr.logo_url; const lgd = m.logoDark || lg;
        return `<button class="hubn-brand" style="--pc:${esc(m.accent)}" onclick="${go(pr.id, slug(pr.name))}">${lg ? `<img class="brand-h-dark" src="${esc(lg)}" alt="${esc(pr.name)}"><img class="brand-h-light" src="${esc(lgd)}" alt="${esc(pr.name)}">` : `<b>${esc(pr.name)}</b>`}</button>`; }).join('')}</div>
      <div class="hubn-other">Ou nos funis gerais da 3C: <button class="hubt-more" onclick="${go('', 'b2c')}">B2C</button> · <button class="hubt-more" onclick="${go('', 'b2b')}">B2B</button></div>`, '');
    if (window.lucide) lucide.createIcons();
  };
  window._hubOpenProduct = (id) => window.enterBrand ? enterBrand(id) : openMod('partners');
})();
