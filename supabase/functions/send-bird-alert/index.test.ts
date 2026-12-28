import { expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const backend = vi.hoisted(() => ({
  users: { 'reporter-jwt': 'reporter', 'member-jwt': 'member' } as Record<string, string>,
  tables: {} as Record<string, Record<string, unknown>[]>,
}));

// Just enough of supabase-js, over in-memory tables, for the queries this function makes.
vi.mock('jsr:@supabase/supabase-js@2', () => ({
  createClient: () => ({
    auth: {
      getUser: async (jwt: string) => ({
        data: { user: backend.users[jwt] ? { id: backend.users[jwt] } : null },
      }),
    },
    from: (table: string) => {
      let rows = backend.tables[table] ?? [];
      const query = {
        select: () => query,
        limit: () => query,
        eq: (column: string, value: unknown) => {
          rows = rows.filter((row) => row[column] === value);
          return query;
        },
        neq: (column: string, value: unknown) => {
          rows = rows.filter((row) => row[column] !== value);
          return query;
        },
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        insert: async (row: Row) => {
          backend.tables[table] = [...(backend.tables[table] ?? []), { id: 'new', ...row }];
          return { error: null };
        },
        then: (resolve: (result: { data: Row[]; error: null }) => void) =>
          resolve({ data: rows, error: null }),
      };
      return query;
    },
  }),
}));

// The function is public: verify_jwt also accepts the key that ships in the app.
it('pushes a larm to the other members once, and only for its reporter', async () => {
  backend.tables = {
    observations: [
      { id: 'obs', user_id: 'reporter', count: 2, alert_requested: true, species: { swedish_name: 'Tjäder' }, location: { name: 'Åmot' } },
    ],
    profiles: [{ user_id: 'reporter', display_name: 'Anna' }],
    expo_push_tokens: [
      { token: 'reporter-phone', user_id: 'reporter' },
      { token: 'member-phone', user_id: 'member' },
    ],
    alerts: [],
  };
  let handler!: (request: Request) => Promise<Response>;
  vi.stubGlobal('Deno', {
    env: { get: () => undefined },
    serve: (serve: typeof handler) => { handler = serve; },
  });
  const push = vi.fn(async (_url: string, _init: { body: string }) => Response.json({ data: [{ status: 'ok' }] }));
  vi.stubGlobal('fetch', push);
  await import('./index');
  const call = (jwt?: string) => handler(new Request('https://example.test', {
    method: 'POST',
    headers: jwt ? { Authorization: `Bearer ${jwt}` } : {},
    body: JSON.stringify({ observationId: 'obs' }),
  }));

  expect((await call()).status).toBe(401);
  expect((await call('public-anon-key')).status).toBe(401);
  expect((await call('member-jwt')).status).toBe(403);
  expect(push).not.toHaveBeenCalled();

  expect(await (await call('reporter-jwt')).json()).toMatchObject({ sent: 1 });
  expect(JSON.parse(push.mock.calls[0]![1].body)).toMatchObject([
    { to: 'member-phone', title: 'Tjäder', body: 'Åmot · 2 st — av Anna' },
  ]);

  expect(await (await call('reporter-jwt')).json()).toMatchObject({ skipped: true });
  expect(push).toHaveBeenCalledOnce();
});
