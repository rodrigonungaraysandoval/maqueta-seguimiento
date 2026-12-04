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
  verde: { cls: 'success', txt: 'Cumple', umbral: 'Controlado' }, azul: { cls: 'primary', txt: 'Sobre cumplimiento', umbral: 'Cumple con desmesura' },
  amarillo: { cls: 'warning', txt: 'Cumplimiento parcial', umbral: 'Precaución' }, rojo: { cls: 'danger', txt: 'No cumple', umbral: 'Fuera de control' },
  gris: { cls: 'secondary', txt: 'Sin dato', umbral: '' },
};
const badgeRes = (s, txt) => `<span class="badge badge-res border border-2 border-${RES[s].cls} text-${RES[s].cls === 'warning' ? 'warning-emphasis' : RES[s].cls}" title="Semáforo de resultado: ${RES[s].txt}"><i class="fa-solid fa-bullseye me-1"></i>${esc(txt || RES[s].txt)}</span>`;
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
  try { localStorage.removeItem(DEMO_KEY); localStorage.removeItem(OE_KEY); } catch (e) { /* nada */ }
  location.reload();
}
/* Objetivos estratégicos: valores capturados por el gestor (solo en este navegador) */
const OE_KEY = 'pcs_oe_v1';
let oeDemo = {};
try { oeDemo = JSON.parse(localStorage.getItem(OE_KEY) || '{}'); } catch (e) { oeDemo = {}; }
function guardarOE() { try { localStorage.setItem(OE_KEY, JSON.stringify(oeDemo)); } catch (e) { /* memoria */ } }
/* Interruptor "Mostrar origen de los datos" (apagado por defecto) */
const FUENTES_KEY = 'pcs_ver_fuentes';
function verFuentes() { try { return localStorage.getItem(FUENTES_KEY) === '1'; } catch (e) { return false; } }
function aplicarVerFuentes(on) {
  document.body.classList.toggle('ver-fuentes', on);
  try { localStorage.setItem(FUENTES_KEY, on ? '1' : '0'); } catch (e) { /* nada */ }
}
const initTooltips = (root = document) => root.querySelectorAll('[data-bs-toggle="tooltip"]').forEach((el) => bootstrap.Tooltip.getOrCreateInstance(el));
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
function buscar(id, nodos = [...D.ejes, ...D.programas, ...D.calidad]) {
  for (const n of nodos) {
    if (n.id === id) return n;
    const lista = [...(n.hijos || []), ...(n.proyectos || [])];
    const r = buscar(id, lista);
    if (r) return r;
  }
  return null;
}
function padreDe(id, nodos = [...D.ejes, ...D.programas, ...D.calidad], padre = null) {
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
  const sem = clasificaDesv(dev);
  const prev = ind.historico[anios[anios.length - 2]];
  const mejora = ind.sentido === 'desc' ? valor < prev : valor > prev;
  return { valor, meta, sem, dev, ultimo, anioMeta, tendencia: valor === prev ? 'igual' : mejora ? 'mejora' : 'empeora' };
}

const ANIO = HOY.getFullYear();
/* Criterios de Semaforización del Colegio (Retroalimentación 03.12.2026), sobre el % de eficacia del resultado:
   Controlado / Cumple: −5 % a +5 % · Precaución / Cumplimiento parcial: ±5 % a ±9.9 % (por arriba o por abajo)
   Cumple con desmesura / Sobre cumplimiento: +10 % o más · Fuera de control / No cumple: −10 % o menos */
function clasificaDesv(dev) {
  const d = Math.round(dev * 10) / 10;
  if (d >= CFG.resultado.parcial) return 'azul';
  if (d <= -CFG.resultado.parcial) return 'rojo';
  if (Math.abs(d) <= CFG.resultado.cumple) return 'verde';
  return 'amarillo';
}
function semResultado(valor, meta, sentido) {
  if (valor === null || valor === undefined || meta === null || meta === undefined || isNaN(valor) || isNaN(meta) || valor === 0) return 'gris';
  return clasificaDesv(((sentido === 'desc' ? meta / valor : valor / meta) - 1) * 100);
}
/* Mezcla los datos del PEI con lo capturado por el gestor */
function datosOE(o) {
  const ind = D.indicadores.find((i) => i.clave === o.indicador);
  const d = oeDemo[o.clave] || {};
  const actual = Object.assign({}, o.actual, d.actual || {});
  const resultados = Object.assign({}, ind.historico, d.resultados || {});
  const metas = Object.assign({}, d.metas || {}, ind.metas);
  return { ind, actual, resultados, metas, capturado: d };
}
/* Objetivos de la calidad: si comparten indicador con un objetivo estratégico, toman SU dato (se captura una sola vez) */
function datosOC(oc) {
  const ind = D.indicadores.find((i) => i.clave === oc.indicador);
  const oe = oc.oe && D.objetivos_estrategicos.find((x) => x.clave === oc.oe);
  const actual = oe ? datosOE(oe).actual : Object.assign({}, oc.actual, (oeDemo[oc.clave] || {}).actual || {});
  return { ind, oe, actual };
}
const valorOE = (v, u) => (v === null || v === undefined || v === '' || isNaN(v) ? '—' : num(Number(v), u));

/* Acuerdos: cinco estados */
function estadoAcuerdo(a) {
  if (a.estado === 'cumplido') return a.cumplimiento <= a.compromiso ? 'a_tiempo' : 'tarde';
  if (a.estado === 'cancelado') return 'cancelado';
  if (HOY > toDate(a.compromiso)) return 'vencido';
  return a.estado === 'en_proceso' ? 'en_proceso' : 'por_cumplir';
}
const EST_AC = {
  vencido: ['danger', 'Vencido', '#dc3545'], en_proceso: ['warning', 'En proceso', '#fd7e14'], por_cumplir: ['secondary', 'Por cumplir', '#6c8ebf'],
  a_tiempo: ['success', 'Cumplido a tiempo', '#198754'], tarde: ['info', 'Cumplido a destiempo', '#8e44ad'], cancelado: ['light', 'Cancelado', '#ced4da'],
};
const TIPO_TXT = { objetivo: 'Objetivo', estrategia: 'Estrategia', linea: 'Acción', proyecto: 'Proyecto estratégico', componente: 'Mecanismo transversal (rama)', acuerdo: 'Acuerdo' };
const acuerdosFiltrados = () => D.acuerdos.filter((a) => (!filtros.unidad || a.unidad === filtros.unidad) && (!filtros.responsable || a.responsable === filtros.responsable));

