// Writes to the dev server, `run.sh`, which keeps them where a coding session can read them.

/** POSTs `body`, as JSON, to `path`. Throws when the server does not take it. */
export async function postJson(path, body) {
  const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
}
