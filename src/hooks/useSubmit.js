import { useEffect, useRef, useState } from 'react'
import {
  cancelSubmission,
  getCancelUrl,
  getPaymentStatus,
  getSubmissionStatus,
  submitDetails,
} from '../api/client'

const STORAGE_JOB_ID_KEY = 'submit_job_id'
const STORAGE_JOB_SEMESTER_KEY = 'submit_job_semester'
const STORAGE_FORM_KEY = 'submit_form_data'
const POLL_INTERVAL_MS = 2000
const POLL_TRANSIENT_RETRY_LIMIT = 3

const statusLabels = {
  running: 'Starting...',
  grading: 'Running tests...',
  submitting: 'Submitting...',
}

function isReloadNavigation() {
  try {
    const navigationEntry = performance.getEntriesByType('navigation')?.[0]
    return navigationEntry?.type === 'reload'
  } catch {
    return false
  }
}

function clearStoredSession() {
  sessionStorage.removeItem(STORAGE_FORM_KEY)
  sessionStorage.removeItem(STORAGE_JOB_ID_KEY)
  sessionStorage.removeItem(STORAGE_JOB_SEMESTER_KEY)
}

function readStoredForm() {
  const empty = { email: '', password: '', token: '', semester: '' }
  try {
    if (isReloadNavigation()) {
      clearStoredSession()
      return empty
    }

    const raw = sessionStorage.getItem(STORAGE_FORM_KEY)
    if (!raw) {
      return empty
    }

    const parsed = JSON.parse(raw)
    return {
      email: parsed?.email || '',
      password: parsed?.password || '',
      token: parsed?.token || '',
      semester: '',
    }
  } catch {
    return empty
  }
}

function clearStoredJob() {
  sessionStorage.removeItem(STORAGE_JOB_ID_KEY)
  sessionStorage.removeItem(STORAGE_JOB_SEMESTER_KEY)
}

function storeForm(formData) {
  sessionStorage.setItem(STORAGE_FORM_KEY, JSON.stringify(formData))
}

