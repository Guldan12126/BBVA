import { describe, expect, it, vi } from 'vitest'
import api, { leerSesion, mensajeError } from '../api/client'
import { iniciarSesion, simularBackend } from './servidor'

describe('sesión con el backend', () => {
  it('renueva el token vencido una sola vez y repite las peticiones', async () => {
    iniciarSesion('ADMIN')
    const protegido = (_, config) => (config.headers.Authorization === 'Bearer token-2' ? [200, 'ok'] : [401, {}])
    const pedidos = simularBackend({
      'GET /api/a': protegido,
      'GET /api/b': protegido,
      'POST /api/auth/refresh': { accessToken: 'token-2', refreshToken: 'refresco-2' },
    })
    const [a, b] = await Promise.all([api.get('/api/a'), api.get('/api/b')])
    expect([a.data, b.data]).toEqual(['ok', 'ok'])
    expect(pedidos.filter((p) => p.clave === 'POST /api/auth/refresh')).toHaveLength(1)
    expect(leerSesion().accessToken).toBe('token-2')
  })

  it('cierra la sesión si el token ya no se puede renovar', async () => {
    iniciarSesion('ADMIN')
    simularBackend({ 'GET /api/a': () => [401, {}], 'POST /api/auth/refresh': () => [401, {}] })
    const alExpirar = vi.fn()
    window.addEventListener('sesion-expirada', alExpirar, { once: true })
    await expect(api.get('/api/a')).rejects.toThrow()
    expect(alExpirar).toHaveBeenCalledOnce()
    expect(leerSesion()).toBeNull()
  })

  it('explica los errores con palabras sencillas', () => {
    expect(mensajeError({ response: { status: 400, data: { mensaje: 'Tarjeta bloqueada' } } })).toBe('Tarjeta bloqueada')
    expect(mensajeError({ response: { status: 403 } })).toContain('No tienes permiso')
    expect(mensajeError(new Error('red'))).toContain('No se pudo conectar')
  })
})
