import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  Lock,
  Mail,
  Phone,
  Scale,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AGB_VERSION, APP_VERSION } from '../types/game';

export type LegalTab = 'impressum' | 'agb' | 'datenschutz';

export interface LegalModalProps {
  open: boolean;
  initialTab?: LegalTab;
  requireAcceptance?: boolean;
  onAcceptAgb?: () => void;
  onClose: () => void;
}

export const LegalModal: React.FC<LegalModalProps> = ({
  open,
  initialTab = 'impressum',
  requireAcceptance = false,
  onAcceptAgb,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<LegalTab>(initialTab);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open || requireAcceptance) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, requireAcceptance, onClose]);

  if (!open) return null;

  const tabs: Array<{ id: LegalTab; label: string; icon: typeof Scale }> = [
    { id: 'impressum', label: 'Impressum', icon: Scale },
    { id: 'agb', label: 'AGB', icon: FileText },
    { id: 'datenschutz', label: 'Datenschutz', icon: Lock },
  ];

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Rechtliche Hinweise, AGB und Datenschutz"
      onClick={requireAcceptance ? undefined : onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-amber-500/35 bg-slate-900/95 shadow-2xl shadow-black/75 backdrop-blur-md"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="flex items-start justify-between gap-3 border-b border-slate-800 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15 text-amber-300">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-amber-300">
                <span>Spielversion v{APP_VERSION}</span>
                <span className="text-slate-600">•</span>
                <span>AGB v{AGB_VERSION}</span>
              </div>
              <h2 className="text-lg font-black text-white sm:text-xl">
                {requireAcceptance
                  ? 'Willkommen – Bitte AGB kurz bestätigen'
                  : 'Rechtliches, AGB & Datenschutz'}
              </h2>
            </div>
          </div>

          {!requireAcceptance && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white"
              aria-label="Schließen"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </header>

        {/* Tabs */}
        <nav className="flex flex-wrap gap-2 border-b border-slate-800 bg-slate-950/45 px-5 py-3 sm:px-6">
          {tabs.map(({ id, label, icon: Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                  isActive
                    ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
                    : 'border-slate-700 bg-slate-800/70 text-slate-300 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-5 py-5 text-sm leading-relaxed text-slate-300 sm:px-6">
          {activeTab === 'impressum' && (
            <div className="space-y-5">
              <section className="rounded-2xl border border-slate-800 bg-slate-950/55 p-4">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                  Angaben gemäß § 5 DDG (Digitale-Dienste-Gesetz)
                </h3>
                <p className="mt-2 text-slate-200">
                  <strong className="font-bold text-white">Christopher Schupp</strong>
                  <br />
                  Suppenstudios
                  <br />
                  Hugo-Herrmann-Str. 77
                  <br />
                  88213 Ravensburg
                  <br />
                  Deutschland
                </p>
              </section>

              <section className="rounded-2xl border border-slate-800 bg-slate-950/55 p-4">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                  Kontakt
                </h3>
                <div className="mt-2 space-y-1.5 text-slate-200">
                  <div className="flex items-center gap-2">
                    <Phone className="h-3.5 w-3.5 text-amber-400" />
                    <span>Telefon: </span>
                    <a
                      href="tel:+4915906701049"
                      className="font-semibold text-amber-200 underline-offset-2 hover:underline"
                    >
                      +49 1590 6701049
                    </a>
                  </div>
                  <div className="flex items-center gap-2">
                    <Mail className="h-3.5 w-3.5 text-amber-400" />
                    <span>E-Mail: </span>
                    <a
                      href="mailto:chef@suppenstudios.work"
                      className="font-semibold text-amber-200 underline-offset-2 hover:underline"
                    >
                      chef@suppenstudios.work
                    </a>
                  </div>
                </div>
              </section>

              <section className="rounded-2xl border border-slate-800 bg-slate-950/55 p-4">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                  Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV
                </h3>
                <p className="mt-2 text-slate-200">
                  Christopher Schupp
                  <br />
                  Hugo-Herrmann-Str. 77
                  <br />
                  88213 Ravensburg
                </p>
              </section>

              <section className="rounded-2xl border border-slate-800 bg-slate-950/55 p-4">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                  Verbraucherstreitbeilegung
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-300">
                  Wir sind nicht bereit oder verpflichtet, an Streitbeilegungsverfahren vor einer
                  Verbraucherschlichtungsstelle teilzunehmen.
                </p>
              </section>

              <section className="rounded-2xl border border-slate-800 bg-slate-950/55 p-4">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                  Haftung für Inhalte und Links
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-300">
                  Als Diensteanbieter sind wir gemäß § 7 Abs. 1 DDG für eigene Inhalte auf diesen
                  Seiten nach den allgemeinen Gesetzen verantwortlich. Nach §§ 8 bis 10 DDG sind wir
                  als Diensteanbieter jedoch nicht verpflichtet, übermittelte oder gespeicherte
                  fremde Informationen zu überwachen oder nach Umständen zu forschen, die auf eine
                  rechtswidrige Tätigkeit hinweisen. Unser Angebot enthält Links zu externen
                  Websites Dritter, auf deren Inhalte wir keinen Einfluss haben. Für die Inhalte der
                  verlinkten Seiten ist stets der jeweilige Anbieter oder Betreiber der Seiten
                  verantwortlich.
                </p>
              </section>
            </div>
          )}

          {activeTab === 'agb' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs font-bold text-amber-200">
                <span>Allgemeine Geschäftsbedingungen (AGB)</span>
                <span>
                  Stand: AGB v{AGB_VERSION} · Spielversion v{APP_VERSION}
                </span>
              </div>

              <section className="space-y-1.5">
                <h3 className="font-extrabold text-white">§ 1 Geltungsbereich &amp; Anbieter</h3>
                <p className="text-xs leading-relaxed text-slate-300">
                  Diese Allgemeinen Geschäftsbedingungen gelten für die Nutzung des Browser-Spiels{' '}
                  <em>Suppe Inc.</em>, bereitgestellt von Christopher Schupp, Suppenstudios,
                  Hugo-Herrmann-Str. 77, 88213 Ravensburg, Deutschland (E-Mail:{' '}
                  <a
                    href="mailto:chef@suppenstudios.work"
                    className="text-amber-300 hover:underline"
                  >
                    chef@suppenstudios.work
                  </a>
                  ).
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-extrabold text-white">§ 2 Spielgegenstand</h3>
                <p className="text-xs leading-relaxed text-slate-300">
                  <em>Suppe Inc.</em> ist ein kostenloses Browser-Strategiespiel rund um den Aufbau
                  und die Verwaltung eines fiktiven Suppen-Konzerns. Sämtliche Inhalte, Marken,
                  Figuren, Ereignisse und Satire-Elemente im Spiel sind frei erfunden. Ein Anspruch
                  auf bestimmte Spielfunktionen oder ununterbrochene Erreichbarkeit besteht nicht.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-extrabold text-white">§ 3 Nutzungsrechte &amp; Spielstände</h3>
                <p className="text-xs leading-relaxed text-slate-300">
                  Nutzer erhalten ein einfaches, nicht übertragbares, widerrufliches Recht zur
                  privaten Nutzung des Spiels im Webbrowser. Spielstände und Einstellungen werden
                  lokal im <code className="rounded bg-slate-800 px-1 py-0.5">localStorage</code>{' '}
                  des jeweiligen Browsers gespeichert. Für den Verlust lokaler Browserdaten (z. B.
                  durch Löschen des Cache) übernehmen wir keine Haftung.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-extrabold text-white">
                  § 4 Weiterentwicklung &amp; Balancing-Änderungen
                </h3>
                <p className="text-xs leading-relaxed text-slate-300">
                  Das Spiel wird laufend weiterentwickelt. Mechaniken, Wirtschaftsdaten, Skill-Trees
                  und Balancing-Werte können mit neuen Versionen angepasst werden. Änderungen an
                  diesen AGB werden durch eine aktualisierte AGB-Version gekennzeichnet und vor der
                  weiteren Nutzung erneut zur Bestätigung angezeigt.
                </p>
              </section>

              <section className="space-y-2 rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4">
                <h3 className="font-extrabold text-amber-200">
                  § 5 Erhebung von Spielverlaufs- &amp; Telemetriedaten
                </h3>
                <p className="text-xs leading-relaxed text-slate-100">
                  Zur Verbesserung von Balancing, Spielfluss und Fehlerstabilität übermittelt{' '}
                  <em>Suppe Inc.</em> pseudonyme Spielverlaufs-, Balancing-, Performance- und{' '}
                  <strong>Popup-Interaktionsdaten</strong> als JSON-Log an unsere Datenbank bei{' '}
                  <strong>Cloudflare D1</strong>.
                </p>
                <ul className="list-disc space-y-1 pl-5 text-xs text-slate-200">
                  <li>
                    <strong>Erfasste Daten:</strong> Spielversion, Schema-Version, zufällige
                    Run-ID, Spieltage, Entscheidungen, Ressourcenverläufe, Gebäudedaten,
                    Popup-Interaktionen sowie Fehler- und Warnflags.
                  </li>
                  <li>
                    <strong>Keine personenbezogenen Spieldaten:</strong> Es werden im Spiel weder
                    Klarnamen noch E-Mail-Adressen oder Zahlungsdaten erhoben.
                  </li>
                  <li>
                    <strong>Widerspruch / Opt-Out:</strong> Die Übermittlung von Telemetriedaten
                    kann jederzeit im Telemetrie- bzw. Spielmenü deaktiviert (Opt-Out) werden.
                  </li>
                </ul>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-extrabold text-white">§ 6 Haftung &amp; Verfügbarkeit</h3>
                <p className="text-xs leading-relaxed text-slate-300">
                  Die Bereitstellung erfolgt unentgeltlich und ohne Gewähr für eine bestimmte
                  Verfügbarkeit. Für Schäden haften wir nach den gesetzlichen Vorschriften bei
                  Vorsatz und grober Fahrlässigkeit sowie bei Verletzung von Leben, Körper oder
                  Gesundheit; im Übrigen ist die Haftung im gesetzlich zulässigen Umfang
                  ausgeschlossen.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-extrabold text-white">
                  § 7 Schlussbestimmungen &amp; deutsches Recht
                </h3>
                <p className="text-xs leading-relaxed text-slate-300">
                  Es gilt das Recht der Bundesrepublik Deutschland unter Ausschluss des
                  UN-Kaufrechts, soweit zwingende Verbraucherschutzvorschriften nicht
                  entgegenstehen. Sollten einzelne Bestimmungen unwirksam sein, bleibt die
                  Wirksamkeit der übrigen Bestimmungen unberührt.
                </p>
              </section>
            </div>
          )}

          {activeTab === 'datenschutz' && (
            <div className="space-y-4">
              <section className="rounded-2xl border border-slate-800 bg-slate-950/55 p-4">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                  1. Verantwortlicher
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-200">
                  Christopher Schupp · Suppenstudios, Hugo-Herrmann-Str. 77, 88213 Ravensburg,
                  Deutschland. E-Mail:{' '}
                  <a
                    href="mailto:chef@suppenstudios.work"
                    className="font-semibold text-amber-300 hover:underline"
                  >
                    chef@suppenstudios.work
                  </a>
                </p>
              </section>

              <section className="rounded-2xl border border-slate-800 bg-slate-950/55 p-4">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                  2. Welche Daten werden verarbeitet?
                </h3>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs leading-relaxed text-slate-300">
                  <li>
                    <strong>Lokale Spielstände:</strong> Spielstände, Einstellungen, abgeschlossene
                    Touren, der AGB-Bestätigungsstand sowie eine eventuelle Opt-Out-Entscheidung
                    werden ausschließlich lokal im{' '}
                    <code className="rounded bg-slate-800 px-1 py-0.5">localStorage</code> deines
                    Browsers abgelegt.
                  </li>
                  <li>
                    <strong>Pseudonyme Telemetrie-JSONs:</strong> Sofern AGB akzeptiert und kein
                    Opt-Out aktiviert ist, werden Spielverlaufs-, Balancing-, Performance- und
                    Popup-Interaktionsdaten (inkl. Spielversion, Schema-Version, zufälliger Run-ID,
                    Spieltagen, Ressourcenverläufen, Gebäudedaten und Warnflags) übermittelt. Keine
                    Klarnamen, E-Mail-Adressen oder Zahlungsdaten.
                  </li>
                </ul>
              </section>

              <section className="rounded-2xl border border-slate-800 bg-slate-950/55 p-4">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                  3. Zweck &amp; Rechtsgrundlage
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  Zweck ist der technische Betrieb des Spiels sowie die Analyse von Balancing,
                  Spielfluss und Fehlern zur Produktverbesserung. Rechtsgrundlagen sind Art. 6 Abs.
                  1 lit. b DSGVO (Bereitstellung des Spiels gemäß Nutzungsbedingungen) sowie Art. 6
                  Abs. 1 lit. f DSGVO (berechtigtes Interesse an Fehleranalyse und
                  Balancing-Optimierung).
                </p>
              </section>

              <section className="rounded-2xl border border-slate-800 bg-slate-950/55 p-4">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                  4. Auftragsverarbeiter &amp; Hosting
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  Das Hosting der Webanwendung und die Speicherung pseudonymer Telemetrie-Logs
                  erfolgen über <strong>Cloudflare</strong> (Cloudflare Pages &amp; Cloudflare D1)
                  als technischer Auftragsverarbeiter.
                </p>
              </section>

              <section className="rounded-2xl border border-slate-800 bg-slate-950/55 p-4">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                  5. Speicherdauer
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  Lokale Spielstände verbleiben in deinem Browser, bis du sie im Spiel oder über die
                  Browsereinstellungen löschst. Pseudonyme Telemetrie-Daten werden nur so lange
                  gespeichert, wie sie für Balancing-, Fehler- und Versionsanalysen erforderlich
                  sind, und anschließend gelöscht oder aggregiert.
                </p>
              </section>

              <section className="rounded-2xl border border-slate-800 bg-slate-950/55 p-4">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                  6. Betroffenenrechte &amp; Kontakt
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  Du hast jederzeit das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung
                  der Verarbeitung sowie Widerspruch (Opt-Out direkt im Telemetrie-/Spielmenü) gemäß
                  DSGVO. Bei Fragen oder Anliegen kontaktiere uns bitte unter{' '}
                  <a
                    href="mailto:chef@suppenstudios.work"
                    className="font-semibold text-amber-300 hover:underline"
                  >
                    chef@suppenstudios.work
                  </a>
                  . Zudem besteht ein Beschwerderecht bei einer Datenschutzaufsichtsbehörde.
                </p>
              </section>
            </div>
          )}
        </div>

        {/* Footer */}
        <footer className="flex flex-col gap-3 border-t border-slate-800 bg-slate-950/65 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          {requireAcceptance ? (
            <>
              <p className="text-xs leading-snug text-slate-300">
                Mit Klick auf „AGB akzeptieren &amp; spielen“ bestätigst du die AGB (v{AGB_VERSION})
                inkl. § 5 Telemetrie-Hinweis. Opt-Out bleibt jederzeit im Spielmenü möglich.
              </p>
              <button
                type="button"
                onClick={() => onAcceptAgb?.()}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-extrabold text-slate-950 shadow-lg shadow-amber-500/25 transition hover:bg-amber-400"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>AGB akzeptieren &amp; spielen</span>
              </button>
            </>
          ) : (
            <div className="flex w-full items-center justify-between gap-3">
              <span className="text-[11px] font-semibold text-slate-500">
                Suppenstudios · Suppe Inc. v{APP_VERSION} · AGB v{AGB_VERSION}
              </span>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-700 bg-slate-800/80 px-4 py-1.5 text-xs font-bold text-slate-200 transition hover:bg-slate-700"
              >
                Schließen
              </button>
            </div>
          )}
        </footer>
      </div>
    </div>
  );
};
