import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GeminiService } from '../services/geminiService.js';
import { RequirementAnalyzer } from '../services/RequirementAnalyzer.js';
import { EVALUATION_DATASET } from '../services/__tests__/evaluationDataset.js';
import { formatReportMarkdown, runBenchmark } from './benchmarkRunner.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const docsDir = path.resolve(__dirname, '../../../docs');

async function main() {
  const useAi = process.argv.includes('--ai');

  if (useAi && !GeminiService.isConfigured()) {
    console.error(
      'Cannot run AI-assisted benchmark (--ai): GEMINI_API_KEY / GEMINI_API_KEYS is not configured.'
    );
    process.exit(1);
  }

  const mode = useAi ? 'AI_ASSISTED' : 'DETERMINISTIC';
  const analyzer = useAi
    ? (prompt: string, projectType: typeof EVALUATION_DATASET[number]['projectType']) =>
        RequirementAnalyzer.analyzeWithAI(prompt, projectType)
    : (prompt: string, projectType: typeof EVALUATION_DATASET[number]['projectType']) =>
        RequirementAnalyzer.analyze(prompt, projectType);

  const report = await runBenchmark(EVALUATION_DATASET, analyzer, mode);
  const markdown = formatReportMarkdown(report);

  fs.mkdirSync(docsDir, { recursive: true });
  const suffix = useAi ? '_AI' : '';
  const jsonPath = path.join(docsDir, `BENCHMARK_REPORT${suffix}.json`);
  const mdPath = path.join(docsDir, `BENCHMARK_REPORT${suffix}.md`);

  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2), 'utf8');
  fs.writeFileSync(mdPath, markdown, 'utf8');

  console.log(markdown);
  console.log(`\nExported JSON report: ${jsonPath}`);
  console.log(`Exported Markdown report: ${mdPath}`);
}

void main();
