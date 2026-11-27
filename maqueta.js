/* Maqueta clicable — Plataforma de Control y Seguimiento CONALEP Querétaro
 * Sin servidor: los datos vienen de datos-pei.js (window.DATOS).
 * Reglas de cálculo según CONCEPTO_PROYECTO.md §3.2 y §4.5 (umbrales configurables en DATOS.config).
 */
'use strict';

const D = window.DATOS;
const HOY = new Date(D.meta.fecha_corte + 'T12:00:00');
const CFG = D.config;
const DIA = 86400000;

/* ---------- utilidades ---------- */
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fecha = (iso) => {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};
const toDate = (iso) => new Date(iso + 'T12:00:00');
const pct = (n) => (n === null || n === undefined || isNaN(n) ? '—' : `${Math.round(n)} %`);
const num = (n, u) => (u === '%' ? `${n.toFixed(1)} %` : n.toLocaleString('es-MX'));
const params = new URLSearchParams(location.search);

const SEM = {
  verde: { cls: 'success', txt: 'En tiempo', icon: 'fa-circle-check' },
  amarillo: { cls: 'warning', txt: 'En riesgo', icon: 'fa-triangle-exclamation' },
  rojo: { cls: 'danger', txt: 'Atrasado', icon: 'fa-circle-exclamation' },
  gris: { cls: 'secondary', txt: 'Sin iniciar', icon: 'fa-circle-minus' },
  azul: { cls: 'primary', txt: 'Sobrecumplido', icon: 'fa-star' },
};
/* Semáforo de EJECUCIÓN: insignia sólida, punto redondo y barra */
const dot = (s) => `<span class="sem-dot bg-${SEM[s].cls}" title="Ejecución: ${SEM[s].txt}"></span>`;
const badgeSem = (s, txt) => `<span class="badge text-bg-${SEM[s].cls}" title="Semáforo de ejecución"><i class="fa-solid fa-person-running me-1"></i>${txt || SEM[s].txt}</span>`;
/* Semáforo de RESULTADO: insignia con contorno, ícono de diana y cuadro */
const RES = {
  verde: { cls: 'success', txt: 'Cumple meta' }, azul: { cls: 'primary', txt: 'Supera meta' },
  amarillo: { cls: 'warning', txt: 'Cumple parcialmente' }, rojo: { cls: 'danger', txt: 'No cumple' }, gris: { cls: 'secondary', txt: 'Sin dato' },
};
const badgeRes = (s) => `<span class="badge badge-res border border-2 border-${RES[s].cls} text-${RES[s].cls === 'warning' ? 'warning-emphasis' : RES[s].cls}" title="Semáforo de resultado"><i class="fa-solid fa-bullseye me-1"></i>${RES[s].txt}</span>`;
const dotRes = (s) => `<span class="sem-cuadro bg-${RES[s].cls}" title="Resultado: ${RES[s].txt}"></span>`;

/* Origen de cada dato */
const FUENTES = {
  pei: { cls: 'fuente-pei', icon: 'fa-book', txt: 'PEI' },
  doc: { cls: 'fuente-doc', icon: 'fa-file-lines', txt: 'Documento real' },
  calc: { cls: 'fuente-calc', icon: 'fa-calculator', txt: 'Calculado' },
  ilus: { cls: 'fuente-ilus', icon: 'fa-flask', txt: 'Ilustrativo' },
};
const F = (tipo, detalle, largo) => `<span class="fuente ${FUENTES[tipo].cls}" title="${esc(largo || detalle || FUENTES[tipo].txt)}"><i class="fa-solid ${FUENTES[tipo].icon}"></i>${FUENTES[tipo].txt}${detalle ? ': ' + esc(detalle) : ''}</span>`;
const barra = (av, s) => `<div class="progress" role="progressbar" aria-valuenow="${av ?? 0}" aria-valuemin="0" aria-valuemax="100">
  <div class="progress-bar bg-${SEM[s].cls}" style="width:${Math.max(0, Math.min(100, av ?? 0))}%"></div></div>`;

/* ---------- filtros (persisten en la sesión del navegador) ---------- */
const filtros = (() => {
  let f = { unidad: '', responsable: '' };
  try { f = Object.assign(f, JSON.parse(sessionStorage.getItem('pcs_filtros') || '{}')); } catch (e) { /* sin almacenamiento */ }
  return f;
})();
function guardarFiltros() {
  try { sessionStorage.setItem('pcs_filtros', JSON.stringify(filtros)); } catch (e) { /* sin almacenamiento */ }
}
/* Cambios de la demostración: se guardan SOLO en este navegador (localStorage) */
const DEMO_KEY = 'pcs_demo_v1';
let cambiosDemo = {};
try { cambiosDemo = JSON.parse(localStorage.getItem(DEMO_KEY) || '{}'); } catch (e) { cambiosDemo = {}; }
function guardarCambio(id, cambio) {
  cambiosDemo[id] = Object.assign(cambiosDemo[id] || {}, cambio);
  try { localStorage.setItem(DEMO_KEY, JSON.stringify(cambiosDemo)); } catch (e) { /* sin almacenamiento: queda en memoria */ }
}
function aplicarCambios() {
  Object.entries(cambiosDemo).forEach(([id, c]) => {
    const n = buscar(id);
    if (!n) return;
    if (c.avance !== undefined) { n._orig = n._orig || { avance: n.avance, corte: n.corte }; n.avance = c.avance; n.corte = c.corte; }
    if (c.peso !== undefined) n.peso = c.peso;
    if (c.hist) n._histDemo = c.hist;
  });
}
function restablecerDemo() {
  try { localStorage.removeItem(DEMO_KEY); } catch (e) { /* nada */ }
  location.reload();
}
const pasaFiltro = (n) => (!filtros.unidad || n.unidad === filtros.unidad) && (!filtros.responsable || n.responsable === filtros.responsable);

/* ---------- motor de cálculo ---------- */
function esperado(n) {
  const ini = toDate(n.inicio), fin = toDate(n.fin);
  if (HOY <= ini) return 0;
  if (HOY >= fin) return 100;
  return ((HOY - ini) / (fin - ini)) * 100;
}
function semaforoEjecucion(avance, esp, n) {
  if (avance >= 100) return 'verde';
  if (n && n.fin && HOY > toDate(n.fin)) return 'rojo';
  if (n && n.inicio && HOY < toDate(n.inicio) && avance === 0) return 'gris';
  const desv = avance - esp;
  if (desv >= CFG.ejecucion.verde) return 'verde';
  if (desv >= CFG.ejecucion.amarillo) return 'amarillo';
  return 'rojo';
}
/* Calcula recursivamente; devuelve null si ningún elemento pasa el filtro. */
function calc(n, filtrar = true) {
  if (!n.hijos || n.hijos.length === 0) {
    if (filtrar && !pasaFiltro(n)) return null;
    const esp = esperado(n);
    const s = semaforoEjecucion(n.avance, esp, n);
    const viejo = n.corte && (HOY - toDate(n.corte)) / DIA > CFG.dias_dato_viejo;
    const r = { avance: n.avance, esperado: esp, sem: s, inicio: n.inicio, fin: n.fin, hojas: 1, atrasados: s === 'rojo' ? 1 : 0, manual: true, viejo };
    n._c = r;
    return r;
  }
  const rs = n.hijos.map((h) => [h, calc(h, filtrar)]).filter(([, r]) => r);
  if (!rs.length) { n._c = null; return null; }
  const W = rs.reduce((a, [h]) => a + (h.peso || 1), 0);
  const avance = rs.reduce((a, [h, r]) => a + (h.peso || 1) * r.avance, 0) / W;
  const esp = rs.reduce((a, [h, r]) => a + (h.peso || 1) * r.esperado, 0) / W;
  const inicio = rs.map(([, r]) => r.inicio).sort()[0];
  const fin = rs.map(([, r]) => r.fin).sort().slice(-1)[0];
  let s;
  if (avance >= 99.99) s = 'verde';
  else if (rs.every(([, r]) => r.sem === 'gris')) s = 'gris';
  else {
    const desv = avance - esp;
    s = desv >= CFG.ejecucion.verde ? 'verde' : desv >= CFG.ejecucion.amarillo ? 'amarillo' : 'rojo';
  }
  const r = {
    avance, esperado: esp, sem: s, inicio, fin,
    hojas: rs.reduce((a, [, r]) => a + r.hojas, 0),
    atrasados: rs.reduce((a, [, r]) => a + r.atrasados, 0),
    manual: false, viejo: false,
  };
  n._c = r;
  return r;
}
function hojas(n, out = []) {
  if (!n.hijos || !n.hijos.length) out.push(n);
  else n.hijos.forEach((h) => hojas(h, out));
  return out;
}
function buscar(id, nodos = [...D.ejes, ...D.programas]) {
  for (const n of nodos) {
    if (n.id === id) return n;
    const lista = [...(n.hijos || []), ...(n.proyectos || [])];
    const r = buscar(id, lista);
    if (r) return r;
  }
  return null;
}
function padreDe(id, nodos = [...D.ejes, ...D.programas], padre = null) {
  for (const n of nodos) {
    if (n.id === id) return padre;
    const r = padreDe(id, [...(n.hijos || []), ...(n.proyectos || [])], n);
    if (r !== undefined) return r;
  }
  return undefined;
}

