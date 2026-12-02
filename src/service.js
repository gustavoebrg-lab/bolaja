// Camada de dados: cache compartilhado, intervalos configuráveis, retenção do último dado
// bom e recuo (backoff) em falhas. Os visitantes NUNCA disparam uma chamada ao provedor
// por conta própria: no máximo uma por intervalo, não importa quantas pessoas estejam na página.
import { rank, projectLive } from './table.js';
import { bandOf } from './zones.js';
import { impactForMatch, impactsAvailable } from './impact.js';

const MIN = 60_000;

export function createService({ provider, config, zones, now = () => Date.now() }) {
  const entries = new Map();
  let liveWindow = false;

  async function load(key, ttlMs, fetcher) {
    let e = entries.get(key);
    if (!e) {
      e = { data: null, fetchedAt: 0, lastError: null, failures: 0, nextTryAt: 0, inflight: null };
      entries.set(key, e);
    }
    const t = now();
    const fresh = e.data && t - e.fetchedAt < ttlMs;
    if (fresh || (e.data && t < e.nextTryAt)) return e;
    if (!e.data && t < e.nextTryAt) throw e.lastError;
    if (!e.inflight) {
      e.inflight = fetcher()
        .then((d) => {
          e.data = d;
          e.fetchedAt = now();
          e.lastError = null;
          e.failures = 0;
          e.nextTryAt = 0;
        })
        .catch((err) => {
          e.failures += 1;
          e.lastError = err;
          e.nextTryAt = now() + Math.min(2 * MIN, 5000 * 2 ** (e.failures - 1));
        })
        .finally(() => {
          e.inflight = null;
        });
    }
    await e.inflight;
    if (!e.data) throw e.lastError;
    return e;
  }

  const liveMs = config.pollLiveSeconds * 1000;
  const idleMs = config.pollIdleSeconds * 1000;

  function inLiveWindow(matches) {
    const t = now();
    return matches.some((m) => {
      if (m.status === 'live') return true;
      if (m.status !== 'scheduled') return false;
      const k = Date.parse(m.kickoff);
      return t >= k - 10 * MIN && t <= k + 3 * 60 * MIN; // prestes a começar ou atrasado no provedor
    });
  }

  function matchesTtl(round, matches, currentRound) {
    if (provider.fixedData) return Infinity;
    if (inLiveWindow(matches)) return liveMs;
    if (round !== currentRound && matches.length && matches.every((m) => m.status === 'finished')) return 60 * MIN;
    return idleMs;
  }

  async function getSnapshot(roundRequested) {
    const standingsTtl = provider.fixedData ? Infinity : liveWindow ? liveMs : idleMs;
    const st = await load('standings', standingsTtl, () => provider.fetchStandings());
    const currentRound = st.data.currentRound ?? config.currentRoundOverride ?? zones.totalRounds;
    const round = Math.min(zones.totalRounds, Math.max(1, Number(roundRequested) || currentRound));

    let mt = entries.get(`matches:${round}`);
    const prevMatches = mt?.data?.matches ?? [];
    mt = await load(`matches:${round}`, matchesTtl(round, prevMatches, currentRound), () => provider.fetchMatches(round));
    if (round === currentRound) liveWindow = inLiveWindow(mt.data.matches);

    const rows = st.data.rows;
    const official = rank(rows);
    const avail = impactsAvailable(rows, zones);
    const liveCountsTwice = config.standingsIncludeLive;
    const matches = mt.data.matches
      .map((m) => ({
        ...m,
        impact: avail.ok ? impactForMatch(official, m, zones, { includeLive: !liveCountsTwice }) : null,
      }))
      .sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff) || a.id - b.id);

    const hasLive = matches.some((m) => m.status === 'live');
    const projectedRows = avail.ok && hasLive && !liveCountsTwice ? rank(projectLive(rows, matches)) : null;
    const posBefore = new Map(official.map((r) => [r.teamId, r.pos]));
    const decorate = (r, withDelta) => ({
      ...r,
      zone: bandOf(r.pos, zones),
      ...(withDelta ? { delta: (posBefore.get(r.teamId) ?? r.pos) - r.pos } : {}),
    });

    const errors = [st.lastError, mt.lastError].filter(Boolean);
    const fetchedAt = Math.min(st.fetchedAt, mt.fetchedAt);
    const interval = provider.fixedData ? 0 : matchesTtl(round, mt.data.matches, currentRound);

    return {
      schemaVersion: 1,
      source: {
        mode: provider.mode,
        provider: provider.id,
        label: provider.label,
        delayed: Boolean(provider.delayed),
        capturedAt: provider.capturedAt ?? null,
      },
      refresh: { intervalMs: Number.isFinite(interval) ? interval : 0, liveWindow },
      status: {
        fetchedAt: provider.fixedData ? null : new Date(fetchedAt).toISOString(),
        stale: errors.length > 0,
        message: errors[0]?.publicMessage ?? null,
      },
      competition: { name: 'Brasileirão Série A', season: st.data.season, zones: { totalTeams: zones.totalTeams, bands: zones.bands } },
      round: { number: round, current: currentRound, total: zones.totalRounds },
      impacts: avail,
      matches,
      standings: official.map((r) => decorate(r, false)),
      projected: projectedRows ? projectedRows.map((r) => decorate(r, true)) : null,
    };
  }

  return { getSnapshot };
}
