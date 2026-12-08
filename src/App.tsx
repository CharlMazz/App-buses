import React, {useCallback, useEffect, useState} from 'react';
import {APIProvider} from '@vis.gl/react-google-maps';
import {Loader2, Play, Volume2, VolumeX, X} from 'lucide-react';
import {DriverCockpitScreen} from './components/DriverCockpitScreen';
import {OfflineIndicator} from './components/OfflineIndicator';
import {OperatorDashboardScreen} from './components/OperatorDashboardScreen';
import {PassengerQrScreen} from './components/PassengerQrScreen';
import {PassengerRoutesScreen} from './components/PassengerRoutesScreen';
import {PassengerWalletScreen} from './components/PassengerWalletScreen';
import {OnboardingTour, TOUR_STORAGE_KEY} from './components/OnboardingTour';
import {VoiceTripModal} from './components/VoiceTripModal';
import {
  speakVoiceConfirmation,
  stopVoiceConfirmation,
  unlockVoicePlayback,
  type VoicePlaybackStatus,
  type VoiceTripSummary,
} from './utils/voiceConfirmation';
import {
  INITIAL_INCIDENTS,
  INITIAL_TRANSACTIONS,
  USER_GPS_POSITION,
} from './data/barranquillaTransit';
import type {
  LatLng,
  OperationalIncident,
  PlacePoint,
  ScreenId,
  SelectedTicketRoute,
  TripPlannerState,
  WalletTransaction,
} from './types/transit';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '';

const VALID_SCREENS = new Set<ScreenId>([
  'rutas',
  'billetera',
  'qr',
  'conductor',
  'operador',
]);

