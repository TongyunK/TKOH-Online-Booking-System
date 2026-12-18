import request from './request'

export function getSystemSettings (config = {}) {
  return request.get('/system-settings', config)
}

export function getLoginDocs (config = {}) {
  return request.get('/system-settings/login-docs', config)
}

export function getBranding (config = {}) {
  return request.get('/system-settings/branding', config)
}

export function getSystemFeatures (config = {}) {
  return request.get('/system-settings/features', config)
}

export function getAdministratorSettings (config = {}) {
  return request.get('/system-settings/administrator', config)
}

export function saveAdministratorSettings (payload) {
  return request.put('/system-settings/administrator', payload)
}

export function uploadAdministratorLogo (file) {
  const formData = new FormData()
  formData.append('file', file)
  return request.post('/system-settings/administrator/logo', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  })
}

export function saveSystemSettings (payload) {
  return request.put('/system-settings', payload)
}

export function sendDataBackupNow () {
  return request.post('/data-backup/send-now', {}, { timeout: 120000 })
}
