import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import api, { mensajeError } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import Icono from '../components/Icono'
import { Aviso, Campo, Encabezado, InputPrefijo, Modal, Paginacion, PieModal, SeccionForm, TablaCargando, Vacio } from '../components/UI'
import MapaDireccion from '../components/MapaDireccion'
import useApi from '../hooks/useApi'
import { PERMISOS } from '../menu'

export default function Clientes() {
  const navigate = useNavigate()
  const { tieneRol } = useAuth()
  const [sp, setSp] = useSearchParams()
  const q = sp.get('q') || ''
  const page = Number(sp.get('page') || 0)
  const [busqueda, setBusqueda] = useState(q)
  const [creando, setCreando] = useState(false)
  const { datos, cargando, error, recargar } = useApi('/api/clientes', { q, page, size: 20 })

  return (
    <>
      <Encabezado titulo="Clientes" descripcion="Titulares de tarjetas monitoreadas">
        {tieneRol(...PERMISOS.editarCatalogos) && <button className="btn btn-primario" onClick={() => setCreando(true)}>+ Nuevo cliente</button>}
      </Encabezado>

      <div className="filtros">
        <form className="buscador" onSubmit={(e) => { e.preventDefault(); setSp(busqueda ? { q: busqueda } : {}) }}>
          <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Nombre, apellido o DNI completo" aria-label="Buscar cliente" />
          <button className="btn btn-sec">Buscar</button>
        </form>
      </div>

      <Aviso>{error}</Aviso>
      {cargando && !datos && <TablaCargando columnas={5} />}
      {datos && (
        <section className="panel sin-padding">
          {datos.content.length === 0 ? <Vacio icono={q ? 'buscar' : 'cliente'} titulo={q ? `Sin resultados para «${q}»` : 'Aún no hay clientes'}
              accion={q && <button className="btn btn-sec btn-sm" onClick={() => { setBusqueda(''); setSp({}) }}>Limpiar búsqueda</button>}>
              {q ? 'Revisa el nombre o el DNI e inténtalo de nuevo.' : 'Registra el primer cliente con el botón «Nuevo cliente».'}
            </Vacio> : (
            <div className="tabla-scroll">
              <table className="tabla">
                <thead><tr><th>Cliente</th><th>DNI</th><th>Ciudad</th><th>Teléfono</th><th>Correo</th></tr></thead>
                <tbody>
                  {datos.content.map((c) => (
                    <tr key={c.id} className="fila-click" onClick={() => navigate(`/clientes/${c.id}`)}>
                      <td><strong>{c.nombres} {c.apellidos}</strong></td>
                      <td className="mono">{c.dni}</td>
                      <td>{c.ciudad}</td>
                      <td>{c.telefono || '—'}</td>
                      <td>{c.correo || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Paginacion pagina={datos.page} alCambiar={(p) => setSp({ ...(q && { q }), page: p })} />
        </section>
      )}

      {/* Se monta solo mientras está abierto: al cancelar se descarta lo que se había llenado */}
      {creando && <FormCliente abierto alCerrar={() => setCreando(false)} alGuardar={(c) => { setCreando(false); recargar(); navigate(`/clientes/${c.id}`) }} />}
    </>
  )
}

const VACIO = { nombres: '', apellidos: '', dni: '', telefono: '', correo: '', ciudad: 'Piura', direccion: '', latitud: null, longitud: null }
const soloDigitos = (v, max) => v.replace(/\D/g, '').slice(0, max)

/** Formulario para crear o editar un cliente (si recibe "cliente" lo edita). */
export function FormCliente({ abierto, alCerrar, alGuardar, cliente }) {
  const [f, setF] = useState(cliente || VACIO)
  const [error, setError] = useState(null)
  const [enviando, setEnviando] = useState(false)
  const [mapa, setMapa] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  // Si se escribe a mano la ciudad o la dirección, el punto del mapa ya no corresponde
  const setUbicacion = (k) => (e) => setF({ ...f, [k]: e.target.value, latitud: null, longitud: null })
  const conPunto = f.latitud != null && f.longitud != null

  const iniciales = `${f.nombres?.trim()?.[0] || ''}${f.apellidos?.trim()?.[0] || ''}`.toUpperCase()
  const nombreCompleto = `${f.nombres || ''} ${f.apellidos || ''}`.trim()
  const dniCompleto = f.dni.length === 8
  const telefonoIncompleto = f.telefono && f.telefono.length !== 9
  const correoValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.correo || '')
  const listo = f.nombres.trim() && f.apellidos.trim() && dniCompleto && f.ciudad.trim() && !telefonoIncompleto

  // Estado de cada bloque para la ficha de arriba
  const pasos = [
    { texto: 'DNI', ok: dniCompleto },
    { texto: correoValido ? 'Correo' : 'Teléfono', ok: correoValido || f.telefono?.length === 9, titulo: 'Un medio para validar compras sospechosas' },
    { texto: 'Ubicación', ok: conPunto, titulo: 'Punto marcado en el mapa (mejora el cálculo de distancia)' },
  ]

  async function enviar(e) {
    e.preventDefault()
    setError(null)
    setEnviando(true)
    try {
      const body = {
        ...f, nombres: f.nombres.trim(), apellidos: f.apellidos.trim(), ciudad: f.ciudad.trim(),
        correo: f.correo?.trim() || null, telefono: f.telefono || null, direccion: f.direccion?.trim() || null,
      }
      const { data } = cliente ? await api.put(`/api/clientes/${cliente.id}`, body) : await api.post('/api/clientes', body)
      setF(VACIO)
      alGuardar(data)
    } catch (err) {
      setError(mensajeError(err))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Modal
      titulo={cliente ? 'Editar cliente' : 'Nuevo cliente'}
      subtitulo={cliente ? 'Actualiza los datos del titular' : 'Registra al titular para luego asociarle sus tarjetas'}
      icono="cliente" abierto={abierto} alCerrar={alCerrar} ancho={680}
    >
      <form onSubmit={enviar} className="form-modal">
        <Aviso alCerrar={() => setError(null)}>{error}</Aviso>

        {/* Vista previa en vivo de cómo se verá el cliente */}
        <div className={`ficha-previa ${nombreCompleto ? 'con-datos' : ''}`}>
          <span className="ficha-avatar">{iniciales || <Icono nombre="cliente" size={20} />}</span>
          <span className="ficha-textos">
            <strong>{nombreCompleto || 'Nombre del cliente'}</strong>
            <small>
              <span className="mono">{f.dni ? `DNI ${f.dni}` : 'DNI —'}</span> · {f.ciudad || 'Ciudad'}
              {f.direccion && <> · {f.direccion}</>}
            </small>
          </span>
          <span className="ficha-pasos">
            {pasos.map((p) => (
              <span key={p.texto} className={`ficha-paso ${p.ok ? 'ok' : ''}`} title={p.titulo}>
                {p.ok ? <Icono nombre="check" size={13} /> : <i />} {p.texto}
              </span>
            ))}
          </span>
        </div>

        <SeccionForm titulo="Datos personales" icono="cliente" clase="form-grid-persona">
          <Campo etiqueta="Nombres" requerido>
            <input value={f.nombres} onChange={set('nombres')} placeholder="Ej. María Elena" autoComplete="off" autoFocus required />
          </Campo>
          <Campo etiqueta="Apellidos" requerido>
            <input value={f.apellidos} onChange={set('apellidos')} placeholder="Ej. Castillo Ramos" autoComplete="off" required />
          </Campo>
          <Campo etiqueta="DNI" requerido extra={`${f.dni.length}/8`} error={f.dni && !dniCompleto ? 'Faltan dígitos' : null}>
            <InputPrefijo icono="documento" value={f.dni} inputMode="numeric" placeholder="12345678" autoComplete="off"
              onChange={(e) => setF({ ...f, dni: soloDigitos(e.target.value, 8) })} pattern="\d{8}" title="8 dígitos" required />
          </Campo>
        </SeccionForm>

        <SeccionForm titulo="Contacto" icono="telefono">
          <Campo etiqueta="Teléfono" opcional error={telefonoIncompleto ? 'El celular debe tener 9 dígitos' : null}
            ayuda="Para llamar si una compra es sospechosa">
            <InputPrefijo prefijo="+51" value={f.telefono || ''} inputMode="tel" placeholder="987 654 321" autoComplete="off"
              onChange={(e) => setF({ ...f, telefono: soloDigitos(e.target.value, 9) })} />
          </Campo>
          <Campo etiqueta="Correo electrónico" opcional
            ayuda={correoValido ? 'Aquí llegarán los avisos de compras sospechosas' : 'Sin correo, las compras sospechosas solo se validan por teléfono'}>
            <InputPrefijo icono="correo" type="email" value={f.correo || ''} onChange={set('correo')} placeholder="cliente@correo.com" autoComplete="off" />
          </Campo>
        </SeccionForm>

        <SeccionForm titulo="Ubicación" icono="comercio">
          <Campo etiqueta="Ciudad" requerido ayuda="Zona habitual de compras del cliente">
            <input value={f.ciudad} onChange={setUbicacion('ciudad')} placeholder="Piura" required />
          </Campo>
          <Campo etiqueta="Dirección" opcional
            ayuda={conPunto
              ? <span className="punto-mapa"><Icono nombre="check" size={13} /> Marcada en el mapa
                  <button type="button" className="enlace-boton" onClick={() => setF({ ...f, latitud: null, longitud: null })}>Quitar</button></span>
              : 'Márcala en el mapa para medir mejor la distancia de cada compra'}>
            <div className="input-mapa">
              <input value={f.direccion || ''} onChange={setUbicacion('direccion')} placeholder="Clic para elegir en el mapa"
                onClick={() => setMapa(true)} />
              <button type="button" onClick={() => setMapa(true)} title="Elegir en el mapa" aria-label="Elegir en el mapa">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" />
                </svg>
              </button>
            </div>
          </Campo>
          {mapa && (
            <MapaDireccion direccion={f.direccion} ciudad={f.ciudad} punto={conPunto ? [f.latitud, f.longitud] : null}
              alElegir={({ direccion, ciudad, latitud, longitud }) =>
                setF((p) => ({ ...p, direccion: direccion || p.direccion, ciudad: ciudad || p.ciudad, latitud, longitud }))}
              alCerrar={() => setMapa(false)} />
          )}
        </SeccionForm>

        <PieModal alCancelar={alCerrar} enviando={enviando} deshabilitado={!listo} texto={cliente ? 'Guardar cambios' : 'Registrar cliente'} />
      </form>
    </Modal>
  )
}