function formatRetryAfter(seconds) {
  const total = Number(seconds)
  if (!Number.isFinite(total) || total <= 0) {
    return ''
  }
  const mins = Math.floor(total / 60)
  const secs = Math.round(total % 60)
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`
}

export default function useSubmit() {
  const [formData, setFormData] = useState(readStoredForm)
  const [isLoading, setIsLoading] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const [jobId, setJobId] = useState(() => sessionStorage.getItem(STORAGE_JOB_ID_KEY))
  const [jobSemester, setJobSemester] = useState(() => sessionStorage.getItem(STORAGE_JOB_SEMESTER_KEY))
  const [jobStatus, setJobStatus] = useState('idle')

  // Payment state for payment-capable backends (the upgraded one).
  const [paymentSupported, setPaymentSupported] = useState(null) // null = unknown
  const [paymentPaid, setPaymentPaid] = useState(null)
  const [needsPayment, setNeedsPayment] = useState(false)
  const [isPaymentChecking, setIsPaymentChecking] = useState(false)

  const pollTimerRef = useRef(null)
  const pollRetryCountRef = useRef(0)

  const isTransientRequestError = (error) => !error?.status || error?.code === 'ECONNABORTED'

  const buildSubmitErrorFeedback = (error) => {
    if (error?.status === 401) {
      return { type: 'error', message: 'Invalid email or password.' }
    }

    if (error?.status === 402) {
      return { type: 'error', message: 'Payment required before submitting.' }
    }

    if (error?.status === 403) {
      return {
        type: 'error',
        message: error?.message || 'Your account is blocked. Contact support.',
      }
    }

    if (error?.status === 429) {
      const detail = error?.detail
      const retryText =
        detail && typeof detail === 'object'
          ? ` Try again in ${formatRetryAfter(detail.retry_after_seconds)}.`
          : ''
      const message =
        (detail && typeof detail === 'object' && detail.message) ||
        error?.message ||
        'Too many requests. Please wait before retrying.'
      return { type: 'error', message: `${message}${retryText}` }
    }

    if (error?.status === 422) {
      return {
        type: 'error',
        message: error.message || 'Invalid email or token format.',
      }
    }

    if (error?.status >= 500) {
      return {
        type: 'error',
        message: 'Backend could not start your submission. Please try again in a moment.',
      }
    }

    return {
      type: 'error',
      message: error?.message || 'Submission failed. Please try again.',
    }
  }

  const buildPollErrorFeedback = (error) => {
    if (error?.status === 404) {
      return {
        type: 'error',
        message: 'Your previous job was not found on the backend. Please start a new submission.',
      }
    }

    if (error?.status >= 500) {
      return {
        type: 'error',
        message: 'Backend error while checking progress. Please retry your submission.',
      }
    }

    return {
      type: 'error',
      message: error?.message || 'Unable to fetch submission status.',
    }
  }

  const buildCancelErrorFeedback = (error) => {
    if (error?.status === 404) {
      return {
        type: 'error',
        message: 'This job is no longer active on the backend.',
      }
    }

    return {
      type: 'error',
      message: error?.message || 'Unable to cancel the current submission.',
    }
  }

  const stopPolling = () => {
    if (pollTimerRef.current) {
      window.clearTimeout(pollTimerRef.current)
      pollTimerRef.current = null
    }
  }

  const schedulePoll = (currentJobId, immediate = false) => {
    stopPolling()

    pollTimerRef.current = window.setTimeout(
      () => {
        void pollJobStatus(currentJobId)
      },
      immediate ? 0 : POLL_INTERVAL_MS,
    )
  }

  const pollJobStatus = async (currentJobId) => {
    if (!currentJobId) {
      return
    }

    try {
      const activeSemester = jobSemester || formData.semester
      const statusData = await getSubmissionStatus(currentJobId, activeSemester)
      const status = statusData?.status
      const result = statusData?.result

      if (status === 'done') {
        pollRetryCountRef.current = 0
        stopPolling()
        clearStoredJob()
        setJobId(null)
        setJobStatus('done')
        setIsLoading(false)
        setFeedback({
          type: 'success',
          message:
            result?.data?.note ||
            result?.data?.message ||
            result?.message ||
            'Application submitted successfully. Check your progress on Coursera.',
        })
        return
      }

      if (status === 'failed') {
        pollRetryCountRef.current = 0
        const error = result?.error || ''
        const isTokenError = /token/i.test(error)

        stopPolling()
        clearStoredJob()
        setJobId(null)
        setJobStatus('failed')
        setIsLoading(false)
        setFeedback({
          type: 'error',
          message: error || 'Submission failed. Please try again.',
          isTokenError,
        })
        return
      }

      if (status === 'killed') {
        pollRetryCountRef.current = 0
        stopPolling()
        clearStoredJob()
        setJobId(null)
        setJobStatus('killed')
        setIsLoading(false)
        setFeedback({
          type: 'error',
          message: 'Submission cancelled.',
        })
        return
      }

      setIsLoading(true)
      setJobStatus(status || 'running')
      pollRetryCountRef.current = 0
      schedulePoll(currentJobId)
    } catch (error) {
      const isTransient = isTransientRequestError(error)

      if (isTransient && pollRetryCountRef.current < POLL_TRANSIENT_RETRY_LIMIT) {
        pollRetryCountRef.current += 1
        setJobStatus('running')
        setFeedback({
          type: 'error',
          message: 'Connection issue while checking progress. Retrying...',
        })
        schedulePoll(currentJobId)
        return
      }

      pollRetryCountRef.current = 0
      stopPolling()
      clearStoredJob()
      setJobId(null)
      setJobSemester(null)
      setJobStatus('failed')
      setIsLoading(false)
      setFeedback(buildPollErrorFeedback(error))
    }
  }

  useEffect(() => {
    storeForm(formData)
  }, [formData])

  useEffect(() => {
    const activeJobId = sessionStorage.getItem(STORAGE_JOB_ID_KEY)
    const activeSemester = sessionStorage.getItem(STORAGE_JOB_SEMESTER_KEY)
    if (!activeJobId) {
      return undefined
    }

    setJobId(activeJobId)
    setJobSemester(activeSemester || formData.semester)
    setJobStatus('running')
    setIsLoading(true)
    setFeedback(null)
    pollRetryCountRef.current = 0
    schedulePoll(activeJobId, true)

    return () => {
      stopPolling()
    }
  }, [])

  useEffect(() => {
    const hasActiveJob = Boolean(jobId) && !['done', 'failed', 'killed'].includes(jobStatus)

    if (!hasActiveJob) {
      window.onbeforeunload = null
      return undefined
    }

    window.onbeforeunload = () => 'Submission in progress. Leaving will cancel it.'

    const cancelOnExit = () => {
      if (!jobId) {
        return
      }
      const email = formData.email?.trim()
      const payload = email ? JSON.stringify({ email }) : ''
      navigator.sendBeacon(
        getCancelUrl(jobId, jobSemester || formData.semester),
        payload
          ? new Blob([payload], { type: 'application/json' })
          : undefined,
      )
    }

    window.addEventListener('pagehide', cancelOnExit)

    return () => {
      window.onbeforeunload = null
      window.removeEventListener('pagehide', cancelOnExit)
    }
  }, [jobId, jobStatus, jobSemester, formData.semester, formData.email])

  useEffect(() => {
    return () => {
      stopPolling()
    }
  }, [])

  const updateField = (field) => (event) => {
    setFormData((current) => ({ ...current, [field]: event.target.value }))
  }

  // Probes the selected backend for a payment system and the email's paid
  // state. Backends without payments report { supported: false } → legacy flow.
  const refreshPaymentStatus = async (email, semester) => {
    setIsPaymentChecking(true)
    try {
      const result = await getPaymentStatus(email, semester)
      setPaymentSupported(result.supported)
      setPaymentPaid(result.supported ? result.paid : null)
      if (!result.supported || result.paid) {
        setNeedsPayment(false)
      }
      if (result.supported && result.paid) {
        // payment just went through — drop the stale "payment required" note
        setFeedback((current) =>
          current?.type === 'error' && /payment/i.test(current.message || '') ? null : current,
        )
      }
      return result
    } finally {
      setIsPaymentChecking(false)
    }
  }

  const performSubmit = async ({ email, password, token, semester }) => {
    setFeedback(null)
    setIsLoading(true)
    setJobStatus('running')

    try {
      const data = await submitDetails({ email, password, token }, semester)
      const newJobId = data?.job_id

      if (!newJobId) {
        throw new Error('Backend did not return a job ID.')
      }

      sessionStorage.setItem(STORAGE_JOB_ID_KEY, newJobId)
      sessionStorage.setItem(STORAGE_JOB_SEMESTER_KEY, semester)
      setJobId(newJobId)
      setJobSemester(semester)
      setFeedback(null)
      setNeedsPayment(false)
      pollRetryCountRef.current = 0
      schedulePoll(newJobId, true)
    } catch (error) {
      clearStoredJob()
      setJobId(null)
      setJobSemester(null)
      setJobStatus('failed')
      setIsLoading(false)

      if (error?.status === 402) {
        setNeedsPayment(true)
        setPaymentPaid(false)
      }

      setFeedback(buildSubmitErrorFeedback(error))
    }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()

    const email = formData.email.trim()
    const password = formData.password
    const token = formData.token.trim()
    const semester = formData.semester

    if (!email || !token || !semester) {
      setFeedback({
        type: 'error',
        message: 'Email, semester and token are required.',
      })
      return
    }

    // Ask the backend whether this semester has the payment gate and whether
    // this email already paid. Legacy backends skip straight to submission.
    let payment
    try {
      payment = await refreshPaymentStatus(email, semester)
    } catch {
      payment = { supported: false }
    }

    if (payment.supported) {
      if (!password) {
        setFeedback({
          type: 'error',
          message: 'Password is required for payment and submission.',
        })
        return
      }

      if (!payment.paid) {
        setNeedsPayment(true)
        setFeedback({
          type: 'error',
          message: 'Payment required before submitting. Complete the payment below.',
        })
        return
      }
    }

    await performSubmit({ email, password, token, semester })
  }

  const cancelActiveJob = async () => {
    if (!jobId) {
      setFeedback({
        type: 'error',
        message: 'No active job to cancel.',
      })
      return
    }

    try {
      await cancelSubmission(jobId, formData.email.trim(), jobSemester || formData.semester)
      pollRetryCountRef.current = 0
      stopPolling()
      clearStoredJob()
      setJobId(null)
      setJobSemester(null)
      setJobStatus('killed')
      setIsLoading(false)
      setFeedback({
        type: 'error',
        message: 'Submission cancelled.',
      })
    } catch (error) {
      setFeedback(buildCancelErrorFeedback(error))
    }
  }

  const hasActiveBackendTask =
    isLoading || (Boolean(jobId) && !['done', 'failed', 'killed'].includes(jobStatus))

  return {
    formData,
    updateField,
    handleSubmit,
    cancelActiveJob,
    isLoading,
    feedback,
    jobId,
    jobStatus,
    hasActiveBackendTask,
    progressLabel: statusLabels[jobStatus] || 'Processing...',
    // payment additions
    paymentSupported,
    paymentPaid,
    needsPayment,
    isPaymentChecking,
    refreshPaymentStatus,
    performSubmit,
  }
}
