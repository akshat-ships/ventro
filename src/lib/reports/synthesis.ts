import { z } from 'zod';
import type { PersonalizedReportContent, ReportSectionContent, ReportStatement, ReportSource, ReportRequest } from './schema';

type FetchLike = typeof fetch;
type ProviderResult = { executiveSummary: string; sections: ReportSectionContent[] };

const statementSchema = z.object({
  text: z.string().trim().min(12).max(1800),
  sourceIds: z.array(z.string().trim().min(1)).max(4),
});

const sectionSchema = z.object({
  key: z.string().trim().min(1),
  title: z.string().trim().min(3).max(140),
  summary: statementSchema,
  findings: z.array(statementSchema).min(1).max(8),
});

const providerResultSchema = z.object({
  executiveSummary: z.string().trim().min(40).max(3000),
  sections: z.array(sectionSchema).min(1).max(12),
});

const verificationResultSchema = providerResultSchema.extend({
  verdict: z.enum(['pass', 'corrected']),
  issues: z.array(z.string().trim().min(1).max(300)).max(12),
});

const FORBIDDEN_PROSE = [
  /\[\s*\d+(?:\s*,\s*\d+)+\s*\]/,
  /\bsourceIndexes\b/i,
  /\bclaim[_ ]ids?\b/i,
  /\bSample=\d+/i,
  /\b\d+\s+cos\b/i,
  /\bindep=/i,
  /\bSource:\s*(?:N\/?A|—)\b/i,
];

