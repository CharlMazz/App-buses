import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import * as d3 from 'd3';
import {Download, RotateCcw, TrendingUp} from 'lucide-react';
import {
  OPTIMAL_BAND,
  SHIFT_WINDOWS,
  buildEfficiencyCsv,
  computeEfficiencySummary,
  getRouteEfficiencySeries,
  type EfficiencyRouteCategory,
  type HourlyOccupancyPoint,
  type RouteEfficiencySeries,
  type ShiftWindowId,
} from '../data/efficiencyReportData';

interface EfficiencyReportProps {
  extraPax: number;
  onActionFeedback?: (message: string) => void;
}

type CategoryFilter = 'all' | EfficiencyRouteCategory;

interface HoverState {
  hour: number;
  xPx: number;
  chartWidth: number;
}

function getOccupancyStatusLabel(pct: number): {text: string; colorClass: string} {
  if (pct >= OPTIMAL_BAND.saturationPct) {
    return {text: 'Saturación', colorClass: 'text-rose-400'};
  }
  if (pct >= OPTIMAL_BAND.minPct && pct <= OPTIMAL_BAND.maxPct) {
    return {text: 'Óptimo', colorClass: 'text-teal-400'};
  }
  if (pct < OPTIMAL_BAND.minPct) {
    return {text: 'Subutilizado', colorClass: 'text-slate-400'};
  }
  return {text: 'Alta demanda', colorClass: 'text-amber-400'};
}

