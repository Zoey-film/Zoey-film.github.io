#!/usr/bin/env node
// Match diary rows against TMDB and fill in stills, posters, director and
// genres. Rows that already carry a tmdbId are left alone, so this is safe to
// re-run after adding more entries.
//
//   npm run artwork            → match everything still unmatched
//   npm run artwork -- --dry   → report what it would match, write nothing
//
// Needs TMDB_API_KEY in .env (see .env.example).

import { readFile, writeFile } from 'node:fs/promises';

const DATA_FILE = new URL('../src/data/films.ts', import.meta.url);
const REPORT = new URL('../tmdb-unmatched.txt', import.meta.url);
const API = 'https://api.themoviedb.org/3';
const KEY = process.env.TMDB_API_KEY;
const DRY = process.argv.includes('--dry');

if (!KEY) {
	console.error(`
  No TMDB_API_KEY found.

  1. Sign up at https://www.themoviedb.org/signup
  2. Settings → API → request an API key (free, instant for personal use)
  3. Copy .env.example to .env and paste the key in
`);
	process.exit(1);
}

const ts = (v) =>
	`'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, ' ').trim()}'`;

async function tmdb(path, params = {}) {
	const url = new URL(API + path);
	url.searchParams.set('api_key', KEY);
	for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

	for (let attempt = 0; attempt < 3; attempt++) {
		const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
		if (res.status === 429) {
			// TMDB asks callers to back off rather than hammer.
			await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
			continue;
		}
		if (res.status === 401) throw new Error('TMDB rejected the API key');
		if (!res.ok) throw new Error(`TMDB returned ${res.status}`);
		return res.json();
	}
	throw new Error('TMDB kept rate limiting');
}

/**
 * Pick the candidate whose release year matches. Without that check a search
 * for a common title happily returns an unrelated remake.
 */
function bestMatch(results, year, kind) {
	if (!results?.length) return null;
	const yearOf = (r) => Number((kind === 'tv' ? r.first_air_date : r.release_date)?.slice(0, 4));
	if (year) {
		const exact = results.find((r) => yearOf(r) === year);
		if (exact) return { hit: exact, confident: true };
		const near = results.find((r) => Math.abs(yearOf(r) - year) <= 1);
		if (near) return { hit: near, confident: true };
	}
	// No year to check against, or nothing lined up — take the top result but
	// flag it so it can be eyeballed later.
	return { hit: results[0], confident: false };
}

async function lookup(film) {
	// Rows with no Latin title fell back to the Chinese one, and TMDB indexes
	// those less reliably than the film's own-language title.
	const query = film.originalTitle ?? film.title;

	const movie = await tmdb('/search/movie', { query, ...(film.year ? { year: film.year } : {}) });
	let picked = bestMatch(movie.results, film.year, 'movie');
	let kind = 'movie';

	// Her list mixes in series; those never appear in the movie index.
	if (!picked || !picked.confident) {
		const tv = await tmdb('/search/tv', { query });
		const tvPick = bestMatch(tv.results, film.year, 'tv');
		if (tvPick?.confident) {
			picked = tvPick;
			kind = 'tv';
		}
	}
	if (!picked) return null;

	const detail = await tmdb(`/${kind}/${picked.hit.id}`, { append_to_response: 'credits' });
	const director =
		kind === 'movie'
			? detail.credits?.crew?.find((c) => c.job === 'Director')?.name
			: detail.created_by?.[0]?.name;

	const englishTitle = detail.title ?? detail.name;
	const nativeTitle = detail.original_title ?? detail.original_name;
	const isCjk = (s) => /[　-鿿＀-￯가-힯]/.test(s ?? '');

	return {
		confident: picked.confident,
		kind,
		matchedTitle: englishTitle,
		data: {
			tmdbId: detail.id,
			// Rows imported from Douban may still be showing a Chinese title;
			// TMDB's English one is what the diary wants on the title line.
			title: englishTitle,
			titleCn: isCjk(film.title) && film.title !== englishTitle ? film.title : film.titleCn,
			originalTitle: nativeTitle !== englishTitle ? nativeTitle : undefined,
			director,
			backdrop: detail.backdrop_path ?? undefined,
			poster: detail.poster_path ?? undefined,
			genres: detail.genres?.map((g) => g.name),
			runtime: detail.runtime || detail.episode_run_time?.[0] || undefined,
		},
	};
}

