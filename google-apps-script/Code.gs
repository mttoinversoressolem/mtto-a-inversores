/**
 * Mtto A Inversores — backend en Google Sheets
 * 1) Crea una hoja de cálculo nueva en Google Drive.
 * 2) Extensiones > Apps Script, pega este código y guarda.
 * 3) Ejecuta la función "configurar" una vez (acepta permisos).
 * 4) Implementar > Nueva implementación > Aplicación web
 *      Ejecutar como: Yo · Quién tiene acceso: Cualquier usuario
 *    Copia la URL que termina en /exec y pégala en data.js (CONFIG.SCRIPT_URL).
 * 5) En la hoja "Usuarios" escribe Nombre, PIN y Rol de cada técnico.
 * 6) Los reportes se guardan solos en Google Drive, en la carpeta "Mtto A Inversores Solem"
 *    (se crea al ejecutar "configurar"). Para usar otra carpeta, en Configuración del proyecto >
 *    Propiedades del script agrega CARPETA_RAIZ_ID con el ID de esa carpeta.
 *    Si actualizas el código: Implementar > Gestionar implementaciones > Editar > Nueva versión.
 *    Al guardar, el PIN se convierte en código cifrado (columna PIN_HASH).
 */

const H_USUARIOS = ['Nombre', 'PIN', 'Rol', 'Activo', 'PIN_HASH'];
const H_CT = ['Planta', 'CT', 'Serie', 'Modelo', 'Potencia', 'Actualizado', 'Por'];
const H_FIRMAS = ['Nombre', 'Firma', 'Actualizado'];
const H_REG = ['ID', 'Planta', 'CT', 'Tipo', 'Periodo', 'Año', 'Estado', 'Técnico', 'Inicio', 'Fin',
  'Fotos tomadas', 'Fotos requeridas', 'NO OK', 'Comentarios', 'Actualizado', 'Detalle (hora de cada foto)', 'Carpeta Drive'];

function configurar() {
  const ss = SpreadsheetApp.getActive();
  hoja_(ss, 'Usuarios', H_USUARIOS);
  hoja_(ss, 'CT', H_CT);
  const reg = hoja_(ss, 'Registros', H_REG);
  reg.getRange('I:J').setNumberFormat('@'); // fechas como texto dd/mm/aaaa hh:mm
  hoja_(ss, 'Firmas', H_FIRMAS);
  const u = ss.getSheetByName('Usuarios');
  u.getRange('B:B').setNumberFormat('@'); // PIN como texto (conserva ceros)
  if (u.getLastRow() < 2) u.appendRow(['LEONARDO GUZMAN LOPEZ', '1234', 'ADMIN', 'SI', '']);
  actualizarHashes();
  carpetaRaiz_();   // crea la carpeta de reportes en Drive y pide permiso de Drive
  // Disparador: al editar Usuarios se recalcula el hash del PIN
  const ya = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'alEditar');
  if (!ya) ScriptApp.newTrigger('alEditar').forSpreadsheet(ss).onEdit().create();
}

// Carpeta raíz en Drive para los reportes (se crea sola la primera vez)
function carpetaRaiz_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('CARPETA_RAIZ_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { } }
  const f = DriveApp.createFolder('Mtto A Inversores Solem');
  props.setProperty('CARPETA_RAIZ_ID', f.getId());
  return f;
}

function carpetaRuta_(ruta) {
  let f = carpetaRaiz_();
  for (const nombre of ruta) {
    const it = f.getFoldersByName(nombre);
    f = it.hasNext() ? it.next() : f.createFolder(nombre);
  }
  return f;
}

function hoja_(ss, nombre, enc) {
  let h = ss.getSheetByName(nombre);
  if (!h) h = ss.insertSheet(nombre);
  if (h.getLastRow() === 0) {
    h.appendRow(enc);
    h.getRange(1, 1, 1, enc.length).setFontWeight('bold').setBackground('#0b2a5b').setFontColor('#ffffff');
    h.setFrozenRows(1);
  }
  return h;
}

function alEditar(e) {
  if (e && e.range && e.range.getSheet().getName() === 'Usuarios') actualizarHashes();
}

function actualizarHashes() {
  const h = SpreadsheetApp.getActive().getSheetByName('Usuarios');
  const n = h.getLastRow() - 1; if (n < 1) return;
  const datos = h.getRange(2, 1, n, 5).getValues();
  datos.forEach((r, i) => {
    const nombre = String(r[0]).trim().toUpperCase();
    const pin = String(r[1]).trim();
    if (nombre && pin && pin !== '****') {
      h.getRange(i + 2, 1).setValue(nombre);
      h.getRange(i + 2, 5).setValue(hash_(nombre, pin));
      h.getRange(i + 2, 2).setValue('****');   // oculta el PIN en la hoja
    }
  });
}

