import type { SupabaseClient } from '@supabase/supabase-js';

export async function loadApprovedContributions(supabase: SupabaseClient, userId: string) {
	const { data, error } = await supabase
		.from('content_suggestions')
		.select('xp_units')
		.eq('created_by', userId)
		.eq('status', 'approved');
	if (error) return null;

	const rows = data ?? [];
	const units = rows.reduce(
		(total, { xp_units }) =>
			total + (typeof xp_units === 'number' && xp_units >= 1 ? Math.floor(xp_units) : 1),
		0
	);

	return { count: rows.length, units };
}
