import api from './api.js'

function extractError(err) {
  if (err.response?.data?.error) throw err.response.data.error
  throw { code: 'NETWORK_ERROR', message: 'Could not reach the server.' }
}

export async function createVehicle(data) {
  try {
    const response = await api.post('/vehicles', data)
    return response.data
  } catch (err) {
    extractError(err)
  }
}

export async function getVehicles(params) {
  try {
    const response = await api.get('/vehicles', { params })
    return response.data.data
  } catch (err) {
    extractError(err)
  }
}

export async function getVehicleByPlate(plate) {
  try {
    const response = await api.get(`/vehicles/plate/${encodeURIComponent(plate)}`)
    return response.data.data
  } catch (err) {
    extractError(err)
  }
}

export async function getVehicle(id) {
  try {
    const response = await api.get(`/vehicles/${id}`)
    return response.data.data
  } catch (err) {
    extractError(err)
  }
}

export async function updateVehicle(id, data) {
  try {
    const response = await api.put(`/vehicles/${id}`, data)
    return response.data
  } catch (err) {
    extractError(err)
  }
}

export async function deleteVehicle(id) {
  try {
    const response = await api.delete(`/vehicles/${id}`, { data: { confirm: true } })
    return response.data
  } catch (err) {
    extractError(err)
  }
}