function hash_(nombre, pin) {
  const b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'mttoA|' + nombre + '|' + pin, Utilities.Charset.UTF_8);
  return b.map(x => ('0' + (x & 0xff).toString(16)).slice(-2)).join('');
}

function txt_(x) {
  if (x instanceof Date) return Utilities.formatDate(x, Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm');
  return String(x || '');
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function filas_(nombre) {
  const h = SpreadsheetApp.getActive().getSheetByName(nombre);
  if (!h || h.getLastRow() < 2) return [];
  return h.getRange(2, 1, h.getLastRow() - 1, h.getLastColumn()).getValues();
}

function doGet(e) {
  try {
    const usuarios = filas_('Usuarios')
      .filter(r => r[0] && String(r[3]).toUpperCase() !== 'NO' && r[4])
      .map(r => ({ nombre: String(r[0]).toUpperCase(), rol: r[2] || 'TECNICO', pinHash: r[4] }));
    const cts = filas_('CT').map(r => ({ planta: r[0], ct: Number(r[1]), serie: String(r[2]), modelo: String(r[3]), potencia: String(r[4]) }));
    const registros = filas_('Registros').map(r => ({
      id: r[0], planta: r[1], ct: Number(r[2]), tipo: r[3], periodo: r[4], anio: Number(r[5]), estado: r[6],
      tecnico: r[7], inicio: txt_(r[8]), fin: txt_(r[9]), fotos: r[10], requeridas: r[11], noOk: r[12],
      comentarios: String(r[13] || ''), detalle: String(r[15] || ''), drive: String(r[16] || '')
    }));
    const firmas = filas_('Firmas').filter(r => r[0] && r[1]).map(r => ({ nombre: String(r[0]).toUpperCase(), firma: String(r[1]) }));
    return json_({ ok: true, usuarios, cts, registros, firmas });
  } catch (err) { return json_({ ok: false, error: String(err) }); }
}

function doPost(e) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const p = JSON.parse(e.postData.contents);
    const ss = SpreadsheetApp.getActive(); const ahora = new Date();
    if (p.action === 'visita') {
      const d = p.data; const h = hoja_(ss, 'Registros', H_REG);
      const fila = [d.id, d.planta, d.ct, d.tipo, d.periodo, d.anio, d.estado, d.tecnico, d.inicio, d.fin,
        d.fotos, d.requeridas, d.noOk, d.comentarios, ahora, d.detalle || '', d.drive || ''];
      upsert_(h, r => r[0] === d.id, fila);
    } else if (p.action === 'ct') {
      const d = p.data; const h = hoja_(ss, 'CT', H_CT);
      upsert_(h, r => r[0] === d.planta && Number(r[1]) === Number(d.ct), [d.planta, d.ct, d.serie, d.modelo, d.potencia, ahora, d.por]);
    } else if (p.action === 'archivo') {
      // Guarda un archivo del reporte en Drive: <raíz>/<planta>/<año>/<tipo periodo>/<CT>/[FOTOS]/archivo
      const d = p.data;
      const carpeta = carpetaRuta_(d.ruta);
      const viejos = carpeta.getFilesByName(d.nombre);
      while (viejos.hasNext()) viejos.next().setTrashed(true);   // si se regenera, reemplaza
      const blob = Utilities.newBlob(Utilities.base64Decode(d.b64), d.mime, d.nombre);
      carpeta.createFile(blob);
      const ct = carpetaRuta_(d.ruta.slice(0, 4));
      return json_({ ok: true, carpetaCT: ct.getUrl() });
    } else if (p.action === 'firma') {
      const d = p.data; const h = hoja_(ss, 'Firmas', H_FIRMAS);
      upsert_(h, r => String(r[0]).toUpperCase() === String(d.nombre).toUpperCase(), [String(d.nombre).toUpperCase(), d.firma, ahora]);
    } else return json_({ ok: false, error: 'acción desconocida' });
    return json_({ ok: true });
  } catch (err) { return json_({ ok: false, error: String(err) }); }
  finally { lock.releaseLock(); }
}

function upsert_(h, coincide, fila) {
  const n = h.getLastRow() - 1;
  if (n > 0) {
    const datos = h.getRange(2, 1, n, fila.length).getValues();
    const i = datos.findIndex(coincide);
    if (i >= 0) { h.getRange(i + 2, 1, 1, fila.length).setValues([fila]); return; }
  }
  h.appendRow(fila);
}
