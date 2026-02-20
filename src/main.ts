// OTD Deep Analyzer — Multi-Agent Analysis
// 4 Specialists → Moderator Discussion → Optimist/Realist Synthesis → Action Plan
//
// All code in single file because the OSF sandbox bundler only loads the entry file.

// ─── Types ────────────────────────────────────────────────────────────────────

interface SpecialistReport {
  domain: string;
  zahlenDatenFakten: string;
  kritischeFindings: Array<{
    finding: string;
    evidence: string;
    severity: 'hoch' | 'mittel' | 'niedrig';
    affectedMachines: string[];
  }>;
  empfehlungen: Array<{
    maßnahme: string;
    priorität: 'sofort' | 'heute' | 'diese_woche';
    maschine?: string;
    erwarteteWirkung: string;
  }>;
  crossDomainHinweise: string[];
}

interface ModeratorReview {
  summary: string;
  gaps: string[];
  contradictions: string[];
  followUpQuestions: Array<{
    targetSpecialist: string;
    question: string;
    context: string;
  }>;
  preliminaryInsights: string[];
  readyForSynthesis: boolean;
}

interface FactoryData {
  oee: string;
  capacityOverview: string;
  otdStats: string;
  ordersAtRisk: string;
  customerOtd: string;
  va05Summary: string;
  capacityLoad: string;
  capacitySummary: string;
  downtimeReport: string;
  lowStock: string;
  baugruppenShortages: string;
  blockedOrders: string;
  pendingPurchases: string;
  md04: string;
  cpkOverview: string;
  qualityNotifications: string;
  spcAlarms: string;
  scrapHistory: string;
}

interface Ctx {
  mcp: { call(name: string, args?: Record<string, any>): any; listTools(): any[] };
  llm: { chat(prompt: string): string };
  storage: { get(key: string): any; set(key: string, value: any): void; delete(key: string): void };
  log(message: string): void;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function safeMcpCall(ctx: Ctx, toolName: string, args?: Record<string, any>): string {
  try {
    const result = ctx.mcp.call(toolName, args || {});
    if (typeof result === 'string') return result;
    return JSON.stringify(result);
  } catch (e: any) {
    ctx.log(`[WARN] MCP call ${toolName} failed: ${e.message || e}`);
    return `(Fehler bei ${toolName}: ${e.message || 'unbekannt'})`;
  }
}

function cleanLlmJson(raw: string): string {
  // Strip markdown code fences
  let cleaned = raw.trim();
  if (cleaned.startsWith('```json')) cleaned = cleaned.slice(7);
  else if (cleaned.startsWith('```')) cleaned = cleaned.slice(3);
  if (cleaned.endsWith('```')) cleaned = cleaned.slice(0, -3);
  return cleaned.trim();
}

function parseLlmJson<T>(raw: string, fallbackDomain?: string): T {
  const cleaned = cleanLlmJson(raw);
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // Return a minimal valid object if JSON parsing fails
    return {
      domain: fallbackDomain || 'unknown',
      zahlenDatenFakten: cleaned.slice(0, 500),
      kritischeFindings: [],
      empfehlungen: [],
      crossDomainHinweise: [],
    } as any;
  }
}

function truncate(s: string, max: number): string {
  return s.length > max ? s.slice(0, max) + '...(truncated)' : s;
}

// ─── Phase 1: Data Gathering ─────────────────────────────────────────────────

