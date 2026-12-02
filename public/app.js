import { buildTexts, weighted, X_LIMIT, intentUrl } from './share.js';

const TZ = 'America/Sao_Paulo';
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (opts) => new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, ...opts });
const hhmm = fmt({ hour: '2-digit', minute: '2-digit' });
const hhmmss = fmt({ hour: '2-digit', minute: '2-digit', second: '2-digit' });
const dayLong = fmt({ weekday: 'short', day: 'numeric', month: 'short' });
const dayKey = (iso) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: TZ });
const dayText = (iso) => dayLong.format(new Date(iso)).replace(' de ', ' ');

const params = new URLSearchParams(location.search);
const state = {
  round: Number(params.get('rodada')) || null, // null = rodada atual
  filter: 'todos', tab: 'jogos', snap: null, fromCache: false, savedAt: null,
  updateFailed: false, errorMsg: null, offline: !navigator.onLine,
  showProjected: false, flash: new Set(), busy: false, timer: null, lastFetch: 0,
};
const DEFAULT_PREFS = { theme: 'auto', text: 'normal', contrast: false, motion: false, favs: [] };
function loadPrefs() { try { return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem('bolaja:prefs') || '{}') }; } catch { return { ...DEFAULT_PREFS }; } }
state.prefs = loadPrefs();
state.detailId = null;
const dark = matchMedia('(prefers-color-scheme: dark)');
function applyPrefs() {
  const d = document.documentElement, p = state.prefs;
  d.dataset.theme = p.theme === 'escuro' || (p.theme === 'auto' && dark.matches) ? 'dark' : 'light';
  d.dataset.text = p.text;
  if (p.contrast) d.dataset.contrast = 'alto'; else delete d.dataset.contrast;
  if (p.motion) d.dataset.motion = 'reduzir'; else delete d.dataset.motion;
}
function savePrefs() { try { localStorage.setItem('bolaja:prefs', JSON.stringify(state.prefs)); } catch { /* sem armazenamento */ } applyPrefs(); }
dark.addEventListener('change', applyPrefs);
const isFav = (id) => state.prefs.favs.includes(id);
const hasFav = (m) => isFav(m.home.id) || isFav(m.away.id);
const cacheKey = () => `bolaja:v1:${state.round ?? 'atual'}`;