/* Resultado: compara el último dato real contra la meta del año en curso */
function resultado(ind) {
  const anios = Object.keys(ind.historico).sort();
  const ultimo = anios[anios.length - 1];
  const valor = ind.historico[ultimo];
  const anioMeta = String(HOY.getFullYear());
  const meta = ind.metas[anioMeta];
  if (meta === undefined || valor === undefined) return { valor, meta, sem: 'gris', dev: null, ultimo, anioMeta };
  const ratio = ind.sentido === 'desc' ? meta / valor : valor / meta;
  const dev = (ratio - 1) * 100;
  let sem;
  if (dev > CFG.resultado.parcial) sem = 'azul';
  else if (dev >= -CFG.resultado.cumplido) sem = 'verde';
  else if (dev >= -CFG.resultado.parcial) sem = 'amarillo';
  else sem = 'rojo';
  const prev = ind.historico[anios[anios.length - 2]];
  const mejora = ind.sentido === 'desc' ? valor < prev : valor > prev;
  return { valor, meta, sem, dev, ultimo, anioMeta, tendencia: valor === prev ? 'igual' : mejora ? 'mejora' : 'empeora' };
}

/* Acuerdos */
function estadoAcuerdo(a) {
  if (a.estado === 'cumplido') return a.cumplimiento <= a.compromiso ? 'a_tiempo' : 'tarde';
  if (a.estado === 'cancelado') return 'cancelado';
  return HOY > toDate(a.compromiso) ? 'vencido' : 'abierto';
}
const EST_AC = {
  a_tiempo: ['success', 'Cumplido a tiempo'], tarde: ['info', 'Cumplido tarde'],
  vencido: ['danger', 'Vencido'], abierto: ['secondary', 'Abierto / en proceso'], cancelado: ['light', 'Cancelado'],
};
const acuerdosFiltrados = () => D.acuerdos.filter((a) => (!filtros.unidad || a.unidad === filtros.unidad) && (!filtros.responsable || a.responsable === filtros.responsable));

/* Atrasos (elementos rojos + acuerdos vencidos) */
function atrasos() {
  const out = [];
  const recorrer = (n, ruta) => {
    const lista = [...(n.hijos || []), ...(n.proyectos || [])];
    if (!lista.length) {
      if (!pasaFiltro(n)) return;
      const c = calc(n);
      if (c && c.sem === 'rojo') {
        const vencido = HOY > toDate(n.fin);
        out.push({
          tipo: n.tipo, clave: n.clave, nombre: n.nombre, responsable: n.responsable, unidad: n.unidad,
          compromiso: n.fin, dias: vencido ? Math.round((HOY - toDate(n.fin)) / DIA) : 0,
          avance: n.avance, esperado: c.esperado, ruta, id: n.id, causa: vencido ? 'Fecha vencida' : 'Avance por debajo de lo esperado',
        });
      }
      return;
    }
    lista.forEach((h) => recorrer(h, n.tipo === 'eje' || n.tipo === 'programa' ? n.clave : ruta));
  };
  [...D.ejes, ...D.programas].forEach((e) => recorrer(e, e.clave));
  acuerdosFiltrados().forEach((a) => {
    if (estadoAcuerdo(a) === 'vencido') {
      out.push({
        tipo: 'acuerdo', clave: a.id, nombre: a.descripcion, responsable: a.responsable, unidad: a.unidad, compromiso: a.compromiso,
        dias: Math.round((HOY - toDate(a.compromiso)) / DIA), avance: null, ruta: (D.reuniones.find((r) => r.id === a.reunion) || {}).nombre,
        causa: a.externo ? 'Dependencia externa' : 'Fecha vencida', externo: a.externo,
      });
    }
  });
  return out.sort((a, b) => b.dias - a.dias || (a.avance ?? 0) - (b.avance ?? 0));
}