function gatherAllData(ctx: Ctx): FactoryData {
  ctx.log('[Phase 1] Maschinen-Daten abrufen...');
  const oee = safeMcpCall(ctx, 'factory_get_latest_oee');
  const capacityOverview = safeMcpCall(ctx, 'factory_get_capacity_overview');

  ctx.log('[Phase 1] Auftrags-Daten abrufen...');
  const otdStats = safeMcpCall(ctx, 'factory_get_otd_statistics');
  const ordersAtRisk = safeMcpCall(ctx, 'factory_get_orders_at_risk');
  const customerOtd = safeMcpCall(ctx, 'factory_get_customer_otd');
  const va05Summary = safeMcpCall(ctx, 'factory_get_va05_summary');

  ctx.log('[Phase 1] Kapazitaets-Daten abrufen...');
  const capacityLoad = safeMcpCall(ctx, 'factory_get_capacity_load');
  const capacitySummary = safeMcpCall(ctx, 'factory_get_capacity_summary');
  const downtimeReport = safeMcpCall(ctx, 'factory_get_downtime_report');

  ctx.log('[Phase 1] Material-Daten abrufen...');
  const lowStock = safeMcpCall(ctx, 'factory_get_low_stock_items');
  const baugruppenShortages = safeMcpCall(ctx, 'factory_get_baugruppen_shortages');
  const blockedOrders = safeMcpCall(ctx, 'factory_get_blocked_orders_count');
  const pendingPurchases = safeMcpCall(ctx, 'factory_get_pending_purchases');
  const md04 = safeMcpCall(ctx, 'factory_get_md04');

  ctx.log('[Phase 1] Qualitaets-Daten abrufen...');
  const cpkOverview = safeMcpCall(ctx, 'factory_get_cpk_overview');
  const qualityNotifications = safeMcpCall(ctx, 'factory_get_quality_notifications');
  const spcAlarms = safeMcpCall(ctx, 'factory_get_spc_alarms');
  const scrapHistory = safeMcpCall(ctx, 'factory_get_scrap_history');

  ctx.log('[Phase 1] Datensammlung abgeschlossen (18 MCP-Calls)');

  return {
    oee, capacityOverview, otdStats, ordersAtRisk, customerOtd, va05Summary,
    capacityLoad, capacitySummary, downtimeReport,
    lowStock, baugruppenShortages, blockedOrders, pendingPurchases, md04,
    cpkOverview, qualityNotifications, spcAlarms, scrapHistory,
  };
}

// ─── Phase 2: Specialists ────────────────────────────────────────────────────

