// ══════════════════════════════════════════════════════════
// DASHBOARD — Resultados dos afiliados + funil comercial
// ══════════════════════════════════════════════════════════
// Dinheiro aqui vem SÓ dos resultados dos afiliados (public.reports →
// STATE.reports + resultados dos parceiros fixos, via AFF.all()):
// depósitos, cadastros, FTDs e lucro (NGR).
// A pipeline (schema `crm`) entra apenas como funil: contagens de
// negociações, reuniões, fechamentos e conversão — nunca valor.
// ══════════════════════════════════════════════════════════

(function () {
  // Filtros do dashboard
  const F = { period: '30d', scope: 'all' };

  // Universo de marca (js/shell.js): resultados e funil só daquela marca.
  // No 3C (sem marca) o dashboard soma tudo, como antes.
  const _bp = () => (window.brandProduct ? brandProduct() : null);
  const _affAll = () => {
    const p = _bp(), all = AFF.all();
    if (p) return all.filter(r => String(r.brand || '').toLowerCase() === String(p.name || '').toLowerCase());
    // No 3C: só marcas visíveis (oculta em Configurações > Produtos fica de fora)
    const vis = new Set((STATE.crm?.products || []).filter(x => x.status !== 'inactive').map(x => String(x.name || '').toLowerCase()));
    return all.filter(r => vis.has(String(r.brand || '').toLowerCase()));
  };
  // Marcas na ordem do sistema, para segmentar resultados no 3C (nunca somar marcas)
  const _brands = () => {
    const vis = window.visibleProducts ? visibleProducts(STATE.crm?.products || []) : (STATE.crm?.products || []);
    const names = new Set(_affAll().map(r => String(r.brand || 'Outros')));
    const list = vis.filter(p => names.has(p.name)).map(p => ({ name: p.name, color: (window.brandMeta ? brandMeta(p).accent : '') || prodColor(p), p }));
    // Só marcas cadastradas (relatório de casa antiga sem produto fica de fora)
    return list;
  };
  const _affRows = (s, e) => _affAll().filter(r => {
    const d = String(r.date || '').substring(0, 10);
    return d && (!s || d >= s) && (!e || d <= e);
  });
  const _scopeLabel = (sc) => {
    if (sc === 'b2b' || sc === 'b2c') return sc.toUpperCase();
    const p = (STATE.crm?.products || []).find(x => String(x.name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_') === sc);
    return p ? p.name : sc;
  };

  // Etapas: "Negócio Fechado" = ganho; "Follow Up" = pós-fechamento
  function _stageName(stageId) {
    const s = (STATE.crm?.stages || []).find(x => x.id === stageId);
    return (s?.name || '').toLowerCase();
  }
  function _isWonStage(stageId) {
    const name = _stageName(stageId);
    return name.includes('ganho') || name === 'ativo' || (name.includes('fechado') && !name.includes('perd'));
  }
  function _isLostStage(stageId) {
    const name = _stageName(stageId);
    return name.includes('perd') || name.includes('descart');
  }
  function _isFollowUpStage(stageId) { return _stageName(stageId).includes('follow'); }
  function _isMeetingStage(stageId) { return _stageName(stageId).includes('reuni'); }
  function _isFinalStage(stageId) {
    const name = _stageName(stageId);
    return name.includes('contrato') || name.includes('negocia');
  }
  function _isOpen(c) { return !_isWonStage(c.stage_id) && !_isLostStage(c.stage_id) && !_isFollowUpStage(c.stage_id); }
  function _daysSince(ts) { return ts ? Math.max(0, Math.floor((Date.now() - new Date(ts).getTime()) / 86400000)) : 0; }

  // ── MOUNT ─────────────────────────────────────────────────
  async function bDash(el) {
    el.innerHTML = `
    <div class="mod-wrap">
      ${modHdr('Dashboard — Comercial')}
      ${heroHTML('dashboard', 'CRM Comercial', 'Dashboard', _bp() ? `Resultados e funil comercial do ${_bp().name}` : 'Resultados dos afiliados e saúde do funil comercial de todas as marcas')}
      <div class="mod-main">

        <!-- FILTROS -->
        <div class="dash-filters">
          <div class="pipe-filter-group">
            <label>Período</label>
            <select class="fi pipe-filter-select" onchange="window._dashSetPeriod(this.value)">
              <option value="7d">Últimos 7 dias</option>
              <option value="30d" selected>Últimos 30 dias</option>
              <option value="90d">Últimos 90 dias</option>
              <option value="ytd">Este ano</option>
              <option value="all">Todo histórico</option>
            </select>
          </div>
          ${_bp() ? '' : `<div class="pipe-filter-group">
            <label>Funil</label>
            <select class="fi pipe-filter-select" onchange="window._dashSetScope(this.value)">
              <option value="all"${F.scope === 'all' ? ' selected' : ''}>Todos os funis</option>
              ${(window._pcrmProductScopes ? _pcrmProductScopes() : []).concat(['b2c', 'b2b']).map(sc => `<option value="${sc}"${F.scope === sc ? ' selected' : ''}>Apenas ${_scopeLabel(sc)}</option>`).join('')}
            </select>
          </div>`}
        </div>

        <!-- RESULTADOS DOS AFILIADOS -->
        <div class="dash-section-hdr">
          <h2>Resultados dos afiliados</h2>
          <span id="dash-aff-sub">—</span>
        </div>
        <div class="dash-kpi-row" id="dash-aff-kpis"></div>

        <div class="dash-charts-grid">
          <div class="dash-chart-card">
            <div class="dash-chart-hdr">
              <h3>NGR por mês${_bp() ? '' : ' e marca'}</h3>
              <span class="dash-chart-sub" id="dash-ngr-sub">—</span>
            </div>
            <canvas id="dash-chart-ngr" height="180"></canvas>
          </div>
          <div class="dash-chart-card">
            <div class="dash-chart-hdr">
              <h3>FTDs por marca</h3>
              <span class="dash-chart-sub" id="dash-ftd-sub">—</span>
            </div>
            <canvas id="dash-chart-ftd" height="180"></canvas>
          </div>
        </div>

        <!-- FUNIL COMERCIAL -->
        <div class="dash-section-hdr">
          <h2>Funil comercial</h2>
          <span id="dash-funnel-sub">—</span>
        </div>
        <div class="dash-kpi-row" id="dash-kpis"></div>

        <div class="dash-lists-grid">
          <div class="dash-list-card">
            <div class="dash-list-hdr">
              <h3>Em fase final</h3>
              <span class="dash-list-sub" id="dash-closing-sub">—</span>
            </div>
            <div class="dash-list" id="dash-closing-list"></div>
          </div>
          <div class="dash-list-card">
            <div class="dash-list-hdr">
              <h3>Fontes dos clientes</h3>
              <span class="dash-list-sub">Origem dos contatos que viraram cliente</span>
            </div>
            <div class="dash-list" id="dash-sources-list"></div>
          </div>
        </div>

      </div>
    </div>`;

    // Load CRM se necessário
    if (!STATE.crm?.loaded && window.CRM?.loadAll) {
      const ok = await CRM.loadAll();
      if (!ok && STATE.user) toast('Não foi possível carregar os dados do CRM — os números abaixo podem estar zerados. Recarregue a página.', 'e');
    }
    _renderAll();
    lucide.createIcons();
  }
  window.bDash = bDash;
  window._dashRefresh = () => { if (document.querySelector('#mod-dashboard.active')) { _renderAll(); lucide.createIcons(); } };

  // ── FILTROS ────────────────────────────────────────────────
  window._dashSetPeriod = (v) => { F.period = v; _renderAll(); };
  window._dashSetScope = (v) => { F.scope = v; _renderAll(); };

  // ── CÁLCULOS ───────────────────────────────────────────────
  function _cardsFiltered() {
    let cards = STATE.crm?.cards || [];
    const p = _bp();
    if (p) {
      const sc = window.brandScope ? brandScope() : null;
      return cards.filter(c => c.product_id === p.id || (sc && c.scope === sc));
    }
    if (F.scope !== 'all') cards = cards.filter(c => c.scope === F.scope);
    return cards;
  }

  function _periodWindow() {
    const now = new Date();
    const start = new Date();
    if (F.period === '7d') start.setDate(start.getDate() - 7);
    else if (F.period === '30d') start.setDate(start.getDate() - 30);
    else if (F.period === '90d') start.setDate(start.getDate() - 90);
    else if (F.period === 'ytd') { start.setMonth(0); start.setDate(1); start.setHours(0, 0, 0, 0); }
    else return { start: new Date(0), end: now };
    return { start, end: now };
  }
  function _periodLabel() {
    return { '7d': 'últimos 7 dias', '30d': 'últimos 30 dias', '90d': 'últimos 90 dias', ytd: 'este ano', all: 'todo histórico' }[F.period] || '';
  }
  function _delta(cur, prev) {
    if (prev > 0) return Math.round((cur - prev) / prev * 100);
    return cur > 0 ? 100 : 0;
  }

  // Resultados dos afiliados no período (e no período anterior, p/ delta)
  function _computeAffiliate() {
    const { start, end } = _periodWindow();
    const periodDays = Math.max(1, Math.round((end - start) / 86400000));
    const prevStart = new Date(start); prevStart.setDate(prevStart.getDate() - periodDays);
    const prevEnd = new Date(start); prevEnd.setDate(prevEnd.getDate() - 1);
    const all = F.period === 'all';
    const cur = AFF.sum(_affRows(all ? null : AFF.dateKey(start), AFF.dateKey(end)));
    const prev = all ? AFF.sum([]) : AFF.sum(_affRows(AFF.dateKey(prevStart), AFF.dateKey(prevEnd)));
    return { cur, prev, hasData: _affAll().length > 0 };
  }

  function _computeFunnel() {
    const cards = _cardsFiltered();
    const { start, end } = _periodWindow();
    const inPeriod = (d) => { const t = new Date(d).getTime(); return t >= start.getTime() && t <= end.getTime(); };
    const periodDays = (end - start) / 86400000;
    const prevStart = new Date(start); prevStart.setDate(prevStart.getDate() - periodDays);
    const prevInPeriod = (d) => { const t = new Date(d).getTime(); return t >= prevStart.getTime() && t < start.getTime(); };

    const wonInPeriod = cards.filter(c => _isWonStage(c.stage_id) && inPeriod(c.updated_at));
    const prevWon = cards.filter(c => _isWonStage(c.stage_id) && prevInPeriod(c.updated_at));
    const openCards = cards.filter(_isOpen);
    const stalled = openCards.filter(c => _daysSince(c.updated_at) >= 7).length;
    const meetings = cards.filter(c => _isMeetingStage(c.stage_id)).length;
    const followUp = cards.filter(c => _isFollowUpStage(c.stage_id)).length;
    const createdInPeriod = cards.filter(c => inPeriod(c.created_at)).length;

    // Conversão: contatos status = customer vs total não-churned
    const contacts = STATE.crm?.contacts || [];
    const customers = contacts.filter(c => c.status === 'customer').length;
    const nonChurned = contacts.filter(c => c.status !== 'churned').length;
    const conversionRate = nonChurned > 0 ? Math.round(customers / nonChurned * 100) : 0;

    return {
      wonCount: wonInPeriod.length, wonDelta: _delta(wonInPeriod.length, prevWon.length),
      openCount: openCards.length, stalled, meetings, followUp, createdInPeriod,
      conversionRate, customers, total: cards.length,
    };
  }

  // ── RENDER ────────────────────────────────────────────────
  function _renderAll() {
    _renderAffiliateKPIs();
    _renderNgrChart();
    _renderFtdChart();
    _renderFunnelKPIs();
    _renderFinalStage();
    _renderSources();
  }

  function _renderAffiliateKPIs() {
    const { cur, prev, hasData } = _computeAffiliate();
    const el = document.getElementById('dash-aff-kpis');
    const sub = document.getElementById('dash-aff-sub');
    if (sub) sub.textContent = hasData
      ? `${_periodLabel()} · ${_bp() ? `${cur.affiliates.size} parceiro${cur.affiliates.size === 1 ? '' : 's'} com resultado` : 'separado por marca'}`
      : 'nenhum resultado lançado ainda';
    if (!el) return;
    el.hidden = !hasData || (!cur.deposits && !cur.registrations && !cur.ftd && !cur.ngr);
    // Um bloco por marca: resultado do período + quem trouxe (parceiros)
    el.classList.remove('dash-kpi-row'); el.classList.add('dash-brs');
    _renderBrandBlocks(el); return;
    const deltaHTML = (d) => F.period === 'all' ? `<div class="dash-kpi-delta">todo histórico</div>` : `
        <div class="dash-kpi-delta ${d > 0 ? 'pos' : d < 0 ? 'neg' : ''}">
          <i data-lucide="${d >= 0 ? 'arrow-up-right' : 'arrow-down-right'}"></i>
          ${d >= 0 ? '+' : ''}${d}% vs anterior
        </div>`;
    el.innerHTML = `
      <div class="dash-kpi" style="--kpi-accent:#3b82f6">
        <div class="dash-kpi-hdr"><i data-lucide="wallet"></i><span>Depósitos</span></div>
        <div class="dash-kpi-val">${_fmt(cur.deposits)}</div>
        ${deltaHTML(_delta(cur.deposits, prev.deposits))}
        <div class="dash-kpi-sub">volume depositado pelos jogadores</div>
      </div>
      <div class="dash-kpi" style="--kpi-accent:#a855f7">
        <div class="dash-kpi-hdr"><i data-lucide="user-plus"></i><span>Cadastros</span></div>
        <div class="dash-kpi-val">${_fmtInt(cur.registrations)}</div>
        ${deltaHTML(_delta(cur.registrations, prev.registrations))}
        <div class="dash-kpi-sub">contas criadas via afiliados</div>
      </div>
      <div class="dash-kpi" style="--kpi-accent:#f59e0b">
        <div class="dash-kpi-hdr"><i data-lucide="badge-check"></i><span>FTDs</span></div>
        <div class="dash-kpi-val">${_fmtInt(cur.ftd)}</div>
        ${deltaHTML(_delta(cur.ftd, prev.ftd))}
        <div class="dash-kpi-sub">${_fmtInt(cur.qftd)} qualificados (QFTD)</div>
      </div>
      <div class="dash-kpi" style="--kpi-accent:#10b981">
        <div class="dash-kpi-hdr"><i data-lucide="banknote"></i><span>Lucro (NGR)</span></div>
        <div class="dash-kpi-val" style="${cur.ngr < 0 ? 'color:var(--red)' : ''}">${_fmt(cur.ngr)}</div>
        ${deltaHTML(_delta(cur.ngr, prev.ngr))}
        <div class="dash-kpi-sub">net gaming revenue no período</div>
      </div>
    `;
    if (window.lucide) lucide.createIcons();
  }

  function _renderFunnelKPIs() {
    const k = _computeFunnel();
    const el = document.getElementById('dash-kpis');
    const sub = document.getElementById('dash-funnel-sub');
    if (el) el.hidden = !k.total;
    if (sub) sub.textContent = `${k.total} negociaç${k.total === 1 ? 'ão' : 'ões'} · ${_bp() ? _bp().name : (F.scope === 'all' ? 'todos os funis' : _scopeLabel(F.scope))}`;
    if (!el) return;
    el.innerHTML = `
      <div class="dash-kpi" style="--kpi-accent:#10b981">
        <div class="dash-kpi-hdr"><i data-lucide="handshake"></i><span>Negócios fechados</span></div>
        <div class="dash-kpi-val">${k.wonCount}</div>
        <div class="dash-kpi-delta ${k.wonDelta >= 0 ? 'pos' : 'neg'}">
          <i data-lucide="${k.wonDelta >= 0 ? 'arrow-up-right' : 'arrow-down-right'}"></i>
          ${k.wonDelta >= 0 ? '+' : ''}${k.wonDelta}% vs anterior
        </div>
        <div class="dash-kpi-sub">${k.followUp} em follow up</div>
      </div>
      <div class="dash-kpi" style="--kpi-accent:#3b82f6">
        <div class="dash-kpi-hdr"><i data-lucide="calendar-check"></i><span>Reuniões agendadas</span></div>
        <div class="dash-kpi-val">${k.meetings}</div>
        <div class="dash-kpi-delta">na etapa agora</div>
        <div class="dash-kpi-sub">${k.createdInPeriod} negociações novas no período</div>
      </div>
      <div class="dash-kpi" style="--kpi-accent:#f59e0b">
        <div class="dash-kpi-hdr"><i data-lucide="git-branch"></i><span>Em andamento</span></div>
        <div class="dash-kpi-val">${k.openCount}</div>
        <div class="dash-kpi-delta ${k.stalled ? 'neg' : ''}">${k.stalled ? `<i data-lucide="hourglass"></i>${k.stalled} parada${k.stalled === 1 ? '' : 's'} há 7+ dias` : 'nenhuma parada'}</div>
        <div class="dash-kpi-sub">wishlist → contrato</div>
      </div>
      <div class="dash-kpi" style="--kpi-accent:#e4407f">
        <div class="dash-kpi-hdr"><i data-lucide="percent"></i><span>Taxa de conversão</span></div>
        <div class="dash-kpi-val">${k.conversionRate}%</div>
        <div class="dash-kpi-delta">contatos → clientes</div>
        <div class="dash-kpi-sub">${k.customers} clientes ativos</div>
      </div>
    `;
    if (window.lucide) lucide.createIcons();
  }

  // Resultado de cada marca no período e os parceiros que trouxeram (ranking)
  const _openAll = new Set();
  window._dashToggleAll = (b) => { _openAll.has(b) ? _openAll.delete(b) : _openAll.add(b); _renderAffiliateKPIs(); };
  window._dashOpenPartner = (id) => {
    const p = (STATE.crm?.partners || []).find(x => x.id === id);
    if (!p || !window._ptnOpen) return;
    window._ptnOpen(id, 'resultados');
  };
  function _renderBrandBlocks(el) {
    const { start, end } = _periodWindow();
    const periodDays = Math.max(1, Math.round((end - start) / 86400000));
    const prevStart = new Date(start); prevStart.setDate(prevStart.getDate() - periodDays);
    const prevEnd = new Date(start); prevEnd.setDate(prevEnd.getDate() - 1);
    const all = F.period === 'all';
    const s0 = all ? null : AFF.dateKey(start), e0 = AFF.dateKey(end);
    const partners = new Map((STATE.crm?.partners || []).map(p => [p.id, p]));
    const affs = new Map((STATE.affiliates || []).map(a => [a.id, a]));
    const nameOf = (id) => { const k = String(id || ''); return k.startsWith('ptn:') ? (partners.get(k.slice(4))?.name || 'Parceiro removido') : (affs.get(k)?.name || k || 'Sem identificação'); };
    const dl = (c, p) => {
      if (all) return '<em>todo o histórico</em>';
      if (!(p > 0)) return c ? '<em>sem base anterior</em>' : '<em>&nbsp;</em>';
      const v = _delta(c, p);
      return `<em class="${v > 0 ? 'pos' : v < 0 ? 'neg' : ''}">${v > 0 ? '+' : ''}${v}% vs período anterior</em>`;
    };
    const blocks = _brands().map(b => {
      const rows = _affRows(s0, e0).filter(r => String(r.brand || '') === b.name);
      const c = AFF.sum(rows);
      const p = all ? AFF.sum([]) : AFF.sum(_affRows(AFF.dateKey(prevStart), AFF.dateKey(prevEnd)).filter(r => String(r.brand || '') === b.name));
      // por parceiro
      const by = new Map();
      rows.forEach(r => {
        const k = String(r.affiliateId || '');
        const t = by.get(k) || { id: k, deposits: 0, registrations: 0, ftd: 0, ngr: 0 };
        t.deposits += Number(r.deposits) || 0; t.registrations += Number(r.registrations) || 0;
        t.ftd += Number(r.ftd) || 0; t.ngr += Number(r.netRev) || 0;
        by.set(k, t);
      });
      const list = [...by.values()].filter(x => x.deposits || x.registrations || x.ftd || x.ngr)
        .sort((x, y) => (y.deposits - x.deposits) || (y.registrations - x.registrations));
      const open = _openAll.has(b.name), LIM = 8;
      const shown = open ? list : list.slice(0, LIM);
      const top = list.length ? list[0].deposits || 1 : 1;
      const share = (v, t) => t ? Math.round(v / t * 100) : 0;
      const top3 = list.slice(0, 3).reduce((t, x) => t + x.deposits, 0);
      const kpi = (lbl, val, sub, cls = '') => `<div class="dash-br-kpi ${cls}"><small>${lbl}</small><b>${val}</b>${sub}</div>`;
      const row = (x, i) => {
        const pid = x.id.startsWith('ptn:') ? x.id.slice(4) : '';
        const pr = partners.get(pid);
        return `<tr ${pid ? `onclick="window._dashOpenPartner('${pid}')" class="link"` : ''}>
          <td class="rk">${i + 1}</td>
          <td class="nm"><b>${_esc(nameOf(x.id))}</b>${pr?.agency ? `<small>${_esc(pr.agency)}</small>` : ''}</td>
          <td><span class="dash-br-bar"><i style="width:${Math.max(2, Math.round(x.deposits / top * 100))}%;background:${b.color}"></i></span></td>
          <td><b>${_fmt(x.deposits)}</b><small>${share(x.deposits, c.deposits)}% do total</small></td>
          <td>${_fmtInt(x.registrations)}</td>
          <td>${_fmtInt(x.ftd)}</td>
          <td class="${x.ngr < 0 ? 'neg' : ''}">${x.ngr ? _fmt(x.ngr) : '—'}</td>
        </tr>`;
      };
      return `<section class="dash-br" style="--bc:${b.color}">
        <header class="dash-br-head">${b.p ? prodMark(b.p, 26) : ''}<h3>${_esc(b.name)}</h3>
          <span>${list.length} parceiro${list.length === 1 ? '' : 's'} com resultado${list.length > 2 && c.deposits ? ` · os 3 maiores trazem ${share(top3, c.deposits)}% dos depósitos` : ''}</span></header>
        <div class="dash-br-kpis">
          ${kpi('Depósitos', _fmt(c.deposits), dl(c.deposits, p.deposits), 'big')}
          ${kpi('Cadastros', _fmtInt(c.registrations), dl(c.registrations, p.registrations))}
          ${kpi('FTDs', _fmtInt(c.ftd), dl(c.ftd, p.ftd))}
          ${kpi('Conversão', c.registrations ? Math.round(c.ftd / c.registrations * 100) + '%' : '—', '<em>cadastro → FTD</em>')}
          ${kpi('Lucro (NGR)', c.ngr ? _fmt(c.ngr) : '—', c.ngr ? dl(c.ngr, p.ngr) : '<em>sem NGR no backoffice</em>', c.ngr < 0 ? 'neg' : '')}
        </div>
        ${list.length ? `<div class="dash-br-who"><div class="dash-br-who-h">Quem trouxe o resultado</div>
          <table class="dash-br-tbl"><thead><tr><th></th><th>Parceiro</th><th></th><th>Depósitos</th><th>Cadastros</th><th>FTDs</th><th>NGR</th></tr></thead>
          <tbody>${shown.map(row).join('')}</tbody></table>
          ${list.length > LIM ? `<button class="dash-br-more" onclick="window._dashToggleAll('${_esc(b.name)}')">${open ? 'Mostrar só os 8 maiores' : `Ver todos os ${list.length} parceiros`}</button>` : ''}</div>`
          : '<div class="dash-br-empty">Nenhum parceiro com resultado no período.</div>'}
      </section>`;
    });
    el.innerHTML = blocks.join('') || '<div class="dash-br-empty">Nenhum resultado no período.</div>';
    if (window.lucide) lucide.createIcons();
  }

  // 3C: uma linha por marca, sem total geral (somar marcas diferentes distorce)
  function _renderBrandTable(el) {
    const { start, end } = _periodWindow();
    const periodDays = Math.max(1, Math.round((end - start) / 86400000));
    const prevStart = new Date(start); prevStart.setDate(prevStart.getDate() - periodDays);
    const prevEnd = new Date(start); prevEnd.setDate(prevEnd.getDate() - 1);
    const all = F.period === 'all';
    const of = (name, s0, e0) => AFF.sum(_affRows(s0, e0).filter(r => String(r.brand || 'Outros') === name));
    const d = (c, p) => {
      if (all) return '';
      if (!(p > 0)) return c ? '<em>sem base anterior</em>' : '<em>&nbsp;</em>';
      const v = _delta(c, p);
      return `<em class="${v > 0 ? 'pos' : v < 0 ? 'neg' : ''}">${v >= 0 ? '+' : ''}${v}%</em>`;
    };
    const rows = _brands().map(b => {
      const c = of(b.name, all ? null : AFF.dateKey(start), AFF.dateKey(end));
      const p = all ? AFF.sum([]) : of(b.name, AFF.dateKey(prevStart), AFF.dateKey(prevEnd));
      return `<tr style="--bc:${b.color}">
        <th><span class="dash-bt-name">${b.p ? prodMark(b.p, 18) : ''}${_esc(b.name)}</span><small>${c.affiliates.size} afiliado${c.affiliates.size === 1 ? '' : 's'}</small></th>
        <td><b>${_fmt(c.deposits)}</b>${d(c.deposits, p.deposits)}</td>
        <td><b>${_fmtInt(c.registrations)}</b>${d(c.registrations, p.registrations)}</td>
        <td><b>${_fmtInt(c.ftd)}</b>${d(c.ftd, p.ftd)}</td>
        <td><b style="${c.ngr < 0 ? 'color:var(--red)' : ''}">${_fmt(c.ngr)}</b>${d(c.ngr, p.ngr)}</td>
      </tr>`;
    }).join('');
    el.innerHTML = `<div class="dash-bt-wrap"><table class="dash-bt">
      <thead><tr><th>Marca</th><th>Depósitos</th><th>Cadastros</th><th>FTDs</th><th>Lucro (NGR)</th></tr></thead>
      <tbody>${rows}</tbody></table>
      ${all ? '' : '<p class="dash-bt-note">Variação contra o período anterior de mesmo tamanho.</p>'}</div>`;
    if (window.lucide) lucide.createIcons();
  }

  function _monthKeys(n) {
    const now = new Date();
    const keys = [];
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      keys.push({ key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '') });
    }
    return keys;
  }

  function _renderNgrChart() {
    const canvas = document.getElementById('dash-chart-ngr');
    if (!canvas || typeof Chart === 'undefined') return;
    const months = _monthKeys(12);
    if (window._dashNgrChart) window._dashNgrChart.destroy();
    const sub = document.getElementById('dash-ngr-sub');
    if (!_bp()) {
      // 3C: uma barra por marca em cada mês (lado a lado, sem empilhar)
      const bs = _brands();
      const map = {}; bs.forEach(b => { map[b.name] = {}; months.forEach(m => map[b.name][m.key] = 0); });
      _affAll().forEach(r => {
        const k = String(r.date || '').substring(0, 7), b = String(r.brand || 'Outros');
        if (map[b] && map[b][k] !== undefined) map[b][k] += Number(r.netRev) || 0;
      });
      if (sub) sub.textContent = _affAll().length ? 'por marca · últimos 12m' : 'Sem dados';
      window._dashNgrChart = new Chart(canvas.getContext('2d'), {
        type: 'bar',
        data: { labels: months.map(m => m.label), datasets: bs.map(b => ({ label: b.name, data: months.map(m => map[b.name][m.key]), backgroundColor: b.color, borderRadius: 4 })) },
        options: _chartOpts(false, (v) => _fmt(v), true)
      });
      return;
    }
    const map = {}; months.forEach(m => map[m.key] = 0);
    _affAll().forEach(r => {
      const k = String(r.date || '').substring(0, 7);
      if (map[k] !== undefined) map[k] += Number(r.netRev) || 0;
    });
    const data = months.map(m => map[m.key]);
    const total = data.reduce((s, v) => s + v, 0);
    if (sub) sub.textContent = _affAll().length ? `Total 12m: ${_fmt(total)}` : 'Sem dados';
    const pos = cssVar('--theme'), neg = cssVar('--red', '#ef4444');
    window._dashNgrChart = new Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: months.map(m => m.label),
        datasets: [{ data, backgroundColor: data.map(v => v < 0 ? neg : pos), borderRadius: 4 }]
      },
      options: _chartOpts(false, (v) => _fmt(v))
    });
  }

  function _renderFtdChart() {
    const canvas = document.getElementById('dash-chart-ftd');
    if (!canvas || typeof Chart === 'undefined') return;
    const months = _monthKeys(6);
    const byBrand = {};
    _affAll().forEach(r => {
      const k = String(r.date || '').substring(0, 7);
      if (!months.some(m => m.key === k)) return;
      const b = r.brand || 'Outros';
      if (!byBrand[b]) { byBrand[b] = {}; months.forEach(m => byBrand[b][m.key] = 0); }
      byBrand[b][k] += Number(r.ftd) || 0;
    });
    const bs = _brands().filter(b => byBrand[b.name]);
    document.getElementById('dash-ftd-sub').textContent = bs.length ? 'por marca · últimos 6m' : 'Sem dados';

    if (window._dashFtdChart) window._dashFtdChart.destroy();
    window._dashFtdChart = new Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: months.map(m => m.label),
        datasets: bs.map(b => ({ label: b.name, data: months.map(m => byBrand[b.name][m.key]), backgroundColor: b.color, borderRadius: 4 }))
      },
      options: _chartOpts(false, null, true)
    });
  }

  function _renderFinalStage() {
    const cards = _cardsFiltered()
      .filter(c => _isFinalStage(c.stage_id))
      .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at))
      .slice(0, 5);
    const el = document.getElementById('dash-closing-list');
    const sub = document.getElementById('dash-closing-sub');
    if (sub) sub.textContent = `${cards.length} em negociação ou contrato`;
    if (!el) return;
    if (!cards.length) {
      el.innerHTML = `<div class="dash-empty">Nenhuma negociação em fase final.</div>`;
      return;
    }
    el.innerHTML = cards.map(c => {
      const contact = (STATE.crm.contacts || []).find(x => x.id === c.contact_id);
      const stage = (STATE.crm.stages || []).find(x => x.id === c.stage_id);
      const _cp = (STATE.crm?.products || []).find(x => x.id === c.product_id);
      const scopeCol = c.scope === 'b2b' ? 'var(--blue)' : c.scope === 'b2c' ? 'var(--theme)' : (_cp?.color || 'var(--theme)');
      const days = _daysSince(c.updated_at);
      return `<div class="dash-list-item" onclick="openMod('pipeline')">
        <span class="dash-list-dot" style="background:${scopeCol}"></span>
        <div class="dash-list-main">
          <div class="dash-list-title">${_esc(c.title)}</div>
          <div class="dash-list-meta">${_esc(contact?.name || '—')} · ${days === 0 ? 'atualizado hoje' : `há ${days} dia${days === 1 ? '' : 's'}`}</div>
        </div>
        <div class="dash-list-prob" style="--sc:${stage?.color || 'var(--text)'}">${_esc(stage?.name || '—')}</div>
      </div>`;
    }).join('');
  }

  function _renderSources() {
    const customers = (STATE.crm?.contacts || []).filter(c => c.status === 'customer');
    const sources = {};
    customers.forEach(c => { const s = c.source || 'other'; sources[s] = (sources[s] || 0) + 1; });
    const total = customers.length;
    const el = document.getElementById('dash-sources-list');
    if (!el) return;
    if (!total) {
      el.innerHTML = `<div class="dash-empty">Nenhum cliente convertido ainda.</div>`;
      return;
    }
    const labels = { inbound: 'Inbound', outbound: 'Outbound', referral: 'Indicação', event: 'Evento', social: 'Redes sociais', other: 'Outro' };
    const colors = { inbound: 'var(--green)', outbound: 'var(--blue)', referral: 'var(--amber)', event: 'var(--purple)', social: 'var(--theme)', other: 'var(--text3)' };
    el.innerHTML = Object.entries(sources).sort((a, b) => b[1] - a[1]).map(([k, n]) => {
      const pct = Math.round(n / total * 100);
      return `<div class="dash-source-row">
        <span class="dash-source-dot" style="background:${colors[k] || 'var(--text3)'}"></span>
        <span class="dash-source-label">${labels[k] || k}</span>
        <span class="dash-source-bar"><span class="dash-source-fill" style="width:${pct}%;background:${colors[k] || 'var(--text3)'}"></span></span>
        <span class="dash-source-count">${n} <span style="color:var(--text3);font-weight:400">(${pct}%)</span></span>
      </div>`;
    }).join('');
  }

  function _chartOpts(stacked = false, tickFmt = null, legend = stacked) {
    const gridColor = cssVar('--gb', 'rgba(128,128,128,0.15)');
    const textColor = cssVar('--text3', '#8a919e');
    return {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: legend, position: 'bottom', labels: { color: textColor, font: { size: 11 }, usePointStyle: true, boxWidth: 6 } },
        tooltip: { backgroundColor: cssVar('--text'), titleColor: cssVar('--bg'), bodyColor: cssVar('--bg'), padding: 10, cornerRadius: 6, displayColors: legend },
      },
      scales: {
        x: { stacked, grid: { color: gridColor, display: false }, ticks: { color: textColor, font: { size: 10 } } },
        y: { stacked, beginAtZero: true, grid: { color: gridColor }, ticks: { color: textColor, font: { size: 10 }, ...(tickFmt ? { callback: tickFmt } : {}) } },
      }
    };
  }

  function _esc(s) { return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function _fmtInt(v) { return new Intl.NumberFormat('pt-BR').format(Math.round(Number(v) || 0)); }
  function _fmt(v) {
    if (!v) return 'R$ 0';
    if (v < 0) return '-' + _fmt(-v);
    if (v >= 1000000) return 'R$ ' + (v / 1000000).toFixed(1) + 'M';
    if (v >= 1000) return 'R$ ' + (v / 1000).toFixed(v >= 10000 ? 0 : 1) + 'k';
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 0 }).format(v);
  }
})();
