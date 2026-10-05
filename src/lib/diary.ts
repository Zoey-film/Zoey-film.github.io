import { type Film, films } from '../data/films';

/** Watch years present in the diary, newest first. */
export function diaryYears(): string[] {
	return [...new Set(films.map((f) => f.watched.slice(0, 4)))].sort().reverse();
}

export function filmsInYear(year: string): Film[] {
	return films.filter((f) => f.watched.startsWith(year));
}

/**
 * A profile computed from the record rather than written by hand. Rows are
 * keyed by whichever id they carry — the Douban import has no TMDB ids, so
 * counting distinct titles on `tmdbId` alone would collapse to one.
 */
export function profile(scope: Film[] = films) {
	const rated = scope.filter((f) => typeof f.rating === 'number');

	const directors = new Map<string, number>();
	for (const f of scope) {
		if (f.director) directors.set(f.director, (directors.get(f.director) ?? 0) + 1);
	}

	return {
		viewings: scope.length,
		titles: new Set(scope.map((f) => f.tmdbId ?? f.doubanId ?? f.title)).size,
		average: rated.length
			? (rated.reduce((sum, f) => sum + (f.rating ?? 0), 0) / rated.length).toFixed(1)
			: null,
		recurring: [...directors.entries()]
			.filter(([, n]) => n > 1)
			.sort((a, b) => b[1] - a[1])
			.slice(0, 4),
	};
}