const SPECIALIST_PROMPTS: Record<string, { domain: string; label: string; buildPrompt: (data: FactoryData) => string }> = {
  auftrags: {
    domain: 'delivery',
    label: 'Auftrags-Analyst',
    buildPrompt: (data) => `Du bist ein Auftrags-Analyst in einer Fabriksteuerung. Analysiere die aktuellen Lieferzeitrisiken.

DATEN:
- OTD-Statistik: ${truncate(data.otdStats, 3000)}
- Gefaehrdete Auftraege: ${truncate(data.ordersAtRisk, 3000)}
- Kunden-OTD: ${truncate(data.customerOtd, 2000)}
- VA05-Summary: ${truncate(data.va05Summary, 2000)}
- OEE (Kontext): ${truncate(data.oee, 1000)}

Fuer jeden gefaehrdeten Termin bewerte:
1. Ob der Kunde benachrichtigt werden muss
2. Ob der Auftrag priorisiert werden muss
3. Ob Zusatzschichten noetig sind

Antworte AUSSCHLIESSLICH im folgenden JSON-Format (kein anderer Text):
{
  "domain": "delivery",
  "zahlenDatenFakten": "Konkrete Zahlen: aktuelle OTD-Rate, Anzahl gefaehrdeter Auftraege, kritischste Termine",
  "kritischeFindings": [
    {
      "finding": "Beschreibung des Problems",
      "evidence": "Datenbasis/Beweis mit konkreten Zahlen",
      "severity": "hoch",
      "affectedMachines": ["betroffene Auftrags-/Maschinen-IDs"]
    }
  ],
  "empfehlungen": [
    {
      "maßnahme": "Konkrete Aktion",
      "priorität": "sofort",
      "erwarteteWirkung": "OTD-Verbesserung um X%"
    }
  ],
  "crossDomainHinweise": ["Hinweise fuer andere Spezialisten (Kapazitaet, Material, Qualitaet)"]
}`,
  },

  kapazitaets: {
    domain: 'capacity',
    label: 'Kapazitaets-Analyst',
    buildPrompt: (data) => `Du bist ein Kapazitaets-Analyst in einer Fabriksteuerung. Analysiere Kapazitaetsengpaesse und deren Auswirkung auf die Liefertreue.

DATEN:
- OEE aller Maschinen: ${truncate(data.oee, 3000)}
- Kapazitaetsuebersicht: ${truncate(data.capacityOverview, 2000)}
- Kapazitaetsauslastung: ${truncate(data.capacityLoad, 2000)}
- Kapazitaets-Summary: ${truncate(data.capacitySummary, 2000)}
- Stillstandsbericht: ${truncate(data.downtimeReport, 2000)}

Fuer jede Engpassmaschine bewerte:
1. Ob Last auf andere Maschinen verteilt werden kann
2. Ob Auftraege gesplittet werden koennen
3. Ob Zusatzschichten noetig sind

Antworte AUSSCHLIESSLICH im folgenden JSON-Format (kein anderer Text):
{
  "domain": "capacity",
  "zahlenDatenFakten": "OEE-Werte pro Maschine, Auslastung %, kritische Maschinen >90%",
  "kritischeFindings": [
    {
      "finding": "Beschreibung (z.B. Auslastung >90%)",
      "evidence": "Maschinendaten mit konkreten Werten",
      "severity": "hoch",
      "affectedMachines": ["Maschinen-IDs"]
    }
  ],
  "empfehlungen": [
    {
      "maßnahme": "Konkrete Aktion",
      "priorität": "sofort",
      "maschine": "Zielmaschine",
      "erwarteteWirkung": "Auslastung auf X% reduzieren"
    }
  ],
  "crossDomainHinweise": ["Auswirkungen auf Auftraege, Material, Qualitaet"]
}`,
  },

  material: {
    domain: 'material',
    label: 'Material-Analyst',
    buildPrompt: (data) => `Du bist ein Material-Management-Agent in einer Fabriksteuerung. Analysiere Materialengpaesse und deren Auswirkung auf die Produktion.

DATEN:
- Niedrigbestaende: ${truncate(data.lowStock, 3000)}
- Baugruppen-Engpaesse: ${truncate(data.baugruppenShortages, 2000)}
- Blockierte Auftraege: ${truncate(data.blockedOrders, 1000)}
- Offene Bestellungen: ${truncate(data.pendingPurchases, 2000)}
- MRP/MD04: ${truncate(data.md04, 2000)}

Fuer jeden Materialengpass bewerte:
1. Ob eine Bestellung aufgegeben werden muss
2. Welche Menge bestellt werden soll
3. Ob bereits eine Bestellung unterwegs ist
4. Welche Auftraege blockiert werden

Antworte AUSSCHLIESSLICH im folgenden JSON-Format (kein anderer Text):
{
  "domain": "material",
  "zahlenDatenFakten": "Lagerbestaende, kritische Materialien, Lieferzeiten, blockierte Auftraege",
  "kritischeFindings": [
    {
      "finding": "Niedrigbestand/Engpass",
      "evidence": "Lager: X Stk, Mindestbestand: Y Stk",
      "severity": "hoch",
      "affectedMachines": ["betroffene Auftrags-/Material-IDs"]
    }
  ],
  "empfehlungen": [
    {
      "maßnahme": "Bestellung aufgeben / Expresslieferung",
      "priorität": "sofort",
      "erwarteteWirkung": "Material verfuegbar in X Tagen"
    }
  ],
  "crossDomainHinweise": ["Auswirkung auf Auftraege und Kapazitaet"]
}`,
  },

  qualitaets: {
    domain: 'quality',
    label: 'Qualitaets-Analyst',
    buildPrompt: (data) => `Du bist ein Qualitaets-Analyst in einer Fabriksteuerung. Analysiere Qualitaetsprobleme und deren Auswirkung auf OTD und Ausschuss.

DATEN:
- CPK-Uebersicht: ${truncate(data.cpkOverview, 3000)}
- Qualitaetsmeldungen: ${truncate(data.qualityNotifications, 2000)}
- SPC-Alarme: ${truncate(data.spcAlarms, 2000)}
- Ausschuss-Historie: ${truncate(data.scrapHistory, 2000)}
- OEE (Kontext): ${truncate(data.oee, 1000)}

Fuer jedes Qualitaetsproblem bewerte:
1. Ob der Prozess kapabel ist (CPK >= 1.33)
2. Ob ein Trend erkannt wird
3. Ob Kalibrierungen faellig sind
4. Ob Nacharbeit/Ausschuss die OTD gefaehrdet

Antworte AUSSCHLIESSLICH im folgenden JSON-Format (kein anderer Text):
{
  "domain": "quality",
  "zahlenDatenFakten": "CPK-Werte, Ausschussraten, SPC-Alarme, betroffene Stationen",
  "kritischeFindings": [
    {
      "finding": "CPK < 1.33 / SPC-Alarm",
      "evidence": "Prozessdaten mit konkreten Werten",
      "severity": "hoch",
      "affectedMachines": ["Stationen/Maschinen-IDs"]
    }
  ],
  "empfehlungen": [
    {
      "maßnahme": "Kalibrierung / Prozessanpassung",
      "priorität": "sofort",
      "erwarteteWirkung": "Ausschussrate reduzieren auf <2%"
    }
  ],
  "crossDomainHinweise": ["Auswirkung auf Kapazitaet und Liefertreue"]
}`,
  },
};

