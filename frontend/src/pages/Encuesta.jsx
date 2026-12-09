import { useState } from 'react'
import api, { mensajeError } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { Aviso, Campo, Cargando, Encabezado, Kpi, Vacio } from '../components/UI'
import useApi from '../hooks/useApi'
import { etiqueta, numero } from '../utils/formato'

/** Las 10 afirmaciones del cuestionario SUS, en su orden original (impares positivas, pares negativas). */
export const PREGUNTAS = [
  'Creo que me gustaría usar este sistema con frecuencia.',
  'Encontré el sistema innecesariamente complejo.',
  'Pensé que el sistema era fácil de usar.',
  'Creo que necesitaría el apoyo de un técnico para poder usar este sistema.',
  'Encontré que las funciones del sistema estaban bien integradas.',
  'Pensé que había demasiada inconsistencia en el sistema.',
  'Imagino que la mayoría de las personas aprendería a usar este sistema muy rápido.',
  'Encontré el sistema muy incómodo de usar.',
  'Me sentí con mucha confianza al usar el sistema.',
  'Necesité aprender muchas cosas antes de poder empezar a usar el sistema.',
]
const ESCALA = [1, 2, 3, 4, 5]
const SIN_RESPONDER = PREGUNTAS.map(() => null)

function Resultados({ datos }) {
  if (!datos.total) return <section className="panel"><Vacio icono="reporte">Todavía nadie respondió la encuesta.</Vacio></section>
  const cumple = datos.promedio >= datos.meta
  return (
    <>
      <div className="kpis">
        <Kpi icono="reporte" titulo="Puntaje SUS" valor={datos.promedio.toFixed(1)} tono={cumple ? undefined : 'naranja'}
          detalle={cumple ? `Cumple la meta de ${datos.meta} puntos` : `Por debajo de la meta de ${datos.meta} puntos`} />
        <Kpi icono="usuarios" titulo="Respuestas" valor={numero(datos.total)} detalle="Anónimas, de todos los roles" />
      </div>
      <section className="panel sin-padding">
        <div className="tabla-scroll">
          <table className="tabla">
            <thead><tr><th>Rol</th><th className="der">Respuestas</th><th className="der">Puntaje promedio</th></tr></thead>
            <tbody>
              {datos.porRol.map((x) => (
                <tr key={x.rol}>
                  <td>{etiqueta(x.rol)}</td>
                  <td className="der">{numero(x.total)}</td>
                  <td className="der">{x.promedio === null ? '—' : x.promedio.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {datos.comentarios.length > 0 && (
        <section className="panel">
          <h2>Comentarios</h2>
          <ul>{datos.comentarios.map((c, i) => <li key={i}>{c}</li>)}</ul>
        </section>
      )}
    </>
  )
}

/** Encuesta de usabilidad SUS: todos responden; Administrador y Supervisor ven los resultados. */
export default function Encuesta() {
  const { tieneRol } = useAuth()
  const veResultados = tieneRol('ADMIN', 'SUPERVISOR')
  const { datos, cargando, error: errorResumen, recargar } = useApi(veResultados ? '/api/encuesta-sus/resumen' : null)
  const [respuestas, setRespuestas] = useState(SIN_RESPONDER)
  const [comentario, setComentario] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [enviada, setEnviada] = useState(false)
  const [error, setError] = useState(null)
  const faltan = respuestas.filter((r) => r === null).length

  async function enviar(e) {
    e.preventDefault()
    setEnviando(true)
    setError(null)
    try {
      await api.post('/api/encuesta-sus', { respuestas, comentario })
      setEnviada(true)
      if (veResultados) recargar()
    } catch (err) {
      setError(mensajeError(err))
    } finally {
      setEnviando(false)
    }
  }

  function otraRespuesta() {
    setRespuestas(SIN_RESPONDER)
    setComentario('')
    setEnviada(false)
  }

  return (
    <>
      <Encabezado titulo="Encuesta de usabilidad"
        descripcion="Cuestionario SUS de 10 preguntas. Es anónimo: solo se guarda el rol." />

      {veResultados && (datos ? <Resultados datos={datos} /> : cargando ? <Cargando /> : <Aviso>{errorResumen}</Aviso>)}

      {enviada ? (
        <section className="panel">
          <Aviso tipo="ok">¡Gracias! Tu respuesta quedó registrada.</Aviso>
          <button type="button" className="btn btn-sec" onClick={otraRespuesta}>Responder con otra persona</button>
        </section>
      ) : (
        <form className="panel encuesta" onSubmit={enviar}>
          <p className="muted">Después de usar el sistema, marca qué tan de acuerdo estás: 1 = muy en desacuerdo, 5 = muy de acuerdo.</p>
          {PREGUNTAS.map((texto, i) => (
            <fieldset key={texto} className="encuesta-pregunta">
              <legend>{i + 1}. {texto}</legend>
              <div className="encuesta-escala">
                {ESCALA.map((v) => (
                  <label key={v} className={respuestas[i] === v ? 'sel' : ''}>
                    <input type="radio" name={`p${i}`} value={v} checked={respuestas[i] === v}
                      onChange={() => setRespuestas((r) => r.map((x, j) => (j === i ? v : x)))} />
                    {v}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <Campo etiqueta="Comentario" opcional ancho>
            <textarea rows={3} maxLength={500} value={comentario} onChange={(e) => setComentario(e.target.value)} />
          </Campo>
          <Aviso>{error}</Aviso>
          <div className="encuesta-pie">
            <span className="muted">{faltan ? `Faltan ${faltan} de ${PREGUNTAS.length} preguntas` : 'Todo respondido'}</span>
            <button className="btn btn-primario" disabled={faltan > 0 || enviando}>{enviando ? 'Enviando…' : 'Enviar respuesta'}</button>
          </div>
        </form>
      )}
    </>
  )
}
