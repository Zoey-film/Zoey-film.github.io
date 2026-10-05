#!/usr/bin/env node
// Log a viewing to src/data/films.ts.
//
//   npm run film              → prompts for a search term
//   npm run film -- close-up  → searches straight away
//
// Needs TMDB_API_KEY in .env (see .env.example). The key is only ever used
// here; the built site reads nothing from TMDB at runtime.

import { readFile, writeFile } from 'node:fs/promises';
import readline from 'node:readline/promises';

const DATA_FILE = new URL('../src/data/films.ts', import.meta.url);
const API = 'https://api.themoviedb.org/3';
const KEY = process.env.TMDB_API_KEY;

if (!KEY) {
	console.error(`
  No TMDB_API_KEY found.

  1. Sign up at https://www.themoviedb.org/signup
  2. Settings → API → request an API key (free, instant for personal use)
  3. Copy .env.example to .env and paste the key in
`);
	process.exit(1);
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q, fallback = '') => rl.question(fallback ? `${q} [${fallback}] ` : `${q} `);

/** Quote a value as a single-quoted TS string literal. */
const ts = (value) =>
	`'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`;

async function tmdb(path, params = {}) {
	const url = new URL(API + path);
	url.searchParams.set('api_key', KEY);
	for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

	const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
	if (!res.ok) {
		throw new Error(
			res.status === 401
				? 'TMDB rejected the API key — check TMDB_API_KEY in .env'
				: `TMDB returned ${res.status} ${res.statusText}`,
		);
	}
	return res.json();
}

function parseRating(input) {
	if (!input.trim()) return undefined;
	const n = Number(input);
	if (!Number.isFinite(n) || n < 0 || n > 5 || (n * 2) % 1 !== 0) {
		throw new Error('Rating must be 0–5 in half steps (e.g. 3, 4.5)');
	}
	return n;
}

function parseDate(input, fallback) {
	const value = input.trim() || fallback;
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Date must be YYYY-MM-DD');
	if (Number.isNaN(Date.parse(value))) throw new Error(`${value} is not a real date`);
	return value;
}

function renderEntry(film) {
	const lines = [
		`\t\ttmdbId: ${film.tmdbId},`,
		`\t\ttitle: ${ts(film.title)},`,
		film.originalTitle ? `\t\toriginalTitle: ${ts(film.originalTitle)},` : null,
		`\t\tyear: ${film.year},`,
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

	return `\t{\n${lines.join('\n')}\n\t},\n`;
}

async function append(entry) {
	const source = await readFile(DATA_FILE, 'utf8');

	// Newest first, so the file reads in the same order as the page.
	const empty = 'export const films: Film[] = [];';
	if (source.includes(empty)) {
		return writeFile(DATA_FILE, source.replace(empty, `export const films: Film[] = [\n${entry}];`));
	}

	const anchor = 'export const films: Film[] = [\n';
	const at = source.indexOf(anchor);
	if (at === -1) throw new Error('Could not find the films array in src/data/films.ts');

	const cut = at + anchor.length;
	return writeFile(DATA_FILE, source.slice(0, cut) + entry + source.slice(cut));
}

try {
	const query = process.argv.slice(2).join(' ') || (await ask('Search:'));
	if (!query.trim()) throw new Error('Nothing to search for');

	const { results } = await tmdb('/search/movie', { query: query.trim() });
	if (!results?.length) throw new Error(`No match for "${query}"`);

	const shortlist = results.slice(0, 8);
	console.log('');
	shortlist.forEach((r, i) => {
		const year = r.release_date ? r.release_date.slice(0, 4) : '????';
		console.log(`  ${i + 1}. ${r.title} (${year})`);
	});
	console.log('');

	const picked = shortlist[Number(await ask('Which one?', '1')) - 1 || 0];
	if (!picked) throw new Error('No such option');

	const detail = await tmdb(`/movie/${picked.id}`, { append_to_response: 'credits' });
	const director = detail.credits?.crew?.find((c) => c.job === 'Director')?.name;

	console.log(`\n  ${detail.title} (${detail.release_date?.slice(0, 4)})`);
	if (director) console.log(`  dir. ${director}`);
	console.log('');

	const today = new Date().toISOString().slice(0, 10);
	const watched = parseDate(await ask('Watched on', today), today);
	const rating = parseRating(await ask('Rating 0–5 (blank to skip):'));
	const note = (await ask('One line:')).trim();
	const rewatch = /^y/i.test((await ask('Rewatch? y/N')).trim());

	await append(
		renderEntry({
			tmdbId: detail.id,
			title: detail.title,
			originalTitle: detail.original_title !== detail.title ? detail.original_title : undefined,
			year: Number(detail.release_date?.slice(0, 4)) || 0,
			director,
			backdrop: detail.backdrop_path ?? undefined,
			poster: detail.poster_path ?? undefined,
			genres: detail.genres?.map((g) => g.name),
			runtime: detail.runtime || undefined,
			watched,
			rating,
			note: note || undefined,
			rewatch,
		}),
	);

	console.log(`\n  Logged ${detail.title} — ${watched}\n`);
} catch (err) {
	console.error(`\n  ${err.message}\n`);
	process.exitCode = 1;
} finally {
	rl.close();
}