/* ---------- encabezado, aviso y filtros ---------- */
function responsables() {
  const s = new Set();
  [...D.ejes, ...D.programas].forEach((e) => [...hojas(e), ...(e.proyectos || [])].forEach((h) => s.add(h.responsable)));
  D.acuerdos.forEach((a) => s.add(a.responsable));
  return [...s].sort();
}
function renderNav(activo) {
  const n = atrasos().length;
  const link = (href, id, icon, txt, extra = '') => `<li class="nav-item"><a class="nav-link ${activo === id ? 'active' : ''}" href="${href}"><i class="fa-solid ${icon} me-1"></i>${txt}${extra}</a></li>`;
  $('#nav').innerHTML = `
  <nav class="navbar navbar-expand-lg navbar-dark bg-conalep">
    <div class="container-fluid">
      <a class="navbar-brand d-flex align-items-center gap-2" href="index.html"><i class="fa-solid fa-gauge-high"></i>
        <span><strong>CONALEP Querétaro</strong> <span class="d-none d-md-inline fw-light">· Control y Seguimiento</span></span></a>
      <button class="navbar-toggler" type="button" data-bs-toggle="collapse" data-bs-target="#menu"><span class="navbar-toggler-icon"></span></button>
      <div class="collapse navbar-collapse" id="menu">
        <ul class="navbar-nav me-auto">
          ${link('index.html', 'tablero', 'fa-table-cells-large', 'Tablero')}
          ${link('indicadores.html', 'indicadores', 'fa-chart-line', 'Indicadores')}
          ${link('acuerdos.html', 'acuerdos', 'fa-handshake', 'Acuerdos')}
          ${link('atrasos.html', 'atrasos', 'fa-clock', 'Atrasos', n ? ` <span class="badge text-bg-danger">${n}</span>` : '')}
        </ul>
        <button class="btn btn-sm btn-light me-2" id="btnGuia"><i class="fa-solid fa-circle-info me-1"></i>Cómo leer</button>
        ${Object.keys(cambiosDemo).length ? '<button class="btn btn-sm btn-outline-light me-3" id="btnReset" title="Borra los avances y pesos que capturaste en este navegador"><i class="fa-solid fa-rotate-left me-1"></i>Restablecer demo</button>' : ''}
        <span class="navbar-text small"><i class="fa-regular fa-calendar me-1"></i>Corte simulado: ${fecha(D.meta.fecha_corte)}
          <span class="ms-3"><i class="fa-solid fa-user-shield me-1"></i>Administrador (demo)</span></span>
      </div>
    </div>
  </nav>
  <div class="alert alert-warning rounded-0 mb-0 py-1 small text-center">
    <i class="fa-solid fa-flask me-1"></i><strong>Maqueta para validación.</strong> ${esc(D.meta.aviso)} Cada dato lleva una etiqueta con su origen: ${F('pei')} ${F('doc')} ${F('calc')} ${F('ilus')}
  </div>`;
  $('#btnGuia').onclick = modalGuia;
  const r = $('#btnReset');
  if (r) r.onclick = restablecerDemo;
}
function modalGuia() {
  tamModal(false); $('#modalTitulo').textContent = '¿Cómo leer esta maqueta?';
  $('#modalCuerpo').innerHTML = `
    <h3 class="h6">1. Origen de cada dato</h3>
    <table class="table table-sm small align-middle">
      <tr><td>${F('pei')}</td><td>Tomado tal cual del <strong>Programa Estatal Institucional CONALEP-QRO. 2025-2027</strong> (mayo 2026). La etiqueta indica la página.</td></tr>
      <tr><td>${F('doc')}</td><td>Tomado de otro documento real: presentaciones de las Sesiones 1 y 2 de Planeación 2026 o formatos del procedimiento PO-01.</td></tr>
      <tr><td>${F('calc')}</td><td>Cifra derivada de datos reales mediante una regla (p. ej. la meta 2027 de matrícula a partir de +24.1 % sobre 3,548, o el color de un semáforo). Las reglas son propuestas y deben validarse.</td></tr>
      <tr><td>${F('ilus')}</td><td><strong>Inventado para la demostración</strong>: avances (incluidos los % de PTCI, PTAR y PASM), fechas, áreas responsables, historiales, ramas de programas y estados de acuerdos. Sirve solo para ver cómo funcionaría la plataforma.</td></tr>
    </table>
    <h3 class="h6">2. Dos semáforos distintos</h3>
    <table class="table table-sm small align-middle">
      <tr><td class="text-nowrap">${badgeRes('verde')} ${dotRes('verde')}</td><td><strong>Semáforo de RESULTADO</strong> (insignia con contorno, ícono de diana y cuadro). Solo en los objetivos estratégicos e indicadores. Responde: <em>¿el indicador va hacia su meta?</em> Compara el último dato real contra la meta del año: cumple (±5 %), supera (&gt;10 %), parcial (−5 a −10 %), no cumple (&lt;−10 %).</td></tr>
      <tr><td class="text-nowrap">${badgeSem('verde')} ${dot('verde')}<div style="width:90px" class="mt-1">${barra(60, 'verde')}</div></td><td><strong>Semáforo de EJECUCIÓN</strong> (insignia sólida, ícono de persona corriendo, punto redondo y barra de avance). En ejes, objetivos, estrategias, proyectos y programas. Responde: <em>¿se está haciendo lo comprometido a tiempo?</em> Compara el avance real contra el esperado a la fecha: en tiempo (hasta 5 pts abajo), en riesgo (5 a 15 pts abajo), atrasado (más de 15 pts abajo o fecha vencida).</td></tr>
    </table>
    <h3 class="h6">3. Íconos de avance</h3>
    <table class="table table-sm small align-middle">
      <tr><td><i class="fa-solid fa-hand text-secondary"></i></td><td>Avance <strong>capturado a mano</strong> por el gestor de la plataforma (con fecha de corte y justificación).</td></tr>
      <tr><td><i class="fa-solid fa-calculator text-primary"></i></td><td>Avance <strong>calculado automáticamente</strong>: promedio ponderado del avance de sus elementos hijos según su peso.</td></tr>
      <tr><td><i class="fa-solid fa-hourglass-end text-warning"></i></td><td>Dato con más de ${CFG.dias_dato_viejo} días sin actualizarse.</td></tr>
    </table>
    <h3 class="h6">4. Lo que puedes probar</h3>
    <p class="small mb-0">En el detalle de cada eje puedes <strong>capturar avances</strong> y <strong>cambiar el peso</strong> de objetivos, estrategias e incisos para ver cómo se recalcula todo hacia arriba. Esos cambios se guardan <strong>solo en este navegador</strong> (nadie más los ve) y se borran con el botón "Restablecer demo" de la barra superior.</p>`;
  bootstrap.Modal.getOrCreateInstance('#modal').show();
}
function renderFiltros(onChange) {
  const el = $('#filtros');
  if (!el) return;
  const opt = (v, t, sel) => `<option value="${esc(v)}" ${sel === v ? 'selected' : ''}>${esc(t)}</option>`;
  el.innerHTML = `
  <div class="d-flex flex-wrap gap-2 align-items-center">
    <span class="text-muted small"><i class="fa-solid fa-filter me-1"></i>Filtrar:</span>
    <select class="form-select form-select-sm w-auto" id="fUnidad">${opt('', 'Todas las unidades', filtros.unidad)}
      ${D.unidades.map((u) => opt(u.clave, `${u.clave} — ${u.nombre}`, filtros.unidad)).join('')}${opt('Planteles', 'Planteles (varios)', filtros.unidad)}${opt('Externo', 'Externos', filtros.unidad)}</select>
    <select class="form-select form-select-sm w-auto" id="fResp">${opt('', 'Todos los responsables', filtros.responsable)}
      ${responsables().map((r) => opt(r, r, filtros.responsable)).join('')}</select>
    ${filtros.unidad || filtros.responsable ? '<button class="btn btn-sm btn-outline-secondary" id="fLimpiar"><i class="fa-solid fa-xmark me-1"></i>Limpiar</button>' : ''}
  </div>`;
  const cambio = () => { filtros.unidad = $('#fUnidad').value; filtros.responsable = $('#fResp').value; guardarFiltros(); onChange(); renderFiltros(onChange); };
  $('#fUnidad').onchange = cambio;
  $('#fResp').onchange = cambio;
  const l = $('#fLimpiar');
  if (l) l.onclick = () => { filtros.unidad = ''; filtros.responsable = ''; guardarFiltros(); onChange(); renderFiltros(onChange); };
}
const leyenda = () => `<div class="card shadow-sm"><div class="card-body small">
  <div class="mb-2"><strong>Semáforo de RESULTADO</strong> (objetivos estratégicos e indicadores; insignia con contorno ${badgeRes('verde')} y cuadro): ${dotRes('verde')} cumple meta (±5 %) · ${dotRes('azul')} supera meta (&gt;10 %) · ${dotRes('amarillo')} parcial (−5 a −10 %) · ${dotRes('rojo')} no cumple (&lt;−10 %)</div>
  <div class="mb-2"><strong>Semáforo de EJECUCIÓN</strong> (ejes, objetivos, estrategias, proyectos y programas; insignia sólida ${badgeSem('verde')}, punto redondo y barra): ${dot('verde')} en tiempo · ${dot('amarillo')} 5 a 15 pts abajo de lo esperado · ${dot('rojo')} más de 15 pts abajo o vencido · ${dot('gris')} sin iniciar</div>
  <div class="mb-2"><strong>Íconos:</strong> <i class="fa-solid fa-hand text-secondary"></i> avance capturado a mano · <i class="fa-solid fa-calculator text-primary"></i> avance calculado de sus hijos (promedio ponderado) · <i class="fa-solid fa-hourglass-end text-warning"></i> dato con más de ${CFG.dias_dato_viejo} días</div>
  <div><strong>Origen del dato:</strong> ${F('pei')} Programa Estatal Institucional · ${F('doc')} otro documento o dato real · ${F('calc')} derivado por regla · ${F('ilus')} inventado para la demostración</div>
  </div></div>`;

