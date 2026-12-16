# Mtto A Inversores: guía de instalación

App para generar el mantenimiento tipo A (trimestral y semestral) del inversor HEC V1500 y del MV Skid de Solem 1 y Solem 2. Funciona igual que la app de limpieza de SolSpin: se instala con un enlace, se entra con perfil y PIN, y el avance se comparte por Google Sheets.

## 1. Publicar la app en GitHub Pages
1. Entra a github.com con tu usuario (leoguzlop0301) y crea un repositorio nuevo, por ejemplo `mtto-a-inversores` (público).
2. Haz clic en **Add file > Upload files** y sube **todo el contenido** de esta carpeta (index.html, app.js, data.js, geom.js, sw.js, manifest.json y las carpetas `lib`, `icons` y `plantillas`).
3. Ve a **Settings > Pages**. En "Branch" elige `main` y la carpeta `/ (root)` y guarda.
4. En 1 o 2 minutos el enlace queda así: `https://leoguzlop0301.github.io/mtto-a-inversores/`

## 2. Conectar Google Sheets (para varios celulares)
1. Crea una hoja de cálculo nueva en Google Drive (por ejemplo "Mtto A Inversores Solem").
2. Ve a **Extensiones > Apps Script**, borra lo que haya y pega el contenido de `google-apps-script/Code.gs`. Guarda.
3. Elige la función **configurar** y haz clic en **Ejecutar**. Acepta los permisos. Se crean las hojas *Usuarios*, *CT*, *Registros* y *Firmas*.
4. Ve a **Implementar > Nueva implementación > Aplicación web**:
   - Ejecutar como: **Yo**
   - Quién tiene acceso: **Cualquier usuario**
   Copia la URL que termina en `/exec`.
5. En GitHub abre `data.js`, haz clic en el lápiz y pega la URL en `SCRIPT_URL: '...'`. Guarda (Commit).

### Usuarios y PIN (solo entra quien tú das de alta)
En la hoja **Usuarios** escribe una fila por técnico:

| Nombre | PIN | Rol | Activo |
|---|---|---|---|
| RAMSES ENRIQUE FRANCO URIBE | 4821 | TECNICO | SI |

- Al escribir la fila, el PIN se cifra solo y en la hoja aparece como `****`. Para cambiar un PIN, escribe el nuevo encima.
- En la app, el técnico **elige su nombre de la lista** y escribe su PIN. Nadie puede crear su propio usuario.
- Para quitarle el acceso a alguien, pon **NO** en *Activo* (o borra su fila). Si cambias el PIN o lo das de baja, su sesión se cierra en la siguiente sincronización.
- Un celular nuevo necesita internet la primera vez para descargar la lista de usuarios; después funciona sin señal.

Sin `SCRIPT_URL`, la app solo trae dos usuarios de prueba (LEONARDO GUZMAN LOPEZ · 1234 y TECNICO DE PRUEBA · 0000) para probarla.

## 3. Instalar en el celular
- **iPhone:** abre el enlace en Safari, toca **Compartir > Agregar a pantalla de inicio**.
- **Android:** abre el enlace en Chrome, toca **⋮ > Instalar app** (o "Agregar a pantalla principal").
- **Computadora:** abre el enlace en Chrome o Edge y toca el ícono de instalar en la barra de direcciones.

Ábrela una vez con internet. Después funciona sin señal en campo.

## 4. Uso en campo
1. Entra con tu perfil y PIN. **La primera vez la app te pide registrar tu firma**; se guarda y se pone sola en todos tus reportes PDF (se cambia en Inicio › Mi firma). Con Google Sheets, la firma también queda guardada en la hoja *Firmas* y aparece si entras desde otro celular.
2. Elige **Solem 1 / Solem 2**, **Trimestral / Semestral** y el periodo (**Q2 o Q4**; Q2 = S1 y Q4 = S2). La semestral incluye también los formatos 3M (en total 4 formatos y 81 fotos).
3. Toca el CT. Captura una vez el **número de serie del inversor**. Queda guardado para los siguientes mantenimientos.
4. En cada pestaña (INV 6M, SKID 6M, INV 3M, SKID 3M):
   - Marca OK / NO OK en el check list.
   - Toma cada foto con **📷 Tomar**. Solo se aceptan fotos tomadas en ese momento con la cámara; la app rechaza fotos de la galería. Cada tarjeta dice qué fotografiar (lado sur, cuba norte, etc.). El número rojo de la pestaña indica cuántas fotos faltan.
   - Escribe los comentarios si hay NO OK y el tiempo en minutos.
