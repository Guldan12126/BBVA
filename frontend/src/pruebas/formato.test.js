import { describe, expect, it } from 'vitest'
import { passwordValida } from '../components/UI'
import { minutosATexto } from '../pages/dashboards/comun'
import { etiqueta, fecha, moneda, porcentaje, tono } from '../utils/formato'

describe('formato de datos', () => {
  it('muestra montos en soles y un guion cuando no hay dato', () => {
    expect(moneda(1234.5)).toMatch(/S\/\s?1,234\.50/)
    expect(moneda(null)).toBe('—')
    expect(porcentaje(0.954, 1)).toBe('95.4%')
  })

  it('interpreta las fechas sin hora como día local', () => {
    expect(fecha('2026-12-09')).toMatch(/^0?9\/12\/2026$/)
  })

  it('traduce los estados y les asigna un color', () => {
    expect(etiqueta('CONFIRMADA')).toBe('Fraude confirmado')
    expect(etiqueta('ESTADO_NUEVO')).toBe('Estado nuevo')
    expect([tono('CRITICO'), tono('APROBADA'), tono('OTRO')]).toEqual(['rojo', 'verde', 'gris'])
  })

  it('resume los tiempos de atención', () => {
    expect([minutosATexto(45), minutosATexto(135), minutosATexto(null)]).toEqual(['45 min', '2 h 15 min', '—'])
  })

  it('exige contraseñas seguras', () => {
    expect(passwordValida('Bbva2026')).toBe(true)
    expect(passwordValida('bbva2026')).toBe(false)
    expect(passwordValida('Bbva1')).toBe(false)
  })
})