/* ---------- página: TABLERO ---------- */
function paginaTablero() {
  renderNav('tablero');
  const pintar = () => {
    // Objetivos estratégicos
    $('#obs').innerHTML = D.objetivos_estrategicos.map((o) => {
      const ind = D.indicadores.find((i) => i.clave === o.indicador);
      const r = resultado(ind);
      const flecha = r.tendencia === 'mejora' ? 'fa-arrow-trend-up text-success' : r.tendencia === 'empeora' ? 'fa-arrow-trend-down text-danger' : 'fa-arrow-right text-secondary';
      return `<div class="col-md-4"><a class="card h-100 card-link shadow-sm border-${SEM[r.sem].cls} border-2" href="indicadores.html#${ind.clave}">
        <div class="card-body">
          <div class="d-flex justify-content-between align-items-start">
            <div><span class="badge bg-conalep me-1">${o.clave}</span><strong>${esc(o.titulo)}</strong></div>${badgeRes(r.sem)}
          </div>
          <div class="d-flex align-items-end gap-3 mt-2">
            <div class="display-6 fw-semibold">${num(r.valor, ind.unidad)}</div>
            <div class="small text-muted pb-2"><i class="fa-solid ${flecha} me-1"></i>dato ${r.ultimo}</div>
          </div>
          <div class="small">Meta ${r.anioMeta}: <strong>${num(r.meta, ind.unidad)}</strong> · Meta 2027: <strong>${num(o.meta_2027, ind.unidad)}</strong></div>
          <canvas class="spark mt-2" height="40" data-ind="${ind.clave}"></canvas>
          <div class="small text-muted mt-1 text-truncate" title="${esc(o.texto)}">${esc(o.texto)}</div>
          <div class="fuentes mt-2">${F('pei', 'valor, histórico y meta ' + r.anioMeta + ' (pp. 38 y 51)')}
            ${o.clave === 'OB1' ? F('pei', 'meta 2027 (p. 38)') : F('calc', 'meta 2027', o.clave === 'OB2' ? '3,548 + 24.1 % = 4,403 (el PEI da el porcentaje, p. 37)' : '18.5 % − 7.5 pts = 11.0 % (el PEI da la reducción, p. 37)')}
            ${F('calc', 'semáforo', 'Regla propuesta: último dato real contra la meta del año en curso')}</div>
        </div></a></div>`;
    }).join('');
    document.querySelectorAll('canvas.spark').forEach((c) => {
      const ind = D.indicadores.find((i) => i.clave === c.dataset.ind);
      const labels = [...Object.keys(ind.historico), ...Object.keys(ind.metas)];
      new Chart(c, {
        type: 'line',
        data: { labels, datasets: [
          { data: labels.map((a) => ind.historico[a] ?? null), borderColor: '#1F4E79', tension: 0.3, pointRadius: 2 },
          { data: labels.map((a) => (a === '2025' ? ind.historico[a] : ind.metas[a] ?? null)), borderColor: '#9AA5B1', borderDash: [4, 3], pointRadius: 2, spanGaps: true },
        ] },
        options: { plugins: { legend: { display: false }, tooltip: { enabled: true } }, scales: { x: { display: false }, y: { display: false } }, responsive: true, maintainAspectRatio: false, animation: false },
      });
    });

    // Ejes
    const tarjetaEje = (e) => {
      const c = calc(e);
      if (!c) return `<div class="card h-100"><div class="card-body text-muted">${esc(e.clave)} — sin elementos para este filtro</div></div>`;
      const nEst = e.hijos.reduce((a, o) => a + o.hijos.length, 0);
      const extra = e.numero === 2 ? `<div class="small mt-2"><i class="fa-solid fa-bullseye me-1 text-secondary"></i>Metas numéricas de objetivos: <span class="badge text-bg-light border">por definir</span> <span class="text-muted">(el PEI no las incluye)</span></div>`
        : e.numero === 4 ? `<div class="small mt-2"><i class="fa-solid fa-square-poll-vertical me-1 text-secondary"></i>Encuestas: ${D.encuestas.map((x) => `<span class="badge text-bg-light border" title="${esc(x.nombre)}">${x.clave}: sin dato</span>`).join(' ')} <span class="text-muted">(nombres: PEI p. 5; resultados por capturar)</span></div>` : '';
      return `<div class="card h-100 shadow-sm">
        <div class="card-header bg-white d-flex justify-content-between align-items-center">
          <a href="eje.html?id=${e.id}" class="fw-semibold text-decoration-none stretched-link-not">${esc(e.clave)}. ${esc(e.nombre)}</a>
          ${badgeSem(c.sem)}
        </div>
        <div class="card-body">
          <div class="d-flex align-items-center gap-3 mb-2">
            <div class="fs-3 fw-semibold">${pct(c.avance)}</div>
            <div class="flex-grow-1">${barra(c.avance, c.sem)}<div class="small text-muted mt-1">Esperado a la fecha: ${pct(c.esperado)}</div></div>
          </div>
          <ul class="list-unstyled small mb-2">
            ${e.hijos.map((o) => o._c ? `<li class="d-flex align-items-center gap-2 py-1 border-bottom">${dot(o._c.sem)}<span class="text-truncate flex-grow-1" title="${esc(o.nombre)}"><strong>${o.clave}</strong> ${esc(o.nombre)}</span><span class="text-nowrap">${pct(o._c.avance)}</span></li>` : '').join('')}
          </ul>
          <div class="d-flex flex-wrap gap-2 small">
            <span class="badge text-bg-light border">${e.hijos.length} objetivos</span>
            <span class="badge text-bg-light border">${nEst} estrategias</span>
            <span class="badge text-bg-light border">${e.proyectos.length} proyectos</span>
            ${c.atrasados ? `<span class="badge text-bg-danger">${c.atrasados} atrasados</span>` : ''}
          </div>
          ${extra}
          <div class="fuentes mt-2">${F('pei', 'eje, objetivos, estrategias (pp. 39-45) y proyectos (p. 46)')} ${F('ilus', '% de avance, esperado y atrasos')}</div>
        </div>
        <div class="card-footer bg-white text-end"><a href="eje.html?id=${e.id}" class="btn btn-sm btn-outline-primary">Ver detalle <i class="fa-solid fa-arrow-right ms-1"></i></a></div>
      </div>`;
    };
    $('#ejes').innerHTML = D.ejes.map((e) => `<div class="col-lg-6">${tarjetaEje(e)}</div>`).join('');

    // Programas
    $('#programas').innerHTML = D.programas.map((p) => {
      const c = calc(p, false);
      return `<div class="card mb-3 shadow-sm card-link" role="button" data-prog="${p.id}">
        <div class="card-body">
          <div class="d-flex justify-content-between"><strong>${p.clave}</strong>${dot(c.sem)}</div>
          <div class="small text-muted mb-2">${esc(p.nombre)}</div>
          <div class="d-flex align-items-center gap-2"><span class="fs-4 fw-semibold">${pct(c.avance)}</span><div class="flex-grow-1">${barra(c.avance, c.sem)}</div></div>
          <div class="small text-muted mt-1">${p.hijos.length} ramas · ${c.atrasados ? `<span class="text-danger">${c.atrasados} atrasadas</span>` : 'sin atrasos'}</div>
          <div class="fuentes mt-2">${F('ilus', '% y ramas')}</div>
        </div></div>`;
    }).join('') + `<div class="card shadow-sm card-link" role="button" id="cardRiesgos"><div class="card-body">
        <strong>Riesgos institucionales</strong><div class="small text-muted">10 riesgos del PEI · ${D.riesgos.filter((r) => r.cuadrante === 'I').length} en cuadrante I (atención inmediata)</div>
        <div class="fuentes mt-2">${F('pei', 'Tabla 5, p. 48')}</div></div></div>`;
    document.querySelectorAll('[data-prog]').forEach((el) => (el.onclick = () => modalPrograma(el.dataset.prog)));
    $('#cardRiesgos').onclick = modalRiesgos;

    // Acuerdos
    const ac = acuerdosFiltrados();
    const cuenta = (k) => ac.filter((a) => estadoAcuerdo(a) === k).length;
    const cumplidos = cuenta('a_tiempo') + cuenta('tarde');
    $('#acuerdos').innerHTML = `
      <div class="d-flex flex-wrap align-items-center gap-4">
        <div><i class="fa-solid fa-handshake fa-lg text-conalep me-2"></i><strong>Acuerdos</strong> <span class="text-muted small">(${ac.length} registrados)</span></div>
        <div><span class="fs-5 fw-semibold">${cuenta('abierto')}</span> <span class="small text-muted">abiertos</span></div>
        <div><span class="fs-5 fw-semibold text-danger">${cuenta('vencido')}</span> <span class="small text-muted">vencidos</span></div>
        <div><span class="fs-5 fw-semibold text-success">${cuenta('a_tiempo')}</span> <span class="small text-muted">cumplidos a tiempo</span></div>
        <div><span class="fs-5 fw-semibold text-info">${cuenta('tarde')}</span> <span class="small text-muted">cumplidos tarde</span></div>
        <div><span class="fs-5 fw-semibold">${cumplidos ? Math.round((cuenta('a_tiempo') / cumplidos) * 100) : 0} %</span> <span class="small text-muted">cumplimiento en tiempo</span></div>
        <a href="acuerdos.html" class="btn btn-sm btn-outline-primary ms-auto">Ver acuerdos <i class="fa-solid fa-arrow-right ms-1"></i></a>
      </div>
      <div class="fuentes mt-2">${F('doc', 'A1–A8: texto, responsable y fecha', 'Acuerdos de las Sesiones 1 y 2 de Planeación 2026 (presentaciones)')} ${F('ilus', 'estados de todos los acuerdos y la reunión de noviembre (A9–A13)')} ${F('calc', 'contadores y % en tiempo')}</div>`;

    // Top atrasos
    const at = atrasos();
    $('#topAtrasos').innerHTML = at.length ? at.slice(0, 5).map((a) => `<li class="list-group-item small">
        <div class="d-flex justify-content-between"><span class="fw-semibold">${esc(a.responsable)}</span><span class="text-danger text-nowrap">${a.dias ? a.dias + ' días' : 'bajo lo esperado'}</span></div>
        <div class="text-truncate" title="${esc(a.nombre)}">${a.tipo === 'acuerdo' ? '<i class="fa-solid fa-handshake me-1 text-secondary"></i>' : ''}${esc(a.clave)} ${esc(a.nombre)}</div></li>`).join('')
      + `<li class="list-group-item d-flex justify-content-between align-items-center">${F('ilus', 'derivado de avances y estados ilustrativos')}<a href="atrasos.html" class="small">Ver los ${at.length} <i class="fa-solid fa-arrow-right ms-1"></i></a></li>`
      : '<li class="list-group-item small text-muted">Sin atrasos para este filtro.</li>';
  };
  renderFiltros(() => { renderNav('tablero'); pintar(); });
  $('#leyenda').innerHTML = leyenda();
  window._repintarTablero = () => { renderNav('tablero'); pintar(); };
  pintar();
}

