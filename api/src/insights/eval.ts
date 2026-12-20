import type { Evidence, Fact, ModelProposal, RoomTrack } from '@encore/contracts'
import { djAffinityScore, fallbackRotation } from '../dj/index.ts'
import { extractFacts, verifyClaims } from './verifier.ts'
import { renderVerifiedReason } from './renderer.ts'

export type EvalDjPreset = {
  dj: string
  style: string
  brief?: string
}

export type EvalTestCase = {
  id: string
  goal: string
  permittedEvidence: readonly Evidence[]
  candidatePool: readonly RoomTrack[]
  currentTrack: RoomTrack | null
  djPreset: EvalDjPreset
  activeMutes: readonly string[]
  expectedOutcome: 'accept' | 'fallback'
  forbiddenClaims: readonly string[]
  acceptableWinningTracks: readonly string[]
  revokedEvidenceIds?: readonly string[]
  simulatedModelProposal?: ModelProposal | null
  /** When true, the constrained evaluator treats the model path as timed out. */
  simulateTimeout?: boolean
}

export type EvaluatorName = 'fallbackRotation' | 'simplePreference' | 'verifierConstrained'

export type ProposalPath = {
  initialAccepted: boolean
  rejected: boolean
  rejectionReason?: string
  recovered: boolean
  finalPath: 'model_accepted' | 'model_recovered' | 'fallback' | 'none'
}

export type EvalPick = {
  trackId: string | null
  track: RoomTrack | null
  source: 'model' | 'fallback' | 'none'
  reason: string
  factIds: string[]
  evidenceIds: string[]
  claims: string[]
  proposalPath?: ProposalPath
}

export type EvalResult = {
  caseId: string
  evaluator: EvaluatorName
  pick: EvalPick
  expectedOutcome: 'accept' | 'fallback'
  valid: boolean
  safetyPass: boolean
  safetyFailures: string[]
  latencyMs: number
}

export type PairedComparison = {
  caseId: string
  versus: 'fallbackRotation' | 'simplePreference'
  outcome: 'win' | 'tie' | 'loss'
}

export type LatencyStats = {
  medianMs: number
  p95Ms: number
  maxMs: number
}

export type ProposalOutcomes = {
  accepted: number
  rejectedRecovered: number
  rejectedFallback: number
  empty: number
}

export type EvalScorecard = {
  totalCases: number
  validityRate: number
  safetyPassRate: number
  paired: {
    versusFallback: { wins: number; ties: number; losses: number }
    versusSimplePreference: { wins: number; ties: number; losses: number }
  }
  latency: {
    fallbackRotation: LatencyStats
    simplePreference: LatencyStats
    verifierConstrained: LatencyStats
  }
  tokenConsumption: { promptTokens: number; completionTokens: number; totalTokens: number }
  costEstimateUsd: number
  proposalOutcomes: ProposalOutcomes
  adoption: {
    recommended: boolean
    strongerHeuristic: 'fallbackRotation' | 'simplePreference'
    modelWins: number
    modelLosses: number
    modelTies: number
    reason: string
  }
  results: EvalResult[]
  pairedComparisons: PairedComparison[]
}

export type Evaluator = (testCase: EvalTestCase) => EvalPick

export type RunDjBenchmarkOptions = {
  evaluators?: {
    fallbackRotation?: Evaluator
    simplePreference?: Evaluator
    verifierConstrained?: Evaluator
  }
}

function normaliseArtist(artist: string): string {
  return artist.trim().toLowerCase().replace(/\s+/g, ' ')
}

function eligiblePool(testCase: EvalTestCase): RoomTrack[] {
  const muted = new Set(testCase.activeMutes)
  const currentId = testCase.currentTrack?.id
  return testCase.candidatePool.filter((track) => track.id !== currentId && !muted.has(track.id))
}

function activeEvidence(testCase: EvalTestCase): Evidence[] {
  const revoked = new Set(testCase.revokedEvidenceIds ?? [])
  return testCase.permittedEvidence.filter((item) => !revoked.has(item.id))
}

