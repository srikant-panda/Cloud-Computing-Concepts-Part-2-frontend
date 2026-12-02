import axios from 'axios'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || ''
const API_BASE_URL_1 = import.meta.env.VITE_API_BASE_URL_1 || import.meta.env.VITE_API_BASE_URL_SEM3 || ''
const API_BASE_URL_2 = import.meta.env.VITE_API_BASE_URL_2 || import.meta.env.VITE_API_BASE_URL_SEM4 || ''
const HEALTH_ENDPOINT = import.meta.env.VITE_HEALTH_ENDPOINT || '/health'

function normalizeSemester(semester = '') {
  const normalized = String(semester).trim().toUpperCase().replace(/\s+/g, '-')

  if (normalized === 'SEM3') {
    return 'SEM-3'
  }

  if (normalized === 'SEM4') {
    return 'SEM-4'
  }

  return normalized
}

function isUnsafeLocalhostUrl(baseUrl) {
  if (!baseUrl || typeof window === 'undefined') {
    return false
  }

  try {
    const candidate = new URL(baseUrl, window.location.origin)
    const appHost = window.location.hostname
    const appIsLocal = appHost === 'localhost' || appHost === '127.0.0.1'
    const candidateIsLocal = candidate.hostname === 'localhost' || candidate.hostname === '127.0.0.1'

    return !appIsLocal && candidateIsLocal
  } catch {
    return false
  }
}

function sanitizeBaseUrl(baseUrl) {
  if (isUnsafeLocalhostUrl(baseUrl)) {
    return ''
  }

  return baseUrl
}

function resolveApiBaseUrl(semester = 'SEM-4') {
  const normalizedSemester = normalizeSemester(semester)

  if (normalizedSemester === 'SEM-3') {
    return API_BASE_URL_1 || API_BASE_URL_2 || API_BASE_URL
  }

  return API_BASE_URL_2 || API_BASE_URL_1 || API_BASE_URL
}

function formatFastApiValidationErrors(detail) {
  if (!Array.isArray(detail)) {
    return null
  }

  return detail
    .map((item) => {
      const location = Array.isArray(item?.loc) ? item.loc.slice(1).join('.') : 'field'
      const reason = item?.msg || 'Invalid value'
      return `${location}: ${reason}`
    })
    .join(' | ')
}

function normalizeError(error) {
  const status = error.response?.status ?? null
  const code = error.code ?? null
  const data = error.response?.data
  const detail = data?.detail
  const path = error.config?.url ?? null
  const method = error.config?.method ? String(error.config.method).toUpperCase() : null
  const isTimeout = code === 'ECONNABORTED'
  const isNetworkError = !error.response

  if (isTimeout) {
    return {
      status,
      code,
      detail,
      path,
      method,
      message: 'Request timed out after 5 minutes. Please try again.',
      raw: error,
    }
  }

  if (isNetworkError) {
    return {
      status,
      code,
      detail,
      path,
      method,
      message: 'Cannot reach backend service.',
      raw: error,
    }
  }

  const validationMessage = formatFastApiValidationErrors(data?.detail)
  // Gate errors (401/402/403/429) arrive as detail objects: {message, ...}
  const detailIsObject = detail && typeof detail === 'object' && !Array.isArray(detail)
  const message =
    (typeof detail === 'string' && detail) ||
    (detailIsObject && detail.message) ||
    validationMessage ||
    data?.message ||
    error.message ||
    'Unable to complete your request right now.'

  return {
    status,
    code,
    detail,
    path,
    method,
    message,
    raw: error,
  }
}

const clientsByBaseUrl = new Map()

function createClient(baseURL) {
  const client = axios.create({
    baseURL,
    timeout: 300000,
    headers: {
      'Content-Type': 'application/json',
    },
  })

  client.interceptors.response.use(
    (response) => response,
    (error) => Promise.reject(normalizeError(error)),
  )

  return client
}

function getClient(semester) {
  const baseURL = sanitizeBaseUrl(resolveApiBaseUrl(semester))

  if (!clientsByBaseUrl.has(baseURL)) {
    clientsByBaseUrl.set(baseURL, createClient(baseURL))
  }

  return clientsByBaseUrl.get(baseURL)
}

