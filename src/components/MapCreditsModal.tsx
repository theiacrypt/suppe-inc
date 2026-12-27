import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  ExternalLink,
  HardDrive,
  Info,
  Layers,
  Loader2,
  Map as MapIcon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { soundEngine } from '../engine/sound';

export interface MapCreditsModalProps {
  open: boolean;
  onClose: () => void;
}

type SourceType = 'real' | 'derived' | 'fallback';

interface MapManifestLayer {
  file: string;
  format: string;
  width?: number;
  height?: number;
  byteSize: number;
  sourceType: SourceType;
  datasetName: string;
  license: string;
  attribution: string;
  url: string;
  notes: string;
}

interface MapManifest {
  version: string;
  generatedAt: string;
  projection: string;
  textureWidth: number;
  textureHeight: number;
  totalBytes: number;
  layers: MapManifestLayer[];
}

const MONTH_NAMES_DE = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
];

const LAYER_LABELS: Record<string, string> = {
  'countries-110m.json': 'Ländergrenzen (Übersicht 1:110m)',
  'countries-50m.json': 'Ländergrenzen (Detail 1:50m)',
  'land-50m.json': 'Landmassen-Umrisse (1:50m)',
  'terrain_mask.bin': 'Gelände- & Biom-Maske',
  'region_mask.bin': 'Spielregionen-Maske (28 Regionen)',
  'population.bin': 'Bevölkerungsdichte',
  'wealth.bin': 'Wohlstand & Kaufkraft (BIP/Kopf)',
  'competition_base.bin': 'Konkurrenzdichte (Basis)',
  'authorities_base.bin': 'Behörden & Governance (WGI)',
  'underworld_base.bin': 'Unterwelt- & Schmuggelrisiko',
  'guru_resonance.bin': 'Burnout- & Wellness-Resonanz',
  'cities_lod.json': 'Weltstädte-Verzeichnis (LOD)',
  'transport_hubs.json': 'Verkehrsknoten (Häfen & Flughäfen)',
};

const SOURCE_META: Record<
  SourceType,
  {
    label: string;
    shortLabel: string;
    desc: string;
    badgeClass: string;
    pillActiveClass: string;
    pillIdleClass: string;
    dotClass: string;
  }
> = {
  real: {
    label: 'Echte Daten',
    shortLabel: 'real',
    desc: 'Direkt aus offenen Geodaten- oder Statistikquellen gerastert bzw. übernommen.',
    badgeClass: 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200',
    pillActiveClass: 'border-emerald-400/70 bg-emerald-500/20 text-emerald-100',
    pillIdleClass: 'border-slate-700/90 bg-slate-900/80 text-slate-300 hover:border-emerald-500/45',
    dotClass: 'bg-emerald-400',
  },
  derived: {
    label: 'Abgeleitet',
    shortLabel: 'derived',
    desc: 'Deterministisch aus echten Basisdaten und kuratierten Spielgewichten berechnet.',
    badgeClass: 'border-amber-500/45 bg-amber-500/15 text-amber-200',
    pillActiveClass: 'border-amber-400/70 bg-amber-500/20 text-amber-100',
    pillIdleClass: 'border-slate-700/90 bg-slate-900/80 text-slate-300 hover:border-amber-500/45',
    dotClass: 'bg-amber-400',
  },
  fallback: {
    label: 'Deterministischer Fallback',
    shortLabel: 'fallback',
    desc: 'Physikalisches Ersatzmodell mangels frei verfügbarer Einzeldatei-Klimatologie.',
    badgeClass: 'border-sky-500/45 bg-sky-500/15 text-sky-200',
    pillActiveClass: 'border-sky-400/70 bg-sky-500/20 text-sky-100',
    pillIdleClass: 'border-slate-700/90 bg-slate-900/80 text-slate-300 hover:border-sky-500/45',
    dotClass: 'bg-sky-400',
  },
};