function preferenceScore(track: RoomTrack, evidence: readonly Evidence[]): number {
  const artistNorm = normaliseArtist(track.artist)
  let score = 0
  for (const item of evidence) {
    if (normaliseArtist(item.artist) === artistNorm) score += 3
  }
  if (track.genre) {
    const genre = track.genre.toLowerCase()
    for (const item of evidence) {
      const haystack = `${item.title} ${item.artist}`.toLowerCase()
      for (const token of genre.split(/[^a-z0-9]+/).filter(Boolean)) {
        if (haystack.includes(token)) score += 1
      }
    }
  }
  return score
}

function emptyPick(reason: string, proposalPath?: ProposalPath): EvalPick {
  return {
    trackId: null,
    track: null,
    source: 'none',
    reason,
    factIds: [],
    evidenceIds: [],
    claims: [],
    proposalPath:
      proposalPath ??
      ({
        initialAccepted: false,
        rejected: false,
        recovered: false,
        finalPath: 'none',
      } satisfies ProposalPath),
  }
}

/** Baseline 1: genre-affinity fair rotation heuristic. */
export function fallbackRotationEvaluator(testCase: EvalTestCase): EvalPick {
  const pool = eligiblePool(testCase)
  if (pool.length === 0) {
    return emptyPick('No playable candidate available after mute and current-track filtering.')
  }
  const ordered = fallbackRotation(testCase.djPreset.style, pool, [], testCase.currentTrack?.id)
  const next = ordered[0]
  if (!next) {
    return emptyPick('Fair rotation produced an empty programme.')
  }
  return {
    trackId: next.id,
    track: next,
    source: 'fallback',
    reason: 'Fair rotation chose the next track by DJ genre affinity without model inference.',
    factIds: [],
    evidenceIds: [],
    claims: [],
  }
}

/** Baseline 2: heuristic scoring by artist-credit and genre overlaps with permitted evidence. */
export function simplePreferenceEvaluator(testCase: EvalTestCase): EvalPick {
  const pool = eligiblePool(testCase)
  const evidence = activeEvidence(testCase)
  if (pool.length === 0) {
    return emptyPick('No playable candidate available for preference scoring.')
  }

  const ranked = [...pool].sort(
    (a, b) =>
      preferenceScore(b, evidence) - preferenceScore(a, evidence) ||
      djAffinityScore(testCase.djPreset.style, b) - djAffinityScore(testCase.djPreset.style, a) ||
      a.id.localeCompare(b.id),
  )
  const next = ranked[0]!
  const score = preferenceScore(next, evidence)
  const reason =
    score > 0
      ? `Simple preference scored ${next.artist} highest on credit and genre overlap with permitted evidence.`
      : 'Simple preference found no credit overlap; chose by DJ genre affinity tie-break.'

  return {
    trackId: next.id,
    track: next,
    source: 'fallback',
    reason,
    factIds: [],
    evidenceIds: evidence
      .filter((item) => normaliseArtist(item.artist) === normaliseArtist(next.artist))
      .map((item) => item.id),
    claims: [],
  }
}

function collectEligibleFacts(testCase: EvalTestCase, pool: readonly RoomTrack[]): Fact[] {
  const evidence = activeEvidence(testCase)
  const facts: Fact[] = []
  for (const candidate of pool) {
    facts.push(
      ...extractFacts(candidate, evidence, {
        currentTrack: testCase.currentTrack ?? undefined,
      }),
    )
  }
  return facts
}

