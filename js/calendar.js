// ══════════════════════════════════════════════════════════
// CALENDÁRIO GERAL — entregas de todos os parceiros, dia a dia
// ══════════════════════════════════════════════════════════
// Lê as mesmas tabelas do módulo Parceiros (STATE.crm.partners /
// partnerDeliveries). Mostra quem postou, quanto e o volume de ativações
// por dia, com filtro por produto (cada produto tem sua cor).
// A data de uma entrega é a data dela no calendário (due_date).
// ══════════════════════════════════════════════════════════

(function () {
  const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const WEEKDAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
  const PALETTE = ['#6366f1', '#10b981', '#f59e0b', '#e4407f', '#3b82f6', '#a855f7', '#14b8a6'];

  let _month = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  let _product = sessionStorage.getItem('cal_product') || 'all';
  let _showPlanned = sessionStorage.getItem('cal_planned') !== '0';
  let _mode = ['people', 'days'].includes(sessionStorage.getItem('cal_mode2')) ? sessionStorage.getItem('cal_mode2') : 'month'; // 'month' (grade) | 'people' (por influenciador) | 'days' (lista por dia)
  let _st = '';   // filtro de situação na visão por influenciador
  let _q = '';    // busca por nome/agência

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const parse = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
  const monthEnd = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0);
  const fmtDay = (s) => { const d = parse(s); return `${d.getDate()} de ${MONTHS[d.getMonth()]}`; };
  const int = (n) => Math.round(Number(n) || 0).toLocaleString('pt-BR');
  const P = () => window.PTN;
  const products = () => { const l = (P()?.products?.() || STATE.crm.products || []); return window.sortProducts ? sortProducts(l) : l; };
  // Cor de cada produto; se duas cores cadastradas forem parecidas demais
  // (ex.: dois roxos), a segunda vira uma cor livre da paleta.
  const _hue = (hex) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return null;
    const n = parseInt(m[1], 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    if (!d) return null;
    const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (h * 60 + 360) % 360;
  };
  const _near = (a, b) => { const x = _hue(a), y = _hue(b); return x != null && y != null && Math.min(Math.abs(x - y), 360 - Math.abs(x - y)) < 28; };
  let _colorKey = '', _colors = {};
  const productColor = (id) => {
    const list = products();
    const key = list.map(x => x.id + x.color).join('|');
    if (key !== _colorKey) {
      _colorKey = key; _colors = {};
      const used = [];
      list.forEach(pr => {
        let c = pr.color || null;
        if (!c) c = PALETTE.find(x => !used.some(u => u === x || _near(u, x))) || PALETTE[used.length % PALETTE.length];
        used.push(c); _colors[pr.id] = c;
      });
    }
    return _colors[id] || PALETTE[0];
  };

  // Entregas do mês já com parceiro/produto resolvidos
  function _monthItems() {
    const partners = new Map((STATE.crm.partners || []).map(p => [p.id, p]));
    const a = iso(_month), b = iso(monthEnd(_month));
    return (STATE.crm.partnerDeliveries || [])
      .filter(d => d.due_date && d.due_date >= a && d.due_date <= b)
      .map(d => ({ d, p: partners.get(d.partner_id) }))
      .filter(x => x.p && (_product === 'all' || x.p.product_id === _product))
      .filter(x => _showPlanned || P().isDone(x.d))
      .sort((x, y) => x.d.due_date.localeCompare(y.d.due_date) || x.p.name.localeCompare(y.p.name));
  }

  async function bCalendar(el) {
    el.innerHTML = modHdr('Calendário') + `<div class="mod-body">
      ${heroHTML('calendar', 'Operação', 'Calendário', 'O que cada influenciador entregou no mês, e em que dia')}
      <div class="mod-main">
        <div class="ptn-bar-top">
          <div class="pcrm-tabs" id="cal-products" aria-label="Produto"></div>
        </div>
        <div class="ptn-toolbar">
          <div class="ptn-seg" role="tablist" aria-label="Visão">
            <button data-m="month" class="${_mode === 'month' ? 'on' : ''}" onclick="window._calMode('month')"><i data-lucide="calendar-days"></i> Calendário</button>
            <button data-m="people" class="${_mode === 'people' ? 'on' : ''}" onclick="window._calMode('people')"><i data-lucide="users"></i> Por influenciador</button>
            <button data-m="days" class="${_mode === 'days' ? 'on' : ''}" onclick="window._calMode('days')"><i data-lucide="list"></i> Lista por dia</button>
          </div>
          <label class="cal-switch"><input type="checkbox" ${_showPlanned ? 'checked' : ''} onchange="window._calPlanned(this.checked)"><span class="cal-switch-ui"></span> Mostrar previstas</label>
          <div class="ptn-month">
            <button class="hdr-icon-btn" onclick="window._calMonth(-1)" title="Mês anterior" aria-label="Mês anterior"><i data-lucide="chevron-left"></i></button>
            <span id="cal-month-label"></span>
            <button class="hdr-icon-btn" onclick="window._calMonth(1)" title="Próximo mês" aria-label="Próximo mês"><i data-lucide="chevron-right"></i></button>
            <button class="ptn-today" id="cal-today" onclick="window._calMonth(0)">Hoje</button>
          </div>
        </div>
        <div class="kpi-row" id="cal-kpis"></div>
        <div id="cal-content"><div class="empty"><i data-lucide="loader"></i><p>Carregando...</p></div></div>
      </div></div>`;
    lucide.createIcons();
    if (STATE.crm.ptnLoaded) _render();
    if (!STATE.crm.loaded && window.CRM?.loadAll) await CRM.loadAll();
    const ok = await CRM.loadPartners();
    if (!ok && !STATE.crm.ptnLoaded) {
      document.getElementById('cal-content').innerHTML = `<div class="empty"><i data-lucide="cloud-off" style="color:var(--amber)"></i>
        <p><strong>Não foi possível carregar as entregas.</strong> ${esc(STATE.crm.ptnError || '')}</p>
        <button class="btn btn-theme" onclick="openMod('calendar')"><i data-lucide="refresh-cw"></i> Tentar de novo</button></div>`;
      lucide.createIcons();
      return;
    }
    _render();
  }
  window.bCalendar = bCalendar;
  window._calRefresh = () => { if (document.querySelector('#mod-calendar.active #cal-content')) _render(); };
  window._calMonth = (n) => { const t = new Date(); _month = n === 0 ? new Date(t.getFullYear(), t.getMonth(), 1) : new Date(_month.getFullYear(), _month.getMonth() + n, 1); _render(); };
  window._calProduct = (id) => { _product = id; sessionStorage.setItem('cal_product', id); _render(); };
  window._calMode = (m) => { _mode = m; sessionStorage.setItem('cal_mode2', m); document.querySelectorAll('#mod-calendar [data-m]').forEach(b => b.classList.toggle('on', b.dataset.m === m)); _render(); };
  window._calSt = (k) => { _st = k; _render(); };
  let _qT = null;
  window._calQ = (v) => { _q = v; clearTimeout(_qT); _qT = setTimeout(() => { _render(); const i = document.getElementById('cal-q'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 180); };
  window._calPlanned = (on) => { _showPlanned = on; sessionStorage.setItem('cal_planned', on ? '1' : '0'); _render(); };

  function _render() {
    if (!P()) return;
    const list = products();
    // Universo de marca: calendário só da marca; no 3C, volta para "todos"
    const _bid = window.brandId ? brandId() : '';
    if (_bid && list.some(x => x.id === _bid)) _product = _bid;
    else if (window.brandId) _product = sessionStorage.getItem('cal_product') || 'all';
    if (_product !== 'all' && !list.some(x => x.id === _product)) _product = 'all';
    const tabs = document.getElementById('cal-products');
    if (tabs) tabs.innerHTML = [`<button class="pcrm-tab ${_product === 'all' ? 'on' : ''}" onclick="window._calProduct('all')"><span>Todos os produtos</span></button>`]
      .concat(list.map(pr => `<button class="pcrm-tab prod-tab ${_product === pr.id ? 'on' : ''}" style="--pc:${productColor(pr.id)}" onclick="window._calProduct('${pr.id}')">
        ${prodMark(pr, 16)}<span>${esc(pr.name)}</span></button>`)).join('');
    const ml = document.getElementById('cal-month-label');
    if (ml) ml.textContent = `${MONTHS[_month.getMonth()]} ${_month.getFullYear()}`;
    const tb = document.getElementById('cal-today');
    if (tb) { const t = new Date(); tb.classList.toggle('on', _month.getFullYear() === t.getFullYear() && _month.getMonth() === t.getMonth()); }

    const items = _monthItems();
    const done = items.filter(x => P().isDone(x.d));
    const views = done.reduce((n, x) => n + (Number(x.d.views) || 0), 0);
    const people = _people(items);
    const withScope = people.filter(r => r.hasScope);
    const avg = withScope.length ? Math.round(withScope.reduce((n, r) => n + Math.min(100, r.pct), 0) / withScope.length) : null;
    const posted = people.filter(r => r.done.length).length;
    const full = withScope.filter(r => r.pct >= 100).length;

    const kpi = (icon, lbl, val, sub) => `<div class="kpi"><div class="kpi-icon-row"><i data-lucide="${icon}"></i><span class="kpi-lbl">${lbl}</span></div>
      <div class="kpi-val sm">${val}</div><div class="kpi-sub">${sub}</div></div>`;
    const k = document.getElementById('cal-kpis');
    if (k) k.hidden = !people.length && !items.length;
    if (k) k.innerHTML =
      kpi('target', 'Escopo cumprido', avg == null ? '—' : `${avg}%`, avg == null ? 'nenhum escopo cadastrado' : `média de ${withScope.length} · ${full} completo${full === 1 ? '' : 's'}`) +
      kpi('users', 'Influenciadores que entregaram', `${posted} de ${people.length}`, `${people.length - posted} sem entrega no mês`) +
      kpi('check-circle-2', 'Entregas feitas', int(done.length), `${items.length - done.length} ainda previstas`) +
      kpi('eye', 'Views', views ? int(views) : '—', 'somadas nas entregas feitas');

    const c = document.getElementById('cal-content');
    if (!c) return;
    c.innerHTML = _mode === 'days' ? _daysHTML(items) : _mode === 'people' ? _peopleHTML(items, people) : _gridHTML(items);
    lucide.createIcons();
  }

  // Agrupa itens ({d, p}) por parceiro, mantendo a ordem por nome
  function _byPartner(its) {
    const m = new Map();
    its.forEach(x => { const g = m.get(x.p.id) || { p: x.p, items: [], done: 0 }; g.items.push(x.d); if (P().isDone(x.d)) g.done++; m.set(x.p.id, g); });
    return [...m.values()].sort((a, b) => b.items.length - a.items.length || a.p.name.localeCompare(b.p.name));
  }
  const _countKinds = (ds) => { const c = {}; ds.forEach(d => { c[d.kind] = (c[d.kind] || 0) + 1; }); return Object.entries(c); };
  const _kindsTxt = (ds) => _countKinds(ds).map(([k, n]) => `${n} ${P().kindOf(k).label}`).join(', ');
  const _dm = (s) => { const d = parse(s); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const _prodName = (id) => products().find(x => x.id === id)?.name || '';

  // Uma entrega em linha: data (opcional) · tipo · título + métricas · link · situação
  function _dRow(d, withDate) {
    const s = P().dStatus(d); const st = P().D_STATUS[s]; const k = P().kindOf(d.kind); const ml = P().metricLine ? P().metricLine(d) : '';
    return `<div class="ptn-row cal-drow ${withDate ? '' : 'nodate'}" onclick="window._calOpenDelivery('${d.id}')">
      ${withDate ? `<span class="ptn-row-date ${s === 'late' ? 'late' : ''}">${_dm(d.due_date)}</span>` : ''}
      <span class="ptn-row-kind"><i data-lucide="${k.icon}"></i>${esc(k.label)}${d.platform ? ` <em>${esc(d.platform)}</em>` : ''}</span>
      <span class="ptn-row-title"><span>${esc(d.title || '—')}</span>${ml ? `<small>${esc(ml)}</small>` : ''}</span>
      ${d.link ? `<a class="ptn-row-link" href="${esc(d.link)}" target="_blank" rel="noopener" onclick="event.stopPropagation()" title="Abrir post"><i data-lucide="external-link"></i></a>` : '<span class="ptn-row-link"></span>'}
      <span class="ptn-chip" style="--c:${st.color}">${st.label}</span>
    </div>`;
  }
  window._calOpenDelivery = (id) => {
    const d = (STATE.crm.partnerDeliveries || []).find(x => x.id === id);
    if (!d || !window._ptnOpenDelivery) return;
    // A ficha da entrega mora no módulo Parceiros
    window._calPartner(d.partner_id);
    setTimeout(() => window._ptnOpenDelivery(id), 900);
  };

  // ── CALENDÁRIO (grade do mês) ──
  // Mês em semanas, de segunda a domingo. Cada dia lista quem entregou, um
  // cartão por influenciador com o que postou. Clicando no cartão abre as
  // entregas dele no dia; no número do dia, tudo do dia.
  function _gridHTML(items) {
    const y = _month.getFullYear(), m = _month.getMonth();
    const first = new Date(y, m, 1), last = monthEnd(_month);
    const start = new Date(y, m, 1 - ((first.getDay() + 6) % 7));
    const end = new Date(y, m, last.getDate() + (6 - ((last.getDay() + 6) % 7)));
    const today = iso(new Date());
    const byDay = {};
    items.forEach(x => (byDay[x.d.due_date] = byDay[x.d.due_date] || []).push(x));
    const MAX = 3;
    const cells = [];
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const k = iso(d); const out = d.getMonth() !== m; const we = ((d.getDay() + 6) % 7) >= 5;
      const its = out ? [] : (byDay[k] || []);
      const groups = _byPartner(its).sort((a, b) => b.done - a.done || a.p.name.localeCompare(b.p.name));
      const nDone = its.filter(x => P().isDone(x.d)).length;
      const pills = groups.slice(0, MAX).map(g => {
        const done = g.done === g.items.length, late = g.items.some(d => P().dStatus(d) === 'late');
        return `<button class="cal-ev ${done ? '' : late ? 'late' : 'planned'}" style="--c:${productColor(g.p.product_id)}" onclick="event.stopPropagation();window._calDay('${k}','${g.p.id}')" title="${esc(g.p.name)}: ${esc(_kindsTxt(g.items))}">
          <b>${esc(g.p.name)}</b><span>${esc(_kindsShort(g.items))}</span></button>`;
      }).join('');
      cells.push(`<div class="cal-d ${out ? 'out' : ''} ${we ? 'we' : ''} ${k === today ? 'today' : ''} ${its.length ? 'has' : ''}" ${its.length ? `onclick="window._calDay('${k}')" title="Ver tudo de ${d.getDate()}/${m + 1}"` : ''}>
        <div class="cal-d-hd"><span class="cal-d-n">${d.getDate()}</span>${nDone ? `<span class="cal-d-c">${nDone} entrega${nDone > 1 ? 's' : ''}</span>` : ''}</div>
        ${pills}${groups.length > MAX ? `<span class="cal-ev-more">+${groups.length - MAX} influenciador${groups.length - MAX > 1 ? 'es' : ''}</span>` : ''}
      </div>`);
    }
    const legend = products().filter(pr => _product === 'all' || pr.id === _product)
      .map(pr => `<span><i style="background:${productColor(pr.id)}"></i>${esc(pr.name)}</span>`).join('');
    return `<div class="cal-m">
        <div class="cal-m-head">${WEEKDAYS.map(w => `<div>${w}</div>`).join('')}</div>
        <div class="cal-m-grid">${cells.join('')}</div>
      </div>
      <div class="ptn-legend">${legend}<span><i class="cal-tl-key planned"></i>Prevista</span><span><i class="cal-tl-key late"></i>Atrasada</span>
        <span class="cal-legend-heat">Clique num influenciador para ver o que ele postou no dia, ou no dia para ver todos.</span></div>`;
  }
  // "2 Stories · Live" (abreviado para caber no cartão)
  const _kindsShort = (ds) => _countKinds(ds).map(([k, n]) => `${n > 1 ? n + ' ' : ''}${P().kindOf(k).label}`).join(' · ');

  // ── POR INFLUENCIADOR ──
  // Todos os parceiros ativos no mês (mesmo quem não entregou nada), com o %
  // do escopo, quanto fez de cada item e a tira do mês mostrando em que dias
  // postou. Abrindo a linha, a lista de tudo que foi entregue.
  function _people(items) {
    const byP = new Map(_byPartner(items).map(g => [g.p.id, g]));
    const list = (STATE.crm.partners || []).filter(p => (_product === 'all' || p.product_id === _product) && (byP.has(p.id) || P().activeIn(p, _month)));
    return list.map(p => {
      const g = byP.get(p.id) || { p, items: [], done: 0 };
      const done = g.items.filter(P().isDone);
      const pr = P().progress ? P().progress(p, _month) : { rows: [], pct: 0 };
      const last = done.map(d => d.due_date).sort().pop() || null;
      const late = g.items.filter(d => P().dStatus(d) === 'late').length;
      const hasScope = pr.rows.length > 0;
      const tone = late ? 'late' : hasScope && pr.pct >= 100 ? 'full' : done.length ? 'going' : 'none';
      return { p, items: g.items, done, pr, pct: pr.pct, hasScope, last, late, tone, views: done.reduce((n, d) => n + (Number(d.views) || 0), 0) };
    });
  }
  function _peopleHTML(items, rows) {
    if (!rows.length) return `<div class="empty" style="padding:28px"><i data-lucide="users"></i><p>Nenhum influenciador ativo em ${MONTHS[_month.getMonth()]}.</p></div>`;
    const groups = { '': rows, none: rows.filter(r => r.tone === 'none'), going: rows.filter(r => r.tone === 'going' || r.tone === 'late'), full: rows.filter(r => r.tone === 'full') };
    const q = _q.trim().toLowerCase();
    const shown = (groups[_st] || rows).filter(r => !q || r.p.name.toLowerCase().includes(q) || String(r.p.agency || '').toLowerCase().includes(q))
      .sort((a, b) => (b.pct - a.pct) || (b.done.length - a.done.length) || a.p.name.localeCompare(b.p.name));
    const chip = (k, label) => `<button class="${_st === k ? 'on' : ''}" onclick="window._calSt('${k}')">${label} <b>${groups[k].length}</b></button>`;
    const last = monthEnd(_month).getDate();
    const today = iso(new Date());
    const days = Array.from({ length: last }, (_, i) => iso(new Date(_month.getFullYear(), _month.getMonth(), i + 1)));
    const open = new Set(JSON.parse(sessionStorage.getItem('cal_open') || '[]'));
    const line = (r) => {
      const byDay = {}; r.items.forEach(d => (byDay[d.due_date] = byDay[d.due_date] || []).push(d));
      const strip = days.map(k => {
        const ds = byDay[k]; const dd = parse(k); const we = ((dd.getDay() + 6) % 7) >= 5;
        if (!ds) return `<span class="cal-st ${we ? 'we' : ''} ${k === today ? 'today' : ''}" title="${dd.getDate()}/${_month.getMonth() + 1}: nada"></span>`;
        const n = ds.filter(P().isDone).length;
        const cls = n === ds.length ? 'done' : n ? 'part' : ds.some(d => P().dStatus(d) === 'late') ? 'late' : 'planned';
        return `<span class="cal-st on ${cls} ${k === today ? 'today' : ''}" title="${dd.getDate()}/${_month.getMonth() + 1}: ${esc(_kindsTxt(ds))}">${ds.length > 1 ? ds.length : ''}</span>`;
      }).join('');
      const scope = r.hasScope
        ? r.pr.rows.map(x => { const k = P().kindOf(x.s.kind); const ok = x.done >= x.s.qty;
            return `<span class="cal-sc ${ok ? 'ok' : x.done ? 'mid' : ''}" title="${esc(k.label)}${x.s.platform ? ' · ' + esc(x.s.platform) : ''}${x.reported ? ' · total informado pela agência' : ''}"><i data-lucide="${k.icon}"></i>${esc(k.label)} <b>${int(x.done)}/${int(x.s.qty)}</b></span>`; }).join('')
        : (r.items.length ? _countKinds(r.done).map(([k, n]) => `<span class="cal-sc"><i data-lucide="${P().kindOf(k).icon}"></i>${esc(P().kindOf(k).label)} <b>${n}</b></span>`).join('') : '');
      const list = [...r.items].sort((a, b) => b.due_date.localeCompare(a.due_date) || String(a.kind).localeCompare(String(b.kind)));
      return `<details class="cal-pp ${r.tone}" data-pid="${r.p.id}" ${open.has(r.p.id) ? 'open' : ''} ontoggle="window._calToggle(this)">
        <summary>
          <span class="cal-pp-id"><i class="cal-dot" style="background:${productColor(r.p.product_id)}"></i><span><b>${esc(r.p.name)}</b><em>${esc([_product === 'all' ? _prodName(r.p.product_id) : '', r.p.agency].filter(Boolean).join(' · ') || '—')}</em></span></span>
          <span class="cal-pp-prog">${r.hasScope ? `<span class="cal-pp-pct"><b>${r.pct}%</b> do escopo</span><span class="ptn-bar ${r.pct >= 100 ? 'full' : ''}"><i style="width:${Math.min(100, r.pct)}%"></i></span>` : '<span class="cal-pp-pct dim">sem escopo cadastrado</span>'}</span>
          <span class="cal-pp-scope">${scope || '<span class="dim">nada entregue ainda</span>'}</span>
          <span class="cal-pp-meta"><span><b>${r.done.length}</b> entrega${r.done.length === 1 ? '' : 's'}${r.views ? ` · ${int(r.views)} views` : ''}</span><em>${r.last ? `última em ${_dm(r.last)}` : 'nenhuma no mês'}${r.late ? ` · <span class="red">${r.late} atrasada${r.late > 1 ? 's' : ''}</span>` : ''}</em></span>
          <i data-lucide="chevron-down" class="cal-pp-chev"></i>
          <span class="cal-pp-strip" aria-label="Dias do mês com entrega">${strip}</span>
        </summary>
        <div class="cal-pp-body">
          ${list.length ? `<div class="ptn-rows">${list.map(d => _dRow(d, true)).join('')}</div>` : `<div class="ptn-hint">Nenhuma entrega registrada em ${MONTHS[_month.getMonth()]}.</div>`}
          <button class="btn btn-outline cal-pp-open" onclick="window._calPartner('${r.p.id}')"><i data-lucide="user"></i> Abrir perfil e escopo</button>
        </div>
      </details>`;
    };
    return `<div class="ptn-dfilters">
        <div class="ptn-seg sm ptn-dchips" role="tablist" aria-label="Situação">
          ${chip('', 'Todos')}${chip('none', 'Sem entrega')}${chip('going', 'Em andamento')}${chip('full', 'Escopo completo')}
        </div>
        <label class="ptn-search" style="margin-left:auto"><i data-lucide="search"></i><input id="cal-q" type="search" placeholder="Buscar influenciador ou agência" value="${esc(_q)}" oninput="window._calQ(this.value)"></label>
      </div>
      <div class="cal-pp-days" aria-hidden="true"><span></span><span class="cal-pp-strip">${days.map(k => { const dd = parse(k); return `<span class="${((dd.getDay() + 6) % 7) >= 5 ? 'we' : ''} ${k === today ? 'today' : ''}">${dd.getDate()}</span>`; }).join('')}</span></div>
      ${shown.length ? `<div class="cal-pps">${shown.map(line).join('')}</div>` : `<div class="empty"><i data-lucide="users"></i><p>Ninguém nesta situação.</p></div>`}
      <div class="ptn-legend"><span><i class="cal-tl-key done"></i>Dia com entrega feita</span><span><i class="cal-tl-key part"></i>Parte feita</span><span><i class="cal-tl-key planned"></i>Prevista</span><span><i class="cal-tl-key late"></i>Atrasada</span>
        <span class="cal-legend-heat">Número no dia = mais de uma entrega. Clique na linha para ver tudo que foi postado.</span></div>`;
  }
  window._calToggle = (el) => {
    const s = new Set(JSON.parse(sessionStorage.getItem('cal_open') || '[]'));
    if (el.open) s.add(el.dataset.pid); else s.delete(el.dataset.pid);
    sessionStorage.setItem('cal_open', JSON.stringify([...s]));
    if (el.open) lucide.createIcons();
  };

  // ── POR DIA ──
  // Agenda do mais recente para o mais antigo; em cada dia, quem postou e o quê.
  function _daysHTML(items) {
    if (!items.length) return `<div class="empty" style="padding:28px"><i data-lucide="calendar-x"></i><p>Nenhuma entrega em ${MONTHS[_month.getMonth()]}.</p></div>`;
    const q = _q.trim().toLowerCase();
    const its = items.filter(x => !q || x.p.name.toLowerCase().includes(q) || String(x.p.agency || '').toLowerCase().includes(q));
    const byDay = {};
    its.forEach(x => (byDay[x.d.due_date] = byDay[x.d.due_date] || []).push(x));
    const today = iso(new Date());
    const keys = Object.keys(byDay).sort().reverse();
    const dayBlock = (k) => {
      const dd = parse(k); const list = byDay[k];
      const done = list.filter(x => P().isDone(x.d));
      const views = done.reduce((n, x) => n + (Number(x.d.views) || 0), 0);
      const groups = _byPartner(list).sort((a, b) => a.p.name.localeCompare(b.p.name));
      const wd = WEEKDAYS[(dd.getDay() + 6) % 7];
      return `<section class="cal-ag-day ${k === today ? 'today' : ''} ${k > today ? 'future' : ''}">
        <header class="cal-ag-hd">
          <span class="cal-ag-date"><b>${dd.getDate()}</b><em>${wd}${k === today ? ' · hoje' : ''}</em></span>
          <span class="cal-ag-sum"><b>${done.length} entrega${done.length === 1 ? '' : 's'}</b>${list.length - done.length ? ` · ${list.length - done.length} prevista${list.length - done.length === 1 ? '' : 's'}` : ''} · ${groups.length} influenciador${groups.length === 1 ? '' : 'es'}${views ? ` · ${int(views)} views` : ''}</span>
        </header>
        <div class="cal-ag-list">${groups.map(g => `
          <div class="cal-ag-grp">
            <button class="cal-dgrp-hd" onclick="window._calPartner('${g.p.id}')" title="Abrir perfil">
              <i class="cal-dot" style="background:${productColor(g.p.product_id)}"></i><b>${esc(g.p.name)}</b>
              <em>${esc([_product === 'all' ? _prodName(g.p.product_id) : '', g.p.agency].filter(Boolean).join(' · '))}</em>
              <span class="cal-dgrp-kinds">${esc(_kindsTxt(g.items))}</span><i data-lucide="chevron-right"></i></button>
            <div class="ptn-rows">${g.items.sort((a, b) => String(a.kind).localeCompare(String(b.kind)) || String(a.title).localeCompare(String(b.title))).map(d => _dRow(d, false)).join('')}</div>
          </div>`).join('')}</div>
      </section>`;
    };
    return `<div class="ptn-dfilters">
        <span class="cal-ag-note">${keys.length} dia${keys.length === 1 ? '' : 's'} com entrega em ${MONTHS[_month.getMonth()]}, do mais recente para o mais antigo</span>
        <label class="ptn-search" style="margin-left:auto"><i data-lucide="search"></i><input id="cal-q" type="search" placeholder="Buscar influenciador ou agência" value="${esc(_q)}" oninput="window._calQ(this.value)"></label>
      </div>
      ${keys.length ? `<div class="cal-ag">${keys.map(dayBlock).join('')}</div>` : '<div class="empty"><i data-lucide="search-x"></i><p>Ninguém com esse nome no mês.</p></div>'}`;
  }

  // Detalhe do dia: entregas agrupadas por influenciador (ou só de um, se vier pid)
  window._calDay = (key, pid) => {
    const its = _monthItems().filter(x => x.d.due_date === key && (!pid || x.p.id === pid));
    const prodName = (id) => products().find(x => x.id === id)?.name || '';
    const nDone = its.filter(x => P().isDone(x.d)).length;
    const groups = _byPartner(its);
    const title = pid && groups[0] ? `${groups[0].p.name} · ${fmtDay(key)}` : `${fmtDay(key)} · ${nDone} entrega${nDone === 1 ? '' : 's'} feita${nDone === 1 ? '' : 's'}${its.length - nDone ? ` · ${its.length - nDone} prevista${its.length - nDone === 1 ? '' : 's'}` : ''}`;
    openModal(title, groups.map(g => `
      <div class="cal-dgrp">
        <button class="cal-dgrp-hd" onclick="window._calPartner('${g.p.id}')" title="Abrir perfil">
          <i class="cal-dot" style="background:${productColor(g.p.product_id)}"></i><b>${esc(g.p.name)}</b>
          <em>${esc([prodName(g.p.product_id), g.p.agency].filter(Boolean).join(' · '))}</em>
          <span class="cal-dgrp-kinds">${esc(_kindsTxt(g.items))}</span><i data-lucide="chevron-right"></i></button>
        <div class="ptn-rows">${g.items.sort((a, b) => String(a.kind).localeCompare(String(b.kind)) || String(a.title).localeCompare(String(b.title))).map(d => {
          const s = P().dStatus(d); const st = P().D_STATUS[s]; const k = P().kindOf(d.kind); const ml = P().metricLine ? P().metricLine(d) : '';
          return `<div class="ptn-row cal-day-row" onclick="closeModal();setTimeout(()=>window._ptnOpenDelivery('${d.id}'),220)">
            <span class="ptn-row-kind"><i data-lucide="${k.icon}"></i>${esc(k.label)}${d.platform ? ` <em>${esc(d.platform)}</em>` : ''}</span>
            <span class="ptn-row-title"><span>${esc(d.title || '')}</span>${ml ? `<small>${esc(ml)}</small>` : ''}</span>
            ${d.link ? `<a class="ptn-row-link" href="${esc(d.link)}" target="_blank" rel="noopener" onclick="event.stopPropagation()" title="Abrir post"><i data-lucide="external-link"></i></a>` : '<span class="ptn-row-link"></span>'}
            <span class="ptn-chip" style="--c:${st.color}">${st.label}</span>
          </div>`;
        }).join('')}</div>
      </div>`).join(''), `<button class="btn btn-theme" onclick="closeModal()">Fechar</button>`, { wide: true });
    lucide.createIcons();
  };
  // Abre o parceiro no módulo Parceiros, já na aba do produto dele
  window._calPartner = (id) => {
    const p = (STATE.crm.partners || []).find(x => x.id === id);
    if (!p) return;
    sessionStorage.setItem('ptn_product', p.product_id || '');
    openMod('partners');
    setTimeout(() => { window._ptnProduct && window._ptnProduct(p.product_id); window._ptnOpen && window._ptnOpen(id); }, 500);
  };
})();
