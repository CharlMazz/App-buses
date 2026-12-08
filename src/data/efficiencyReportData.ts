export type EfficiencyRouteCategory = 'troncal' | 'alimentador' | 'expreso';

export type ShiftWindowId = 'full' | 'morning' | 'midday' | 'afternoon';

export interface HourlyOccupancyPoint {
  hour: number; // 5..22
  hourLabel: string; // "05:00".."22:00"
  occupancyPct: number; // 0..100
  passengersPerHour: number;
  activeUnits: number;
}

export interface RouteEfficiencySeries {
  id: string;
  code: string;
  name: string;
  corridor: string;
  category: EfficiencyRouteCategory;
  color: string;
  capacityPerUnit: number;
  points: HourlyOccupancyPoint[];
}

export interface ShiftWindowOption {
  id: ShiftWindowId;
  label: string;
  shortLabel: string;
  startHour: number;
  endHour: number;
}

export const SHIFT_WINDOWS: ShiftWindowOption[] = [
  {
    id: 'full',
    label: 'Jornada completa (05:00 – 22:00)',
    shortLabel: 'Todo el día',
    startHour: 5,
    endHour: 22,
  },
  {
    id: 'morning',
    label: 'Pico mañana (05:00 – 10:00)',
    shortLabel: 'Mañana',
    startHour: 5,
    endHour: 10,
  },
  {
    id: 'midday',
    label: 'Valle medio (10:00 – 16:00)',
    shortLabel: 'Mediodía',
    startHour: 10,
    endHour: 16,
  },
  {
    id: 'afternoon',
    label: 'Pico tarde (16:00 – 22:00)',
    shortLabel: 'Tarde',
    startHour: 16,
    endHour: 22,
  },
];

export const OPTIMAL_BAND = {
  minPct: 45,
  maxPct: 75,
  saturationPct: 85,
} as const;

const HOURS = Array.from({length: 18}, (_, idx) => idx + 5); // 05:00 .. 22:00