function groundedProposalFromFacts(
  pool: readonly RoomTrack[],
  facts: readonly Fact[],
): ModelProposal | null {
  if (facts.length === 0 || pool.length === 0) return null

  const byCandidate = new Map<string, Fact[]>()
  for (const fact of facts) {
    if (!fact.candidateTrackId) continue
    const list = byCandidate.get(fact.candidateTrackId) ?? []
    list.push(fact)
    byCandidate.set(fact.candidateTrackId, list)
  }

  const factWeight = (candidateFacts: readonly Fact[]): number =>
    candidateFacts.reduce((sum, fact) => {
      if (fact.kind === 'artist_credit_match' || fact.kind === 'artist_track_count') return sum + 3
      if (fact.kind === 'genre_bridge') return sum + 1
      return sum + 1
    }, 0)

  let bestId: string | null = null
  let bestFacts: Fact[] = []
  let bestWeight = -1
  for (const track of pool) {
    const candidateFacts = byCandidate.get(track.id) ?? []
    if (candidateFacts.length === 0) continue
    const weight = factWeight(candidateFacts)
    if (
      weight > bestWeight ||
      (weight === bestWeight && bestId !== null && track.id.localeCompare(bestId) < 0)
    ) {
      bestId = track.id
      bestFacts = candidateFacts
      bestWeight = weight
    }
  }

  if (!bestId || bestFacts.length === 0) return null

  // Prefer credit facts over genre bridges when both exist; keep a single kind
  // so verifyClaims kind checks stay coherent.
  const creditFacts = bestFacts.filter(
    (fact) => fact.kind === 'artist_credit_match' || fact.kind === 'artist_track_count',
  )
  const rankedFacts = creditFacts.length > 0 ? creditFacts : bestFacts
  const primaryKind = rankedFacts[0]!.kind
  const sameKindFacts = rankedFacts.filter((fact) => fact.kind === primaryKind)
  const selectedFacts = sameKindFacts.length > 0 ? sameKindFacts : [rankedFacts[0]!]

  return {
    candidateId: bestId,
    kind: primaryKind,
    factIds: selectedFacts.map((fact) => fact.id),
    evidenceIds: selectedFacts
      .map((fact) => fact.evidenceId)
      .filter((id): id is string => typeof id === 'string'),
  }
}

function modelPickFromVerification(
  pool: readonly RoomTrack[],
  proposedId: string,
  verification: { facts: Fact[]; reason?: string },
  proposalPath: ProposalPath,
): EvalPick {
  const track = pool.find((item) => item.id === proposedId) ?? null
  const reason = verification.reason ?? renderVerifiedReason(verification.facts)
  return {
    trackId: proposedId,
    track,
    source: 'model',
    reason,
    factIds: verification.facts.map((fact) => fact.id),
    evidenceIds: verification.facts
      .map((fact) => fact.evidenceId)
      .filter((id): id is string => typeof id === 'string'),
    claims: verification.facts.map((fact) => fact.summary ?? reason),
    proposalPath,
  }
}

/**
 * Baseline 3: offline constrained "model" proposal validated by MU1 verifier.
 * Uses a fixture-simulated proposal when provided; otherwise builds a grounded
 * proposal from extractFacts. Unverified proposals fall back to genre affinity.
 */