/* ---------- Dados ---------- */
async function fetchRound() {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10000);
  try {
    // Versão estática (sem servidor): arquivos JSON pré-gerados. Versão completa: API do servidor.
    const isStatic = document.querySelector('meta[name="bolaja-api"]')?.content === 'static';
    const endpoint = isStatic ? new URL(`api/rodada-${state.round ?? 'atual'}.json`, document.baseURI) : `/api/rodada${state.round ? `?rodada=${state.round}` : ''}`;
    const res = await fetch(endpoint, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.erro || `Erro ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

function detectChanges(prev, next) {
  state.flash = new Set();
  if (!prev) return [];
  const old = new Map(prev.matches.map((m) => [m.id, m]));
  const msgs = [];
  for (const m of next.matches) {
    const o = old.get(m.id);
    if (!o || !m.score) continue;
    if (!o.score || o.score.home !== m.score.home || o.score.away !== m.score.away) {
      state.flash.add(m.id);
      msgs.push(`Placar atualizado: ${m.home.name} ${m.score.home}, ${m.away.name} ${m.score.away}.`);
    } else if (o.status !== m.status && m.status === 'finished') {
      msgs.push(`Fim de jogo: ${m.home.name} ${m.score.home}, ${m.away.name} ${m.score.away}.`);
    }
  }
  return msgs.slice(0, 3);
}

async function refresh() {
  if (state.busy) return;
  state.busy = true;
  clearTimeout(state.timer);
  try {
    const snap = await fetchRound();
    const prev = state.snap?.round.number === snap.round.number && !state.fromCache ? state.snap : null;
    const msgs = detectChanges(prev, snap);
    state.snap = snap;
    state.fromCache = false;
    state.updateFailed = false;
    state.errorMsg = null;
    state.lastFetch = Date.now();
    try { localStorage.setItem(cacheKey(), JSON.stringify({ savedAt: Date.now(), snap })); } catch { /* sem armazenamento */ }
    render();
    if (msgs.length) $('#sr-live').textContent = msgs.join(' ');
  } catch (err) {
    if (state.snap) state.updateFailed = true;
    else state.errorMsg = err.name === 'AbortError' ? 'A conexão demorou demais.' : err.message;
    render();
  } finally {
    state.busy = false;
    schedule();
  }
}

function schedule() {
  clearTimeout(state.timer);
  if (document.hidden) return;
  if (state.errorMsg || state.updateFailed) { state.timer = setTimeout(refresh, 30000); return; }
  const every = state.snap?.refresh?.intervalMs;
  if (!every) return; // demonstração: nada a atualizar
  state.timer = setTimeout(refresh, Math.max(15000, every));
}

/* ---------- Render ---------- */
const fmtCapture = (iso) => iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }).replace(',', ' às') : 'data não informada';
const isLate = () => state.updateFailed || state.offline || state.fromCache;

function renderBanners() {
  const s = state.snap;
  const out = [];
  if (s?.source.mode === 'demo') {
    out.push(`<div class="banner banner--demo"><div><strong>Demonstração.</strong> Times e placares são fictícios. Nada aqui é real.</div></div>`);
  }
  if (s?.source.mode === 'snapshot') {
    out.push(`<div class="banner"><div><strong>Times e jogos reais, sem placar ao vivo.</strong> Tabela após a 37ª rodada e jogos da 38ª conferidos em ${esc(fmtCapture(s.source.capturedAt))}. Os placares ainda não são atualizados aqui: acompanhe o resultado na transmissão oficial.</div></div>`);
  }
  if (state.offline) {
    out.push(`<div class="banner banner--warn" role="status"><div><strong>Sem conexão.</strong> Mostrando os últimos dados salvos${state.savedAt ? ` (${hhmm.format(state.savedAt)})` : ''}.</div></div>`);
  } else if (state.updateFailed || s?.status.stale) {
    const when = s?.status.fetchedAt ? ` Último dado recebido às ${hhmmss.format(new Date(s.status.fetchedAt))}.` : '';
    out.push(`<div class="banner banner--warn" role="status"><div><strong>A atualização está atrasada.</strong> ${esc(s?.status.message || 'Não foi possível buscar dados novos.')}${when}</div><button type="button" class="btn-text" data-act="retry">Tentar de novo</button></div>`);
  }
  if (s && s.source.mode === 'live' && s.source.delayed) {
    out.push(`<div class="banner"><div><strong>Placares com atraso.</strong> O provedor de dados configurado entrega resultados com alguns minutos de atraso.</div></div>`);
  }
  $('#banners').innerHTML = out.join('');
  const chip = $('#chip-demo');
  chip.hidden = !(s?.source.mode === 'demo' || s?.source.mode === 'snapshot');
  chip.textContent = s?.source.mode === 'snapshot' ? 'Sem placar ao vivo' : 'Demonstração';
}

function renderHero() {
  const s = state.snap;
  if (!s) return;
  $('#rodada-num').textContent = s.round.number;
  $('#eyebrow').textContent = s.source.mode === 'demo' ? 'Brasileirão · demonstração' : `${s.competition.name}${s.competition.season ? ` · ${s.competition.season}` : ''}`;
  const days = [...new Set(s.matches.map((m) => dayKey(m.kickoff)))];
  const first = s.matches[0], last = s.matches.at(-1);
  $('#rodada-data').textContent = !first ? 'Sem jogos cadastrados' : days.length === 1 ? dayText(first.kickoff) : `${dayText(first.kickoff)} – ${dayText(last.kickoff)}`;
  $('#rodada-ant').disabled = s.round.number <= 1;
  $('#rodada-prox').disabled = s.round.number >= s.round.total;

  const el = $('#atualizacao');
  let text, st = 'ok';
  if (s.source.mode === 'demo') { text = 'Demonstração · dados estáticos, sem atualização automática'; st = 'demo'; }
  else if (s.source.mode === 'snapshot') { text = `Dados conferidos em ${fmtCapture(s.source.capturedAt)} · sem atualização automática`; st = 'late'; }
  else if (state.fromCache) { text = `Dados salvos às ${hhmmss.format(state.savedAt)} · atualizando…`; st = 'late'; }
  else if (state.offline || state.updateFailed) { text = `Atrasado · último dado às ${s.status.fetchedAt ? hhmmss.format(new Date(s.status.fetchedAt)) : '—'}`; st = 'late'; }
  else {
    text = `Atualizado às ${s.status.fetchedAt ? hhmmss.format(new Date(s.status.fetchedAt)) : '—'}`;
    if (s.refresh.liveWindow && s.refresh.intervalMs) text += ` · nova verificação a cada ${Math.round(s.refresh.intervalMs / 1000)} s`;
  }
  el.dataset.state = st;
  $('#atualizacao-texto').textContent = text;
}

const statusLabel = (m) => {
  const late = isLate();
  switch (m.status) {
    case 'live': {
      const base = m.minute || 'em andamento';
      return `<span class="status status--live${late ? ' status--late' : ''}"><span class="dot" aria-hidden="true"></span>${late ? 'Ao vivo (desatualizado)' : 'Ao vivo'} · ${esc(base)}</span>`;
    }
    case 'finished': return '<span class="status">Encerrado</span>';
    case 'scheduled': return `<span class="status">Agendada · ${hhmm.format(new Date(m.kickoff))}</span>`;
    case 'postponed': return '<span class="status">Adiado</span>';
    case 'suspended': return '<span class="status">Suspenso</span>';
    default: return '<span class="status">Cancelado</span>';
  }
};

function teamRow(t, score, m, side) {
  const other = side === 'home' ? m.score?.away : m.score?.home;
  const lost = m.status === 'finished' && score != null && other != null && score < other;
  const shown = score == null ? '<span class="score score--none" aria-label="sem placar">–</span>' : `<span class="score${state.flash.has(m.id) ? ' flash' : ''}">${score}</span>`;
  return `<span class="team${lost ? ' is-loser' : ''}"><span class="badge" aria-hidden="true">${esc(t.tla)}</span><span class="name">${isFav(t.id) ? '<span class="star" aria-hidden="true">★</span>' : ''}${esc(t.name)}</span>${shown}</span>`;
}

function card(m) {
  const sc = m.score;
  const aria = `${m.home.name} ${sc ? sc.home : ''} contra ${m.away.name} ${sc ? sc.away : ''}. Abrir detalhes`.replace(/\s+/g, ' ');
  return `<article class="card" data-status="${m.status}">
    <div class="card-head">${statusLabel(m)}${hasFav(m) ? '<span class="fav-mark" aria-hidden="true">★</span><span class="sr-only">Seu time joga</span>' : ''}</div>
    <button type="button" class="card-main" data-detail="${m.id}" aria-label="${esc(aria)}">${teamRow(m.home, sc?.home ?? null, m, 'home')}${teamRow(m.away, sc?.away ?? null, m, 'away')}${m.impact ? '<span class="hint">Muda a tabela</span>' : ''}</button>
  </article>`;
}

function renderFilters(list) {
  const count = { todos: list.length, ao_vivo: list.filter((m) => m.status === 'live').length, encerrados: list.filter((m) => m.status === 'finished').length };
  count.meus = list.filter(hasFav).length;
  const defs = [['todos', 'Todos'], ['ao_vivo', 'Ao vivo'], ['encerrados', 'Encerrados'], ...(state.prefs.favs.length ? [['meus', 'Meus times']] : [])];
  $('#filtros').innerHTML = defs.map(([id, label]) => `<button type="button" class="filter" data-filter="${id}" aria-pressed="${state.filter === id}">${label}<span class="n">${count[id]}</span></button>`).join('');
}

function renderMatches() {
  const s = state.snap;
  const box = $('#lista-jogos');
  box.setAttribute('aria-busy', 'false');
  const demo = s.source.mode === 'demo';
  renderFilters(s.matches);
  if (!s.matches.length) {
    const why = s.source.mode === 'snapshot' ? 'Esta versão tem apenas a rodada 38.' : demo ? 'A demonstração tem apenas a rodada 34.' : 'Os jogos desta rodada ainda não foram divulgados.';
    box.innerHTML = `<div class="empty"><strong>Sem jogos nesta rodada</strong>${why}${s.round.number !== s.round.current ? '<br><button type="button" class="btn" data-act="atual">Ir para a rodada atual</button>' : ''}</div>`;
    return;
  }
  const pick = { todos: () => true, ao_vivo: (m) => m.status === 'live', encerrados: (m) => m.status === 'finished', meus: hasFav }[state.filter] ?? (() => true);
  const list = s.matches.filter(pick);
  if (!list.length) {
    let extra = '';
    if (state.filter === 'ao_vivo') {
      const next = s.matches.find((m) => m.status === 'scheduled');
      extra = next ? `Próximo jogo: ${esc(next.home.name)} x ${esc(next.away.name)}, ${esc(dayText(next.kickoff))} às ${hhmm.format(new Date(next.kickoff))}.` : '';
    }
    box.innerHTML = `<div class="empty"><strong>${{ ao_vivo: 'Nenhum jogo ao vivo agora', meus: 'Seus times não jogam nesta rodada', encerrados: 'Nenhum jogo encerrado ainda' }[state.filter]}</strong>${extra}</div>`;
    return;
  }
  let html = '', lastDay = '';
  for (const m of list) {
    const k = dayKey(m.kickoff);
    if (k !== lastDay) { html += `<h3 class="day">${esc(dayText(m.kickoff))}</h3>`; lastDay = k; }
    html += card(m);
  }
  box.innerHTML = html;
}

function renderTable() {
  const s = state.snap;
  const box = $('#tabela');
  box.setAttribute('aria-busy', 'false');
  const hasProj = Boolean(s.projected);
  $('#switch-proj').hidden = !hasProj;
  if (!hasProj) state.showProjected = false;
  const rows = state.showProjected && hasProj ? s.projected : s.standings;
  if (!rows.length) { box.innerHTML = '<div class="empty"><strong>Classificação indisponível</strong>Ainda não há dados para exibir.</div>'; return; }
  const band = (id) => s.competition.zones.bands.find((b) => b.id === id);
  const body = rows.map((r) => {
    const b = band(r.zone);
    const delta = state.showProjected && r.delta ? `<span class="delta" aria-hidden="true">${r.delta > 0 ? '▲' : '▼'}${Math.abs(r.delta)}</span><span class="sr-only">${r.delta > 0 ? 'sobe' : 'desce'} ${Math.abs(r.delta)} ${Math.abs(r.delta) === 1 ? 'posição' : 'posições'}</span>` : '';
    return `<tr class="${r.zone ? 'z-' + r.zone : ''}${isFav(r.teamId) ? ' is-fav' : ''}">
      <td class="c-pos"><span class="pos">${r.pos}${r.tie ? '<abbr title="Empate em todos os critérios calculados" aria-label="empate nos critérios">†</abbr>' : ''}${delta}</span></td>
      <td class="c-team"><span class="team-cell"><span class="badge" aria-hidden="true">${esc(r.tla)}</span><span class="tname">${isFav(r.teamId) ? '<span class="star" aria-hidden="true">★</span><span class="sr-only">Favorito: </span>' : ''}${esc(r.short)}</span>${b ? `<span class="ztag z-${b.id}" title="${esc(b.label)}">${esc(b.short)}</span>` : ''}</span></td>
      <td>${r.played}</td><td class="hide-sm">${r.wins}</td><td class="hide-sm sg">${r.gd > 0 ? '+' : ''}${r.gd}</td><td class="c-pts">${r.points}</td></tr>`;
  }).join('');
  const legend = s.competition.zones.bands.map((b) => `<li><span class="ztag z-${b.id}">${esc(b.short)}</span><span>${esc(b.label)} · ${b.from === b.to ? `${b.from}º` : `${b.from}º ao ${b.to}º`}</span></li>`).join('');
  box.innerHTML = `<div class="table-wrap"><table><caption class="sr-only">Classificação do ${esc(s.competition.name)}${state.showProjected ? ' (provisória, com placares ao vivo)' : ''}</caption>
    <thead><tr><th scope="col" class="c-pos"><span class="pos">#</span></th><th scope="col" class="c-team">Time</th><th scope="col"><abbr title="Jogos">J</abbr></th><th scope="col" class="hide-sm"><abbr title="Vitórias">V</abbr></th><th scope="col" class="hide-sm sg"><abbr title="Saldo de gols">SG</abbr></th><th scope="col" class="c-pts"><abbr title="Pontos">P</abbr></th></tr></thead>
    <tbody>${body}</tbody></table></div>
    <ul class="legend">${legend}</ul>
    <p class="note">${state.showProjected ? 'Tabela provisória: soma os placares ao vivo e pode mudar até o fim dos jogos. ' : ''}Critérios: pontos, vitórias, saldo e gols pró. † indica empate nesses critérios; o desempate por confronto direto não é calculado. Confira o regulamento oficial.</p>`;
}

function renderFooter() {
  const s = state.snap;
  $('#rodape-fonte').textContent = !s ? '' : s.source.mode === 'demo'
    ? 'Fonte: dados de demonstração fictícios, incluídos no projeto. Configure um provedor de placares para dados reais.'
    : s.source.mode === 'snapshot'
      ? 'Fonte: tabela após a 37ª rodada (valorfinal.com.br) e jogos da 38ª rodada (oficinadanet.com.br, bolavip.com.br), conferidos manualmente. Não é um serviço de placares ao vivo.'
      : `Fonte dos dados: ${s.source.label}.`;
}

function renderTabs() {
  document.querySelectorAll('.seg').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.aba === state.tab)));
  $('#painel-jogos').classList.toggle('is-active', state.tab === 'jogos');
  $('#painel-tabela').classList.toggle('is-active', state.tab === 'tabela');
}

function renderError() {
  $('#lista-jogos').setAttribute('aria-busy', 'false');
  $('#tabela').setAttribute('aria-busy', 'false');
  $('#lista-jogos').innerHTML = `<div class="empty" role="alert"><strong>Não foi possível carregar os jogos</strong>${esc(state.errorMsg)}<br><button type="button" class="btn" data-act="retry">Tentar de novo</button></div>`;
  $('#tabela').innerHTML = '';
  $('#atualizacao').dataset.state = 'late';
  $('#atualizacao-texto').textContent = state.offline ? 'Sem conexão' : 'Falha ao atualizar';
  $('#banners').innerHTML = state.offline ? '<div class="banner banner--warn" role="status"><div><strong>Sem conexão.</strong> Conecte-se à internet para ver os jogos.</div></div>' : '';
}

function render() {
  const focusKey = document.activeElement?.dataset?.filter ? `filter:${document.activeElement.dataset.filter}` : null;
  renderTabs();
  if (!state.snap) { if (state.errorMsg) renderError(); return; }
  renderBanners(); renderHero(); renderMatches(); renderTable(); renderFooter();
  if ($('#dlg-jogo').open) renderDetail();
  if (!$('#dlg-config').open) renderTeamsPick();
  if (focusKey) $(`[data-filter="${focusKey.slice(7)}"]`)?.focus();
  try { // alguns ambientes (ex.: páginas hospedadas em moldura isolada) não permitem mexer no endereço
    const url = new URL(location.href);
    if (state.round) url.searchParams.set('rodada', state.round); else url.searchParams.delete('rodada');
    history.replaceState(null, '', url);
  } catch { /* segue sem atualizar o endereço */ }
}

/* ---------- Detalhe do jogo ---------- */
function pitchSvg(m) {
  return `<svg class="pitch" viewBox="0 0 600 380" role="img" aria-label="Campo de futebol: ${esc(m.home.name)} à esquerda, ${esc(m.away.name)} à direita">
    <rect class="ln" x="20" y="20" width="560" height="340" rx="6"/><path class="ln" d="M300 20v340"/><circle class="ln" cx="300" cy="190" r="48"/><circle class="sp" cx="300" cy="190" r="4"/>
    <rect class="ln" x="20" y="95" width="92" height="190"/><rect class="ln" x="20" y="145" width="34" height="90"/><circle class="sp" cx="84" cy="190" r="3.5"/>
    <rect class="ln" x="488" y="95" width="92" height="190"/><rect class="ln" x="546" y="145" width="34" height="90"/><circle class="sp" cx="516" cy="190" r="3.5"/>
    <text class="tm" x="160" y="186" text-anchor="middle">${esc(m.home.tla)}</text><text x="160" y="210" text-anchor="middle">Casa</text>
    <text class="tm" x="440" y="186" text-anchor="middle">${esc(m.away.tla)}</text><text x="440" y="210" text-anchor="middle">Visitante</text></svg>`;
}
function clockHtml(m) {
  if (m.status !== 'live') return '';
  const n = m.minute === 'Intervalo' ? 45 : Number(/^(\d+)/.exec(m.minute || '')?.[1]);
  if (!Number.isFinite(n)) return `<p class="dtl-note">Em andamento. O provedor não informa o minuto.</p>`;
  const pct = Math.min(100, Math.round((n / 90) * 100));
  return `<div class="clock"><div class="clock-bar" role="progressbar" aria-valuemin="0" aria-valuemax="90" aria-valuenow="${Math.min(n, 90)}" aria-label="Tempo de jogo"><span data-w="${pct}"></span></div><div class="clock-lab"><span>1º tempo</span><span>${esc(m.minute)}</span><span>2º tempo</span></div></div>`;
}
function detailImpact(m, demo) {
  const imp = m.impact;
  if (!imp) return '<p class="dtl-note">Este jogo não muda nenhuma faixa da tabela, considerando só ele.</p>';
  const tag = demo ? '<span class="tag-demo">Cenário demonstrativo</span>' : '';
  const body = imp.kind === 'live'
    ? `<ul>${imp.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`
    : imp.scenarios.map((c) => `<h3>${esc(c.label)}</h3><ul>${c.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`).join('');
  return `<div class="impact dtl-impact"><p class="impact-title">O que muda na tabela ${tag}</p>${body}<p class="impact-foot">Considera só este jogo, sobre a classificação atual. Desempate por confronto direto não é calculado.</p></div>`;
}
function renderDetail() {
  const s = state.snap, m = s?.matches.find((x) => x.id === state.detailId);
  if (!m) { $('#dlg-jogo').close(); return; }
  const sc = m.score, demo = s.source.mode === 'demo';
  const num = sc ? `${sc.home} <span aria-hidden="true">–</span><span class="sr-only">a</span> ${sc.away}` : '';
  const center = sc ? `<div class="dtl-num">${num}</div>` : `<div class="dtl-num time">${m.status === 'scheduled' ? hhmm.format(new Date(m.kickoff)) : '—'}</div>`;
  const teamBox = (t) => `<div class="dtl-team"><span class="badge" aria-hidden="true">${esc(t.tla)}</span><span class="dtl-name">${isFav(t.id) ? '★ ' : ''}${esc(t.name)}</span></div>`;
  const items = buildTexts(s, location.origin + location.pathname);
  const it = items.find((x) => x.id === `jogo-${m.id}`);
  const text = it?.text ?? `${demo ? '[DEMONSTRAÇÃO — dados fictícios]\n' : ''}${m.home.short}${sc ? ` ${sc.home}–${sc.away} ` : ' x '}${m.away.short} · Brasileirão, rodada ${s.round.number}\n#Brasileirão`;
  const url = location.origin + location.pathname;
  $('#detalhe').innerHTML = `<p class="dtl-note dtl-top">${statusLabel(m)} <span>· ${esc(dayText(m.kickoff))}, ${hhmm.format(new Date(m.kickoff))}</span></p>
    <div class="dtl-score" role="group" aria-label="${esc(m.home.name)} ${sc ? sc.home : ''} contra ${esc(m.away.name)} ${sc ? sc.away : ''}">${teamBox(m.home)}${center}${teamBox(m.away)}</div>
    ${clockHtml(m)}${pitchSvg(m)}
    <p class="dtl-note">Campo ilustrativo. Posse de bola, finalizações e lances detalhados só aparecem quando a fonte de dados os fornece${demo ? ' (a demonstração não tem)' : ''}.</p>
    ${detailImpact(m, demo)}
    <div class="xmeta dtl-actions"><span class="xcount">${weighted(text, true)}/${X_LIMIT}</span><button type="button" class="btn" data-copy-match>Copiar texto</button><a class="btn btn-primary" target="_blank" rel="noopener noreferrer" href="${esc(intentUrl(text, url))}">Postar no X</a></div>`;
  $('#detalhe').dataset.text = text;
  $('#detalhe').querySelectorAll('[data-w]').forEach((el) => { el.style.width = `${el.dataset.w}%`; });
}
function openDetail(id) { state.detailId = id; renderDetail(); if ($('#dlg-jogo').open === false) $('#dlg-jogo').showModal(); }

/* ---------- Ajustes ---------- */
function renderTeamsPick() {
  const box = $('#cfg-times');
  const list = state.snap?.standings;
  if (!list) return;
  box.innerHTML = [...list].sort((a, b) => a.short.localeCompare(b.short, 'pt-BR')).map((t) => `<label><input type="checkbox" data-fav="${t.teamId}"${isFav(t.teamId) ? ' checked' : ''}>${esc(t.short)}</label>`).join('');
}
function openConfig() {
  document.querySelectorAll('input[name="theme"]').forEach((i) => { i.checked = i.value === state.prefs.theme; });
  document.querySelectorAll('input[name="text"]').forEach((i) => { i.checked = i.value === state.prefs.text; });
  $('#cfg-contrast').checked = state.prefs.contrast;
  $('#cfg-motion').checked = state.prefs.motion;
  renderTeamsPick();
  $('#dlg-config').showModal();
}

/* ---------- Compartilhar ---------- */
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* tenta alternativa */ }
  const ta = document.createElement('textarea');
  ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.append(ta); ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}
async function sharePage() {
  const demo = state.snap?.source.mode === 'demo';
  const data = { title: 'BolaJá — Brasileirão', text: demo ? 'BolaJá (demonstração com dados fictícios): jogos, classificação e cenários do Brasileirão.' : 'Jogos, classificação e o que cada resultado muda no Brasileirão.', url: location.origin + location.pathname };
  if (navigator.share) {
    try { await navigator.share(data); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  toast((await copy(data.url)) ? 'Link copiado' : 'Não foi possível copiar o link');
}
function openX() {
  if (!state.snap) return;
  const url = location.origin + location.pathname;
  const items = buildTexts(state.snap, url);
  $('#dlg-x-nota').textContent = state.snap.source.mode === 'demo'
    ? 'Os textos abaixo trazem o aviso de demonstração porque os dados são fictícios.'
    : 'Revise antes de publicar. Os textos usam os dados da última atualização.';
  $('#xlist').innerHTML = items.map((it, i) => {
    const n = weighted(it.text, true);
    return `<li class="xitem"><h3>${esc(it.titulo)}</h3><p class="xtext">${esc(it.text)}</p><div class="xmeta"><span class="xcount" data-over="${n > X_LIMIT}">${n}/${X_LIMIT}</span><button class="btn" data-copy="${i}">Copiar</button><a class="btn btn-primary" target="_blank" rel="noopener noreferrer" href="${esc(intentUrl(it.text, it.url))}">Postar no X</a></div></li>`;
  }).join('');
  $('#xlist').onclick = async (e) => {
    const b = e.target.closest('[data-copy]');
    if (b) toast((await copy(`${items[b.dataset.copy].text}\n${url}`)) ? 'Texto copiado' : 'Não foi possível copiar');
  };
  $('#dlg-x').showModal();
}

/* ---------- Eventos ---------- */
function go(round) {
  state.round = round;
  state.snap = null; state.fromCache = false; state.errorMsg = null; state.updateFailed = false; state.filter = 'todos';
  $('#lista-jogos').setAttribute('aria-busy', 'true');
  loadCache();
  refresh();
}
document.addEventListener('click', async (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.detail) return openDetail(Number(t.dataset.detail));
  if (t.dataset.copyMatch !== undefined) { const tx = $('#detalhe').dataset.text; return toast((await copy(`${tx}\n${location.origin + location.pathname}`)) ? 'Texto copiado' : 'Não foi possível copiar'); }
  if (t.dataset.filter) { state.filter = t.dataset.filter; renderMatches(); renderFilters(state.snap.matches); $(`[data-filter="${state.filter}"]`)?.focus(); }
  else if (t.dataset.aba) { state.tab = t.dataset.aba; renderTabs(); }
  else if (t.dataset.act === 'retry') refresh();
  else if (t.dataset.act === 'atual') go(null);
});
$('#rodada-ant').addEventListener('click', () => go(Math.max(1, (state.snap?.round.number ?? 2) - 1)));
$('#rodada-prox').addEventListener('click', () => go(Math.min(state.snap?.round.total ?? 38, (state.snap?.round.number ?? 0) + 1)));
$('#chk-proj').addEventListener('change', (e) => { state.showProjected = e.target.checked; renderTable(); });
$('#btn-share').addEventListener('click', sharePage);
$('#btn-config').addEventListener('click', openConfig);
$('#dlg-config').addEventListener('change', (e) => {
  const i = e.target;
  if (i.name === 'theme') state.prefs.theme = i.value;
  else if (i.name === 'text') state.prefs.text = i.value;
  else if (i.id === 'cfg-contrast') state.prefs.contrast = i.checked;
  else if (i.id === 'cfg-motion') state.prefs.motion = i.checked;
  else if (i.dataset.fav) {
    const id = Number(i.dataset.fav);
    state.prefs.favs = i.checked ? [...new Set([...state.prefs.favs, id])] : state.prefs.favs.filter((x) => x !== id);
    if (!state.prefs.favs.length && state.filter === 'meus') state.filter = 'todos';
  }
  savePrefs();
  if (state.snap) { renderMatches(); renderTable(); }
});
for (const id of ['#dlg-x', '#dlg-jogo', '#dlg-config']) $(id).addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
$('#btn-x').addEventListener('click', openX);
window.addEventListener('online', () => { state.offline = false; render(); refresh(); });
window.addEventListener('offline', () => { state.offline = true; render(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearTimeout(state.timer);
  else if (Date.now() - state.lastFetch > 15000) refresh();
  else schedule();
});

function loadCache() {
  try {
    const c = JSON.parse(localStorage.getItem(cacheKey()) || 'null');
    if (c?.snap && Date.now() - c.savedAt < 6 * 3600 * 1000) {
      state.snap = c.snap; state.savedAt = c.savedAt; state.fromCache = true;
      render();
    }
  } catch { /* cache inválido */ }
}

applyPrefs();
loadCache();
refresh();
