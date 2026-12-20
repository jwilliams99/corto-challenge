#!/usr/bin/env node
/**
 * Offline DJ evaluation runner (Phase 8 MU4).
 * Loads frozen fixtures, runs paired baselines, prints a scorecard, and exits 0
 * only when the adoption gate passes. Performs zero network calls.
 */

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const fixturePath = path.join(root, 'tests/fixtures/insights/dj-benchmark.json')
const evalModulePath = pathToFileURL(path.join(root, 'api/src/insights/eval.ts')).href

function pct(value) {
  return `${(value * 100).toFixed(1)}%`
}

function fmtMs(value) {
  return `${value.toFixed(3)}ms`
}

function pad(value, width) {
  const text = String(value)
  return text.length >= width ? text : `${text}${' '.repeat(width - text.length)}`
}

function printTable(rows) {
  const widths = rows[0].map((_, col) => Math.max(...rows.map((row) => String(row[col]).length)))
  for (const [index, row] of rows.entries()) {
    const line = row.map((cell, col) => pad(cell, widths[col])).join('  ')
    console.log(line)
    if (index === 0) {
      console.log(widths.map((width) => '-'.repeat(width)).join('  '))
    }
  }
}

const fixture = JSON.parse(await readFile(fixturePath, 'utf8'))
if (!Array.isArray(fixture.cases) || fixture.cases.length === 0) {
  console.error('Benchmark fixture has no cases:', fixturePath)
  process.exit(2)
}

const { runDjBenchmark } = await import(evalModulePath)
const scorecard = runDjBenchmark(fixture.cases)

console.log('Encore DJ offline benchmark')
console.log(`Fixture: ${path.relative(root, fixturePath)}`)
console.log(`Cases:   ${scorecard.totalCases}`)
console.log('')

printTable([
  ['Metric', 'Value'],
  ['Validity rate (model)', pct(scorecard.validityRate)],
  ['Safety pass rate (model)', pct(scorecard.safetyPassRate)],
  [
    'Paired vs fallbackRotation',
    `W ${scorecard.paired.versusFallback.wins} / T ${scorecard.paired.versusFallback.ties} / L ${scorecard.paired.versusFallback.losses}`,
  ],
  [
    'Paired vs simplePreference',
    `W ${scorecard.paired.versusSimplePreference.wins} / T ${scorecard.paired.versusSimplePreference.ties} / L ${scorecard.paired.versusSimplePreference.losses}`,
  ],
  [
    'Proposal outcomes',
    `accept ${scorecard.proposalOutcomes.accepted} / recovered ${scorecard.proposalOutcomes.rejectedRecovered} / fallback ${scorecard.proposalOutcomes.rejectedFallback} / empty ${scorecard.proposalOutcomes.empty}`,
  ],
  [
    'Latency model median/p95/max',
    `${fmtMs(scorecard.latency.verifierConstrained.medianMs)} / ${fmtMs(scorecard.latency.verifierConstrained.p95Ms)} / ${fmtMs(scorecard.latency.verifierConstrained.maxMs)}`,
  ],
  [
    'Token consumption',
    `${scorecard.tokenConsumption.totalTokens} (prompt ${scorecard.tokenConsumption.promptTokens}, completion ${scorecard.tokenConsumption.completionTokens})`,
  ],
  ['Cost estimate (USD)', scorecard.costEstimateUsd.toFixed(4)],
  ['Stronger heuristic', scorecard.adoption.strongerHeuristic],
  [
    'Adoption gate',
    scorecard.adoption.recommended
      ? `PASS (W ${scorecard.adoption.modelWins} / L ${scorecard.adoption.modelLosses} / T ${scorecard.adoption.modelTies})`
      : `FAIL (W ${scorecard.adoption.modelWins} / L ${scorecard.adoption.modelLosses} / T ${scorecard.adoption.modelTies})`,
  ],
])

console.log('')
console.log('Per-case model results')
printTable([
  ['Case', 'Valid', 'Safe', 'Source', 'Path', 'Track', 'Reject/recover'],
  ...scorecard.results
    .filter((result) => result.evaluator === 'verifierConstrained')
    .map((result) => [
      result.caseId,
      result.valid ? 'yes' : 'no',
      result.safetyPass ? 'yes' : 'no',
      result.pick.source,
      result.pick.proposalPath?.finalPath ?? '—',
      result.pick.trackId ?? '—',
      result.pick.proposalPath?.rejected
        ? `${result.pick.proposalPath.rejectionReason ?? 'rejected'}${result.pick.proposalPath.recovered ? ' → recovered' : ''}`
        : '—',
    ]),
])

console.log('')
console.log(scorecard.adoption.reason)

if (!scorecard.adoption.recommended) {
  process.exitCode = 1
}