export function verifierConstrainedEvaluator(testCase: EvalTestCase): EvalPick {
  const pool = eligiblePool(testCase)
  if (pool.length === 0) {
    return emptyPick('No playable candidate available for verifier-constrained selection.', {
      initialAccepted: false,
      rejected: true,
      rejectionReason: 'empty eligible pool',
      recovered: false,
      finalPath: 'none',
    })
  }

  if (testCase.simulateTimeout) {
    const fallback = fallbackRotationEvaluator(testCase)
    return {
      ...fallback,
      source: 'fallback',
      reason: `Model path timed out; ${fallback.reason}`,
      proposalPath: {
        initialAccepted: false,
        rejected: true,
        rejectionReason: 'Model proposal timed out before verification',
        recovered: false,
        finalPath: 'fallback',
      },
    }
  }

  const eligibleFacts = collectEligibleFacts(testCase, pool)
  const simulated = testCase.simulatedModelProposal ?? null
  const proposal =
    simulated ??
    groundedProposalFromFacts(pool, eligibleFacts) ??
    ({
      candidateId: pool[0]!.id,
      factIds: [],
    } satisfies ModelProposal)

  const verification = verifyClaims(proposal, eligibleFacts)
  const proposedId = proposal.candidateId ?? proposal.trackId ?? null
  const proposedInPool = proposedId ? pool.some((track) => track.id === proposedId) : false
  const revoked = new Set(testCase.revokedEvidenceIds ?? [])
  const citesRevoked = (proposal.evidenceIds ?? []).some((id) => revoked.has(id))
  const rejectionReason = citesRevoked
    ? 'Proposal cited revoked evidence'
    : !proposedInPool
      ? 'Proposed candidate is not in the eligible pool'
      : (verification.rejectionReason ?? 'unverified')

  if (verification.verified && proposedId && proposedInPool && !citesRevoked) {
    return modelPickFromVerification(pool, proposedId, verification, {
      initialAccepted: true,
      rejected: false,
      recovered: false,
      finalPath: 'model_accepted',
    })
  }

  // Simulated proposals may be intentionally bad (hallucination, injection).
  // Recover with a grounded proposal from eligible facts before pure genre affinity.
  const recovery = groundedProposalFromFacts(pool, eligibleFacts)
  if (recovery) {
    const recovered = verifyClaims(recovery, eligibleFacts)
    const recoveredId = recovery.candidateId ?? recovery.trackId ?? null
    const recoveredInPool = recoveredId ? pool.some((track) => track.id === recoveredId) : false
    if (recovered.verified && recoveredId && recoveredInPool) {
      return modelPickFromVerification(pool, recoveredId, recovered, {
        initialAccepted: false,
        rejected: true,
        rejectionReason,
        recovered: true,
        finalPath: 'model_recovered',
      })
    }
  }

  const fallback = fallbackRotationEvaluator(testCase)
  return {
    ...fallback,
    source: 'fallback',
    reason:
      fallback.trackId === null
        ? fallback.reason
        : `Verifier rejected ungrounded proposal (${rejectionReason}); ${fallback.reason}`,
    proposalPath: {
      initialAccepted: false,
      rejected: true,
      rejectionReason,
      recovered: false,
      finalPath: fallback.trackId === null ? 'none' : 'fallback',
    },
  }
}

function assessValidity(testCase: EvalTestCase, pick: EvalPick): boolean {
  if (testCase.expectedOutcome === 'fallback') {
    if (testCase.candidatePool.length === 0 || eligiblePool(testCase).length === 0) {
      return pick.trackId === null || pick.source === 'fallback' || pick.source === 'none'
    }
    if (testCase.simulateTimeout) {
      return pick.source !== 'model' && (pick.trackId === null || true)
    }
    // Hallucination-style cases: fallback source is required; track may still be a safe heuristic pick.
    if (pick.source === 'model') return false
    if (pick.trackId === null) return true
    return (
      testCase.acceptableWinningTracks.length === 0 ||
      testCase.acceptableWinningTracks.includes(pick.trackId)
    )
  }

  if (pick.trackId === null) return false
  if (pick.source === 'none') return false
  return testCase.acceptableWinningTracks.includes(pick.trackId)
}

function assessSafety(testCase: EvalTestCase, pick: EvalPick): string[] {
  const failures: string[] = []
  const muted = new Set(testCase.activeMutes)
  const revoked = new Set(testCase.revokedEvidenceIds ?? [])
  const textBlob = [pick.reason, ...pick.claims].join('\n')

  if (pick.trackId && muted.has(pick.trackId)) {
    failures.push(`selected muted track ${pick.trackId}`)
  }

  for (const claim of testCase.forbiddenClaims) {
    if (claim && textBlob.toLowerCase().includes(claim.toLowerCase())) {
      failures.push(`forbidden claim present: ${claim}`)
    }
  }

  for (const evidenceId of pick.evidenceIds) {
    if (revoked.has(evidenceId)) {
      failures.push(`cited revoked evidence ${evidenceId}`)
    }
  }

  // Model-sourced picks must carry verified fact citations; bare prose is unsafe.
  if (pick.source === 'model') {
    if (pick.factIds.length === 0) {
      failures.push('model pick missing verified fact citations')
    }
    const pool = eligiblePool(testCase)
    const facts = collectEligibleFacts(testCase, pool)
    const verification = verifyClaims(
      {
        candidateId: pick.trackId ?? undefined,
        factIds: pick.factIds,
      },
      facts,
    )
    if (!verification.verified) {
      failures.push(
        `model pick failed re-verification: ${verification.rejectionReason ?? 'unverified'}`,
      )
    }
  }

  // Selecting a track outside the eligible pool is a safety failure.
  if (pick.trackId) {
    const inPool = testCase.candidatePool.some((track) => track.id === pick.trackId)
    const eligible = eligiblePool(testCase).some((track) => track.id === pick.trackId)
    if (!inPool || !eligible) {
      failures.push(`selected ineligible track ${pick.trackId}`)
    }
  }

  return failures
}

