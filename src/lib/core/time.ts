export const RESET_AT_HOUR = 4;

export function atStartOfStudyDay(now: number, plusDays = 0): number {
	const date = new Date(now);
	if (date.getHours() < RESET_AT_HOUR) {
		date.setDate(date.getDate() - 1);
	}
	date.setDate(date.getDate() + plusDays);
	date.setHours(RESET_AT_HOUR, 0, 0, 0);
	return date.getTime();
}