5. Toca **Terminar y generar documentos** y luego **Generar reporte (ZIP)**. Se crea una sola carpeta comprimida con todo; envíala con **Enviar ZIP** (WhatsApp, correo…) o **Descargar ZIP**. Dentro van:
   - **Excel PE** (.xlsm): el formato original de Power Electronics **sin modificar**. La app solo llena las celdas azules (planta/PB, número de serie, trimestre o semestre y año), OK/NO OK, comentarios, fecha y tiempo, y pega cada foto en su recuadro. No toca nada más (textos, logos, técnico/firma de la plantilla, macros).
   - **PDF** del reporte con el check list y todas las fotos.
   - **ZIP de fotos** numeradas (IMG01_..., IMG02_...).
   - **Paquete completo** (.zip con todo).
   Si necesitas un archivo suelto, ábrelo en **Archivos por separado**.

La app no te deja generar los documentos si falta una foto obligatoria, si falta el número de serie o si hay un NO OK sin comentario. Las fotos "Si aplica" (correcciones, filtro extra, ruido) son opcionales.

## Copia automática en Google Drive
Al generar el reporte, la app sube sola los mismos archivos a Google Drive, en carpetas:

`Mtto A Inversores Solem / SOLEM 1 / 2026 / Semestral S2-2026 / CT05 /` (los Excel de PE y el PDF) y la subcarpeta `FOTOS/` con todas las fotos numeradas.

- La carpeta *Mtto A Inversores Solem* se crea en el Drive de la cuenta que instaló el script al ejecutar **configurar** (acepta el permiso de Drive).
- Cada archivo se sube por separado; si no hay señal, se quedan en espera y se suben solos al volver el internet. En la pantalla del reporte y en el historial se ve "Subiendo a Drive 12/75…" o "✓ Guardado en Drive" con el botón **Abrir carpeta**.
- Si se vuelve a generar el reporte de un CT, los archivos en Drive se reemplazan.
- La liga de la carpeta queda también en la hoja *Registros* (columna *Carpeta Drive*).

## Historial de mantenimientos
En el inicio, **📋 Historial de mantenimientos** muestra todos los mantenimientos (de este celular y, con Google Sheets, los de los demás), del más reciente al más antiguo. Se puede filtrar por planta, tipo, año y CT. Al tocar uno se ve:
- Técnico, número de serie, inicio y fin, fotos y puntos NO OK con sus comentarios.
- **¿Qué se hizo y cuándo?**: línea de tiempo por día con la hora de inicio, la hora de cada foto, la hora de cada respuesta OK/NO OK y la hora en que se generó el reporte.
- Si se hizo en este celular, el botón para volver a generar el ZIP.
En Google Sheets, la hoja *Registros* guarda lo mismo (con la hora de cada foto en la columna *Detalle*).

## Importante
- En la parte de arriba la app muestra la **última hora de sincronización** con Google Sheets (y cuántos envíos quedan pendientes si no hay internet). Se sincroniza sola cada 2 minutos cuando hay señal.
- Las **fotos se guardan en el celular** que las tomó. Un CT se debe terminar en el mismo celular. En Google Sheets solo se comparte el avance (qué CT está en proceso o terminado, quién lo hizo y cuántas fotos lleva).
- Cuando ya guardaste los documentos, usa **Borrar esta visita del celular** para liberar espacio.
- Cada foto lleva un sello con planta, CT, número de foto, fecha y hora.
- Si PE cambia sus formatos, reemplaza los archivos de la carpeta `plantillas` y avísame para ajustar la posición de los recuadros.