const tamModal = (xl) => { const d = document.querySelector('#modal .modal-dialog'); if (d) d.classList.toggle('modal-xl', xl); };
let programaAbierto = null;
let ramaEditando = null;
function modalPrograma(id) {
  programaAbierto = id;
  const p = D.programas.find((x) => x.id === id);
  const c = calc(p, false);
  const W = p.hijos.reduce((a, h) => a + (h.peso || 0), 0);
  const nombreRama = (h) => {
    const m = h.nombre.match(/^(.*)Riesgo (\d+)$/);
    if (!m) return esc(h.nombre);
    const r = D.riesgos.find((x) => x.numero === Number(m[2]));
    return `${esc(m[1])}<a href="#" class="link-riesgo" data-riesgo="${r.numero}" data-bs-toggle="tooltip" data-bs-title="${esc('Riesgo ' + r.numero + ': ' + r.descripcion)}">Riesgo ${r.numero} <i class="fa-solid fa-circle-info small"></i></a>`;
  };
  const filaEdicion = (h) => `<tr class="table-light"><td colspan="6">
      <div class="row g-2 align-items-end small">
        <div class="col-6 col-md-2"><label class="form-label mb-0">Avance (%)</label><input type="number" min="0" max="100" class="form-control form-control-sm" id="rAv" value="${h.avance}"><div class="invalid-feedback">0 a 100</div></div>
        <div class="col-6 col-md-2"><label class="form-label mb-0">Peso</label><input type="number" min="0" step="0.5" class="form-control form-control-sm" id="rPeso" value="${h.peso}"><div class="invalid-feedback">≥ 0</div></div>
        <div class="col-6 col-md-2"><label class="form-label mb-0">Fecha de corte</label><input type="date" class="form-control form-control-sm" id="rCorte" value="${D.meta.fecha_corte}"></div>
        <div class="col-12 col-md-4"><label class="form-label mb-0">Justificación (obligatoria si cambia el avance)</label><input class="form-control form-control-sm" id="rJust"><div class="invalid-feedback">Escribe la justificación del cambio de avance.</div></div>
        <div class="col-12 col-md-2 d-flex gap-1"><button class="btn btn-sm btn-primary flex-fill" id="rGuardar">Guardar</button><button class="btn btn-sm btn-outline-secondary" id="rCancelar">Cancelar</button></div>
        <div class="col-12 text-muted"><i class="fa-solid fa-circle-info me-1"></i>Se guarda solo en este navegador. El % del programa se recalcula al guardar.</div>
      </div></td></tr>`;
  tamModal(true); $('#modalTitulo').textContent = `${p.clave} — ${p.nombre}`;
  $('#modalCuerpo').innerHTML = `
    <p class="mb-2">Avance ponderado: <strong>${pct(c.avance)}</strong> (esperado a la fecha ${pct(c.esperado)}) ${badgeSem(c.sem)}</p>
    <p class="small text-muted mb-1">El % del programa es el promedio ponderado de sus ramas. Los pesos los define el gestor de la plataforma; aquí puedes capturar el avance y cambiar el peso de cada rama para probarlo.</p>
    <div class="fuentes mb-2">${F('ilus', 'ramas, pesos, avances y fechas')} ${F('calc', '% del programa = promedio ponderado')}${p.id === 'PTAR' ? ' ' + F('pei', 'riesgos referidos: Tabla 5, p. 48') : ''}</div>
    <div class="table-responsive"><table class="table table-sm align-middle mb-0"><thead><tr><th>Rama</th><th>Peso</th><th style="width:28%">Avance</th><th>Fin</th><th></th><th></th></tr></thead><tbody>
    ${p.hijos.map((h) => {
      const ed = cambiosDemo[h.id];
      const marca = ed ? ` <span class="badge text-bg-info" title="${esc([ed.avance !== undefined ? 'avance capturado' : '', ed.peso !== undefined ? 'peso cambiado' : ''].filter(Boolean).join(' y '))} por ti en esta demostración">tu cambio</span>` : '';
      return `<tr><td>${nombreRama(h)}${marca}</td>
        <td class="text-nowrap">${h.peso} <span class="small text-muted">(${W ? ((h.peso / W) * 100).toFixed(0) : 0} %)</span></td>
        <td>${barra(h.avance, h._c.sem)}<span class="small">${pct(h.avance)}</span> <span class="small text-muted">esp. ${pct(h._c.esperado)}</span></td>
        <td class="small text-nowrap">${fecha(h.fin)}</td><td>${dot(h._c.sem)}</td>
        <td><button class="btn btn-sm btn-outline-primary text-nowrap" data-editar="${h.id}"><i class="fa-solid fa-pen me-1"></i>Capturar / peso</button></td></tr>
        ${ramaEditando === h.id ? filaEdicion(h) : ''}`;
    }).join('')}
    </tbody></table></div>`;
  document.querySelectorAll('#modalCuerpo [data-bs-toggle="tooltip"]').forEach((el) => bootstrap.Tooltip.getOrCreateInstance(el));
  document.querySelectorAll('#modalCuerpo .link-riesgo').forEach((a) => (a.onclick = (ev) => { ev.preventDefault(); bootstrap.Tooltip.getOrCreateInstance(a).hide(); modalRiesgo(Number(a.dataset.riesgo)); }));
  document.querySelectorAll('#modalCuerpo [data-editar]').forEach((b) => (b.onclick = () => { ramaEditando = ramaEditando === b.dataset.editar ? null : b.dataset.editar; modalPrograma(id); }));
  const g = $('#rGuardar');
  if (g) {
    $('#rCancelar').onclick = () => { ramaEditando = null; modalPrograma(id); };
    g.onclick = () => {
      const h = p.hijos.find((x) => x.id === ramaEditando);
      const av = Number($('#rAv').value), peso = Number($('#rPeso').value), just = $('#rJust').value.trim();
      let ok = true;
      if (isNaN(av) || av < 0 || av > 100) { $('#rAv').classList.add('is-invalid'); ok = false; }
      if (isNaN(peso) || peso < 0) { $('#rPeso').classList.add('is-invalid'); ok = false; }
      if (av !== h.avance && !just) { $('#rJust').classList.add('is-invalid'); ok = false; }
      if (!ok) return;
      const cambio = {};
      if (peso !== h.peso) { h.peso = peso; cambio.peso = peso; }
      if (av !== h.avance) {
        h._orig = h._orig || { avance: h.avance, corte: h.corte };
        const entrada = { valor: av, corte: $('#rCorte').value, autor: 'Gestor de la plataforma (demostración)', just, demo: true };
        h._histDemo = (h._histDemo || []).concat([entrada]);
        h.avance = av; h.corte = $('#rCorte').value;
        Object.assign(cambio, { avance: av, corte: h.corte, hist: h._histDemo });
      }
      if (Object.keys(cambio).length) guardarCambio(h.id, cambio);
      ramaEditando = null;
      if (window._repintarTablero) window._repintarTablero();
      modalPrograma(id);
    };
  }
  bootstrap.Modal.getOrCreateInstance('#modal').show();
}
/* Detalle de un riesgo: reemplaza temporalmente la ventana del programa y permite volver */
function modalRiesgo(num) {
  const r = D.riesgos.find((x) => x.numero === num);
  const color = { I: 'danger', II: 'warning', III: 'success', IV: 'info' };
  const nombreQ = { I: 'I — atención inmediata', II: 'II', III: 'III', IV: 'IV' };
  const rama = (D.programas.find((x) => x.id === 'PTAR') || { hijos: [] }).hijos.find((h) => new RegExp('Riesgo ' + num + '$').test(h.nombre));
  tamModal(false); $('#modalTitulo').textContent = `Riesgo institucional ${r.numero}`;
  $('#modalCuerpo').innerHTML = `
    <p class="fs-6">${esc(r.descripcion)}</p>
    <dl class="row small mb-2">
      <dt class="col-5">Grado de impacto</dt><dd class="col-7">${r.impacto} de 10</dd>
      <dt class="col-5">Probabilidad de ocurrencia</dt><dd class="col-7">${r.probabilidad} de 10</dd>
      <dt class="col-5">Cuadrante</dt><dd class="col-7"><span class="badge text-bg-${color[r.cuadrante]}">${nombreQ[r.cuadrante]}</span></dd>
      ${rama ? `<dt class="col-5">Acciones en el PTAR</dt><dd class="col-7">${pct(rama.avance)} de avance ${F('ilus')}</dd>` : ''}
    </dl>
    <div class="fuentes mb-3">${F('pei', 'descripción, impacto y probabilidad: Tabla 5, p. 48')} ${F('calc', 'cuadrante')}</div>
    ${programaAbierto ? `<button class="btn btn-sm btn-outline-primary" id="btnVolverProg"><i class="fa-solid fa-arrow-left me-1"></i>Volver al ${esc(programaAbierto)}</button>` : ''}`;
  const v = $('#btnVolverProg');
  if (v) v.onclick = () => modalPrograma(programaAbierto);
  bootstrap.Modal.getOrCreateInstance('#modal').show();
}
function modalRiesgos() {
  programaAbierto = null;
  tamModal(false); $('#modalTitulo').textContent = 'Riesgos institucionales 2025 (PEI, Tabla 5)';
  const color = { I: 'danger', II: 'warning', III: 'success', IV: 'info' };
  const celdas = [];
  for (let p = 10; p >= 1; p--) for (let i = 1; i <= 10; i++) {
    const rs = D.riesgos.filter((r) => r.impacto === i && r.probabilidad === p);
    const q = i > 5 && p > 5 ? 'I' : i <= 5 && p > 5 ? 'II' : i <= 5 ? 'III' : 'IV';
    celdas.push(`<div class="mapa-celda bg-${color[q]}-subtle">${rs.map((r) => `<span class="badge rounded-pill text-bg-dark" title="${esc(r.descripcion)}">${r.numero}</span>`).join('')}</div>`);
  }
  $('#modalCuerpo').innerHTML = `<div class="row g-3">
    <div class="col-md-5"><div class="small text-center mb-1">Probabilidad ↑ · Impacto →</div><div class="mapa-riesgos">${celdas.join('')}</div>
      <div class="small text-muted mt-2">Cuadrante I (rojo): atención inmediata. Cada riesgo se ligará a sus acciones en el PTAR.</div>
      <div class="fuentes mt-2">${F('pei', 'riesgos, impacto y probabilidad: Tabla 5, p. 48')} ${F('calc', 'cuadrante', 'Asignado por regla: impacto y probabilidad mayores a 5 = cuadrante I, etc., consistente con la gráfica del PEI')}</div></div>
    <div class="col-md-7"><table class="table table-sm small"><thead><tr><th>#</th><th>Riesgo</th><th>Imp.</th><th>Prob.</th><th>Cuad.</th></tr></thead><tbody>
      ${D.riesgos.map((r) => `<tr><td>${r.numero}</td><td>${esc(r.descripcion)}</td><td>${r.impacto}</td><td>${r.probabilidad}</td><td><span class="badge text-bg-${color[r.cuadrante]}">${r.cuadrante}</span></td></tr>`).join('')}
    </tbody></table></div></div>`;
  bootstrap.Modal.getOrCreateInstance('#modal').show();
}

