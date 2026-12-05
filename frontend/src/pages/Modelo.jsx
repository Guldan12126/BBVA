import { useEffect, useState } from 'react'
import api, { mensajeError } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { Aviso, Badge, Cargando, Detalles, Encabezado, Kpi, Vacio, useConfirmar } from '../components/UI'
import useApi from '../hooks/useApi'
import { PERMISOS } from '../menu'
import { fechaHora, porcentaje } from '../utils/formato'

const META = 0.95
const MINIMO_MUESTRAS = 10

/** Estado del microservicio de IA, rendimiento del modelo, parámetros del motor y versiones. */
export default function Modelo() {
  const { tieneRol } = useAuth()
  const estado = useApi('/api/modelo/estado')
  const parametros = useApi('/api/parametros')
  const versiones = useApi('/api/modelo/versiones')
  const info = useApi('/api/modelo/info')
  const [aviso, setAviso] = useState(null)
  const [error, setError] = useState(null)
  const [ocupado, setOcupado] = useState(false)
  const [confirmar, dialogo] = useConfirmar()
  const esAdmin = tieneRol(...PERMISOS.editarModelo)
  const e = estado.datos

  async function ejecutar(peticion, msg) {
    setError(null)
    setAviso(null)
    setOcupado(true)
    try {
      const { data } = await peticion()
      setAviso(typeof msg === 'function' ? msg(data) : msg)
      estado.recargar()
      parametros.recargar()
      versiones.recargar()
      info.recargar()
    } catch (err) {
      setError(mensajeError(err))
    } finally {
      setOcupado(false)
    }
  }

  return (
    <>
      <Encabezado titulo="Modelo de IA" descripcion="Microservicio de Machine Learning (FastAPI) y parámetros del motor de riesgo">
        {esAdmin && (
          <>
            <button className="btn btn-sec" disabled={ocupado} onClick={() => ejecutar(() => api.post('/api/modelo/verificar'), 'Verificación completada')}>
              Verificar conexión
            </button>
            <button className="btn btn-primario" disabled={ocupado || (e?.feedbackPendiente ?? 0) < MINIMO_MUESTRAS}
              onClick={async () => (await confirmar({ titulo: '¿Reentrenar el modelo?', mensaje: 'Se entrenará una nueva versión con las decisiones de los analistas y quedará activa al terminar.', textoOk: 'Reentrenar', tono: 'primario', icono: 'ia' })) &&
                ejecutar(() => api.post('/api/modelo/reentrenar'), (v) => `Nueva versión ${v.version} activa`)}>
              {ocupado ? 'Procesando…' : 'Reentrenar modelo'}
            </button>
          </>
        )}
      </Encabezado>
      <Aviso tipo="ok" alCerrar={() => setAviso(null)}>{aviso}</Aviso>
      <Aviso alCerrar={() => setError(null)}>{error || estado.error}</Aviso>

      <Rendimiento info={info.datos} error={info.error} />

      <div className="grid-2">
        <section className="panel">
          <h2>Estado del servicio</h2>
          {!e ? <Cargando /> : (
            <>
              <div className={`estado-servicio ${e.disponible ? 'ok' : 'caido'}`}>
                <span className="punto" />
                {!e.habilitado ? 'Integración desactivada' : e.disponible ? 'Modelo de IA en línea' : 'Fuera de línea: se usan las reglas de respaldo'}
              </div>
              <Detalles items={[
                ['Versión activa', info.datos?.version || e.versionActiva],
                ['URL del servicio', <span key="u" className="mono">{e.url}</span>],
                ['Última verificación', fechaHora(e.ultimaVerificacion)],
                ['Umbral de alerta', porcentaje(e.umbralAlerta)],
                ['Umbral crítico (bloqueo)', porcentaje(e.umbralCritico)],
                ['Peso de la IA en el score', porcentaje(e.pesoIa)],
                ['Decisiones pendientes (mínimo 10)', e.feedbackPendiente],
                ['Decisiones sobre simulaciones (no se usan para entrenar)', e.feedbackSimulado ?? 0],
              ]} />
            </>
          )}
        </section>

        <section className="panel">
          <h2>Parámetros del motor</h2>
          <p className="muted texto-pequeno">
            score = máx(score del modelo, peso IA × score del modelo + (1 − peso IA) × score de reglas): las reglas pueden
            subir el riesgo pero nunca ocultar un fraude que detectó el modelo. Menor al umbral de alerta → aprobada;
            entre ambos umbrales → en revisión; mayor o igual al crítico → bloqueada. El modelo ajusta su escala para que
            el umbral de alerta corresponda a detectar al menos el {porcentaje(META)} de los fraudes.
          </p>
          {parametros.datos ? (
            <div className="parametros">
              {parametros.datos.map((p) => (
                <Parametro key={p.clave} p={p} editable={esAdmin && p.clave !== 'VERSION_MODELO_ACTIVA'}
                  alGuardar={(valor) => ejecutar(() => api.put(`/api/parametros/${p.clave}`, { valor }), `${p.clave} actualizado`)} />
              ))}
            </div>
          ) : <Cargando />}
        </section>

        <section className="panel panel-ancho">
          <h2>Versiones del modelo</h2>
          {versiones.datos?.length ? (
            <div className="tabla-scroll">
              <table className="tabla">
                <thead><tr><th>Versión</th><th>Algoritmo</th><th>Estado</th><th className="der">Aciertos</th><th className="der">Precisión</th><th className="der">Recall</th>
                  <th className="der">AUC-ROC</th><th className="der">Muestras</th><th>Entrenado</th><th>Observaciones</th></tr></thead>
                <tbody>
                  {versiones.datos.map((v) => (
                    <tr key={v.id}>
                      <td className="mono">{v.version}</td>
                      <td>{v.algoritmo}</td>
                      <td><Badge valor={v.estado} /></td>
                      <td className="der">{porcentaje(v.accuracyScore, 1)}</td>
                      <td className="der">{porcentaje(v.precisionScore, 1)}</td>
                      <td className="der">{porcentaje(v.recallScore, 1)}</td>
                      <td className="der">{v.aucRoc?.toFixed(3) ?? '—'}</td>
                      <td className="der">{v.muestrasEntrenamiento ?? '—'}</td>
                      <td>{fechaHora(v.fechaEntrenamiento)}</td>
                      <td className="texto-pequeno">{v.observaciones}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Vacio>Sin versiones registradas</Vacio>}
        </section>
      </div>
      {dialogo}
    </>
  )
}

function Parametro({ p, editable, alGuardar }) {
  const [valor, setValor] = useState(p.valor)
  // Si el backend devuelve otro valor (tras guardar o recargar), se refleja en el campo
  useEffect(() => { setValor(p.valor) }, [p.valor])
  const cambiado = valor !== p.valor
  return (
    <form className="parametro" onSubmit={(e) => { e.preventDefault(); alGuardar(valor) }}>
      <div>
        <strong className="mono">{p.clave}</strong>
        <div className="muted texto-pequeno">{p.descripcion}</div>
        {p.modificadoPor && <div className="muted texto-pequeno">Modificado por {p.modificadoPor} · {fechaHora(p.fechaModificacion)}</div>}
      </div>
      {editable ? (
        <div className="parametro-input">
          <input value={valor} onChange={(e) => setValor(e.target.value)} aria-label={p.clave} />
          <button className="btn btn-primario btn-sm" disabled={!cambiado}>Guardar</button>
        </div>
      ) : <span className="mono">{p.valor}</span>}
    </form>
  )
}

const NOMBRES_VARIABLES = {
  monto: 'Monto',
  ratio_monto_promedio: 'Monto vs. promedio del cliente',
  hora: 'Hora',
  es_madrugada: 'Madrugada',
  dia_semana: 'Día de la semana',
  canal: 'Canal',
  categoria_comercio: 'Categoría del comercio',
  riesgo_categoria: 'Riesgo de la categoría',
  distancia_ubicacion_habitual_km: 'Distancia a su zona habitual',
  transacciones_ultima_hora: 'Compras en la última hora',
  es_comercio_nuevo: 'Comercio nuevo',
  es_internacional: 'Internacional',
  es_no_presencial: 'No presencial',
}

/** Métricas del modelo activo medidas sobre datos de prueba que no vio al entrenar. */
function Rendimiento({ info, error }) {
  if (error) return null // el estado del servicio ya muestra que está fuera de línea
  if (!info) return <section className="panel"><Cargando /></section>
  const m = info.metricas || {}
  const reales = info.metricas_casos_reales
  const cumple = (v) => (v >= META ? 'verde' : 'rojo')
  const importancias = Object.entries(info.importancia_variables || {}).filter(([, v]) => v > 0).slice(0, 6)
  const maximo = importancias[0]?.[1] || 1
  return (
    <section className="panel" style={{ marginBottom: 16 }}>
      <h2>Rendimiento del modelo {info.version}</h2>
      <p className="muted texto-pequeno">
        Objetivo técnico: recall y accuracy de al menos {porcentaje(META)} en la prueba combinada.
        La evaluación usa {m.muestras_prueba} transacciones que el modelo no vio al entrenar; combina
        datos sintéticos y etiquetas reales ({info.muestras_reales} en entrenamiento, {info.muestras_reales_prueba ?? 0} en prueba).
        La prueba sintética no garantiza ese rendimiento en producción.
      </p>
      <div className="kpis">
        <Kpi titulo="Fraudes detectados (recall)" valor={porcentaje(m.recall, 1)} tono={cumple(m.recall)} icono="escudo-ok"
          detalle={`${m.verdaderos_positivos} detectados · ${m.falsos_negativos} no detectados`} />
        <Kpi titulo="Aciertos totales (accuracy)" valor={porcentaje(m.accuracy, 1)} tono={cumple(m.accuracy)} icono="check"
          detalle={`${m.verdaderos_negativos + m.verdaderos_positivos} de ${m.muestras_prueba}`} />
        <Kpi titulo="Alertas correctas (precisión)" valor={porcentaje(m.precision, 1)} icono="alerta"
          detalle={`${m.falsos_positivos} falsas alarmas para los analistas`} />
        <Kpi titulo="Precisión de bloqueos" valor={porcentaje(m.precision_bloqueo, 1)} icono="prohibido"
          detalle="Bloqueos automáticos que eran fraude" />
      </div>
      {reales && (
        <p className="texto-pequeno">
          En decisiones reales de analistas: recall {porcentaje(reales.recall, 1)}, aciertos {porcentaje(reales.accuracy, 1)}
          {' '}({reales.muestras_prueba} casos de prueba).
        </p>
      )}
      {importancias.length > 0 && (
        <>
          <h3 className="texto-pequeno muted">Variables que más influyen</h3>
          {importancias.map(([nombre, valor]) => (
            <div key={nombre} className="texto-pequeno" style={{ display: 'grid', gridTemplateColumns: 'minmax(120px, 220px) 1fr', gap: 8, alignItems: 'center', marginBottom: 4 }}>
              <span>{NOMBRES_VARIABLES[nombre] || nombre}</span>
              <span style={{ display: 'block', height: 8, borderRadius: 4, background: 'var(--primario)', width: `${(valor / maximo) * 100}%` }} />
            </div>
          ))}
        </>
      )}
    </section>
  )
}