/* Atrasos (elementos rojos + acuerdos vencidos) */
function atrasos() {
  const out = [];
  const recorrer = (n, ruta) => {
    const lista = [...(n.hijos || []), ...(n.proyectos || [])];
    if (lista.length && (n.tipo === 'objetivo' || n.tipo === 'estrategia') && pasaFiltro(n)) {
      const c = n._c || calc(n);
      if (c && c.sem === 'rojo') {
        const vencido = HOY > toDate(c.fin);
        out.push({ tipo: n.tipo, clave: n.clave, nombre: n.nombre, responsable: n.responsable, unidad: n.unidad, compromiso: c.fin,
          dias: vencido ? Math.round((HOY - toDate(c.fin)) / DIA) : 0, avance: c.avance, esperado: c.esperado, ruta, id: n.id,
          causa: vencido ? 'Fecha vencida' : 'Avance por debajo de lo esperado' });
      }
    }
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
  [...D.ejes, ...D.programas].forEach((e) => { calc(e, e.tipo !== 'programa'); recorrer(e, e.clave); });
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
      <span class="navbar-brand d-flex align-items-center gap-2"><i class="fa-solid fa-gauge-high"></i>
        <span><strong>CONALEP Querétaro</strong> <span class="d-none d-md-inline fw-light">· Control y Seguimiento</span></span></span>
      <button class="navbar-toggler" type="button" data-bs-toggle="collapse" data-bs-target="#menu"><span class="navbar-toggler-icon"></span></button>
      <div class="collapse navbar-collapse" id="menu">
        <ul class="navbar-nav me-auto">
          ${link('index.html', 'tablero', 'fa-table-cells-large', 'Tablero')}
          ${link('indicadores.html', 'indicadores', 'fa-chart-line', 'Indicadores')}
          ${link('acuerdos.html', 'acuerdos', 'fa-handshake', 'Acuerdos')}
          ${link('atrasos.html', 'atrasos', 'fa-clock', 'Atrasos', n ? ` <span class="badge text-bg-danger">${n}</span>` : '')}
        </ul>
        <button class="btn btn-sm btn-light me-2" id="btnGuia"><i class="fa-solid fa-circle-info me-1"></i>Iconografía del Tablero</button>
        <button class="btn btn-sm btn-light me-2" id="btnGlosario"><i class="fa-solid fa-book-open me-1"></i>Glosario</button>
        ${Object.keys(cambiosDemo).length || Object.keys(oeDemo).length ? '<button class="btn btn-sm btn-outline-light me-3" id="btnReset" title="Borra los avances y pesos que capturaste en este navegador"><i class="fa-solid fa-rotate-left me-1"></i>Restablecer demo</button>' : ''}
        <span class="navbar-text small"><i class="fa-regular fa-calendar me-1"></i>Corte simulado: ${fecha(D.meta.fecha_corte)}
          <span class="ms-3"><i class="fa-solid fa-user-shield me-1"></i>Administrador (demo)</span></span>
      </div>
    </div>
  </nav>
  <div class="alert alert-warning rounded-0 mb-0 py-1 small text-center">
    <i class="fa-solid fa-flask me-1"></i><strong>Maqueta para validación.</strong> ${esc(D.meta.aviso)} Para ver de dónde sale cada cifra, activa "Mostrar origen de los datos" en <a href="#" id="lnkIcono" class="alert-link">Iconografía del Tablero</a>.
  </div>`;
  $('#btnGuia').onclick = modalGuia;
  $('#btnGlosario').onclick = modalGlosario;
  $('#lnkIcono').onclick = (ev) => { ev.preventDefault(); modalGuia(); };
  const r = $('#btnReset');
  if (r) r.onclick = restablecerDemo;
}
function modalGuia() {
  tamModal(false); $('#modalTitulo').textContent = 'Iconografía del Tablero';
  $('#modalCuerpo').innerHTML = `<div class="siempre">
    <div class="form-check form-switch alert alert-light border py-2 ps-5">
      <input class="form-check-input" type="checkbox" role="switch" id="swFuentes" ${verFuentes() ? 'checked' : ''}>
      <label class="form-check-label" for="swFuentes"><strong>Mostrar origen de los datos</strong> en todo el tablero (etiquetas PEI, Documento real, Calculado, Ilustrativo).</label>
    </div>
    <h3 class="h6">1. Origen de cada dato</h3>
    <table class="table table-sm small align-middle">
      <tr><td>${F('pei')}</td><td>Tomado tal cual del <strong>Programa Estatal Institucional CONALEP-QRO. 2025-2027</strong> (mayo 2026). La etiqueta indica la página.</td></tr>
      <tr><td>${F('doc')}</td><td>Tomado de otro documento real: presentaciones de las Sesiones 1 y 2 de Planeación 2026, formatos del procedimiento PO-01 o la Planificación de los Objetivos de la Calidad 2026 (DR-05-F01).</td></tr>
      <tr><td>${F('calc')}</td><td>Cifra derivada de datos reales mediante una regla (p. ej. la meta 2027 de matrícula a partir de +24.1 % sobre 3,548, o el color de un semáforo). Las reglas son propuestas y deben validarse.</td></tr>
      <tr><td>${F('ilus')}</td><td><strong>Inventado para la demostración</strong>: avances (incluidos los % de PTCI, PTAR y PASM), fechas, áreas responsables, historiales, ramas de programas y estados de acuerdos. Sirve solo para ver cómo funcionaría la plataforma.</td></tr>
    </table>
    <h3 class="h6">2. Dos semáforos distintos</h3>
    <table class="table table-sm small align-middle">
      <tr><td class="text-nowrap">${badgeRes('verde', 'Avance 2026')} ${dotRes('verde')}</td><td><strong>Semáforo de RESULTADO</strong> (insignia con contorno, ícono de diana y cuadro). En los objetivos estratégicos, los objetivos de la calidad y los indicadores. Responde: <em>¿el indicador va hacia su meta?</em> La insignia dice si el dato es <strong>Avance</strong> (cifra parcial del año en curso) o <strong>Resultado</strong> (cifra de cierre). Su color sigue los <strong>Criterios de Semaforización del Colegio</strong>, aplicados al % de eficacia del resultado contra la meta del año:</td></tr>
    </table>
    <table class="table table-sm table-bordered small align-middle mb-3">
      <thead class="table-light"><tr><th>Color</th><th>Umbral</th><th>Etiqueta</th><th>Criterio</th><th class="text-nowrap">% de eficacia del resultado</th></tr></thead>
      <tr><td>${dotRes('verde')}</td><td>Controlado</td><td>Cumple</td><td>El valor alcanzado está por encima o por debajo de la meta programada, pero dentro de los límites aceptables.</td><td class="text-nowrap">−5.0 % a +5.0 %</td></tr>
      <tr><td>${dotRes('amarillo')}</td><td>Precaución</td><td>Cumplimiento parcial</td><td>El valor alcanzado es menor o mayor que la meta programada, pero se mantiene dentro del rango establecido.</td><td class="text-nowrap">±5.1 % a ±9.9 %</td></tr>
      <tr><td>${dotRes('azul')}</td><td>Cumple con desmesura</td><td>Sobre cumplimiento</td><td>El valor alcanzado está muy por encima de la meta programada, fuera del rango establecido.</td><td class="text-nowrap">+10.0 % o más</td></tr>
      <tr><td>${dotRes('rojo')}</td><td>Fuera de control</td><td>No cumple</td><td>El valor alcanzado está muy por debajo de la meta programada, fuera del rango establecido.</td><td class="text-nowrap">−10.0 % o menos</td></tr>
      <tr><td>${dotRes('gris')}</td><td colspan="4">Sin dato capturado.</td></tr>
    </table>
    <p class="small text-muted">En los indicadores donde menor es mejor (abandono escolar), "por encima de la meta" significa un valor más bajo que la meta.</p>
    <table class="table table-sm small align-middle">
      <tr><td class="text-nowrap">${badgeSem('verde')} ${dot('verde')}<div style="width:90px" class="mt-1">${barra(60, 'verde')}</div></td><td><strong>Semáforo de EJECUCIÓN</strong> (insignia sólida, ícono de persona corriendo, punto redondo y barra de avance). En ejes, objetivos, estrategias, acciones, proyectos, mecanismos transversales y acciones de los objetivos de la calidad. Responde: <em>¿se está haciendo lo comprometido a tiempo?</em> Compara el avance real contra el esperado a la fecha:
        <div class="mt-1">${dot('verde')} en tiempo (hasta 5 pts abajo) · ${dot('amarillo')} en riesgo (5 a 15 pts abajo) · ${dot('rojo')} atrasado (más de 15 pts abajo o fecha vencida) · ${dot('gris')} sin iniciar</div></td></tr>
    </table>
    <h3 class="h6">3. Íconos de avance</h3>
    <table class="table table-sm small align-middle">
      <tr><td><i class="fa-solid fa-hand text-secondary"></i></td><td>Avance <strong>capturado a mano</strong> por el gestor de la plataforma (con fecha de corte y justificación).</td></tr>
      <tr><td><i class="fa-solid fa-calculator text-primary"></i></td><td>Avance <strong>calculado automáticamente</strong>: promedio ponderado del avance de sus elementos hijos según su peso.</td></tr>
      <tr><td><i class="fa-solid fa-hourglass-end text-warning"></i></td><td>Dato con más de ${CFG.dias_dato_viejo} días sin actualizarse.</td></tr>
    </table>
    <h3 class="h6">4. Lo que puedes probar</h3>
    <p class="small mb-0">Capturar el avance o resultado del año de cada objetivo estratégico y su histórico (metas y resultados de años anteriores); capturar avances y cambiar pesos en los ejes, en los mecanismos transversales y en las acciones de los objetivos de la calidad. El dato de un indicador compartido (eficiencia terminal, abandono escolar) se captura una sola vez y alimenta tanto al objetivo estratégico como al de la calidad. Los cambios se guardan <strong>solo en este navegador</strong> (nadie más los ve) y se borran con el botón "Restablecer demo" de la barra superior.</p></div>`;
  $('#swFuentes').onchange = (e) => aplicarVerFuentes(e.target.checked);
  bootstrap.Modal.getOrCreateInstance('#modal').show();
}
function modalGlosario() {
  tamModal(true); $('#modalTitulo').textContent = 'Glosario';
  $('#modalCuerpo').innerHTML = `<div class="row g-4">${Object.entries(D.glosario).map(([grupo, lista]) => `<div class="col-lg-6">
    <h3 class="seccion-titulo">${esc(grupo)}</h3>
    <table class="table table-sm small align-middle mb-0">${lista.map((g) => `<tr><td class="fw-semibold text-nowrap" style="width:7rem">${esc(g.sigla)}</td><td>${esc(g.nombre)}</td></tr>`).join('')}</table></div>`).join('')}</div>
    <div class="fuentes mt-3">${F('doc', 'glosario enviado por el equipo de Planeación (Retroalimentación 03.12.2026)')}</div>`;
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

/* ---------- página: TABLERO ---------- */
const etiquetasGrafica = {
  id: 'etiquetas',
  afterDatasetsDraw(chart) {
    const { ctx } = chart;
    const pie = chart.config.type === 'pie';
    const total = pie ? chart.data.datasets[0].data.reduce((x, y) => x + y, 0) : chart.data.datasets.reduce((x, d) => x + (d.data[0] || 0), 0);
    if (!total) return;
    chart.data.datasets.forEach((d, i) => {
      const meta = chart.getDatasetMeta(i);
      if (meta.hidden) return;
      meta.data.forEach((el, j) => {
        const v = d.data[j];
        if (!v) return;
        const p = ((v / total) * 100).toFixed(1).replace('.0', '');
        let x, y;
        if (pie) ({ x, y } = el.tooltipPosition());
        else { x = el.x; y = (el.y + el.base) / 2; if (Math.abs(el.base - el.y) < 14) return; }
        ctx.save();
        ctx.fillStyle = '#fff'; ctx.font = 'bold 12px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        if (pie) { ctx.fillText(String(v), x, y - 7); ctx.fillText(p + ' %', x, y + 8); } else ctx.fillText(`${v} · ${p} %`, x, y);
        ctx.restore();
      });
    });
  },
};
const destruirGrafica = (id) => { if (window.Chart && Chart.getChart) { const g = Chart.getChart(id); if (g) g.destroy(); } };

function tarjetaOE(o) {
  const { ind, actual, resultados, metas } = datosOE(o);
  const metaAct = metas[String(ANIO)];
  const s = semResultado(Number(actual.valor), metaAct, ind.sentido);
  const base = resultados[String(ANIO - 1)];
  const sinMetasHist = [1, 2, 3, 4, 5].every((k) => (datosOE(o).capturado.metas || {})[String(ANIO - k)] === undefined);
  return `<div class="col-md-4"><div class="card h-100 shadow-sm border-2 border-${RES[s].cls}">
    <div class="card-body">
      <div class="d-flex justify-content-between align-items-start gap-2">
        <div><a class="oe-titulo" href="objetivo.html?id=${o.clave}"><span class="badge bg-conalep me-1">${o.clave}</span>${esc(o.texto)}</a>
          <div class="oe-indicador">${esc(o.titulo)}</div></div>
        ${badgeRes(s, `${actual.tipo} ${actual.anio}`)}
      </div>
      <div class="d-flex align-items-end gap-2 mt-2">
        <div class="display-6 fw-semibold">${valorOE(actual.valor, ind.unidad)}</div>
        <div class="small text-muted pb-2">${esc(actual.tipo.toLowerCase())} al ${fecha(actual.corte)}</div>
        <button class="btn btn-sm btn-outline-primary ms-auto mb-2" data-capturar-oe="${o.clave}" title="Capturar avance o resultado ${ANIO}"><i class="fa-solid fa-pen"></i></button>
      </div>
      <div class="row g-1 text-center oe-tres">
        <div class="col-4"><div class="oe-dato"><div class="oe-dato-lbl">Línea base ${ANIO - 1}</div><div class="oe-dato-val">${valorOE(base, ind.unidad)}</div></div></div>
        <div class="col-4"><div class="oe-dato"><div class="oe-dato-lbl">Meta ${ANIO}</div><div class="oe-dato-val">${valorOE(metaAct, ind.unidad)}</div></div></div>
        <div class="col-4"><div class="oe-dato"><div class="oe-dato-lbl">Meta ${ANIO + 1}</div><div class="oe-dato-val">${valorOE(metas[String(ANIO + 1)], ind.unidad)}</div></div></div>
      </div>
      <div class="oe-graf mt-3"><canvas class="spark" data-oe="${o.clave}"></canvas></div>
      <div class="small text-muted text-center mt-1"><span class="ley-linea ley-res"></span>Resultado <span class="ley-linea ley-meta ms-2"></span>Meta · ${ANIO - 5}–${ANIO}${sinMetasHist ? '<br><span class="text-warning-emphasis">Metas ' + (ANIO - 5) + '–' + (ANIO - 1) + ' por capturar</span>' : ''}</div>
      <div class="fuentes mt-2">${F('pei', 'línea base y metas (pp. 38 y 51)')} ${F('ilus', actual.tipo.toLowerCase() + ' ' + actual.anio)} ${F('calc', 'semáforo')}</div>
    </div>
    <div class="card-footer bg-white text-end"><a href="objetivo.html?id=${o.clave}" class="btn btn-sm btn-outline-primary">Ver histórico <i class="fa-solid fa-arrow-right ms-1"></i></a></div>
  </div></div>`;
}
const pesos = (n) => '$' + Number(n).toLocaleString('es-MX');
function tarjetaOC(oc) {
  const { ind, oe, actual } = datosOC(oc);
  const s = semResultado(Number(actual.valor), oc.meta, ind.sentido);
  const p = D.calidad.find((x) => x.id === oc.clave);
  const c = calc(p, false);
  const v = Number(actual.valor);
  const efic = actual.valor === undefined || isNaN(v) || !v ? '—' : ((ind.sentido === 'desc' ? oc.meta / v : v / oc.meta) * 100).toFixed(1) + ' %';
  return `<div class="col-md-4"><div class="card h-100 shadow-sm border-2 border-${RES[s].cls}">
    <div class="card-body">
      <div class="d-flex justify-content-between align-items-start gap-2">
        <div><span class="oe-titulo oc-titulo"><span class="badge bg-calidad me-1">${oc.clave}</span>${esc(oc.texto)}</span>
          <div class="oe-indicador">${esc(oc.indicador_nombre)}</div></div>
        ${badgeRes(s, `${actual.tipo} ${actual.anio}`)}
      </div>
      <div class="d-flex align-items-end gap-2 mt-2">
        <div class="fs-2 fw-semibold">${valorOE(actual.valor, ind.unidad)}</div>
        <div class="small text-muted pb-2">${esc(actual.tipo.toLowerCase())} al ${fecha(actual.corte)}</div>
        <button class="btn btn-sm btn-outline-primary ms-auto mb-2" data-capturar-oe="${oe ? oe.clave : oc.clave}" title="${oe ? 'Se captura una sola vez en ' + oe.clave + ' y alimenta a ambos' : 'Capturar avance o resultado ' + ANIO}"><i class="fa-solid fa-pen"></i></button>
      </div>
      ${oe ? `<div class="mb-2"><span class="badge text-bg-light border fw-normal"><i class="fa-solid fa-link me-1"></i>Mismo dato que ${oe.clave}: se captura una sola vez</span></div>` : ''}
      <div class="row g-1 text-center oe-tres">
        <div class="col-6"><div class="oe-dato"><div class="oe-dato-lbl">Meta ${ANIO}</div><div class="oe-dato-val">${valorOE(oc.meta, ind.unidad)}</div></div></div>
        <div class="col-6"><div class="oe-dato"><div class="oe-dato-lbl">Eficacia del resultado</div><div class="oe-dato-val">${efic}</div></div></div>
      </div>
      <div class="mt-3">
        <div class="d-flex justify-content-between align-items-center small mb-1"><span><strong>Acciones (${p.hijos.length})</strong> ${dot(c.sem)}</span><span class="fw-semibold">${pct(c.avance)}</span></div>
        ${barra(c.avance, c.sem)}
        <div class="small text-muted mt-1">Esperado a la fecha: ${pct(c.esperado)}${c.atrasados ? ` · <span class="text-danger">${c.atrasados} atrasada${c.atrasados > 1 ? 's' : ''}</span>` : ''}</div>
      </div>
      <div class="small text-muted mt-2">Frecuencia: ${esc(oc.frecuencia.toLowerCase())} · Responsable: <span data-bs-toggle="tooltip" data-bs-title="${esc(oc.responsable)}">DAV</span> · Recursos: ${pesos(oc.recursos)}</div>
      <div class="fuentes mt-2">${F('doc', 'objetivo, indicador, meta, recursos y acciones', 'Planificación de los Objetivos de la Calidad 2026 (22-522-DR-05-F01)')} ${F('ilus', actual.tipo.toLowerCase() + ' ' + actual.anio + ' y avance de acciones')} ${F('calc', 'semáforo y eficacia')}</div>
    </div>
    <div class="card-footer bg-white text-end"><button class="btn btn-sm btn-outline-primary" data-oc="${oc.clave}">Ver ficha y acciones <i class="fa-solid fa-arrow-right ms-1"></i></button></div>
  </div></div>`;
}
function graficaOE(canvas, o, chica) {
  const { ind, actual, resultados, metas } = datosOE(o);
  const anios = [];
  for (let a = ANIO - 5; a <= ANIO + (chica ? 0 : 1); a++) anios.push(String(a));
  const res = anios.map((a) => (a === String(ANIO) ? (actual.valor === undefined ? null : Number(actual.valor)) : resultados[a] ?? null));
  const met = anios.map((a) => (metas[a] === undefined ? null : Number(metas[a])));
  const valores = [...res, ...met].filter((v) => v !== null && !isNaN(v));
  const minV = Math.min(...valores), maxV = Math.max(...valores), margen = (maxV - minV) * 0.15 || Math.abs(maxV) * 0.05 || 1;
  new Chart(canvas, {
    type: 'line',
    data: { labels: anios, datasets: [
      { label: 'Resultado', data: res, borderColor: '#1F4E79', backgroundColor: '#1F4E79', borderWidth: chica ? 2.5 : 2, tension: 0.25, pointRadius: chica ? 3.5 : 3, spanGaps: true },
      { label: 'Meta', data: met, borderColor: '#e0a100', backgroundColor: '#e0a100', borderWidth: 2, borderDash: [5, 4], tension: 0.25, pointRadius: chica ? 3.5 : 3, spanGaps: true },
    ] },
    options: { responsive: true, maintainAspectRatio: false, animation: false,
      layout: { padding: chica ? { top: 4, right: 6 } : 0 },
      plugins: { legend: { display: !chica, position: 'bottom', labels: { boxWidth: 10 } },
        tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${num(c.parsed.y, ind.unidad)}` } } },
      scales: {
        x: { grid: { display: false }, ticks: { font: { size: chica ? 11 : 12 } } },
        y: { suggestedMin: minV - margen, suggestedMax: maxV + margen, grid: { color: '#eef1f4' },
          ticks: { maxTicksLimit: chica ? 4 : 6, font: { size: chica ? 10 : 12 }, callback: (v) => (ind.unidad === '%' ? v.toFixed(0) + '%' : v.toLocaleString('es-MX')) } },
      } },
  });
}
function abrirCapturaOE(clave, alGuardar) {
  const o = D.objetivos_estrategicos.find((x) => x.clave === clave) || D.objetivos_calidad.find((x) => x.clave === clave);
  const { ind, actual } = o.clave.startsWith('OC') ? datosOC(o) : datosOE(o);
  const comparte = D.objetivos_calidad.filter((x) => x.oe === o.clave).map((x) => x.clave);
  $('#oeTitulo').textContent = `${o.clave} ${o.titulo}: avance o resultado ${ANIO}${comparte.length ? ' (también alimenta ' + comparte.join(', ') + ')' : ''}`;
  $('#oeTipo').value = actual.tipo;
  $('#oeValor').value = actual.valor ?? '';
  $('#oeUnidad').textContent = ind.unidad;
  $('#oeCorte').value = D.meta.fecha_corte;
  $('#oeJust').value = '';
  ['#oeValor', '#oeJust'].forEach((k) => $(k).classList.remove('is-invalid'));
  $('#oeGuardar').onclick = () => {
    const v = Number($('#oeValor').value), j = $('#oeJust').value.trim();
    let ok = true;
    if ($('#oeValor').value === '' || isNaN(v)) { $('#oeValor').classList.add('is-invalid'); ok = false; }
    if (!j) { $('#oeJust').classList.add('is-invalid'); ok = false; }
    if (!ok) return;
    oeDemo[clave] = oeDemo[clave] || {};
    oeDemo[clave].actual = { tipo: $('#oeTipo').value, anio: ANIO, valor: v, corte: $('#oeCorte').value, just: j };
    guardarOE();
    bootstrap.Modal.getOrCreateInstance('#modalOE').hide();
    alGuardar();
  };
  bootstrap.Modal.getOrCreateInstance('#modalOE').show();
}