function runAllSpecialists(ctx: Ctx, data: FactoryData): Record<string, SpecialistReport> {
  const reports: Record<string, SpecialistReport> = {};

  for (const [key, spec] of Object.entries(SPECIALIST_PROMPTS)) {
    ctx.log(`[Phase 2] ${spec.label} analysiert...`);
    const prompt = spec.buildPrompt(data);
    const raw = ctx.llm.chat(prompt);
    reports[key] = parseLlmJson<SpecialistReport>(raw, spec.domain);
    ctx.log(`[Phase 2] ${spec.label}: ${reports[key].kritischeFindings.length} Findings, ${reports[key].empfehlungen.length} Empfehlungen`);
  }

  return reports;
}

// ─── Phase 3: Moderator Discussion ──────────────────────────────────────────

function buildModeratorPrompt(reports: Record<string, SpecialistReport>, round: number): string {
  const reportsText = Object.entries(reports)
    .map(([key, r]) => `### ${key.toUpperCase()} (${r.domain})
Zahlen/Daten: ${r.zahlenDatenFakten}
Kritische Findings: ${JSON.stringify(r.kritischeFindings, null, 1)}
Empfehlungen: ${JSON.stringify(r.empfehlungen, null, 1)}
Cross-Domain: ${r.crossDomainHinweise.join('; ')}`)
    .join('\n\n');

  return `Du bist der Moderator-Agent im OTD-Deep-Analyze System (Runde ${round}/2).

Deine Aufgabe: Lese alle 4 Spezialisten-Reports und entscheide, ob genuegend Information fuer eine Synthese vorhanden ist.

REPORTS:
${reportsText}

Pruefe:
1. LUECKEN: Fehlen wichtige Daten oder Analysen?
2. WIDERSPRUECHE: Widersprechen sich die Reports?
3. FOLLOW-UP: Sind gezielte Deep-Dives noetig?
4. CROSS-DOMAIN: Werden Zusammenhaenge zwischen Domaenen erkannt?

${round === 2 ? 'WICHTIG: Dies ist Runde 2/2. Setze readyForSynthesis=true, auch wenn noch Luecken bestehen.' : ''}

Antworte AUSSCHLIESSLICH im folgenden JSON-Format:
{
  "summary": "Zusammenfassung aller Reports in 3-5 Saetzen",
  "gaps": ["Spezifische Luecken"],
  "contradictions": ["Widersprueche zwischen Reports"],
  "followUpQuestions": [
    {
      "targetSpecialist": "auftrags|kapazitaets|material|qualitaets",
      "question": "Konkrete Frage",
      "context": "Warum diese Frage wichtig ist"
    }
  ],
  "preliminaryInsights": ["Uebergreifende Erkenntnisse"],
  "readyForSynthesis": true
}`;
}

