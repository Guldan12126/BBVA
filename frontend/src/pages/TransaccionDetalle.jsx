import { Link, useNavigate, useParams } from 'react-router-dom'
import Icono from '../components/Icono'
import MiniMapa from '../components/MiniMapa'
import { Aviso, Badge, Cargando, Detalles, MedidorRiesgo, Vacio } from '../components/UI'
import useApi from '../hooks/useApi'
import { etiqueta, fechaHora, moneda } from '../utils/formato'

const COLOR_NIVEL = { BAJO: 'var(--verde)', MEDIO: 'var(--amarillo)', ALTO: 'var(--naranja)', CRITICO: 'var(--rojo)' }
const COLOR_MAPA = { compra: '#d0343c', comercio: '#1464a5', habitual: '#2e9d5b' }

const iniciales = (c) => `${c.nombres?.[0] || ''}${c.apellidos?.[0] || ''}`.toUpperCase()
const km = (v) => (v >= 100 ? `${Math.round(v).toLocaleString('es-PE')} km` : `${v.toFixed(1)} km`)
const horaDe = (iso) => new Date(iso).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })

/**
 * Convierte las variables con que se evaluó la compra en señales legibles,
 * comparándolas con el comportamiento habitual del cliente.
 */
function senalesDe(v, perfil, t) {
  if (!v || !Object.keys(v).length) return []
  const s = []

  if (v.ratio_monto_promedio != null) {
    const r = Number(v.ratio_monto_promedio)
    s.push({
      icono: 'transaccion', titulo: 'Monto vs. su promedio',
      valor: `${r.toFixed(1)}× su promedio`,
      detalle: perfil?.montoPromedio ? `Promedio ${moneda(perfil.montoPromedio)}` : 'Sin historial de compras',
      tono: r >= 3 ? 'rojo' : r >= 1.5 ? 'naranja' : 'verde',
    })
  }
  if (v.distancia_ubicacion_habitual_km != null) {
    const d = Number(v.distancia_ubicacion_habitual_km)
    const sinZona = perfil && perfil.latitudHabitual == null
    s.push({
      icono: 'flecha', titulo: 'Distancia a su zona',
      valor: sinZona ? 'Sin zona habitual' : km(d),
      detalle: sinZona ? 'No se pudo medir' : `Desde ${perfil?.ciudadHabitual || 'su zona habitual'}`,
      tono: sinZona ? 'neutro' : d >= 300 ? 'rojo' : d >= 30 ? 'naranja' : 'verde',
    })
  }
  if (v.hora != null) {
    const h = Number(v.hora)
    const ini = perfil?.horaHabitualInicio
    const fin = perfil?.horaHabitualFin
    const fuera = ini != null && fin != null && (h < ini || h > fin)
    s.push({
      icono: 'reloj', titulo: 'Hora de la compra',
      valor: `${horaDe(t.fechaHora)} h${v.es_madrugada ? ' · madrugada' : ''}`,
      detalle: ini != null && fin != null ? `Suele comprar de ${ini}:00 a ${fin}:59 h` : 'Sin horario habitual aún',
      tono: v.es_madrugada ? 'rojo' : fuera ? 'naranja' : 'verde',
    })
  }
  if (v.transacciones_ultima_hora != null) {
    const n = Number(v.transacciones_ultima_hora)
    s.push({
      icono: 'rayo', titulo: 'Compras en la última hora',
      valor: n === 0 ? 'Ninguna previa' : `${n} previa${n === 1 ? '' : 's'}`,
      detalle: 'Muchas compras seguidas suelen indicar fraude',
      tono: n >= 4 ? 'rojo' : n >= 2 ? 'naranja' : 'verde',
    })
  }
  if (v.es_comercio_nuevo != null) {
    s.push({
      icono: 'comercio', titulo: 'Comercio',
      valor: v.es_comercio_nuevo ? 'Primera compra aquí' : 'Ya compró aquí antes',
      detalle: etiqueta(t.comercio?.categoria),
      tono: v.es_comercio_nuevo ? 'naranja' : 'verde',
    })
  }
  if (v.es_no_presencial != null || v.es_internacional != null) {
    const intl = !!v.es_internacional
    const remoto = !!v.es_no_presencial
    s.push({
      icono: 'tarjeta', titulo: 'Canal y origen',
      valor: `${remoto ? 'No presencial' : 'Presencial'} · ${intl ? 'Internacional' : 'Nacional'}`,
      detalle: etiqueta(t.canal),
      tono: intl ? 'rojo' : remoto ? 'amarillo' : 'verde',
    })
  }
  return s
}