function parseJson(text: string): unknown {
  const cleaned = text.replace(/^```json\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    throw new Error('REPORT_MODEL_INVALID_JSON');
  }
}

function unwrapProviderResult(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const record = value as Record<string, unknown>;
  for (const key of ['report', 'result', 'final']) {
    if (record[key] && typeof record[key] === 'object') return record[key];
  }
  if (!record.executiveSummary && typeof record.executive_summary === 'string') {
    return { ...record, executiveSummary: record.executive_summary };
  }
  return value;
}

function chatText(payload: Record<string, unknown>): string {
  const choices = Array.isArray(payload.choices) ? payload.choices : [];
  const first = choices[0] as { message?: { content?: unknown } } | undefined;
  return typeof first?.message?.content === 'string' ? first.message.content : '';
}

function evidencePacket(content: PersonalizedReportContent, request: ReportRequest) {
  return {
    assignment: {
      audience: request.audience || 'General research reader',
      purpose: request.purpose || 'Understand the current AI capital market',
      targetPages: request.requestedPages,
      periodStart: content.periodStart,
      periodEnd: content.periodEnd,
      geographies: request.geographies,
      topics: request.topics,
    },
    allowedSources: content.sources.map(source => ({ id: source.id, label: source.label, type: source.sourceType })),
    evidenceDraft: {
      executiveSummary: content.executiveSummary,
      sections: content.sections,
      caveats: content.caveats,
    },
  };
}

function validateProviderResult(result: ProviderResult, baseline: PersonalizedReportContent): ProviderResult {
  const allowedSources = new Set(baseline.sources.map(source => source.id));
  const baselineSections = new Map(baseline.sections.map(section => [section.key, section]));
  const seen = new Set<string>();
  const sections = result.sections.map(section => {
    const original = baselineSections.get(section.key);
    if (!original || seen.has(section.key)) throw new Error(`REPORT_MODEL_INVALID_SECTION:${section.key}`);
    seen.add(section.key);
    const sectionRequiresEvidence = [original.summary, ...original.findings].some(statement => statement.sourceIds.length > 0);
    const cleanStatement = (statement: ReportStatement): ReportStatement => {
      if (FORBIDDEN_PROSE.some(pattern => pattern.test(statement.text))) throw new Error('REPORT_MODEL_EXPOSED_INTERNAL_REFERENCES');
      const sourceIds = [...new Set(statement.sourceIds)];
      if (sourceIds.some(sourceId => !allowedSources.has(sourceId))) throw new Error('REPORT_MODEL_UNKNOWN_SOURCE');
      if (sectionRequiresEvidence && sourceIds.length === 0) throw new Error('REPORT_MODEL_DROPPED_EVIDENCE');
      return { text: statement.text.trim(), sourceIds };
    };
    return {
      key: section.key,
      title: section.title.trim(),
      summary: cleanStatement(section.summary),
      findings: section.findings.map(cleanStatement),
    };
  });
  if (sections.length !== baseline.sections.length || seen.size !== baseline.sections.length) {
    throw new Error('REPORT_MODEL_DROPPED_SECTION');
  }
  if (FORBIDDEN_PROSE.some(pattern => pattern.test(result.executiveSummary))) throw new Error('REPORT_MODEL_EXPOSED_INTERNAL_REFERENCES');
  return { executiveSummary: result.executiveSummary.trim(), sections };
}

function reportJsonSchema(includeVerification: boolean): Record<string, unknown> {
  const statement = {
    type: 'object', additionalProperties: false, required: ['text', 'sourceIds'],
    properties: {
      text: { type: 'string' },
      sourceIds: { type: 'array', maxItems: 4, items: { type: 'string' } },
    },
  };
  const properties: Record<string, unknown> = {
    executiveSummary: { type: 'string' },
    sections: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['key', 'title', 'summary', 'findings'],
        properties: {
          key: { type: 'string' }, title: { type: 'string' }, summary: statement,
          findings: { type: 'array', minItems: 1, maxItems: 8, items: statement },
        },
      },
    },
  };
  const required = ['executiveSummary', 'sections'];
  if (includeVerification) {
    properties.verdict = { type: 'string', enum: ['pass', 'corrected'] };
    properties.issues = { type: 'array', maxItems: 12, items: { type: 'string' } };
    required.push('verdict', 'issues');
  }
  return { type: 'object', additionalProperties: false, required, properties };
}

const EDITOR_INSTRUCTIONS = [
  'You are a senior investment analyst writing a final evidence-backed market intelligence brief for a sophisticated reader.',
  'Write in a direct, professional tone. Lead with conclusions, not process. Explain what the evidence means for the reader\'s specific context.',
  'For each investor, explicitly compare stated thesis with observed portfolio behavior when both exist. Example: "Sequoia\'s observed AI activity leans toward applications ahead of foundation models," followed by the supporting counts.',
  'Keep stated thesis and observed behavior clearly separate. Portfolio inference is not an investor quote.',
  'Every sourceIds value must come from allowedSources. Cite only sources that support that specific statement; use no more than four.',
  'Never print source IDs, numeric citation lists, database field names, raw JSON, claim IDs, or phrases such as "Sample=40 cos".',
  'Preserve every section key exactly once.',
  'Return exactly this JSON shape: {"executiveSummary":"reader-facing answer","sections":[{"key":"unchanged key","title":"reader-facing heading","summary":{"text":"conclusion","sourceIds":["allowed ID"]},"findings":[{"text":"specific supported finding","sourceIds":["allowed ID"]}]}]}.',
].join(' ');

function deepseekEndpoint(): string {
  return `${(process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1').replace(/\/$/, '')}/chat/completions`;
}

async function callDeepseek(
  content: PersonalizedReportContent,
  request: ReportRequest,
  fetchImpl: FetchLike,
  mode: 'draft' | 'verify',
  draft?: ProviderResult,
): Promise<{ result: ProviderResult; model: string; issues: string[] }> {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) throw new Error('DEEPSEEK_NOT_CONFIGURED');
  const model = process.env.DEEPSEEK_REPORT_MODEL || 'deepseek-chat';
  const verify = mode === 'verify';
  const instructions = verify
    ? `${EDITOR_INSTRUCTIONS} Act as the final evidence verifier. Correct unsupported, vague, repetitive, or misleading prose. Ensure each concrete claim is supported by its attached allowed source IDs. Return verdict, issues, and the complete corrected report as JSON.`
    : EDITOR_INSTRUCTIONS;
  const input = verify ? { ...evidencePacket(content, request), analystDraft: draft } : evidencePacket(content, request);
  const reasoningEffort = process.env.DEEPSEEK_REASONING_EFFORT || 'low';
  const response = await fetchImpl(deepseekEndpoint(), {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    signal: AbortSignal.timeout(70_000),
    body: JSON.stringify({
      model,
      temperature: 0.2,
      top_p: 0.9,
      max_tokens: Math.min(16000, 3500 + request.requestedPages * 800),
      reasoning_effort: reasoningEffort,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: instructions },
        { role: 'user', content: JSON.stringify(input) },
      ],
    }),
  });
  if (!response.ok) throw new Error(`DEEPSEEK_RESPONSE_${response.status}`);
  const text = chatText(await response.json() as Record<string, unknown>);
  if (!text) throw new Error('DEEPSEEK_EMPTY_RESPONSE');
  const raw = parseJson(text);
  const parsed = verify ? verificationResultSchema.parse(unwrapProviderResult(raw)) : providerResultSchema.parse(unwrapProviderResult(raw));
  const issues = verify ? (raw as { issues?: string[] }).issues ?? [] : [];
  return {
    result: validateProviderResult(parsed, content),
    model,
    issues,
  };
}