// Module-level cache so repeated opens never re-fetch /map/manifest.json
let cachedManifest: MapManifest | null = null;

function getLayerLabel(file: string): string {
  const known = LAYER_LABELS[file];
  if (known) return known;
  const tempMatch = /^temp_(\d{2})\.bin$/.exec(file);
  if (tempMatch) {
    const idx = parseInt(tempMatch[1], 10) - 1;
    const month = MONTH_NAMES_DE[idx];
    if (month) return `Temperatur-Klimatologie (${month})`;
  }
  return file;
}

function formatBytes(bytes: number, forceMb = false): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '–';
  if (forceMb || bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`;
  }
  return `${Math.round(bytes)} B`;
}

function formatProjection(projection: string): string {
  if (!projection) return 'Unbekannt';
  return projection.charAt(0).toUpperCase() + projection.slice(1);
}

function formatLicenseLabel(license: string): string {
  return license
    .replace(/^CC-BY-4\.0$/i, 'CC BY 4.0')
    .replace(/^CC0-1\.0$/i, 'CC0 1.0');
}

function getLicenseBadgeClass(license: string): string {
  const upper = license.toUpperCase();
  if (upper.includes('PUBLIC DOMAIN') || upper.includes('CC0')) {
    return 'border-slate-600/80 bg-slate-800/90 text-slate-200';
  }
  if (upper.includes('CC-BY') || upper.includes('CC BY')) {
    return 'border-amber-500/45 bg-amber-500/12 text-amber-200';
  }
  return 'border-slate-600 bg-slate-800 text-slate-300';
}

function isSafeExternalUrl(url: string): boolean {
  return typeof url === 'string' && /^https?:\/\//i.test(url.trim());
}

function formatGeneratedDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export const MapCreditsModal: React.FC<MapCreditsModalProps> = ({ open, onClose }) => {
  const [manifest, setManifest] = useState<MapManifest | null>(cachedManifest);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sourceFilter, setSourceFilter] = useState<'all' | SourceType>('all');

  const fetchManifest = useCallback(async (force = false) => {
    if (!force && cachedManifest) {
      setManifest(cachedManifest);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/map/manifest.json', {
        cache: force ? 'no-cache' : 'default',
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = (await response.json()) as MapManifest;
      if (!data || !Array.isArray(data.layers)) {
        throw new Error('Ungültiges Manifest-Format');
      }
      cachedManifest = data;
      setManifest(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unbekannter Fehler';
      setError(`Datenquellen-Manifest konnte nicht geladen werden (${msg}).`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setSourceFilter('all');
    if (cachedManifest) {
      setManifest(cachedManifest);
      setError(null);
      setLoading(false);
      return;
    }
    void fetchManifest(false);
  }, [open, fetchManifest]);

  const counts = useMemo(() => {
    const layers = manifest?.layers ?? [];
    return {
      total: layers.length,
      real: layers.filter((l) => l.sourceType === 'real').length,
      derived: layers.filter((l) => l.sourceType === 'derived').length,
      fallback: layers.filter((l) => l.sourceType === 'fallback').length,
    };
  }, [manifest]);

  const filteredLayers = useMemo(() => {
    const layers = manifest?.layers ?? [];
    if (sourceFilter === 'all') return layers;
    return layers.filter((layer) => layer.sourceType === sourceFilter);
  }, [manifest, sourceFilter]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-6"
      onClick={() => {
        soundEngine.playClick();
        onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="map-credits-title"
    >
      <div
        className="flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-800 bg-slate-950/90 px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/15 text-amber-300">
              <MapIcon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="map-credits-title"
                className="truncate text-lg font-bold text-slate-100"
              >
                Karten- & Datenquellen
              </h2>
              <p className="truncate text-xs text-slate-400">
                Offene Geodaten, Lizenznachweise und transparente Kennzeichnung aller Kartenlayer
                {manifest?.version ? ` · Manifest v${manifest.version}` : ''}
                {manifest?.generatedAt ? ` · Stand ${formatGeneratedDate(manifest.generatedAt)}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onClose();
            }}
            aria-label="Karten- und Datenquellen schließen"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-amber-500/50 hover:text-amber-200"
          >
            <X className="h-4 w-4" />
            <span className="hidden sm:inline">Schließen</span>
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          {loading && !manifest && (
            <div className="flex flex-col items-center justify-center gap-3 py-16 text-slate-300">
              <Loader2 className="h-7 w-7 animate-spin text-amber-400" />
              <div className="text-sm font-medium">Lade Karten-Manifest …</div>
            </div>
          )}

          {error && !manifest && (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-rose-500/40 bg-rose-950/20 px-5 py-12 text-center">
              <AlertCircle className="h-7 w-7 text-rose-400" />
              <div className="max-w-md text-sm text-rose-100">{error}</div>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  void fetchManifest(true);
                }}
                className="inline-flex items-center gap-2 rounded-lg border border-amber-500/50 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500 hover:text-slate-950"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Erneut versuchen
              </button>
            </div>
          )}

          {manifest && (
            <div className="space-y-4">
              {/* Self-hosted privacy notice */}
              <div className="flex items-start gap-3 rounded-xl border border-emerald-500/35 bg-emerald-950/20 px-4 py-3 text-xs text-emerald-100">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <div className="leading-relaxed">
                  <strong className="font-bold text-emerald-200">
                    100 % selbst gehostet unter <code className="font-mono">/map/</code>
                  </strong>{' '}
                  – keine externen Laufzeit-APIs, kein Tracking, keine Cookies.
                </div>
              </div>

              {/* Summary header stats */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    <MapIcon className="h-3.5 w-3.5 text-amber-400" />
                    Projektion
                  </div>
                  <div className="mt-1 font-mono text-sm font-bold text-slate-100 sm:text-base">
                    {formatProjection(manifest.projection)}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    <Database className="h-3.5 w-3.5 text-amber-400" />
                    Raster
                  </div>
                  <div className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-100 sm:text-base">
                    {manifest.textureWidth} × {manifest.textureHeight}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    <Layers className="h-3.5 w-3.5 text-amber-400" />
                    Anzahl Layer
                  </div>
                  <div className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-100 sm:text-base">
                    {counts.total}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    <HardDrive className="h-3.5 w-3.5 text-amber-400" />
                    Gesamtgröße
                  </div>
                  <div className="mt-1 font-mono text-sm font-bold tabular-nums text-amber-200 sm:text-base">
                    {formatBytes(manifest.totalBytes, true)}
                  </div>
                </div>
              </div>

              {/* Source-type summary filter pills */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setSourceFilter('all');
                  }}
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    sourceFilter === 'all'
                      ? 'border-amber-400/70 bg-amber-500/20 text-amber-100'
                      : 'border-slate-700/90 bg-slate-900/80 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <span>Alle Layer</span>
                  <span className="rounded-full bg-slate-950/70 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-slate-200">
                    {counts.total}
                  </span>
                </button>

                {(['real', 'derived', 'fallback'] as SourceType[]).map((type) => {
                  const meta = SOURCE_META[type];
                  const active = sourceFilter === type;
                  const count = counts[type];
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        setSourceFilter(type);
                      }}
                      title={meta.desc}
                      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                        active ? meta.pillActiveClass : meta.pillIdleClass
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
                      <span>
                        {meta.label}{' '}
                        <span className="font-mono text-[10px] opacity-80">
                          ({meta.shortLabel})
                        </span>
                      </span>
                      <span className="rounded-full bg-slate-950/70 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-slate-100">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Honest fallback notice */}
              {counts.fallback > 0 && (sourceFilter === 'all' || sourceFilter === 'fallback') && (
                <div className="flex items-start gap-2.5 rounded-xl border border-sky-500/35 bg-sky-950/20 px-4 py-3 text-xs text-sky-100">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
                  <p className="leading-relaxed">
                    <strong className="font-semibold text-sky-200">
                      Transparenter Hinweis zu Fallback-Layern ({counts.fallback}):
                    </strong>{' '}
                    Die zwölf monatlichen Temperatur-Raster (<code className="font-mono">temp_01.bin</code>–
                    <code className="font-mono">temp_12.bin</code>) stammen nicht aus WorldClim 2.1,
                    sondern aus einem deterministischen physikalischen Ersatzmodell (Breitengrad,
                    Kontinentalität, Meeresströmungen, Gebirgshöhe und saisonale Verzögerung), da
                    die globale Einzeldatei-Klimatologie der NASA POWER API nicht verfügbar war.
                  </p>
                </div>
              )}

              {/* Scrollable layer list */}
              <div className="space-y-2.5">
                {filteredLayers.map((layer) => {
                  const srcMeta = SOURCE_META[layer.sourceType] ?? SOURCE_META.derived;
                  const dims =
                    typeof layer.width === 'number' && typeof layer.height === 'number'
                      ? `${layer.width}×${layer.height}`
                      : null;
                  const safeUrl = isSafeExternalUrl(layer.url) ? layer.url : null;

                  return (
                    <article
                      key={layer.file}
                      className={`rounded-xl border p-4 transition ${
                        layer.sourceType === 'fallback'
                          ? 'border-sky-500/30 bg-slate-950/75 hover:border-sky-500/50'
                          : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2.5">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-bold text-slate-100">
                              {getLayerLabel(layer.file)}
                            </h3>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${srcMeta.badgeClass}`}
                            >
                              {layer.sourceType === 'real' ? (
                                <CheckCircle2 className="h-3 w-3 shrink-0" />
                              ) : layer.sourceType === 'derived' ? (
                                <Sparkles className="h-3 w-3 shrink-0" />
                              ) : (
                                <Info className="h-3 w-3 shrink-0" />
                              )}
                              {srcMeta.label} ({srcMeta.shortLabel})
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${getLicenseBadgeClass(
                                layer.license
                              )}`}
                            >
                              {formatLicenseLabel(layer.license)}
                            </span>
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] text-slate-400">
                            <span className="text-amber-300/90">{layer.file}</span>
                            <span>
                              {layer.format.toUpperCase()}
                              {dims ? ` · ${dims}` : ''}
                            </span>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <span className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-slate-200">
                            {formatBytes(layer.byteSize)}
                          </span>
                          {safeUrl && (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/12 px-2.5 py-1 text-xs font-semibold text-amber-200 transition hover:bg-amber-500 hover:text-slate-950"
                            >
                              <span>Quelle</span>
                              <ExternalLink className="h-3 w-3 shrink-0" />
                            </a>
                          )}
                        </div>
                      </div>

                      <div className="mt-3 grid gap-2 border-t border-slate-800/80 pt-3 text-xs sm:grid-cols-2">
                        <div>
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            Datensatz
                          </div>
                          <div className="mt-0.5 text-slate-200">{layer.datasetName}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            Attribution
                          </div>
                          <div className="mt-0.5 text-slate-300">{layer.attribution}</div>
                        </div>
                      </div>

                      {layer.notes && (
                        <div
                          className={`mt-2.5 rounded-lg border px-3 py-2 text-[11px] leading-relaxed ${
                            layer.sourceType === 'fallback'
                              ? 'border-sky-500/25 bg-sky-950/20 text-sky-100/90'
                              : 'border-slate-800/80 bg-slate-900/60 text-slate-400'
                          }`}
                        >
                          {layer.notes}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-slate-800 bg-slate-950/90 px-5 py-3 text-[11px] text-slate-400">
          <span className="truncate">
            Quelle: <code className="font-mono text-slate-300">/map/manifest.json</code> · Alle
            Daten lokal im Build enthalten.
          </span>
          <span className="shrink-0 font-mono text-amber-300/85">Suppe Inc. v4.0</span>
        </div>
      </div>
    </div>
  );
};