function paginaTablero() {
  // El tablero principal no lleva filtros: siempre muestra todo
  filtros.unidad = ''; filtros.responsable = '';
  renderNav('tablero');
  const pintar = () => {
    // Objetivos estratégicos
    $('#obs').innerHTML = D.objetivos_estrategicos.map(tarjetaOE).join('');
    document.querySelectorAll('canvas.spark').forEach((c) => graficaOE(c, D.objetivos_estrategicos.find((o) => o.clave === c.dataset.oe), true));
    document.querySelectorAll('[data-capturar-oe]').forEach((b) => (b.onclick = () => abrirCapturaOE(b.dataset.capturarOe, () => { renderNav('tablero'); pintar(); })));

    // Ejes
    const tarjetaEje = (e) => {
      const c = calc(e);
      const nEst = e.hijos.reduce((a, o) => a + o.hijos.length, 0);
      const nAcc = hojas(e).filter((h) => h.tipo === 'linea').length;
      const extra = e.numero === 2 ? `<div class="small mt-2"><i class="fa-solid fa-bullseye me-1 text-secondary"></i>Metas numéricas de objetivos: <span class="badge text-bg-light border">por definir</span></div>`
        : e.numero === 4 ? `<div class="small mt-2"><i class="fa-solid fa-square-poll-vertical me-1 text-secondary"></i>Encuestas: ${D.encuestas.map((x) => `<span class="badge text-bg-light border" data-bs-toggle="tooltip" data-bs-title="${esc(x.nombre)}">${x.clave}: sin dato</span>`).join(' ')}</div>` : '';
      return `<div class="card h-100 shadow-sm">
        <div class="card-header bg-white d-flex justify-content-between align-items-center gap-2">
          <a href="eje.html?id=${e.id}" class="eje-titulo">${esc(e.clave)}. ${esc(e.nombre)}</a>
          ${badgeSem(c.sem)}
        </div>
        <div class="card-body">
          <div class="d-flex align-items-center gap-3 mb-3">
            <div class="fs-3 fw-semibold">${pct(c.avance)}</div>
            <div class="flex-grow-1">${barra(c.avance, c.sem)}<div class="small text-muted mt-1">Esperado a la fecha: ${pct(c.esperado)}${c.atrasados ? ` · <span class="text-danger">${c.atrasados} atrasados</span>` : ''}</div></div>
          </div>
          <div class="eje-stats">
            <div class="stat eje-obj mx-auto mb-2"><div class="stat-num">${e.hijos.length}</div><div class="stat-lbl">Objetivos</div>
              <div class="d-flex flex-wrap justify-content-center gap-2 mt-2">
                ${e.hijos.map((o) => `<span class="obj-chip" data-bs-toggle="tooltip" data-bs-title="${esc(o.clave + ' ' + o.nombre)}">${dot(o._c.sem)}<strong>${o.clave}</strong> ${pct(o._c.avance)}</span>`).join('')}
              </div></div>
            <div class="row g-2 text-center">
              <div class="col-4"><div class="stat"><div class="stat-num">${nEst}</div><div class="stat-lbl">Estrategias</div></div></div>
              <div class="col-4"><div class="stat"><div class="stat-num">${nAcc}</div><div class="stat-lbl">Acciones</div></div></div>
              <div class="col-4"><div class="stat"><div class="stat-num">${e.proyectos.length}</div><div class="stat-lbl">Proyectos</div></div></div>
            </div>
          </div>
          ${extra}
          <div class="fuentes mt-2">${F('pei', 'eje, objetivos, estrategias, acciones (pp. 39-45) y proyectos (p. 46)')} ${F('ilus', '% de avance, esperado y atrasos')}</div>
        </div>
        <div class="card-footer bg-white text-end"><a href="eje.html?id=${e.id}" class="btn btn-sm btn-outline-primary">Ver detalle <i class="fa-solid fa-arrow-right ms-1"></i></a></div>
      </div>`;
    };
    $('#ejes').innerHTML = D.ejes.map((e) => `<div class="col-lg-6">${tarjetaEje(e)}</div>`).join('');

    // Objetivos de la calidad (OC1–OC3)
    $('#ocs').innerHTML = D.objetivos_calidad.map(tarjetaOC).join('');
    document.querySelectorAll('[data-oc]').forEach((el) => (el.onclick = () => modalPrograma(el.dataset.oc)));

    // Mecanismos transversales
    $('#mecanismos').innerHTML = D.mecanismos.map((m) => {
      const p = m.programa && D.programas.find((x) => x.id === m.programa);
      if (p) {
        const c = calc(p, false);
        return `<div class="col-6"><div class="card h-100 shadow-sm mec-card"><div class="card-body p-2">
          <div class="d-flex justify-content-between align-items-center"><strong>${esc(m.clave)}</strong>${dot(c.sem)}</div>
          <div class="small text-muted text-truncate" data-bs-toggle="tooltip" data-bs-title="${esc(m.nombre)}">${esc(m.nombre)}</div>
          <div class="d-flex align-items-center gap-2 mt-1"><span class="fs-5 fw-semibold">${pct(c.avance)}</span><div class="flex-grow-1">${barra(c.avance, c.sem)}</div></div>
          <div class="small text-muted">${p.hijos.length} ramas${c.atrasados ? ` · <span class="text-danger">${c.atrasados} atrasadas</span>` : ''}</div>
          <div class="fuentes mt-1">${F('ilus', '% y ramas')}</div>
          <button class="btn btn-sm btn-outline-primary w-100 mt-2" data-prog="${p.id}">Ver detalle <i class="fa-solid fa-arrow-right ms-1"></i></button>
        </div></div></div>`;
      }
      return `<div class="col-6"><div class="card h-100 shadow-sm mec-card mec-pendiente"><div class="card-body p-2">
        <div class="d-flex justify-content-between align-items-center"><strong>${esc(m.clave)}</strong>${dot('gris')}</div>
        <div class="small text-muted text-truncate" data-bs-toggle="tooltip" data-bs-title="${esc(m.nombre || 'Nombre por confirmar')}">${esc(m.nombre || 'Nombre por confirmar')}</div>
        <div class="mt-1"><span class="badge text-bg-light border">Medición por definir</span></div>
        <button class="btn btn-sm btn-outline-secondary w-100 mt-2" data-mec="${esc(m.clave)}">Ver detalle <i class="fa-solid fa-arrow-right ms-1"></i></button>
      </div></div></div>`;
    }).join('');
    document.querySelectorAll('[data-prog]').forEach((el) => (el.onclick = () => modalPrograma(el.dataset.prog)));
    document.querySelectorAll('[data-mec]').forEach((el) => (el.onclick = () => modalMecanismo(el.dataset.mec)));

    // Acuerdos: gráfica de pastel
    const orden = ['vencido', 'en_proceso', 'por_cumplir', 'a_tiempo', 'tarde'];
    const ac = acuerdosFiltrados();
    const cuentas = orden.map((k) => ac.filter((a) => estadoAcuerdo(a) === k).length);
    destruirGrafica('grafAcuerdos');
    new Chart($('#grafAcuerdos'), {
      type: 'pie',
      data: { labels: orden.map((k) => EST_AC[k][1]), datasets: [{ data: cuentas, backgroundColor: orden.map((k) => EST_AC[k][2]), borderColor: '#fff', borderWidth: 2 }] },
      options: { responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { position: 'right', labels: { generateLabels: (ch) => ch.data.labels.map((l, i) => ({ text: `${l} (${cuentas[i]})`, fillStyle: ch.data.datasets[0].backgroundColor[i], strokeStyle: '#fff', index: i })) } } } },
      plugins: [etiquetasGrafica],
    });
    $('#resumenAc').innerHTML = `${ac.length} acuerdos registrados${F('doc', 'A1–A8: texto, responsable y fecha', 'Acuerdos de las Sesiones 1 y 2 de Planeación 2026 (presentaciones)')} ${F('ilus', 'estados y reuniones de octubre y noviembre')}`;

    // Atrasos: columna apilada por tipo
    const at = atrasos();
    const tipos = [['objetivo', 'Objetivos', '#29a3d6'], ['estrategia', 'Estrategias', '#ed7d31'], ['linea', 'Acciones', '#2e7d32'],
      ['proyecto', 'Proyectos estratégicos', '#7b5ea7'], ['componente', 'Mecanismos transversales', '#b5651d'], ['acuerdo', 'Acuerdos', '#1f5f8b']];
    const nT = tipos.map(([k]) => at.filter((a) => a.tipo === k).length);
    destruirGrafica('grafAtrasos');
    new Chart($('#grafAtrasos'), {
      type: 'bar',
      data: { labels: ['Atrasos'], datasets: tipos.map(([, l, col], i) => ({ label: `${l} (${nT[i]})`, data: [nT[i]], backgroundColor: col, barPercentage: 0.55 })) },
      options: { responsive: true, maintainAspectRatio: false, animation: false, scales: { x: { stacked: true, display: false }, y: { stacked: true, display: false } },
        plugins: { legend: { position: 'right', reverse: true } } },
      plugins: [etiquetasGrafica],
    });
    $('#resumenAt').innerHTML = `${nT.reduce((x, y) => x + y, 0)} atrasos en objetivos, estrategias, acciones, proyectos estratégicos, mecanismos transversales y acuerdos ${F('ilus', 'derivado de avances y estados ilustrativos')}`;
    initTooltips();
  };
  window._repintarTablero = () => { renderNav('tablero'); pintar(); };
  pintar();
}
function modalMecanismo(clave) {
  const m = D.mecanismos.find((x) => x.clave === clave);
  tamModal(false); $('#modalTitulo').textContent = m.clave;
  $('#modalCuerpo').innerHTML = `<p><strong>${esc(m.nombre || 'Nombre por confirmar')}</strong></p>
    <div class="alert alert-light border small mb-0"><i class="fa-solid fa-circle-info me-1"></i>Este mecanismo transversal está <strong>pendiente de definir</strong> con el equipo de Planeación: qué se mide (avance de un programa, resultados de indicadores o plan de trabajo de un área), con qué ramas y quién lo captura. En cuanto se defina, tendrá el mismo detalle que PTAR, PTCI y PASM.</div>`;
  bootstrap.Modal.getOrCreateInstance('#modal').show();
}

