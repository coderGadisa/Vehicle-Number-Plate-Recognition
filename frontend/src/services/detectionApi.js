import api from './api.js'

function extractError(err) {
  if (err.response?.data?.error) throw err.response.data.error
  throw { code: 'NETWORK_ERROR', message: 'Could not reach the server.' }
}

export async function getDetectionStats() {
  try {
    const response = await api.get('/detections/stats/summary')
    return response.data.data
  } catch (err) {
    extractError(err)
  }
}

export async function getDetections(params) {
  try {
    const response = await api.get('/detections', { params })
    return response.data.data
  } catch (err) {
    extractError(err)
  }
}

export async function getDetection(id) {
  try {
    const response = await api.get(`/detections/${id}`)
    return response.data.data
  } catch (err) {
    extractError(err)
  }
}

export async function deleteDetection(id) {
  try {
    const response = await api.delete(`/detections/${id}`)
    return response.data
  } catch (err) {
    extractError(err)
  }
}

export async function clearDetections() {
  try {
    const response = await api.delete('/detections', { params: { confirm: true } })
    return response.data
  } catch (err) {
    extractError(err)
  }
}
