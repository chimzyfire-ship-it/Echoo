import { runRequest } from './request';
export type League = 'eng.1' | 'eng.2';
type Team = { displayName: string; logo?: string };
type Match = {
  id: string;
  date: string;
  status?: { type?: { name: string } };
  competitions?: {
    timeValid?: boolean;
    venue?: { fullName: string };
    competitors?: { homeAway: string; team: Team }[];
  }[];
};
type Board = { leagues?: { calendar?: string[] }[]; events: Match[] };

export function ukDate(date: Date) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/London' }).format(date).replace(/-/g, '');
}
export async function matchDay(league: League, day: string, signal: AbortSignal) {
  const url = 'https://site.api.espn.com/apis/site/v2/sports/soccer/' + league + '/scoreboard?dates=' + day;
  return runRequest(
    async (requestSignal) => {
      const response = await fetch(url, { signal: requestSignal });
      if (!response.ok) throw Error('Fixture service unavailable');
      const board: Board = await response.json();
      if (!Array.isArray(board.events)) throw Error('Missing match data');
      return readBoard(board, day);
    },
    { signal, timeoutMs: 8000 },
  );
}
export function readBoard(board: Board, day: string) {
  const dates = [...new Set((board.leagues?.[0]?.calendar || []).map((d) => d.slice(0, 10).replace(/-/g, '')))]
    .filter((d) => /^\d{8}$/.test(d) && d > day)
    .sort();
  const matches = board.events.flatMap((e) => {
    const c = e.competitions?.[0];
    const team = (side: string) => c?.competitors?.find((t) => t.homeAway === side)?.team;
    const home = team('home'),
      away = team('away');
    if (
      !home?.displayName ||
      !away?.displayName ||
      !/^\d+$/.test(e.id) ||
      !Number.isFinite(Date.parse(e.date)) ||
      e.status?.type?.name !== 'STATUS_SCHEDULED'
    )
      return [];
    return [
      { id: e.id, home, away, date: e.date, confirmed: c?.timeValid !== false, stadium: c?.venue?.fullName },
    ];
  });
  return { dates, matches };
}
