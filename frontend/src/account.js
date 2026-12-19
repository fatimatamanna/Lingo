export async function accountRequest(path, body = {}) {
  const response = await fetch(`/api/${path}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Lingo-Request': '1' },
    body: JSON.stringify(body),
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) {
    if (response.status === 401 && path === 'account/progress') window.dispatchEvent(new Event('lingo-session-expired'))
    throw Object.assign(new Error(data?.error || 'Account service unavailable.'), { status: response.status })
  }
  return data
}
