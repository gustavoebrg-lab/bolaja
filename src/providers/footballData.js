// Adaptador para a API v4 do football-data.org (competição BSA = Brasileirão Série A).
// ATENÇÃO: escrito conforme a documentação pública; ainda NÃO foi testado contra a API real
// com uma chave. No plano gratuito os placares vêm com atraso e há limite de 10 req/min.
// Verifique os termos de licença/uso do seu plano antes de publicar dados ao público.
// A chave fica só no servidor (variável de ambiente), nunca no navegador.

const STATUS = {
  SCHEDULED: 'scheduled', TIMED: 'scheduled',
  IN_PLAY: 'live', LIVE: 'live', PAUSED: 'live',
  FINISHED: 'finished', AWARDED: 'finished',
  POSTPONED: 'postponed', SUSPENDED: 'suspended', CANCELLED: 'cancelled', CANCELED: 'cancelled',
};

class UpstreamError extends Error {
  constructor(publicMessage, detail) {
    super(publicMessage);
    this.publicMessage = publicMessage;
    this.detail = detail;
  }
}

const mapTeam = (t) => ({
  id: t.id,
  name: t.name ?? t.shortName ?? 'Time',
  short: t.shortName ?? t.name ?? 'Time',
  tla: (t.tla ?? (t.shortName ?? t.name ?? '???').slice(0, 3)).toUpperCase(),
});

export function mapMatch(m) {
  const status = STATUS[m.status] ?? 'scheduled';
  const ft = m.score?.fullTime;
  const hasScore = Number.isInteger(ft?.home) && Number.isInteger(ft?.away);
  let minute = null;
  if (m.status === 'PAUSED') minute = 'Intervalo';
  else if (status === 'live' && m.minute != null) minute = `${m.minute}'`;
  return {
    id: m.id,
    round: m.matchday,
    kickoff: m.utcDate,
    status,
    minute,
    home: mapTeam(m.homeTeam),
    away: mapTeam(m.awayTeam),
    score: hasScore ? { home: ft.home, away: ft.away } : null,
  };
}

export function mapStandings(data) {
  const total = data.standings?.find((s) => s.type === 'TOTAL') ?? data.standings?.[0];
  if (!total?.table) throw new UpstreamError('Resposta de classificação inesperada.');
  const rows = total.table.map((r) => {
    const t = mapTeam(r.team);
    return {
      teamId: t.id, name: t.name, short: t.short, tla: t.tla,
      played: r.playedGames, wins: r.won, draws: r.draw, losses: r.lost,
      gf: r.goalsFor, ga: r.goalsAgainst, gd: r.goalDifference, points: r.points,
    };
  });
  return { rows, currentRound: data.season?.currentMatchday ?? null, season: data.season?.startDate?.slice(0, 4) ?? '' };
}

export function createFootballDataProvider(config, fetchImpl = fetch) {
  async function get(path) {
    let res;
    try {
      res = await fetchImpl(`${config.apiBaseUrl}${path}`, {
        headers: { 'X-Auth-Token': config.apiKey, Accept: 'application/json' },
        signal: AbortSignal.timeout(config.requestTimeoutMs),
      });
    } catch (err) {
      throw new UpstreamError('Não foi possível falar com o provedor de placares.', err.name);
    }
    if (res.status === 429) throw new UpstreamError('Limite de consultas do provedor atingido. Tentando de novo em instantes.');
    if (res.status === 401 || res.status === 403) throw new UpstreamError('O provedor recusou a chave de API ou o plano não cobre esta competição.');
    if (!res.ok) throw new UpstreamError(`O provedor respondeu com erro (${res.status}).`);
    try {
      return await res.json();
    } catch {
      throw new UpstreamError('Resposta do provedor não pôde ser lida.');
    }
  }

  return {
    id: 'football-data',
    mode: 'live',
    label: 'football-data.org',
    delayed: config.scoresDelayed,
    fixedData: false,
    async fetchStandings() {
      const data = await get(`/competitions/${config.competitionCode}/standings`);
      return { ...mapStandings(data), fetchedAt: new Date().toISOString() };
    },
    async fetchMatches(round) {
      const data = await get(`/competitions/${config.competitionCode}/matches?matchday=${encodeURIComponent(round)}`);
      if (!Array.isArray(data.matches)) throw new UpstreamError('Resposta de partidas inesperada.');
      return { round, fetchedAt: new Date().toISOString(), matches: data.matches.map(mapMatch) };
    },
  };
}