/* ---------- página: HISTÓRICO DE UN OBJETIVO ESTRATÉGICO ---------- */
function paginaObjetivo() {
  renderNav('tablero');
  const o = D.objetivos_estrategicos.find((x) => x.clave === params.get('id')) || D.objetivos_estrategicos[0];
  document.title = `${o.clave} ${o.titulo} — Maqueta CONALEP`;
  const pintar = () => {
    const { ind, actual, resultados, metas, capturado } = datosOE(o);
    const metaAct = metas[String(ANIO)];
    const s = semResultado(Number(actual.valor), metaAct, ind.sentido);
    $('#oeEncabezado').innerHTML = `<div class="d-flex flex-wrap align-items-center gap-3">
        <a href="index.html" class="btn btn-sm btn-outline-secondary"><i class="fa-solid fa-arrow-left"></i></a>
        <span class="badge bg-conalep fs-6">${o.clave}</span>
        <h1 class="h5 mb-0 flex-grow-1 oe-texto">${esc(o.texto)}</h1>${badgeRes(s, `${actual.tipo} ${actual.anio}`)}
        <button class="btn btn-sm btn-primary" data-capturar-oe="${o.clave}"><i class="fa-solid fa-pen me-1"></i>Capturar ${actual.tipo.toLowerCase()} ${ANIO}</button></div>
      <div class="text-muted mt-1 oe-ind-linea">Indicador: ${esc(ind.nombre)}</div>
      <div class="fuentes mt-2">${F('pei', 'objetivo y meta 2027 (p. 37), resultados 2021-2025 (p. 51), metas 2026-2027 (p. 38)')} ${F('ilus', actual.tipo.toLowerCase() + ' ' + ANIO)}</div>`;
    destruirGrafica('grafOE');
    graficaOE($('#grafOE'), o, false);
    const filas = [];
    for (let a = ANIO + 1; a >= ANIO - 5; a--) {
      const k = String(a);
      const esActual = a === ANIO, esFuturo = a > ANIO, pasado = a < ANIO;
      const met = metas[k], res = esActual ? actual.valor : resultados[k];
      const sem = esFuturo ? null : semResultado(Number(res), met === undefined ? undefined : Number(met), ind.sentido);
      const metaCap = (capturado.metas || {})[k] !== undefined, resCap = (capturado.resultados || {})[k] !== undefined;
      const origenMeta = pasado ? (metaCap ? F('ilus', 'capturada en la demo') : '<span class="small text-warning-emphasis">por capturar</span>') : F('pei', 'p. 38');
      const origenRes = esFuturo ? '' : esActual ? F('ilus', actual.tipo.toLowerCase()) : resCap ? F('ilus', 'modificado en la demo') : F('pei', 'p. 51');
      const cumpl = !esFuturo && met !== undefined && res !== undefined && res !== null && !isNaN(res)
        ? ((ind.sentido === 'desc' ? Number(met) / Number(res) : Number(res) / Number(met)) * 100).toFixed(1) + ' %' : '—';
      filas.push(`<tr class="${esActual ? 'table-primary' : ''}">
        <td class="fw-semibold">${k}${esActual ? ' <span class="badge text-bg-primary">en curso</span>' : ''}</td>
        <td>${pasado ? `<input type="number" step="any" class="form-control form-control-sm" data-meta="${k}" value="${met ?? ''}" placeholder="Capturar">` : valorOE(met, ind.unidad)} <div class="mt-1">${origenMeta}</div></td>
        <td>${pasado ? `<input type="number" step="any" class="form-control form-control-sm" data-res="${k}" value="${res ?? ''}">` : esActual ? `${valorOE(res, ind.unidad)} <span class="small text-muted">(${esc(actual.tipo.toLowerCase())})</span>` : '—'} <div class="mt-1">${origenRes}</div></td>
        <td>${cumpl}</td><td>${sem ? dotRes(sem) + ' <span class="small">' + RES[sem].txt + '</span>' : '<span class="small text-muted">—</span>'}</td></tr>`);
    }
    $('#tablaOE').innerHTML = filas.join('');
    document.querySelectorAll('[data-capturar-oe]').forEach((b) => (b.onclick = () => abrirCapturaOE(b.dataset.capturarOe, () => { renderNav('tablero'); pintar(); })));
  };
  $('#btnGuardarHist').onclick = () => {
    const { ind } = datosOE(o);
    const d = oeDemo[o.clave] = oeDemo[o.clave] || {};
    d.metas = d.metas || {}; d.resultados = d.resultados || {};
    document.querySelectorAll('[data-meta]').forEach((i) => { if (i.value !== '') d.metas[i.dataset.meta] = Number(i.value); else delete d.metas[i.dataset.meta]; });
    document.querySelectorAll('[data-res]').forEach((i) => {
      const k = i.dataset.res;
      if (i.value !== '' && Number(i.value) !== ind.historico[k]) d.resultados[k] = Number(i.value); else delete d.resultados[k];
    });
    guardarOE(); renderNav('tablero'); pintar();
    const t = $('#toast'); t.querySelector('.toast-body').textContent = 'Histórico guardado en este navegador. La gráfica y el tablero ya lo reflejan.';
    bootstrap.Toast.getOrCreateInstance(t).show();
  };
  pintar();
}

