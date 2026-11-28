export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const res = await fetch(path, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  })
  if (!res.ok) {
    let message = `Request failed (${res.status})`
    try {
      const data = await res.json()
      if (typeof data.detail === 'string') message = data.detail
      else if (Array.isArray(data.errors) && data.errors.length) {
        message = data.errors.map((e: { field?: string; message?: string }) => `${e.field || 'input'}: ${e.message}`).join('; ')
      }
    } catch {
      /* keep default message */
    }
    throw new ApiError(res.status, message)
  }
  return res.json() as Promise<T>
}

export function inr(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return '—'
  return '₹' + Math.round(amount).toLocaleString('en-IN')
}

export function inrFull(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return '—'
  return '₹' + amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })
}