/* ---------- página: DETALLE DE EJE ---------- */
function paginaEje() {
  renderNav('tablero');
  const eje = D.ejes.find((e) => e.id === params.get('id')) || D.ejes[0];
  let seleccionado = null;
  const abiertos = new Set(eje.hijos.map((o) => o.id));
  document.title = `${eje.clave} — Maqueta CONALEP`;

  const fila = (n, nivel) => {
    const c = n._c;
    if (!c) return '';
    const tieneHijos = n.hijos && n.hijos.length;
    const abierto = abiertos.has(n.id);
    const toggle = tieneHijos ? `<button class="btn btn-sm btn-link p-0 me-1 toggle" data-id="${n.id}"><i class="fa-solid ${abierto ? 'fa-caret-down' : 'fa-caret-right'}"></i></button>` : '<span class="toggle-ph"></span>';
    const iconos = `${c.manual ? '<i class="fa-solid fa-hand text-secondary ms-1" title="Avance capturado a mano"></i>' : '<i class="fa-solid fa-calculator text-primary ms-1" title="Avance calculado de sus hijos"></i>'}${c.viejo ? '<i class="fa-solid fa-hourglass-end text-warning ms-1" title="Dato con más de 30 días"></i>' : ''}`;
    let html = `<tr class="arbol-fila ${seleccionado === n.id ? 'table-active' : ''}" data-sel="${n.id}">
      <td style="padding-left:${0.5 + nivel * 1.4}rem">${toggle}<span class="badge text-bg-light border me-1">${esc(n.clave)}</span><span class="${nivel === 0 ? 'fw-semibold' : ''}">${esc(n.nombre)}</span>${iconos}</td>
      <td class="small text-nowrap d-none d-md-table-cell">${esc(n.responsable || '')}</td>
      <td class="small text-nowrap d-none d-md-table-cell">${fecha(c.fin)}</td>
      <td style="min-width:140px">${barra(c.avance, c.sem)}<div class="small d-flex justify-content-between"><span>${pct(c.avance)}</span><span class="text-muted">esp. ${pct(c.esperado)}</span></div></td>
      <td>${dot(c.sem)}</td></tr>`;
    if (tieneHijos && abierto) html += n.hijos.map((h) => fila(h, nivel + 1)).join('');
    return html;
  };

  const pintar = () => {
    const c = calc(eje);
    eje.proyectos.forEach((p) => calc(p));
    $('#ejeTitulo').innerHTML = `<div class="d-flex flex-wrap align-items-center gap-3">
      <a href="index.html" class="btn btn-sm btn-outline-secondary"><i class="fa-solid fa-arrow-left"></i></a>
      <h1 class="h4 mb-0">${esc(eje.clave)}. ${esc(eje.nombre)}</h1>
      ${c ? badgeSem(c.sem) : ''}<span class="fs-4 fw-semibold ms-auto">${c ? pct(c.avance) : '—'}</span></div>
      ${c ? `<div class="mt-2">${barra(c.avance, c.sem)}<div class="small text-muted mt-1">Esperado a la fecha: ${pct(c.esperado)} · ${c.hojas} elementos medidos · ${c.atrasados} atrasados</div></div>` : '<div class="text-muted mt-2">Sin elementos para el filtro seleccionado.</div>'}
      <div class="fuentes mt-2">${F('pei', 'nombres y textos de objetivos, estrategias e incisos (pp. 39-45) y proyectos (p. 46)')} ${F('ilus', 'áreas responsables, fechas, avances e historiales')} ${F('calc', 'avance de objetivos y del eje = promedio ponderado de sus hijos')}</div>`;
    $('#arbol').innerHTML = c ? eje.hijos.map((o) => fila(o, 0)).join('') : '';
    $('#proyectos').innerHTML = eje.proyectos.filter((p) => p._c).map((p) => `<tr class="arbol-fila ${seleccionado === p.id ? 'table-active' : ''}" data-sel="${p.id}">
      <td><span class="badge text-bg-light border me-1">${esc(p.clave)}</span>${esc(p.nombre)}<i class="fa-solid fa-hand text-secondary ms-1"></i></td>
      <td class="small">${esc(p.unidad)}</td><td class="small">${fecha(p.fin)}</td>
      <td style="min-width:140px">${barra(p.avance, p._c.sem)}<span class="small">${pct(p.avance)}</span></td><td>${dot(p._c.sem)}</td></tr>`).join('')
      || '<tr><td colspan="5" class="text-muted small">Sin proyectos para el filtro seleccionado.</td></tr>';
    document.querySelectorAll('.toggle').forEach((b) => (b.onclick = (ev) => { ev.stopPropagation(); abiertos.has(b.dataset.id) ? abiertos.delete(b.dataset.id) : abiertos.add(b.dataset.id); pintar(); }));
    document.querySelectorAll('[data-sel]').forEach((tr) => (tr.onclick = () => { seleccionado = tr.dataset.sel; pintar(); detalle(); }));
  };

  const historial = (n) => {
    if (!n._hist) {
      const base = n._orig || { avance: n.avance, corte: n.corte };
      const pasos = [Math.max(0, base.avance - 30), Math.max(0, base.avance - 15), base.avance];
      const cortes = ['2026-06-30', '2026-08-31', base.corte];
      n._hist = pasos.map((v, i) => ({ valor: v, corte: cortes[i], autor: 'Equipo de Planeación', just: i === 2 ? 'Actualización con base en el reporte del responsable.' : 'Avance reportado en reunión de seguimiento.' }));
      if (n._histDemo) n._hist.push(...n._histDemo);
    }
    return n._hist;
  };

  const detalle = () => {
    const n = buscar(seleccionado);
    if (!n) { $('#detalle').innerHTML = '<p class="text-muted small mb-0">Selecciona un elemento del árbol para ver su detalle.</p>'; return; }
    const c = n._c;
    const esHoja = !n.hijos || !n.hijos.length;
    $('#detalle').innerHTML = `
      <div class="d-flex justify-content-between align-items-start"><span class="badge bg-conalep">${esc(n.tipo)} ${esc(n.clave)}</span>${c ? badgeSem(c.sem) : ''}</div>
      <h2 class="h6 mt-2">${esc(n.nombre)}</h2>
      ${n.descripcion ? `<p class="small">${esc(n.descripcion)}</p>` : ''}
      <dl class="row small mb-2">
        <dt class="col-5">Texto</dt><dd class="col-7">${n.tipo === 'proyecto' ? F('pei', 'Tabla 3, p. 46') : F('pei', 'pp. 39-45')}</dd>
        <dt class="col-5">Responsable</dt><dd class="col-7">${esc(n.responsable || '—')} ${F('ilus')}</dd>
        <dt class="col-5">Unidad</dt><dd class="col-7">${esc(n.unidad || '—')} ${F('ilus')}</dd>
        <dt class="col-5">Modo de avance</dt><dd class="col-7">${esHoja ? '<i class="fa-solid fa-hand text-secondary me-1"></i>Manual' : '<i class="fa-solid fa-calculator text-primary me-1"></i>Calculado (promedio ponderado de ' + n.hijos.length + ' hijos)'}</dd>
        <dt class="col-5">Peso</dt><dd class="col-7">${pesoHtml(n)}</dd>
        <dt class="col-5">Inicio / fin</dt><dd class="col-7">${fecha(c && c.inicio)} → ${fecha(c && c.fin)} ${F('ilus')}</dd>
        <dt class="col-5">Avance real</dt><dd class="col-7"><strong>${pct(c && c.avance)}</strong> ${esHoja ? (cambiosDemo[n.id] && cambiosDemo[n.id].avance !== undefined ? F('ilus', 'capturado por ti en esta demostración') : F('ilus')) : F('calc', 'de sus hijos')}</dd>
        <dt class="col-5">Esperado a la fecha</dt><dd class="col-7">${pct(c && c.esperado)} ${F('calc', 'lineal entre inicio y fin')}</dd>
      </dl>
      <div class="input-group input-group-sm mb-3">
        <span class="input-group-text">Cambiar peso</span>
        <input type="number" min="0" step="0.5" class="form-control" id="inpPeso" value="${n.peso}">
        <button class="btn btn-outline-primary" id="btnPeso">Aplicar</button>
      </div>
      ${n.meta ? `<div class="alert alert-light border small py-2"><i class="fa-solid fa-bullseye me-1"></i>${esc(n.meta.nota)}</div>` : ''}
      ${esHoja ? `<button class="btn btn-sm btn-primary w-100 mb-3" id="btnCaptura"><i class="fa-solid fa-pen me-1"></i>Capturar avance</button>
        <h3 class="h6">Historial ${F('ilus', 'generado para la demostración')}</h3>
        <ul class="list-group list-group-flush small">${historial(n).slice().reverse().map((h) => `<li class="list-group-item px-0"><strong>${pct(h.valor)}</strong> al ${fecha(h.corte)} · ${esc(h.autor)} ${h.demo ? '<span class="badge text-bg-info">tu captura</span>' : ''}<div class="text-muted">${esc(h.just)}</div></li>`).join('')}</ul>
        <div class="small text-muted mt-2"><i class="fa-solid fa-paperclip me-1"></i>Evidencias: en la plataforma real se adjuntan aquí.</div>`
      : '<div class="small text-muted"><i class="fa-solid fa-calculator me-1"></i>Su avance cambia al actualizar cualquiera de sus elementos hijos. Pruébalo: captura un avance en una estrategia o inciso.</div>'}`;
    $('#btnPeso').onclick = () => {
      const v = Number($('#inpPeso').value);
      if (isNaN(v) || v < 0) { $('#inpPeso').classList.add('is-invalid'); return; }
      n.peso = v;
      guardarCambio(n.id, { peso: v });
      renderNav('tablero');
      pintar(); detalle();
      aviso('Peso actualizado. Se recalcularon el elemento padre y el eje (cambio guardado solo en este navegador).');
    };
    const b = $('#btnCaptura');
    if (b) b.onclick = () => {
      $('#capValor').value = n.avance;
      $('#capCorte').value = D.meta.fecha_corte;
      $('#capJust').value = '';
      $('#capNombre').textContent = `${n.clave} ${n.nombre}`;
      bootstrap.Modal.getOrCreateInstance('#modalCaptura').show();
    };
  };

  $('#capGuardar').onclick = () => {
    const n = buscar(seleccionado);
    const v = Number($('#capValor').value);
    const j = $('#capJust').value.trim();
    if (isNaN(v) || v < 0 || v > 100) { $('#capValor').classList.add('is-invalid'); return; }
    if (!j) { $('#capJust').classList.add('is-invalid'); return; }
    $('#capValor').classList.remove('is-invalid'); $('#capJust').classList.remove('is-invalid');
    const entrada = { valor: v, corte: $('#capCorte').value, autor: 'Gestor de la plataforma (demostración)', just: j, demo: true };
    historial(n).push(entrada);
    n._histDemo = (n._histDemo || []).concat([entrada]);
    n._orig = n._orig || { avance: n.avance, corte: n.corte };
    n.avance = v; n.corte = $('#capCorte').value;
    if (v >= 100) n.fin_real = n.corte;
    guardarCambio(n.id, { avance: v, corte: n.corte, hist: n._histDemo });
    bootstrap.Modal.getOrCreateInstance('#modalCaptura').hide();
    renderNav('tablero');
    pintar(); detalle();
    aviso('Avance guardado en este navegador. El eje y sus niveles superiores se recalcularon.');
  };
  function aviso(txt) {
    const t = $('#toast'); t.querySelector('.toast-body').textContent = txt;
    bootstrap.Toast.getOrCreateInstance(t).show();
  }
  function pesoHtml(n) {
    const padre = padreDe(n.id);
    const hermanos = padre ? [...(padre.hijos || []), ...(padre.proyectos || [])].filter((h) => (padre.hijos || []).includes(n) ? (padre.hijos || []).includes(h) : (padre.proyectos || []).includes(h)) : [n];
    const total = hermanos.reduce((a, h) => a + (h.peso || 0), 0);
    const rel = total ? (n.peso / total) * 100 : 0;
    const editado = cambiosDemo[n.id] && cambiosDemo[n.id].peso !== undefined;
    return `<strong>${n.peso}</strong> → ${rel.toFixed(1)} % de su nivel <span class="text-muted">(${hermanos.length} elementos)</span><div class="small text-muted">Por defecto 1 (partes iguales); lo define el gestor de la plataforma.</div>${editado ? F('ilus', 'peso cambiado por ti en esta demostración') : ''}`;
  }

  renderFiltros(() => { renderNav('tablero'); pintar(); detalle(); });
  $('#leyenda').innerHTML = leyenda();
  pintar(); detalle();
}