function normalizeScreenCandidate(raw: string | null | undefined): ScreenId | null {
  if (!raw) return null;
  const cleaned = raw.replace(/^#\/?|^\/+|\/+$/g, '').trim().toLowerCase();
  if (cleaned === 'operator') return 'operador';
  if (cleaned === 'driver') return 'conductor';
  if (cleaned === 'wallet') return 'billetera';
  if (cleaned === 'routes') return 'rutas';
  return VALID_SCREENS.has(cleaned as ScreenId) ? (cleaned as ScreenId) : null;
}

function getInitialScreen(): ScreenId {
  const fromHash = normalizeScreenCandidate(window.location.hash);
  if (fromHash) return fromHash;

  const params = new URLSearchParams(window.location.search);
  const fromQuery = normalizeScreenCandidate(
    params.get('vista') ?? params.get('screen') ?? params.get('role') ?? params.get('view')
  );
  if (fromQuery) return fromQuery;

  const pathFirstSegment = window.location.pathname.split('/').filter(Boolean)[0];
  const fromPath = normalizeScreenCandidate(pathFirstSegment);
  if (fromPath) return fromPath;

  return 'rutas';
}

interface ScreenErrorBoundaryProps {
  screen: ScreenId;
  onResetToPassenger: () => void;
  children: React.ReactNode;
}

interface ScreenErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class ScreenErrorBoundary extends React.Component<
  ScreenErrorBoundaryProps,
  ScreenErrorBoundaryState
> {
  constructor(props: ScreenErrorBoundaryProps) {
    super(props);
    this.state = {hasError: false, errorMessage: ''};
  }

  static getDerivedStateFromError(error: Error): ScreenErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Error inesperado al renderizar la vista.',
    };
  }

  componentDidUpdate(prevProps: ScreenErrorBoundaryProps) {
    if (prevProps.screen !== this.props.screen && this.state.hasError) {
      this.setState({hasError: false, errorMessage: ''});
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-full flex items-center justify-center bg-slate-950 text-slate-100 p-6">
          <div className="max-w-md w-full rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4 text-center shadow-2xl">
            <h2 className="font-headline text-lg font-bold text-white">
              No se pudo cargar esta vista
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Ocurrió un problema temporal al mostrar la pantalla ({this.state.errorMessage}).
            </p>
            <div className="flex items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => this.setState({hasError: false, errorMessage: ''})}
                className="px-4 py-2 rounded-lg bg-[#0D9488] hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
              >
                Reintentar
              </button>
              <button
                type="button"
                onClick={() => {
                  this.setState({hasError: false, errorMessage: ''});
                  this.props.onResetToPassenger();
                }}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Ir a Pasajero
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [screen, setScreen] = useState<ScreenId>(getInitialScreen);
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  // Shared cross-screen transit state
  const [balance, setBalance] = useState(18600);
  const [transactions, setTransactions] = useState<WalletTransaction[]>(INITIAL_TRANSACTIONS);
  const [extraPax, setExtraPax] = useState(0);
  const [incidents, setIncidents] = useState<OperationalIncident[]>(INITIAL_INCIDENTS);
  const [incomingBroadcast, setIncomingBroadcast] = useState<{text: string; nonce: number} | null>(
    null
  );
  const [userPosition, setUserPosition] = useState<LatLng>(USER_GPS_POSITION);
  const [originQuery, setOriginQuery] = useState('Mi ubicación actual (GPS)');
  const [originMarker, setOriginMarker] = useState<PlacePoint | null>(null);
  const [destQuery, setDestQuery] = useState('');
  const [selectedDestination, setSelectedDestination] = useState<PlacePoint | null>(null);
  const [pendingMapFocus, setPendingMapFocus] = useState<{
    position: LatLng;
    zoom: number;
    nonce: number;
  } | null>(null);
  const [tripSubmittedNonce, setTripSubmittedNonce] = useState(0);
  const [mapPickTarget, setMapPickTarget] = useState<'origin' | 'destination' | null>(null);
  const [reopenTripNonce, setReopenTripNonce] = useState(0);
  const [selectedTicketRoute, setSelectedTicketRoute] = useState<SelectedTicketRoute | null>(null);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [voiceSummary, setVoiceSummary] = useState<VoiceTripSummary | null>(null);
  const [voicePlaybackStatus, setVoicePlaybackStatus] = useState<VoicePlaybackStatus>('idle');
  const [tourOpen, setTourOpen] = useState(false);
  const [globalToast, setGlobalToast] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedDestination) {
      stopVoiceConfirmation(setVoicePlaybackStatus);
      setVoiceSummary(null);
    }
  }, [selectedDestination]);

  useEffect(() => {
    return () => {
      stopVoiceConfirmation();
    };
  }, []);

  useEffect(() => {
    const onQuotaExceeded = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  useEffect(() => {
    const syncScreenFromUrl = () => {
      setScreen(getInitialScreen());
    };
    window.addEventListener('hashchange', syncScreenFromUrl);
    window.addEventListener('popstate', syncScreenFromUrl);
    return () => {
      window.removeEventListener('hashchange', syncScreenFromUrl);
      window.removeEventListener('popstate', syncScreenFromUrl);
    };
  }, []);

  useEffect(() => {
    if (!globalToast) return;
    const t = window.setTimeout(() => setGlobalToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [globalToast]);

  useEffect(() => {
    if (getInitialScreen() !== 'rutas') return;
    try {
      if (window.localStorage.getItem(TOUR_STORAGE_KEY) === 'true') return;
    } catch {
      return;
    }
    const timer = window.setTimeout(() => {
      setTourOpen(true);
    }, 550);
    return () => window.clearTimeout(timer);
  }, []);

  const navigateTo = useCallback((next: ScreenId) => {
    setScreen(next);
    if (window.location.pathname !== '/' || window.location.search !== '') {
      window.history.pushState(null, '', `/#${next}`);
    } else if (window.location.hash !== `#${next}`) {
      window.location.hash = next;
    }
  }, []);

  const handleTopUp = useCallback((amount: number, methodLabel: string) => {
    setBalance((prev) => prev + amount);
    setTransactions((prev) => [
      {
        id: `tx-${Date.now()}`,
        type: 'topup',
        title: methodLabel,
        subtitle: 'Ahora mismo • Aprobado',
        amountCop: amount,
      },
      ...prev,
    ]);
  }, []);

  useEffect(() => {
    if (!qrModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setQrModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [qrModalOpen]);

  const handleBuyRouteTicket = useCallback((route: SelectedTicketRoute) => {
    setSelectedTicketRoute(route);
    setQrModalOpen(true);
  }, []);

  const handlePurchaseTicket = useCallback(
    (route: SelectedTicketRoute | null, passengerCount: number, totalCop: number): boolean => {
      if (balance < totalCop) {
        setGlobalToast('Saldo insuficiente para comprar este pasaje');
        return false;
      }
      setBalance((prev) => prev - totalCop);
      setTransactions((prev) => [
        {
          id: `tx-ticket-${Date.now()}`,
          type: 'trip',
          title: route ? `Pasaje ${route.code} · ${route.company}` : 'Pasaje Bus BAQ',
          subtitle: `Ahora mismo • ${passengerCount} ${passengerCount === 1 ? 'pasaje' : 'pasajes'} QR`,
          amountCop: -totalCop,
        },
        ...prev,
      ]);
      setGlobalToast(
        route
          ? `Pasaje comprado para ruta ${route.code} (${route.company})`
          : 'Pasaje QR comprado exitosamente'
      );
      return true;
    },
    [balance]
  );

  const handleSimulateBoarding = useCallback(() => {
    setExtraPax((p) => p + 1);
    setGlobalToast('Pasaje validado: el Centro de Control sumó +1 pasajero');
  }, []);

  const handlePanicAlert = useCallback(() => {
    setIncidents((prev) => [
      {
        id: `inc-panic-${Date.now()}`,
        severity: 'critical',
        title: 'ALERTA PÁNICO • Bus #B-304 (T-01)',
        timeAgo: 'Ahora mismo',
        description:
          'Botón de emergencia activado por conductor Carlos E. Mendoza en Cra 46 con Calle 72. Despacho policial notificado.',
      },
      ...prev,
    ]);
    setGlobalToast('Alerta de pánico del bus #B-304 recibida en el Operador');
  }, []);

  const handleBroadcast = useCallback((text: string) => {
    setIncomingBroadcast({text, nonce: Date.now()});
    setGlobalToast('Comunicado enviado a las consolas de conductores');
  }, []);

  const handleFocusMap = useCallback((position: LatLng, zoom: number = 15) => {
    setPendingMapFocus({position, zoom, nonce: Date.now()});
  }, []);

  const handleTripSubmitted = useCallback(() => {
    setTripSubmittedNonce((n) => n + 1);
  }, []);

  const handleReopenTripCard = useCallback(() => {
    setReopenTripNonce((n) => n + 1);
  }, []);

  const tripPlanner: TripPlannerState = {
    originQuery,
    originMarker,
    destQuery,
    selectedDestination,
    userPosition,
    tripSubmittedNonce,
    mapPickTarget,
    reopenTripNonce,
    setOriginQuery,
    setOriginMarker,
    setDestQuery,
    setSelectedDestination,
    setMapPickTarget,
    onReopenTripCard: handleReopenTripCard,
    onUpdateUserPosition: setUserPosition,
    onFocusMap: handleFocusMap,
    onTripSubmitted: handleTripSubmitted,
    onOpenVoiceTrip: () => {
      stopVoiceConfirmation(setVoicePlaybackStatus);
      unlockVoicePlayback();
      setVoiceModalOpen(true);
    },
    onStartTour: () => {
      setQrModalOpen(false);
      setVoiceModalOpen(false);
      navigateTo('rutas');
      setTourOpen(true);
    },
    onToast: setGlobalToast,
  };

  const handleVoiceConfirmation = useCallback((summary: VoiceTripSummary) => {
    setVoiceSummary(summary);
    void speakVoiceConfirmation(summary.spokenText, setVoicePlaybackStatus);
  }, []);

  return (
    <APIProvider
      apiKey={MAPS_API_KEY}
      libraries={['marker', 'maps', 'places']}
      language="es"
      region="CO"
    >
      <div className="h-full w-full flex flex-col bg-[#E8ECEF] overflow-hidden">
        <OfflineIndicator />
        {quotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}

        {/* Responsive Full-Viewport App Stage */}
        <main className="flex-1 min-h-0 flex justify-center overflow-hidden">
          <div className="w-full h-full overflow-hidden bg-white">
            <ScreenErrorBoundary
              screen={screen}
              onResetToPassenger={() => navigateTo('rutas')}
            >
              {screen === 'rutas' && (
                <PassengerRoutesScreen
                  balance={balance}
                  userPosition={userPosition}
                  tripPlanner={tripPlanner}
                  pendingMapFocus={pendingMapFocus}
                  onClearPendingMapFocus={() => setPendingMapFocus(null)}
                  onUpdateUserPosition={setUserPosition}
                  onBuyRouteTicket={handleBuyRouteTicket}
                  onNavigate={navigateTo}
                />
              )}
              {screen === 'billetera' && (
                <PassengerWalletScreen
                  balance={balance}
                  transactions={transactions}
                  tripPlanner={tripPlanner}
                  onTopUp={handleTopUp}
                  onNavigate={navigateTo}
                />
              )}
              {screen === 'qr' && (
                <PassengerQrScreen
                  balance={balance}
                  tripPlanner={tripPlanner}
                  selectedTicketRoute={selectedTicketRoute}
                  onClearTicketRoute={() => setSelectedTicketRoute(null)}
                  onPurchaseTicket={handlePurchaseTicket}
                  onNavigate={navigateTo}
                />
              )}
              {screen === 'conductor' && (
                <DriverCockpitScreen
                  balance={balance}
                  extraPax={extraPax}
                  incomingBroadcast={incomingBroadcast}
                  onSimulateBoarding={handleSimulateBoarding}
                  onPanicAlert={handlePanicAlert}
                  onNavigate={navigateTo}
                />
              )}
              {screen === 'operador' && (
                <OperatorDashboardScreen
                  balance={balance}
                  extraPax={extraPax}
                  incidents={incidents}
                  onBroadcast={handleBroadcast}
                  onNavigate={navigateTo}
                />
              )}
            </ScreenErrorBoundary>
          </div>
        </main>

        {/* Ticket QR Modal Window */}
        {qrModalOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Ticket QR de Abordaje"
            onClick={() => setQrModalOpen(false)}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-4xl h-[92dvh] sm:h-auto sm:max-h-[90dvh] rounded-t-[24px] sm:rounded-[24px] overflow-hidden shadow-2xl border border-slate-200 bg-[#F8FAFC] flex flex-col"
            >
              <PassengerQrScreen
                balance={balance}
                tripPlanner={tripPlanner}
                selectedTicketRoute={selectedTicketRoute}
                onClearTicketRoute={() => setSelectedTicketRoute(null)}
                onPurchaseTicket={handlePurchaseTicket}
                onNavigate={(next) => {
                  setQrModalOpen(false);
                  navigateTo(next);
                }}
                isModal
                onClose={() => setQrModalOpen(false)}
              />
            </div>
          </div>
        )}

        {/* Voice Trip Dictation Modal */}
        <VoiceTripModal
          isOpen={voiceModalOpen}
          currentScreen={screen}
          tripPlanner={tripPlanner}
          onNavigate={navigateTo}
          onVoiceConfirmation={handleVoiceConfirmation}
          onClose={() => setVoiceModalOpen(false)}
        />

        {/* Interactive First-Time Onboarding Tooltip Tour */}
        <OnboardingTour
          isOpen={tourOpen && !voiceModalOpen && !qrModalOpen}
          currentScreen={screen}
          onNavigate={navigateTo}
          onTryVoiceDictation={() => {
            stopVoiceConfirmation(setVoicePlaybackStatus);
            unlockVoicePlayback();
            setVoiceModalOpen(true);
          }}
          onComplete={() => setTourOpen(false)}
        />

        {/* Floating Voice Confirmation Status & Replay Card */}
        {voiceSummary && screen === 'rutas' && !voiceModalOpen && !qrModalOpen && (
          <aside
            aria-live="polite"
            aria-label="Confirmación por voz de tu viaje"
            className="fixed top-14 left-2.5 right-20 sm:left-3 sm:right-auto sm:w-[340px] z-[35] bg-white/95 backdrop-blur-md rounded-[14px] shadow-xl border border-teal-200/90 p-2.5 space-y-1.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                    voicePlaybackStatus === 'speaking'
                      ? 'bg-[#0D9488] text-white animate-pulse'
                      : voicePlaybackStatus === 'loading'
                      ? 'bg-teal-50 text-[#0D9488]'
                      : voicePlaybackStatus === 'blocked'
                      ? 'bg-amber-100 text-amber-700'
                      : 'bg-teal-50 text-[#0D9488]'
                  }`}
                >
                  {voicePlaybackStatus === 'loading' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : voicePlaybackStatus === 'blocked' ? (
                    <VolumeX className="w-3.5 h-3.5" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                </span>
                <span className="text-[11px] font-bold text-slate-900 truncate">
                  {voicePlaybackStatus === 'loading'
                    ? 'Generando confirmación de voz...'
                    : voicePlaybackStatus === 'speaking'
                    ? 'Confirmando viaje por voz...'
                    : voicePlaybackStatus === 'blocked'
                    ? 'Toca para escuchar confirmación'
                    : 'Confirmación por voz'}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {voicePlaybackStatus === 'speaking' || voicePlaybackStatus === 'loading' ? (
                  <button
                    type="button"
                    onClick={() => stopVoiceConfirmation(setVoicePlaybackStatus)}
                    className="px-2 py-0.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10.5px] font-semibold cursor-pointer"
                  >
                    Silenciar
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      unlockVoicePlayback();
                      void speakVoiceConfirmation(
                        voiceSummary.spokenText,
                        setVoicePlaybackStatus
                      );
                    }}
                    className="px-2 py-0.5 rounded-full bg-[#0D9488] hover:bg-[#0F766E] text-white text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Play className="w-2.5 h-2.5 fill-current" />
                    <span>{voicePlaybackStatus === 'blocked' ? 'Escuchar' : 'Repetir'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    stopVoiceConfirmation(setVoicePlaybackStatus);
                    setVoiceSummary(null);
                  }}
                  aria-label="Cerrar confirmación por voz"
                  className="w-6 h-6 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 flex items-center justify-center"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="text-[11px] leading-snug text-slate-700 space-y-0.5 pl-8">
              <p className="truncate">
                <strong className="text-emerald-700">Partida:</strong>{' '}
                {voiceSummary.originAddress}
              </p>
              <p className="truncate">
                <strong className="text-[#0D9488]">Destino:</strong>{' '}
                {voiceSummary.destinationAddress}
              </p>
              <p className="text-slate-600 line-clamp-2">{voiceSummary.routesHeadline}</p>
            </div>
          </aside>
        )}

        {/* Cross-Screen Prototype Toast */}
        <div
          role="status"
          className={`fixed left-1/2 bottom-5 -translate-x-1/2 z-[60] bg-[#0F172A] text-[#F8FAFC] px-4 py-2.5 rounded-xl text-[13px] border border-[#334155] shadow-xl max-w-[90vw] transition-all duration-200 ${
            globalToast
              ? 'opacity-100 translate-y-0'
              : 'opacity-0 translate-y-5 pointer-events-none'
          }`}
        >
          {globalToast}
        </div>
      </div>
    </APIProvider>
  );
}
