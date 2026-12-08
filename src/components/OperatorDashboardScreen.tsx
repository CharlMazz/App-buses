import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  BarChart3,
  Bus,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  LayoutDashboard,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Megaphone,
  Menu,
  Minimize2,
  PieChart,
  Route,
  Settings,
  Tablet,
  TrendingUp,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import {formatCOP} from '../data/barranquillaTransit';
import {
  formatShortBusId,
  getAdminRoutes,
  getOperatorFleetBuses,
} from '../data/routeAdministrationData';
import type {FleetBus, OperationalIncident, ScreenId} from '../types/transit';
import {BarranquillaFleetMap} from './BarranquillaMaps';
import {EfficiencyReport} from './EfficiencyReport';
import {QuickAppNav} from './QuickAppNav';
import {RouteAdministrationPanel} from './RouteAdministrationPanel';

interface OperatorDashboardScreenProps {
  balance: number;
  extraPax: number;
  incidents: OperationalIncident[];
  onBroadcast: (message: string) => void;
  onNavigate: (screen: ScreenId) => void;
}

type OperatorNavTab =
  | 'overview'
  | 'fleet'
  | 'routes'
  | 'drivers'
  | 'revenue'
  | 'analytics'
  | 'incidents';

export function OperatorDashboardScreen({
  balance,
  extraPax,
  incidents,
  onBroadcast,
  onNavigate,
}: OperatorDashboardScreenProps) {
  const [activeNav, setActiveNav] = useState<OperatorNavTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [tableSearch, setTableSearch] = useState('');
  const [routeFilter, setRouteFilter] = useState<'all' | 'troncal' | 'alimentador' | 'expreso'>('all');
  const [selectedFleetRouteCode, setSelectedFleetRouteCode] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'normal' | 'delay' | 'critical' | 'high' | 'low'
  >('all');
  const [expandAllRows, setExpandAllRows] = useState(false);
  const [mapFullscreen, setMapFullscreen] = useState(false);

  const [inspectedBus, setInspectedBus] = useState<FleetBus | null>(null);
  const [focusBusRequest, setFocusBusRequest] = useState<{
    routeCode: string;
    busId: string;
    nonce: number;
  } | null>(null);
  const [showBroadcastModal, setShowBroadcastModal] = useState(false);
  const [broadcastTarget, setBroadcastTarget] = useState(
    'Toda la red metropolitana (158 unidades)'
  );
  const [broadcastText, setBroadcastText] = useState('');
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const triggerFeedback = (msg: string) => {
    setActionFeedback(msg);
    window.setTimeout(() => setActionFeedback(null), 2800);
  };

  const adminRoutes = useMemo(() => getAdminRoutes(extraPax), [extraPax]);
  const liveBuses = useMemo<FleetBus[]>(() => getOperatorFleetBuses(extraPax), [extraPax]);

  const filteredBuses = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return liveBuses.filter((b) => {
      if (routeFilter !== 'all' && b.category !== routeFilter) return false;
      if (selectedFleetRouteCode !== 'all' && b.routeCode !== selectedFleetRouteCode) {
        return false;
      }
      const pct = Math.round((b.paxCurrent / b.paxMax) * 100);
      if (statusFilter === 'normal' && b.hasDelay) return false;
      if (statusFilter === 'delay' && !b.hasDelay) return false;
      if (statusFilter === 'critical' && pct < 85) return false;
      if (statusFilter === 'high' && (pct < 65 || pct >= 85)) return false;
      if (statusFilter === 'low' && pct >= 65) return false;

      if (!q) return true;
      return (
        b.id.toLowerCase().includes(q) ||
        (b.plate ?? '').toLowerCase().includes(q) ||
        b.routeCode.toLowerCase().includes(q) ||
        b.routeLabel.toLowerCase().includes(q) ||
        b.driver.toLowerCase().includes(q) ||
        (b.currentStop ?? '').toLowerCase().includes(q)
      );
    });
  }, [liveBuses, routeFilter, selectedFleetRouteCode, statusFilter, tableSearch]);

  const hasActiveFleetFilters =
    routeFilter !== 'all' ||
    selectedFleetRouteCode !== 'all' ||
    statusFilter !== 'all' ||
    tableSearch.trim().length > 0;

  const resetFleetFilters = () => {
    setRouteFilter('all');
    setSelectedFleetRouteCode('all');
    setStatusFilter('all');
    setTableSearch('');
  };

  const fleetCountsByCategory = useMemo(() => {
    let troncal = 0;
    let alimentador = 0;
    let expreso = 0;
    for (const bus of filteredBuses) {
      if (bus.category === 'troncal') troncal += 1;
      else if (bus.category === 'alimentador') alimentador += 1;
      else expreso += 1;
    }
    return {troncal, alimentador, expreso};
  }, [filteredBuses]);

  const avgOccupancyPct = useMemo(() => {
    if (liveBuses.length === 0) return 0;
    let sumPax = 0;
    let sumCap = 0;
    for (const b of liveBuses) {
      sumPax += b.paxCurrent;
      sumCap += b.paxMax;
    }
    return sumCap > 0 ? Math.round((sumPax / sumCap) * 100) : 0;
  }, [liveBuses]);

  const totalPassengersToday = 84290 + extraPax;
  const totalRevenueMillions = (261.2 + (extraPax * 3100) / 1_000_000).toFixed(1);

  const handleExportCsv = () => {
    const headers = ['Bus ID', 'Ruta', 'Conductor', 'Ocupación', 'Recaudo COP', 'Estado'];
    const rows = liveBuses.map((b) => [
      `#${b.id}`,
      b.routeLabel,
      b.driver,
      `${b.paxCurrent}/${b.paxMax}`,
      b.revenueCop.toString(),
      b.status,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'informe-flota-baq.csv';
    link.click();
    URL.revokeObjectURL(url);
    triggerFeedback('Informe CSV de flota BAQ descargado');
  };

  const handleSendBroadcast = () => {
    const msg =
      broadcastText.trim() ||
      `Instrucción general para ${broadcastTarget}: mantener frecuencia en Troncal Cra 46.`;
    onBroadcast(msg);
    setBroadcastText('');
    setShowBroadcastModal(false);
    triggerFeedback('Comunicado transmitido a las consolas de conductores');
  };

  const navItems: Array<{id: OperatorNavTab; label: string; icon: React.ReactNode; badge?: number}> = [
    {id: 'overview', label: 'Visión General', icon: <LayoutDashboard className="w-4 h-4 text-teal-400" />},
    {id: 'fleet', label: 'Flota en Vivo', icon: <MapIcon className="w-4 h-4" />, badge: liveBuses.length},
    {id: 'routes', label: 'Administración de Rutas', icon: <Route className="w-4 h-4 text-teal-400" />, badge: adminRoutes.length},
    {id: 'drivers', label: 'Conductores', icon: <BadgeCheck className="w-4 h-4" />},
    {id: 'revenue', label: 'Recaudo & Finanzas', icon: <CreditCard className="w-4 h-4" />},
    {id: 'analytics', label: 'Analítica Pasajeros', icon: <BarChart3 className="w-4 h-4" />},
    {
      id: 'incidents',
      label: 'Incidencias',
      icon: <AlertTriangle className="w-4 h-4 text-amber-400" />,
      badge: incidents.length,
    },
  ];

  return (
    <div className="relative w-full h-full bg-slate-900 text-slate-100 flex overflow-hidden">
      {/* Tablet / Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          aria-hidden="true"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-xs lg:hidden"
        />
      )}

      {/* Enterprise Sidebar Navigation (Persistent on lg/desktop, slide-out drawer on tablet/mobile) */}
      <aside
        aria-label="Navegación del Centro de Control"
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-slate-950 border-r border-slate-800 flex flex-col justify-between shrink-0 overflow-y-auto pb-20 transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="p-5 border-b border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-[12px] bg-[#0D9488] flex items-center justify-center text-white shadow-md">
                <Bus className="w-5 h-5" />
              </div>
              <div>
                <span className="font-headline text-base font-bold text-white tracking-tight">
                  APP BUSES
                </span>
                <p className="font-mono text-[11px] text-teal-400 tracking-wider font-semibold">
                  OPS CONTROL • BAQ
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Cerrar menú lateral"
              className="lg:hidden p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="p-3 space-y-1 text-sm font-medium">
            {navItems.map((item) => {
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveNav(item.id);
                    setSidebarOpen(false);
                    if (item.id === 'fleet') {
                      document.getElementById('fleetMapSection')?.scrollIntoView({behavior: 'smooth'});
                    } else if (item.id === 'routes') {
                      document.getElementById('routeAdministrationSection')?.scrollIntoView({behavior: 'smooth'});
                    } else if (item.id === 'analytics') {
                      document.getElementById('efficiencyReportSection')?.scrollIntoView({behavior: 'smooth'});
                    } else if (item.id === 'incidents') {
                      document.getElementById('incidentsSection')?.scrollIntoView({behavior: 'smooth'});
                    } else if (item.id === 'drivers') {
                      document.getElementById('fleetTableSection')?.scrollIntoView({behavior: 'smooth'});
                    }
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md transition-colors text-left cursor-pointer ${
                    active
                      ? 'bg-slate-800/90 text-white font-semibold ring-1 ring-teal-500/40'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
                  }`}
                >
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                  {item.badge !== undefined && (
                    <span
                      className={`ml-auto px-1.5 py-0.5 rounded-full font-mono text-[11px] tabular-nums ${
                        item.id === 'incidents'
                          ? 'bg-amber-950 text-amber-300'
                          : 'bg-teal-950 text-teal-300'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* User / Admin Profile & Quick Role Switcher */}
        <div className="p-4 border-t border-slate-800 bg-slate-950 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-white font-headline text-xs font-bold">
                AD
              </div>
              <div>
                <p className="text-xs font-semibold text-white">Ing. A. Domínguez</p>
                <p className="font-mono text-[11px] text-slate-400">Super-Admin</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => triggerFeedback('Preferencias del Centro de Control BAQ activas')}
              aria-label="Ajustes de cuenta"
              className="text-slate-400 hover:text-white p-1"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>

          <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between font-mono text-[11px] text-slate-400">
            <span>Vistas:</span>
            <button
              type="button"
              onClick={() => onNavigate('rutas')}
              className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-teal-300 border border-slate-800"
            >
              Pasajero
            </button>
            <button
              type="button"
              onClick={() => onNavigate('conductor')}
              className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-teal-300 border border-slate-800"
            >
              Conductor
            </button>
          </div>
        </div>
      </aside>

      {/* Main Work Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto pb-20">
        {/* Top Action Bar */}
        <header className="min-h-16 px-4 md:px-6 lg:px-8 py-3 bg-slate-950 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-20">
          <div className="flex items-center gap-2.5 sm:gap-3 flex-wrap">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Abrir menú del Centro de Control"
              className="lg:hidden p-2 rounded-md bg-slate-900 border border-slate-800 text-slate-200 hover:bg-slate-800"
            >
              <Menu className="w-4 h-4" />
            </button>
            <h1 className="font-headline text-base md:text-lg text-white font-bold">
              Monitoreo de Transporte Metropolitano
            </h1>
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-950 border border-emerald-500 font-mono text-[11px] text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>TELEMETRÍA EN VIVO • BAQ</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={() => onNavigate('rutas')}
              className="lg:hidden px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-teal-300 border border-slate-700 text-xs font-semibold"
            >
              Volver a Pasajero
            </button>
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-900 border border-slate-800 text-xs text-slate-300">
              <MapPin className="w-3.5 h-3.5 text-teal-400" />
              <span>Distrito Barranquilla</span>
            </div>
            <span className="hidden sm:inline font-mono text-xs text-slate-400 bg-slate-900 px-3 py-1.5 rounded-md border border-slate-800">
              17 Nov • 10:24 AM
            </span>
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3.5 py-2 rounded-md bg-slate-800 hover:bg-slate-700 text-teal-300 border border-teal-500 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4 text-teal-400" />
              <span>Exportar Informe</span>
            </button>
          </div>
        </header>

        {/* Main Dashboard Content Grid */}
        <main className="p-4 md:p-6 lg:p-8 space-y-6 max-w-[1600px] mx-auto w-full">
          {activeNav === 'routes' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-slate-400">
                  Centro de Control <span aria-hidden="true">/</span>{' '}
                  <span className="text-slate-200 font-medium">Administración de Rutas</span>
                </p>
                <button
                  type="button"
                  onClick={() => setActiveNav('overview')}
                  className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition-colors cursor-pointer"
                >
                  Volver a Visión General
                </button>
              </div>
              <RouteAdministrationPanel
                extraPax={extraPax}
                focusBusRequest={focusBusRequest}
                onInspectBus={(busId) => {
                  const found = liveBuses.find((b) => b.id === busId);
                  if (found) setInspectedBus(found);
                }}
                onBroadcast={onBroadcast}
                onActionFeedback={triggerFeedback}
              />
            </div>
          )}

          {/* KPI Summary Cards Row */}
          <section
            aria-label="Métricas Principales de Operación"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
          >
            <article className="p-5 rounded-lg bg-slate-950 border border-slate-800 flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Flota Activa en Calle</span>
                <Bus className="w-4 h-4 text-teal-400" />
              </div>
              <div className="my-2">
                <span
                  data-testid="operator-total-fleet-count"
                  className="font-headline text-3xl text-white font-bold tabular-nums"
                >
                  {liveBuses.length}
                </span>
                <span className="font-mono text-xs text-slate-400">
                  {' '}
                  / 160 buses ({adminRoutes.length} rutas)
                </span>
              </div>
              <div className="flex items-center gap-1.5 font-mono text-xs text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{((liveBuses.length / 160) * 100).toFixed(1)}% Disponibilidad</span>
              </div>
            </article>

            <article className="p-5 rounded-lg bg-slate-950 border border-slate-800 flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Pasajeros Hoy</span>
                <Users className="w-4 h-4 text-blue-400" />
              </div>
              <div className="my-2">
                <span className="font-headline text-3xl text-white font-bold tabular-nums">
                  {totalPassengersToday.toLocaleString('es-CO')}
                </span>
                <span className="font-mono text-xs text-slate-400"> validados</span>
              </div>
              <div className="flex items-center gap-1.5 font-mono text-xs text-emerald-400">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>+8.4% semanal</span>
              </div>
            </article>

            <article className="p-5 rounded-lg bg-slate-950 border border-slate-800 flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Recaudo Digital</span>
                <CreditCard className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="my-2">
                <span className="font-headline text-3xl text-teal-300 font-bold tabular-nums font-mono">
                  ${totalRevenueMillions}M
                </span>
                <span className="font-mono text-xs text-slate-400"> COP</span>
              </div>
              <div className="flex items-center gap-1.5 font-mono text-xs text-slate-300">
                <span className="text-teal-400 font-bold">98.2%</span>
                <span>vía QR y NFC</span>
              </div>
            </article>

            <article className="p-5 rounded-lg bg-slate-950 border border-slate-800 flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Ocupación Promedio</span>
                <PieChart className="w-4 h-4 text-amber-400" />
              </div>
              <div className="my-2 flex items-center gap-2">
                <span className="font-headline text-3xl text-amber-400 font-bold tabular-nums">
                  {avgOccupancyPct}%
                </span>
                <span className="font-mono text-xs text-slate-400">
                  {avgOccupancyPct >= 75 ? 'Alta' : avgOccupancyPct >= 45 ? 'Moderado' : 'Fluido'}
                </span>
              </div>
              <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-amber-400 h-full rounded-full"
                  style={{width: `${avgOccupancyPct}%`}}
                />
              </div>
            </article>
          </section>

          {/* Center Operational Core: Real Barranquilla Fleet Map + Incidents */}
          <section className="grid grid-cols-12 gap-6 items-start">
            {/* Live Fleet Telemetry Map */}
            <div
              id="fleetMapSection"
              className={`bg-slate-950 rounded-lg border border-slate-800 p-5 space-y-4 ${
                mapFullscreen ? 'col-span-12' : 'col-span-12 lg:col-span-7 xl:col-span-8'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MapIcon className="w-4 h-4 text-teal-400" />
                  <h2 className="font-headline text-base text-white font-bold">
                    Rastreo Satelital de Flota en Vivo
                  </h2>
                  <span className="font-mono text-xs text-teal-300 tabular-nums">
                    ({filteredBuses.length} de {liveBuses.length})
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filtrar mapa por ruta específica"
                    data-testid="operator-map-route-select"
                    value={selectedFleetRouteCode}
                    onChange={(e) => setSelectedFleetRouteCode(e.target.value)}
                    className="px-2.5 py-1 rounded bg-slate-800 font-mono text-xs text-slate-200 border border-slate-700"
                  >
                    <option value="all">Todas las Rutas ({liveBuses.length})</option>
                    {adminRoutes.map((r) => (
                      <option key={r.id} value={r.code}>
                        {r.code} ({r.buses.length} buses)
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Filtrar mapa por categoría"
                    data-testid="operator-map-category-select"
                    value={routeFilter}
                    onChange={(e) =>
                      setRouteFilter(
                        e.target.value as 'all' | 'troncal' | 'alimentador' | 'expreso'
                      )
                    }
                    className="px-2.5 py-1 rounded bg-slate-800 font-mono text-xs text-slate-200 border border-slate-700"
                  >
                    <option value="all">Todas las Categorías</option>
                    <option value="troncal">Solo Troncales</option>
                    <option value="alimentador">Solo Alimentadores</option>
                    <option value="expreso">Solo Expresos</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setMapFullscreen((f) => !f)}
                    aria-label="Pantalla completa"
                    className="p-1.5 rounded bg-slate-800 text-slate-300 hover:text-white border border-slate-700 cursor-pointer"
                  >
                    {mapFullscreen ? (
                      <Minimize2 className="w-4 h-4" />
                    ) : (
                      <Maximize2 className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* Real Barranquilla Dark Google Map Viewport */}
              <div
                className={`relative w-full bg-slate-900 rounded-md overflow-hidden border border-slate-800 transition-all ${
                  mapFullscreen ? 'h-[520px]' : 'h-[380px]'
                }`}
              >
                <BarranquillaFleetMap
                  buses={filteredBuses}
                  routeCategoryFilter={routeFilter}
                  selectedBusId={inspectedBus?.id ?? null}
                  onInspectBus={(bus) => setInspectedBus(bus)}
                />

                {/* Map Floating Info Overlay */}
                <div className="absolute bottom-3 left-3 z-10 bg-slate-950/95 border border-slate-800 p-2.5 rounded font-mono text-[11px] space-y-1 pointer-events-none tabular-nums">
                  <p className="text-slate-400">
                    {filteredBuses.length} DE {liveBuses.length} BUSES · CLIC EN UN BUS PARA VER INFO
                  </p>
                  <div className="flex flex-wrap items-center gap-3 text-slate-200">
                    <span className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-[#2563EB]" /> Troncales:{' '}
                      {fleetCountsByCategory.troncal}
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-[#16A34A]" /> Alimentadores:{' '}
                      {fleetCountsByCategory.alimentador}
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-[#DC2626]" /> Expresos:{' '}
                      {fleetCountsByCategory.expreso}
                    </span>
                  </div>
                </div>
              </div>

              {/* Compact Clickable Bus Quick Strip (guaranteed 1-click bus info access) */}
              <div
                aria-label="Selector rápido de buses visibles"
                className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar"
              >
                <span className="font-mono text-[11px] text-slate-400 whitespace-nowrap shrink-0 mr-1">
                  Buses ({filteredBuses.length}):
                </span>
                {filteredBuses.slice(0, 40).map((bus) => {
                  const shortId = formatShortBusId(bus.id);
                  const isSelected = inspectedBus?.id === bus.id;
                  const dotColor =
                    bus.category === 'troncal'
                      ? 'bg-[#2563EB]'
                      : bus.category === 'alimentador'
                      ? 'bg-[#16A34A]'
                      : 'bg-[#DC2626]';
                  return (
                    <button
                      key={`strip-${bus.id}`}
                      type="button"
                      data-testid={`fleet-strip-bus-${bus.id}`}
                      onClick={() => setInspectedBus(bus)}
                      className={`px-2 py-1 rounded border font-mono text-[11px] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-teal-950 border-teal-400 text-white font-bold'
                          : 'bg-slate-900 border-slate-800 hover:border-teal-500 text-slate-200'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                      <span>{shortId}</span>
                      <span className="text-[10px] text-slate-400">{bus.routeCode}</span>
                    </button>
                  );
                })}
                {filteredBuses.length > 40 && (
                  <button
                    type="button"
                    onClick={() =>
                      document.getElementById('fleetTableSection')?.scrollIntoView({behavior: 'smooth'})
                    }
                    className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-[11px] font-mono text-teal-300 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    +{filteredBuses.length - 40} en tabla ↓
                  </button>
                )}
              </div>
            </div>

            {/* Live Operational Alerts & Dispatch Communications */}
            <div
              id="incidentsSection"
              className={`bg-slate-950 rounded-lg border border-slate-800 p-5 space-y-4 ${
                mapFullscreen ? 'col-span-12' : 'col-span-12 lg:col-span-5 xl:col-span-4'
              }`}
            >
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-base text-white font-bold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400" />
                  <span>Incidencias Operativas</span>
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-rose-950 text-rose-300 font-mono text-[11px] font-bold">
                  {incidents.length} CRÍTICAS
                </span>
              </div>

              <div className="space-y-3 max-h-[300px] overflow-y-auto pr-0.5">
                {incidents.map((inc) => {
                  const isCritical = inc.severity === 'critical';
                  const isWarn = inc.severity === 'warning';
                  return (
                    <div
                      key={inc.id}
                      className={`p-3.5 rounded-md border space-y-1.5 ${
                        isCritical
                          ? 'bg-red-950/70 border-red-500'
                          : isWarn
                          ? 'bg-amber-950/60 border-amber-500'
                          : 'bg-slate-900 border-slate-800'
                      }`}
                    >
                      <div
                        className={`flex items-center justify-between font-mono text-[11px] ${
                          isCritical
                            ? 'text-red-300'
                            : isWarn
                            ? 'text-amber-300'
                            : 'text-teal-400'
                        }`}
                      >
                        <span className="font-bold">{inc.title}</span>
                        <span>{inc.timeAgo}</span>
                      </div>
                      <p className="text-xs text-slate-200 leading-relaxed">{inc.description}</p>
                      {inc.actions && inc.actions.length > 0 && (
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              triggerFeedback('Plan de desvío activado para rutas A-04 y T-01 en Vía 40')
                            }
                            className="px-2.5 py-1 rounded bg-slate-800 border border-amber-500 text-amber-300 font-mono text-[11px] hover:bg-slate-700"
                          >
                            Desviar Flota
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              triggerFeedback('Conectando cámara vial Vía 40 con Calle 76...')
                            }
                            className="px-2.5 py-1 rounded bg-slate-800 border border-slate-700 text-slate-200 font-mono text-[11px] hover:bg-slate-700"
                          >
                            Ver Cámaras
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowBroadcastModal(true)}
                  className="w-full py-2.5 px-3 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center justify-center gap-2 border border-slate-700 transition-colors"
                >
                  <Megaphone className="w-4 h-4 text-teal-400" />
                  <span>Enviar Comunicado General</span>
                </button>
              </div>
            </div>
          </section>

          {/* Route Administration Module (when in overview or other dashboard tabs) */}
          {activeNav !== 'routes' && (
            <RouteAdministrationPanel
              extraPax={extraPax}
              focusBusRequest={focusBusRequest}
              onInspectBus={(busId) => {
                const found = liveBuses.find((b) => b.id === busId);
                if (found) setInspectedBus(found);
              }}
              onBroadcast={onBroadcast}
              onActionFeedback={triggerFeedback}
            />
          )}

          {/* Route Daily Occupancy Efficiency Report (D3 Line Chart) */}
          <EfficiencyReport extraPax={extraPax} onActionFeedback={triggerFeedback} />

          {/* Bottom Detailed Fleet Table (All 158 buses, unified live filters) */}
          <section
            id="fleetTableSection"
            data-testid="fleet-table-section"
            aria-label="Detalle de Flota Activa"
            className="bg-slate-950 rounded-lg border border-slate-800 p-5 space-y-4"
          >
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <div>
                <h2 className="font-headline text-base text-white font-bold">
                  Monitoreo Detallado de Vehículos
                </h2>
                <p className="text-xs text-slate-400 tabular-nums">
                  Mostrando{' '}
                  <span data-testid="fleet-visible-count" className="text-teal-300 font-semibold">
                    {filteredBuses.length}
                  </span>{' '}
                  de {liveBuses.length} buses activos (24 a 38 unidades por ruta).
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  data-testid="fleet-search-input"
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  placeholder="Buscar bus, placa, conductor o paradero..."
                  className="px-3 py-1.5 rounded-md bg-slate-900 border border-slate-800 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-[#0D9488] min-w-[220px]"
                />
                <button
                  type="button"
                  onClick={() => setExpandAllRows((prev) => !prev)}
                  className="px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {expandAllRows ? 'Vista compacta' : `Expandir (${filteredBuses.length})`}
                </button>
                {hasActiveFleetFilters && (
                  <button
                    type="button"
                    data-testid="fleet-reset-filters-btn"
                    onClick={resetFleetFilters}
                    className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-teal-300 font-medium whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Limpiar filtros
                  </button>
                )}
              </div>
            </div>

            {/* Unified Route + Category + Status/Occupancy Filter Bar */}
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 pt-2 border-t border-slate-800/80">
              {/* Route filter buttons */}
              <div
                role="group"
                aria-label="Filtrar flota por ruta"
                className="flex flex-wrap items-center gap-1.5"
              >
                <button
                  type="button"
                  data-testid="fleet-filter-route-all"
                  onClick={() => setSelectedFleetRouteCode('all')}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    selectedFleetRouteCode === 'all'
                      ? 'bg-teal-600 text-white font-semibold'
                      : 'bg-slate-900 border border-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  Todas ({liveBuses.length})
                </button>
                {adminRoutes.map((route) => {
                  const active = selectedFleetRouteCode === route.code;
                  return (
                    <button
                      key={route.id}
                      type="button"
                      data-testid={`fleet-filter-route-${route.code}`}
                      onClick={() => setSelectedFleetRouteCode(route.code)}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-mono whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        active
                          ? 'bg-teal-600 text-white font-bold'
                          : 'bg-slate-900 border border-slate-800 text-slate-300 hover:text-white'
                      }`}
                    >
                      {route.code} · {route.buses.length} buses
                    </button>
                  );
                })}
              </div>

              {/* Category + Status/Occupancy filters */}
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filtrar por categoría de ruta"
                  data-testid="fleet-filter-category"
                  value={routeFilter}
                  onChange={(e) =>
                    setRouteFilter(
                      e.target.value as 'all' | 'troncal' | 'alimentador' | 'expreso'
                    )
                  }
                  className="px-2.5 py-1.5 rounded-md bg-slate-900 border border-slate-800 text-xs text-slate-200 font-mono"
                >
                  <option value="all">Categoría: Todas</option>
                  <option value="troncal">Troncales</option>
                  <option value="alimentador">Alimentadores</option>
                  <option value="expreso">Expresos</option>
                </select>

                <select
                  aria-label="Filtrar por estado u ocupación"
                  data-testid="fleet-filter-status"
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(
                      e.target.value as
                        | 'all'
                        | 'normal'
                        | 'delay'
                        | 'critical'
                        | 'high'
                        | 'low'
                    )
                  }
                  className="px-2.5 py-1.5 rounded-md bg-slate-900 border border-slate-800 text-xs text-slate-200 font-mono"
                >
                  <option value="all">Estado / Aforo: Todos</option>
                  <option value="normal">Operación Normal</option>
                  <option value="delay">Con Demora / Alerta</option>
                  <option value="critical">Ocupación Crítica (≥85%)</option>
                  <option value="high">Alta Demanda (65%–84%)</option>
                  <option value="low">Disponible (&lt;65%)</option>
                </select>
              </div>
            </div>

            {filteredBuses.length === 0 ? (
              <div
                data-testid="fleet-empty-state"
                className="py-10 px-4 rounded-md border border-dashed border-slate-800 bg-slate-900/40 text-center space-y-2.5"
              >
                <p className="text-sm font-medium text-slate-200">
                  No se encontraron buses con los filtros actuales.
                </p>
                <p className="text-xs text-slate-400">
                  Prueba cambiando la ruta, la categoría o limpiando el término de búsqueda.
                </p>
                <button
                  type="button"
                  onClick={resetFleetFilters}
                  className="px-4 py-2 rounded-md bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold cursor-pointer"
                >
                  Restablecer filtros
                </button>
              </div>
            ) : (
              <div
                className={`overflow-x-auto border border-slate-800 rounded-md ${
                  expandAllRows ? '' : 'max-h-[540px] overflow-y-auto'
                }`}
              >
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900 text-slate-400 uppercase font-mono text-[11px] border-b border-slate-800 sticky top-0 z-10">
                    <tr>
                      <th className="py-3 px-4">Bus ID</th>
                      <th className="py-3 px-4">Ruta Asignada</th>
                      <th className="py-3 px-4">Conductor / Paradero</th>
                      <th className="py-3 px-4">Avance</th>
                      <th className="py-3 px-4">Ocupación (APC)</th>
                      <th className="py-3 px-4">GPS / Estado</th>
                      <th className="py-3 px-4">Recaudo Turno</th>
                      <th className="py-3 px-4 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 font-mono text-[11px] text-slate-300">
                    {filteredBuses.map((bus) => {
                      const pct = Math.round((bus.paxCurrent / bus.paxMax) * 100);
                      const shortId = formatShortBusId(bus.id);
                      const isRowSelected = inspectedBus?.id === bus.id;
                      return (
                        <tr
                          key={bus.id}
                          data-testid={`fleet-table-row-${bus.id}`}
                          onClick={() => setInspectedBus(bus)}
                          className={`cursor-pointer transition-colors ${
                            isRowSelected ? 'bg-slate-900' : 'hover:bg-slate-900/80'
                          }`}
                        >
                          <td className="py-2.5 px-4 font-bold text-white whitespace-nowrap">
                            <span>{shortId}</span>
                            {bus.plate && (
                              <span className="block text-[10px] font-normal text-slate-400">
                                {bus.plate}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded font-bold ${
                                bus.category === 'troncal'
                                  ? 'bg-[#2563EB] text-white'
                                  : bus.category === 'alimentador'
                                  ? 'bg-slate-950 text-emerald-300 border border-emerald-500'
                                  : 'bg-[#DC2626] text-white'
                              }`}
                            >
                              {bus.routeCode}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 font-sans text-slate-200">
                            <span className="block font-medium">{bus.driver}</span>
                            {bus.currentStop && (
                              <span className="block text-[10.5px] text-slate-400">
                                {bus.currentStop}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 tabular-nums whitespace-nowrap">
                            <span className="text-white font-semibold">
                              {bus.completionPct ?? 50}%
                            </span>
                          </td>
                          <td className="py-2.5 px-4 tabular-nums whitespace-nowrap">
                            <span
                              className={`font-bold ${
                                pct >= 85
                                  ? 'text-rose-400'
                                  : pct >= 65
                                  ? 'text-amber-300'
                                  : 'text-emerald-300'
                              }`}
                            >
                              {pct}% ({bus.paxCurrent}/{bus.paxMax})
                            </span>
                          </td>
                          <td
                            className={`py-2.5 px-4 whitespace-nowrap ${
                              bus.hasDelay ? 'text-amber-400' : 'text-emerald-400'
                            }`}
                          >
                            <span className="inline-flex items-center gap-1">
                              {bus.hasDelay ? (
                                <Clock className="w-3.5 h-3.5" />
                              ) : (
                                <Wifi className="w-3.5 h-3.5" />
                              )}
                              {bus.status}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-teal-300 font-bold tabular-nums whitespace-nowrap">
                            {formatCOP(bus.revenueCop)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-sans whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setInspectedBus(bus);
                              }}
                              className="text-teal-400 hover:text-teal-300 font-medium cursor-pointer"
                            >
                              Ver info
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </main>
      </div>

      {/* Bus Telemetry Inspection Modal */}
      {inspectedBus && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Información del bus ${formatShortBusId(inspectedBus.id)}`}
          data-testid="operator-bus-info-modal"
          onClick={() => setInspectedBus(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-950 border border-slate-700 rounded-[20px] max-w-xl w-full p-6 shadow-2xl space-y-5"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-md bg-[#0D9488] text-white flex items-center justify-center shadow">
                  <Bus className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-headline text-lg font-bold text-white">
                      Bus {formatShortBusId(inspectedBus.id)}
                    </h3>
                    <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-xs text-teal-300 font-bold">
                      {inspectedBus.routeCode}
                    </span>
                  </div>
                  <span className="font-mono text-xs text-slate-400">
                    {inspectedBus.routeLabel}
                    {inspectedBus.plate ? ` · ${inspectedBus.plate}` : ''}
                  </span>
                </div>
              </div>
              <button
                type="button"
                aria-label="Cerrar información del bus"
                onClick={() => setInspectedBus(null)}
                className="text-slate-400 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 font-mono text-xs">
              <div className="p-3 bg-slate-900 rounded border border-slate-800">
                <p className="text-slate-400">Conductor:</p>
                <p className="text-sm font-semibold text-white mt-0.5">{inspectedBus.driver}</p>
                {inspectedBus.nextStop && (
                  <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                    Próx: {inspectedBus.nextStop}
                  </p>
                )}
              </div>
              <div className="p-3 bg-slate-900 rounded border border-slate-800">
                <p className="text-slate-400">Ocupación APC:</p>
                <p className="text-sm font-semibold text-teal-300 mt-0.5 tabular-nums">
                  {inspectedBus.paxCurrent} / {inspectedBus.paxMax} pax (
                  {Math.round((inspectedBus.paxCurrent / inspectedBus.paxMax) * 100)}%)
                </p>
                {inspectedBus.completionPct !== undefined && (
                  <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                    Avance de ruta: {inspectedBus.completionPct}%
                  </p>
                )}
              </div>
              <div className="p-3 bg-slate-900 rounded border border-slate-800">
                <p className="text-slate-400">Saldo / Recaudo:</p>
                <p className="text-sm font-semibold text-emerald-400 mt-0.5 tabular-nums">
                  {formatCOP(inspectedBus.revenueCop)} COP
                </p>
                {inspectedBus.appDirectPassengers !== undefined && (
                  <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                    App: {inspectedBus.appDirectPassengers} · Efec: {inspectedBus.cashPassengers}
                  </p>
                )}
              </div>
              <div className="p-3 bg-slate-900 rounded border border-slate-800">
                <p className="text-slate-400">Estado / Gasolina:</p>
                <p className="text-sm font-semibold text-slate-200 mt-0.5">{inspectedBus.status}</p>
                {inspectedBus.currentStop && (
                  <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                    {inspectedBus.currentStop}
                    {inspectedBus.fuelConsumedGallons !== undefined
                      ? ` · ${inspectedBus.fuelConsumedGallons.toFixed(1)} gal`
                      : ''}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="bus-modal-traceability-btn"
                  onClick={() => {
                    const targetRoute = inspectedBus.routeCode;
                    const targetBus = inspectedBus.id;
                    setInspectedBus(null);
                    setFocusBusRequest({
                      routeCode: targetRoute,
                      busId: targetBus,
                      nonce: Date.now(),
                    });
                    window.setTimeout(() => {
                      document
                        .getElementById('routeAdministrationSection')
                        ?.scrollIntoView({behavior: 'smooth'});
                    }, 60);
                  }}
                  className="px-3.5 py-2.5 rounded-md bg-slate-800 hover:bg-slate-700 text-teal-300 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Route className="w-4 h-4" />
                  <span>Ver trazabilidad</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInspectedBus(null);
                    onNavigate('conductor');
                  }}
                  className="px-3.5 py-2.5 rounded-md bg-[#0D9488] hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Tablet className="w-4 h-4" />
                  <span>Consola Conductor</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setInspectedBus(null)}
                className="px-4 py-2.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Broadcast Dispatch Modal */}
      {showBroadcastModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-950 border border-slate-700 rounded-[20px] max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-headline text-base font-bold text-white flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-teal-400" />
                <span>Emitir Comunicado a Flota</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowBroadcastModal(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-mono text-[11px] text-slate-300 mb-1">
                  Destinatarios:
                </label>
                <select
                  value={broadcastTarget}
                  onChange={(e) => setBroadcastTarget(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-md p-2.5 text-white font-mono text-xs"
                >
                  <option>Toda la red metropolitana ({liveBuses.length} unidades)</option>
                  <option>Solo Corredor Troncal T-01</option>
                  <option>Solo Corredores Alimentadores</option>
                </select>
              </div>

              <div>
                <label className="block font-mono text-[11px] text-slate-300 mb-1">
                  Mensaje de Despacho:
                </label>
                <textarea
                  rows={3}
                  value={broadcastText}
                  onChange={(e) => setBroadcastText(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-md p-2.5 text-white text-xs"
                  placeholder="Escriba la instrucción de tráfico o desvío..."
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowBroadcastModal(false)}
                className="py-2.5 px-4 rounded-md bg-slate-800 text-slate-300 text-xs"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSendBroadcast}
                className="py-2.5 px-4 rounded-md bg-[#0D9488] hover:bg-teal-700 text-white text-xs font-semibold"
              >
                Transmitir Mensaje
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Action Feedback Toast */}
      {actionFeedback && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-slate-800 text-white px-4 py-2.5 rounded-lg border border-teal-500 shadow-2xl font-mono text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-teal-400" />
          <span>{actionFeedback}</span>
        </div>
      )}

      <QuickAppNav
        currentScreen="operador"
        balance={balance}
        onNavigate={onNavigate}
      />
    </div>
  );
}
