export default function Home() {
  return (
    <main style={{ fontFamily: 'monospace', padding: '2rem', background: '#0a0a0a', color: '#ededed', minHeight: '100vh' }}>
      <h1 style={{ fontSize: '1.25rem', marginBottom: '0.5rem' }}>⚡ WONE Backend</h1>
      <p style={{ color: '#888', marginBottom: '2rem' }}>API server is running.</p>

      <h2 style={{ fontSize: '0.85rem', color: '#555', marginBottom: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Phase 1 Routes</h2>
      <table style={{ borderCollapse: 'collapse', fontSize: '0.8rem', width: '100%' }}>
        <tbody>
          {[
            ['POST',  '/api/clubs',                                              'Create club'],
            ['GET',   '/api/clubs/[clubId]',                                    'Club details'],
            ['GET',   '/api/clubs/[clubId]/members',                            'List members'],
            ['POST',  '/api/clubs/[clubId]/invites',                            'Invite member'],
            ['PATCH', '/api/clubs/[clubId]/members/[id]/roles',                 'Update roles'],
            ['PATCH', '/api/clubs/[clubId]/members/[id]/archive',               'Archive member'],
            ['GET',   '/api/clubs/[clubId]/coaching-relationships',             'List relationships'],
            ['POST',  '/api/clubs/[clubId]/coaching-relationships',             'Assign coach'],
            ['PATCH', '/api/clubs/[clubId]/coaching-relationships/[id]/transfer','Transfer athlete'],
            ['PATCH', '/api/clubs/[clubId]/coaching-relationships/[id]/end',    'End relationship'],
            ['GET',   '/api/clubs/[clubId]/athletes/[id]/notes',                'View notes'],
            ['POST',  '/api/clubs/[clubId]/athletes/[id]/notes',                'Add note'],
            ['GET',   '/api/clubs/[clubId]/consent',                            'Get consent'],
            ['PATCH', '/api/clubs/[clubId]/consent',                            'Update consent'],
            ['GET',   '/api/persons/me',                                        'My profile'],
            ['PATCH', '/api/persons/me',                                        'Update profile'],
          ].map(([method, path, desc]) => (
            <tr key={path} style={{ borderBottom: '1px solid #1a1a1a' }}>
              <td style={{ padding: '0.4rem 0.75rem 0.4rem 0', color: method === 'GET' ? '#4ade80' : method === 'POST' ? '#60a5fa' : '#f59e0b', width: '3.5rem' }}>{method}</td>
              <td style={{ padding: '0.4rem 1.5rem 0.4rem 0', color: '#ededed' }}>{path}</td>
              <td style={{ padding: '0.4rem 0', color: '#555' }}>{desc}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p style={{ marginTop: '2rem', fontSize: '0.75rem', color: '#333' }}>
        Sign in → <a href="/api/auth/signin" style={{ color: '#60a5fa' }}>/api/auth/signin</a>
      </p>
    </main>
  );
}