function serialise(film) {
	const lines = [
		film.tmdbId ? `\t\ttmdbId: ${film.tmdbId},` : null,
		film.doubanId ? `\t\tdoubanId: ${film.doubanId},` : null,
		`\t\ttitle: ${ts(film.title)},`,
		film.titleCn ? `\t\ttitleCn: ${ts(film.titleCn)},` : null,
		film.originalTitle ? `\t\toriginalTitle: ${ts(film.originalTitle)},` : null,
		film.year ? `\t\tyear: ${film.year},` : null,
		film.director ? `\t\tdirector: ${ts(film.director)},` : null,
		film.backdrop ? `\t\tbackdrop: ${ts(film.backdrop)},` : null,
		film.poster ? `\t\tposter: ${ts(film.poster)},` : null,
		film.genres?.length ? `\t\tgenres: [${film.genres.map(ts).join(', ')}],` : null,
		film.runtime ? `\t\truntime: ${film.runtime},` : null,
		`\t\twatched: ${ts(film.watched)},`,
		film.rating !== undefined ? `\t\trating: ${film.rating},` : null,
		film.note ? `\t\tnote: ${ts(film.note)},` : null,
		film.rewatch ? `\t\trewatch: true,` : null,
	].filter(Boolean);
	return `\t{\n${lines.join('\n')}\n\t},`;
}

const { films } = await import('../src/data/films.ts');
const pending = films.filter((f) => !f.tmdbId);

console.log(`${films.length} entries, ${pending.length} without artwork\n`);

const unsure = [];
const missed = [];
let done = 0;

for (const film of pending) {
	try {
		const result = await lookup(film);
		if (!result) {
			missed.push(film);
		} else {
			Object.assign(film, result.data);
			if (!result.confident) {
				unsure.push(`${film.title} (${film.year ?? '?'}) → ${result.matchedTitle} [${result.kind}]`);
			}
		}
	} catch (err) {
		missed.push(film);
		if (/API key|rate limit/i.test(err.message)) {
			console.error(`\n  ${err.message} — stopping early, progress so far will be saved\n`);
			break;
		}
	}

	if (++done % 25 === 0) process.stdout.write(`  ${done}/${pending.length}\n`);
	await new Promise((r) => setTimeout(r, 120));
}

if (DRY) {
	console.log('\n--dry: nothing written');
} else {
	const source = await readFile(DATA_FILE, 'utf8');
	const start = source.indexOf('export const films: Film[] = [');
	if (start === -1) throw new Error('Could not find the films array');
	const header = source.slice(0, start);
	await writeFile(
		DATA_FILE,
		`${header}export const films: Film[] = [\n${films.map(serialise).join('\n')}\n];\n`,
	);
}

const matched = pending.length - missed.length;
console.log(`\n  matched ${matched} of ${pending.length}`);
if (unsure.length) console.log(`  ${unsure.length} matched without a year to confirm against`);
if (missed.length) console.log(`  ${missed.length} found nothing`);

if (unsure.length || missed.length) {
	await writeFile(
		REPORT,
		[
			'# Rows worth eyeballing after the TMDB backfill.',
			'',
			'## Matched, but no year lined up — check these are the right film',
			...unsure.map((u) => `- ${u}`),
			'',
			'## No match at all — add tmdbId by hand, or leave without artwork',
			...missed.map((m) => `- ${m.title} (${m.year ?? '?'}) ${m.titleCn ?? ''}`),
		].join('\n'),
	);
	console.log('  wrote tmdb-unmatched.txt');
}
