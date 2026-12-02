const int = (v, d) => (Number.isFinite(Number(v)) && v !== undefined && v !== '' ? Number(v) : d);
const bool = (v, d) => (v === undefined || v === '' ? d : !['false', '0', 'no', 'não'].includes(String(v).toLowerCase()));

export function loadConfig(env = process.env) {
  const requested = (env.SCORES_PROVIDER || 'demo').toLowerCase();
  const apiKey = env.FOOTBALL_DATA_API_KEY || '';
  const warnings = [];
  let provider = requested;
  if (requested === 'football-data' && !apiKey) {
    warnings.push('SCORES_PROVIDER=football-data sem FOOTBALL_DATA_API_KEY: usando o retrato de dados reais (sem placar ao vivo).');
    provider = 'snapshot';
  }
  if (!['demo', 'football-data', 'snapshot'].includes(provider)) {
    warnings.push(`Provedor "${requested}" desconhecido: usando dados de demonstração.`);
    provider = 'demo';
  }
  return {
    port: int(env.PORT, 3000),
    provider,
    warnings,
    apiKey,
    apiBaseUrl: env.FOOTBALL_DATA_BASE_URL || 'https://api.football-data.org/v4',
    competitionCode: env.COMPETITION_CODE || 'BSA',
    // Intervalos (segundos) entre consultas ao provedor. Mínimos protegem a cota da API.
    pollLiveSeconds: Math.max(15, int(env.POLL_LIVE_SECONDS, 30)),
    pollIdleSeconds: Math.max(60, int(env.POLL_IDLE_SECONDS, 300)),
    // Plano gratuito do football-data.org entrega placares com atraso.
    scoresDelayed: bool(env.SCORES_DELAYED, true),
    // true se a classificação do provedor JÁ conta jogos em andamento (evita contar em dobro).
    standingsIncludeLive: bool(env.STANDINGS_INCLUDE_LIVE, false),
    currentRoundOverride: int(env.CURRENT_ROUND, 0) || null,
    requestTimeoutMs: int(env.UPSTREAM_TIMEOUT_MS, 8000),
  };
}
