// ═══════════════════════════════════════════════════════════════════════════════
// INSTRUCTIVO OPERATIVO POR MÓDULO — Betangar ERP (estándar Maxware)
// Se inyecta automáticamente arriba de cada pantalla `.page.active` sin tocar app.js.
// ═══════════════════════════════════════════════════════════════════════════════
(function () {
  var GUIAS = {
    'p-dashboard': {
      titulo: 'Dashboard General',
      subtitulo: 'Vista ejecutiva en tiempo real de viajes, cobros, combustible, banco y alertas',
      proposito: 'Consolida los indicadores clave de la operación diaria: surtidas del día, alertas de documentos o deuda, saldo bancario, viajes ejecutados y utilidad real.',
      pasos: [
        'Revise primero las alertas fiscales, de vencimientos y el cotejo diario de combustible surtido.',
        'Verifique el avance de viajes ejecutados contra lo cobrado y el saldo bancario actual.',
        'Use el menú lateral para entrar al módulo específico donde necesite registrar o auditar.',
      ],
      responsables: 'Dirección General, Gerencia de Operaciones y Administración.',
    },
    'p-planilla': {
      titulo: 'Registro Diario (Planillas)',
      subtitulo: 'Fuente oficial de viajes por unidad para nómina, cobranza y combustible',
      proposito: 'Registra la planilla operativa oficial de viajes por camión y fecha. Todo cálculo de cobranza, nómina y rendimiento se apoya en estos registros.',
      pasos: [
        'Seleccione la fecha operativa (semana lunes a domingo) y la unidad correspondiente.',
        'Cargue los viajes realizados, chofer, ayudantes y observaciones reales de la jornada.',
        'Guarde la planilla y verifique la confirmación de guardado antes de pasar a la siguiente unidad.',
      ],
      responsables: 'Operaciones, Supervisión de Ruta y Administración.',
    },
    'p-historico': {
      titulo: 'Histórico de Planillas',
      subtitulo: 'Consulta, filtrado y exportación de jornadas registradas por fecha o camión',
      proposito: 'Permite auditar planillas de semanas o meses anteriores para verificar viajes, corregir inconsistencias autorizadas o respaldar cierres.',
      pasos: [
        'Filtre por rango de fechas, unidad o conductor.',
        'Revise el detalle de viajes y totales acumulados del período consultado.',
        'Exporte o imprima el resumen cuando necesite soporte administrativo.',
      ],
      responsables: 'Administración, Operaciones y Dirección.',
    },
    'p-reporte': {
      titulo: 'Cobranza / Alcaldía',
      subtitulo: 'Control de viajes facturables, ciclos de cobro y cuentas por cobrar',
      proposito: 'Resume los viajes ejecutados por ciclo para preparar relaciones de cobro, validar retenciones y controlar pagos recibidos.',
      pasos: [
        'Seleccione el ciclo o período a liquidar y verifique los viajes consolidados.',
        'Coteje el monto ejecutado contra facturas emitidas y pagos recibidos en banco.',
        'Emita el soporte de cobranza únicamente tras confirmar que todas las planillas del período están cerradas.',
      ],
      responsables: 'Administración y Dirección General.',
    },
    'p-banco': {
      titulo: 'Banco (BNC)',
      subtitulo: 'Estado de cuenta sincronizado, ingresos, egresos y conciliación bancaria',
      proposito: 'Muestra los movimientos reales de las cuentas bancarias para conciliar cobros de clientes, pagos a proveedores y nómina.',
      pasos: [
        'Seleccione la cuenta bancaria y verifique la fecha de última sincronización.',
        'Clasifique o concilie los ingresos y egresos pendientes contra sus comprobantes.',
        'Recuerde que un traslado interno entre cuentas propias no representa un gasto operativo.',
      ],
      responsables: 'Administración, Tesorería y Dirección.',
    },
    'p-informe': {
      titulo: 'Informe Financiero',
      subtitulo: 'Resumen consolidado de ingresos, costos, retenciones y resultado para socios',
      proposito: 'Presenta el estado financiero real de la empresa cruzando ingresos cobrados, costos operativos, nómina y obligaciones.',
      pasos: [
        'Seleccione el período o ciclo financiero que desea revisar.',
        'Verifique la coherencia entre cobros bancarios, costos por unidad y gastos generales.',
        'Imprima o exporte el informe oficial una vez validados todos los cierres del período.',
      ],
      responsables: 'Dirección General y Socios.',
    },
    'p-relacion': {
      titulo: 'Relación de Gastos',
      subtitulo: 'Detalle cronológico de egresos operativos, proveedores y caja chica',
      proposito: 'Permite revisar y auditar cada egreso por categoría, proveedor y unidad asignada.',
      pasos: [
        'Filtre por período, categoría o unidad para ubicar los gastos.',
        'Verifique que cada factura tenga proveedor, número de control y monto en USD/Bs correctos.',
        'Use el resumen para controlar desviaciones de costos por camión o departamento.',
      ],
      responsables: 'Administración y Dirección.',
    },
    'p-usd': {
      titulo: 'Control en Dólares (USD)',
      subtitulo: 'Conversión histórica con tasa BCV del día y comparativo multimoneda',
      proposito: 'Muestra las cifras expresadas en dólares aplicando la tasa BCV correspondiente a la fecha de cada operación para evitar distorsiones cambiarias.',
      pasos: [
        'Verifique que la tasa BCV diaria esté actualizada antes de cerrar reportes.',
        'Revise ingresos, egresos y saldos consolidados en USD.',
        'Compare períodos en moneda dura para evaluar la rentabilidad real.',
      ],
      responsables: 'Administración y Dirección.',
    },
    'p-nomina': {
      titulo: 'Nómina',
      subtitulo: 'Cálculo semanal de choferes, ayudantes, personal administrativo y descuentos',
      proposito: 'Calcula la relación de pago semanal (lunes a domingo) integrando viajes de planillas, sueldos base, bonos, préstamos y deducciones.',
      pasos: [
        'Confirme que todas las planillas y novedades de asistencia de la semana estén cargadas.',
        'Revise el monto calculado por empleado junto con préstamos o multas aplicadas.',
        'Apruebe y cierre la semana una vez verificado el cuadre exacto contra el pago bancario.',
      ],
      responsables: 'RRHH, Administración y Dirección.',
    },
    'p-asistencia': {
      titulo: 'Asistencia',
      subtitulo: 'Registro diario de entradas, salidas, inasistencias y novedades de personal',
      proposito: 'Controla el cumplimiento de jornada del personal operativo y administrativo con respaldo horario.',
      pasos: [
        'Filtre por fecha o trabajador para revisar marcajes de entrada y salida.',
        'Justifique o anote novedades (permisos, reposos, faltas) antes del cierre de nómina.',
        'Verifique que todo el personal activo tenga su marcaje completo.',
      ],
      responsables: 'RRHH y Supervisión de Operaciones.',
    },
    'p-fichaje': {
      titulo: 'Fichaje y Sitios',
      subtitulo: 'Configuración de puntos autorizados de marcaje y control de geocerca',
      proposito: 'Administra los sitios físicos y radios permitidos donde el personal puede registrar su asistencia con fotografía.',
      pasos: [
        'Verifique los sitios activos y sus coordenadas de ubicación.',
        'Ajuste el radio permitido únicamente bajo autorización administrativa.',
        'Compruebe que el enlace de fichaje funcione correctamente desde los teléfonos.',
      ],
      responsables: 'Administración y RRHH.',
    },
    'p-porteria': {
      titulo: 'Portería, Control de Planta y P.C.P.',
      subtitulo: 'Operación en 1 toque, bitácora paginada, cruces vivos con el ERP e informes ejecutivos',
      proposito: 'Centraliza el control físico de flota, visitas, contratistas, cisternas, energía, cercado perimetral y sistemas contra incendio, cruzando automáticamente con Checklists, Taller y Compras.',
      pasos: [
        'En «En Planta Ahora», registre en 1 toque movimientos de flota, ingresos de terceros/cisternas, eventos de energía/perímetro y rondas, y cierre salidas o contingencias desde los paneles activos.',
        'En «Bitácora y Filtros», busque registros de hoy o históricos por turno, categoría, unidad, vigilante o evidencia fotográfica en tabla paginada o matriz diaria.',
        'En «Análisis Operativo, Cruces ERP e Informes», audite descuadres con checklists y compras, revise cobertura 24h y emita informes profesionales en PDF o Excel multi-hoja.',
      ],
      responsables: 'Vigilancia / P.C.P., Operaciones, Taller y Dirección.',
    },
    'p-operativo': {
      titulo: 'Dashboard Operativo',
      subtitulo: 'Monitoreo diario de unidades en ruta, checklists y surtidas sin montos financieros',
      proposito: 'Ofrece a Operaciones una vista enfocada 100% en ejecución diaria: camiones activos, checklists completados y combustible en litros.',
      pasos: [
        'Revise qué unidades completaron su checklist de salida y llegada.',
        'Supervise el cotejo de combustible surtido y las coherencias con medición de regla.',
        'Atienda de inmediato cualquier falla reportada por choferes antes de despachar.',
      ],
      responsables: 'Jefe de Operaciones y Supervisores.',
    },
    'p-entregas': {
      titulo: 'Trazabilidad y Entregas',
      subtitulo: 'Seguimiento de entregas, despachos y constancias con respaldo',
      proposito: 'Documenta la entrega efectiva de materiales, insumos o servicios dejando evidencia auditable.',
      pasos: [
        'Registre o consulte la entrega indicando destinatario, fecha y detalle.',
        'Confirme la recepción con evidencia fotográfica o firma digital cuando aplique.',
        'Revise entregas pendientes de confirmación al final del día.',
      ],
      responsables: 'Operaciones y Almacén.',
    },
    'p-combustible': {
      titulo: 'Combustible',
      subtitulo: 'Control de surtidas, mediciones en cm, aforos de tanque y saldo de planta',
      proposito: 'Audita cada litro cargado en estación o galpón cruzándolo con mediciones físicas en centímetros y rendimiento por unidad.',
      pasos: [
        'Verifique las surtidas diarias con sus fotos de bomba, odómetro y medición de regla en cm.',
        'Registre las compras de combustible a planta para mantener exacto el saldo del tanque.',
        'Revise cualquier alerta de diferencia de litros o subida nocturna antes de aprobar pagos a estación.',
      ],
      responsables: 'Operaciones, Administración y Dirección.',
    },
    'p-requisitorio': {
      titulo: 'Requisitorios de Compra y Taller',
      subtitulo: 'Solicitudes de repuestos, aprobaciones y seguimiento de compras',
      proposito: 'Ordena las solicitudes de piezas y servicios desde taller hasta su aprobación directiva y entrega en almacén.',
      pasos: [
        'Cree el requisitorio detallando unidad, pieza solicitada y justificación técnica.',
        'Envíe a aprobación directiva para validar cotización y prioridad.',
        'Marque la recepción al ingresar el repuesto para vincular el gasto a la unidad.',
      ],
      responsables: 'Taller, Compras y Dirección.',
    },
    'p-km': {
      titulo: 'Mantenimiento y Odómetro',
      subtitulo: 'Control de kilometraje, preventivos, correctivos y desgaste de llantas',
      proposito: 'Vigila los intervalos de servicio preventivo, fallas mecánicas y vida útil de cauchos para evitar paradas imprevistas.',
      pasos: [
        'Revise las unidades con mantenimientos preventivos próximos o vencidos.',
        'Registre órdenes de mantenimiento detallando trabajos, repuestos y odómetro real.',
        'Actualice cambios o rotaciones de llantas para mantener el historial por posición.',
      ],
      responsables: 'Mecánica, Jefe de Flota y Operaciones.',
    },
    'p-documentos': {
      titulo: 'Documentos de Flota y Personal',
      subtitulo: 'Semáforo de vencimientos de pólizas, permisos, licencias y certificados',
      proposito: 'Evita multas o retenciones alertando con anticipación sobre documentos próximos a vencer de camiones y conductores.',
      pasos: [
        'Filtre por estado (vencidos o próximos a vencer) al iniciar cada semana.',
        'Actualice la fecha de renovación y adjunte el respaldo apenas reciba el documento nuevo.',
        'Verifique que ninguna unidad salga a ruta con documentación vencida.',
      ],
      responsables: 'Administración, RRHH y Operaciones.',
    },
    'p-inventario': {
      titulo: 'Inventario de Almacén',
      subtitulo: 'Existencias de repuestos, lubricantes, insumos y movimientos de entrada/salida',
      proposito: 'Controla el stock físico de repuestos y consumibles en galpón registrando a qué unidad se despacha cada pieza.',
      pasos: [
        'Consulte la disponibilidad antes de emitir un requisitorio de compra.',
        'Registre cada entrada por compra y cada salida indicando camión y responsable.',
        'Realice conteos periódicos sobre artículos de alto valor o rotación.',
      ],
      responsables: 'Almacén, Mecánica y Administración.',
    },
    'p-empleados': {
      titulo: 'Personal (RRHH)',
      subtitulo: 'Ficha maestra de empleados, cargos, teléfonos y datos de contacto',
      proposito: 'Es la fuente única de datos de cada trabajador: teléfonos de WhatsApp, cargo, fecha de ingreso y estatus activo.',
      pasos: [
        'Mantenga exacto el número telefónico de cada empleado (toda la mensajería sale de esta ficha).',
        'Asigne correctamente el cargo para definir permisos y avisos automáticos.',
        'Desactive el estatus cuando un trabajador egrese para evitar pagos o envíos indebidos.',
      ],
      responsables: 'RRHH y Administración.',
    },
    'p-llenado': {
      titulo: 'Llenado de la App',
      subtitulo: 'Auditoría de cumplimiento diario de checklists y reportes por empleado',
      proposito: 'Mide quién está cumpliendo con el llenado diario de la app del chofer y detecta jornadas sin cerrar o fallas de uso.',
      pasos: [
        'Revise el porcentaje de cumplimiento por conductor y unidad en el período.',
        'Identifique choferes con bloqueos o checklists sin cerrar para dar soporte.',
        'Use el reporte para reforzar disciplina operativa con el equipo de campo.',
      ],
      responsables: 'Operaciones, Supervisión y Dirección.',
    },
    'p-unidades': {
      titulo: 'Unidades y Equipos',
      subtitulo: 'Maestro de camiones, placas, capacidades de tanque y códigos QR',
      proposito: 'Centraliza las características técnicas de cada vehículo, su tabla de aforo y los códigos QR para la app del chofer.',
      pasos: [
        'Verifique placa, modelo, estatus activo y capacidad real de tanque de cada unidad.',
        'Genere o reimprima códigos QR únicamente verificando que correspondan al camión exacto.',
        'Mantenga actualizado el estado operativo (activa, taller, inactiva).',
      ],
      responsables: 'Operaciones y Dirección.',
    },
    'p-contratos': {
      titulo: 'Contratos y Tarifas',
      subtitulo: 'Condiciones comerciales vigentes, tarifas pactadas y vigencias',
      proposito: 'Resguarda las tarifas y condiciones contractuales utilizadas para valorar los viajes ejecutados.',
      pasos: [
        'Verifique las tarifas vigentes y fechas de vencimiento de cada contrato.',
        'Actualice tarifas solo con soporte formal aprobado por Dirección.',
        'Compruebe que los cálculos de cobranza reflejen la tarifa correcta.',
      ],
      responsables: 'Dirección General y Administración.',
    },
    'p-multicontrato': {
      titulo: 'Operación / Contratos',
      subtitulo: 'Distribución operativa por frente de trabajo o contrato activo',
      proposito: 'Permite separar la actividad de unidades y costos cuando la empresa atiende múltiples contratos simultáneos.',
      pasos: [
        'Seleccione el contrato o frente operativo a consultar.',
        'Verifique las unidades asignadas y el rendimiento de ese contrato.',
        'Revise márgenes por contrato para evaluar rentabilidad individual.',
      ],
      responsables: 'Dirección y Operaciones.',
    },
    'p-usuarios': {
      titulo: 'Usuarios y Permisos',
      subtitulo: 'Cuentas de acceso al sistema y roles autorizados',
      proposito: 'Controla quién puede ingresar al sistema y qué módulos o información financiera puede visualizar o editar.',
      pasos: [
        'Asigne el rol exacto según la función de cada persona (operativo, rrhh, mecánico, etc.).',
        'Evite compartir contraseñas entre dos personas para preservar la trazabilidad.',
        'Desactive de inmediato las cuentas de personal inactivo.',
      ],
      responsables: 'Superadmin / Dirección General.',
    },
    'p-auditoria': {
      titulo: 'Auditoría Interna',
      subtitulo: 'Rastro histórico de cambios críticos realizados en el sistema',
      proposito: 'Registra quién creó, modificó o anuló registros clave para garantizar control interno y transparencia.',
      pasos: [
        'Filtre por fecha, usuario o módulo para investigar un cambio puntual.',
        'Revise modificaciones en nómina, combustible, banco o planillas.',
        'Valide cualquier ajuste inusual con el responsable registrado.',
      ],
      responsables: 'Dirección General y Auditoría.',
    },
    'p-salud': {
      titulo: 'Salud de Datos',
      subtitulo: 'Diagnóstico automático de integridad, huecos y consistencia operativa',
      proposito: 'Detecta datos incompletos, aforos fuera de rango o registros huérfanos antes de que afecten cierres o informes.',
      pasos: [
        'Revise las alertas listadas priorizando las marcadas en rojo.',
        'Corrija el dato origen en su módulo correspondiente y vuelva a verificar.',
        'Mantenga este panel en verde antes de cada cierre semanal o mensual.',
      ],
      responsables: 'Dirección y Administración.',
    },
    'p-config': {
      titulo: 'Configuración General',
      subtitulo: 'Parámetros de la empresa, tasas, notificaciones y ajustes del sistema',
      proposito: 'Centraliza los parámetros institucionales, destinatarios de reportes y conexiones de mensajería.',
      pasos: [
        'Revise los datos de la empresa y parámetros antes de hacer cambios.',
        'Verifique destinatarios autorizados de avisos automáticos.',
        'Guarde y confirme que los cambios queden aplicados.',
      ],
      responsables: 'Superadmin / Dirección General.',
    },
    'p-mensajes-wa': {
      titulo: 'Mensajes WhatsApp',
      subtitulo: 'Seguimiento de cola de avisos automáticos y comunicados',
      proposito: 'Permite verificar qué notificaciones fueron enviadas, programadas o fallaron por teléfono inválido.',
      pasos: [
        'Revise el estado de entrega de los mensajes recientes.',
        'Si un aviso falla, verifique primero el número en la ficha de Personal.',
        'Respete el horario permitido de envío (8:00 a.m. a 8:00 p.m.).',
      ],
      responsables: 'Administración y Operaciones.',
    },
    'p-recordatorios': {
      titulo: 'Recordatorios',
      subtitulo: 'Alertas programadas de pagos, trámites y tareas administrativas',
      proposito: 'Organiza compromisos con fecha de vencimiento para evitar olvidos en trámites o pagos críticos.',
      pasos: [
        'Revise los recordatorios próximos a vencer.',
        'Cree nuevos avisos indicando fecha y responsable.',
        'Marque como completado cada pendiente resuelto.',
      ],
      responsables: 'Administración y Dirección.',
    },
    'p-agenda': {
      titulo: 'Agenda Ejecutiva',
      subtitulo: 'Calendario de reuniones, vencimientos y compromisos operativos',
      proposito: 'Centraliza en vista calendario los eventos importantes de la empresa.',
      pasos: [
        'Consulte los compromisos programados de la semana.',
        'Agende nuevos eventos con fecha, hora y notas clave.',
        'Actualice o cierre eventos completados.',
      ],
      responsables: 'Dirección y Administración.',
    },
    'p-deudas': {
      titulo: 'Deudas y Financiamientos',
      subtitulo: 'Control de cuotas, financiamientos de flota y cronogramas de pago',
      proposito: 'Lleva el saldo exacto de financiamientos activos, cuotas pagadas y próximos vencimientos.',
      pasos: [
        'Revise las próximas cuotas por vencer y su monto exacto.',
        'Registre cada pago realizado con fecha y comprobante bancario.',
        'Verifique el saldo pendiente actualizado tras cada abono.',
      ],
      responsables: 'Dirección General y Administración.',
    },
    'p-galeria': {
      titulo: 'Galería Fotográfica',
      subtitulo: 'Respaldo visual de unidades, checklists, surtidas y trabajos realizados',
      proposito: 'Agrupa las fotografías capturadas en campo para consulta rápida e inspección visual.',
      pasos: [
        'Filtre por unidad, fecha o tipo de registro.',
        'Abra cualquier fotografía para validar detalles físicos o comprobantes.',
        'Use las evidencias como respaldo ante reclamos o auditorías.',
      ],
      responsables: 'Operaciones, Taller y Dirección.',
    },
    'p-aud-combustible': {
      titulo: 'Auditoría de Combustible',
      subtitulo: 'Cotejo estadístico por jornada, cuadre semanal lunes a domingo y balance de galpón',
      proposito: 'Cruza mediciones físicas de regla (cm a litros), surtidas, trasvases, devoluciones y viajes para detectar faltantes o sobrantes con tolerancia por instrumento.',
      pasos: [
        'Seleccione el rango de fechas a evaluar y pulse Analizar.',
        'Revise las anomalías agrupadas por severidad y verifique fotos, horas GPS y mediciones de regla.',
        'Clasifique los casos en revisión para alimentar el control de calidad de alertas.',
      ],
      responsables: 'Dirección General, Auditoría y Operaciones.',
    },
    'p-validar-combustible': {
      titulo: 'Validar Movimientos Internos de Combustible',
      subtitulo: 'Revisión y conformidad de surtidas desde galpón, trasvases entre unidades, devoluciones y salidas',
      proposito: 'Valida que todo movimiento interno de patio tenga respaldo fotográfico, litros reales, costos exactos y conformidad de ambas puntas.',
      pasos: [
        'Revise los movimientos en estado Pendiente junto con la fotografía y la confirmación del chofer receptor.',
        'Si los litros o datos requieren ajuste, edite el registro para recalcular litros y costo con trazabilidad; si no procede, rechácelo con nota obligatoria.',
        'Valide el movimiento conforme para dejar sellado el control de patio.',
      ],
      responsables: 'Mecánica, Supervisión Operativa y Administración.',
    },
    'p-banco-bnc': {
      titulo: 'Configuración e Integración BNC',
      subtitulo: 'Credenciales API del Banco Nacional de Crédito y estado de sincronización',
      proposito: 'Administra de forma segura la conexión con el API del banco y monitorea las últimas corridas de sincronización.',
      pasos: [
        'Verifique el estado de conexión y la última fecha de sincronización exitosa.',
        'Actualice credenciales únicamente cuando el banco emita nuevas llaves operativas.',
        'Pruebe la consulta de saldo tras cualquier cambio de configuración.',
      ],
      responsables: 'Superadmin / Dirección General.',
    },
    'p-conciliacion': {
      titulo: 'Conciliación Bancaria',
      subtitulo: 'Cruce automático y manual de extracto BNC contra facturas Alcaldía, CxP y nómina',
      proposito: 'Empareja cada crédito y débito bancario contra su factura de cobranza (neto 90,9% y fiel 10%), pago a proveedor o lote de nómina.',
      pasos: [
        'Sincronice o seleccione el período bancario a conciliar.',
        'Verifique los calces automáticos de cobros Alcaldía y pagos de Cuentas por Pagar.',
        'Registre cobros entrantes por otros bancos para mantener al día las facturas saldadas.',
      ],
      responsables: 'Administración, Tesorería y Auditoría.',
    },
    'p-proveedores': {
      titulo: 'Proveedores, Cuentas por Pagar y Retenciones SENIAT',
      subtitulo: 'Gestión de deudas en USD, facturación fiscal en Bs, comprobantes de retención y pagos',
      proposito: 'Centraliza el directorio de proveedores, las obligaciones nacidas de órdenes y compras, los comprobantes legales SENIAT y su programación/abono.',
      pasos: [
        'Registre o verifique la deuda en USD enlazada a su orden de compra o servicio.',
        'Al recibir la factura fiscal en Bs, cárguela para calcular IVA/ISLR y emitir el comprobante SENIAT sellado.',
        'Registre cada abono o pago indicando método y referencia para conciliarlo con Banco o Fondo USD.',
      ],
      responsables: 'Administración, Compras y Tesorería.',
    },
    'p-financiero': {
      titulo: 'Operación Financiera y Presupuesto',
      subtitulo: 'Control administrativo diario de gastos fijos, variables y resumen operativo',
      proposito: 'Agrupa las herramientas administrativas de seguimiento presupuestario y enlaza con Proveedores, Caja Chica e Informe Financiero.',
      pasos: [
        'Mantenga actualizados los compromisos fijos mensuales y gastos operativos.',
        'Use las pestañas superiores para gestionar Proveedores/CxP y Caja Chica.',
        'Consulte el Informe Financiero para la lectura oficial consolidada de caja bancaria y socios.',
      ],
      responsables: 'Administración y Dirección General.',
    },
    'p-cajachica': {
      titulo: 'Caja Chica',
      subtitulo: 'Control de fondo fijo para gastos menores, comprobantes y reposiciones',
      proposito: 'Registra cada desembolso menor del día a día y controla las reposiciones para cuadrar el saldo disponible.',
      pasos: [
        'Registre cada gasto menor en la fecha real indicando categoría, concepto y soporte.',
        'Cargue las reposiciones recibidas indicando su origen (banco o fondo en divisas).',
        'Verifique el arqueo del saldo disponible antes de solicitar una nueva reposición.',
      ],
      responsables: 'Administración.',
    },
    'p-prestamos': {
      titulo: 'Préstamos y Adelantos al Personal',
      subtitulo: 'Otorgamiento, cronograma en cuotas semanales y descuento automático en nómina',
      proposito: 'Controla los préstamos otorgados a cualquier trabajador (operativo o administrativo), su origen de desembolso y las cuotas descontadas semana a semana.',
      pasos: [
        'Seleccione al trabajador, indique monto en USD, número de cuotas semanales, motivo y origen del dinero.',
        'Verifique en Nómina el descuento automático de la cuota correspondiente.',
        'Consulte el saldo restante y las semanas pagadas tras cada cierre de nómina.',
      ],
      responsables: 'RRHH, Administración y Dirección.',
    },
    'p-multas': {
      titulo: 'Multas y Cargos Operativos',
      subtitulo: 'Registro de infracciones o cargos asignables al trabajador o a la empresa',
      proposito: 'Documenta multas vinculadas a unidades o trabajadores y programa su descuento por cuotas en nómina cuando son responsabilidad del empleado.',
      pasos: [
        'Indique unidad, fecha, monto, moneda, responsable y cantidad de cuotas.',
        'Verifique el avance automático de cuotas pagadas al cerrar cada semana de nómina.',
        'Revise el historial de multas activas y saldadas por trabajador o camión.',
      ],
      responsables: 'RRHH, Operaciones y Administración.',
    },
    'p-deducciones': {
      titulo: 'Deducciones y Otros Débitos Configurables',
      subtitulo: 'Catálogo personalizable de conceptos de descuento y asignación de débitos al personal',
      proposito: 'Permite crear tipos de deducción a medida (uniformes, seguro, comedor, ahorro, daños, faltas u otros) y aplicarlos por cuotas, monto fijo recurrente, porcentaje o débito único a cualquier trabajador.',
      pasos: [
        'Configure o elija el concepto de deducción indicando su modalidad (por cuotas semanales, recurrente fija/% o una sola semana).',
        'Asigne el débito al trabajador (chofer, ayudante, administrativo, mecánico o vigilante) con su monto y observación.',
        'Al calcular y cerrar la Nómina, el sistema aplica el descuento automáticamente y avanza las cuotas.',
      ],
      responsables: 'Dirección General, RRHH y Administración.',
    },
    'p-llantas': {
      titulo: 'Control de Llantas y Neumáticos',
      subtitulo: 'Mapa por posición, marca/serial, milímetros de banda y rotaciones por unidad',
      proposito: 'Monitorea el estado y desgaste de cada neumático instalado en la flota para planificar rotaciones y reemplazos oportunos.',
      pasos: [
        'Seleccione la unidad para inspeccionar el mapa actual de posiciones.',
        'Registre mediciones de profundidad (mm), montajes, rotaciones o bajas con su odómetro.',
        'Atienda las alertas de desgaste crítico antes de despachar la unidad.',
      ],
      responsables: 'Mecánica, Jefe de Flota y Operaciones.',
    },
    'p-rentabilidad': {
      titulo: 'Rentabilidad por Camión',
      subtitulo: 'Margen operativo por unidad cruzando viajes facturables, combustible neto y nómina directa',
      proposito: 'Evalúa cuánto aporta cada camión en un rango de fechas restando su consumo real de combustible (incluyendo devoluciones y trasvases) y mano de obra.',
      pasos: [
        'Seleccione el rango de fechas (desde / hasta) que desea analizar.',
        'Compare ingresos por viajes contra litros consumidos, costo de combustible y nómina por camión.',
        'Revise la reconciliación con gastos generales prorrateados al período elegido.',
      ],
      responsables: 'Dirección General, Operaciones y Administración.',
    },
    'p-stats': {
      titulo: 'Estadísticas Operativas',
      subtitulo: 'Tendencias gráficas de viajes semanales, distribución diurna/nocturna y ejecución',
      proposito: 'Visualiza la evolución histórica de viajes por semana y camión para detectar caídas de ritmo o cuellos de botella.',
      pasos: [
        'Seleccione el período o revise la curva acumulada por semana.',
        'Compare la proporción de viajes diurnos vs nocturnos y el aporte por unidad.',
        'Contraste lo ejecutado frente a lo facturado en el ciclo.',
      ],
      responsables: 'Dirección y Operaciones.',
    },
    'p-ranking': {
      titulo: 'Ranking de Desempeño',
      subtitulo: 'Clasificación de conductores y unidades por volumen de viajes y constancia',
      proposito: 'Reconoce a las cuadrillas y camiones con mayor productividad real según las planillas cerradas.',
      pasos: [
        'Filtre el período de evaluación.',
        'Revise el podio y la tabla comparativa de viajes y montos generados por chofer.',
        'Use los indicadores objetivos para incentivos o seguimiento operativo.',
      ],
      responsables: 'Dirección, RRHH y Operaciones.',
    },
    'p-metas': {
      titulo: 'Metas Semanales de Flota',
      subtitulo: 'Semáforo de cumplimiento de viajes objetivo por camión y total empresa',
      proposito: 'Fija la meta semanal de viajes por unidad y mide en tiempo real el porcentaje alcanzado según planillas.',
      pasos: [
        'Elija mes y semana operativa y defina la meta de viajes por camión y total flota.',
        'Guarde la meta y monitoree el semáforo individual por unidad (verde ≥80%, amarillo ≥50%, rojo <50%).',
        'Refuerce las rutas o unidades rezagadas antes del cierre dominical.',
      ],
      responsables: 'Dirección y Gerencia de Operaciones.',
    },
    'sec-porteria': {
      titulo: 'Portería, Control de Planta y Seguridad Física (P.C.P.)',
      subtitulo: 'Registro en 1 toque, control de permanencia en sede, bitácora filtrable y reportes PDF / Excel',
      proposito: 'Conecta el portón y la seguridad física con el ERP: valida checklists al despachar unidades, envía fallas a Taller, controla contratistas/cisternas/cortes eléctricos y audita cobertura de guardia.',
      pasos: [
        'En «En Planta Ahora (1 Toque)», registre salidas/ingresos de unidades, visitas, contratistas, cisternas, cortes eléctricos, cercado, alarmas y rondas; dé salida en 1 clic a quienes están en sede.',
        'En «Bitácora y Filtros», filtre el día actual o períodos anteriores por categoría, turno, unidad, vigilante o foto, alternando entre Tabla compacta, Matriz diaria y Tarjetas.',
        'En «Análisis Operativo, Cruces ERP e Informes», revise puntualidad de despacho, descuadres con el ERP y huecos de guardia, y genere informes PDF imprimibles o Excel multi-hoja.',
      ],
      responsables: 'Vigilancia / Portería (P.C.P.), Operaciones y Gerencia.',
    },
    'sec-operativo': {
      titulo: 'Dashboard Operativo',
      subtitulo: 'Monitoreo diario de unidades en ruta, parroquias, checklists y combustible en litros',
      proposito: 'Ofrece a Operaciones una vista enfocada 100% en ejecución diaria sin exponer montos financieros.',
      pasos: [
        'Asigne y supervise el cumplimiento de rutas por parroquia y turno.',
        'Verifique qué unidades completaron checklist de salida/llegada y el cotejo diario de surtidas.',
        'Coordine con Taller la atención inmediata de fallas abiertas.',
      ],
      responsables: 'Jefe de Operaciones y Supervisores.',
    },
    'sec-mecanico': {
      titulo: 'Panel de Taller y Mecánica',
      subtitulo: 'Estado operativo de flota, atención de fallas reportadas e inspección técnica',
      proposito: 'Permite a Taller cambiar el estado operativo de cada unidad, levantar requisitorios desde una falla y certificar reparaciones.',
      pasos: [
        'Revise las fallas abiertas reportadas por choferes priorizando las críticas (unidad detenida).',
        'Solicite repuestos directamente desde la falla con Pedir repuesto o registre el arreglo realizado.',
        'Actualice el estado del camión (Operativo / En Taller) al concluir la intervención.',
      ],
      responsables: 'Mecánica y Jefe de Taller.',
    },
    'sec-checklist': {
      titulo: 'Inspección y Checklist de Unidad',
      subtitulo: 'Revisión técnica punto por punto, odómetro, horómetro y nivel de tanque',
      proposito: 'Documenta las condiciones mecánicas y de seguridad de la unidad a la salida y llegada de cada turno.',
      pasos: [
        'Seleccione unidad, fecha y turno (diurno o nocturno) y verifique odómetro real.',
        'Marque el estado de cada sistema; toda falla en MAL abre seguimiento automático para Taller.',
        'Guarde y firme la revisión verificando confirmación en base de datos.',
      ],
      responsables: 'Taller, Supervisión y Conductores.',
    },
    'p-control-combustible': {
      titulo: 'Control de Depósitos y Estaciones',
      subtitulo: 'Saldos de tanques internos, compras de gasoil y estaciones autorizadas',
      proposito: 'Controla entradas por compra y salidas por surtida o despacho en los depósitos propios de combustible.',
      pasos: [
        'Cargue cada compra de cisterna con fecha, litros y costo real.',
        'Coteje el saldo teórico contra la medición física de cada tanque.',
        'Verifique que las estaciones externas estén clasificadas correctamente.',
      ],
      responsables: 'Administración y Operaciones.',
    },
    'sec-histfallas': {
      titulo: 'Historial de Fallas Reparadas',
      subtitulo: 'Bitácora auditable de averías resueltas por unidad, mecánico y tiempo de respuesta',
      proposito: 'Permite consultar qué se reparó en cada camión, quién cerró la falla y detectar averías recurrentes.',
      pasos: [
        'Filtre por unidad o rango de fechas para revisar reparaciones anteriores.',
        'Verifique la nota técnica de resolución y los días que estuvo abierta cada falla.',
        'Detecte reincidencias para programar mantenimiento preventivo o reclamar garantías.',
      ],
      responsables: 'Taller, Operaciones y Auditoría.',
    },
  };

  function clave(id) { return 'btg_guia_abierta_' + id; }

  function obtenerGuia(id) {
    if (GUIAS[id]) return GUIAS[id];
    var slug = String(id || '').replace(/^(p|sec)-/, '');
    var label = (typeof NAV_LABELS !== 'undefined' && NAV_LABELS[slug]) || slug;
    return {
      titulo: label,
      subtitulo: 'Guía operativa del módulo ' + label,
      proposito: 'Centraliza el registro, consulta y seguimiento operativo del módulo ' + label + ' con respaldo automático en base de datos.',
      pasos: [
        'Use los filtros o buscadores superiores para ubicar los registros del período o unidad.',
        'Complete los campos requeridos y confirme que el sistema muestre el aviso de guardado.',
      ],
      responsables: 'Personal autorizado según rol.',
    };
  }

  function renderGuia(pageEl) {
    if (!pageEl || !pageEl.id) return;
    var g = obtenerGuia(pageEl.id);
    if (!g) return;
    var target = pageEl;
    if (pageEl.classList && pageEl.classList.contains('section')) {
      var firstDiv = pageEl.firstElementChild;
      if (firstDiv && firstDiv.tagName === 'DIV' && !firstDiv.classList.contains('btg-guia-modulo')) {
        target = firstDiv;
      }
    }
    var box = pageEl.querySelector('.btg-guia-modulo');
    if (!box) {
      box = document.createElement('section');
      box.className = 'btg-guia-modulo';
      box.style.cssText = 'width:100%;flex-shrink:0;margin-bottom:12px;border-radius:10px;border:1px solid var(--border);background:var(--bg2);overflow:hidden';
      target.insertBefore(box, target.firstChild);
    } else if (box.parentNode !== target) {
      target.insertBefore(box, target.firstChild);
    }
    var abierta = false;
    try { abierta = localStorage.getItem(clave(pageEl.id)) === '1'; } catch (e) {}

    var pasosHtml = g.pasos.map(function (p, i) {
      return '<li style="display:flex;gap:8px;align-items:flex-start;line-height:1.45"><span style="color:var(--green);font-weight:800">' + (i + 1) + '.</span><span>' + p + '</span></li>';
    }).join('');

    box.innerHTML =
      '<button type="button" class="btg-guia-btn" style="width:100%;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 13px;background:transparent;border:none;cursor:pointer;text-align:left;color:var(--text);font-family:var(--f)">' +
        '<div style="min-width:0">' +
          '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px">' +
            '<span style="font-size:11px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:var(--text)">Instructivo operativo · ' + g.titulo + '</span>' +
            '<span style="font-size:9.5px;font-weight:700;padding:2px 7px;border-radius:99px;background:rgba(163,230,53,.14);color:var(--green)">Guía del módulo</span>' +
          '</div>' +
          '<div style="font-size:11px;color:var(--text2);margin-top:2px">' + g.subtitulo + '</div>' +
        '</div>' +
        '<span style="flex-shrink:0;border-radius:7px;border:1px solid var(--border);background:var(--bg3);padding:4px 9px;font-size:10.5px;font-weight:700;color:var(--text)">' + (abierta ? 'Ocultar guía ▲' : 'Ver instructivo ▼') + '</span>' +
      '</button>' +
      (abierta
        ? '<div style="border-top:1px solid var(--border);background:var(--bg3);padding:12px 14px;font-size:12px;color:var(--text);display:grid;gap:10px">' +
            '<div><div style="font-size:10px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--text3);margin-bottom:3px">Finalidad del módulo</div><p style="margin:0;line-height:1.5">' + g.proposito + '</p></div>' +
            '<div><div style="font-size:10px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--text3);margin-bottom:4px">Procedimiento paso a paso</div><ol style="margin:0;padding:0;list-style:none;display:grid;gap:5px">' + pasosHtml + '</ol></div>' +
            '<div style="border-radius:7px;border:1px solid var(--border);background:var(--bg2);padding:7px 10px;font-size:11px;color:var(--text2)"><strong style="color:var(--text)">Responsables habituales:</strong> ' + g.responsables + '</div>' +
          '</div>'
        : '');

    var btn = box.querySelector('.btg-guia-btn');
    if (btn) {
      btn.onclick = function () {
        try { localStorage.setItem(clave(pageEl.id), abierta ? '0' : '1'); } catch (e) {}
        renderGuia(pageEl);
      };
    }
  }

  var _inyectando = false;

  function refrescar() {
    if (_inyectando) return;
    _inyectando = true;
    try {
      var activa = document.querySelector('.page.active');
      if (activa) renderGuia(activa);
      var secs = document.querySelectorAll('.section[id^="sec-"]');
      for (var i = 0; i < secs.length; i++) {
        var s = secs[i];
        if (s.style && s.style.display && s.style.display !== 'none') {
          renderGuia(s);
        }
      }
    } finally {
      _inyectando = false;
    }
  }

  window.BTG_refrescarGuia = refrescar;

  function iniciar() {
    refrescar();
    if (typeof MutationObserver === 'undefined') return;
    var root = document.body || document.querySelector('.app-body');
    if (!root) return;
    var obs = new MutationObserver(function (muts) {
      if (_inyectando) return;
      for (var i = 0; i < muts.length; i++) {
        var m = muts[i];
        if (m.type === 'attributes') { refrescar(); return; }
        if (m.type === 'childList' && m.target && m.target.id && GUIAS[m.target.id]) {
          if (!m.target.querySelector('.btg-guia-modulo')) { refrescar(); return; }
        }
      }
    });
    obs.observe(root, { attributes: true, childList: true, subtree: true, attributeFilter: ['class', 'style'] });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
