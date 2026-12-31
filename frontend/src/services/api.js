/**
 * Axios wrapper for Express API gateway — Phase 8E-2 implementation.
 *
 * The existing instance (baseURL '/api', timeout 120 s) is preserved.
 * detectImage(file) is the only new export.
 */
import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
  timeout: 120000, // 2 min — CPU inference can be slow
})

export default api

/**
 * Upload an image file for plate detection.
 *
 * @param {File} file — the File object selected by the user
 * @returns {Promise<object>} — FastAPI success response data
 * @throws {object} — { code: string, message: string }
 */
export async function detectImage(file) {
  const formData = new FormData()
  // Field name must match the FastAPI/Multer requirement exactly.
  formData.append('image', file)
  // Do NOT set Content-Type manually — the browser must supply the boundary.

  try {
    const { data } = await api.post('/detect/image', formData)
    return data
  } catch (err) {
    if (err.response && err.response.data) {
      const upstream = err.response.data
      const code = upstream?.error?.code || 'INTERNAL_ERROR'
      const message =
        typeof upstream?.error?.message === 'string'
          ? upstream.error.message
          : 'The server returned an error.'
      throw { code, message }
    }
    // Network failure, timeout, CORS, etc.
    throw {
      code: 'AI_SERVICE_UNAVAILABLE',
      message: 'Could not reach the recognition service. Check that all services are running.',
    }
  }
}

/**
 * Send a captured JPEG Blob from the camera for plate detection.
 *
 * @param {Blob} blob — JPEG blob from HTMLCanvasElement.toBlob()
 * @returns {Promise<object>} — FastAPI success response data
 * @throws {object} — { code: string, message: string }
 */
export async function detectFrame(blob) {
  const formData = new FormData()
  // Field name 'frame' matches the Phase 14 videoRoutes POST /api/detect/frame handler.
  formData.append('frame', blob, 'frame.jpg')

  try {
    const { data } = await api.post('/detect/frame', formData, {
      timeout: 60000, // 60 s — camera inference on CPU
    })
    return data
  } catch (err) {
    if (err.response && err.response.data) {
      const upstream = err.response.data
      const code = upstream?.error?.code || 'INTERNAL_ERROR'
      const message =
        typeof upstream?.error?.message === 'string'
          ? upstream.error.message
          : 'The server returned an error.'
      throw { code, message }
    }
    if (err.code === 'ECONNABORTED' || err.message?.includes('timeout')) {
      throw { code: 'PROCESSING_TIMEOUT', message: 'Detection timed out. The service may be busy.' }
    }
    throw {
      code: 'AI_SERVICE_UNAVAILABLE',
      message: 'Could not reach the recognition service. Check that all services are running.',
    }
  }
}
