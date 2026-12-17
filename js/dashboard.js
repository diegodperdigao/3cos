// ══════════════════════════════════════════════════════════
// DASHBOARD — Resultados e comercial, sempre separados por marca
// ══════════════════════════════════════════════════════════
// Dinheiro aqui vem SÓ dos resultados dos afiliados (public.reports →
// STATE.reports + resultados dos parceiros fixos, via AFF.all()):
// depósitos, cadastros, FTDs e lucro (NGR).
// A pipeline (schema `crm`) entra apenas como funil: contagens de
// negociações, reuniões, fechamentos e conversão — nunca valor.
// ══════════════════════════════════════════════════════════

(function () {
  // Filtros do dashboard
  const F = { period: 'mtd' };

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
    ${modHdr('Dashboard — Comercial')}
    <div class="mod-body">
      ${heroHTML('dashboard', 'CRM Comercial', 'Dashboard', _bp() ? `Resultados e funil comercial do ${_bp().name}` : 'Resultados dos afiliados e saúde do funil comercial de todas as marcas')}
      <div class="mod-main">

        <!-- PERÍODO -->
        <div class="dash-period" id="dash-period"></div>

        <!-- RESULTADOS POR MARCA -->
        <div class="dash-section-hdr">
          <h2>Resultados</h2>
          <span id="dash-aff-sub">—</span>
        </div>
        <div class="dash-brs" id="dash-aff-kpis"></div>

        <!-- COMERCIAL POR MARCA -->
        <div class="dash-section-hdr">
          <h2>Comercial</h2>
          <span id="dash-com-sub">—</span>
        </div>
        <div class="dash-coms" id="dash-coms"></div>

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

  // ── CÁLCULOS ───────────────────────────────────────────────
  const PERIODS = [['mtd', 'Este mês'], ['7d', '7 dias'], ['30d', '30 dias'], ['90d', '90 dias'], ['ytd', 'Este ano'], ['all', 'Tudo']];
  function _periodWindow() {
    const now = new Date();
    const start = new Date(); start.setHours(0, 0, 0, 0);
    if (F.period === 'mtd') start.setDate(1);
    else if (F.period === '7d') start.setDate(start.getDate() - 6);
    else if (F.period === '30d') start.setDate(start.getDate() - 29);
    else if (F.period === '90d') start.setDate(start.getDate() - 89);
    else if (F.period === 'ytd') { start.setMonth(0, 1); }
    else return { start: new Date(0), end: now };
    return { start, end: now };
  }
  // Janela anterior comparável: "Este mês" compara com os mesmos dias do mês passado
  function _prevWindow() {
    const { start, end } = _periodWindow();
    if (F.period === 'mtd') {
      const ps = new Date(start); ps.setMonth(ps.getMonth() - 1);
      const pe = new Date(end); pe.setMonth(pe.getMonth() - 1);
      if (pe.getMonth() !== ps.getMonth()) pe.setDate(0);
      return { start: ps, end: pe };
    }
    if (F.period === 'ytd') { const ps = new Date(start), pe = new Date(end); ps.setFullYear(ps.getFullYear() - 1); pe.setFullYear(pe.getFullYear() - 1); return { start: ps, end: pe }; }
    const days = Math.round((end - start) / 86400000) + 1;
    const pe = new Date(start); pe.setDate(pe.getDate() - 1);
    const ps = new Date(pe); ps.setDate(ps.getDate() - days + 1);
    return { start: ps, end: pe };
  }
  function _periodLabel() {
    return { mtd: 'este mês', '7d': 'últimos 7 dias', '30d': 'últimos 30 dias', '90d': 'últimos 90 dias', ytd: 'este ano', all: 'todo o histórico' }[F.period] || '';
  }
  function _prevLabel() {
    return { mtd: 'vs mesmos dias do mês passado', ytd: 'vs mesmo período do ano passado' }[F.period] || 'vs período anterior';
  }
  function _delta(cur, prev) {
    if (prev > 0) return Math.round((cur - prev) / prev * 100);
    return cur > 0 ? 100 : 0;
  }
  function _renderPeriod() {
    const el = document.getElementById('dash-period');
    if (!el) return;
    el.innerHTML = PERIODS.map(([k, l]) => `<button class="${F.period === k ? 'on' : ''}" onclick="window._dashSetPeriod('${k}')">${l}</button>`).join('');
  }

  // Resultados dos afiliados no período (e no período anterior, p/ delta)
  function _computeAffiliate() {
    const { start, end } = _periodWindow();
    const pw = _prevWindow();
    const all = F.period === 'all';
    const cur = AFF.sum(_affRows(all ? null : AFF.dateKey(start), AFF.dateKey(end)));
    const prev = all ? AFF.sum([]) : AFF.sum(_affRows(AFF.dateKey(pw.start), AFF.dateKey(pw.end)));
    return { cur, prev, hasData: _affAll().length > 0 };
  }

  // ── RENDER ────────────────────────────────────────────────
  function _renderAll() {
    _renderPeriod();
    _renderAffiliateKPIs();
    _renderCommercial();
  }

  function _renderAffiliateKPIs() {
    const { hasData } = _computeAffiliate();
    const el = document.getElementById('dash-aff-kpis');
    const sub = document.getElementById('dash-aff-sub');
    if (sub) sub.textContent = hasData ? `${_periodLabel()} · cada marca separada` : 'nenhum resultado lançado ainda';
    if (!el) return;
    _renderBrandBlocks(el);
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
    const pw = _prevWindow();
    const all = F.period === 'all';
    const s0 = all ? null : AFF.dateKey(start), e0 = AFF.dateKey(end);
    const partners = new Map((STATE.crm?.partners || []).map(p => [p.id, p]));
    const affs = new Map((STATE.affiliates || []).map(a => [a.id, a]));
    const nameOf = (id) => { const k = String(id || ''); return k.startsWith('ptn:') ? (partners.get(k.slice(4))?.name || 'Parceiro removido') : (affs.get(k)?.name || k || 'Sem identificação'); };
    const dl = (c, p) => {
      if (all) return '<em>todo o histórico</em>';
      if (!(p > 0)) return c ? '<em>sem base anterior</em>' : '<em>&nbsp;</em>';
      const v = _delta(c, p);
      return `<em class="${v > 0 ? 'pos' : v < 0 ? 'neg' : ''}" title="${_prevLabel()}">${v > 0 ? '+' : ''}${v}% ${_prevLabel()}</em>`;
    };
    const charts = [];
    const blocks = _brands().map((b, bi) => {
      const rows = _affRows(s0, e0).filter(r => String(r.brand || '') === b.name);
      const c = AFF.sum(rows);
      const p = all ? AFF.sum([]) : AFF.sum(_affRows(AFF.dateKey(pw.start), AFF.dateKey(pw.end)).filter(r => String(r.brand || '') === b.name));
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
      charts.push({ i: bi, color: b.color, series: _series(rows) });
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
        ${rows.length ? `<div class="dash-br-trend"><div class="dash-br-who-h">${charts[charts.length - 1].series.title}</div><div class="dash-br-ch"><canvas id="dash-br-ch-${bi}"></canvas></div></div>` : ''}
        ${list.length ? `<div class="dash-br-who"><div class="dash-br-who-h">Quem trouxe o resultado</div>
          <table class="dash-br-tbl"><thead><tr><th></th><th>Parceiro</th><th></th><th>Depósitos</th><th>Cadastros</th><th>FTDs</th><th>NGR</th></tr></thead>
          <tbody>${shown.map(row).join('')}</tbody></table>
          ${list.length > LIM ? `<button class="dash-br-more" onclick="window._dashToggleAll('${_esc(b.name)}')">${open ? 'Mostrar só os 8 maiores' : `Ver todos os ${list.length} parceiros`}</button>` : ''}</div>`
          : '<div class="dash-br-empty">Nenhum parceiro com resultado no período.</div>'}
      </section>`;
    });
    el.innerHTML = blocks.join('') || '<div class="dash-br-empty">Nenhum resultado no período.</div>';
    (window._dashBrCharts || []).forEach(c => c.destroy());
    window._dashBrCharts = typeof Chart === 'undefined' ? [] : charts.map(c => {
      const cv = document.getElementById('dash-br-ch-' + c.i);
      return cv ? _trendChart(cv, c.series, c.color) : null;
    }).filter(Boolean);
    if (window.lucide) lucide.createIcons();
  }

  // Série do gráfico: por dia até ~45 dias, por semana até ~120, depois por mês
  function _series(rows) {
    const { start, end } = _periodWindow();
    let s = new Date(start);
    if (F.period === 'all') { const first = rows.map(r => String(r.date || '').slice(0, 10)).filter(Boolean).sort()[0]; s = first ? new Date(first + 'T00:00:00') : new Date(end); }
    const span = Math.round((end - s) / 86400000) + 1;
    const unit = span <= 45 ? 'day' : span <= 120 ? 'week' : 'month';
    const keyOf = (d) => {
      if (unit === 'day') return AFF.dateKey(d);
      if (unit === 'month') return AFF.dateKey(d).slice(0, 7);
      const m = new Date(d); m.setDate(m.getDate() - ((m.getDay() + 6) % 7)); return AFF.dateKey(m);
    };
    const labelOf = (k) => {
      if (unit === 'month') { const [y, m] = k.split('-'); return new Date(+y, +m - 1, 1).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '') + (F.period === 'all' ? '/' + y.slice(2) : ''); }
      const [, m, d] = k.split('-'); return `${d}/${m}`;
    };
    const keys = [], map = {};
    for (const d = new Date(s); d <= end; d.setDate(d.getDate() + 1)) {
      const k = keyOf(d); if (!map[k]) { map[k] = { deposits: 0, registrations: 0, ftd: 0 }; keys.push(k); }
    }
    rows.forEach(r => {
      const k = keyOf(new Date(String(r.date).slice(0, 10) + 'T00:00:00'));
      if (!map[k]) return;
      map[k].deposits += Number(r.deposits) || 0; map[k].registrations += Number(r.registrations) || 0; map[k].ftd += Number(r.ftd) || 0;
    });
    const title = { day: 'Depósitos dia a dia', week: 'Depósitos por semana', month: 'Depósitos por mês' }[unit];
    return { title, unit, labels: keys.map(labelOf), points: keys.map(k => map[k]) };
  }
  function _trendChart(canvas, sr, color) {
    const textColor = cssVar('--text3', '#8a919e'), gridColor = cssVar('--gb', 'rgba(128,128,128,0.15)');
    return new Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: { labels: sr.labels, datasets: [{ data: sr.points.map(p => p.deposits), backgroundColor: color, borderRadius: 3, maxBarThickness: 28 }] },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: cssVar('--text'), titleColor: cssVar('--bg'), bodyColor: cssVar('--bg'), padding: 10, cornerRadius: 6, displayColors: false,
            callbacks: { label: (ctx) => { const p = sr.points[ctx.dataIndex]; return [`Depósitos: ${_fmt(p.deposits)}`, `Cadastros: ${_fmtInt(p.registrations)}`, `FTDs: ${_fmtInt(p.ftd)}`]; } }
          }
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: textColor, font: { size: 10 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 12 } },
          y: { beginAtZero: true, grid: { color: gridColor }, border: { display: false }, ticks: { color: textColor, font: { size: 10 }, maxTicksLimit: 4, callback: (v) => _fmt(v) } }
        }
      }
    });
  }

  // ── COMERCIAL: um quadro por marca ─────────────────────────
  // Onde estão as negociações, o que andou no período e o que está na reta final.
  const _slug = (n) => String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_');
  const _openFinal = new Set();
  window._dashToggleFinal = (sc) => { _openFinal.has(sc) ? _openFinal.delete(sc) : _openFinal.add(sc); _renderCommercial(); };
  window._dashOpenPipeline = (sc, pid) => {
    if (pid && window.enterBrand) return enterBrand(pid, 'pipeline');
    sessionStorage.setItem('pcrm_scope', sc); openMod('pipeline');
  };
  function _comScopes() {
    const stages = STATE.crm?.stages || [], cards = STATE.crm?.cards || [];
    const bp = _bp();
    if (bp) { const sc = window.brandScope ? brandScope() : null; return sc ? [{ sc, name: bp.name, p: bp }] : []; }
    const vis = window.visibleProducts ? visibleProducts(STATE.crm?.products || []) : [];
    const list = vis.map(p => ({ sc: _slug(p.name), name: p.name, p })).filter(x => stages.some(s => s.scope === x.sc));
    ['b2c', 'b2b'].forEach(sc => { if (cards.some(c => c.scope === sc && _isOpen(c))) list.push({ sc, name: sc.toUpperCase(), p: null }); });
    return list;
  }
  function _renderCommercial() {
    const el = document.getElementById('dash-coms');
    const sub = document.getElementById('dash-com-sub');
    if (!el) return;
    const { start, end } = _periodWindow();
    const inP = (d) => { if (!d) return false; const t = new Date(d).getTime(); return t >= start.getTime() && t <= end.getTime(); };
    const contacts = new Map((STATE.crm?.contacts || []).map(c => [c.id, c]));
    const scopes = _comScopes();
    if (sub) sub.textContent = `negociações de cada marca · movimento ${_periodLabel()}`;
    const ago = (d) => d === 0 ? 'atualizado hoje' : d === 1 ? 'parado há 1 dia' : `parado há ${d} dias`;
    el.innerHTML = scopes.map(({ sc, name, p }) => {
      const color = p ? ((window.brandMeta ? brandMeta(p).accent : '') || prodColor(p)) : 'var(--text3)';
      const stages = (STATE.crm?.stages || []).filter(s => s.scope === sc).sort((a, b) => (a.position || 0) - (b.position || 0));
      const cards = (STATE.crm?.cards || []).filter(c => c.scope === sc);
      const cnt = (id) => cards.filter(c => c.stage_id === id).length;
      const flow = stages.filter(s => !s.is_lost && !_isWonStage(s.id) && !_isFollowUpStage(s.id) && !_isLostStage(s.id));
      const won = stages.filter(s => _isWonStage(s.id) || _isFollowUpStage(s.id));
      const lost = stages.filter(s => s.is_lost || _isLostStage(s.id));
      const open = cards.filter(_isOpen);
      const nNew = cards.filter(c => inP(c.created_at)).length;
      const nWon = cards.filter(c => (_isWonStage(c.stage_id) && inP(c.closed_at || c.updated_at)) || (_isFollowUpStage(c.stage_id) && c.closed_at && inP(c.closed_at))).length;
      const nLost = cards.filter(c => (_isLostStage(c.stage_id) || stages.find(s => s.id === c.stage_id)?.is_lost) && inP(c.lost_at || c.updated_at)).length;
      // Reta final: da reunião em diante (sem os ganhos/perdidos); parados primeiro
      const fi = flow.findIndex(s => _isMeetingStage(s.id) || _isFinalStage(s.id));
      const lateIds = new Set((fi >= 0 ? flow.slice(fi) : []).map(s => s.id));
      const pos = (c) => flow.findIndex(s => s.id === c.stage_id);
      const final = cards.filter(c => lateIds.has(c.stage_id))
        .sort((a, b) => (pos(b) - pos(a)) || (_daysSince(b.updated_at) - _daysSince(a.updated_at)));
      const stale = final.filter(c => _daysSince(c.updated_at) >= 7).length;
      const showAll = _openFinal.has(sc), LIM = 6;
      const shown = showAll ? final : final.slice(0, LIM);
      const step = (s) => { const n = cnt(s.id); return `<button class="dash-com-step${n ? '' : ' zero'}" onclick="window._dashOpenPipeline('${sc}','${p?.id || ''}')" title="Abrir ${_esc(s.name)} no pipeline"><b>${_fmtInt(n)}</b><small>${_esc(s.name)}</small></button>`; };
      const out = (lbl, n, cls) => `<span class="dash-com-out ${cls}"><b>${_fmtInt(n)}</b>${lbl}</span>`;
      const stat = (lbl, n, hint, cls = '') => `<div class="dash-com-stat ${cls}"><b>${_fmtInt(n)}</b><span>${lbl}</span>${hint ? `<small>${hint}</small>` : ''}</div>`;
      const item = (c) => {
        const st = stages.find(s => s.id === c.stage_id), d = _daysSince(c.updated_at), ct = contacts.get(c.contact_id);
        return `<button class="dash-com-item" onclick="window._pcrmOpenCard && window._pcrmOpenCard('${c.id}')">
          <span class="nm"><b>${_esc(c.title || ct?.name || 'Sem título')}</b>${ct?.name && ct.name !== c.title ? `<small>${_esc(ct.name)}</small>` : ''}</span>
          <span class="st" style="--sc:${st?.color || 'var(--text3)'}">${_esc(st?.name || '—')}</span>
          <span class="ag${d >= 7 ? ' late' : ''}">${ago(d)}</span>
        </button>`;
      };
      if (!cards.length) return `<section class="dash-com" style="--bc:${color}">
        <header class="dash-com-head" style="border-bottom:0">${p ? prodMark(p, 24) : ''}<h3>${_esc(name)}</h3><span>pipeline vazia, nenhuma negociação cadastrada</span>
          <button class="dash-com-go" onclick="window._dashOpenPipeline('${sc}','${p?.id || ''}')">Abrir pipeline <i data-lucide="arrow-right"></i></button></header>
      </section>`;
      return `<section class="dash-com" style="--bc:${color}">
        <header class="dash-com-head">${p ? prodMark(p, 24) : ''}<h3>${_esc(name)}</h3>
          <span>${_fmtInt(open.length)} negociaç${open.length === 1 ? 'ão' : 'ões'} em aberto</span>
          <button class="dash-com-go" onclick="window._dashOpenPipeline('${sc}','${p?.id || ''}')">Abrir pipeline <i data-lucide="arrow-right"></i></button>
        </header>
        <div class="dash-com-flow">
          <div class="dash-com-steps">${flow.map(step).join('<i data-lucide="chevron-right" class="dash-com-arr"></i>')}</div>
          <div class="dash-com-outs">${out('fechados', won.reduce((t, s) => t + cnt(s.id), 0), 'won')}${out('perdidos', lost.reduce((t, s) => t + cnt(s.id), 0), 'lost')}</div>
        </div>
        <div class="dash-com-body">
          <div class="dash-com-stats">
            <div class="dash-br-who-h">${_periodLabel().replace(/^./, m => m.toUpperCase())}</div>
            ${stat('entraram', nNew, 'novas negociações')}
            ${stat('fechados', nWon, '', nWon ? 'pos' : '')}
            ${stat('perdidos', nLost, '', nLost ? 'neg' : '')}
          </div>
          <div class="dash-com-final">
            <div class="dash-br-who-h">Reta final${final.length ? ` · ${final.length}` : ''}${stale ? ` <span class="late">${stale} parada${stale === 1 ? '' : 's'} há 7+ dias</span>` : ''}</div>
            ${final.length ? shown.map(item).join('') + (final.length > LIM ? `<button class="dash-br-more" onclick="window._dashToggleFinal('${sc}')">${showAll ? 'Mostrar menos' : `Ver todas as ${final.length}`}</button>` : '')
              : '<div class="dash-br-empty">Nenhuma negociação da reunião em diante.</div>'}
          </div>
        </div>
      </section>`;
    }).join('') || '<div class="dash-br-empty">Nenhuma pipeline cadastrada.</div>';
    if (window.lucide) lucide.createIcons();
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