function runFollowUp(ctx: Ctx, data: FactoryData, question: { targetSpecialist: string; question: string; context: string }): string {
  const spec = SPECIALIST_PROMPTS[question.targetSpecialist];
  if (!spec) return '(Spezialist nicht gefunden)';

  // Gather additional deep-dive data if relevant
  let extraData = '';
  if (question.targetSpecialist === 'kapazitaets') {
    ctx.log(`[Phase 3] Deep-Dive: Maschinendetails abrufen...`);
    const reliability = safeMcpCall(ctx, 'factory_get_machine_reliability');
    extraData = `\nZusaetzliche Daten (Maschinenreliabilitaet): ${truncate(reliability, 2000)}`;
  }

  const prompt = `Du bist der ${spec.label}. Der Moderator hat eine Follow-Up-Frage:

FRAGE: ${question.question}
KONTEXT: ${question.context}
${extraData}

Antworte praezise und mit konkreten Zahlen. Halte dich kurz (max 300 Worte).`;

  return ctx.llm.chat(prompt);
}

function runDiscussion(ctx: Ctx, data: FactoryData, reports: Record<string, SpecialistReport>): { finalReports: Record<string, SpecialistReport>; moderatorReview: ModeratorReview; followUpAnswers: string[] } {
  // Round 1: Moderator reviews
  ctx.log('[Phase 3] Moderator prueft Spezialisten-Reports (Runde 1)...');
  const modPrompt1 = buildModeratorPrompt(reports, 1);
  const modRaw1 = ctx.llm.chat(modPrompt1);
  let review = parseLlmJson<ModeratorReview>(modRaw1);

  ctx.log(`[Phase 3] Moderator: ${review.gaps.length} Luecken, ${review.contradictions.length} Widersprueche, ${review.followUpQuestions.length} Follow-Ups`);

  const followUpAnswers: string[] = [];

  if (!review.readyForSynthesis && review.followUpQuestions.length > 0) {
    ctx.log('[Phase 3] Follow-Up-Runde gestartet...');

    // Process follow-ups (max 4 to keep within time budget)
    const questions = review.followUpQuestions.slice(0, 4);
    for (const q of questions) {
      ctx.log(`[Phase 3] Follow-Up an ${q.targetSpecialist}: ${q.question.slice(0, 80)}...`);
      const answer = runFollowUp(ctx, data, q);
      followUpAnswers.push(`[${q.targetSpecialist}] ${q.question}\n→ ${answer}`);
    }

    // Round 2: Moderator re-reviews with follow-up answers
    ctx.log('[Phase 3] Moderator prueft mit Follow-Up-Antworten (Runde 2)...');
    const enrichedPrompt = buildModeratorPrompt(reports, 2) +
      `\n\nFOLLOW-UP ANTWORTEN:\n${followUpAnswers.join('\n\n')}`;
    const modRaw2 = ctx.llm.chat(enrichedPrompt);
    review = parseLlmJson<ModeratorReview>(modRaw2);
    review.readyForSynthesis = true; // Force after round 2
  }

  ctx.log('[Phase 3] Diskussion abgeschlossen → ready for synthesis');
  return { finalReports: reports, moderatorReview: review, followUpAnswers };
}

// ─── Phase 4: Synthesis ──────────────────────────────────────────────────────

function buildDataContext(reports: Record<string, SpecialistReport>, review: ModeratorReview, followUpAnswers: string[]): string {
  const reportsText = Object.entries(reports)
    .map(([key, r]) => `[${key}] ${r.zahlenDatenFakten}\nFindings: ${r.kritischeFindings.map(f => `${f.severity}: ${f.finding}`).join('; ')}\nEmpfehlungen: ${r.empfehlungen.map(e => `${e.priorität}: ${e.maßnahme}`).join('; ')}`)
    .join('\n\n');

  const modText = `Moderator-Insights: ${review.preliminaryInsights.join('; ')}
Identifizierte Luecken: ${review.gaps.join('; ') || 'keine'}
Widersprueche: ${review.contradictions.join('; ') || 'keine'}`;

  const fuText = followUpAnswers.length > 0
    ? `\nFollow-Up Ergebnisse:\n${followUpAnswers.join('\n')}`
    : '';

  return `${reportsText}\n\n${modText}${fuText}`;
}