/* ---------- página: INDICADORES ---------- */
function paginaIndicadores() {
  renderNav('indicadores');
  $('#listaInd').innerHTML = D.indicadores.map((ind) => {
    const r = resultado(ind);
    const ob = D.objetivos_estrategicos.find((o) => o.indicador === ind.clave);
    const anios = [...Object.keys(ind.historico), ...Object.keys(ind.metas)];
    return `<div class="col-lg-6" id="${ind.clave}"><div class="card h-100 shadow-sm">
      <div class="card-header bg-white d-flex justify-content-between align-items-center">
        <span>${ob ? `<span class="badge bg-conalep me-1">${ob.clave}</span>` : ''}<span class="badge text-bg-light border me-1">${ind.clave}</span><strong>${esc(ind.nombre)}</strong></span>
        ${badgeRes(r.sem)}</div>
      <div class="card-body">
        <div class="small mb-2">Último dato (${r.ultimo}): <strong>${num(r.valor, ind.unidad)}</strong> · Meta ${r.anioMeta}: <strong>${num(r.meta, ind.unidad)}</strong> · Sentido: ${ind.sentido === 'desc' ? 'menor es mejor' : 'mayor es mejor'}</div>
        <div style="height:180px"><canvas data-graf="${ind.clave}"></canvas></div>
        <table class="table table-sm small mt-2 mb-0 text-center"><thead><tr>${anios.map((a) => `<th>${a}</th>`).join('')}</tr></thead>
          <tbody><tr>${anios.map((a) => `<td>${ind.historico[a] !== undefined ? num(ind.historico[a], ind.unidad) : `<span class="text-muted">meta ${num(ind.metas[a], ind.unidad)}</span>`}</td>`).join('')}</tr></tbody></table>
        ${ind.nota ? `<div class="small text-muted mt-1">${esc(ind.nota)}</div>` : ''}
        <div class="fuentes mt-2">${F('pei', 'nombre (p. 38), histórico 2021-2025 (p. 51), metas 2026-2027 (pp. 38 y 51)')} ${F('calc', 'semáforo de resultado', 'Regla propuesta: último dato real contra la meta del año en curso; ±5 % cumple')}</div>
      </div></div></div>`;
  }).join('');
  D.indicadores.forEach((ind) => {
    const labels = [...Object.keys(ind.historico), ...Object.keys(ind.metas)];
    new Chart(document.querySelector(`[data-graf="${ind.clave}"]`), {
      type: 'line',
      data: { labels, datasets: [
        { label: 'Resultado', data: labels.map((a) => ind.historico[a] ?? null), borderColor: '#1F4E79', backgroundColor: '#1F4E79', tension: 0.3 },
        { label: 'Meta (PEI)', data: labels.map((a) => (a === '2025' ? ind.historico[a] : ind.metas[a] ?? null)), borderColor: '#9AA5B1', backgroundColor: '#9AA5B1', borderDash: [5, 4], spanGaps: true },
      ] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } } } },
    });
  });
  $('#leyenda').innerHTML = leyenda();
  if (location.hash) setTimeout(() => { const el = $(location.hash); if (el) { el.scrollIntoView({ behavior: 'smooth' }); el.querySelector('.card').classList.add('resaltado'); } }, 300);
}