function formatHour(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

function buildHourlyPoints(
  occupancies: number[],
  capacityPerUnit: number,
  unitsByHour: number[]
): HourlyOccupancyPoint[] {
  return HOURS.map((hour, idx) => {
    const occupancyPct = occupancies[idx] ?? 50;
    const activeUnits = unitsByHour[idx] ?? 6;
    const passengersPerHour = Math.round((occupancyPct / 100) * capacityPerUnit * activeUnits);
    return {
      hour,
      hourLabel: formatHour(hour),
      occupancyPct,
      passengersPerHour,
      activeUnits,
    };
  });
}

// 18 hourly readings (05:00 to 22:00) calibrated to Barranquilla transit demand curves
const BASE_SERIES_CONFIG: Array<{
  id: string;
  code: string;
  name: string;
  corridor: string;
  category: EfficiencyRouteCategory;
  color: string;
  capacityPerUnit: number;
  occupancies: number[];
  unitsByHour: number[];
}> = [
  {
    id: 'T-01',
    code: 'T-01',
    name: 'Portal Norte – Paseo Bolívar',
    corridor: 'Troncal Cra 46',
    category: 'troncal',
    color: '#38BDF8',
    capacityPerUnit: 80,
    occupancies: [38, 64, 82, 79, 63, 46, 48, 56, 52, 47, 55, 68, 84, 88, 74, 58, 43, 31],
    unitsByHour: [22, 30, 36, 36, 32, 26, 26, 28, 28, 26, 30, 34, 36, 36, 32, 28, 24, 20],
  },
  {
    id: 'E-03',
    code: 'E-03',
    name: 'Expreso Murillo – Centro',
    corridor: 'Calle 45 Murillo',
    category: 'expreso',
    color: '#F43F5E',
    capacityPerUnit: 80,
    occupancies: [44, 72, 91, 86, 68, 52, 54, 61, 58, 54, 64, 79, 93, 90, 76, 60, 46, 28],
    unitsByHour: [20, 28, 32, 32, 28, 24, 24, 26, 26, 24, 28, 30, 32, 32, 28, 24, 22, 20],
  },
  {
    id: 'A-12',
    code: 'A-12',
    name: 'Circunvalar – Est. Esthercita',
    corridor: 'Calle 70 / Cra 46',
    category: 'alimentador',
    color: '#10B981',
    capacityPerUnit: 50,
    occupancies: [29, 51, 66, 62, 48, 34, 38, 45, 42, 36, 44, 58, 69, 71, 59, 46, 33, 22],
    unitsByHour: [16, 20, 24, 24, 22, 18, 18, 20, 20, 18, 20, 22, 24, 24, 22, 19, 17, 15],
  },
  {
    id: 'C-72',
    code: 'C-72',
    name: 'Corredor Calle 72 – Vía 40',
    corridor: 'Calle 72',
    category: 'alimentador',
    color: '#F59E0B',
    capacityPerUnit: 55,
    occupancies: [33, 56, 74, 71, 57, 49, 53, 64, 61, 55, 59, 67, 77, 75, 63, 51, 39, 26],
    unitsByHour: [18, 24, 28, 28, 24, 21, 21, 23, 23, 21, 23, 26, 28, 28, 25, 22, 19, 16],
  },
  {
    id: 'S-02',
    code: 'S-02',
    name: 'Portal Soledad – Retorno Norte',
    corridor: 'Troncal Murillo / Cra 38',
    category: 'troncal',
    color: '#A78BFA',
    capacityPerUnit: 80,
    occupancies: [41, 68, 80, 75, 61, 50, 51, 57, 55, 53, 60, 72, 81, 79, 67, 54, 41, 29],
    unitsByHour: [24, 32, 38, 38, 34, 28, 28, 30, 30, 28, 32, 36, 38, 38, 34, 30, 26, 22],
  },
];

export function getRouteEfficiencySeries(extraPax: number = 0): RouteEfficiencySeries[] {
  return BASE_SERIES_CONFIG.map((cfg) => {
    const adjustedOccupancies = cfg.occupancies.map((val, idx) => {
      // Live passenger validations bump current morning-midday window (10:00) on T-01
      if (cfg.id === 'T-01' && idx === 5 && extraPax > 0) {
        return Math.min(98, val + Math.round((extraPax / cfg.capacityPerUnit) * 100));
      }
      return val;
    });

    return {
      id: cfg.id,
      code: cfg.code,
      name: cfg.name,
      corridor: cfg.corridor,
      category: cfg.category,
      color: cfg.color,
      capacityPerUnit: cfg.capacityPerUnit,
      points: buildHourlyPoints(adjustedOccupancies, cfg.capacityPerUnit, cfg.unitsByHour),
    };
  });
}

export interface EfficiencySummary {
  avgOccupancyPct: number;
  optimalBandCoveragePct: number;
  peakHourLabel: string;
  peakOccupancyPct: number;
  peakRouteCode: string;
  mostBalancedRouteCode: string;
  mostBalancedRouteAvg: number;
  totalPassengersWindow: number;
}

export function computeEfficiencySummary(
  visibleSeries: RouteEfficiencySeries[],
  windowOption: ShiftWindowOption
): EfficiencySummary {
  if (visibleSeries.length === 0) {
    return {
      avgOccupancyPct: 0,
      optimalBandCoveragePct: 0,
      peakHourLabel: '--:--',
      peakOccupancyPct: 0,
      peakRouteCode: '—',
      mostBalancedRouteCode: '—',
      mostBalancedRouteAvg: 0,
      totalPassengersWindow: 0,
    };
  }

  let sumPct = 0;
  let count = 0;
  let inOptimalBand = 0;
  let peakOccupancyPct = -1;
  let peakHourLabel = '--:--';
  let peakRouteCode = '—';
  let totalPassengersWindow = 0;

  let mostBalancedRouteCode = visibleSeries[0].code;
  let mostBalancedRouteAvg = 0;
  let bestScore = Infinity;

  for (const route of visibleSeries) {
    const windowPoints = route.points.filter(
      (p) => p.hour >= windowOption.startHour && p.hour <= windowOption.endHour
    );
    if (windowPoints.length === 0) continue;

    let routeSum = 0;
    for (const pt of windowPoints) {
      sumPct += pt.occupancyPct;
      routeSum += pt.occupancyPct;
      count += 1;
      totalPassengersWindow += pt.passengersPerHour;

      if (
        pt.occupancyPct >= OPTIMAL_BAND.minPct &&
        pt.occupancyPct <= OPTIMAL_BAND.maxPct
      ) {
        inOptimalBand += 1;
      }

      if (pt.occupancyPct > peakOccupancyPct) {
        peakOccupancyPct = pt.occupancyPct;
        peakHourLabel = pt.hourLabel;
        peakRouteCode = route.code;
      }
    }

    const routeAvg = routeSum / windowPoints.length;
    // Closest to 60% midpoint of the 45%-75% optimal operating band
    const distanceFromIdeal = Math.abs(routeAvg - 60);
    if (distanceFromIdeal < bestScore) {
      bestScore = distanceFromIdeal;
      mostBalancedRouteCode = route.code;
      mostBalancedRouteAvg = Math.round(routeAvg);
    }
  }

  return {
    avgOccupancyPct: count > 0 ? Math.round(sumPct / count) : 0,
    optimalBandCoveragePct: count > 0 ? Math.round((inOptimalBand / count) * 100) : 0,
    peakHourLabel,
    peakOccupancyPct: peakOccupancyPct > -1 ? peakOccupancyPct : 0,
    peakRouteCode,
    mostBalancedRouteCode,
    mostBalancedRouteAvg,
    totalPassengersWindow,
  };
}

export function buildEfficiencyCsv(
  visibleSeries: RouteEfficiencySeries[],
  windowOption: ShiftWindowOption
): string {
  const headers = [
    'Ruta',
    'Nombre',
    'Corredor',
    'Categoría',
    'Hora',
    'Ocupación Promedio (%)',
    'Pasajeros Estimados/h',
    'Unidades Activas',
    'Estado Operativo',
  ];

  const rows: string[] = [headers.join(',')];

  for (const route of visibleSeries) {
    for (const pt of route.points) {
      if (pt.hour < windowOption.startHour || pt.hour > windowOption.endHour) continue;
      const status =
        pt.occupancyPct >= OPTIMAL_BAND.saturationPct
          ? 'Saturación'
          : pt.occupancyPct >= OPTIMAL_BAND.minPct && pt.occupancyPct <= OPTIMAL_BAND.maxPct
          ? 'Óptimo'
          : pt.occupancyPct < OPTIMAL_BAND.minPct
          ? 'Subutilizado'
          : 'Alta demanda';
      rows.push(
        [
          route.code,
          `"${route.name}"`,
          `"${route.corridor}"`,
          route.category,
          pt.hourLabel,
          pt.occupancyPct.toString(),
          pt.passengersPerHour.toString(),
          pt.activeUnits.toString(),
          status,
        ].join(',')
      );
    }
  }

  return rows.join('\n');
}
