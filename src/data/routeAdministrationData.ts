import type {FleetBus, LatLng} from '../types/transit';

export function formatShortBusId(busId: string): string {
  return busId.replace(/^Bus\s*#?/i, '').replace(/#/g, '').replace(/-/g, '').trim();
}

export type AdminRouteCategory = 'troncal' | 'alimentador' | 'expreso';

export type CheckpointState = 'completado' | 'en_curso' | 'pendiente';

export interface BusRouteCheckpoint {
  stopName: string;
  kmMark: number;
  scheduledTime: string;
  actualTime: string | null;
  state: CheckpointState;
  boardedPax: number;
  alightedPax: number;
  isPeakStop?: boolean;
}

export interface RouteTraceEvent {
  id: string;
  time: string;
  checkpoint: string;
  eventTitle: string;
  detail: string;
  paxDelta?: string;
}

export interface AdminRouteBus {
  id: string;
  plate: string;
  driver: string;
  statusLabel: 'En ruta' | 'Demora leve' | 'Refuerzo activo' | 'Finalizando';
  completionPct: number;
  completedStops: number;
  totalStops: number;
  distanceCoveredKm: number;
  routeLengthKm: number;
  currentStop: string;
  nextStop: string;
  lastSync: string;
  currentPassengers: number;
  totalCapacity: number;
  peakPassengersReached: number;
  peakStopName: string;
  hasActivePeak: boolean;
  appDirectPassengers: number;
  cashPassengers: number;
  fareCop: number;
  totalBalanceCop: number;
  fuelConsumedGallons: number;
  fuelCostCop: number;
  fuelEfficiencyKmPerGal: number;
  tankLevelPct: number;
  position: LatLng;
  etaLabel: string;
  checkpoints: BusRouteCheckpoint[];
  traceEvents: RouteTraceEvent[];
}

export interface PeakManagementStep {
  id: string;
  time: string;
  phase: 'Detección' | 'Acción aplicada' | 'Seguimiento' | 'Resultado';
  actor: string;
  description: string;
}

export interface PassengerPeakRecord {
  id: string;
  routeId: string;
  busId: string;
  stopName: string;
  timeWindow: string;
  peakPassengers: number;
  busCapacity: number;
  peakOccupancyPct: number;
  waitingQueueCount: number;
  severity: 'crítico' | 'alto';
  status: 'activo' | 'mitigado' | 'resuelto';
  actionSummary: string;
  resultSummary: string;
  traceability: PeakManagementStep[];
}

export interface AdminRouteRecord {
  id: string;
  code: string;
  name: string;
  corridor: string;
  category: AdminRouteCategory;
  fareCop: number;
  scheduledTripsToday: number;
  completedTripsToday: number;
  routeTotalCompletionPct: number;
  buses: AdminRouteBus[];
  peaks: PassengerPeakRecord[];
}

export interface AggregatedRouteStats {
  totalBuses: number;
  routeTotalCompletionPct: number;
  totalCurrentPassengers: number;
  totalCapacity: number;
  occupancyPct: number;
  totalAppDirectPassengers: number;
  totalCashPassengers: number;
  totalPaidPassengers: number;
  appPaymentSharePct: number;
  totalBalanceCop: number;
  totalFuelGallons: number;
  totalFuelLiters: number;
  totalFuelCostCop: number;
  avgKmPerGallon: number;
  activePeaksCount: number;
  totalPeaksCount: number;
}

const ROUTE_STOP_TEMPLATES: Record<string, string[]> = {
  'T-01': [
    'Portal Norte',
    'Est. Joe Arroyo',
    'Est. Esthercita Forero',
    'Est. La Catorce',
    'Est. Portal del Prado',
    'Catedral Metropolitana',
    'Paseo Bolívar',
  ],
  'E-03': [
    'Portal de Soledad',
    'Est. Joaquín Barrios Polo',
    'Est. Buenos Aires',
    'Est. La Arenosa',
    'Est. Chiquinquirá',
    'Est. Parque Cultural',
  ],
  'A-12': [
    'Circunvalar Cra 38',
    'Barrio El Bosque',
    'Calle 70 con Cra 27',
    'Est. Esthercita Forero',
    'Cra 46 con Calle 72',
    'Retorno Olaya',
  ],
  'C-72': [
    'Vía 40 con Calle 72',
    'Buenavista / Cra 53',
    'Romelio Martínez',
    'Est. La Catorce',
    'Cra 38 con Calle 72',
    'Las Delicias',
  ],
  'S-02': [
    'Portal Soledad',
    'Calle 30 / Simón Bolívar',
    'Cra 38 con Murillo',
    'Barrio El Recreo',
    'Est. Joe Arroyo',
    'Retorno Norte',
  ],
};

function buildCheckpoints(
  routeId: string,
  completedStops: number,
  peakStopName: string,
  kmPerStop: number,
  startHour: number,
  startMin: number
): BusRouteCheckpoint[] {
  const stops = ROUTE_STOP_TEMPLATES[routeId] ?? ROUTE_STOP_TEMPLATES['T-01'];
  return stops.map((stopName, idx) => {
    const minsOffset = idx * 6;
    const totalMins = startHour * 60 + startMin + minsOffset;
    const h = String(Math.floor(totalMins / 60)).padStart(2, '0');
    const m = String(totalMins % 60).padStart(2, '0');
    const scheduledTime = `${h}:${m}`;

    let state: CheckpointState = 'pendiente';
    let actualTime: string | null = null;
    if (idx < completedStops - 1) {
      state = 'completado';
      actualTime = scheduledTime;
    } else if (idx === completedStops - 1) {
      state = 'en_curso';
      actualTime = scheduledTime;
    }

    const isPeakStop = stopName === peakStopName;
    const boardedPax =
      state === 'pendiente' ? 0 : isPeakStop ? 26 : 9 + ((idx * 5) % 11);
    const alightedPax =
      state === 'pendiente' ? 0 : idx === 0 ? 0 : 4 + ((idx * 3) % 9);

    return {
      stopName,
      kmMark: Number((idx * kmPerStop).toFixed(1)),
      scheduledTime,
      actualTime,
      state,
      boardedPax,
      alightedPax,
      isPeakStop,
    };
  });
}

const BASE_ADMIN_ROUTES: AdminRouteRecord[] = [
  {
    id: 'T-01',
    code: 'T-01',
    name: 'Portal Norte – Paseo Bolívar',
    corridor: 'Troncal Cra 46 (Olaya Herrera)',
    category: 'troncal',
    fareCop: 3100,
    scheduledTripsToday: 42,
    completedTripsToday: 31,
    routeTotalCompletionPct: 74,
    buses: [
      {
        id: 'B-304',
        plate: 'WOK-418',
        driver: 'Carlos E. Mendoza',
        statusLabel: 'En ruta',
        completionPct: 71,
        completedStops: 5,
        totalStops: 7,
        distanceCoveredKm: 10.2,
        routeLengthKm: 14.4,
        currentStop: 'Est. Portal del Prado',
        nextStop: 'Catedral Metropolitana',
        lastSync: 'Hace 14 s',
        currentPassengers: 64,
        totalCapacity: 80,
        peakPassengersReached: 75,
        peakStopName: 'Est. La Catorce',
        hasActivePeak: true,
        appDirectPassengers: 412,
        cashPassengers: 118,
        fareCop: 3100,
        totalBalanceCop: 1643000,
        fuelConsumedGallons: 18.4,
        fuelCostCop: 288880,
        fuelEfficiencyKmPerGal: 7.8,
        tankLevelPct: 62,
        position: {lat: 10.9946, lng: -74.8072},
        etaLabel: '2m',
        checkpoints: buildCheckpoints('T-01', 5, 'Est. La Catorce', 2.4, 9, 45),
        traceEvents: [
          {
            id: 'tr-b304-1',
            time: '09:45',
            checkpoint: 'Portal Norte',
            eventTitle: 'Inicio de despacho ciclo #4',
            detail: 'Salida puntual con 22 pasajeros validados en plataforma.',
            paxDelta: '+22 pax',
          },
          {
            id: 'tr-b304-2',
            time: '09:58',
            checkpoint: 'Est. Esthercita Forero',
            eventTitle: 'Cruce punto de control intermedio',
            detail: 'Transmisión GPS 4G nominal. Aforo acumulado: 48/80 pax.',
            paxDelta: '+16 / -6 pax',
          },
          {
            id: 'tr-b304-3',
            time: '10:05',
            checkpoint: 'Est. La Catorce',
            eventTitle: 'Pico de demanda detectado (94%)',
            detail: 'Subieron 26 pasajeros en hora pico; se solicitó apoyo a unidad #B-319.',
            paxDelta: '+26 pax',
          },
          {
            id: 'tr-b304-4',
            time: '10:14',
            checkpoint: 'Est. Portal del Prado',
            eventTitle: 'Descenso parcial y normalización',
            detail: '11 descensos; ocupación actual estabilizada en 64/80 pax.',
            paxDelta: '-11 pax',
          },
        ],
      },
      {
        id: 'B-312',
        plate: 'WOK-502',
        driver: 'Laura V. De la Hoz',
        statusLabel: 'En ruta',
        completionPct: 86,
        completedStops: 6,
        totalStops: 7,
        distanceCoveredKm: 12.4,
        routeLengthKm: 14.4,
        currentStop: 'Catedral Metropolitana',
        nextStop: 'Paseo Bolívar',
        lastSync: 'Hace 9 s',
        currentPassengers: 48,
        totalCapacity: 80,
        peakPassengersReached: 66,
        peakStopName: 'Est. Joe Arroyo',
        hasActivePeak: false,
        appDirectPassengers: 458,
        cashPassengers: 134,
        fareCop: 3100,
        totalBalanceCop: 1835200,
        fuelConsumedGallons: 21.1,
        fuelCostCop: 331270,
        fuelEfficiencyKmPerGal: 8.1,
        tankLevelPct: 54,
        position: {lat: 10.9868, lng: -74.7912},
        etaLabel: '5m',
        checkpoints: buildCheckpoints('T-01', 6, 'Est. Joe Arroyo', 2.4, 9, 30),
        traceEvents: [
          {
            id: 'tr-b312-1',
            time: '09:30',
            checkpoint: 'Portal Norte',
            eventTitle: 'Despacho turno mañana',
            detail: 'Tanque verificado al 78%. Inicio hacia Centro.',
            paxDelta: '+19 pax',
          },
          {
            id: 'tr-b312-2',
            time: '09:39',
            checkpoint: 'Est. Joe Arroyo',
            eventTitle: 'Pico moderado contenido (83%)',
            detail: 'Validación rápida doble puerta habilitada por 3 minutos.',
            paxDelta: '+24 pax',
          },
          {
            id: 'tr-b312-3',
            time: '10:02',
            checkpoint: 'Catedral Metropolitana',
            eventTitle: 'Tramo final hacia Paseo Bolívar',
            detail: 'Descenso fluido en corredor céntrico.',
            paxDelta: '-18 pax',
          },
        ],
      },
      {
        id: 'B-319',
        plate: 'WOK-619',
        driver: 'Andrés F. Sarmiento',
        statusLabel: 'Refuerzo activo',
        completionPct: 43,
        completedStops: 3,
        totalStops: 7,
        distanceCoveredKm: 6.2,
        routeLengthKm: 14.4,
        currentStop: 'Est. Esthercita Forero',
        nextStop: 'Est. La Catorce',
        lastSync: 'Hace 6 s',
        currentPassengers: 52,
        totalCapacity: 80,
        peakPassengersReached: 58,
        peakStopName: 'Est. Joe Arroyo',
        hasActivePeak: false,
        appDirectPassengers: 294,
        cashPassengers: 82,
        fareCop: 3100,
        totalBalanceCop: 1165600,
        fuelConsumedGallons: 13.6,
        fuelCostCop: 213520,
        fuelEfficiencyKmPerGal: 7.5,
        tankLevelPct: 79,
        position: {lat: 10.9922, lng: -74.8056},
        etaLabel: '3m',
        checkpoints: buildCheckpoints('T-01', 3, 'Est. Joe Arroyo', 2.4, 10, 0),
        traceEvents: [
          {
            id: 'tr-b319-1',
            time: '10:00',
            checkpoint: 'Portal Norte',
            eventTitle: 'Despacho de refuerzo por pico en La Catorce',
            detail: 'Activado desde Patio Norte para recortar intervalo a 4 min.',
            paxDelta: '+15 pax',
          },
          {
            id: 'tr-b319-2',
            time: '10:12',
            checkpoint: 'Est. Esthercita Forero',
            eventTitle: 'Absorción de fila en troncal Cra 46',
            detail: 'Recogió excedente de pasajeros antes de llegar a La Catorce.',
            paxDelta: '+21 pax',
          },
        ],
      },
    ],
    peaks: [
      {
        id: 'pk-t01-1',
        routeId: 'T-01',
        busId: 'B-304',
        stopName: 'Est. La Catorce (Cra 46 con Cll 72)',
        timeWindow: '10:02 – 10:18 AM',
        peakPassengers: 75,
        busCapacity: 80,
        peakOccupancyPct: 94,
        waitingQueueCount: 28,
        severity: 'crítico',
        status: 'mitigado',
        actionSummary: 'Inyección de unidad de refuerzo #B-319 e intervalo reducido de 8 a 4 min',
        resultSummary: 'Ocupación de #B-304 bajó a 80% y fila en plataforma se redujo a 6 usuarios',
        traceability: [
          {
            id: 'step-1',
            time: '10:02 AM',
            phase: 'Detección',
            actor: 'Sensor APC #B-304 + Cámara Est. La Catorce',
            description: 'Aforo alcanzó 75/80 pax (94%) con 28 usuarios esperando en andén sur.',
          },
          {
            id: 'step-2',
            time: '10:04 AM',
            phase: 'Acción aplicada',
            actor: 'Centro de Control (Ing. A. Domínguez)',
            description: 'Se despachó bus de refuerzo #B-319 desde Portal Norte y se autorizó abordaje por puerta central.',
          },
          {
            id: 'step-3',
            time: '10:11 AM',
            phase: 'Seguimiento',
            actor: 'Consola #B-319 (Andrés F. Sarmiento)',
            description: 'Unidad de apoyo ingresó a Est. Esthercita absorbiendo 21 pasajeros de la cola adelantada.',
          },
          {
            id: 'step-4',
            time: '10:16 AM',
            phase: 'Resultado',
            actor: 'Sistema de Trazabilidad BAQ',
            description: 'Carga estabilizada en 80% (#B-304) y 65% (#B-319); tiempo de espera reducido de 11 a 3 min.',
          },
        ],
      },
      {
        id: 'pk-t01-2',
        routeId: 'T-01',
        busId: 'B-312',
        stopName: 'Est. Joe Arroyo (Cll 74)',
        timeWindow: '07:40 – 08:15 AM',
        peakPassengers: 69,
        busCapacity: 80,
        peakOccupancyPct: 86,
        waitingQueueCount: 19,
        severity: 'alto',
        status: 'resuelto',
        actionSummary: 'Habilitación de validación anticipada QR en torniquete norte',
        resultSummary: 'Flujo normalizado en 9 min sin retraso de horario en cabecera',
        traceability: [
          {
            id: 'step-2-1',
            time: '07:42 AM',
            phase: 'Detección',
            actor: 'Validador Est. Joe Arroyo',
            description: 'Congestión matutina universitaria elevó carga de #B-312 a 69/80 pax (86%).',
          },
          {
            id: 'step-2-2',
            time: '07:44 AM',
            phase: 'Acción aplicada',
            actor: 'Supervisión Operativa Troncal',
            description: 'Apertura de carril de prevalidación QR y sincronización con alimentador A-12.',
          },
          {
            id: 'step-2-3',
            time: '07:53 AM',
            phase: 'Resultado',
            actor: 'Control de Frecuencia',
            description: 'Descongestión completa del andén; puntualidad mantenida en +0 min.',
          },
        ],
      },
    ],
  },
  {
    id: 'E-03',
    code: 'E-03',
    name: 'Expreso Murillo – Centro',
    corridor: 'Troncal Calle 45 (Murillo)',
    category: 'expreso',
    fareCop: 3100,
    scheduledTripsToday: 36,
    completedTripsToday: 29,
    routeTotalCompletionPct: 81,
    buses: [
      {
        id: 'B-205',
        plate: 'WOK-205',
        driver: 'María F. Gómez',
        statusLabel: 'Demora leve',
        completionPct: 67,
        completedStops: 4,
        totalStops: 6,
        distanceCoveredKm: 11.8,
        routeLengthKm: 17.6,
        currentStop: 'Est. La Arenosa',
        nextStop: 'Est. Chiquinquirá',
        lastSync: 'Hace 8 s',
        currentPassengers: 72,
        totalCapacity: 80,
        peakPassengersReached: 77,
        peakStopName: 'Est. Buenos Aires',
        hasActivePeak: true,
        appDirectPassengers: 520,
        cashPassengers: 164,
        fareCop: 3100,
        totalBalanceCop: 2120400,
        fuelConsumedGallons: 22.8,
        fuelCostCop: 357960,
        fuelEfficiencyKmPerGal: 7.1,
        tankLevelPct: 48,
        position: {lat: 10.9765, lng: -74.7942},
        etaLabel: '+6m',
        checkpoints: buildCheckpoints('E-03', 4, 'Est. Buenos Aires', 3.5, 9, 50),
        traceEvents: [
          {
            id: 'tr-b205-1',
            time: '09:50',
            checkpoint: 'Portal de Soledad',
            eventTitle: 'Salida Expreso Murillo',
            detail: 'Abordaje inicial alto (44 pax) en cabecera sur.',
            paxDelta: '+44 pax',
          },
          {
            id: 'tr-b205-2',
            time: '10:04',
            checkpoint: 'Est. Buenos Aires',
            eventTitle: 'Pico crítico de ocupación (96%)',
            detail: '77/80 pax a bordo con demora de +6 min por tráfico en Calle 45.',
            paxDelta: '+29 pax',
          },
          {
            id: 'tr-b205-3',
            time: '10:15',
            checkpoint: 'Est. La Arenosa',
            eventTitle: 'Paso por estación con bypass parcial',
            detail: 'Solo descensos permitidos tras superar umbral de 90%.',
            paxDelta: '-5 pax',
          },
        ],
      },
      {
        id: 'B-214',
        plate: 'WOK-214',
        driver: 'Rafael J. Cantillo',
        statusLabel: 'En ruta',
        completionPct: 83,
        completedStops: 5,
        totalStops: 6,
        distanceCoveredKm: 14.6,
        routeLengthKm: 17.6,
        currentStop: 'Est. Chiquinquirá',
        nextStop: 'Est. Parque Cultural',
        lastSync: 'Hace 11 s',
        currentPassengers: 56,
        totalCapacity: 80,
        peakPassengersReached: 71,
        peakStopName: 'Portal de Soledad',
        hasActivePeak: false,
        appDirectPassengers: 488,
        cashPassengers: 142,
        fareCop: 3100,
        totalBalanceCop: 1953000,
        fuelConsumedGallons: 20.4,
        fuelCostCop: 320280,
        fuelEfficiencyKmPerGal: 7.9,
        tankLevelPct: 58,
        position: {lat: 10.9812, lng: -74.7865},
        etaLabel: '4m',
        checkpoints: buildCheckpoints('E-03', 5, 'Portal de Soledad', 3.5, 9, 34),
        traceEvents: [
          {
            id: 'tr-b214-1',
            time: '09:34',
            checkpoint: 'Portal de Soledad',
            eventTitle: 'Inicio de servicio expreso',
            detail: 'Salida con 46 pasajeros y control de intervalo limpio.',
            paxDelta: '+46 pax',
          },
          {
            id: 'tr-b214-2',
            time: '10:09',
            checkpoint: 'Est. Chiquinquirá',
            eventTitle: 'Arribo en ventana óptima',
            detail: 'Carga en 70%; listo para cierre en Parque Cultural.',
            paxDelta: '-15 pax',
          },
        ],
      },
      {
        id: 'B-221',
        plate: 'WOK-221',
        driver: 'Sandra M. Barrios',
        statusLabel: 'Finalizando',
        completionPct: 92,
        completedStops: 6,
        totalStops: 6,
        distanceCoveredKm: 16.2,
        routeLengthKm: 17.6,
        currentStop: 'Est. Parque Cultural',
        nextStop: 'Retorno Patio Murillo',
        lastSync: 'Hace 5 s',
        currentPassengers: 24,
        totalCapacity: 80,
        peakPassengersReached: 68,
        peakStopName: 'Est. Joaquín Barrios Polo',
        hasActivePeak: false,
        appDirectPassengers: 510,
        cashPassengers: 155,
        fareCop: 3100,
        totalBalanceCop: 2061500,
        fuelConsumedGallons: 23.5,
        fuelCostCop: 368950,
        fuelEfficiencyKmPerGal: 7.4,
        tankLevelPct: 41,
        position: {lat: 10.9852, lng: -74.7798},
        etaLabel: '1m',
        checkpoints: buildCheckpoints('E-03', 6, 'Est. Joaquín Barrios Polo', 3.5, 9, 18),
        traceEvents: [
          {
            id: 'tr-b221-1',
            time: '09:18',
            checkpoint: 'Portal de Soledad',
            eventTitle: 'Despacho turno completo',
            detail: 'Recorrido sin novedades mecánicas.',
            paxDelta: '+38 pax',
          },
          {
            id: 'tr-b221-2',
            time: '10:12',
            checkpoint: 'Est. Parque Cultural',
            eventTitle: 'Cierre de sentido ida',
            detail: 'Descenso masivo en centro histórico.',
            paxDelta: '-34 pax',
          },
        ],
      },
    ],
    peaks: [
      {
        id: 'pk-e03-1',
        routeId: 'E-03',
        busId: 'B-205',
        stopName: 'Est. Buenos Aires (Calle 45 Murillo)',
        timeWindow: '10:04 – 10:22 AM',
        peakPassengers: 77,
        busCapacity: 80,
        peakOccupancyPct: 96,
        waitingQueueCount: 34,
        severity: 'crítico',
        status: 'activo',
        actionSummary: 'Restricción temporal de solo descenso en La Arenosa; pendiente unidad de relevo',
        resultSummary: 'Aforo actual en 90% (72/80 pax); se requiere refuerzo para despejar cola en Murillo',
        traceability: [
          {
            id: 'step-e1',
            time: '10:04 AM',
            phase: 'Detección',
            actor: 'Telemetría APC #B-205',
            description: 'Saturación del 96% (77/80 pax) tras retraso vial de 6 minutos en Murillo.',
          },
          {
            id: 'step-e2',
            time: '10:07 AM',
            phase: 'Acción aplicada',
            actor: 'Centro de Control BAQ',
            description: 'Instrucción de solo descenso en Est. La Arenosa y aviso a pasajeros hacia #B-214.',
          },
          {
            id: 'step-e3',
            time: '10:15 AM',
            phase: 'Seguimiento',
            actor: 'Consola #B-205 (María F. Gómez)',
            description: 'Aforo descendió levemente a 72/80 pax (90%), pero permanecen 34 usuarios en estación.',
          },
        ],
      },
    ],
  },
  {
    id: 'A-12',
    code: 'A-12',
    name: 'Circunvalar – Est. Esthercita',
    corridor: 'Alimentador Calle 70 / Cra 46',
    category: 'alimentador',
    fareCop: 3100,
    scheduledTripsToday: 30,
    completedTripsToday: 19,
    routeTotalCompletionPct: 63,
    buses: [
      {
        id: 'B-118',
        plate: 'WOK-118',
        driver: 'Javier Polo Peña',
        statusLabel: 'En ruta',
        completionPct: 50,
        completedStops: 3,
        totalStops: 6,
        distanceCoveredKm: 4.8,
        routeLengthKm: 9.6,
        currentStop: 'Calle 70 con Cra 27',
        nextStop: 'Est. Esthercita Forero',
        lastSync: 'Hace 7 s',
        currentPassengers: 27,
        totalCapacity: 50,
        peakPassengersReached: 41,
        peakStopName: 'Barrio El Bosque',
        hasActivePeak: false,
        appDirectPassengers: 264,
        cashPassengers: 92,
        fareCop: 3100,
        totalBalanceCop: 1103600,
        fuelConsumedGallons: 11.2,
        fuelCostCop: 175840,
        fuelEfficiencyKmPerGal: 9.8,
        tankLevelPct: 74,
        position: {lat: 10.9918, lng: -74.8091},
        etaLabel: '6m',
        checkpoints: buildCheckpoints('A-12', 3, 'Barrio El Bosque', 1.9, 9, 55),
        traceEvents: [
          {
            id: 'tr-b118-1',
            time: '09:55',
            checkpoint: 'Circunvalar Cra 38',
            eventTitle: 'Inicio de circuito alimentador',
            detail: 'Salida con aire acondicionado nominal y 14 usuarios.',
            paxDelta: '+14 pax',
          },
          {
            id: 'tr-b118-2',
            time: '10:08',
            checkpoint: 'Barrio El Bosque',
            eventTitle: 'Pico vecinal controlado (82%)',
            detail: 'Carga máxima de 41/50 pax antes de conexión troncal.',
            paxDelta: '+18 pax',
          },
        ],
      },
      {
        id: 'B-126',
        plate: 'WOK-126',
        driver: 'Óscar D. Villalba',
        statusLabel: 'En ruta',
        completionPct: 67,
        completedStops: 4,
        totalStops: 6,
        distanceCoveredKm: 6.4,
        routeLengthKm: 9.6,
        currentStop: 'Est. Esthercita Forero',
        nextStop: 'Cra 46 con Calle 72',
        lastSync: 'Hace 12 s',
        currentPassengers: 38,
        totalCapacity: 50,
        peakPassengersReached: 44,
        peakStopName: 'Barrio El Bosque',
        hasActivePeak: false,
        appDirectPassengers: 289,
        cashPassengers: 105,
        fareCop: 3100,
        totalBalanceCop: 1221400,
        fuelConsumedGallons: 12.6,
        fuelCostCop: 197820,
        fuelEfficiencyKmPerGal: 9.4,
        tankLevelPct: 67,
        position: {lat: 10.9924, lng: -74.8058},
        etaLabel: '4m',
        checkpoints: buildCheckpoints('A-12', 4, 'Barrio El Bosque', 1.9, 9, 40),
        traceEvents: [
          {
            id: 'tr-b126-1',
            time: '09:40',
            checkpoint: 'Circunvalar Cra 38',
            eventTitle: 'Salida puntual',
            detail: 'Transbordo integrado activado con ventana de 45 min.',
            paxDelta: '+17 pax',
          },
          {
            id: 'tr-b126-2',
            time: '10:03',
            checkpoint: 'Est. Esthercita Forero',
            eventTitle: 'Transferencia a Troncal T-01',
            detail: '19 pasajeros transfirieron a la red troncal sin costo adicional.',
            paxDelta: '-19 pax',
          },
        ],
      },
      {
        id: 'B-133',
        plate: 'WOK-133',
        driver: 'Paola A. Navarro',
        statusLabel: 'En ruta',
        completionPct: 72,
        completedStops: 4,
        totalStops: 6,
        distanceCoveredKm: 6.9,
        routeLengthKm: 9.6,
        currentStop: 'Est. Esthercita Forero',
        nextStop: 'Cra 46 con Calle 72',
        lastSync: 'Hace 10 s',
        currentPassengers: 31,
        totalCapacity: 50,
        peakPassengersReached: 39,
        peakStopName: 'Calle 70 con Cra 27',
        hasActivePeak: false,
        appDirectPassengers: 245,
        cashPassengers: 78,
        fareCop: 3100,
        totalBalanceCop: 1001300,
        fuelConsumedGallons: 10.9,
        fuelCostCop: 171130,
        fuelEfficiencyKmPerGal: 10.1,
        tankLevelPct: 71,
        position: {lat: 10.9941, lng: -74.8124},
        etaLabel: '5m',
        checkpoints: buildCheckpoints('A-12', 4, 'Calle 70 con Cra 27', 1.9, 9, 25),
        traceEvents: [
          {
            id: 'tr-b133-1',
            time: '09:25',
            checkpoint: 'Circunvalar Cra 38',
            eventTitle: 'Despacho turno intermedio',
            detail: 'Operación estable en zona suroccidental.',
            paxDelta: '+16 pax',
          },
        ],
      },
    ],
    peaks: [
      {
        id: 'pk-a12-1',
        routeId: 'A-12',
        busId: 'B-126',
        stopName: 'Barrio El Bosque (Sector La Paz)',
        timeWindow: '08:05 – 08:35 AM',
        peakPassengers: 44,
        busCapacity: 50,
        peakOccupancyPct: 88,
        waitingQueueCount: 14,
        severity: 'alto',
        status: 'resuelto',
        actionSummary: 'Adelanto de salida de #B-118 en 4 min para cubrir demanda escolar y laboral',
        resultSummary: 'Aforo equilibrado bajo 76% y transbordo fluido en Est. Esthercita Forero',
        traceability: [
          {
            id: 'step-a1',
            time: '08:07 AM',
            phase: 'Detección',
            actor: 'APC #B-126',
            description: 'Ocupación alcanzó 44/50 pax (88%) en paradero El Bosque.',
          },
          {
            id: 'step-a2',
            time: '08:09 AM',
            phase: 'Acción aplicada',
            actor: 'Despacho Alimentadores',
            description: 'Se adelantó 4 minutos la salida de #B-118 desde Circunvalar Cra 38.',
          },
          {
            id: 'step-a3',
            time: '08:21 AM',
            phase: 'Resultado',
            actor: 'Control Operativo',
            description: 'Pico absorbido; 100% de pasajeros realizaron transbordo a Troncal T-01.',
          },
        ],
      },
    ],
  },
  {
    id: 'C-72',
    code: 'C-72',
    name: 'Corredor Calle 72 – Vía 40',
    corridor: 'Calle 72 / Zona Franca',
    category: 'alimentador',
    fareCop: 3000,
    scheduledTripsToday: 28,
    completedTripsToday: 16,
    routeTotalCompletionPct: 57,
    buses: [
      {
        id: 'B-408',
        plate: 'WOK-408',
        driver: 'Hernán R. Osorio',
        statusLabel: 'En ruta',
        completionPct: 67,
        completedStops: 4,
        totalStops: 6,
        distanceCoveredKm: 6.7,
        routeLengthKm: 10.0,
        currentStop: 'Est. La Catorce',
        nextStop: 'Cra 38 con Calle 72',
        lastSync: 'Hace 15 s',
        currentPassengers: 43,
        totalCapacity: 55,
        peakPassengersReached: 49,
        peakStopName: 'Romelio Martínez',
        hasActivePeak: true,
        appDirectPassengers: 318,
        cashPassengers: 129,
        fareCop: 3000,
        totalBalanceCop: 1341000,
        fuelConsumedGallons: 14.2,
        fuelCostCop: 222940,
        fuelEfficiencyKmPerGal: 8.9,
        tankLevelPct: 60,
        position: {lat: 10.9942, lng: -74.8065},
        etaLabel: '3m',
        checkpoints: buildCheckpoints('C-72', 4, 'Romelio Martínez', 2.0, 9, 48),
        traceEvents: [
          {
            id: 'tr-b408-1',
            time: '09:48',
            checkpoint: 'Vía 40 con Calle 72',
            eventTitle: 'Inicio de recorrido este-oeste',
            detail: 'Tráfico fluido por Vía 40.',
            paxDelta: '+18 pax',
          },
          {
            id: 'tr-b408-2',
            time: '10:06',
            checkpoint: 'Romelio Martínez',
            eventTitle: 'Pico comercial en Calle 72 (89%)',
            detail: '49/55 pax al cruzar Cra 46; 6 descensos en La Catorce.',
            paxDelta: '+20 / -6 pax',
          },
        ],
      },
      {
        id: 'B-415',
        plate: 'WOK-415',
        driver: 'Diana C. Molina',
        statusLabel: 'En ruta',
        completionPct: 33,
        completedStops: 2,
        totalStops: 6,
        distanceCoveredKm: 3.3,
        routeLengthKm: 10.0,
        currentStop: 'Buenavista / Cra 53',
        nextStop: 'Romelio Martínez',
        lastSync: 'Hace 6 s',
        currentPassengers: 29,
        totalCapacity: 55,
        peakPassengersReached: 38,
        peakStopName: 'Buenavista / Cra 53',
        hasActivePeak: false,
        appDirectPassengers: 276,
        cashPassengers: 98,
        fareCop: 3000,
        totalBalanceCop: 1122000,
        fuelConsumedGallons: 11.8,
        fuelCostCop: 185260,
        fuelEfficiencyKmPerGal: 9.2,
        tankLevelPct: 69,
        position: {lat: 10.9982, lng: -74.7968},
        etaLabel: '7m',
        checkpoints: buildCheckpoints('C-72', 2, 'Buenavista / Cra 53', 2.0, 10, 8),
        traceEvents: [
          {
            id: 'tr-b415-1',
            time: '10:08',
            checkpoint: 'Vía 40 con Calle 72',
            eventTitle: 'Despacho corredor Calle 72',
            detail: 'Aire acondicionado al 100%, sin desvíos activos.',
            paxDelta: '+12 pax',
          },
        ],
      },
      {
        id: 'B-422',
        plate: 'WOK-422',
        driver: 'Luis E. Pertuz',
        statusLabel: 'Finalizando',
        completionPct: 83,
        completedStops: 5,
        totalStops: 6,
        distanceCoveredKm: 8.3,
        routeLengthKm: 10.0,
        currentStop: 'Cra 38 con Calle 72',
        nextStop: 'Las Delicias',
        lastSync: 'Hace 9 s',
        currentPassengers: 22,
        totalCapacity: 55,
        peakPassengersReached: 45,
        peakStopName: 'Est. La Catorce',
        hasActivePeak: false,
        appDirectPassengers: 304,
        cashPassengers: 115,
        fareCop: 3000,
        totalBalanceCop: 1257000,
        fuelConsumedGallons: 15.1,
        fuelCostCop: 237070,
        fuelEfficiencyKmPerGal: 8.6,
        tankLevelPct: 51,
        position: {lat: 10.9905, lng: -74.8135},
        etaLabel: '2m',
        checkpoints: buildCheckpoints('C-72', 5, 'Est. La Catorce', 2.0, 9, 24),
        traceEvents: [
          {
            id: 'tr-b422-1',
            time: '09:24',
            checkpoint: 'Vía 40 con Calle 72',
            eventTitle: 'Despacho regular',
            detail: 'Recorrido completo en curso.',
            paxDelta: '+19 pax',
          },
        ],
      },
    ],
    peaks: [
      {
        id: 'pk-c72-1',
        routeId: 'C-72',
        busId: 'B-408',
        stopName: 'Romelio Martínez (Calle 72 con Cra 46)',
        timeWindow: '10:04 – 10:19 AM',
        peakPassengers: 49,
        busCapacity: 55,
        peakOccupancyPct: 89,
        waitingQueueCount: 16,
        severity: 'alto',
        status: 'mitigado',
        actionSummary: 'Coordinación de frecuencia con #B-415 a 5 min de distancia en Cra 53',
        resultSummary: 'Aforo actual bajó a 78% (43/55 pax) al conectar con Est. La Catorce',
        traceability: [
          {
            id: 'step-c1',
            time: '10:04 AM',
            phase: 'Detección',
            actor: 'APC #B-408',
            description: 'Demanda alta en zona comercial Calle 72 elevó ocupación a 49/55 pax (89%).',
          },
          {
            id: 'step-c2',
            time: '10:06 AM',
            phase: 'Acción aplicada',
            actor: 'Centro de Control',
            description: 'Se redujo retención en semáforo de Cra 53 para acercar a #B-415 a 5 minutos.',
          },
          {
            id: 'step-c3',
            time: '10:14 AM',
            phase: 'Resultado',
            actor: 'Trazabilidad Calle 72',
            description: 'Ocupación bajó a 78% y #B-415 recogió el remanente en Cra 53.',
          },
        ],
      },
    ],
  },
  {
    id: 'S-02',
    code: 'S-02',
    name: 'Portal Soledad – Retorno Norte',
    corridor: 'Troncal Murillo / Cra 38',
    category: 'troncal',
    fareCop: 3100,
    scheduledTripsToday: 34,
    completedTripsToday: 23,
    routeTotalCompletionPct: 68,
    buses: [
      {
        id: 'B-502',
        plate: 'WOK-502',
        driver: 'Jorge I. Rangel',
        statusLabel: 'En ruta',
        completionPct: 67,
        completedStops: 4,
        totalStops: 6,
        distanceCoveredKm: 10.7,
        routeLengthKm: 16.0,
        currentStop: 'Barrio El Recreo',
        nextStop: 'Est. Joe Arroyo',
        lastSync: 'Hace 11 s',
        currentPassengers: 58,
        totalCapacity: 80,
        peakPassengersReached: 67,
        peakStopName: 'Cra 38 con Murillo',
        hasActivePeak: false,
        appDirectPassengers: 398,
        cashPassengers: 112,
        fareCop: 3100,
        totalBalanceCop: 1581000,
        fuelConsumedGallons: 19.6,
        fuelCostCop: 307720,
        fuelEfficiencyKmPerGal: 7.7,
        tankLevelPct: 57,
        position: {lat: 10.9845, lng: -74.8012},
        etaLabel: '4m',
        checkpoints: buildCheckpoints('S-02', 4, 'Cra 38 con Murillo', 3.2, 9, 42),
        traceEvents: [
          {
            id: 'tr-b502-1',
            time: '09:42',
            checkpoint: 'Portal Soledad',
            eventTitle: 'Inicio de ruta troncal S-02',
            detail: 'Salida en hora valle con 29 pasajeros.',
            paxDelta: '+29 pax',
          },
          {
            id: 'tr-b502-2',
            time: '10:01',
            checkpoint: 'Cra 38 con Murillo',
            eventTitle: 'Paso por nodo Cra 38 (84%)',
            detail: 'Pico moderado contenido sin necesidad de refuerzo adicional.',
            paxDelta: '+22 pax',
          },
        ],
      },
      {
        id: 'B-511',
        plate: 'WOK-511',
        driver: 'Natalia P. Castro',
        statusLabel: 'En ruta',
        completionPct: 83,
        completedStops: 5,
        totalStops: 6,
        distanceCoveredKm: 13.3,
        routeLengthKm: 16.0,
        currentStop: 'Est. Joe Arroyo',
        nextStop: 'Retorno Norte',
        lastSync: 'Hace 6 s',
        currentPassengers: 49,
        totalCapacity: 80,
        peakPassengersReached: 64,
        peakStopName: 'Calle 30 / Simón Bolívar',
        hasActivePeak: false,
        appDirectPassengers: 424,
        cashPassengers: 121,
        fareCop: 3100,
        totalBalanceCop: 1689500,
        fuelConsumedGallons: 20.8,
        fuelCostCop: 326560,
        fuelEfficiencyKmPerGal: 7.9,
        tankLevelPct: 52,
        position: {lat: 10.9964, lng: -74.8086},
        etaLabel: '2m',
        checkpoints: buildCheckpoints('S-02', 5, 'Calle 30 / Simón Bolívar', 3.2, 9, 26),
        traceEvents: [
          {
            id: 'tr-b511-1',
            time: '09:26',
            checkpoint: 'Portal Soledad',
            eventTitle: 'Salida troncal',
            detail: 'Validación QR 78% del total de abordajes.',
            paxDelta: '+31 pax',
          },
        ],
      },
      {
        id: 'B-519',
        plate: 'WOK-519',
        driver: 'Eder M. Cervantes',
        statusLabel: 'En ruta',
        completionPct: 50,
        completedStops: 3,
        totalStops: 6,
        distanceCoveredKm: 8.0,
        routeLengthKm: 16.0,
        currentStop: 'Cra 38 con Murillo',
        nextStop: 'Barrio El Recreo',
        lastSync: 'Hace 13 s',
        currentPassengers: 53,
        totalCapacity: 80,
        peakPassengersReached: 61,
        peakStopName: 'Cra 38 con Murillo',
        hasActivePeak: false,
        appDirectPassengers: 336,
        cashPassengers: 94,
        fareCop: 3100,
        totalBalanceCop: 1333000,
        fuelConsumedGallons: 16.4,
        fuelCostCop: 257480,
        fuelEfficiencyKmPerGal: 8.0,
        tankLevelPct: 66,
        position: {lat: 10.9762, lng: -74.7985},
        etaLabel: '5m',
        checkpoints: buildCheckpoints('S-02', 3, 'Cra 38 con Murillo', 3.2, 9, 58),
        traceEvents: [
          {
            id: 'tr-b519-1',
            time: '09:58',
            checkpoint: 'Portal Soledad',
            eventTitle: 'Salida según itinerario',
            detail: 'Frecuencia de 14 min respecto a #B-502.',
            paxDelta: '+26 pax',
          },
        ],
      },
    ],
    peaks: [
      {
        id: 'pk-s02-1',
        routeId: 'S-02',
        busId: 'B-502',
        stopName: 'Cra 38 con Calle 45 (Murillo)',
        timeWindow: '07:20 – 07:55 AM',
        peakPassengers: 72,
        busCapacity: 80,
        peakOccupancyPct: 90,
        waitingQueueCount: 22,
        severity: 'alto',
        status: 'resuelto',
        actionSummary: 'Sincronización de salida doble desde Portal Soledad cada 5 min',
        resultSummary: 'Afluencia reducida a 72% antes de ingresar al Barrio El Recreo',
        traceability: [
          {
            id: 'step-s1',
            time: '07:22 AM',
            phase: 'Detección',
            actor: 'APC #B-502',
            description: 'Pico matutino en nodo Cra 38 alcanzó 72/80 pax (90%).',
          },
          {
            id: 'step-s2',
            time: '07:25 AM',
            phase: 'Acción aplicada',
            actor: 'Centro de Control',
            description: 'Despacho escalonado de #B-519 con intervalo de 5 min.',
          },
          {
            id: 'step-s3',
            time: '07:45 AM',
            phase: 'Resultado',
            actor: 'Control de Frecuencia',
            description: 'Niveles normalizados por debajo del 75% en todo el corredor.',
          },
        ],
      },
    ],
  },
];

const ROUTE_FLEET_TARGETS: Record<
  string,
  {
    targetCount: number;
    idPrefixNum: number;
    capacity: number;
    routeLengthKm: number;
    kmPerStop: number;
    scheduledTripsToday: number;
    completedTripsToday: number;
    corridorPath: LatLng[];
  }
> = {
  'T-01': {
    targetCount: 36,
    idPrefixNum: 300,
    capacity: 80,
    routeLengthKm: 14.4,
    kmPerStop: 2.4,
    scheduledTripsToday: 180,
    completedTripsToday: 132,
    corridorPath: [
      {lat: 11.0065, lng: -74.8152},
      {lat: 10.9992, lng: -74.8104},
      {lat: 10.9953, lng: -74.8074},
      {lat: 10.9939, lng: -74.8069},
      {lat: 10.9922, lng: -74.8056},
      {lat: 10.9889, lng: -74.7945},
      {lat: 10.9822, lng: -74.7832},
    ],
  },
  'E-03': {
    targetCount: 32,
    idPrefixNum: 200,
    capacity: 80,
    routeLengthKm: 17.6,
    kmPerStop: 3.5,
    scheduledTripsToday: 160,
    completedTripsToday: 128,
    corridorPath: [
      {lat: 10.9612, lng: -74.8095},
      {lat: 10.9685, lng: -74.8045},
      {lat: 10.9742, lng: -74.7985},
      {lat: 10.9801, lng: -74.7888},
      {lat: 10.9848, lng: -74.7805},
    ],
  },
  'A-12': {
    targetCount: 24,
    idPrefixNum: 100,
    capacity: 50,
    routeLengthKm: 9.6,
    kmPerStop: 1.9,
    scheduledTripsToday: 120,
    completedTripsToday: 78,
    corridorPath: [
      {lat: 10.9968, lng: -74.8158},
      {lat: 10.9934, lng: -74.8108},
      {lat: 10.9922, lng: -74.8056},
      {lat: 10.9902, lng: -74.8024},
    ],
  },
  'C-72': {
    targetCount: 28,
    idPrefixNum: 400,
    capacity: 55,
    routeLengthKm: 10.0,
    kmPerStop: 2.0,
    scheduledTripsToday: 140,
    completedTripsToday: 84,
    corridorPath: [
      {lat: 11.0005, lng: -74.7918},
      {lat: 10.9974, lng: -74.7988},
      {lat: 10.9939, lng: -74.8069},
      {lat: 10.9901, lng: -74.8155},
    ],
  },
  'S-02': {
    targetCount: 38,
    idPrefixNum: 500,
    capacity: 80,
    routeLengthKm: 16.0,
    kmPerStop: 3.2,
    scheduledTripsToday: 190,
    completedTripsToday: 131,
    corridorPath: [
      {lat: 10.9585, lng: -74.8062},
      {lat: 10.9695, lng: -74.8012},
      {lat: 10.9792, lng: -74.7982},
      {lat: 10.9885, lng: -74.8034},
      {lat: 10.9972, lng: -74.8091},
    ],
  },
};

const DRIVER_POOL = [
  'Mateo A. Julio',
  'Valentina R. Escorcia',
  'Sebastián D. Mejía',
  'Camila A. Torres',
  'Daniel E. Orozco',
  'Yuliana M. Arteta',
  'Fabián L. Padilla',
  'Katerine S. Barrios',
  'Brayan J. Charris',
  'Luisa F. Mercado',
  'Kevin A. Consuegra',
  'Mariana C. Arrieta',
  'Cristian P. Viloria',
  'Andrea L. Pacheco',
  'Jhonatan E. Ariza',
  'Tatiana M. Visbal',
  'Yeison R. Redondo',
  'Daniela K. Buelvas',
  'Esteban G. Donado',
  'Wendy P. Cervantes',
  'Mauricio A. Molinares',
  'Nadia L. Iguarán',
  'Alvaro J. Fontalvo',
  'Gina M. Barraza',
  'Deivis E. Morales',
  'Saray C. Bolívar',
  'Humberto L. Acosta',
  'Lina M. Ospino',
  'Jairo D. Maestre',
  'Karina P. Niebles',
  'Ricardo A. Márquez',
  'Yidis M. Roa',
  'Camilo J. Paternina',
  'Melissa R. Silvera',
  'Sergio A. Vives',
  'Paola D. Montero',
];

function interpolateAlongPath(path: LatLng[], t: number, lateralJitter: number): LatLng {
  if (path.length === 0) return {lat: 10.9939, lng: -74.8069};
  if (path.length === 1) return path[0];
  const clamped = Math.max(0.02, Math.min(0.98, t));
  const scaled = clamped * (path.length - 1);
  const idx = Math.min(path.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const a = path[idx];
  const b = path[idx + 1];
  return {
    lat: Number((a.lat + (b.lat - a.lat) * frac + lateralJitter * 0.00045).toFixed(5)),
    lng: Number((a.lng + (b.lng - a.lng) * frac - lateralJitter * 0.00045).toFixed(5)),
  };
}

function expandRouteFleet(route: AdminRouteRecord): AdminRouteRecord {
  const cfg = ROUTE_FLEET_TARGETS[route.id];
  if (!cfg) return route;

  const existingIds = new Set(route.buses.map((b) => b.id));
  const stops = ROUTE_STOP_TEMPLATES[route.id] ?? ROUTE_STOP_TEMPLATES['T-01'];
  const totalStops = stops.length;
  const generated: AdminRouteBus[] = [...route.buses];

  let seq = 1;
  while (generated.length < cfg.targetCount) {
    const unitNum = cfg.idPrefixNum + seq;
    seq += 1;
    const busId = `B-${unitNum}`;
    if (existingIds.has(busId)) continue;
    existingIds.add(busId);

    const idx = generated.length;
    const progressRatio = ((idx * 17 + seq * 7) % 85 + 12) / 100; // 0.12 .. 0.96
    const completedStops = Math.max(1, Math.min(totalStops, Math.round(progressRatio * totalStops)));
    const completionPct = Math.round((completedStops / totalStops) * 100);
    const currentStop = stops[Math.max(0, completedStops - 1)];
    const nextStop =
      completedStops < totalStops ? stops[completedStops] : 'Retorno a Patio';

    const statusCycle = (idx * 5 + seq) % 14;
    const statusLabel: AdminRouteBus['statusLabel'] =
      statusCycle === 0 || statusCycle === 7
        ? 'Demora leve'
        : statusCycle === 3
        ? 'Refuerzo activo'
        : completedStops === totalStops
        ? 'Finalizando'
        : 'En ruta';

    const baseLoadPct =
      statusLabel === 'Demora leve'
        ? 86 + ((idx * 3) % 11)
        : statusLabel === 'Finalizando'
        ? 22 + ((idx * 7) % 28)
        : 40 + ((idx * 11 + seq * 3) % 48);
    const currentPassengers = Math.min(
      cfg.capacity,
      Math.max(8, Math.round((baseLoadPct / 100) * cfg.capacity))
    );
    const peakPassengersReached = Math.min(
      cfg.capacity,
      Math.max(currentPassengers, currentPassengers + 4 + ((idx * 3) % 12))
    );
    const hasActivePeak =
      Math.round((currentPassengers / cfg.capacity) * 100) >= 85;
    const peakStopName = stops[(idx + 2) % Math.max(1, totalStops - 1)];

    const appDirectPassengers = 210 + ((idx * 29 + seq * 13) % 340);
    const cashPassengers = 58 + ((idx * 17 + seq * 5) % 125);
    const totalBalanceCop = (appDirectPassengers + cashPassengers) * route.fareCop;

    const distanceCoveredKm = Number(
      ((completedStops / totalStops) * cfg.routeLengthKm).toFixed(1)
    );
    const fuelEfficiencyKmPerGal = Number(
      ((cfg.capacity >= 80 ? 7.3 : 9.1) + ((idx % 7) - 3) * 0.15).toFixed(1)
    );
    const fuelConsumedGallons = Number(
      (10.5 + (completionPct / 100) * 11.8 + (idx % 5) * 0.7).toFixed(1)
    );
    const fuelCostCop = Math.round(fuelConsumedGallons * 15700);
    const tankLevelPct = Math.max(24, Math.min(92, 88 - ((idx * 7 + completionPct) % 58)));

    const startHour = 9;
    const startMin = 15 + ((idx * 4) % 44);
    const driver = DRIVER_POOL[(idx + cfg.idPrefixNum) % DRIVER_POOL.length];
    const plateNum = 100 + ((unitNum * 3 + idx * 7) % 899);
    const platePrefix = idx % 2 === 0 ? 'WOK' : 'TMT';
    const lateralJitter = ((idx % 5) - 2) * 0.45;
    const position = interpolateAlongPath(cfg.corridorPath, progressRatio, lateralJitter);
    const etaMinutes = Math.max(1, Math.min(14, 1 + ((idx * 3) % 11)));
    const etaLabel =
      statusLabel === 'Demora leve' ? `+${4 + (idx % 4)}m` : `${etaMinutes}m`;

    generated.push({
      id: busId,
      plate: `${platePrefix}-${plateNum}`,
      driver,
      statusLabel,
      completionPct,
      completedStops,
      totalStops,
      distanceCoveredKm,
      routeLengthKm: cfg.routeLengthKm,
      currentStop,
      nextStop,
      lastSync: `Hace ${4 + ((idx * 3) % 19)} s`,
      currentPassengers,
      totalCapacity: cfg.capacity,
      peakPassengersReached,
      peakStopName,
      hasActivePeak,
      appDirectPassengers,
      cashPassengers,
      fareCop: route.fareCop,
      totalBalanceCop,
      fuelConsumedGallons,
      fuelCostCop,
      fuelEfficiencyKmPerGal,
      tankLevelPct,
      position,
      etaLabel,
      checkpoints: buildCheckpoints(
        route.id,
        completedStops,
        peakStopName,
        cfg.kmPerStop,
        startHour,
        startMin
      ),
      traceEvents: [
        {
          id: `tr-${busId}-1`,
          time: `${String(startHour).padStart(2, '0')}:${String(startMin).padStart(2, '0')}`,
          checkpoint: stops[0],
          eventTitle: 'Inicio de despacho programado',
          detail: `Unidad #${busId} en operación sobre ${route.corridor}.`,
          paxDelta: `+${14 + (idx % 15)} pax`,
        },
        {
          id: `tr-${busId}-2`,
          time: '10:12',
          checkpoint: currentStop,
          eventTitle:
            statusLabel === 'Demora leve'
              ? 'Demora reportada en corredor'
              : 'Paso por paradero de control',
          detail: `Ocupación registrada en ${currentPassengers}/${cfg.capacity} pax. Próxima parada: ${nextStop}.`,
          paxDelta: `${currentPassengers} pax`,
        },
      ],
    });
  }

  return {
    ...route,
    scheduledTripsToday: cfg.scheduledTripsToday,
    completedTripsToday: cfg.completedTripsToday,
    buses: generated,
  };
}

const EXPANDED_ADMIN_ROUTES: AdminRouteRecord[] = BASE_ADMIN_ROUTES.map(expandRouteFleet);

export function getAdminRoutes(extraPax: number = 0): AdminRouteRecord[] {
  if (extraPax <= 0) return EXPANDED_ADMIN_ROUTES;

  return EXPANDED_ADMIN_ROUTES.map((route) => {
    if (route.id !== 'T-01') return route;
    const updatedBuses = route.buses.map((bus) => {
      if (bus.id !== 'B-304') return bus;
      const nextCurrent = Math.min(bus.totalCapacity, bus.currentPassengers + extraPax);
      const nextPeak = Math.max(bus.peakPassengersReached, nextCurrent);
      return {
        ...bus,
        currentPassengers: nextCurrent,
        peakPassengersReached: nextPeak,
        appDirectPassengers: bus.appDirectPassengers + extraPax,
        totalBalanceCop: bus.totalBalanceCop + extraPax * bus.fareCop,
      };
    });
    return {
      ...route,
      buses: updatedBuses,
    };
  });
}

export function getOperatorFleetBuses(extraPax: number = 0): FleetBus[] {
  const routes = getAdminRoutes(extraPax);
  const categoryLabelMap: Record<AdminRouteCategory, string> = {
    troncal: 'Troncal',
    alimentador: 'Alimentador',
    expreso: 'Expreso',
  };

  const result: FleetBus[] = [];
  for (const route of routes) {
    for (const bus of route.buses) {
      const hasDelay = bus.statusLabel === 'Demora leve';
      result.push({
        id: bus.id,
        routeId: route.id,
        routeCode: route.code,
        routeLabel: `${route.code} ${categoryLabelMap[route.category]}`,
        category: route.category,
        plate: bus.plate,
        driver: bus.driver,
        paxCurrent: bus.currentPassengers,
        paxMax: bus.totalCapacity,
        revenueCop: bus.totalBalanceCop,
        status: hasDelay ? bus.etaLabel : bus.statusLabel,
        hasDelay,
        hasActivePeak: bus.hasActivePeak,
        completionPct: bus.completionPct,
        currentStop: bus.currentStop,
        nextStop: bus.nextStop,
        appDirectPassengers: bus.appDirectPassengers,
        cashPassengers: bus.cashPassengers,
        fuelConsumedGallons: bus.fuelConsumedGallons,
        tankLevelPct: bus.tankLevelPct,
        position: bus.position,
        etaLabel: bus.etaLabel,
      });
    }
  }
  return result;
}

export function aggregateRouteStats(route: AdminRouteRecord): AggregatedRouteStats {
  const totalBuses = route.buses.length;
  let sumCompletion = 0;
  let totalCurrentPassengers = 0;
  let totalCapacity = 0;
  let totalAppDirectPassengers = 0;
  let totalCashPassengers = 0;
  let totalBalanceCop = 0;
  let totalFuelGallons = 0;
  let totalFuelCostCop = 0;
  let sumKmPerGal = 0;

  for (const bus of route.buses) {
    sumCompletion += bus.completionPct;
    totalCurrentPassengers += bus.currentPassengers;
    totalCapacity += bus.totalCapacity;
    totalAppDirectPassengers += bus.appDirectPassengers;
    totalCashPassengers += bus.cashPassengers;
    totalBalanceCop += bus.totalBalanceCop;
    totalFuelGallons += bus.fuelConsumedGallons;
    totalFuelCostCop += bus.fuelCostCop;
    sumKmPerGal += bus.fuelEfficiencyKmPerGal;
  }

  const totalPaidPassengers = totalAppDirectPassengers + totalCashPassengers;
  const activePeaksCount = route.peaks.filter((p) => p.status === 'activo').length;

  return {
    totalBuses,
    routeTotalCompletionPct:
      totalBuses > 0
        ? Math.round((route.routeTotalCompletionPct * 0.5) + (sumCompletion / totalBuses) * 0.5)
        : route.routeTotalCompletionPct,
    totalCurrentPassengers,
    totalCapacity,
    occupancyPct:
      totalCapacity > 0 ? Math.round((totalCurrentPassengers / totalCapacity) * 100) : 0,
    totalAppDirectPassengers,
    totalCashPassengers,
    totalPaidPassengers,
    appPaymentSharePct:
      totalPaidPassengers > 0
        ? Math.round((totalAppDirectPassengers / totalPaidPassengers) * 100)
        : 0,
    totalBalanceCop,
    totalFuelGallons: Number(totalFuelGallons.toFixed(1)),
    totalFuelLiters: Number((totalFuelGallons * 3.785).toFixed(1)),
    totalFuelCostCop,
    avgKmPerGallon:
      totalBuses > 0 ? Number((sumKmPerGal / totalBuses).toFixed(1)) : 0,
    activePeaksCount,
    totalPeaksCount: route.peaks.length,
  };
}

export function buildRouteAdministrationCsv(route: AdminRouteRecord): string {
  const headers = [
    'Ruta',
    'Bus ID',
    'Placa',
    'Conductor',
    'Estado',
    'Completado (%)',
    'Paraderos',
    'Pasajeros Actuales',
    'Capacidad Total',
    'Pico Alcanzado',
    'Pago App Directo (pax)',
    'Pago Efectivo (pax)',
    'Saldo Total (COP)',
    'Consumo Gasolina (gal)',
    'Costo Gasolina (COP)',
    'Rendimiento (km/gal)',
  ];

  const rows = route.buses.map((b) =>
    [
      route.code,
      `#${b.id}`,
      b.plate,
      `"${b.driver}"`,
      b.statusLabel,
      `${b.completionPct}%`,
      `${b.completedStops}/${b.totalStops}`,
      b.currentPassengers.toString(),
      b.totalCapacity.toString(),
      `${b.peakPassengersReached} (${b.peakStopName})`,
      b.appDirectPassengers.toString(),
      b.cashPassengers.toString(),
      b.totalBalanceCop.toString(),
      b.fuelConsumedGallons.toFixed(1),
      b.fuelCostCop.toString(),
      b.fuelEfficiencyKmPerGal.toFixed(1),
    ].join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}