function runSynthesis(ctx: Ctx, reports: Record<string, SpecialistReport>, review: ModeratorReview, followUpAnswers: string[]): string {
  const dataContext = buildDataContext(reports, review, followUpAnswers);

  // Step 1: Optimist Perspective
  ctx.log('[Phase 4] Optimist-Perspektive...');
  const optimistPrompt = `Du bist der Optimist im OTD-Deep-Analyze System.

Analysiere die folgenden Fabrikdaten und identifiziere positive Trends, Quick-Wins und Chancen.

DATEN:
${dataContext}

Fokus auf:
1. Was laeuft gut? Positive Trends und Staerken
2. Quick-Wins: Was kann SOFORT verbessert werden mit minimalem Aufwand?
3. Best Practices: Welche erfolgreichen Patterns koennten uebertragen werden?
4. Chancen: Wo liegen die groessten Optimierungspotenziale?

Antworte AUSSCHLIESSLICH im folgenden JSON-Format:
{
  "perspective": "optimist",
  "positiveFindings": [
    { "area": "delivery|capacity|material|quality", "finding": "...", "evidence": "...", "potential": "..." }
  ],
  "quickWins": [
    { "action": "...", "expectedImpact": "...", "effort": "gering|mittel" }
  ],
  "opportunities": ["..."],
  "recommendedActions": [
    { "action": "...", "priority": "sofort|heute|diese_woche", "expectedROI": "..." }
  ]
}`;

  const optimistRaw = ctx.llm.chat(optimistPrompt);
  const optimistView = cleanLlmJson(optimistRaw);
  ctx.log('[Phase 4] Optimist-Perspektive abgeschlossen');

  // Step 2: Realist Perspective
  ctx.log('[Phase 4] Realist-Perspektive...');
  const realistPrompt = `Du bist der Realist im OTD-Deep-Analyze System.

Analysiere die folgenden Fabrikdaten und identifiziere Risiken, versteckte Probleme und Worst-Case-Szenarien.

DATEN:
${dataContext}

Fokus auf:
1. Risiken: Was koennte schiefgehen? Was wird unterschaetzt?
2. Versteckte Probleme: Was wird nicht auf den ersten Blick sichtbar?
3. Worst-Case: Was passiert, wenn nichts unternommen wird?
4. Kritische Blocker: Welche Faktoren koennten alle Verbesserungen zunichtemachen?

Antworte AUSSCHLIESSLICH im folgenden JSON-Format:
{
  "perspective": "realist",
  "risks": [
    { "area": "delivery|capacity|material|quality", "risk": "...", "likelihood": "hoch|mittel|niedrig", "impact": "...", "mitigation": "..." }
  ],
  "hiddenProblems": [
    { "problem": "...", "rootCause": "...", "affectedAreas": ["..."] }
  ],
  "worstCaseScenario": "Beschreibung was passiert wenn nichts getan wird",
  "criticalBlockers": ["..."]
}`;

  const realistRaw = ctx.llm.chat(realistPrompt);
  const realistView = cleanLlmJson(realistRaw);
  ctx.log('[Phase 4] Realist-Perspektive abgeschlossen');

  // Step 3: Final Action Plan (Synthesis)
  ctx.log('[Phase 4] Finaler Aktionsplan wird erstellt...');
  const synthPrompt = `Du bist der Synthesizer im OTD-Deep-Analyze System.

Erstelle aus ALLEN Informationen einen priorisierten, ausbalancierten Aktionsplan.

SPECIALIST-REPORTS + MODERATOR:
${dataContext}

OPTIMIST-PERSPEKTIVE:
${optimistView}

REALIST-PERSPEKTIVE:
${realistView}

Erstelle einen Aktionsplan, der:
- Optimist-Chancen nutzt UND Realist-Risiken adressiert
- Konkrete, umsetzbare Massnahmen enthaelt
- Nach Dringlichkeit priorisiert ist
- Fuer jeden Punkt den erwarteten Impact quantifiziert

Antworte AUSSCHLIESSLICH im folgenden JSON-Format:
{
  "executiveSummary": "3-4 Saetze Top-Level-Summary der Fabriksituation",
  "keyMetrics": {
    "currentOTD": "X%",
    "targetOTD": "95%",
    "improvementPotential": "X Prozentpunkte",
    "criticityLevel": "kritisch|hoch|mittel"
  },
  "actionPlan": {
    "sofort": [
      {
        "action": "Konkrete Massnahme",
        "affectedArea": "delivery|capacity|material|quality",
        "expectedImpact": "OTD +X%, Kosten -Y",
        "owner": "Fachbereich/Rolle",
        "successCriteria": "Wie messen wir Erfolg?"
      }
    ],
    "heute": [],
    "dieseWoche": [],
    "naechsteWoche": []
  },
  "riskMitigation": [
    { "risk": "Identifiziertes Risiko", "mitigation": "Gegenmassnahme", "priority": "hoch|mittel" }
  ],
  "expectedOutcome": "Nach Umsetzung aller Massnahmen: OTD +X% in Y Wochen"
}`;

  const synthRaw = ctx.llm.chat(synthPrompt);
  ctx.log('[Phase 4] Aktionsplan erstellt');

  // Format the final output as readable text
  const actionPlan = parseLlmJson<any>(synthRaw);
  return formatActionPlan(actionPlan, optimistView, realistView);
}

