import { es as clientMessages } from "./messages/client.ts";

/**
 * The whole dictionary. Client components import `es` from `./messages/client.ts` (the slice they
 * can reach), so the rest of the dictionary stays out of the client bundle; this module composes the
 * slice with the server-only namespaces and stays the single typed source for server code.
 */
export const es = {
  ...clientMessages,
  consumo: {
    keyBefore: "Te quedan",
    keyAfter: "antes del corte de seguridad",
    keyMonth: (month: string) => `(presupuesto de ${month})`,
    cutReached: "Se alcanzó el corte de seguridad de este mes.",
    syntheticBadge: "Datos de prueba",
    rule: {
      title: "La regla",
      description:
        "Cuánto del límite mensual está comprometido. Las marcas están en porcentaje del límite.",
      label: (pct: string, parts: string) => `Comprometido ${pct} del límite mensual. ${parts}`,
      part: (label: string, amount: string) => `${label}: ${amount}`,
      zeroLimit: "El límite mensual informado es cero: no se calcula un porcentaje.",
      unavailable: (unavailable: string) =>
        `${unavailable}: la API no informó el límite o el gasto del mes.`,
      over: "El gasto comprometido supera el límite: la barra se muestra llena.",
      cutoffBeyondLimit: "El corte de seguridad informado no es menor que el límite.",
      tickLabel: (pct: string) => `${pct} %`,
      cutTick: (pct: string) => `Corte de seguridad (${pct} %)`,
      limitTick: "Límite (100 %)",
      ticksLegend: "Marcas",
    },
    ledger: {
      title: "El libro",
      caption:
        "Importes calculados con el uso informado y las tarifas versionadas, no la factura del proveedor.",
      concept: "Concepto",
      month: (month: string) => `Mes (${month})`,
      day: (day: string) => `Día (UTC ${day})`,
      settled: "Con uso informado",
      estimated: "Estimado",
      pending: "Pendiente",
      limit: "Límite",
      cutoff: "Corte de seguridad",
      remaining: "Restante",
      notReported: "No informado por la API",
      unavailable: (unavailable: string) =>
        `${unavailable}: el libro necesita el presupuesto del mes y la API no lo informó.`,
    },
    windows: {
      title: "Ventanas de medición",
      description:
        "Lo que midió la API en cada ventana. Una cifra ausente se muestra como no disponible, no como cero.",
      tabs: "Ventana de medición",
      tab: (hours: number) =>
        hours === 24 ? "24 h" : hours % 24 === 0 ? `${hours / 24} días` : `${hours} h`,
      outcomes: "Cómo terminaron",
      failures: "Fallos por código",
      share: (count: string, pct: string) => `${count} (${pct})`,
      p50p95: (p50: string, p95: string) => `p50 ${p50} · p95 ${p95}`,
      typicalSlow: (typical: string, slow: string) => `${typical} / ${slow}`,
      technical: "Detalle técnico (percentiles)",
      technicalFirstText: "Primer texto (TTFT)",
      technicalFullReply: "Respuesta completa",
      tokens: "Tokens",
      latency: "Tiempos",
      tokenInput: "Entrada",
      tokenCached: "En caché",
      tokenOutput: "Salida",
      tokenReasoning: "Razonamiento",
    },
    projection: {
      sentence: (amount: string) =>
        `Al ritmo de los últimos 7 días llegarías a unos ${amount} este mes.`,
      estimate: "Estimación",
      note: "Supone que los días que faltan gastan lo mismo que el promedio reciente. No es una factura ni un compromiso.",
    },
  },
  catalogo: {
    ficha: "Ficha del catálogo",
    fixtureBadge: "Datos de prueba",
    noContent: "Solo el estado del catálogo: su contenido no se muestra aquí.",
    state: {
      missing: "El catálogo no está disponible",
      missingBody: (failure: string) =>
        `No hay un catálogo válido activo, así que el asistente no puede responder. ${failure}`,
      stale: "Los precios están vencidos",
      staleBody: "El asistente no los cita hasta que se verifiquen de nuevo.",
      syncFailed: "El último intento de sincronizar falló",
      syncFailedBody: (code: string) =>
        `Código ${code}. El asistente sigue con el catálogo activo; los precios vencen igual si no se verifican.`,
      lastFailure: (code: string) => `Último error: ${code}.`,
    },
    expiry: {
      before: "Los precios caducan en",
      pastBefore: "Los precios caducaron hace",
      unverified: "Los precios figuran sin verificar",
      missing: (unavailable: string) =>
        `${unavailable}: sin un catálogo válido no hay precios que caduquen.`,
      unavailable: (unavailable: string) =>
        `${unavailable}: faltan la fecha de verificación o la ventana de precios.`,
      duration: (days: number, hours: number, minutes: number) =>
        days > 0
          ? `${days} d ${hours} h`
          : hours > 0
            ? `${hours} h ${minutes} min`
            : `${Math.max(minutes, 1)} min`,
    },
    term: {
      status: "Estado",
      origin: "Origen",
      revision: "Revisión",
      sha: "Huella (sha256)",
      verified: "Verificado",
      activated: "Activado",
      lastAttempt: "Último intento",
      lastError: "Último error",
      products: "Productos",
      documents: "Documentos",
    },
    copy: (what: string) => `Copiar ${what}`,
    copied: "Copiado",
    copyFailed: "No se pudo copiar; selecciona el texto y cópialo a mano.",
    timeline: {
      title: "Línea de tiempo",
      description:
        "Cuándo se generó, verificó y activó el catálogo, y el último intento de sincronizarlo.",
      generated: "Generado",
      verified: "Verificado",
      activated: "Activado",
      attempt: "Último intento",
      nowNote: "La línea de puntos marca el momento de esta lectura.",
      label: (items: string) => `Línea de tiempo del catálogo: ${items}`,
      item: (label: string, when: string) => `${label}: ${when}`,
      none: (unavailable: string) =>
        `${unavailable}: la API no informó ninguna fecha del catálogo.`,
      missing: (labels: string) => `Sin fecha: ${labels}.`,
    },
  },
  charts: {
    asTable: "Ver como tabla",
    gapLegend: "Sin dato",
    atLeast: (value: string) => `≥ ${value}`,
    summary: (days: number, peak: string | null, missing: number) =>
      `${days} ${days === 1 ? "día" : "días"}.${peak ? ` Máximo: ${peak}.` : ""}${
        missing > 0 ? ` ${missing} sin dato (rayado, no es cero).` : ""
      }`,
    heatRange: (from: number, to: number) => `${from} a ${to}`,
    heatWithheld: "Reservado: valor no publicado",
    heatEmpty: "Sin registro visible",
  },
  audit: {
    title: "Auditoría",
    description: "Quién invitó, revocó o quitó accesos, y cuándo.",
    appendOnly: "Estos eventos solo se agregan, nunca se editan.",
    open: "Ver la auditoría",
    back: "Volver a Accesos",
    deleted: "cuenta eliminada",
    system: "el sistema",
    filters: {
      label: "Filtrar la auditoría",
      action: "Acción",
      anyAction: "Todas",
      who: "Quién (e-mail)",
      from: "Desde",
      to: "Hasta",
      apply: "Filtrar",
      clear: "Quitar filtros",
    },
    actions: {
      invitationCreated: "Invitación creada",
      invitationRevoked: "Invitación revocada",
      invitationAccepted: "Invitación aceptada",
      memberRemoved: "Acceso quitado",
    },
    sentence: {
      invitationCreated: (actor: string, subject: string) =>
        `${actor} creó una invitación para ${subject}`,
      invitationRevoked: (actor: string, subject: string) =>
        `${actor} revocó la invitación de ${subject}`,
      invitationAccepted: (_actor: string, subject: string) => `${subject} aceptó su invitación`,
      memberRemoved: (actor: string, subject: string) => `${actor} quitó el acceso de ${subject}`,
    },
    list: "Eventos",
    empty: "Todavía no hay eventos. Aparecen cuando alguien invita, revoca o quita un acceso.",
    emptyFiltered: "Ningún evento coincide con los filtros.",
    older: "Eventos anteriores",
    newest: "Volver a los más recientes",
    exportCsv: "Descargar CSV",
    exportNote: "El CSV incluye nombres y es solo para propietarios.",
    truncated: (count: number) =>
      `Exportación incompleta: solo los ${count} eventos más recientes que coinciden.`,
    detail: { at: "Fecha (UTC)", actor: "Quién", subject: "Sobre", ids: "Identificadores" },
  },
  analytics: {
    title: "Actividad del sitio",
    localSuffix: "· prueba local",
    productionSuffix: "· producción",
    badge: {
      synthetic: "Datos de prueba (sintéticos)",
      production: "Clasificados como producción por la API",
      unknown: "Sin clasificación de datos",
    },
    syntheticData: "Datos sintéticos.",
    productionData: "Datos clasificados como producción por la API.",
    unclassifiedData: "Sin clasificación de datos disponible.",
    reportScope:
      "Son eventos recibidos, no personas, visitas únicas ni conversiones. Esta vista no activa la recopilación ni verifica el despliegue del colector.",
    coverage: "Solo eventos recibidos; no son personas, pedidos ni conversión",
    filtersTitle: "Filtros",
    filtersDescription:
      "Cada filtro es un enlace: cambia la dirección y se lee de nuevo el informe.",
    filters: {
      period: "Período (UTC)",
      day: "Día",
      week: "Semana (lunes)",
      month: "Mes",
      interval: "Intervalo",
      current: "Actual, parcial",
      previous: "Anterior",
      twoBefore: "Dos anteriores",
      page: "Página",
      allPages: "Todas",
      home: "Inicio",
      phoneticGraphism: "Grafismo Fonético",
      section: "Sección",
      allSections: "Todas",
      viewport: "Ancho de pantalla",
      allViewports: "Todos",
      mobile: "Menos de 768 px",
      tablet: "768 a 1023 px",
      desktop: "1024 px o más",
    },
    status: {
      disabledTitle: "La lectura de actividad está desactivada",
      disabled: "Lectura de analítica desactivada. No hay un informe disponible.",
      disabledNote:
        "Es el ajuste por defecto: mientras esté desactivada no se lee ningún dato privado. Quien administra el servicio puede activarla de forma explícita.",
      unavailableTitle: "No se pudo leer la actividad",
      unavailable:
        "No disponible. No se pudo obtener un informe válido; no se muestran ceros en su lugar.",
      unavailableNote: "Vuelve a intentarlo en unos minutos.",
    },
    receivedEvents: "Eventos recibidos",
    metricsLabel: "Totales del intervalo",
    pageViews: "Visitas de página",
    sectionViews: "Vistas de sección",
    pointerClicks: "Clics públicos",
    pointerClicksHint: "Solo clics de puntero; no incluye activaciones por teclado.",
    noEvents: "Sin eventos",
    noReceivedEvents:
      "No hay eventos recibidos para esta selección. Esto no demuestra que el sitio no tuvo tráfico.",
    currentInterval: "Intervalo actual parcial.",
    pastInterval: "Intervalo calendario anterior.",
    noRecords: "Sin registros",
    intervalDescription: (start: string, end: string, interval: string) =>
      `${start} a ${end}, fin excluido. ${interval}`,
    observedEvents: (first: string, last: string) =>
      `Primer evento recibido: ${first}. Último: ${last}. No indica cuándo se activó el canal ni su disponibilidad.`,
    daily: {
      title: "Por día",
      description:
        "Días UTC del intervalo. El informe solo trae filas de días con eventos: un día rayado no tuvo eventos recibidos y no se dibuja como cero.",
      gap: "Sin eventos recibidos",
      measure: "Medida",
      chart: (measure: string) => `${measure} por día`,
      caption: (measure: string) => `${measure} por día UTC; sin estimaciones de personas.`,
      head: "Día UTC",
      empty: "No hay días con eventos para dibujar.",
    },
    eventsByCountry: "Eventos por país",
    countryCollectionDisabled:
      "Configuración actual: país desactivado. Puede haber agregados históricos con país. No informa nacionalidad ni ubicación personal.",
    countryCollectionProxy:
      "Configuración actual: cabecera de proxy confiable. Esta vista no verifica el proxy ni la procedencia de cada evento. No informa nacionalidad ni ubicación personal.",
    countryCollectionOff:
      "El país está desactivado en la configuración actual: no hay filas que mostrar.",
    countryLabel: "Eventos por grupo de país",
    countryCaption: "Suma de los tres tipos de eventos, no solo vistas de página.",
    group: "Grupo",
    events: "Eventos",
    shareOfEvents: "Parte del total",
    unknownCountry: "País no informado",
    withheldCountries: "Grupos reservados (menos de 3 por país)",
    clickGrid: "Cuadrícula agregada de clics",
    clickGridDescription:
      "8 × 8 celdas de la sección; solo se publican celdas con al menos 3 clics. Una celda sin número puede no tener clics o estar reservada; nunca se dibuja como cero.",
    selectGrid: "Elige una página y una sección concretas para ver la cuadrícula.",
    gridEmpty: "No se recibieron clics en esta sección durante el intervalo.",
    gridWithheldOnly: "Hay clics, pero ninguna celda llega a 3: no se muestran.",
    gridWithheldNote:
      "Hay más clics en celdas con menos de 3 por celda: no se muestran ni se cuentan aquí. El informe no dice en qué celdas están.",
    withheldPerCell: "menos de 3 por celda",
    gridCaption: "Solo celdas publicadas; coordenadas enteras de 0 a 7.",
    gridCell: "Celda (columna, fila)",
    gridCounts: (visible: string, withheld: string, unselected: string) =>
      `Clics visibles: ${visible} · Reservados: ${withheld} · Sin cuadrícula seleccionada: ${unselected}.`,
    sections: {
      hero: "Portada",
      leer: "Leer",
      bebe: "Bebé",
      preguntas: "Preguntas",
      incluye: "Qué incluye",
      metodo: "Método",
    } as Record<string, string>,
  },
  operations: {
    ...clientMessages.operations,
    catalog: {
      title: "Catálogo",
      active: "Activo",
      noValidCatalog: "Sin catálogo válido",
      remoteSnapshot: "Instantánea remota (no verifica despliegue)",
      bundledSnapshot: "Instantánea empaquetada",
      noSyncError: "Ninguno registrado",
    },
    daily: {
      runsChart: "Ejecuciones por día",
      runsTable: "Ejecuciones por resultado y día (UTC)",
      costTable: "Costo por tipo y día (UTC)",
      costChart: "Costo por día (US$)",
      navLabel: "Actividad",
      title: "Actividad diaria",
      description: "Solo días con registros; un día ausente no se interpreta como cero.",
      singleReading: "Hay una sola lectura diaria: se muestra como tabla, sin tendencia.",
      tableLabel: "Actividad diaria en tabla",
      tableCaption: "Ejecuciones, costo y tokens por día (UTC)",
      dayUtc: "Día (UTC)",
      tokenTotals: "Tokens entrada / salida",
      noReadings: (unavailable: string) => `${unavailable}: todavía no hay días con registros.`,
    },
    budget: {
      confirmed: "Con uso informado",
      estimated: "Estimado",
      pending: "Pendiente",
      limit: "Límite",
      ratesAndStatuses: "Tarifas y estados del gasto",
      statusDescription:
        "Con uso informado (confirmado en el ledger): costo estimado desde los tokens reportados. Estimado: uso desconocido; se conserva la reserva de peor caso. Pendiente: reservas de ejecuciones en curso. Ninguno es un importe reconciliado con la factura.",
      notInvoice: "No es la factura del proveedor:",
      billingPanel: "contrástala con el panel de facturación de OpenAI.",
      noReading: (unavailable: string) =>
        `${unavailable}: la API no informó el estado del presupuesto.`,
      rates: (
        revision: string,
        model: string,
        input: string,
        cachedInput: string,
        cacheWrite: string,
        output: string,
      ) =>
        `Estimaciones calculadas con las tarifas «${revision}» (${model}): entrada ${input}, en caché ${cachedInput}, escritura de caché ${cacheWrite} y salida (incluye razonamiento) ${output} por millón de tokens.`,
      noRates: (unavailable: string) =>
        `Tarifas de estimación: ${unavailable}. Las cifras no son la factura del proveedor.`,
    },
    title: "Estado del asistente",
    sectionsLabel: "Secciones del estado",
    diagnosticsTitle: "Diagnóstico técnico y configuración",
    diagnosticsDescription:
      "Lecturas opcionales del proceso y del servicio; no acreditan disponibilidad del proveedor.",
    readingDates: (since: string, generated: string) =>
      `Métricas registradas desde: ${since}. Resumen generado por la API el ${generated}.`,
    service: {
      title: "Servicio",
      model: "Modelo",
      reasoningEffort: "Esfuerzo de razonamiento",
      provider: "Proveedor",
      environment: "Entorno",
      revision: "Revisión",
      startedAt: "En marcha desde",
    },
    unavailableReading: {
      notConfigured: "El backoffice no tiene configurada la conexión privada con la API.",
      unreachable: "La API no respondió a tiempo.",
      rejected: "La API rechazó la lectura (credencial o servicio).",
      invalid: "La API respondió con datos que no cumplen el contrato.",
    },
    refresh: "Actualizar lectura",
    metricsUnavailable: "Métricas no disponibles",
    syntheticTitle: "Datos sintéticos (fixture).",
    syntheticDescription:
      "La API usa el proveedor de prueba: las cifras de uso y costo no representan consumo real de OpenAI.",
    readingDescription: (date: string) =>
      `Lectura del ${date}. Sin contenido de conversaciones: solo agregados operativos.`,
    unavailableDescription: (reason: string) =>
      `${reason} Ningún valor se muestra como cero por esto.`,
    usageTitle: "Consumo",
  },
  resumen: {
    title: "Resumen",
    stamp: {
      ok: "Todo en orden",
      warn: "Atención",
      critical: "Requiere acción",
      unknown: "Sin lectura",
      caveat: "Estado declarado por la API en esta lectura, no un historial de uptime",
      caveatSentence: "Estado declarado por la API en esta lectura, no un historial de uptime.",
      aria: (label: string) => `Sello de estado: ${label}`,
    },
    greeting: { morning: "Buen día", afternoon: "Buenas tardes", night: "Buenas noches" },
    calm: "Todo tranquilo.",
    sentence: {
      canRespond: "puede responder",
      canRespondWithNotices: "puede responder, con avisos para revisar",
      cannotRespond: "no puede responder ahora",
      unknown: "No hay lectura suficiente para confirmar si el asistente responde.",
      lead: (answer: string) => `Hoy el asistente ${answer}.`,
      activity: (completed: string, accepted: string) =>
        `completó ${completed} de ${accepted} respuestas`,
      budget: (remaining: string, limit: string) => `te quedan ${remaining} de ${limit} este mes`,
      budgetNoLimit: (remaining: string) => `te quedan ${remaining} este mes`,
      withBoth: (activity: string, budget: string) =>
        `En las últimas 24 h ${activity} y ${budget}.`,
      withActivity: (activity: string) => `En las últimas 24 h ${activity}.`,
      withBudget: (budget: string) => `${budget.charAt(0).toUpperCase()}${budget.slice(1)}.`,
      noReadings: (unavailable: string) =>
        `Respuestas de las últimas 24 h y presupuesto del mes: ${unavailable}.`,
    },
    kpiLabel: "Indicadores de las últimas 24 horas",
    kpi: {
      completed: "Respuestas completadas 24 h",
      completedNote: (accepted: string) => `de ${accepted} aceptadas. No mide disponibilidad.`,
      budget: "Presupuesto que queda",
      budgetNote: (limit: string) => `de ${limit} este mes`,
      failures: "Fallos 24 h",
      failuresShare: (share: string) => `${share} de las aceptadas`,
      noAccepted: "Sin ejecuciones aceptadas",
      firstText: "Primer texto típico",
      firstTextNote: "Desde que la API acepta la pregunta.",
      meaning: "¿Qué significa?",
      meaningP50:
        "Tiempo típico: la mitad de las respuestas empezó a escribirse antes de este valor.",
      meaningP95: (value: string) =>
        `Casi siempre antes de ${value}: los casos lentos (1 de cada 20) tardan más.`,
    },
    review: {
      title: "Para revisar",
      empty: "Nada para revisar con la lectura actual.",
      refusing: (reason: string) => `El asistente no acepta preguntas: ${reason}`,
      failed: (count: string, one: boolean) =>
        `${count} ${one ? "respuesta falló" : "respuestas fallaron"} en las últimas 24 h`,
      failedLink: "Ver ejecuciones fallidas",
      catalogMissing: "El catálogo no está disponible",
      catalogStale: "Los precios del catálogo están vencidos y no se citan",
      pricesExpiring: (hours: number) => `Los precios del catálogo caducan en ${hours} h`,
      catalogLink: "Ver catálogo",
      budgetExhausted: "El presupuesto del mes se agotó",
      budget: (share: string) => `Llevas ${share} del presupuesto del mes`,
      budgetLink: "Ver consumo",
      notReady: "La API informa que no está preparada",
      notReadyLink: "Ver estado técnico",
      fixture: "Estás viendo datos de prueba, no de producción",
      tone: { critical: "Urgente", warn: "Atención", info: "Aviso" },
    },
    week: {
      title: "Últimos 7 días",
      description:
        "Ejecuciones completadas, fallidas, canceladas e interrumpidas por día UTC. Un día ausente no cuenta como cero.",
      none: "Todavía no hay días con registros.",
    },
    outcomes: {
      title: "Cómo terminaron",
      description: "Resultado de las ejecuciones de las últimas 24 h.",
      label: (parts: string) => `Cómo terminaron las ejecuciones: ${parts}`,
      part: (label: string, count: string, share: string) => `${label} ${count} (${share})`,
      none: "No hay ejecuciones en las últimas 24 h.",
      unavailableParts: (labels: string) => `Sin lectura de: ${labels}.`,
    },
    technicalId: "estado-tecnico",
    loading: "Cargando el resumen",
  },
  telemetry: {
    title: "Estado técnico",
    description: "Lectura opcional e independiente del resumen de negocio.",
    disabled: "La telemetría privada está desactivada o este productor todavía no la ofrece.",
    invalidSample: "No se pudo obtener una muestra técnica válida.",
    summaryStillAvailable:
      "El resumen de solicitudes y presupuesto sigue disponible si la API lo informa.",
    availabilityCaveat: "No se infiere que el servicio esté caído por la ausencia de esta lectura.",
    syntheticTitle: "Proveedor de prueba (fixture).",
    syntheticDescription:
      "La muestra informa HTTP y recursos del proceso; no acredita disponibilidad de OpenAI ni calidad del modelo.",
    readinessDescription:
      "Comprobación local de la API, independiente de que el asistente esté habilitado.",
    capacityDescription: "Capacidad simultánea configurada, no una garantía de rendimiento.",
    providerUnchecked: "Proveedor: sin comprobar",
    providerCaveat:
      "No se envían preguntas ni llamadas pagas para comprobarlo. Una API preparada no acredita que el modelo responda.",
    diagnosticsTitle: "Recursos, tráfico y exportación de trazas",
    processTitle: "Proceso y cgroup",
    processRss: "Memoria RSS del proceso",
    peakRss: "Pico RSS del proceso",
    cgroupMemory: "Memoria actual del cgroup",
    cgroupMemoryLimit: "Límite de memoria del cgroup",
    cgroupCpuLimit: "Límite de CPU del cgroup",
    cgroupPids: "PIDs actuales / límite",
    cgroupDescription:
      "El cgroup puede incluir otros procesos. Sus límites no son una reserva exclusiva del asistente; RSS y memoria del cgroup son métricas diferentes.",
    httpAndTraces: "HTTP y trazas",
    httpRequests: "Solicitudes HTTP",
    httpServerErrors: "Errores HTTP 5xx",
    httpInflight: "Solicitudes HTTP en curso",
    traceExport: "Exportación de trazas",
    traceExportEnabled: "Activada",
    traceExportDisabled: "Desactivada",
    traceSampling: "Muestreo configurado",
    traceExportCounts: "Exportaciones correctas / fallidas",
    traceLastExport: "Último intento de exportación",
    traceLastResult: "Resultado del último intento",
    traceExportSucceeded: "Correcto",
    traceExportFailed: "Fallido",
    sampleDescription: (date: string) =>
      `Muestra del ${date}. Es una observación puntual; no mide uptime del proveedor.`,
    apiReadiness: (status: string) => `API ${status}`,
    ready: "preparada",
    notReady: "no preparada",
    checkedAt: (date: string) => `Comprobada: ${date}`,
    activeRuns: (active: string, maximum: string) => `${active} / ${maximum} ejecuciones activas`,
    uptime: (duration: string) => `Proceso en marcha: ${duration}`,
    countersSince: (date: string) =>
      `Contadores desde ${date}: se reinician con el proceso. Los errores 5xx no incluyen fallos SSE enviados dentro de HTTP 200; consulta Solicitudes para los resultados del asistente. Las trazas son best effort, no un registro duradero.`,
  },
} as const;
