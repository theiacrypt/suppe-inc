import { AUDIT_TEMPLATE_MAP, FACILITY_TIER_LABELS, NODE_MAP, REGION_MAP } from '../data';
import type { AuditFinding, AuditOrigin, GameState } from '../types/game';

export interface RenderedAuditFinding {
  id: string;
  department: AuditFinding['department'];
  departmentLabel: string;
  origin: AuditOrigin;
  originLabel: string;
  severity: AuditFinding['severity'];
  severityLabel: string;
  headline: string;
  body: string;
  sourceNodeName: string | null;
  regionNames: string[];
}

const DEPARTMENT_LABELS: Record<AuditFinding['department'], string> = {
  buchhaltung: 'Hauptbuchhaltung',
  logistik: 'Zentrallogistik',
  kueche: 'Qualitätslabor',
  rechtsabteilung: 'Rechtsabteilung',
  verwaltung: 'Vorstandsstab',
};

const ORIGIN_LABELS: Record<AuditOrigin, string> = {
  internal_node: 'Aktives Upgrade',
  external_environment: 'Umwelt & Saison',
  operational_network: 'Standort-Netzwerk',
};

const SEVERITY_LABELS: Record<AuditFinding['severity'], string> = {
  hinweis: 'Hinweis',
  warnung: 'Warnung',
  kritisch: 'Dringlich',
};

function interpolateTemplate(
  tpl: string,
  vars: Record<string, string>
): string {
  return tpl.replace(/\{([a-zA-Z0-9_]+)\}/g, (_match, key: string) => {
    return vars[key] ?? '—';
  });
}

/**
 * UI-layer formatter: turns a 100% prose-free `AuditFinding` into human-readable
 * German corporate dossier text using declarative JSON `AuditProseTemplate` patterns.
 */
export function formatAuditFindingForUi(finding: AuditFinding): RenderedAuditFinding {
  const tpl = AUDIT_TEMPLATE_MAP[finding.templateId];
  const origin: AuditOrigin = finding.origin ?? tpl?.defaultOrigin ?? 'operational_network';
  const sourceNodeName = finding.sourceNodeId
    ? NODE_MAP[finding.sourceNodeId]?.name ?? finding.sourceNodeId
    : null;
  const regionNames = (finding.sourceRegionIds ?? [])
    .map((id) => REGION_MAP[id]?.name ?? id)
    .filter(Boolean);

  const vars: Record<string, string> = {
    nodeName: sourceNodeName ?? 'Aktives Upgrade',
    regionNames: regionNames.length > 0 ? regionNames.join(', ') : 'mehreren Ländermärkten',
  };

  for (const [k, v] of Object.entries(finding.metrics)) {
    vars[k] = Number.isInteger(v)
      ? v.toLocaleString('de-DE')
      : v.toLocaleString('de-DE', { maximumFractionDigits: 1 });
  }

  const headline = tpl
    ? interpolateTemplate(tpl.headlineTemplate, vars)
    : finding.templateId;
  const body = tpl
    ? interpolateTemplate(tpl.bodyTemplate, vars)
    : '';

  return {
    id: finding.id,
    department: finding.department,
    departmentLabel: DEPARTMENT_LABELS[finding.department],
    origin,
    originLabel: ORIGIN_LABELS[origin],
    severity: finding.severity,
    severityLabel: SEVERITY_LABELS[finding.severity],
    headline,
    body,
    sourceNodeName,
    regionNames,
  };
}

/**
 * Replaces any lingering internal facility IDs (e.g. `fac_113`) inside player-facing
 * ticker headlines or press archive items with readable German facility labels.
 */
export function formatHeadlineForPlayer(text: string, state: GameState): string {
  if (!text || !/\bfac_\d+\b/.test(text)) return text;
  const byId = new Map(state.placedFacilities.map((f) => [f.id, f]));
  return text.replace(/\bfac_\d+\b/g, (id) => {
    const fac = byId.get(id);
    if (!fac) return 'einer Filiale';
    const customName = state.facilityNames?.[id]?.trim();
    if (customName) return customName;
    const tierLabel = FACILITY_TIER_LABELS[fac.tierKey] ?? 'Filiale';
    const regionName = REGION_MAP[fac.regionId]?.name ?? fac.regionId;
    return `${tierLabel} in ${regionName}`;
  });
}
