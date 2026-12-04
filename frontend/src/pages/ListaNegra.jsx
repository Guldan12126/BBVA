import { useState } from 'react'
import api, { mensajeError } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import Icono from '../components/Icono'
import { Aviso, Badge, Campo, Encabezado, Kpi, InputPrefijo, Modal, Opciones, PieModal, SeccionForm, TablaCargando, Vacio, useConfirmar } from '../components/UI'
import useApi from '../hooks/useApi'
import { PERMISOS } from '../menu'
import { ENUMS, etiqueta, fechaHora } from '../utils/formato'

const PLURAL = { TARJETA: 'Tarjetas', COMERCIO: 'Comercios', IP: 'Direcciones IP', DISPOSITIVO: 'Dispositivos' }
const diasPara = (f) => Math.ceil((new Date(f) - Date.now()) / 86400000)

/** Tarjetas, comercios, IPs o dispositivos bloqueados: si una compra coincide, el score sube a 0.99. */
export default function ListaNegra() {
  const { tieneRol } = useAuth()
  const { datos, cargando, error, recargar } = useApi('/api/lista-negra')
  // Para mostrar el nombre del comercio y la tarjeta (el backend guarda solo el id)
  const comercios = useApi('/api/comercios')
  const tarjetas = useApi('/api/tarjetas')
  const [agregando, setAgregando] = useState(false)
  const [errorAccion, setErrorAccion] = useState(null)
  const [tipo, setTipo] = useState('')
  const [q, setQ] = useState('')
  const [soloActivos, setSoloActivos] = useState(true)
  const puedeAgregar = tieneRol(...PERMISOS.agregarListaNegra)
  const puedeDesactivar = tieneRol(...PERMISOS.desactivarListaNegra)
  const puedeGestionar = tieneRol(...PERMISOS.gestionarListaNegra)
  const [confirmar, dialogo] = useConfirmar()

  async function ejecutar(peticion) {
    setErrorAccion(null)
    try {
      await peticion()
      recargar()
    } catch (e) {
      setErrorAccion(mensajeError(e))
    }
  }

  /** Texto legible del valor bloqueado: nombre del comercio, número enmascarado de la tarjeta o el texto tal cual. */
  function describir(l) {
    if (l.tipo === 'COMERCIO') {
      const c = (comercios.datos || []).find((x) => String(x.id) === l.valor)
      return c ? { titulo: c.nombre, sub: `${etiqueta(c.categoria)} · ${c.ciudad}` } : { titulo: `Comercio #${l.valor}`, sub: null }
    }
    if (l.tipo === 'TARJETA') {
      const t = (tarjetas.datos || []).find((x) => String(x.id) === l.valor)
      return t ? { titulo: t.numeroEnmascarado, sub: `${t.cliente?.nombres || ''} ${t.cliente?.apellidos || ''}`.trim(), mono: true }
        : { titulo: `Tarjeta #${l.valor}`, sub: null }
    }
    return { titulo: l.valor, sub: null, mono: true }
  }

  const lista = datos || []
  const activos = lista.filter((l) => l.activo)
  const porTipo = (t) => activos.filter((l) => l.tipo === t).length
  const porVencer = activos.filter((l) => l.fechaExpiracion && diasPara(l.fechaExpiracion) <= 7).length
  const filtro = q.trim().toLowerCase()
  const visibles = lista.filter((l) => {
    if (soloActivos && !l.activo) return false
    if (tipo && l.tipo !== tipo) return false
    if (!filtro) return true
    const d = describir(l)
    return `${l.valor} ${d.titulo} ${d.sub || ''} ${l.motivo || ''}`.toLowerCase().includes(filtro)
  })

  return (
    <>
      <Encabezado titulo="Lista negra" descripcion="Cualquier compra que coincida se marca con riesgo crítico">
        {puedeAgregar && <button className="btn btn-primario" onClick={() => setAgregando(true)}>+ Agregar</button>}
      </Encabezado>
      <Aviso>{error || errorAccion}</Aviso>

      {datos && (
        <div className="kpis">
          {TIPOS_LISTA.map((t) => (
            <button key={t.valor} type="button" className={`kpi-boton ${tipo === t.valor ? 'activo' : ''}`} onClick={() => setTipo(tipo === t.valor ? '' : t.valor)}>
              <Kpi icono={t.icono} titulo={PLURAL[t.valor]} valor={porTipo(t.valor)}
                tono={porTipo(t.valor) ? 'rojo' : undefined} detalle={t.descripcion} />
            </button>
          ))}
        </div>
      )}

      <div className="panel barra-filtros">
        <div className="barra-filtros-fila">
          <span className="input-prefijo filtro-buscar">
            <span className="input-prefijo-icono"><Icono nombre="buscar" size={16} /></span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por valor, comercio, cliente o motivo" aria-label="Buscar" />
          </span>
          <div className="chips-filtro" role="group" aria-label="Tipo">
            <button className={!tipo ? 'activo' : ''} onClick={() => setTipo('')}>Todos <span>{activos.length}</span></button>
            {TIPOS_LISTA.map((t) => (
              <button key={t.valor} className={tipo === t.valor ? 'activo' : ''} onClick={() => setTipo(tipo === t.valor ? '' : t.valor)}>
                <Icono nombre={t.icono} size={13} /> {t.texto} <span>{porTipo(t.valor)}</span>
              </button>
            ))}
          </div>
          <button className={`chip-toggle ${soloActivos ? 'activo' : ''}`} onClick={() => setSoloActivos(!soloActivos)}>
            {soloActivos && <Icono nombre="check" size={13} />} Solo activos
          </button>
          {porVencer > 0 && <span className="barra-filtros-total"><span className="chip-dato"><Icono nombre="reloj" size={12} /> {porVencer} vence(n) esta semana</span></span>}
        </div>
      </div>

      {cargando && !datos && <TablaCargando columnas={6} />}
      {datos && (
        <section className="panel sin-padding">
          {visibles.length === 0 ? (
            lista.length === 0
              ? <Vacio icono="escudo-ok" titulo="La lista negra está vacía"
                  accion={puedeAgregar && <button className="btn btn-primario btn-sm" onClick={() => setAgregando(true)}>+ Agregar el primero</button>}>
                  También puedes bloquear datos directamente desde el detalle de una alerta.
                </Vacio>
              : <Vacio icono="buscar" titulo="Sin resultados"
                  accion={<button className="btn btn-sec btn-sm" onClick={() => { setTipo(''); setQ(''); setSoloActivos(false) }}>Ver todo</button>}>
                  Ningún registro coincide con los filtros.
                </Vacio>
          ) : (
            <div className="tabla-scroll">
              <table className="tabla tabla-lista-negra">
                <thead><tr><th>Bloqueado</th><th>Motivo</th><th>Vigencia</th><th>Agregado</th>{puedeDesactivar && <th />}</tr></thead>
                <tbody>
                  {visibles.map((l) => {
                    const t = TIPOS_LISTA.find((x) => x.valor === l.tipo)
                    const d = describir(l)
                    const dias = l.fechaExpiracion ? diasPara(l.fechaExpiracion) : null
                    return (
                      <tr key={l.id} className={l.activo ? '' : 'fila-inactiva'}>
                        <td>
                          <span className="ln-item">
                            <span className={`ln-icono ${l.activo ? '' : 'inactivo'}`}><Icono nombre={t?.icono || 'prohibido'} size={16} /></span>
                            <span className="celda-doble">
                              <strong className={d.mono ? 'mono' : ''}>{d.titulo}</strong>
                              <small>{t?.texto}{d.sub ? ` · ${d.sub}` : ''}</small>
                            </span>
                          </span>
                        </td>
                        <td className="ln-motivo">{l.motivo || <span className="muted">Sin motivo</span>}</td>
                        <td>
                          {!l.activo ? <Badge valor="INACTIVO" />
                            : dias == null ? <span className="chip-dato chip-rojo">Permanente</span>
                              : <span className="celda-doble">
                                  <span className={dias <= 7 ? 'texto-alerta' : ''}>{dias <= 0 ? 'Vence hoy' : `Vence en ${dias} día${dias === 1 ? '' : 's'}`}</span>
                                  <small>{fechaHora(l.fechaExpiracion)}</small>
                                </span>}
                        </td>
                        <td>
                          <span className="celda-doble">
                            <span>{fechaHora(l.fechaCreacion)}</span>
                            {l.creadoPor && <small>por {l.creadoPor}</small>}
                          </span>
                        </td>
                        {puedeDesactivar && (
                          <td className="der nowrap">
                            {l.activo && <button className="btn btn-sec btn-sm" onClick={async () => (await confirmar({ titulo: '¿Desactivar este registro?', mensaje: `Las compras que coincidan con ${d.titulo} dejarán de marcarse como críticas.`, textoOk: 'Desactivar', tono: 'primario', icono: 'prohibido' })) && ejecutar(() => api.patch(`/api/lista-negra/${l.id}/desactivar`))}>Desactivar</button>}{' '}
                            {puedeGestionar && <button className="btn btn-peligro-sec btn-sm btn-icono" title="Eliminar" aria-label="Eliminar" onClick={async () => (await confirmar({ titulo: '¿Eliminar este registro?', mensaje: 'Se borrará de forma permanente de la lista negra. Si solo quieres dejar de aplicarlo, usa «Desactivar».', textoOk: 'Eliminar', icono: 'basura' })) && ejecutar(() => api.delete(`/api/lista-negra/${l.id}`))}><Icono nombre="basura" size={14} /></button>}
                          </td>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {dialogo}
      {agregando && <FormListaNegra alCerrar={() => setAgregando(false)} alGuardar={() => { setAgregando(false); recargar() }} />}
    </>
  )
}

const TIPOS_LISTA = [
  { valor: 'TARJETA', texto: 'Tarjeta', descripcion: 'Una tarjeta concreta', icono: 'tarjeta' },
  { valor: 'COMERCIO', texto: 'Comercio', descripcion: 'Todo el establecimiento', icono: 'comercio' },
  { valor: 'IP', texto: 'Dirección IP', descripcion: 'Compras en línea', icono: 'actividad' },
  { valor: 'DISPOSITIVO', texto: 'Dispositivo', descripcion: 'Celular o computadora', icono: 'telefono' },
]
export const VIGENCIAS = [
  { dias: '7', texto: '7 días' },
  { dias: '30', texto: '30 días' },
  { dias: '90', texto: '90 días' },
  { dias: '', texto: 'Permanente' },
]
const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/

/** Lista con buscador para elegir una tarjeta o un comercio. */
function SelectorBuscable({ items, valor, alCambiar, cargando, placeholder, vacio }) {
  const [q, setQ] = useState('')
  const filtro = q.trim().toLowerCase()
  const visibles = items.filter((i) => !filtro || i.buscar.includes(filtro)).slice(0, 50)
  return (
    <div className="selector-buscable">
      <InputPrefijo icono="buscar" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
      <ul role="listbox">
        {cargando && <li className="selector-vacio">Cargando…</li>}
        {!cargando && visibles.length === 0 && <li className="selector-vacio">{vacio}</li>}
        {visibles.map((i) => (
          <li key={i.id} role="option" aria-selected={String(i.id) === String(valor)}>
            <button type="button" className={String(i.id) === String(valor) ? 'sel' : ''} onClick={() => alCambiar(String(i.id))}>
              <span className="selector-titulo">{i.titulo}</span>
              <span className="selector-sub">{i.sub}</span>
              {String(i.id) === String(valor) && <Icono nombre="check" size={16} />}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function FormListaNegra({ alCerrar, alGuardar }) {
  const [f, setF] = useState({ tipo: 'TARJETA', valor: '', motivo: '', diasVigencia: '30' })
  const [error, setError] = useState(null)
  const [enviando, setEnviando] = useState(false)
  const tarjetas = useApi(f.tipo === 'TARJETA' ? '/api/tarjetas' : null)
  const comercios = useApi(f.tipo === 'COMERCIO' ? '/api/comercios' : null)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const itemsTarjetas = (tarjetas.datos || []).map((t) => {
    const cliente = `${t.cliente?.nombres || ''} ${t.cliente?.apellidos || ''}`.trim()
    return { id: t.id, titulo: t.numeroEnmascarado, sub: `${cliente} · ${etiqueta(t.tipo)} · ${etiqueta(t.estado)}`, buscar: `${t.numeroEnmascarado} ${cliente} ${t.cliente?.dni || ''}`.toLowerCase() }
  })
  const itemsComercios = (comercios.datos || []).map((c) => ({
    id: c.id, titulo: c.nombre, sub: `${etiqueta(c.categoria)} · ${c.ciudad}`, buscar: `${c.nombre} ${c.ciudad}`.toLowerCase(),
  }))

  const errorIp = f.tipo === 'IP' && f.valor && !IPV4.test(f.valor.trim()) ? 'Ingresa una IPv4 válida, ej. 190.12.45.8' : null
  const vigenciaPropia = !VIGENCIAS.some((v) => v.dias === f.diasVigencia)
  const vence = f.diasVigencia
    ? new Date(Date.now() + Number(f.diasVigencia) * 86400000).toLocaleDateString('es-PE', { day: 'numeric', month: 'long', year: 'numeric' })
    : null

  async function enviar(e) {
    e.preventDefault()
    if (!f.valor) {
      setError('Selecciona qué quieres bloquear')
      return
    }
    setError(null)
    setEnviando(true)
    try {
      await api.post('/api/lista-negra', {
        ...f, valor: f.valor.trim(), motivo: f.motivo || null, diasVigencia: f.diasVigencia ? Number(f.diasVigencia) : null,
      })
      alGuardar()
    } catch (err) {
      setError(mensajeError(err))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Modal
      titulo="Agregar a la lista negra"
      subtitulo="Bloquea una tarjeta, comercio, IP o dispositivo sospechoso"
      icono="prohibido" tono="rojo" abierto alCerrar={alCerrar} ancho={680}
    >
      <form onSubmit={enviar} className="form-modal">
        <Aviso alCerrar={() => setError(null)}>{error}</Aviso>

        <SeccionForm titulo="¿Qué quieres bloquear?" icono="prohibido" columnas={1}>
          <Opciones nombre="tipo" opciones={TIPOS_LISTA} valor={f.tipo} columnas={4}
            alCambiar={(v) => setF({ ...f, tipo: v, valor: '' })} />

          {/* Para tarjetas y comercios el backend guarda el ID; para IP y dispositivo, el texto */}
          {f.tipo === 'TARJETA' && (
            <div className="campo">
              <span className="campo-etiqueta">Tarjeta <span className="campo-requerido">*</span></span>
              <SelectorBuscable items={itemsTarjetas} valor={f.valor} alCambiar={(v) => setF({ ...f, valor: v })}
                cargando={tarjetas.cargando} placeholder="Buscar por últimos dígitos, cliente o DNI" vacio="No se encontraron tarjetas" />
            </div>
          )}
          {f.tipo === 'COMERCIO' && (
            <div className="campo">
              <span className="campo-etiqueta">Comercio <span className="campo-requerido">*</span></span>
              <SelectorBuscable items={itemsComercios} valor={f.valor} alCambiar={(v) => setF({ ...f, valor: v })}
                cargando={comercios.cargando} placeholder="Buscar por nombre o ciudad" vacio="No se encontraron comercios" />
            </div>
          )}
          {f.tipo === 'IP' && (
            <Campo etiqueta="Dirección IP" requerido error={errorIp}>
              <InputPrefijo icono="actividad" value={f.valor} onChange={set('valor')} placeholder="190.12.45.8" className="mono" autoFocus required />
            </Campo>
          )}
          {f.tipo === 'DISPOSITIVO' && (
            <Campo etiqueta="Identificador del dispositivo" requerido ayuda="El ID que aparece en el detalle de la transacción">
              <InputPrefijo icono="telefono" value={f.valor} onChange={set('valor')} placeholder="Ej. a3f9-77c1-…" className="mono" autoFocus required />
            </Campo>
          )}
        </SeccionForm>

        <SeccionForm titulo="Vigencia y motivo" icono="reloj" columnas={1}>
          <div className="campo">
            <span className="campo-etiqueta">Duración del bloqueo</span>
            <div className="chips">
              {VIGENCIAS.map((v) => (
                <button type="button" key={v.texto} className={`chip ${f.diasVigencia === v.dias ? 'sel' : ''}`}
                  onClick={() => setF({ ...f, diasVigencia: v.dias })}>
                  {v.texto}
                </button>
              ))}
              <span className={`chip chip-input ${vigenciaPropia ? 'sel' : ''}`}>
                <input type="number" min="1" placeholder="Otro" value={vigenciaPropia ? f.diasVigencia : ''}
                  onChange={(e) => setF({ ...f, diasVigencia: e.target.value })} aria-label="Días personalizados" />
                días
              </span>
            </div>
            <span className="campo-ayuda">{vence ? `Dejará de aplicarse el ${vence}.` : 'Seguirá activo hasta que alguien lo desactive.'}</span>
          </div>
          <Campo etiqueta="Motivo" opcional extra={`${f.motivo.length}/300`}>
            <textarea value={f.motivo} onChange={set('motivo')} rows={2} maxLength={300}
              placeholder="Ej. Fraude confirmado en la alerta ALR-2026-0012" />
          </Campo>
        </SeccionForm>

        <div className="nota nota-peligro">
          <Icono nombre="escudo-alerta" size={16} />
          <span>
            Toda compra que coincida se marcará con <strong>riesgo crítico (99%)</strong>.
          </span>
        </div>

        <PieModal alCancelar={alCerrar} enviando={enviando} texto="Agregar a la lista negra" icono="prohibido" tono="peligro"
          deshabilitado={!f.valor || !!errorIp} />
      </form>
    </Modal>
  )
}