const tamModal = (xl) => { const d = document.querySelector('#modal .modal-dialog'); if (d) d.classList.toggle('modal-xl', xl); };
let programaAbierto = null;
let ramaEditando = null;
function modalPrograma(id) {
  programaAbierto = id;
  const p = D.programas.find((x) => x.id === id) || D.calidad.find((x) => x.id === id);
  const esOC = p.tipo === 'calidad';
  const oc = esOC && D.objetivos_calidad.find((x) => x.clave === p.id);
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
  let ficha = '';
  if (esOC) {
    const { ind, oe, actual } = datosOC(oc);
    const sr = semResultado(Number(actual.valor), oc.meta, ind.sentido);
    ficha = `<dl class="row small mb-2">
      <dt class="col-md-3">Indicador</dt><dd class="col-md-9">${esc(oc.indicador_nombre)}</dd>
      <dt class="col-md-3">Fórmula de cálculo</dt><dd class="col-md-9">${esc(oc.formula)}</dd>
      <dt class="col-md-3">Meta</dt><dd class="col-md-9">${valorOE(oc.meta, ind.unidad)} · Frecuencia de medición: ${esc(oc.frecuencia.toLowerCase())}</dd>
      <dt class="col-md-3">${esc(actual.tipo)} ${actual.anio}</dt><dd class="col-md-9">${valorOE(actual.valor, ind.unidad)} ${badgeRes(sr)}${oe ? ` <span class="badge text-bg-light border fw-normal"><i class="fa-solid fa-link me-1"></i>mismo dato que ${oe.clave}</span>` : ''}</dd>
      <dt class="col-md-3">Recursos</dt><dd class="col-md-9">${pesos(oc.recursos)}</dd>
      <dt class="col-md-3">Responsable</dt><dd class="col-md-9">${esc(oc.responsable)}</dd>
    </dl>
    <div class="fuentes mb-2">${F('doc', 'ficha y acciones: Planificación de los Objetivos de la Calidad 2026 (22-522-DR-05-F01)')} ${F('ilus', 'avance, pesos y fechas de las acciones; ' + actual.tipo.toLowerCase() + ' ' + actual.anio)}</div>
    <h3 class="h6 mt-3">Acciones o estrategias</h3>`;
  }
  tamModal(true); $('#modalTitulo').textContent = esOC ? `${p.clave} — ${oc.texto}` : `${p.clave} — ${p.nombre}`;
  $('#modalCuerpo').innerHTML = `${ficha}
    <p class="mb-2">Avance ponderado${esOC ? ' de las acciones' : ''}: <strong>${pct(c.avance)}</strong> (esperado a la fecha ${pct(c.esperado)}) ${badgeSem(c.sem)}</p>
    <p class="small text-muted mb-1">${esOC ? 'El avance de las acciones es su promedio ponderado' : 'El % del programa es el promedio ponderado de sus ramas'}. Los pesos los define el gestor de la plataforma; aquí puedes capturar el avance y cambiar el peso de cada ${esOC ? 'acción' : 'rama'} para probarlo.</p>
    ${esOC ? '' : `<div class="fuentes mb-2">${F('ilus', 'ramas, pesos, avances y fechas')} ${F('calc', '% del programa = promedio ponderado')}${p.id === 'PTAR' ? ' ' + F('pei', 'riesgos referidos: Tabla 5, p. 48') : ''}</div>`}
    ${p.id === 'PTAR' ? '<button class="btn btn-sm btn-outline-secondary mb-2" id="btnMapaRiesgos"><i class="fa-solid fa-table-cells me-1"></i>Ver mapa de los 10 riesgos institucionales</button>' : ''}
    <div class="table-responsive"><table class="table table-sm align-middle mb-0"><thead><tr><th>${esOC ? 'Acción' : 'Rama'}</th><th>Peso</th><th style="width:28%">Avance</th><th>Fecha de término</th><th></th><th></th></tr></thead><tbody>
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
  const bm = $('#btnMapaRiesgos');
  if (bm) bm.onclick = modalRiesgos;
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
      <td style="padding-left:${0.5 + nivel * 1.4}rem">${toggle}<span class="etq-nivel etq-${Math.min(nivel, 2)} clave-nivel me-1" title="${['Objetivo', 'Estrategia', 'Acción'][Math.min(nivel, 2)]}">${esc(n.clave)}</span><span class="nivel-${Math.min(nivel, 2)} ${nivel === 0 ? 'fw-semibold' : ''}">${esc(n.nombre)}</span>${iconos}</td>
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
      ${c ? `<div class="mt-2">${barra(c.avance, c.sem)}</div>` : '<div class="text-muted mt-2">Sin elementos para el filtro seleccionado.</div>'}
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
        <dt class="col-5">Inicio / término</dt><dd class="col-7">${fecha(c && c.inicio)} → ${fecha(c && c.fin)} ${F('ilus')}</dd>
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
        <td class="fuentes">${['R3', 'R4'].includes(a.reunion) ? F('ilus', 'todo') : F('doc', 'texto, resp. y fecha') + ' ' + F('ilus', 'estado')}</td></tr>`;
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
    <div class="fuentes mb-2">${['R3', 'R4'].includes(a.reunion) ? F('ilus', 'acuerdo y reunión inventados') : F('doc', 'texto, responsable y fecha: presentación de la ' + reu.nombre) + ' ' + F('ilus', 'estado y seguimiento')}</div>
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
      <td class="small text-nowrap"><span class="badge text-bg-light border">${esc(TIPO_TXT[a.tipo] || a.tipo)}</span></td>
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
  aplicarVerFuentes(verFuentes());
  const p = document.body.dataset.page;
  ({ tablero: paginaTablero, objetivo: paginaObjetivo, eje: paginaEje, indicadores: paginaIndicadores, acuerdos: paginaAcuerdos, atrasos: paginaAtrasos }[p] || (() => {}))();
});