/* ---------- página: ACUERDOS ---------- */
function paginaAcuerdos() {
  renderNav('acuerdos');
  const sel = { reunion: '', estado: '' };
  const pintar = () => {
    const lista = acuerdosFiltrados().filter((a) => (!sel.reunion || a.reunion === sel.reunion) && (!sel.estado || estadoAcuerdo(a) === sel.estado));
    $('#filtrosAc').innerHTML = `
      <select class="form-select form-select-sm w-auto" id="fReu"><option value="">Todas las reuniones</option>${D.reuniones.map((r) => `<option value="${r.id}" ${sel.reunion === r.id ? 'selected' : ''}>${esc(r.nombre)} (${fecha(r.fecha)})</option>`).join('')}</select>
      <select class="form-select form-select-sm w-auto" id="fEst"><option value="">Todos los estados</option>${Object.entries(EST_AC).map(([k, [, t]]) => `<option value="${k}" ${sel.estado === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <button class="btn btn-sm btn-success ms-auto" id="btnNuevo"><i class="fa-solid fa-plus me-1"></i>Registrar reunión y acuerdos</button>`;
    $('#fReu').onchange = (e) => { sel.reunion = e.target.value; pintar(); };
    $('#fEst').onchange = (e) => { sel.estado = e.target.value; pintar(); };
    $('#btnNuevo').onclick = () => {
      tamModal(false); $('#modalTitulo').textContent = 'Registrar reunión y acuerdos';
      $('#modalCuerpo').innerHTML = `<p class="small text-muted">Vista de referencia del formulario (no guarda en la maqueta).</p>
        <div class="row g-2 small">
          <div class="col-md-6"><label class="form-label">Tipo de reunión</label><select class="form-select form-select-sm"><option>Reunión de Directores</option><option>Grupo estratégico</option><option>Grupo ampliado</option><option>COCODI</option><option>Junta Directiva</option></select></div>
          <div class="col-md-3"><label class="form-label">Fecha</label><input type="date" class="form-control form-control-sm" value="${D.meta.fecha_corte}"></div>
          <div class="col-md-3"><label class="form-label">Modalidad</label><select class="form-select form-select-sm"><option>Presencial</option><option>Virtual</option></select></div>
          <div class="col-12"><label class="form-label">Minuta (F03) — PDF o Word</label><input type="file" class="form-control form-control-sm"></div>
          <div class="col-12"><label class="form-label">Acuerdos</label>
            <table class="table table-sm"><thead><tr><th>Acuerdo</th><th>Responsable</th><th>Fecha compromiso</th></tr></thead>
            <tbody><tr><td><input class="form-control form-control-sm"></td><td><select class="form-select form-select-sm">${responsables().map((r) => `<option>${esc(r)}</option>`).join('')}</select></td><td><input type="date" class="form-control form-control-sm"></td></tr></tbody></table>
            <div class="form-check"><input class="form-check-input" type="checkbox" checked id="chkIcs"><label class="form-check-label" for="chkIcs">Enviar correo a cada responsable con recordatorio de calendario (.ics)</label></div></div></div>`;
      bootstrap.Modal.getOrCreateInstance('#modal').show();
    };
    $('#tablaAc').innerHTML = lista.map((a) => {
      const e = estadoAcuerdo(a); const [cls, txt] = EST_AC[e];
      const reu = D.reuniones.find((r) => r.id === a.reunion);
      const dias = e === 'vencido' ? Math.round((HOY - toDate(a.compromiso)) / DIA) : null;
      return `<tr role="button" data-ac="${a.id}"><td class="small text-nowrap">${a.id}</td><td>${esc(a.descripcion)}${a.externo ? ' <span class="badge text-bg-dark">externo</span>' : ''}</td>
        <td class="small">${esc(a.responsable)}</td><td class="small text-nowrap">${esc(reu.nombre)}</td><td class="small text-nowrap">${fecha(a.compromiso)}</td>
        <td><span class="badge text-bg-${cls}">${txt}</span>${dias ? `<div class="small text-danger">${dias} días</div>` : ''}</td>
        <td class="fuentes">${a.reunion === 'R3' ? F('ilus', 'todo') : F('doc', 'texto, resp. y fecha') + ' ' + F('ilus', 'estado')}</td></tr>`;
    }).join('') || '<tr><td colspan="7" class="text-muted small">Sin acuerdos para los filtros seleccionados.</td></tr>';
    document.querySelectorAll('[data-ac]').forEach((tr) => (tr.onclick = () => modalAcuerdo(tr.dataset.ac)));
  };
  renderFiltros(() => { renderNav('acuerdos'); pintar(); });
  pintar();
}
function modalAcuerdo(id) {
  const a = D.acuerdos.find((x) => x.id === id);
  const reu = D.reuniones.find((r) => r.id === a.reunion);
  const [cls, txt] = EST_AC[estadoAcuerdo(a)];
  tamModal(false); $('#modalTitulo').textContent = `Acuerdo ${a.id}`;
  $('#modalCuerpo').innerHTML = `<p>${esc(a.descripcion)}</p>
    <dl class="row small"><dt class="col-4">Reunión</dt><dd class="col-8">${esc(reu.nombre)} · ${fecha(reu.fecha)}</dd>
    <dt class="col-4">Responsable</dt><dd class="col-8">${esc(a.responsable)} (${esc(a.unidad)})</dd>
    <dt class="col-4">Fecha compromiso</dt><dd class="col-8">${fecha(a.compromiso)}</dd>
    <dt class="col-4">Estado</dt><dd class="col-8"><span class="badge text-bg-${cls}">${txt}</span>${a.cumplimiento ? ` · cumplido el ${fecha(a.cumplimiento)}` : ''}</dd>
    <dt class="col-4">Minuta</dt><dd class="col-8"><i class="fa-regular fa-file-pdf me-1"></i>Minuta ${esc(reu.nombre)}.pdf <span class="text-muted">(ejemplo)</span></dd></dl>
    <div class="fuentes mb-2">${a.reunion === 'R3' ? F('ilus', 'acuerdo y reunión inventados') : F('doc', 'texto, responsable y fecha: presentación de la ' + reu.nombre) + ' ' + F('ilus', 'estado y seguimiento')}</div>
    <h3 class="h6">Seguimiento ${F('ilus')}</h3>
    <ul class="list-group list-group-flush small">
      <li class="list-group-item px-0"><strong>${fecha(reu.fecha)}</strong> · Acuerdo registrado y notificado por correo con recordatorio de calendario.</li>
      ${a.externo ? `<li class="list-group-item px-0"><strong>Recordatorios</strong> · Solicitud enviada a la dependencia externa; 3 recordatorios sin respuesta. Escalado a la Dirección General.</li>` : ''}
      ${a.cumplimiento ? `<li class="list-group-item px-0"><strong>${fecha(a.cumplimiento)}</strong> · Evidencia validada por el equipo de planeación.</li>` : ''}
    </ul>
    <div class="d-flex gap-2 mt-3"><button class="btn btn-sm btn-outline-primary" disabled><i class="fa-solid fa-comment me-1"></i>Agregar seguimiento</button>
    <button class="btn btn-sm btn-outline-success" disabled><i class="fa-solid fa-check me-1"></i>Validar cumplimiento</button></div>`;
  bootstrap.Modal.getOrCreateInstance('#modal').show();
}

/* ---------- página: ATRASOS ---------- */
function paginaAtrasos() {
  renderNav('atrasos');
  const pintar = () => {
    const at = atrasos();
    const porResp = {};
    at.forEach((a) => { porResp[a.responsable] = (porResp[a.responsable] || 0) + 1; });
    const ranking = Object.entries(porResp).sort((a, b) => b[1] - a[1]);
    const max = ranking.length ? ranking[0][1] : 1;
    $('#porResp').innerHTML = ranking.map(([r, n]) => `<li class="list-group-item small"><div class="d-flex justify-content-between"><span>${esc(r)}</span><strong>${n}</strong></div>
      <div class="progress mt-1" style="height:6px"><div class="progress-bar bg-danger" style="width:${(n / max) * 100}%"></div></div></li>`).join('') || '<li class="list-group-item small text-muted">Sin atrasos.</li>';
    $('#resumenAt').innerHTML = `<strong>${at.length}</strong> elementos y acuerdos atrasados al ${fecha(D.meta.fecha_corte)} · <strong>${at.filter((a) => a.dias > 0).length}</strong> con fecha vencida · <strong>${at.filter((a) => a.externo).length}</strong> por dependencia externa
      <div class="fuentes mt-1">${F('ilus', 'todos los atrasos se derivan de avances, fechas y estados ilustrativos')} ${F('pei', 'nombres de estrategias, incisos y proyectos')} ${F('doc', 'textos de los acuerdos A1–A8')}</div>`;
    $('#tablaAt').innerHTML = at.map((a) => `<tr>
      <td class="small text-nowrap"><span class="badge text-bg-light border">${esc(a.tipo)}</span></td>
      <td>${(() => { const ej = D.ejes.find((e) => e.clave === a.ruta); return a.id && ej ? `<a href="eje.html?id=${ej.id}">${esc(a.clave)}</a>` : a.tipo === 'acuerdo' ? `<a href="acuerdos.html">${esc(a.clave)}</a>` : esc(a.clave); })()} ${esc(a.nombre)}<div class="small text-muted">${esc(a.ruta || '')}</div></td>
      <td class="small">${esc(a.responsable)}</td><td class="small">${esc(a.unidad)}</td><td class="small text-nowrap">${fecha(a.compromiso)}</td>
      <td class="text-nowrap">${a.dias ? `<strong class="text-danger">${a.dias}</strong>` : '<span class="small text-muted">—</span>'}</td>
      <td class="small text-nowrap">${a.avance !== null ? `${pct(a.avance)} <span class="text-muted">/ esp. ${pct(a.esperado)}</span>` : '—'}</td>
      <td class="small">${a.externo ? '<span class="badge text-bg-dark">Dependencia externa</span>' : esc(a.causa)}</td></tr>`).join('')
      || '<tr><td colspan="8" class="text-muted small">Sin atrasos para el filtro seleccionado.</td></tr>';
  };
  renderFiltros(() => { renderNav('atrasos'); pintar(); });
  pintar();
}

/* ---------- arranque ---------- */
document.addEventListener('DOMContentLoaded', () => {
  aplicarCambios();
  const p = document.body.dataset.page;
  ({ tablero: paginaTablero, eje: paginaEje, indicadores: paginaIndicadores, acuerdos: paginaAcuerdos, atrasos: paginaAtrasos }[p] || (() => {}))();
});
