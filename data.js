// ============================================================
//  CONFIGURACIÓN — Mantenimiento Tipo A Inversores (Solem)
// ============================================================
const CONFIG = {
  APP_NOMBRE: 'Mtto A Inversores',
  EMPRESA: 'O&M Solem I y II',
  // Pega aquí la URL de la implementación de Google Apps Script (termina en /exec).
  // Si se deja vacío, la app funciona solo en el celular (modo local).
  SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbyTcyRug0sGyoSxIbqS00oSRdtRmph7q7bxosO214JJBmwMo0WyV1sREJFbtH5DGJF1iw/exec',
  PLANTAS: {
    S1: { nombre: 'SOLEM 1', cts: 50 },
    S2: { nombre: 'SOLEM 2', cts: 47 }
  },
  // Valores por defecto que se escriben en el formato PE (se pueden editar por CT)
  DEFAULT_CT: { potencia: '3275KW', modelo: 'FS3001CH15', serie: '' },
  CLIENTE: 'ORTIZ CONSTRUCCIONES Y PROYECTOS',
  PAIS: 'MEX',
  // Sincronizar (Google Sheets y Drive) SOLO con Wi-Fi, nunca con datos móviles
  SOLO_WIFI: true,
  // Sello con fecha/hora/CT sobre cada foto
  SELLO_FOTO: true,
  FOTO_MAX_PX: 1600
};

