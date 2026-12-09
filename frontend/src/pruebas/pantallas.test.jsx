import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import { AuthProvider } from '../auth/AuthContext'
import IndicadoresImpacto from '../pages/dashboards/IndicadoresImpacto'
import { PREGUNTAS } from '../pages/Encuesta'
import { iniciarSesion, simularBackend } from './servidor'

// Sin backend no hay canal en vivo
vi.mock('../hooks/useTiempoReal', () => ({ default: () => false }))

const FOTO = { 'GET /api/auth/me/foto': { foto: null } }
const RESUMEN_SUS = { meta: 70, total: 0, promedio: null, porRol: [], comentarios: [] }

function abrir(ruta) {
  render(<MemoryRouter initialEntries={[ruta]}><AuthProvider><App /></AuthProvider></MemoryRouter>)
  return userEvent.setup()
}

describe('acceso', () => {
  it('sin sesión muestra el login, aunque se pida otra página', async () => {
    simularBackend({})
    abrir('/usuarios')
    expect(await screen.findByText('Bienvenido de vuelta')).toBeTruthy()
  })

  it('avisa cuando la contraseña es incorrecta', async () => {
    simularBackend({ 'POST /api/auth/login': () => [401, { mensaje: 'Correo o contraseña incorrectos' }] })
    const usuario = abrir('/login')
    await usuario.type(screen.getByPlaceholderText('Ingrese su correo'), 'rosa@bbva.pe')
    await usuario.type(screen.getByPlaceholderText('Ingrese su contraseña'), 'Mala1234')
    await usuario.click(screen.getByRole('button', { name: 'Ingresar' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Correo o contraseña incorrectos')
  })

  it('con credenciales correctas entra y guarda la sesión', async () => {
    const pedidos = simularBackend({
      ...FOTO,
      'GET /api/encuesta-sus/resumen': RESUMEN_SUS,
      'POST /api/auth/login': { accessToken: 't', refreshToken: 'r', usuario: { id: 1, nombres: 'Luis', apellidos: 'Medina', rol: 'OPERADOR' } },
    })
    const usuario = abrir('/encuesta')
    await usuario.type(await screen.findByPlaceholderText('Ingrese su correo'), 'operador@bbva.pe')
    await usuario.type(screen.getByPlaceholderText('Ingrese su contraseña'), 'Prueba123')
    await usuario.click(screen.getByRole('button', { name: 'Ingresar' }))
    // Vuelve a la página que se había pedido antes de iniciar sesión
    expect(await screen.findByRole('heading', { name: 'Encuesta de usabilidad' })).toBeTruthy()
    expect(pedidos[0].cuerpo).toEqual({ correo: 'operador@bbva.pe', password: 'Prueba123' })
  })

  it('cada rol ve solo las opciones y páginas que le corresponden', async () => {
    iniciarSesion('OPERADOR')
    simularBackend(FOTO)
    abrir('/usuarios')
    expect(await screen.findByText('Tu rol no tiene acceso a esta sección.')).toBeTruthy()
    expect(screen.getAllByRole('link', { name: /Atención al cliente/ }).length).toBeGreaterThan(0)
    expect(screen.queryByRole('link', { name: /Simulador/ })).toBeNull()
  })
})

describe('portal del cliente', () => {
  const compra = {
    cliente: 'María', comercio: 'TecnoStore Lima', monto: 2500, moneda: 'PEN', fecha: '2026-12-07T10:00:00', ciudad: 'Lima',
    canal: 'ECOMMERCE', tarjeta: '**** 5125', estado: 'ENVIADA', venceEn: '2026-12-07T10:15:00', yaRespondida: false,
  }

  it('envía "No la reconozco" y muestra la confirmación', async () => {
    const pedidos = simularBackend({
      'GET /api/public/validar-compra/abc': compra,
      'POST /api/public/validar-compra/abc': { reconocida: false, mensaje: 'Bloqueamos la operación y tu tarjeta' },
    })
    const usuario = abrir('/validar-compra/abc')
    expect(await screen.findByText('Hola María, ¿reconoces esta compra?')).toBeTruthy()
    await usuario.click(screen.getByRole('button', { name: 'No la reconozco' }))
    expect(await screen.findByText(/Bloqueamos la operación/)).toBeTruthy()
    expect(pedidos.at(-1).cuerpo).toEqual({ reconoce: false })
  })

  it('no permite responder dos veces', async () => {
    simularBackend({ 'GET /api/public/validar-compra/abc': { ...compra, estado: 'RECONOCIDA', yaRespondida: true } })
    abrir('/validar-compra/abc')
    expect(await screen.findByText(/Ya respondiste esta consulta/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Sí, fui yo' })).toBeNull()
  })
})

describe('indicadores de impacto', () => {
  it('muestra los tres indicadores con sus metas', () => {
    render(<IndicadoresImpacto datos={{
      tasaRespuesta: 62.5, avisosEnviados: 8, avisosRespondidos: 5, montoEvitado: 1500, disponibilidad: 98.1,
      disponibilidadDesde: '2026-12-01T00:00:00',
    }} />)
    expect(screen.getByText('62.5%')).toBeTruthy()
    expect(screen.getByText('5 de 8 avisos · meta 60%')).toBeTruthy()
    expect(screen.getByText(/1,500\.00/)).toBeTruthy()
    // Por debajo de 99,5 % se marca en naranja
    expect(screen.getByText('98.10%').closest('.kpi-naranja')).toBeTruthy()
  })

  it('sin datos muestra un guion, no un cero', () => {
    render(<IndicadoresImpacto datos={{
      tasaRespuesta: null, avisosEnviados: 0, avisosRespondidos: 0, montoEvitado: 0, disponibilidad: null, disponibilidadDesde: null,
    }} />)
    expect(screen.getAllByText('—')).toHaveLength(2)
  })
})

describe('encuesta SUS', () => {
  it('solo se envía con las 10 respuestas y las manda en orden', async () => {
    iniciarSesion('OPERADOR')
    const pedidos = simularBackend({ ...FOTO, 'POST /api/encuesta-sus': { puntaje: 100 } })
    const usuario = abrir('/encuesta')
    const enviar = await screen.findByRole('button', { name: 'Enviar respuesta' })
    expect(enviar.disabled).toBe(true)
    const esperado = PREGUNTAS.map((_, i) => (i % 2 === 0 ? 5 : 1))
    for (const [i, grupo] of screen.getAllByRole('group').entries()) {
      await usuario.click(within(grupo).getByRole('radio', { name: String(esperado[i]) }))
    }
    expect(enviar.disabled).toBe(false)
    await usuario.click(enviar)
    expect(await screen.findByText(/Tu respuesta quedó registrada/)).toBeTruthy()
    expect(pedidos.at(-1).cuerpo.respuestas).toEqual(esperado)
  })

  it('el supervisor ve el puntaje comparado con la meta', async () => {
    iniciarSesion('SUPERVISOR')
    const pedidos = simularBackend({
      ...FOTO,
      'GET /api/encuesta-sus/resumen': { ...RESUMEN_SUS, total: 2, promedio: 66.3, porRol: [{ rol: 'OPERADOR', total: 2, promedio: 66.3 }] },
    })
    abrir('/encuesta')
    expect(await screen.findByText('Por debajo de la meta de 70 puntos')).toBeTruthy()
    await waitFor(() => expect(pedidos.some((p) => p.clave === 'GET /api/encuesta-sus/resumen')).toBe(true))
  })
})
