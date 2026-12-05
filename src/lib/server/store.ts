import { mkdirSync, existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { CardEvent } from '../core/types';

export const MAX_PAGE = 500;

export type Store = ReturnType<typeof createStore>;

// The server never interprets events: it keeps them in arrival order and hands them back.
export function createStore(dir: string) {
	mkdirSync(join(dir, 'images'), { recursive: true });
	const sql = new DatabaseSync(join(dir, 'skola.sqlite'));
	sql.exec(`
		PRAGMA journal_mode = WAL;
		CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, body TEXT NOT NULL);
		CREATE TABLE IF NOT EXISTS images (id TEXT PRIMARY KEY, type TEXT NOT NULL);
	`);
	const insertEvent = sql.prepare('INSERT OR IGNORE INTO events (id, body) VALUES (?, ?)');
	const selectEvents = sql.prepare(
		'SELECT seq, body FROM events WHERE seq > ? ORDER BY seq LIMIT ?'
	);
	const insertImage = sql.prepare('INSERT OR IGNORE INTO images (id, type) VALUES (?, ?)');
	const selectImage = sql.prepare('SELECT type FROM images WHERE id = ?');
	const imagePath = (id: string) => join(dir, 'images', id);

	return {
		addEvents(events: CardEvent[]) {
			sql.exec('BEGIN');
			try {
				for (const event of events) insertEvent.run(event.id, JSON.stringify(event));
				sql.exec('COMMIT');
			} catch (error) {
				sql.exec('ROLLBACK');
				throw error;
			}
			return events.map((event) => event.id);
		},

		listEvents(after: number, limit: number) {
			const rows = selectEvents.all(after, limit + 1) as { seq: number; body: string }[];
			const page = rows.slice(0, limit);
			return {
				events: page.map((row) => JSON.parse(row.body) as CardEvent),
				cursor: page.at(-1)?.seq ?? after,
				more: rows.length > limit
			};
		},

		putImage(id: string, type: string, bytes: Uint8Array) {
			if (selectImage.get(id) && existsSync(imagePath(id))) return;
			// Write to a temp file first so a crash never leaves a half-written image under its real name.
			writeFileSync(imagePath(id) + '.tmp', bytes);
			renameSync(imagePath(id) + '.tmp', imagePath(id));
			insertImage.run(id, type);
		},

		getImage(id: string) {
			const row = selectImage.get(id) as { type: string } | undefined;
			if (!row || !existsSync(imagePath(id))) return undefined;
			return { type: row.type, bytes: readFileSync(imagePath(id)) };
		}
	};
}
