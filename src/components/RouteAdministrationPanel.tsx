import React, {useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  Bus,
  CheckCircle2,
  CreditCard,
  Download,
  Fuel,
  MapPin,
  Route,
  Send,
  TrendingUp,
  Users,
} from 'lucide-react';
import {formatCOP} from '../data/barranquillaTransit';
import {
  aggregateRouteStats,
  buildRouteAdministrationCsv,
  formatShortBusId,
  getAdminRoutes,
  type AdminRouteBus,
  type AdminRouteCategory,
  type AdminRouteRecord,
  type PassengerPeakRecord,
} from '../data/routeAdministrationData';

interface RouteAdministrationPanelProps {
  extraPax: number;
  focusBusRequest?: {routeCode: string; busId: string; nonce: number} | null;
  onInspectBus?: (busId: string) => void;
  onBroadcast?: (message: string) => void;
  onActionFeedback?: (message: string) => void;
}

type RouteCategoryFilter = 'all' | AdminRouteCategory;

function getOccupancyStatus(pct: number): {label: string; textClass: string; barClass: string} {
  if (pct >= 85) {
    return {label: 'Crítico', textClass: 'text-rose-400', barClass: 'bg-rose-500'};
  }
  if (pct >= 65) {
    return {label: 'Alto', textClass: 'text-amber-400', barClass: 'bg-amber-500'};
  }
  return {label: 'Normal', textClass: 'text-teal-400', barClass: 'bg-teal-500'};
}

function getPeakStatusStyle(status: PassengerPeakRecord['status']): {
  label: string;
  className: string;
} {
  if (status === 'activo') {
    return {
      label: 'En gestión activa',
      className: 'text-rose-300 border-rose-500/60 bg-rose-950/50',
    };
  }
  if (status === 'mitigado') {
    return {
      label: 'Mitigado',
      className: 'text-amber-300 border-amber-500/60 bg-amber-950/40',
    };
  }
  return {
    label: 'Resuelto',
    className: 'text-emerald-300 border-emerald-500/60 bg-emerald-950/40',
  };
}