function formatActionPlan(plan: any, optimist: string, realist: string): string {
  const lines: string[] = [];

  lines.push('# OTD Deep Analysis — Ergebnis');
  lines.push('');

  // Executive Summary
  if (plan.executiveSummary) {
    lines.push('## Executive Summary');
    lines.push(plan.executiveSummary);
    lines.push('');
  }

  // Key Metrics
  if (plan.keyMetrics) {
    const km = plan.keyMetrics;
    lines.push('## Key Metrics');
    lines.push(`- Aktuelle OTD: ${km.currentOTD || 'n/a'}`);
    lines.push(`- Ziel-OTD: ${km.targetOTD || '95%'}`);
    lines.push(`- Verbesserungspotenzial: ${km.improvementPotential || 'n/a'}`);
    lines.push(`- Kritikalitaet: ${km.criticityLevel || 'n/a'}`);
    lines.push('');
  }

  // Action Plan
  if (plan.actionPlan) {
    lines.push('## Aktionsplan');

    const timeframes = [
      { key: 'sofort', label: 'SOFORT (naechste 2h)' },
      { key: 'heute', label: 'HEUTE' },
      { key: 'dieseWoche', label: 'DIESE WOCHE' },
      { key: 'naechsteWoche', label: 'NAECHSTE WOCHE' },
    ];

    for (const tf of timeframes) {
      const actions = plan.actionPlan[tf.key];
      if (actions && actions.length > 0) {
        lines.push(`\n### ${tf.label}`);
        for (const a of actions) {
          lines.push(`- **${a.action}** (${a.affectedArea || ''})`);
          if (a.expectedImpact) lines.push(`  Impact: ${a.expectedImpact}`);
          if (a.owner) lines.push(`  Owner: ${a.owner}`);
          if (a.successCriteria) lines.push(`  Erfolg: ${a.successCriteria}`);
        }
      }
    }
    lines.push('');
  }

  // Risk Mitigation
  if (plan.riskMitigation && plan.riskMitigation.length > 0) {
    lines.push('## Risiko-Mitigation');
    for (const r of plan.riskMitigation) {
      lines.push(`- **${r.risk}**: ${r.mitigation} (${r.priority || ''})`);
    }
    lines.push('');
  }

  // Expected Outcome
  if (plan.expectedOutcome) {
    lines.push('## Erwartetes Ergebnis');
    lines.push(plan.expectedOutcome);
  }

  return lines.join('\n');
}

// ─── Entry Point ─────────────────────────────────────────────────────────────

export default function main(ctx: Ctx) {
  ctx.log('========================================');
  ctx.log('  OTD Deep Analyze gestartet');
  ctx.log('  4 Spezialisten + Moderator + Synthese');
  ctx.log('========================================');

  // Phase 1: Data Gathering
  const data = gatherAllData(ctx);

  // Phase 2: Specialists
  const reports = runAllSpecialists(ctx, data);

  // Phase 3: Discussion
  const { finalReports, moderatorReview, followUpAnswers } = runDiscussion(ctx, data, reports);

  // Phase 4: Synthesis
  const result = runSynthesis(ctx, finalReports, moderatorReview, followUpAnswers);

  ctx.log('========================================');
  ctx.log('  OTD Deep Analyze abgeschlossen');
  ctx.log('========================================');

  return result;
}
