// Calls to the donor account API (/api/account…). The sign-in itself is an httpOnly cookie, so no script can read it.
export async function accountCall(method, path, body, fallback = '') {
  let res
  try {
    res = await fetch(`/api/account${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
  } catch { throw new Error(fallback) }
  const d = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(d.error || fallback), { status: res.status })
  return d
}

// A guest's details, kept for this tab only, so opening an account after donating doesn't ask for them again.
const KEY = 'ec-donor'
export const keepDetails = v => { try { sessionStorage.setItem(KEY, JSON.stringify(v)) } catch { /* private mode */ } }
export const keptDetails = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null') || {} } catch { return {} } }
export const dropDetails = () => { try { sessionStorage.removeItem(KEY) } catch { /* private mode */ } }
