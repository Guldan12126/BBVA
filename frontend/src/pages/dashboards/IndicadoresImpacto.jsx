import { Kpi } from '../../components/UI'
import { fecha, moneda, numero } from '../../utils/formato'
import { COLOR, Progreso, TituloPanel } from './comun'

const META_RESPUESTA = 60
const META_DISPONIBILIDAD = 99.5

/** Indicadores de impacto de los últimos 30 días (Administrador y Supervisor). */
export default function IndicadoresImpacto({ datos }) {
  if (!datos) return null
  const { tasaRespuesta, avisosEnviados, avisosRespondidos, montoEvitado, disponibilidad, disponibilidadDesde } = datos
  const tonoMeta = (valor, meta) => (valor !== null && valor < meta ? 'naranja' : undefined)
  const barra = (valor, meta) => <Progreso valor={valor ?? 0} color={tonoMeta(valor, meta) ? COLOR.naranja : COLOR.azul} />
  return (
    <section aria-label="Indicadores de impacto">
      <TituloPanel titulo="Indicadores de impacto" sub="Últimos 30 días" />
      <div className="kpis dash-kpis">
        <Kpi icono="correo" titulo="Respuesta del cliente" tono={tonoMeta(tasaRespuesta, META_RESPUESTA)}
          valor={tasaRespuesta === null ? '—' : `${tasaRespuesta.toFixed(1)}%`}
          detalle={avisosEnviados ? `${numero(avisosRespondidos)} de ${numero(avisosEnviados)} avisos · meta ${META_RESPUESTA}%` : 'Sin avisos enviados'}
          extra={barra(tasaRespuesta, META_RESPUESTA)} />
        <Kpi icono="escudo-ok" titulo="Fraude evitado" valor={moneda(montoEvitado)}
          detalle="Compras bloqueadas y confirmadas como fraude" />
        <Kpi icono="actividad" titulo="Disponibilidad" tono={tonoMeta(disponibilidad, META_DISPONIBILIDAD)}
          valor={disponibilidad === null ? '—' : `${disponibilidad.toFixed(2)}%`}
          detalle={disponibilidadDesde ? `Medida desde el ${fecha(disponibilidadDesde)} · meta ${META_DISPONIBILIDAD}%` : 'Aún sin mediciones'}
          extra={barra(disponibilidad, META_DISPONIBILIDAD)} />
      </div>
    </section>
  )
}