// ---------------- Formatos PE ----------------
// V6 = Inversor HEC V1500 6M · S6 = MV Skid 6M · V3 = Inversor 3M · S3 = Skid 3M
const FORMATOS = {
  V6: {
    titulo: 'Inversor HEC V1500 · Semestral (6M)', corto: 'INV 6M', archivo: 'A_6M_V1500',
    periodo: 'S',
    checklist: [
      { cell: 'Q22', t: '1. Las envolventes de inversor y DU-Caja DC se mantienen en buen estado general y no hay oxidación' },
      { cell: 'Q24', t: '2. Las puertas frontales y traseras del inversor y DU están en buen estado y cierran/sellan correctamente' },
      { cell: 'Q26', t: '3. Las entradas de cables DC y AC están correctamente selladas y en buen estado en el inversor y DU-Caja DC' },
      { cell: 'Q28', t: '4. Los cables se mantienen en buen estado y los tornillos lacrados en todas las cabinas' },
      { cell: 'Q30', t: '5. Limpieza. Filtros de aire. No hay restos de condensación/polvo/animales/insectos en el inversor ni DU-Caja DC' },
      { cell: 'Q32', t: '6. Las pletinas de cobre/aluminio se mantienen en buen estado y sin oxidación' }
    ],
    // Estados secundarios que dependen de un punto del checklist
    extraStatus: [{ cell: 'G166', item: 1 }, { cell: 'P166', item: 1 }, { cell: 'P435', item: 4 }],
    comentarios: [
      { cell: 'B119', t: 'Defectos en envolventes', after: 6 },
      { cell: 'B186', t: 'Puertas defectuosas', after: 10 },
      { cell: 'B253', t: 'Defectos en sellados / entradas de cable', after: 14 },
      { cell: 'B321', t: 'Cables de potencia y trafo auxiliar', after: 18 },
      { cell: 'B389', t: 'Filtros de aire', after: 23 },
      { cell: 'B456', t: 'Cabinas a limpiar', after: 27 },
      { cell: 'B523', t: 'Defectos en pletinas', after: 31 },
      { cell: 'B586', t: 'Notas generales' }
    ],
    vacio: 'NO DEFECTS / NO HAY DEFECTOS',
    firma: { tecnico: 'J57', fecha: 'O55', tiempo: 'E56' },
    correcciones: { 32: 'B557', 33: 'K557', 34: 'B574', 35: 'K574' }
  },
  S6: {
    titulo: 'MV Skid · Semestral (6M)', corto: 'SKID 6M', archivo: 'A_6M_SKID',
    periodo: 'S',
    checklist: [
      { cell: 'Q22', t: '1. Puertas y cerraduras en buen estado y sellan correctamente. Todas las llaves presentes' },
      { cell: 'Q24', t: '2. Cables de control AC (BT y MT) en buen estado y tornillos marcados. Revisar realimentaciones de DGPT2 y celda MT en SCADA si es posible' },
      { cell: 'Q26', t: '3. No hay fugas de aceite en transformador principal' },
      { cell: 'Q28', t: '4. Conservación de la pintura en el transformador principal' },
      { cell: 'Q30', t: '5. Ajuste disparos DGPT2' },
      { cell: 'Q32', t: '6. RCDs operativos presionando el botón de test' },
      { cell: 'Q34', t: '7. SPDs operativos' },
      { cell: 'Q36', t: '8. Transformador auxiliar. Conexiones en buen estado. Tierra-Neutro eléctricamente conectados' },
      { cell: 'Q38', t: '9. Filtros de aire limpios y en buen estado' },
      { cell: 'Q40', t: '10. Tanque de transformador en buen estado. Sin fugas. Filtro limpio. Grifos de desagüe no atascados' }
    ],
    extraStatus: [],
    comentarios: [
      { cell: 'B322', t: 'Comentarios (fugas, pintura, DGPT2, RCD, SPD, filtros)', after: 51 },
      { cell: 'B451', t: 'Notas generales' }
    ],
    vacio: 'NO DEFECTS / NO HAY DEFECTOS',
    firma: { tecnico: 'J59', fecha: 'O57', tiempo: 'E58' },
    correcciones: { 57: 'B424', 58: 'K424', 59: 'B441', 60: 'K441' }
  },
  V3: {
    titulo: 'Inversor HEC V1500 · Trimestral (3M)', corto: 'INV 3M', archivo: 'A_3M_V1500',
    periodo: 'Q',
    checklist: [
      { cell: 'Q22', t: '1. El registro de hora del inversor coincide con la hora local' },
      { cell: 'Q24', t: '2. Registro de entrada y salida (E/S)' },
      { cell: 'Q26', t: '3. Todos los IGBTs de los módulos mantienen temperaturas similares e inferiores a 115 ºC' },
      { cell: 'Q28', t: '4. Todos los módulos del inversor acumulan un valor de energía similar' },
      { cell: 'Q30', t: '5. Chequear warnings, eventos y alarmas' },
      { cell: 'Q35', t: '6. (Sin tensión) Ausencia de elementos contaminantes en el interior de todos los armarios' },
      { cell: 'Q37', t: '7. (Sin tensión) Ausencia de recalentamiento en componentes y conexiones eléctricas' }
    ],
    extraStatus: [],
    comentarios: [
      { cell: 'H167', t: 'Comentario alarma 1', after: 67 },
      { cell: 'H169', t: 'Comentario alarma 2', after: 67 },
      { cell: 'H171', t: 'Comentario alarma 3', after: 67 }
    ],
    vacio: '',
    firma: { tecnico: 'J57', fecha: 'O55', tiempo: 'E56' },
    correcciones: {}
  },
  S3: {
    titulo: 'MV Skid · Trimestral (3M)', corto: 'SKID 3M', archivo: 'A_3M_SKID',
    periodo: 'Q',
    checklist: [
      { cell: 'Q22', t: '1. (En potencia) Ruido normal en operación' },
      { cell: 'Q24', t: '2. (En potencia) Rejillas de ventilación no obstruidas' },
      { cell: 'Q26', t: '3. (En potencia) Nivel de presión de SF6 en celda de media tensión en rango' },
      { cell: 'Q28', t: '4. (En potencia) Aceite DGPT2 en buen nivel' },
      { cell: 'Q35', t: '5. (Sin tensión) Limpieza general. Sin polvo/animales/corrosión/líquidos/impactos' }
    ],
    extraStatus: [],
    comentarios: [
      { cell: 'B155', t: 'Defectos en limpieza / pletinas', after: 73 },
      { cell: 'B311', t: 'Notas generales' }
    ],
    vacio: 'NO DEFECTS / NO HAY DEFECTOS',
    firma: { tecnico: 'J55', fecha: 'O53', tiempo: 'E54' },
    correcciones: { 78: 'B284', 79: 'K284', 80: 'B301', 81: 'K301' }
  }
};