export function RouteAdministrationPanel({
  extraPax,
  focusBusRequest,
  onInspectBus,
  onBroadcast,
  onActionFeedback,
}: RouteAdministrationPanelProps) {
  const [categoryFilter, setCategoryFilter] = useState<RouteCategoryFilter>('all');
  const [selectedRouteId, setSelectedRouteId] = useState<string>('T-01');
  const [selectedBusId, setSelectedBusId] = useState<string>('B-304');
  const [busSearch, setBusSearch] = useState('');
  const [busStatusFilter, setBusStatusFilter] = useState<
    'all' | AdminRouteBus['statusLabel']
  >('all');
  const [busLoadFilter, setBusLoadFilter] = useState<'all' | 'peak' | 'critical' | 'normal'>(
    'all'
  );
  const [peakOverrides, setPeakOverrides] = useState<
    Record<string, Partial<PassengerPeakRecord>>
  >({});

  const routes = useMemo(() => {
    const base = getAdminRoutes(extraPax);
    return base.map((route) => ({
      ...route,
      peaks: route.peaks.map((pk) => {
        const override = peakOverrides[pk.id];
        return override ? {...pk, ...override} : pk;
      }),
    }));
  }, [extraPax, peakOverrides]);

  const filteredRoutes = useMemo(() => {
    if (categoryFilter === 'all') return routes;
    return routes.filter((r) => r.category === categoryFilter);
  }, [routes, categoryFilter]);

  const selectedRoute: AdminRouteRecord = useMemo(() => {
    return (
      filteredRoutes.find((r) => r.id === selectedRouteId) ??
      filteredRoutes[0] ??
      routes[0]
    );
  }, [filteredRoutes, selectedRouteId, routes]);

  useEffect(() => {
    if (!focusBusRequest) return;
    setCategoryFilter('all');
    setSelectedRouteId(focusBusRequest.routeCode);
    setSelectedBusId(focusBusRequest.busId);
  }, [focusBusRequest]);

  useEffect(() => {
    if (!selectedRoute.buses.some((b) => b.id === selectedBusId)) {
      if (selectedRoute.buses[0]) {
        setSelectedBusId(selectedRoute.buses[0].id);
      }
    }
  }, [selectedRoute, selectedBusId]);

  const selectedBus: AdminRouteBus = useMemo(() => {
    return (
      selectedRoute.buses.find((b) => b.id === selectedBusId) ??
      selectedRoute.buses[0]
    );
  }, [selectedRoute, selectedBusId]);

  const filteredRouteBuses = useMemo(() => {
    const q = busSearch.trim().toLowerCase();
    return selectedRoute.buses.filter((bus) => {
      if (busStatusFilter !== 'all' && bus.statusLabel !== busStatusFilter) return false;
      const occPct = Math.round((bus.currentPassengers / bus.totalCapacity) * 100);
      if (busLoadFilter === 'peak' && !bus.hasActivePeak) return false;
      if (busLoadFilter === 'critical' && occPct < 85) return false;
      if (busLoadFilter === 'normal' && occPct >= 85) return false;
      if (!q) return true;
      return (
        bus.id.toLowerCase().includes(q) ||
        bus.plate.toLowerCase().includes(q) ||
        bus.driver.toLowerCase().includes(q) ||
        bus.currentStop.toLowerCase().includes(q)
      );
    });
  }, [selectedRoute.buses, busSearch, busStatusFilter, busLoadFilter]);

  const hasBusFilters =
    busSearch.trim().length > 0 || busStatusFilter !== 'all' || busLoadFilter !== 'all';

  const resetBusFilters = () => {
    setBusSearch('');
    setBusStatusFilter('all');
    setBusLoadFilter('all');
  };

  const routeStats = useMemo(() => aggregateRouteStats(selectedRoute), [selectedRoute]);

  const handleDispatchPeakMitigation = (peak: PassengerPeakRecord) => {
    const now = new Date();
    const timeLabel = now.toLocaleTimeString('es-CO', {
      hour: '2-digit',
      minute: '2-digit',
    });

    if (peak.status === 'activo') {
      const nextStep = {
        id: `step-dyn-${Date.now()}`,
        time: timeLabel,
        phase: 'Acción aplicada' as const,
        actor: 'Centro de Control (Ing. A. Domínguez)',
        description: `Despacho de refuerzo inmediato y priorización de paso para unidad #${peak.busId} en ${peak.stopName}.`,
      };
      setPeakOverrides((prev) => ({
        ...prev,
        [peak.id]: {
          status: 'mitigado',
          actionSummary: `Refuerzo operativo despachado a las ${timeLabel} hacia ${peak.stopName}`,
          resultSummary: 'Unidad de apoyo en ruta; reduciendo cola de espera y nivelando carga',
          traceability: [...peak.traceability, nextStep],
        },
      }));
      onBroadcast?.(
        `Refuerzo activado en ruta ${selectedRoute.code} (${peak.stopName}) para apoyar unidad #${peak.busId}.`
      );
      onActionFeedback?.(
        `Refuerzo despachado para pico en ${peak.stopName} (Ruta ${selectedRoute.code})`
      );
      return;
    }

    if (peak.status === 'mitigado') {
      const nextStep = {
        id: `step-res-${Date.now()}`,
        time: timeLabel,
        phase: 'Resultado' as const,
        actor: 'Centro de Control (Ing. A. Domínguez)',
        description: `Pico cerrado como resuelto tras normalizar ocupación por debajo del 75% en ${peak.stopName}.`,
      };
      setPeakOverrides((prev) => ({
        ...prev,
        [peak.id]: {
          status: 'resuelto',
          resultSummary: `Pico cerrado a las ${timeLabel}; intervalo y ocupación normalizados`,
          traceability: [...peak.traceability, nextStep],
        },
      }));
      onActionFeedback?.(`Pico en ${peak.stopName} marcado como resuelto`);
    }
  };

  const handleExportRouteCsv = () => {
    const csv = buildRouteAdministrationCsv(selectedRoute);
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `administracion-ruta-${selectedRoute.code.toLowerCase()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    onActionFeedback?.(`Reporte CSV de ruta ${selectedRoute.code} descargado`);
  };

  return (
    <section
      id="routeAdministrationSection"
      data-testid="route-administration-section"
      aria-label="Administración de Rutas y Trazabilidad por Bus"
      className="bg-slate-950 rounded-lg border border-slate-800 p-5 space-y-6"
    >
      {/* Header + Category Filter + CSV Export */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Route className="w-4 h-4 text-teal-400 shrink-0" />
            <h2 className="font-headline text-base text-white font-bold">
              Administración de Rutas
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Trazabilidad por bus, avance de recorrido, aforo, gestión de picos, recaudo App/efectivo y consumo de gasolina.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Filtrar administración por categoría de ruta"
            className="inline-flex items-center gap-1 p-1 rounded-md bg-slate-900 border border-slate-800"
          >
            {(
              [
                {id: 'all', label: 'Todas'},
                {id: 'troncal', label: 'Troncales'},
                {id: 'alimentador', label: 'Alimentadores'},
                {id: 'expreso', label: 'Expresos'},
              ] as Array<{id: RouteCategoryFilter; label: string}>
            ).map((tab) => {
              const active = categoryFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategoryFilter(tab.id)}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-slate-800 text-teal-300 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleExportRouteCsv}
            className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-teal-300 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-teal-400" />
            <span>Exportar Ruta {selectedRoute.code}</span>
          </button>
        </div>
      </div>

      {/* Route Selector Strip with Total Completion % per Route */}
      <div
        role="tablist"
        aria-label="Seleccionar ruta para administrar"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5"
      >
        {filteredRoutes.map((route) => {
          const stats = aggregateRouteStats(route);
          const isSelected = route.id === selectedRoute.id;
          return (
            <button
              key={route.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              data-testid={`admin-route-tab-${route.code}`}
              onClick={() => setSelectedRouteId(route.id)}
              className={`p-3 rounded-md border text-left transition-colors cursor-pointer space-y-2 ${
                isSelected
                  ? 'bg-slate-900 border-teal-500 text-white'
                  : 'bg-slate-900/50 border-slate-800 text-slate-300 hover:border-slate-700 hover:bg-slate-900'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-teal-300">
                  {route.code}
                </span>
                <span className="font-mono text-xs font-bold text-white tabular-nums">
                  {stats.routeTotalCompletionPct}%
                </span>
              </div>
              <p className="text-xs font-semibold text-white truncate">{route.name}</p>
              <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  style={{width: `${stats.routeTotalCompletionPct}%`}}
                  className={`h-full rounded-full ${
                    isSelected ? 'bg-teal-400' : 'bg-slate-500'
                  }`}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 tabular-nums">
                <span>{route.buses.length} buses</span>
                <span className={stats.activePeaksCount > 0 ? 'text-rose-400 font-semibold' : ''}>
                  {stats.activePeaksCount > 0
                    ? `${stats.activePeaksCount} pico activo`
                    : `${route.completedTripsToday}/${route.scheduledTripsToday} viajes`}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Route Summary Strip (Unboxed with hairline dividers) */}
      <div
        data-testid="route-admin-summary"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-800 border-y border-slate-800 py-3.5"
      >
        {/* 1. Total Route Completion */}
        <div className="px-3 py-2 first:pl-0 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Completado total de la ruta</span>
            <Route className="w-3.5 h-3.5 text-teal-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span
              data-testid="route-total-completion"
              className="font-headline text-2xl font-bold text-white tabular-nums"
            >
              {routeStats.routeTotalCompletionPct}%
            </span>
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              {selectedRoute.completedTripsToday}/{selectedRoute.scheduledTripsToday} viajes hoy
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              style={{width: `${routeStats.routeTotalCompletionPct}%`}}
              className="h-full rounded-full bg-teal-400"
            />
          </div>
        </div>

        {/* 2. Fleet Capacity & Current Passengers on Route */}
        <div className="px-3 py-2 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Aforo actual / Capacidad flota</span>
            <Users className="w-3.5 h-3.5 text-sky-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span
              data-testid="route-capacity-summary"
              className="font-headline text-2xl font-bold text-white tabular-nums"
            >
              {routeStats.totalCurrentPassengers} / {routeStats.totalCapacity}
            </span>
            <span className="font-mono text-[11px] text-sky-300 tabular-nums">
              {routeStats.occupancyPct}% ocupación
            </span>
          </div>
          <p className="text-[11px] font-mono text-slate-400 tabular-nums">
            {routeStats.totalBuses} buses activos · {routeStats.totalPeaksCount}{' '}
            {routeStats.totalPeaksCount === 1 ? 'pico registrado' : 'picos registrados'}
          </p>
        </div>

        {/* 3. Passengers Paid via App (Direct vs Cash logged via App) */}
        <div className="px-3 py-2 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Pagos mediante la aplicación</span>
            <CreditCard className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span
              data-testid="route-app-payments-total"
              className="font-headline text-2xl font-bold text-emerald-400 tabular-nums"
            >
              {routeStats.totalPaidPassengers.toLocaleString('es-CO')}
            </span>
            <span className="font-mono text-[11px] text-slate-400">pasajeros</span>
          </div>
          <p className="text-[11px] font-mono text-slate-300 tabular-nums">
            <span className="text-teal-300 font-semibold">
              {routeStats.totalAppDirectPassengers.toLocaleString('es-CO')} directo en app
            </span>
            <span aria-hidden="true"> · </span>
            <span className="text-amber-300 font-semibold">
              {routeStats.totalCashPassengers.toLocaleString('es-CO')} en efectivo
            </span>
          </p>
        </div>

        {/* 4. Total Balance & Fuel Consumption */}
        <div className="px-3 py-2 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Saldo total y gasolina</span>
            <Fuel className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <div className="flex items-baseline gap-2 flex-wrap">
            <span
              data-testid="route-total-balance"
              className="font-headline text-2xl font-bold text-teal-300 tabular-nums"
            >
              {formatCOP(routeStats.totalBalanceCop)}
            </span>
            <span className="font-mono text-[11px] text-slate-400">COP</span>
          </div>
          <p
            data-testid="route-total-fuel"
            className="text-[11px] font-mono text-slate-300 tabular-nums"
          >
            <span className="text-amber-300 font-semibold">
              {routeStats.totalFuelGallons} gal ({routeStats.totalFuelLiters} L)
            </span>
            <span aria-hidden="true"> · </span>
            <span className="text-slate-400">
              {formatCOP(routeStats.totalFuelCostCop)} · {routeStats.avgKmPerGallon} km/gal
            </span>
          </p>
        </div>
      </div>

      {/* Bus-by-Bus Breakdown Table */}
      <div className="space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div>
            <h3 className="font-headline text-sm font-bold text-white">
              Desglose por Bus · Ruta {selectedRoute.code} ({selectedRoute.name})
            </h3>
            <p className="text-xs text-slate-400 tabular-nums">
              Mostrando{' '}
              <span data-testid="admin-route-bus-visible-count" className="text-teal-300 font-semibold">
                {filteredRouteBuses.length}
              </span>{' '}
              de {selectedRoute.buses.length} buses asignados · Selecciona una unidad para ver su trazabilidad.
            </p>
          </div>
          <span className="font-mono text-[11px] text-slate-400">
            Corredor: {selectedRoute.corridor} · Tarifa {formatCOP(selectedRoute.fareCop)} COP
          </span>
        </div>

        {/* Route-Bus Filter Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            data-testid="admin-bus-search-input"
            value={busSearch}
            onChange={(e) => setBusSearch(e.target.value)}
            placeholder="Buscar unidad, placa, conductor o paradero..."
            className="px-3 py-1.5 rounded-md bg-slate-900 border border-slate-800 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-teal-500 min-w-[230px]"
          />
          <select
            aria-label="Filtrar buses de la ruta por estado"
            data-testid="admin-bus-status-filter"
            value={busStatusFilter}
            onChange={(e) =>
              setBusStatusFilter(e.target.value as 'all' | AdminRouteBus['statusLabel'])
            }
            className="px-2.5 py-1.5 rounded-md bg-slate-900 border border-slate-800 font-mono text-xs text-slate-200"
          >
            <option value="all">Estado: Todos</option>
            <option value="En ruta">En ruta</option>
            <option value="Demora leve">Demora leve</option>
            <option value="Refuerzo activo">Refuerzo activo</option>
            <option value="Finalizando">Finalizando</option>
          </select>
          <select
            aria-label="Filtrar buses de la ruta por ocupación o pico"
            data-testid="admin-bus-load-filter"
            value={busLoadFilter}
            onChange={(e) =>
              setBusLoadFilter(e.target.value as 'all' | 'peak' | 'critical' | 'normal')
            }
            className="px-2.5 py-1.5 rounded-md bg-slate-900 border border-slate-800 font-mono text-xs text-slate-200"
          >
            <option value="all">Aforo / Pico: Todos</option>
            <option value="peak">Con pico activo</option>
            <option value="critical">Crítico (≥85%)</option>
            <option value="normal">Normal (&lt;85%)</option>
          </select>
          {hasBusFilters && (
            <button
              type="button"
              data-testid="admin-bus-reset-filters"
              onClick={resetBusFilters}
              className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-teal-300 font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              Limpiar filtros
            </button>
          )}
        </div>

        {filteredRouteBuses.length === 0 ? (
          <div
            data-testid="admin-bus-empty-state"
            className="py-8 px-4 rounded-md border border-dashed border-slate-800 bg-slate-900/40 text-center space-y-2"
          >
            <p className="text-sm font-medium text-slate-200">
              Ningún bus de la ruta {selectedRoute.code} coincide con los filtros.
            </p>
            <button
              type="button"
              onClick={resetBusFilters}
              className="px-3.5 py-1.5 rounded bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold cursor-pointer"
            >
              Restablecer filtros
            </button>
          </div>
        ) : (
        <div className="overflow-x-auto max-h-[460px] overflow-y-auto border border-slate-800 rounded-md">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900 text-slate-400 font-mono text-[11px] border-b border-slate-800 sticky top-0 z-10">
              <tr>
                <th className="py-2.5 px-3">Bus / Conductor</th>
                <th className="py-2.5 px-3">Completado</th>
                <th className="py-2.5 px-3">Pasajeros / Cap.</th>
                <th className="py-2.5 px-3">Pico</th>
                <th className="py-2.5 px-3">Pagos vía App</th>
                <th className="py-2.5 px-3 text-right">Saldo Total</th>
                <th className="py-2.5 px-3 text-right">Gasolina</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 font-mono text-[11px] text-slate-300">
              {filteredRouteBuses.map((bus) => {
                const isSelectedBus = bus.id === selectedBus.id;
                const occPct = Math.round((bus.currentPassengers / bus.totalCapacity) * 100);
                const occStatus = getOccupancyStatus(occPct);
                const peakPct = Math.round((bus.peakPassengersReached / bus.totalCapacity) * 100);
                return (
                  <tr
                    key={bus.id}
                    data-testid={`admin-bus-row-${bus.id}`}
                    onClick={() => setSelectedBusId(bus.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelectedBus ? 'bg-slate-900' : 'hover:bg-slate-900/60'
                    }`}
                  >
                    <td className="py-3 px-3 align-top">
                      <div className="flex items-start gap-2">
                        <Bus
                          className={`w-4 h-4 shrink-0 mt-0.5 ${
                            isSelectedBus ? 'text-teal-400' : 'text-slate-500'
                          }`}
                        />
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-white">{formatShortBusId(bus.id)}</span>
                            <span className="text-slate-500">· {bus.plate}</span>
                          </div>
                          <p className="font-sans text-slate-300 mt-0.5">{bus.driver}</p>
                          <p className="text-[10.5px] text-slate-400 mt-0.5">
                            {bus.statusLabel} · {bus.currentStop}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-3 align-top tabular-nums min-w-[140px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white">{bus.completionPct}%</span>
                        <span className="text-slate-400">
                          {bus.completedStops}/{bus.totalStops} paradas
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden mt-1.5">
                        <div
                          style={{width: `${bus.completionPct}%`}}
                          className="h-full rounded-full bg-teal-400"
                        />
                      </div>
                      <p className="text-[10.5px] text-slate-400 mt-1">
                        {bus.distanceCoveredKm} / {bus.routeLengthKm} km
                      </p>
                    </td>

                    <td className="py-3 px-3 align-top tabular-nums min-w-[145px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white">
                          {bus.currentPassengers} / {bus.totalCapacity} pax
                        </span>
                        <span className={`font-semibold ${occStatus.textClass}`}>
                          {occPct}% {occStatus.label}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden mt-1.5">
                        <div
                          style={{width: `${occPct}%`}}
                          className={`h-full rounded-full ${occStatus.barClass}`}
                        />
                      </div>
                      <p className="text-[10.5px] text-slate-400 mt-1">
                        Capacidad total: {bus.totalCapacity} pasajeros
                      </p>
                    </td>

                    <td className="py-3 px-3 align-top tabular-nums">
                      <span
                        className={`font-bold ${
                          peakPct >= 85 ? 'text-rose-400' : 'text-amber-300'
                        }`}
                      >
                        {bus.peakPassengersReached}/{bus.totalCapacity} ({peakPct}%)
                      </span>
                      <p className="font-sans text-[10.5px] text-slate-400 mt-0.5">
                        {bus.peakStopName}
                      </p>
                    </td>

                    <td className="py-3 px-3 align-top tabular-nums">
                      <p className="text-teal-300 font-semibold">
                        {bus.appDirectPassengers} directo app
                      </p>
                      <p className="text-amber-300 mt-0.5">
                        {bus.cashPassengers} en efectivo
                      </p>
                    </td>

                    <td className="py-3 px-3 align-top text-right tabular-nums">
                      <span className="text-white font-bold">
                        {formatCOP(bus.totalBalanceCop)}
                      </span>
                      <p className="text-[10.5px] text-slate-400 mt-0.5">COP</p>
                    </td>

                    <td className="py-3 px-3 align-top text-right tabular-nums">
                      <span className="text-amber-300 font-bold">
                        {bus.fuelConsumedGallons.toFixed(1)} gal
                      </span>
                      <p className="text-[10.5px] text-slate-400 mt-0.5">
                        {formatCOP(bus.fuelCostCop)} · Tq {bus.tankLevelPct}%
                      </p>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        )}
      </div>

      {/* Bus-Specific Route Traceability + Passenger Peaks Traceability */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 pt-2 border-t border-slate-800">
        {/* Left: Bus-by-Bus Route Traceability */}
        <div
          data-testid="bus-traceability-panel"
          className="xl:col-span-7 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-headline text-sm font-bold text-white flex items-center gap-2">
                <MapPin className="w-4 h-4 text-teal-400" />
                <span>Trazabilidad · {formatShortBusId(selectedBus.id)}</span>
              </h3>
              <p className="text-xs text-slate-400">
                Conductor: {selectedBus.driver} · Avance {selectedBus.completionPct}% · Sync {selectedBus.lastSync}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <select
                aria-label="Seleccionar bus para ver trazabilidad"
                data-testid="traceability-bus-select"
                value={selectedBus.id}
                onChange={(e) => setSelectedBusId(e.target.value)}
                className="px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-xs font-mono text-white"
              >
                {selectedRoute.buses.map((bus) => (
                  <option key={bus.id} value={bus.id}>
                    {formatShortBusId(bus.id)} · {bus.completionPct}% · {bus.statusLabel}
                  </option>
                ))}
              </select>
              {onInspectBus && (
                <button
                  type="button"
                  onClick={() => onInspectBus(selectedBus.id)}
                  className="px-2.5 py-1.5 rounded bg-teal-950/80 hover:bg-teal-900 border border-teal-600/60 text-xs font-medium text-teal-300 whitespace-nowrap cursor-pointer"
                >
                  Ver ficha
                </button>
              )}
              <button
                type="button"
                aria-label="Bus anterior"
                onClick={() => {
                  const idx = selectedRoute.buses.findIndex((b) => b.id === selectedBus.id);
                  const prevIdx =
                    idx <= 0 ? selectedRoute.buses.length - 1 : idx - 1;
                  setSelectedBusId(selectedRoute.buses[prevIdx].id);
                }}
                className="px-2 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-mono text-slate-300 cursor-pointer"
              >
                ‹
              </button>
              <button
                type="button"
                aria-label="Siguiente bus"
                onClick={() => {
                  const idx = selectedRoute.buses.findIndex((b) => b.id === selectedBus.id);
                  const nextIdx =
                    idx >= selectedRoute.buses.length - 1 ? 0 : idx + 1;
                  setSelectedBusId(selectedRoute.buses[nextIdx].id);
                }}
                className="px-2 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-mono text-slate-300 cursor-pointer"
              >
                ›
              </button>
            </div>
          </div>

          {/* Bus Telemetry Mini Bar (unboxed hairline row) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-2.5 px-3 rounded-md bg-slate-900/70 border border-slate-800 font-mono text-[11px] tabular-nums">
            <div>
              <span className="text-slate-400 block">Pasajeros actuales</span>
              <span className="text-white font-bold text-xs">
                {selectedBus.currentPassengers} / {selectedBus.totalCapacity} pax
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Pago App / Efectivo</span>
              <span className="text-teal-300 font-bold text-xs">
                {selectedBus.appDirectPassengers} / {selectedBus.cashPassengers}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Saldo total bus</span>
              <span className="text-emerald-400 font-bold text-xs">
                {formatCOP(selectedBus.totalBalanceCop)}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Consumo gasolina</span>
              <span className="text-amber-300 font-bold text-xs">
                {selectedBus.fuelConsumedGallons.toFixed(1)} gal ({selectedBus.fuelEfficiencyKmPerGal} km/g)
              </span>
            </div>
          </div>

          {/* Ordered Checkpoints Progression */}
          <div className="space-y-2">
            <p className="text-[11px] font-mono text-slate-400 uppercase tracking-wide">
              Recorrido por paraderos ({selectedBus.completedStops} de {selectedBus.totalStops} completados)
            </p>
            <ol className="divide-y divide-slate-800/80 border border-slate-800 rounded-md overflow-hidden">
              {selectedBus.checkpoints.map((cp, idx) => {
                const isCurrent = cp.state === 'en_curso';
                const isDone = cp.state === 'completado';
                return (
                  <li
                    key={`${selectedBus.id}-${cp.stopName}`}
                    data-testid="bus-checkpoint-item"
                    className={`px-3 py-2 flex items-center justify-between gap-3 text-xs ${
                      isCurrent ? 'bg-slate-900' : 'bg-slate-950'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono text-[11px] text-slate-500 w-5 shrink-0 tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`font-medium truncate ${
                              isCurrent
                                ? 'text-teal-300 font-semibold'
                                : isDone
                                ? 'text-slate-200'
                                : 'text-slate-500'
                            }`}
                          >
                            {cp.stopName}
                          </span>
                          {cp.isPeakStop && (
                            <span className="font-mono text-[10.5px] text-rose-400 font-semibold">
                              Pico de pasajeros
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-[10.5px] text-slate-400 tabular-nums">
                          Km {cp.kmMark} · Prog. {cp.scheduledTime}
                          {cp.actualTime ? ` · Real ${cp.actualTime}` : ' · Pendiente'}
                        </p>
                      </div>
                    </div>

                    <div className="text-right font-mono text-[11px] tabular-nums shrink-0">
                      {cp.state === 'pendiente' ? (
                        <span className="text-slate-500">Por llegar</span>
                      ) : (
                        <span className="text-slate-300">
                          +{cp.boardedPax} / -{cp.alightedPax} pax
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Bus Traceability Event Log */}
          <div className="space-y-2">
            <p className="text-[11px] font-mono text-slate-400 uppercase tracking-wide">
              Bitácora operativa · {formatShortBusId(selectedBus.id)}
            </p>
            <div className="space-y-2">
              {selectedBus.traceEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="px-3 py-2 rounded-md bg-slate-900/50 border border-slate-800/80 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 font-mono text-[11px] text-teal-300 tabular-nums">
                      <span>{ev.time}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-slate-300">{ev.checkpoint}</span>
                    </div>
                    <p className="font-semibold text-white">{ev.eventTitle}</p>
                    <p className="text-slate-400">{ev.detail}</p>
                  </div>
                  {ev.paxDelta && (
                    <span className="font-mono text-[11px] font-semibold text-slate-300 tabular-nums shrink-0">
                      {ev.paxDelta}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Identified Passenger Peaks + How Peaks Were Managed Traceability */}
        <div
          data-testid="peaks-management-panel"
          className="xl:col-span-5 space-y-4 xl:border-l xl:border-slate-800 xl:pl-6"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-headline text-sm font-bold text-white flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-rose-400" />
                <span>Picos de Pasajeros y Gestión</span>
              </h3>
              <p className="text-xs text-slate-400">
                Identificación de demanda pico y trazabilidad de respuesta operativa.
              </p>
            </div>
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              {selectedRoute.peaks.length}{' '}
              {selectedRoute.peaks.length === 1 ? 'evento' : 'eventos'}
            </span>
          </div>

          <div className="space-y-4">
            {selectedRoute.peaks.map((peak) => {
              const statusStyle = getPeakStatusStyle(peak.status);
              return (
                <article
                  key={peak.id}
                  data-testid={`peak-record-${peak.id}`}
                  className="rounded-md bg-slate-900/50 border border-slate-800 p-3.5 space-y-3"
                >
                  {/* Peak Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
                        <AlertTriangle
                          className={`w-3.5 h-3.5 shrink-0 ${
                            peak.severity === 'crítico' ? 'text-rose-400' : 'text-amber-400'
                          }`}
                        />
                        <span className="font-bold text-white">Bus {formatShortBusId(peak.busId)}</span>
                        <span className="text-slate-400">· {peak.timeWindow}</span>
                      </div>
                      <p className="text-xs font-semibold text-slate-100">
                        {peak.stopName}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded border font-mono text-[10.5px] font-semibold shrink-0 ${statusStyle.className}`}
                    >
                      {statusStyle.label}
                    </span>
                  </div>

                  {/* Peak Load Metrics */}
                  <div className="grid grid-cols-3 gap-2 py-2 border-y border-slate-800/80 font-mono text-[11px] tabular-nums">
                    <div>
                      <span className="text-slate-400 block">Aforo pico</span>
                      <span className="text-rose-300 font-bold">
                        {peak.peakPassengers}/{peak.busCapacity} ({peak.peakOccupancyPct}%)
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Cola andén</span>
                      <span className="text-white font-bold">{peak.waitingQueueCount} pax</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Severidad</span>
                      <span className="text-amber-300 font-bold capitalize">{peak.severity}</span>
                    </div>
                  </div>

                  {/* Action & Result Summary */}
                  <div className="space-y-1 text-xs">
                    <p className="text-slate-300">
                      <span className="text-slate-400 font-medium">Medida: </span>
                      {peak.actionSummary}
                    </p>
                    <p className="text-teal-300">
                      <span className="text-slate-400 font-medium">Impacto: </span>
                      {peak.resultSummary}
                    </p>
                  </div>

                  {/* Step-by-step Peak Management Traceability */}
                  <div className="space-y-2 pt-1">
                    <p className="font-mono text-[10.5px] uppercase tracking-wide text-slate-400">
                      Trazabilidad de gestión del pico
                    </p>
                    <ol className="space-y-2">
                      {peak.traceability.map((step) => (
                        <li
                          key={step.id}
                          className="pl-2.5 border-l border-slate-700 space-y-0.5 text-[11.5px]"
                        >
                          <div className="flex items-center justify-between gap-2 font-mono text-[10.5px] tabular-nums">
                            <span className="text-teal-300 font-semibold">{step.phase}</span>
                            <span className="text-slate-400">{step.time}</span>
                          </div>
                          <p className="text-slate-200">{step.description}</p>
                          <p className="text-[10.5px] text-slate-400">{step.actor}</p>
                        </li>
                      ))}
                    </ol>
                  </div>

                  {/* Interactive Peak Management Control */}
                  {peak.status !== 'resuelto' && (
                    <div className="pt-2 border-t border-slate-800/80 flex items-center justify-end">
                      <button
                        type="button"
                        data-testid={`manage-peak-btn-${peak.id}`}
                        onClick={() => handleDispatchPeakMitigation(peak)}
                        className="px-3 py-1.5 rounded bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        {peak.status === 'activo' ? (
                          <>
                            <Send className="w-3.5 h-3.5" />
                            <span>Despachar refuerzo ahora</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Confirmar pico resuelto</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