export function submitDetails(payload, semester) {
  return getClient(semester)
    .post('/submit', payload)
    .then((response) => response.data)
}

export function getSubmissionStatus(jobId, semester) {
  return getClient(semester)
    .get(`/status/${jobId}`)
    .then((response) => response.data)
}

export function cancelSubmission(jobId, email, semester) {
  return getClient(semester)
    .post(`/cancel/${jobId}`, { email })
    .then((response) => response.data)
}

// ================= PAYMENTS =================

// Capability probe: returns { paid, ... } on the new backend, or
// { supported: false } when the backend has no payment system (legacy).
export function getPaymentStatus(email, semester) {
  return getClient(semester)
    .get(`/payments/status/${encodeURIComponent(email)}`, { validateStatus: () => true })
    .then((response) => {
      if (response.status === 200 && typeof response.data?.paid === 'boolean') {
        return { supported: true, ...response.data }
      }
      return { supported: false }
    })
    .catch(() => ({ supported: false }))
}

export function createPayment(payload, semester) {
  return getClient(semester)
    .post('/payments/create', payload)
    .then((response) => response.data)
}

// confirmPath comes from checkout.confirm_url of the provider (mock for now).
export function confirmPayment(confirmPath, providerRef, semester) {
  return getClient(semester)
    .post(confirmPath, { provider_ref: providerRef })
    .then((response) => response.data)
}

// ================= COMPLAINTS =================

export const COMPLAINT_TYPES = [
  { value: 'submit_issue', label: 'Submit issue' },
  { value: 'payment_issue', label: 'Payment issue' },
  { value: 'payment_success_submit_failed', label: 'Payment done, but submit not successful' },
]

export function submitComplaint(payload, semester) {
  return getClient(semester)
    .post('/complaints', payload)
    .then((response) => response.data)
}

// ================= ADMIN =================

const ADMIN_TOKEN_KEY = 'admin_token'

export function storeAdminToken(token) {
  if (token) {
    sessionStorage.setItem(ADMIN_TOKEN_KEY, token)
  } else {
    sessionStorage.removeItem(ADMIN_TOKEN_KEY)
  }
}

export function getStoredAdminToken() {
  return sessionStorage.getItem(ADMIN_TOKEN_KEY)
}

export function adminLogin(payload, semester) {
  return getClient(semester)
    .post('/admin/login', payload)
    .then((response) => response.data)
}

export function adminRequest(method, path, { params, data } = {}, semester = 'SEM-3') {
  const token = getStoredAdminToken()
  return getClient(semester)
    .request({ method, url: path, params, data, headers: { Authorization: `Bearer ${token}` } })
    .then((response) => response.data)
}

export function downloadAdminExport(dataset, ext, semester = 'SEM-3') {
  const token = getStoredAdminToken()
  return getClient(semester)
    .get(`/admin/export/${dataset}.${ext}`, {
      responseType: 'blob',
      headers: { Authorization: `Bearer ${token}` },
    })
    .then((response) => {
      const blob = new Blob([response.data], { type: response.headers['content-type'] })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      const disposition = response.headers['content-disposition'] || ''
      const match = disposition.match(/filename="?([^";]+)"?/i)
      link.href = url
      link.download = match?.[1] || `${dataset}_${Date.now()}.${ext}`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    })
}

export function getCancelUrl(jobId, semester) {
  const path = `/cancel/${jobId}`
  const apiBaseUrl = resolveApiBaseUrl(semester)

  if (!apiBaseUrl) {
    return path
  }

  try {
    return new URL(path, apiBaseUrl).toString()
  } catch {
    return path
  }
}

export function checkBackendHealth(semester) {
  return getClient(semester)
    .get(HEALTH_ENDPOINT, {
      timeout: 5000,
      // Any non-5xx HTTP response means server is reachable, even if /health is not defined.
      validateStatus: () => true,
    })
    .then((response) => {
      if (response.status < 500) {
        return { reachable: true, status: response.status }
      }

      throw {
        status: response.status,
        message: `Health endpoint returned ${response.status}`,
      }
    })
}

export default getClient('SEM-4')