// ---------------- Check list de fotos (81) ----------------
// [número, formato, descripción, qué fotografiar, opcional]
// Números con decimal (45.1, 62.1…) = varias fotos que comparten el mismo recuadro del formato PE
const FOTOS = [
  [1, 'V6', 'INFORMACIÓN GENERAL', 'Vista general del CT', 0],
  [2, 'V6', 'NÚMERO DE SERIE', 'Placa con número de serie', 0],
  [3, 'V6', 'ENVOLVENTE CENTRAL DEL INVERSOR', 'Inversor lado sur', 0],
  [4, 'V6', 'ENVOLVENTE TRASERA DEL INVERSOR', 'Inversor lado norte', 0],
  [5, 'V6', 'ENVOLVENTE FRONTAL DE DU-CAJA DC', 'DU lado sur', 0],
  [6, 'V6', 'ENVOLVENTE TRASERA DE DU-CAJA DC', 'DU lado norte', 0],
  [7, 'V6', 'PUERTAS DU-CAJA DC FRONTALES', 'DU por dentro lado sur', 0],
  [8, 'V6', 'PUERTAS DU-CAJA DC TRASERAS', 'DU por dentro lado norte', 0],
  [9, 'V6', 'PUERTAS INVERSOR FRONTALES', 'Módulo, puerta por dentro', 0],
  [10, 'V6', 'PUERTAS INVERSOR TRASERAS', 'AC, puerta por dentro', 0],
  [11, 'V6', 'SELLADO TX-AC INVERSOR', 'Empaques AC módulo sur', 0],
  [12, 'V6', 'CONEXIÓN TX-AC INVERSOR', 'Empaques AC módulo norte', 0],
  [13, 'V6', 'SELLADO CAMPO A DU-CAJA DC', 'Empaque DU sur', 0],
  [14, 'V6', 'TOBERA DU INVERSOR', 'Empaque DU norte', 0],
  [15, 'V6', 'CABLES POTENCIA AC INVERSOR', 'Embarrado (disyuntor barras)', 0],
  [16, 'V6', 'CABLES POTENCIA DC EN INVERSOR', 'Cables DU sur', 0],
  [17, 'V6', 'CABLES POTENCIA DU-CAJA DC', 'Cable DU norte', 0],
  [18, 'V6', 'TRANSFORMADOR DE AUX', 'Transformador de auxiliares', 0],
  [19, 'V6', 'FILTRO AIRE SUPERIOR AC CONTROL', 'Filtro aire superior AC control', 0],
  [20, 'V6', 'FILTRO AIRE INFERIOR AC CONTROL', 'Filtro aire inferior AC control', 0],
  [21, 'V6', 'FILTRO AIRE SUPERIOR MÓDULO', 'Módulo AC', 0],
  [22, 'V6', 'FILTRO AIRE INFERIOR MÓDULO', 'Módulo DC', 0],
  [23, 'V6', 'DU-CAJA DC FILTRO', 'Filtro de la DU', 0],
  [24, 'V6', 'LIMPIEZA CONTROL AC INVERSOR', 'Foto general control', 0],
  [25, 'V6', 'LIMPIEZA CONEXIONES DC', 'Foto general DU sur', 0],
  [26, 'V6', 'LIMPIEZA EN DU-CAJA DC', 'Foto general DU norte', 0],
  [27, 'V6', 'LIMPIEZA EN MÓDULO FRONTAL', 'Foto general limpieza módulo', 0],
  [28, 'V6', 'PLETINAS AC', 'Parte de arriba del módulo', 0],
  [29, 'V6', 'PLETINAS DC', 'Barras de DC (faldones)', 0],
  [30, 'V6', 'PLETINAS DU-CAJA DC', 'Pletinas de DU sur', 0],
  [31, 'V6', 'PLETINA TIERRA PRINCIPAL', 'Tierra de la DU', 0],
  [32, 'V6', 'CORRECCIÓN 1', 'Tras correctivo (si aplica)', 1],
  [33, 'V6', 'CORRECCIÓN 2', 'Tras correctivo (si aplica)', 1],
  [34, 'V6', 'CORRECCIÓN 3', 'Tras correctivo (si aplica)', 1],
  [35, 'V6', 'CORRECCIÓN 4', 'Tras correctivo (si aplica)', 1],
  [36, 'S6', 'PARTE SUPERIOR DEL TRANSFORMADOR', 'Fugas · parte de arriba sur', 0],
  [37, 'S6', 'PARTE SUPERIOR DEL TRANSFORMADOR', 'Fugas · parte de arriba norte', 0],
  [38, 'S6', 'PARTE INFERIOR DEL TRANSFORMADOR', 'Fugas · trafo lado norte', 0],
  [39, 'S6', 'PARTE INFERIOR DEL TRANSFORMADOR', 'Fugas · trafo lado sur', 0],
  [40, 'S6', 'PARTE SUPERIOR DEL TRANSFORMADOR', 'Pintura · foto de óxido', 0],
  [41, 'S6', 'PARTE SUPERIOR DEL TRANSFORMADOR', 'Pintura · foto de óxido', 0],
  [42, 'S6', 'PARTE INFERIOR DEL TRANSFORMADOR', 'Pintura · foto de óxido', 0],
  [43, 'S6', 'PARTE INFERIOR DEL TRANSFORMADOR', 'Pintura · foto de óxido', 0],
  [44, 'S6', 'AJUSTE DISPARO DGPT2', 'Parte de atrás del DGPT2', 0],
  [45.1, 'S6', 'RCDs OPERATIVOS · Q31', 'RCD Q31 (botón de test)', 0],
  [45.2, 'S6', 'RCDs OPERATIVOS · Q21', 'RCD Q21 (botón de test)', 0],
  [45.3, 'S6', 'RCDs OPERATIVOS · Q41', 'RCD Q41 (botón de test)', 0],
  [46, 'S6', 'SPDs OPERATIVOS', 'Cuadros rojos OVR', 0],
  [47, 'S6', 'CONEXIÓN TRANSFORMADOR AUXILIAR', 'Conexión del trafo aux', 0],
  [48, 'S6', 'FILTRO AIRE', 'Filtro 1', 0],
  [49, 'S6', 'FILTRO AIRE', 'Filtro 2', 0],
  [50, 'S6', 'FILTRO AIRE', 'Filtro 3', 0],
  [51, 'S6', 'FILTRO AIRE EXTRA', 'Filtro extra (si aplica)', 1],
  [52, 'S6', 'ESTADO TANQUE DE TRANSFORMADOR', 'Cuba sur', 0],
  [53, 'S6', 'ESTADO TANQUE DE TRANSFORMADOR', 'Cuba norte', 0],
  [54, 'S6', 'FILTRO TANQUE DE TRANSFORMADOR', 'Filtro de cuba', 0],
  [55, 'S6', 'VÁLVULA AGUA TANQUE DE TRANSFORMADOR', 'Válvula de filtro', 0],
  [56, 'S6', 'VÁLVULA ACEITE TANQUE DE TRANSFORMADOR', 'Válvula de filtro', 0],
  [57, 'S6', 'CORRECCIÓN 1', 'Tras correctivo (si aplica)', 1],
  [58, 'S6', 'CORRECCIÓN 2', 'Tras correctivo (si aplica)', 1],
  [59, 'S6', 'CORRECCIÓN 3', 'Tras correctivo (si aplica)', 1],
  [60, 'S6', 'CORRECCIÓN 4', 'Tras correctivo (si aplica)', 1],
  [61, 'V3', 'HORA LOCAL INVERSOR', 'Display', 0],
  [62.1, 'V3', 'REGISTRO E/S DEL INVERSOR · ENTRADAS', 'Display · entradas', 0],
  [62.2, 'V3', 'REGISTRO E/S DEL INVERSOR · SALIDAS', 'Display · salidas', 0],
  [63, 'V3', 'TEMPERATURA DE IGBTs EN MÓDULO', 'Display (15 min a alta potencia; si aplica)', 1],
  [64, 'V3', 'ENERGÍA ACUMULADA EN MÓDULO', 'Display', 0],
  [65, 'V3', 'ALARMAS', 'Display', 0],
  [66, 'V3', 'WARNINGS', 'Display', 0],
  [67, 'V3', 'EVENTOS', 'Display', 0],
  [68, 'S3', 'LIMPIEZA TRANSFORMADOR', 'Limpieza transformador', 0],
  [69, 'S3', 'LIMPIEZA CELDA DE MEDIA', 'Limpieza celda de media', 0],
  [70, 'S3', 'LIMPIEZA TRANSFORMADOR AUXILIAR', 'Limpieza transformador auxiliar', 0],
  [71, 'S3', 'LIMPIEZA CABINA PANEL DE AUXILIARES', 'Foto de comunicación (control)', 0],
  [72, 'S3', 'LIMPIEZA DE TANQUE DE ACEITE', 'Cuba limpia', 0],
  [73, 'S3', 'LIMPIEZA CABINA AIRE ACONDICIONADO', 'Cabina UPS limpia', 0],
  [74, 'S3', 'RUIDO', 'Donde se encuentre el ruido (si aplica)', 1],
  [75, 'S3', 'REJILLAS DE VENTILACIÓN NO OBSTRUIDAS', 'Rejilla entre trafo e inversor', 0],
  [76, 'S3', 'NIVEL DE GAS SF6 EN CELDA', 'Manómetro SF6', 0],
  [77, 'S3', 'NIVEL DE ACEITE EN DGPT2', 'Nivel de aceite DGPT2', 0],
  [78, 'S3', 'CORRECCIÓN 1', 'Tras correctivo (si aplica)', 1],
  [79, 'S3', 'CORRECCIÓN 2', 'Tras correctivo (si aplica)', 1],
  [80, 'S3', 'CORRECCIÓN 3', 'Tras correctivo (si aplica)', 1],
  [81, 'S3', 'CORRECCIÓN 4', 'Tras correctivo (si aplica)', 1]
].map(([n, f, d, h, o]) => ({ n, f, d, h, opt: !!o }));

// Trimestral = formatos 3M; Semestral = 6M + 3M (los 4 formatos)
const TIPOS = {
  '3M': { nombre: 'Trimestral', formatos: ['V3', 'S3'] },
  '6M': { nombre: 'Semestral', formatos: ['V6', 'S6', 'V3', 'S3'] }
};
