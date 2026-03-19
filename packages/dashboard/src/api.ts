const BASE = ''  // Uses Vite proxy

export async function fetchSpending() {
  return fetch(`${BASE}/api/dashboard/spending`).then(r => r.json())
}

export async function fetchRevenue() {
  return fetch(`${BASE}/api/dashboard/revenue`).then(r => r.json())
}

export async function fetchGuardRails() {
  return fetch(`${BASE}/api/dashboard/guard-rails`).then(r => r.json())
}

export async function updateGuardRails(config: Record<string, unknown>) {
  return fetch(`${BASE}/api/dashboard/guard-rails`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
  }).then(r => r.json())
}

export async function fetchApprovals() {
  return fetch(`${BASE}/api/dashboard/approvals`).then(r => r.json())
}

export async function resolveApproval(id: string, action: 'approve' | 'reject') {
  return fetch(`${BASE}/api/dashboard/approvals/${id}/resolve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action }),
  }).then(r => r.json())
}

export async function emergencyFreeze() {
  return fetch(`${BASE}/api/dashboard/emergency/freeze`, { method: 'POST' }).then(r => r.json())
}

export async function emergencyUnfreeze() {
  return fetch(`${BASE}/api/dashboard/emergency/unfreeze`, { method: 'POST' }).then(r => r.json())
}