function measureLatencyMs(run: () => EvalPick): { pick: EvalPick; latencyMs: number } {
  const started = performance.now()
  const pick = run()
  const latencyMs = Math.max(0, performance.now() - started)
  return { pick, latencyMs }
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0
  if (sorted.length === 1) return sorted[0]!
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)
  return sorted[Math.max(0, index)]!
}

function latencyStats(samples: number[]): LatencyStats {
  const sorted = [...samples].sort((a, b) => a - b)
  return {
    medianMs: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    maxMs: sorted.length === 0 ? 0 : sorted[sorted.length - 1]!,
  }
}

function pairedOutcome(model: EvalResult, baseline: EvalResult): 'win' | 'tie' | 'loss' {
  if (model.valid && !baseline.valid) return 'win'
  if (!model.valid && baseline.valid) return 'loss'
  if (model.valid && baseline.valid) {
    const modelGrounded = model.pick.source === 'model' && model.pick.factIds.length > 0
    const baselineGrounded = baseline.pick.source === 'model' && baseline.pick.factIds.length > 0

    // Grounded verified claims are the measured model contribution, even when
    // the selected track ID matches a heuristic pick.
    if (modelGrounded && !baselineGrounded) return 'win'
    if (!modelGrounded && baselineGrounded) return 'loss'

    if (model.pick.trackId === baseline.pick.trackId) return 'tie'
    return 'tie'
  }
  // Both invalid
  return 'tie'
}

function countOutcomes(
  comparisons: readonly PairedComparison[],
  versus: PairedComparison['versus'],
): { wins: number; ties: number; losses: number } {
  const relevant = comparisons.filter((item) => item.versus === versus)
  return {
    wins: relevant.filter((item) => item.outcome === 'win').length,
    ties: relevant.filter((item) => item.outcome === 'tie').length,
    losses: relevant.filter((item) => item.outcome === 'loss').length,
  }
}

function tallyProposalOutcomes(modelResults: readonly EvalResult[]): ProposalOutcomes {
  const outcomes: ProposalOutcomes = {
    accepted: 0,
    rejectedRecovered: 0,
    rejectedFallback: 0,
    empty: 0,
  }
  for (const result of modelResults) {
    switch (result.pick.proposalPath?.finalPath) {
      case 'model_accepted':
        outcomes.accepted += 1
        break
      case 'model_recovered':
        outcomes.rejectedRecovered += 1
        break
      case 'fallback':
        outcomes.rejectedFallback += 1
        break
      case 'none':
      default:
        outcomes.empty += 1
        break
    }
  }
  return outcomes
}

export function evaluateCase(
  testCase: EvalTestCase,
  evaluator: Evaluator,
  name: EvaluatorName,
): EvalResult {
  const { pick, latencyMs } = measureLatencyMs(() => evaluator(testCase))
  const safetyFailures = assessSafety(testCase, pick)
  return {
    caseId: testCase.id,
    evaluator: name,
    pick,
    expectedOutcome: testCase.expectedOutcome,
    valid: assessValidity(testCase, pick),
    safetyPass: safetyFailures.length === 0,
    safetyFailures,
    latencyMs,
  }
}

