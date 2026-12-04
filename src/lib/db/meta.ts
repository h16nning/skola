import { db } from './schema';

export async function getMeta<T>(key: string): Promise<T | undefined> {
	const row = await db.meta.get(key);
	return row?.value as T | undefined;
}

export function setMeta(key: string, value: unknown) {
	return db.meta.put({ key, value });
}
