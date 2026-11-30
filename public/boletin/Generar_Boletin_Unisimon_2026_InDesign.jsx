/* ============================================================================
 * EDICIONES UNIVERSIDAD SIMÓN BOLÍVAR — GENERADOR NATIVO ADOBE INDESIGN (.JSX)
 * Boletín de Gestión Editorial y Ciencia al Alcance de Todos · Año 1 · N.º 1 (2026)
 *
 * CÓMO USAR EN ADOBE INDESIGN (Windows o macOS):
 * 1. Abre Adobe InDesign -> Ventana > Utilidades > Scripts.
 * 2. Clic derecho en la carpeta "Usuario" -> "Mostrar en Explorador / Finder".
 * 3. Copia este archivo (.jsx) dentro de la carpeta "Scripts Panel".
 * 4. Haz doble clic sobre "Generar_Boletin_Unisimon_2026_InDesign.jsx" en InDesign:
 *    creará automáticamente el documento editable de 8 páginas tamaño Carta (US Letter),
 *    con Página Maestra, retícula de columnas, paleta institucional Unisimón,
 *    estilos de párrafo y todos los textos/cifras verificadas de 2026 listos para editar.
 * ============================================================================ */

#target indesign

(function () {
  app.scriptPreferences.measurementUnit = MeasurementUnits.POINTS;

  var doc = app.documents.add();
  var prefs = doc.documentPreferences;
  prefs.pageWidth = "612pt";   // 8.5 in (US Letter)
  prefs.pageHeight = "792pt";  // 11.0 in (US Letter)
  prefs.facingPages = false;
  prefs.pagesPerDocument = 8;

  // Márgenes editoriales uniformes
  for (var p = 0; p < doc.pages.length; p++) {
    var mp = doc.pages[p].marginPreferences;
    mp.top = 54;
    mp.bottom = 48;
    mp.left = 42;
    mp.right = 42;
    mp.columnCount = 2;
    mp.columnGutter = 18;
  }

  function addColor(name, c, m, y, k) {
    var col = doc.colors.itemByName(name);
    if (!col.isValid) {
      col = doc.colors.add({
        name: name,
        model: ColorModel.PROCESS,
        space: ColorSpace.CMYK,
        colorValue: [c, m, y, k]
      });
    }
    return col;
  }

  var colVerdeOscuro = addColor("USB_Verde_Bosque", 90, 30, 95, 45);
  var colVerdeInst   = addColor("USB_Verde_Principal", 86, 12, 95, 2);
  var colOro         = addColor("USB_Oro_AltaCalidad", 20, 35, 85, 5);
  var colAzulCaribe  = addColor("USB_Azul_Profundo", 95, 72, 30, 35);
  var colTurquesa    = addColor("USB_Turquesa", 85, 20, 35, 5);
  var colGrisTexto   = addColor("USB_Gris_Texto", 70, 60, 55, 45);
  var colFondoSuave  = addColor("USB_Fondo_Claro", 4, 2, 3, 0);

  function makeStyle(name, size, leading, color, bold) {
    var st = doc.paragraphStyles.itemByName(name);
    if (!st.isValid) st = doc.paragraphStyles.add({ name: name });
    st.pointSize = size;
    st.leading = leading;
    st.fillColor = color;
    try {
      st.appliedFont = bold ? "Arial\tBold" : "Arial\tRegular";
    } catch (e) {}
    return st;
  }

  var stKicker = makeStyle("01_Antetitulo_Seccion", 8.5, 11, colVerdeInst, true);
  var stH1     = makeStyle("02_Titular_Pagina", 20, 24, colVerdeOscuro, true);
  var stH2     = makeStyle("03_Subtitulo_Bloque", 12, 15, colAzulCaribe, true);
  var stBody   = makeStyle("04_Cuerpo_Editorial", 9.8, 14, colGrisTexto, false);
  var stKpi    = makeStyle("05_Cifra_Impacto", 24, 26, colVerdeInst, true);

  // Configurar Página Maestra A-Master (Cabezote y Folio en páginas interiores)
  var master = doc.masterSpreads.item(0).pages.item(0);
  var headerLine = master.graphicLines.add();
  headerLine.geometricBounds = [40, 42, 40, 570];
  headerLine.strokeWeight = 0.6;
  headerLine.strokeColor = colVerdeInst;

  var headerTf = master.textFrames.add({
    geometricBounds: [24, 42, 38, 570],
    contents: "BOLETÍN DE GESTIÓN EDITORIAL Y CIENCIA AL ALCANCE DE TODOS · EDICIONES UNISIMÓN   |   AÑO 1 · N.º 1 · BALANCE 2026"
  });
  headerTf.parentStory.pointSize = 7.5;
  headerTf.parentStory.fillColor = colGrisTexto;

  var footerLine = master.graphicLines.add();
  footerLine.geometricBounds = [754, 42, 754, 570];
  footerLine.strokeWeight = 0.5;
  footerLine.strokeColor = colGrisTexto;

  var footerTf = master.textFrames.add({
    geometricBounds: [758, 42, 776, 570],
    contents: "Universidad Simón Bolívar · Barranquilla y Cúcuta · Acceso Abierto en bonga.unisimon.edu.co\tPág. " + SpecialCharacters.AUTO_PAGE_NUMBER + " / 08"
  });
  footerTf.parentStory.pointSize = 8;
  footerTf.parentStory.fillColor = colGrisTexto;

  // Portada sin página maestra interior
  var p1 = doc.pages.item(0);
  p1.appliedMaster = NothingEnum.NOTHING;
  var bgCover = p1.rectangles.add({ geometricBounds: [0, 0, 792, 612] });
  bgCover.fillColor = colVerdeOscuro;
  bgCover.strokeWeight = 0;

  var topBand = p1.rectangles.add({ geometricBounds: [0, 0, 76, 612] });
  topBand.fillColor = doc.swatches.itemByName("Paper");
  topBand.strokeWeight = 0;

  var goldRule = p1.rectangles.add({ geometricBounds: [76, 0, 81, 612] });
  goldRule.fillColor = colOro;
  goldRule.strokeWeight = 0;

  var coverTitle = p1.textFrames.add({
    geometricBounds: [140, 48, 360, 564],
    contents: "AÑO 1 · N.º 1 · EDICIÓN ESPECIAL BALANCE 2026 · PERIODICIDAD SEMESTRAL\r\rBoletín de Gestión Editorial y Ciencia al Alcance de Todos\r\rEdiciones Universidad Simón Bolívar · Barranquilla y Cúcuta\rMemoria ejecutiva de impacto científico, libros en acceso abierto gratuito en Bonga, integridad académica y formación editorial."
  });
  coverTitle.parentStory.fillColor = doc.swatches.itemByName("Paper");
  coverTitle.parentStory.paragraphs.item(0).pointSize = 9;
  coverTitle.parentStory.paragraphs.item(2).pointSize = 30;
  coverTitle.parentStory.paragraphs.item(2).leading = 34;
  coverTitle.parentStory.paragraphs.item(4).pointSize = 12;
  coverTitle.parentStory.paragraphs.item(5).pointSize = 11;

  var kpiTexts = [
    "269\rPAPERS SCOPUS 2026\rMáximo histórico (+31,9 % vs. 2024)",
    "87\rAPOYOS APC 2026\r95,4 % en Q1/Q2 · $684,32M COP",
    "551\rLIBROS SELLO USB\r473 libres en Bonga (85,8 %)",
    "126\rAUDITORÍAS COMPILATIO\r97,6 % similitud <= 20 % (media 5,9 %)"
  ];
  for (var k = 0; k < 4; k++) {
    var x1 = 48 + k * 132;
    var card = p1.rectangles.add({ geometricBounds: [390, x1, 500, x1 + 122] });
    card.fillColor = colVerdeInst;
    card.strokeColor = colOro;
    card.strokeWeight = 0.75;
    var tfK = p1.textFrames.add({ geometricBounds: [402, x1 + 10, 492, x1 + 114], contents: kpiTexts[k] });
    tfK.parentStory.fillColor = doc.swatches.itemByName("Paper");
    tfK.parentStory.paragraphs.item(0).pointSize = 22;
    tfK.parentStory.paragraphs.item(1).pointSize = 8;
    tfK.parentStory.paragraphs.item(2).pointSize = 8;
  }

  var coverHighlight = p1.textFrames.add({
    geometricBounds: [530, 48, 720, 564],
    contents: "HITO CARIBEÑO · FILSAI 2026 (SAN ANDRÉS ISLAS)\rÚnica universidad del Caribe con stand institucional propio (16–20 sept. 2026 · Jorge Navarro Beltrán y Jair Padilla García), democratizando la ciencia con descarga gratuita por QR sin venta comercial.\r\rFORMACIÓN Y CULTURA CIENTÍFICA\rEscuela de Editoras y Editores (51 participantes 2024–2026 · Pasantía PEC 58 h) · 3.ª Jornada Científica (204 asistentes) · 137 Mentorías."
  });
  coverHighlight.parentStory.fillColor = doc.swatches.itemByName("Paper");
  coverHighlight.parentStory.pointSize = 10.5;
  coverHighlight.parentStory.leading = 14.5;

  // Contenido estructurado para páginas 02 a 08
  var sections = [
    {
      kicker: "SECCIÓN 01 · PRESENTACIÓN INSTITUCIONAL",
      title: "Ciencia abierta, rigurosa y sin barreras comerciales desde las regiones",
      body: "Por Jorge Armando Navarro Beltrán (Jefe del Departamento de Publicaciones)\r\rEl cierre de 2026 marca un récord histórico con 269 artículos y revisiones indexados en Scopus (+31,9 % frente a 2024). Ediciones Universidad Simón Bolívar reafirma su filosofía institucional: no comercializamos libros; democratizamos la ciencia poniéndola al alcance gratuito de todos mediante el Repositorio Institucional Bonga (473 de 551 obras en acceso libre).\r\rINDICADORES CLAVE 2026:\r• Producción Scopus: 269 publicaciones (1.453 en 2020–2026)\r• Fondo APC 2026: 87 artículos aprobados ($684,32M COP sobre bolsa de $700M · 95,4 % Q1/Q2)\r• Traducciones ENAGO: 22 manuscritos (158.031 palabras · USD 15.990,17 · 100 % Q1/Q2)\r• Integridad Compilatio Magister+: 126 documentos auditados (97,6 % <= 20 %, media 5,92 %)\r• Certificados y Avales Minciencias 2024: 48 expedidos para 32 investigadores"
    },
    {
      kicker: "SECCIÓN 02 · SELLO EDITORIAL, BONGA Y FILSAI 2026",
      title: "551 obras históricas y presencia única del Caribe en FILSAI San Andrés",
      body: "NOVEDADES EDITORIALES PUBLICADAS 2026 (CÁMARA COLOMBIANA DEL LIBRO):\r1. Puentes de conocimiento: cooperación binacional Colombia–Ecuador (ISBN 978-628-7852-18-1)\r2. Gobierno y gobernanza de la educación superior en Iberoamérica — 17 capítulos (ISBN 978-628-7852-13-6)\r3. Salud Renal Poblacional. Estrategia cardio-reno-metabólica (ISBN 978-628-7852-20-4)\r4. Del conflicto armado hacia la paz en el nor-oriente colombiano (ISBN 978-628-7852-15-0)\r5. Modelos filosóficos y éticos: una mirada crítica (ISBN 978-628-7852-16-7)\r\rCRÓNICA ESPECIAL FILSAI 2026 (16–20 septiembre 2026):\rBajo el lema «Sii Ina Wii – Mar adentro, mirar dentro» (Barbados país invitado), Unisimón fue la única universidad del Caribe colombiano con stand propio (Jorge Navarro Beltrán y Jair Padilla García), entregando descarga abierta por QR desde Bonga."
    },
    {
      kicker: "SECCIÓN 03 · REVISTAS CIENTÍFICAS E IMPACTO SCOPUS",
      title: "Récord de 269 publicaciones en Scopus y 5 revistas Diamante ($0 APC)",
      body: "EVOLUCIÓN SCOPUS UNISIMÓN (BARRANQUILLA + CÚCUTA):\r2020: 226 | 2021: 165 | 2022: 161 | 2023: 169 | 2024: 204 | 2025: 259 | 2026: 269 (Total: 1.453).\r\rPORTAFOLIO DE LAS 5 REVISTAS CIENTÍFICAS INSTITUCIONALES (GOOGLE SCHOLAR / SCOPUS / PUBLINDEX):\r• Psicogente — Índice h: 60 | Scopus Q4 | Publindex C (Wilmar Pineda / Heidy Borja)\r• Educación y Humanismo — Índice h: 47 | Scopus Q3 | Publindex B (Yurley Hernández / Jair Padilla)\r• Desarrollo Gerencial — Índice h: 32 | Publindex B (Ronald Prieto / Yessica Muñoz)\r• Justicia — Índice h: 31 | Scopus Q2 | Publindex B (Sandra Díaz Rincón)\r• Investigación e Innovación en Ingenierías — Índice h: 25 | Publindex B (Paola Sánchez / Alejandro Corrales)"
    },
    {
      kicker: "SECCIÓN 04 · APOYO A PUBLICACIÓN DE ÉLITE (APC & ENAGO)",
      title: "Fondo APC Multi-Divisa ($684,32M COP) y 158.031 palabras traducidas en ENAGO",
      body: "FONDO INSTITUCIONAL DE PAGOS APC 2026 (Líder: Fernando Alberto Peñaranda):\r• Bolsa preliminar 2026: $700.000.000 COP (97,8 % comprometido)\r• Pagado en firme (72 artículos con TRM oficial fecha de pago + BCE): $553.087.773 COP\r• Autorizados en giro próxima semana (15 artículos · TRM proy. $3.708,50/USD): $131.229.205 COP\r• Distribución cuartílica 2026: 47 Q1 (54,0 %), 36 Q2 (41,4 %), 4 Q3 (4,6 %) -> 95,4 % Alto Impacto\r• Histórico 2020–2026: 401 artículos aprobados por $2.983.521.078 COP (CHF, USD, EUR, GBP, COP)\r\rPROGRAMA DE TRADUCCIÓN Y EDICIÓN CIENTÍFICA ENAGO (UNISIL):\r• 22 manuscritos atendidos en 2026 | 158.031 palabras | USD 15.990,17\r• 100 % dirigidos a cuartiles superiores (14 en Q1 y 8 en Q2)"
    },
    {
      kicker: "SECCIÓN 05 · INTEGRIDAD CIENTÍFICA Y AVALES MINCIENCIAS",
      title: "126 auditorías en Compilatio Magister+ y 48 avales Minciencias con QR",
      body: "CONTROL DE SIMILITUD E IA RESPONSABLE (COMPILATIO MAGISTER+):\r• 126 documentos únicos revisados (90 artículos, 29 tesis doctorales/maestría, 6 trabajos, 1 capítulo)\r• 97,6 % de cumplimiento (<= 20 % similitud) con media institucional del 5,92 %\r• Equipo revisor: Juan Fernando Piñerez (54), Alejandro Corrales (35), Yessica Muñoz (23), Heidy Borja (8), Jair Padilla (6)\r\rSISTEMA DIGITAL DE CERTIFICADOS Y AVALES MINCIENCIAS 2024:\r• 48 certificaciones tramitadas para 32 investigadores (32 Sello Propio y 16 Editorial Externa)\r• Verificación pública con código QR inmutable USB-2026-XXXXXX"
    },
    {
      kicker: "SECCIÓN 06 · FORMACIÓN EDITORIAL, JORNADAS Y MENTORÍAS",
      title: "Escuela de Editoras y Editores (PEC), 3.ª Jornada (204 asistentes) y 137 Mentorías",
      body: "ESCUELA DE EDITORAS Y EDITORES («Donde el saber también se edita»):\r• Articulada con Semilleros SI2 mediante la Pasantía Editorial Científica (PEC: 58 horas, 30 puntos Élite)\r• Consolidado 2024–2026: 48 estudiantes inscritos + 3 docentes invitados (21 certificados + 15 en PEC 2026-2 con PPA 4,40)\r\r3.ª JORNADA DE FORTALECIMIENTO DE LA INVESTIGACIÓN (18–19 JUNIO 2026):\r• 204 participantes consolidados (161 Barranquilla + 43 Cúcuta), 169 certificados y 91,8 % de satisfacción\r\rMENTORÍAS CIENTÍFICAS:\r• 137 sesiones registradas (119 completadas) acompañando a 87 investigadores y 24 grupos"
    },
    {
      kicker: "SECCIÓN 07 · FINANZAS DATAWAVE, EQUIPO Y CONTRAPORTADA",
      title: "Ejecución responsable ($1.285,99M COP), talento humano y horizonte 2027-I",
      body: "EJECUCIÓN PRESUPUESTAL DATAWAVE 2026 (CENTRO DE COSTO 340201008):\r• Presupuesto total aprobado: $1.995.763.556 COP | Ejecutado Ene–Nov: $1.285.994.925 COP (64,4 %)\r• Rubro 52111901 Publicaciones: $576,89M ejecutados | Funcionamiento: $619,32M | Personal: $666,67M\r• 25 órdenes de compra en 2026 y 45 proveedores especializados registrados\r\rEQUIPO DEPARTAMENTO DE PUBLICACIONES (BARRANQUILLA Y CÚCUTA):\rJorge Navarro Beltrán, Yessica Muñoz Reyes, Juan Fernando Piñeres Pérez, Jair Padilla García, Heidy Borja Vargas, Sharon Benítez Ayala, Alejandro Corrales Barrera, Juan Manuel Arenas Perdomo, Danilo Valenzuela Luna, Fernando Peñaranda, Wendy Almendrales, Fanny Ortega y Lizyany Coronado.\r\rPRÓXIMA EDICIÓN: Año 2 · N.º 2 · Junio 2027 (Cierre Pasantía PEC y registro ISSN del Boletín)."
    }
  ];

  for (var i = 0; i < sections.length; i++) {
    var pg = doc.pages.item(i + 1);
    var sec = sections[i];

    var tfHead = pg.textFrames.add({
      geometricBounds: [58, 42, 132, 570],
      contents: sec.kicker + "\r" + sec.title
    });
    tfHead.parentStory.paragraphs.item(0).appliedParagraphStyle = stKicker;
    tfHead.parentStory.paragraphs.item(1).appliedParagraphStyle = stH1;

    var tfBody = pg.textFrames.add({
      geometricBounds: [144, 42, 736, 570],
      contents: sec.body
    });
    tfBody.textFramePreferences.textColumnCount = 2;
    tfBody.textFramePreferences.textColumnGutter = 18;
    tfBody.parentStory.appliedParagraphStyle = stBody;
  }

  alert("¡Boletín Editorial Unisimón 2026 (8 páginas US Letter) generado con éxito en Adobe InDesign!");
})();