export default function TransaccionDetalle() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { datos: t, cargando, error } = useApi(`/api/transacciones/${id}`)
  const evaluada = t && t.scoreRiesgo != null
  // Si la transacción generó alerta, se busca para enlazarla (404 = no tiene alerta)
  const alerta = useApi(evaluada ? `/api/alertas/transaccion/${id}` : null)
  const variables = useApi(evaluada ? `/api/transacciones/${id}/variables` : null)
  const cliente = t?.tarjeta?.cliente
  const perfil = useApi(cliente ? `/api/clientes/${cliente.id}/perfil` : null)

  if (cargando) return <Cargando />
  if (error) return <Aviso>{error}</Aviso>
  if (!t) return null

  const tarjeta = t.tarjeta
  const comercio = t.comercio
  const p = perfil.datos || null
  const senales = senalesDe(variables.datos, p, t)
  const atencion = senales.filter((s) => s.tono === 'rojo' || s.tono === 'naranja').length
  const factores = [...(alerta.datos?.factores || [])].sort((x, y) => (y.impacto || 0) - (x.impacto || 0))
  const maxImpacto = Math.max(0.01, ...factores.map((f) => f.impacto || 0))

  const puntos = [
    { lat: p?.latitudHabitual, lon: p?.longitudHabitual, color: COLOR_MAPA.habitual, tipo: 'anillo', texto: `Zona habitual · ${p?.ciudadHabitual || ''}` },
    { lat: comercio?.latitud, lon: comercio?.longitud, color: COLOR_MAPA.comercio, tipo: 'anillo', texto: `Comercio · ${comercio?.nombre || ''}` },
    { lat: t.latitud, lon: t.longitud, color: COLOR_MAPA.compra, texto: `Compra · ${t.ciudad || ''}` },
  ]
  const linea = p?.latitudHabitual != null && t.latitud != null
    ? [[p.latitudHabitual, p.longitudHabitual], [t.latitud, t.longitud]] : null
  const distancia = variables.datos?.distancia_ubicacion_habitual_km

  return (
    <>
      {/* ---------- Cabecera ---------- */}
      <div className="detalle-cabecera tx-cabecera">
        <div>
          <button type="button" className="volver enlace-volver" onClick={() => navigate(-1)}>
            <Icono nombre="flecha-izq" size={16} /> Volver
          </button>
          <div className="detalle-titulo">
            <h1>Transacción <span className="mono-titulo">{t.codigo}</span></h1>
            <Badge valor={t.estado} />
            {t.clasificacion && <Badge valor={t.clasificacion} />}
          </div>
          <p className="muted">{fechaHora(t.fechaHora)} · {etiqueta(t.canal)} · {t.ciudad || 'Sin ciudad'}</p>
        </div>
        <div className="tx-acciones">
          {cliente && <Link to={`/clientes/${cliente.id}`} className="btn btn-sec"><Icono nombre="cliente" size={15} /> Ver cliente</Link>}
          {alerta.datos && <Link to={`/alertas/${alerta.datos.id}`} className="btn btn-primario"><Icono nombre="alerta" size={15} /> Ver alerta</Link>}
        </div>
      </div>

      {alerta.datos && (
        <div className="tx-alerta">
          <Icono nombre="escudo-alerta" size={18} />
          <span>
            Esta compra generó la alerta <Link to={`/alertas/${alerta.datos.id}`}><strong>{alerta.datos.codigo}</strong></Link>
            {' '}· <Badge valor={alerta.datos.estado} />
          </span>
        </div>
      )}

      {/* ---------- Resumen ---------- */}
      <section className="panel alerta-hero" style={{ '--nivel': COLOR_NIVEL[t.nivelRiesgo] || 'var(--borde)' }}>
        {evaluada ? <MedidorRiesgo valor={t.scoreRiesgo} nivel={t.nivelRiesgo} /> : (
          <div className="medidor medidor-sin">
            <div className="medidor-centro"><strong>—</strong><small>sin evaluar</small></div>
          </div>
        )}

        <div className="hero-compra">
          <span className="hero-etiqueta">Monto de la compra</span>
          <strong className="hero-monto">{moneda(t.monto, t.moneda)}</strong>
          <span className="hero-comercio">
            <Icono nombre="comercio" size={15} /> {comercio?.nombre}
            <span className="muted"> · {etiqueta(comercio?.categoria)}</span>
          </span>
          <span className="hero-chips">
            <span className="chip-dato"><Icono nombre="flecha" size={13} /> {t.ciudad || '—'}</span>
            <span className="chip-dato"><Icono nombre="transaccion" size={13} /> {etiqueta(t.canal)}</span>
            {evaluada
              ? <span className="chip-dato"><Icono nombre="ia" size={13} /> {t.evaluadoPorIa ? `IA ${t.versionModelo || ''}` : 'Reglas de respaldo'}</span>
              : <span className="chip-dato"><Icono nombre="prohibido" size={13} /> No evaluada (tarjeta no activa)</span>}
            {t.tiempoEvaluacionMs != null && <span className="chip-dato"><Icono nombre="rayo" size={13} /> {t.tiempoEvaluacionMs} ms</span>}
          </span>
        </div>

        <div className="hero-cliente">
          <span className="hero-etiqueta">Titular</span>
          {cliente ? (
            <Link to={`/clientes/${cliente.id}`} className="hero-persona">
              <span className="ficha-avatar">{iniciales(cliente)}</span>
              <span>
                <strong>{cliente.nombres} {cliente.apellidos}</strong>
                <small>DNI {cliente.dni} · {cliente.ciudad}</small>
              </span>
            </Link>
          ) : <span className="muted">—</span>}
          <span className="hero-tarjeta">
            <span className="mono">{tarjeta?.numeroEnmascarado}</span>
            <span className="muted">{etiqueta(tarjeta?.tipo)}</span>
            <Badge valor={tarjeta?.estado} />
          </span>
        </div>
      </section>

      {/* ---------- Señales y mapa ---------- */}
      <div className="grid-2">
        <section className="panel">
          <div className="tx-panel-titulo">
            <div>
              <h2>Señales de riesgo</h2>
              <p className="panel-sub">Esta compra comparada con el comportamiento habitual del cliente</p>
            </div>
            {senales.length > 0 && (
              <span className={`tx-resumen ${atencion ? 'con-alerta' : ''}`}>
                {atencion ? `${atencion} de ${senales.length} fuera de lo normal` : 'Todo dentro de lo normal'}
              </span>
            )}
          </div>
          {variables.cargando ? <Cargando /> : senales.length ? (
            <div className="senales">
              {senales.map((s) => (
                <div key={s.titulo} className={`senal senal-${s.tono}`}>
                  <span className="senal-icono"><Icono nombre={s.icono} size={16} /></span>
                  <span className="senal-textos">
                    <small>{s.titulo}</small>
                    <strong>{s.valor}</strong>
                    <span>{s.detalle}</span>
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <Vacio icono="escudo-ok" titulo="Sin variables de evaluación">
              {evaluada ? 'No se guardaron las variables con que se evaluó esta compra.' : 'La compra no pasó por el motor de riesgo porque la tarjeta no estaba activa.'}
            </Vacio>
          )}
        </section>

        <section className="panel">
          <div className="tx-panel-titulo">
            <div>
              <h2>Ubicación</h2>
              <p className="panel-sub">Dónde ocurrió la compra frente a la zona habitual del cliente</p>
            </div>
            {distancia != null && p?.latitudHabitual != null && <span className="tx-resumen">{km(Number(distancia))}</span>}
          </div>
          <MiniMapa puntos={puntos} linea={linea} />
          <div className="mapa-leyenda">
            <span><i style={{ background: COLOR_MAPA.compra }} /> Compra</span>
            <span><i className="anillo" style={{ borderColor: COLOR_MAPA.comercio }} /> Comercio</span>
            <span><i className="anillo" style={{ borderColor: COLOR_MAPA.habitual }} /> Zona habitual{p?.ciudadHabitual ? ` (${p.ciudadHabitual})` : ''}</span>
          </div>
        </section>
      </div>

      {/* ---------- Factores de la alerta ---------- */}
      {factores.length > 0 && (
        <section className="panel tx-factores">
          <h2>Por qué se generó la alerta</h2>
          <p className="panel-sub">Factores que más influyeron en la probabilidad, de mayor a menor</p>
          <ol className="factores-lista">
            {factores.map((f, i) => {
              const imp = f.impacto || 0
              const tono = imp >= 0.3 ? 'rojo' : imp >= 0.15 ? 'naranja' : 'amarillo'
              return (
                <li key={f.id || f.factor || i}>
                  <span className={`factor-num factor-${tono}`}>{i + 1}</span>
                  <span className="factor-cuerpo">
                    <span className="factor-linea">
                      <span>{f.descripcion}</span>
                      <strong className={`factor-impacto factor-${tono}`}>+{imp.toFixed(2)}</strong>
                    </span>
                    <span className="factor-pista"><span className={`factor-${tono}`} style={{ width: `${(imp / maxImpacto) * 100}%` }} /></span>
                  </span>
                </li>
              )
            })}
          </ol>
        </section>
      )}

      {/* ---------- Datos ---------- */}
      <div className="tx-datos">
        <section className="panel">
          <h2><Icono nombre="comercio" size={16} /> Comercio</h2>
          <Detalles items={[
            ['Nombre', comercio?.nombre],
            ['Categoría', etiqueta(comercio?.categoria)],
            ['Ciudad', comercio?.ciudad],
            ['Nivel de riesgo', <Badge key="n" valor={comercio?.nivelRiesgo} />],
            ['Internacional', comercio?.internacional ? 'Sí' : 'No'],
          ]} />
        </section>
        <section className="panel">
          <h2><Icono nombre="ia" size={16} /> Evaluación</h2>
          <Detalles items={[
            ['Evaluado por', !evaluada ? 'No evaluada' : t.evaluadoPorIa ? 'Modelo de IA' : 'Reglas de respaldo'],
            ['Versión', t.versionModelo],
            ['Probabilidad', evaluada ? `${(t.scoreRiesgo * 100).toFixed(1)} %` : null],
            ['Nivel', t.nivelRiesgo && <Badge key="nv" valor={t.nivelRiesgo} />],
            ['Tiempo', t.tiempoEvaluacionMs != null ? `${t.tiempoEvaluacionMs} ms` : null],
          ]} />
        </section>
        <section className="panel">
          <h2><Icono nombre="actividad" size={16} /> Datos técnicos</h2>
          <Detalles items={[
            ['Código', <span key="c" className="mono">{t.codigo}</span>],
            ['IP', t.ip && <span key="ip" className="mono">{t.ip}</span>],
            ['Dispositivo', t.dispositivo],
            ['Coordenadas', t.latitud != null ? <span key="co" className="mono">{t.latitud.toFixed(4)}, {t.longitud.toFixed(4)}</span> : null],
            ['Moneda', t.moneda],
          ]} />
        </section>
      </div>
    </>
  )
}