export function assertReportQuality(content: PersonalizedReportContent): void {
  const allowed = new Set(content.sources.map(source => source.id));
  const prose = [content.executiveSummary, ...content.sections.flatMap(section => [section.summary.text, ...section.findings.map(item => item.text)])];
  if (prose.some(text => FORBIDDEN_PROSE.some(pattern => pattern.test(text)))) throw new Error('REPORT_QUALITY_INTERNAL_REFERENCE');
  for (const section of content.sections) {
    for (const statement of [section.summary, ...section.findings]) {
      if (statement.sourceIds.some(sourceId => !allowed.has(sourceId))) throw new Error('REPORT_QUALITY_UNKNOWN_SOURCE');
    }
  }
}

export async function synthesizeAndVerifyReport(
  baseline: PersonalizedReportContent,
  request: ReportRequest,
  fetchImpl: FetchLike = fetch,
): Promise<{ content: PersonalizedReportContent; provider: string; model: string }> {
  let draft: ProviderResult = { executiveSummary: baseline.executiveSummary, sections: baseline.sections };
  let draftProvider = 'deterministic';
  let draftModel = 'evidence-analyst-v2';
  let issues: string[] = [];

  try {
    const deepseek = await callDeepseek(baseline, request, fetchImpl, 'draft');
    draft = deepseek.result;
    draftProvider = 'deepseek';
    draftModel = deepseek.model;
  } catch (deepseekError) {
    console.warn('[reports] DeepSeek analyst unavailable', deepseekError instanceof Error ? deepseekError.message : deepseekError);
    issues.push('AI analyst was unavailable; the deterministic evidence analysis was retained.');
  }

  let final = draft;
  let verifier = 'deterministic-contracts';
  let provider = draftProvider;
  let model = draftModel;
  try {
    const checked = await callDeepseek(baseline, request, fetchImpl, 'verify', draft);
    final = checked.result;
    issues = checked.issues;
    verifier = `deepseek:${checked.model}`;
    provider = `${draftProvider}+deepseek_verified`;
    model = `${draftModel} -> ${checked.model}`;
  } catch (verificationError) {
    console.warn('[reports] DeepSeek verification unavailable; applying deterministic contracts', verificationError instanceof Error ? verificationError.message : verificationError);
    issues.push('DeepSeek verification was unavailable; deterministic evidence and citation checks were applied.');
    final = { executiveSummary: baseline.executiveSummary, sections: baseline.sections };
    provider = draftProvider === 'deterministic' ? 'deterministic' : `${draftProvider}+deterministic_fallback`;
    model = draftProvider === 'deterministic' ? draftModel : `${draftModel} -> evidence-contracts-v2`;
  }

  const usedSourceIds = new Set(final.sections.flatMap(section => [section.summary, ...section.findings]).flatMap(statement => statement.sourceIds));
  const content: PersonalizedReportContent = {
    ...baseline,
    executiveSummary: final.executiveSummary,
    sections: final.sections,
    sources: baseline.sources.filter(source => usedSourceIds.has(source.id)),
    verification: {
      status: verifier.startsWith('deepseek:') ? 'verified' : 'deterministic',
      verifier,
      issues,
    },
  };
  assertReportQuality(content);
  return { content, provider, model };
}

export function evidenceLabels(sourceIds: string[], sources: ReportSource[]): ReportSource[] {
  const wanted = new Set(sourceIds);
  return sources.filter(source => wanted.has(source.id));
}
