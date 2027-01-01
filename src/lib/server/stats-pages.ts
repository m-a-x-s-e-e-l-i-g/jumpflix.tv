// PostgREST caps each response. Callers must supply a unique, stable ordering.
export async function statsPages<T>(
	read: (
		from: number,
		to: number
	) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
) {
	const rows: T[] = [];
	const size = 500;
	for (;;) {
		const { data, error } = await read(rows.length, rows.length + size - 1);
		if (error) return { data: null, error };
		if (!data?.length) break;
		rows.push(...data);
		if (data.length < size) break;
	}
	return { data: rows, error: null };
}