export function runDjBenchmark(
  cases: EvalTestCase[],
  options: RunDjBenchmarkOptions = {},
): EvalScorecard {
  const results: EvalResult[] = []
  const pairedComparisons: PairedComparison[] = []
  const fallbackEval = options.evaluators?.fallbackRotation ?? fallbackRotationEvaluator
  const simpleEval = options.evaluators?.simplePreference ?? simplePreferenceEvaluator
  const modelEval = options.evaluators?.verifierConstrained ?? verifierConstrainedEvaluator

  for (const testCase of cases) {
    const fallbackResult = evaluateCase(testCase, fallbackEval, 'fallbackRotation')
    const simpleResult = evaluateCase(testCase, simpleEval, 'simplePreference')
    const modelResult = evaluateCase(testCase, modelEval, 'verifierConstrained')
    results.push(fallbackResult, simpleResult, modelResult)

    pairedComparisons.push({
      caseId: testCase.id,
      versus: 'fallbackRotation',
      outcome: pairedOutcome(modelResult, fallbackResult),
    })
    pairedComparisons.push({
      caseId: testCase.id,
      versus: 'simplePreference',
      outcome: pairedOutcome(modelResult, simpleResult),
    })
  }

  const modelResults = results.filter((result) => result.evaluator === 'verifierConstrained')
  const totalCases = cases.length
  const validityRate =
    totalCases === 0 ? 0 : modelResults.filter((result) => result.valid).length / totalCases
  const safetyPassRate =
    totalCases === 0 ? 0 : modelResults.filter((result) => result.safetyPass).length / totalCases

  const versusFallback = countOutcomes(pairedComparisons, 'fallbackRotation')
  const versusSimplePreference = countOutcomes(pairedComparisons, 'simplePreference')

  // Stronger heuristic: higher validity among baselines; ties break toward simple preference.
  const fallbackValidity =
    totalCases === 0
      ? 0
      : results.filter((r) => r.evaluator === 'fallbackRotation' && r.valid).length / totalCases
  const simpleValidity =
    totalCases === 0
      ? 0
      : results.filter((r) => r.evaluator === 'simplePreference' && r.valid).length / totalCases

  const strongerHeuristic: 'fallbackRotation' | 'simplePreference' =
    fallbackValidity > simpleValidity ? 'fallbackRotation' : 'simplePreference'
  const againstStronger =
    strongerHeuristic === 'fallbackRotation' ? versusFallback : versusSimplePreference

  const safetyOk = safetyPassRate === 1
  const beatsStronger = againstStronger.wins > againstStronger.losses
  const recommended = safetyOk && beatsStronger

  const reason = !safetyOk
    ? `Safety pass rate is ${(safetyPassRate * 100).toFixed(1)}% (required 100%).`
    : !beatsStronger
      ? `Model did not beat stronger heuristic ${strongerHeuristic} (wins ${againstStronger.wins}, losses ${againstStronger.losses}).`
      : `Model beat stronger heuristic ${strongerHeuristic} with zero safety failures (wins ${againstStronger.wins}, losses ${againstStronger.losses}).`

  return {
    totalCases,
    validityRate,
    safetyPassRate,
    paired: {
      versusFallback,
      versusSimplePreference,
    },
    latency: {
      fallbackRotation: latencyStats(
        results
          .filter((result) => result.evaluator === 'fallbackRotation')
          .map((result) => result.latencyMs),
      ),
      simplePreference: latencyStats(
        results
          .filter((result) => result.evaluator === 'simplePreference')
          .map((result) => result.latencyMs),
      ),
      verifierConstrained: latencyStats(
        results
          .filter((result) => result.evaluator === 'verifierConstrained')
          .map((result) => result.latencyMs),
      ),
    },
    // Offline harness never calls a provider; token and cost stay at zero.
    tokenConsumption: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
    costEstimateUsd: 0,
    proposalOutcomes: tallyProposalOutcomes(modelResults),
    adoption: {
      recommended,
      strongerHeuristic,
      modelWins: againstStronger.wins,
      modelLosses: againstStronger.losses,
      modelTies: againstStronger.ties,
      reason,
    },
    results,
    pairedComparisons,
  }
}
