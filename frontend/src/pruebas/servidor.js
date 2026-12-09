import axios, { AxiosError } from 'axios'
import api from '../api/client'

/**
 * Reemplaza al backend en las pruebas.
 *   const pedidos = simularBackend({ 'GET /api/x': { a: 1 }, 'POST /api/y': (cuerpo, config) => [403, {}] })
 * Cada ruta devuelve sus datos (200) o una función que devuelve [estado, datos].
 */
export function simularBackend(rutas) {
  const pedidos = []
  const adaptador = async (config) => {
    const clave = `${config.method.toUpperCase()} ${config.url}`
    const cuerpo = config.data ? JSON.parse(config.data) : undefined
    pedidos.push({ clave, cuerpo, token: config.headers.Authorization })
    const ruta = rutas[clave]
    const [status, data] = ruta === undefined ? [404, { mensaje: `Sin simular: ${clave}` }]
      : typeof ruta === 'function' ? ruta(cuerpo, config) : [200, ruta]
    const respuesta = { status, data, headers: {}, config, statusText: '' }
    if (status >= 400) throw new AxiosError('Error simulado', undefined, config, null, respuesta)
    return respuesta
  }
  api.defaults.adapter = adaptador
  axios.defaults.adapter = adaptador // la renovación del token usa axios directamente
  return pedidos
}

export const iniciarSesion = (rol, extra = {}) =>
  localStorage.setItem('sesion', JSON.stringify({
    accessToken: 'token-1', refreshToken: 'refresco-1',
    usuario: { id: 1, nombres: 'Rosa', apellidos: 'Castillo', nombreCompleto: 'Rosa Castillo', correo: 'rosa@bbva.pe', rol },
    ...extra,
  }))