export function EfficiencyReport({extraPax, onActionFeedback}: EfficiencyReportProps) {
  const [shiftWindowId, setShiftWindowId] = useState<ShiftWindowId>('full');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [hiddenRouteIds, setHiddenRouteIds] = useState<Set<string>>(() => new Set());
  const [focusedRouteId, setFocusedRouteId] = useState<string | null>(null);
  const [showOptimalBand, setShowOptimalBand] = useState(true);
  const [hoverState, setHoverState] = useState<HoverState | null>(null);
  const [chartWidth, setChartWidth] = useState(760);

  const chartWrapperRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const allSeries = useMemo(() => getRouteEfficiencySeries(extraPax), [extraPax]);

  const currentWindow = useMemo(
    () => SHIFT_WINDOWS.find((w) => w.id === shiftWindowId) ?? SHIFT_WINDOWS[0],
    [shiftWindowId]
  );

  const categorySeries = useMemo(() => {
    if (categoryFilter === 'all') return allSeries;
    return allSeries.filter((r) => r.category === categoryFilter);
  }, [allSeries, categoryFilter]);

  const visibleSeries = useMemo(() => {
    return categorySeries.filter((r) => !hiddenRouteIds.has(r.id));
  }, [categorySeries, hiddenRouteIds]);

  const summary = useMemo(
    () => computeEfficiencySummary(visibleSeries, currentWindow),
    [visibleSeries, currentWindow]
  );

  const toggleRouteVisibility = useCallback((routeId: string) => {
    setHiddenRouteIds((prev) => {
      const next = new Set(prev);
      if (next.has(routeId)) {
        next.delete(routeId);
      } else {
        next.add(routeId);
      }
      return next;
    });
  }, []);

  const handleResetFilters = useCallback(() => {
    setCategoryFilter('all');
    setShiftWindowId('full');
    setHiddenRouteIds(new Set());
    setFocusedRouteId(null);
    setShowOptimalBand(true);
  }, []);

  const handleExportEfficiencyCsv = useCallback(() => {
    if (visibleSeries.length === 0) return;
    const csv = buildEfficiencyCsv(visibleSeries, currentWindow);
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `reporte-eficiencia-baq-${currentWindow.id}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    onActionFeedback?.('Reporte de eficiencia por hora exportado en CSV');
  }, [visibleSeries, currentWindow, onActionFeedback]);

  // Observe responsive container width
  useEffect(() => {
    const el = chartWrapperRef.current;
    if (!el) return;

    const updateWidth = () => {
      const w = Math.floor(el.getBoundingClientRect().width);
      if (w > 180) setChartWidth(w);
    };

    updateWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => updateWidth());
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Render interactive D3 multi-line chart
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    if (visibleSeries.length === 0) return;

    const isCompact = chartWidth < 540;
    const height = isCompact ? 248 : 304;
    const margin = {
      top: 22,
      right: isCompact ? 16 : 24,
      bottom: 34,
      left: isCompact ? 38 : 44,
    };
    const innerWidth = Math.max(120, chartWidth - margin.left - margin.right);
    const innerHeight = Math.max(120, height - margin.top - margin.bottom);

    svg
      .attr('width', chartWidth)
      .attr('height', height)
      .attr('viewBox', `0 0 ${chartWidth} ${height}`);

    const defs = svg.append('defs');
    const areaGradient = defs
      .append('linearGradient')
      .attr('id', 'efficiency-area-grad')
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '0%')
      .attr('y2', '100%');

    const areaColor =
      visibleSeries.find((r) => r.id === focusedRouteId)?.color ?? visibleSeries[0].color;
    areaGradient
      .append('stop')
      .attr('offset', '0%')
      .attr('stop-color', areaColor)
      .attr('stop-opacity', 0.22);
    areaGradient
      .append('stop')
      .attr('offset', '100%')
      .attr('stop-color', areaColor)
      .attr('stop-opacity', 0.0);

    const g = svg
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);

    const xScale = d3
      .scaleLinear()
      .domain([currentWindow.startHour, currentWindow.endHour])
      .range([0, innerWidth]);

    const yScale = d3.scaleLinear().domain([0, 100]).range([innerHeight, 0]);

    // Horizontal grid lines
    const yTicks = [0, 25, 50, 75, 100];
    g.append('g')
      .attr('class', 'efficiency-grid')
      .selectAll('line')
      .data(yTicks)
      .join('line')
      .attr('x1', 0)
      .attr('x2', innerWidth)
      .attr('y1', (d) => yScale(d))
      .attr('y2', (d) => yScale(d))
      .attr('stroke', 'rgba(148, 163, 184, 0.14)')
      .attr('stroke-width', 1);

    // Optimal operational occupancy band (45% - 75%)
    if (showOptimalBand) {
      const bandTop = yScale(OPTIMAL_BAND.maxPct);
      const bandBottom = yScale(OPTIMAL_BAND.minPct);
      g.append('rect')
        .attr('data-testid', 'optimal-efficiency-band')
        .attr('x', 0)
        .attr('y', bandTop)
        .attr('width', innerWidth)
        .attr('height', Math.max(0, bandBottom - bandTop))
        .attr('fill', 'rgba(20, 184, 166, 0.08)');

      g.append('text')
        .attr('x', innerWidth - 4)
        .attr('y', bandTop + 13)
        .attr('text-anchor', 'end')
        .attr('fill', 'rgba(45, 212, 191, 0.78)')
        .attr('font-size', isCompact ? '9.5px' : '10.5px')
        .attr('font-family', 'JetBrains Mono, ui-monospace, monospace')
        .text('Franja óptima 45%–75%');
    }

    // Saturation reference threshold (85%)
    const satY = yScale(OPTIMAL_BAND.saturationPct);
    g.append('line')
      .attr('x1', 0)
      .attr('x2', innerWidth)
      .attr('y1', satY)
      .attr('y2', satY)
      .attr('stroke', 'rgba(244, 63, 94, 0.45)')
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '4,4');

    g.append('text')
      .attr('x', 4)
      .attr('y', satY - 5)
      .attr('fill', 'rgba(251, 113, 133, 0.8)')
      .attr('font-size', isCompact ? '9.5px' : '10.5px')
      .attr('font-family', 'JetBrains Mono, ui-monospace, monospace')
      .text('Umbral saturación 85%');

    // X Axis
    const hourSpan = currentWindow.endHour - currentWindow.startHour;
    const hourStep = isCompact
      ? hourSpan >= 12
        ? 4
        : 2
      : hourSpan >= 12
      ? 2
      : 1;
    const xTickValues: number[] = [];
    for (let h = currentWindow.startHour; h <= currentWindow.endHour; h += hourStep) {
      xTickValues.push(h);
    }
    if (xTickValues[xTickValues.length - 1] !== currentWindow.endHour) {
      xTickValues.push(currentWindow.endHour);
    }

    const xAxis = d3
      .axisBottom(xScale)
      .tickValues(xTickValues)
      .tickSizeOuter(0)
      .tickFormat((d) => `${String(Number(d)).padStart(2, '0')}:00`);

    const xAxisGroup = g
      .append('g')
      .attr('transform', `translate(0,${innerHeight})`)
      .call(xAxis);

    xAxisGroup.select('.domain').attr('stroke', 'rgba(148, 163, 184, 0.25)');
    xAxisGroup
      .selectAll('line')
      .attr('stroke', 'rgba(148, 163, 184, 0.25)');
    xAxisGroup
      .selectAll('text')
      .attr('fill', '#94A3B8')
      .attr('font-size', isCompact ? '10px' : '11px')
      .attr('font-family', 'JetBrains Mono, ui-monospace, monospace');

    // Y Axis
    const yAxis = d3
      .axisLeft(yScale)
      .tickValues(yTicks)
      .tickSize(0)
      .tickPadding(8)
      .tickFormat((d) => `${d}%`);

    const yAxisGroup = g.append('g').call(yAxis);
    yAxisGroup.select('.domain').remove();
    yAxisGroup
      .selectAll('text')
      .attr('fill', '#94A3B8')
      .attr('font-size', isCompact ? '10px' : '11px')
      .attr('font-family', 'JetBrains Mono, ui-monospace, monospace');

    const lineGen = d3
      .line<HourlyOccupancyPoint>()
      .x((d) => xScale(d.hour))
      .y((d) => yScale(d.occupancyPct))
      .curve(d3.curveMonotoneX);

    const areaGen = d3
      .area<HourlyOccupancyPoint>()
      .x((d) => xScale(d.hour))
      .y0(innerHeight)
      .y1((d) => yScale(d.occupancyPct))
      .curve(d3.curveMonotoneX);

    const filterWindowPoints = (pts: HourlyOccupancyPoint[]) =>
      pts.filter(
        (p) => p.hour >= currentWindow.startHour && p.hour <= currentWindow.endHour
      );

    // Subtle area fill under focused route (or primary visible route)
    const primarySeries =
      visibleSeries.find((r) => r.id === focusedRouteId) ?? visibleSeries[0];
    if (primarySeries) {
      g.append('path')
        .datum(filterWindowPoints(primarySeries.points))
        .attr('fill', 'url(#efficiency-area-grad)')
        .attr('d', areaGen);
    }

    // Draw each route line
    const seriesGroup = g.append('g').attr('data-testid', 'd3-efficiency-lines');

    visibleSeries.forEach((route: RouteEfficiencySeries) => {
      const pts = filterWindowPoints(route.points);
      const isDimmed = focusedRouteId !== null && focusedRouteId !== route.id;
      const isHighlighted = focusedRouteId === route.id;

      const path = seriesGroup
        .append('path')
        .datum(pts)
        .attr('data-testid', `efficiency-line-${route.id}`)
        .attr('fill', 'none')
        .attr('stroke', route.color)
        .attr('stroke-width', isHighlighted ? 3 : 2.2)
        .attr('stroke-linecap', 'round')
        .attr('stroke-linejoin', 'round')
        .attr('opacity', isDimmed ? 0.25 : 0.96)
        .attr('d', lineGen);

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      const pathNode = path.node() as SVGPathElement | null;
      if (!prefersReducedMotion && pathNode && typeof pathNode.getTotalLength === 'function') {
        const totalLength = pathNode.getTotalLength();
        if (totalLength > 0 && typeof pathNode.animate === 'function') {
          path
            .attr('stroke-dasharray', `${totalLength} ${totalLength}`)
            .attr('stroke-dashoffset', totalLength);
          const anim = pathNode.animate(
            [{strokeDashoffset: totalLength}, {strokeDashoffset: 0}],
            {duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards'}
          );
          anim.onfinish = () => {
            path.attr('stroke-dasharray', null).attr('stroke-dashoffset', null);
            anim.cancel();
          };
          anim.oncancel = () => {
            path.attr('stroke-dasharray', null).attr('stroke-dashoffset', null);
          };
        }
      }

      // Peak dot marker on highlighted route or if single route
      if (visibleSeries.length === 1 || isHighlighted) {
        seriesGroup
          .selectAll(`.dot-${route.id}`)
          .data(pts)
          .join('circle')
          .attr('cx', (d) => xScale(d.hour))
          .attr('cy', (d) => yScale(d.occupancyPct))
          .attr('r', 3)
          .attr('fill', '#020617')
          .attr('stroke', route.color)
          .attr('stroke-width', 2);
      }
    });

    // Crosshair group (updated dynamically by hoverState)
    const crosshairGroup = g
      .append('g')
      .attr('class', 'efficiency-crosshair')
      .style('pointer-events', 'none')
      .style('display', 'none');

    const crosshairLine = crosshairGroup
      .append('line')
      .attr('y1', 0)
      .attr('y2', innerHeight)
      .attr('stroke', 'rgba(226, 232, 240, 0.45)')
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '3,3');

    const updateCrosshair = (hour: number | null) => {
      if (hour === null) {
        crosshairGroup.style('display', 'none');
        return;
      }
      const xPos = xScale(hour);
      crosshairGroup.style('display', null);
      crosshairLine.attr('x1', xPos).attr('x2', xPos);

      const dotsData = visibleSeries
        .map((route) => {
          const pt = route.points.find((p) => p.hour === hour);
          return pt
            ? {
                id: route.id,
                color: route.color,
                cx: xPos,
                cy: yScale(pt.occupancyPct),
              }
            : null;
        })
        .filter((d): d is NonNullable<typeof d> => d !== null);

      crosshairGroup
        .selectAll('circle')
        .data(dotsData, (d: unknown) => (d as {id: string}).id)
        .join('circle')
        .attr('cx', (d) => d.cx)
        .attr('cy', (d) => d.cy)
        .attr('r', 4.5)
        .attr('fill', '#020617')
        .attr('stroke', (d) => d.color)
        .attr('stroke-width', 2.5);
    };

    if (hoverState && hoverState.hour >= currentWindow.startHour && hoverState.hour <= currentWindow.endHour) {
      updateCrosshair(hoverState.hour);
    }

    // Transparent pointer capture rect
    g.append('rect')
      .attr('data-testid', 'efficiency-chart-overlay')
      .attr('width', innerWidth)
      .attr('height', innerHeight)
      .attr('fill', 'transparent')
      .style('cursor', 'crosshair')
      .on('pointermove pointerdown', function (event) {
        const [mx] = d3.pointer(event, this);
        const clampedX = Math.max(0, Math.min(innerWidth, mx));
        const rawHour = xScale.invert(clampedX);
        const snappedHour = Math.max(
          currentWindow.startHour,
          Math.min(currentWindow.endHour, Math.round(rawHour))
        );
        const snappedX = xScale(snappedHour) + margin.left;
        updateCrosshair(snappedHour);
        setHoverState({hour: snappedHour, xPx: snappedX, chartWidth});
      })
      .on('pointerleave', () => {
        updateCrosshair(null);
        setHoverState(null);
      });
  }, [
    chartWidth,
    currentWindow,
    focusedRouteId,
    showOptimalBand,
    visibleSeries,
  ]);

  // Sync crosshair when hoverState updates externally or across renders without rebuilding lines
  const hoveredReadings = useMemo(() => {
    if (!hoverState) return null;
    const items = visibleSeries
      .map((route) => {
        const pt = route.points.find((p) => p.hour === hoverState.hour);
        if (!pt) return null;
        return {
          id: route.id,
          code: route.code,
          color: route.color,
          occupancyPct: pt.occupancyPct,
          passengersPerHour: pt.passengersPerHour,
          activeUnits: pt.activeUnits,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => b.occupancyPct - a.occupancyPct);

    if (items.length === 0) return null;
    return {
      hourLabel: `${String(hoverState.hour).padStart(2, '0')}:00`,
      items,
    };
  }, [hoverState, visibleSeries]);

  const peakStatus = getOccupancyStatusLabel(summary.peakOccupancyPct);

  return (
    <section
      id="efficiencyReportSection"
      data-testid="efficiency-report-section"
      aria-label="Reporte de Eficiencia por Ruta"
      className="bg-slate-950 rounded-lg border border-slate-800 p-5 space-y-5"
    >
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-teal-400 shrink-0" />
            <h2 className="font-headline text-base text-white font-bold">
              Reporte de Eficiencia
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Ocupación promedio horaria por ruta durante el día ({currentWindow.label}) · Meta operativa {OPTIMAL_BAND.minPct}%–{OPTIMAL_BAND.maxPct}%
          </p>
        </div>

        {/* Interactive Toolbar Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Category Filter Segmented Control */}
          <div
            role="group"
            aria-label="Filtrar rutas por categoría"
            className="inline-flex items-center gap-1 p-1 rounded-md bg-slate-900 border border-slate-800"
          >
            {(
              [
                {id: 'all', label: 'Todas'},
                {id: 'troncal', label: 'Troncales'},
                {id: 'alimentador', label: 'Alimentadores'},
                {id: 'expreso', label: 'Expresos'},
              ] as Array<{id: CategoryFilter; label: string}>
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

          {/* Shift Window Selector */}
          <select
            aria-label="Franja horaria del reporte"
            value={shiftWindowId}
            onChange={(e) => setShiftWindowId(e.target.value as ShiftWindowId)}
            className="px-3 py-1.5 rounded-md bg-slate-900 border border-slate-800 font-mono text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-teal-500"
          >
            {SHIFT_WINDOWS.map((w) => (
              <option key={w.id} value={w.id}>
                {w.shortLabel} ({String(w.startHour).padStart(2, '0')}:00–
                {String(w.endHour).padStart(2, '0')}:00)
              </option>
            ))}
          </select>

          {/* Toggle Optimal Band */}
          <button
            type="button"
            aria-pressed={showOptimalBand}
            onClick={() => setShowOptimalBand((prev) => !prev)}
            className={`px-3 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showOptimalBand
                ? 'bg-teal-950/60 border-teal-500/60 text-teal-300'
                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            Franja óptima
          </button>

          {/* CSV Export */}
          <button
            type="button"
            disabled={visibleSeries.length === 0}
            onClick={handleExportEfficiencyCsv}
            className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:pointer-events-none text-teal-300 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-teal-400" />
            <span>Exportar CSV</span>
          </button>
        </div>
      </div>

      {/* Summary Metrics Strip (Unboxed with hairline dividers, tabular-nums) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-800 border-y border-slate-800/80 py-3">
        <div className="px-3 py-1.5 first:pl-0">
          <p className="text-xs text-slate-400">Ocupación promedio</p>
          <p
            data-testid="efficiency-avg-occupancy"
            className="font-headline text-2xl font-bold text-white tabular-nums mt-0.5"
          >
            {summary.avgOccupancyPct}%
          </p>
          <p className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
            {summary.totalPassengersWindow.toLocaleString('es-CO')} pax/franja
          </p>
        </div>

        <div className="px-3 py-1.5">
          <p className="text-xs text-slate-400">Horas en rango óptimo</p>
          <p
            data-testid="efficiency-optimal-coverage"
            className="font-headline text-2xl font-bold text-teal-300 tabular-nums mt-0.5"
          >
            {summary.optimalBandCoveragePct}%
          </p>
          <p className="text-[11px] text-slate-400 font-mono mt-0.5">
            Operación entre 45% y 75%
          </p>
        </div>

        <div className="px-3 py-1.5">
          <p className="text-xs text-slate-400">Pico máximo del día</p>
          <p className="font-headline text-2xl font-bold text-white tabular-nums mt-0.5">
            {summary.peakOccupancyPct}%{' '}
            <span className={`text-xs font-mono font-semibold ${peakStatus.colorClass}`}>
              {peakStatus.text}
            </span>
          </p>
          <p className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
            Ruta {summary.peakRouteCode} · {summary.peakHourLabel}
          </p>
        </div>

        <div className="px-3 py-1.5">
          <p className="text-xs text-slate-400">Ruta más equilibrada</p>
          <p className="font-headline text-2xl font-bold text-emerald-400 tabular-nums mt-0.5">
            {summary.mostBalancedRouteCode}
          </p>
          <p className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
            Media {summary.mostBalancedRouteAvg}% de capacidad
          </p>
        </div>
      </div>

      {/* Route Toggle Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Seleccionar rutas visibles en el gráfico"
          className="flex flex-wrap items-center gap-2"
        >
          {categorySeries.map((route) => {
            const isVisible = !hiddenRouteIds.has(route.id);
            const isFocused = focusedRouteId === route.id;
            return (
              <button
                key={route.id}
                type="button"
                aria-pressed={isVisible}
                onClick={() => toggleRouteVisibility(route.id)}
                onMouseEnter={() => isVisible && setFocusedRouteId(route.id)}
                onMouseLeave={() => setFocusedRouteId(null)}
                className={`px-2.5 py-1.5 rounded-md border text-xs inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isVisible
                    ? isFocused
                      ? 'bg-slate-800 border-slate-500 text-white'
                      : 'bg-slate-900 border-slate-800 text-slate-200 hover:border-slate-700'
                    : 'bg-slate-950 border-slate-800/70 text-slate-500 opacity-60 hover:opacity-90'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-3.5 h-0.5 rounded-full shrink-0"
                  style={{backgroundColor: isVisible ? route.color : '#475569'}}
                />
                <span className="font-mono font-bold">{route.code}</span>
                <span className="hidden sm:inline text-slate-400">{route.corridor}</span>
              </button>
            );
          })}
        </div>

        {(hiddenRouteIds.size > 0 || categoryFilter !== 'all' || shiftWindowId !== 'full') && (
          <button
            type="button"
            onClick={handleResetFilters}
            className="text-xs text-slate-400 hover:text-teal-300 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Restablecer</span>
          </button>
        )}
      </div>

      {/* D3 Line Chart Container or Empty State */}
      {visibleSeries.length === 0 ? (
        <div
          data-testid="efficiency-empty-state"
          className="h-56 rounded-md border border-dashed border-slate-800 bg-slate-900/40 flex flex-col items-center justify-center gap-3 text-center px-4"
        >
          <p className="text-sm font-medium text-slate-200">
            No hay rutas activas seleccionadas para mostrar en el gráfico.
          </p>
          <p className="text-xs text-slate-400 max-w-md">
            Activa al menos una ruta en los controles superiores o restablece los filtros para visualizar la ocupación horaria.
          </p>
          <button
            type="button"
            onClick={handleResetFilters}
            className="px-4 py-2 rounded-md bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            Restablecer rutas
          </button>
        </div>
      ) : (
        <div
          ref={chartWrapperRef}
          data-testid="efficiency-d3-container"
          className="relative w-full select-none"
        >
          <svg
            ref={svgRef}
            role="img"
            aria-label="Gráfico de líneas D3 de ocupación promedio por ruta durante el día"
            className="block w-full overflow-visible"
          />

          {/* Interactive D3 Hover Tooltip */}
          {hoveredReadings && hoverState && (
            <div
              data-testid="efficiency-chart-tooltip"
              style={{
                left:
                  hoverState.xPx > hoverState.chartWidth * 0.62
                    ? undefined
                    : `${Math.min(hoverState.xPx + 12, hoverState.chartWidth - 210)}px`,
                right:
                  hoverState.xPx > hoverState.chartWidth * 0.62
                    ? `${Math.max(8, hoverState.chartWidth - hoverState.xPx + 12)}px`
                    : undefined,
              }}
              className="pointer-events-none absolute top-3 z-10 w-52 rounded-md bg-slate-900/95 border border-slate-700 p-2.5 shadow-xl space-y-1.5"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-1 text-[11px] font-mono">
                <span className="text-slate-300 font-semibold">Corte {hoveredReadings.hourLabel}</span>
                <span className="text-slate-400">Ocupación</span>
              </div>
              <div className="space-y-1">
                {hoveredReadings.items.map((item) => {
                  const st = getOccupancyStatusLabel(item.occupancyPct);
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums"
                    >
                      <span className="inline-flex items-center gap-1.5 text-slate-200 min-w-0">
                        <span
                          aria-hidden="true"
                          className="w-2.5 h-0.5 rounded-full shrink-0"
                          style={{backgroundColor: item.color}}
                        />
                        <span className="font-bold">{item.code}</span>
                        <span className={`text-[10px] ${st.colorClass}`}>{st.text}</span>
                      </span>
                      <span className="text-white font-bold shrink-0">{item.occupancyPct}%</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
