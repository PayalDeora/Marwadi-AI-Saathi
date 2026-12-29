'use client';

import { modelLabel, type SupportedModel } from '@/lib/gemini-live-models';

export type QuickstartAgentMetric = {
  type: string;
  name: string;
  value: number;
  timestamp: number;
};

type QuickstartPipelineMetricsProps = {
  metrics: QuickstartAgentMetric[];
  model: SupportedModel;
};

const PIPELINE = [
  {
    key: 'mllm',
    label: 'MLLM',
    metricTypes: ['mllm', 'llm'],
  },
] as const;

function formatMetricName(name: string) {
  return name.replace(/[_-]+/g, ' ');
}

export function QuickstartPipelineMetrics({
  metrics,
  model,
}: QuickstartPipelineMetricsProps) {
  const latestByType = new Map<string, QuickstartAgentMetric>();
  for (const metric of metrics) {
    latestByType.set(metric.type.toLowerCase(), metric);
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <span className="text-sm font-medium leading-6 text-[#e9cf9d]">
        कार्यप्रवाह
      </span>
      {PIPELINE.map((step, index) => {
        const metric = step.metricTypes
          .map((type) => latestByType.get(type))
          .find(Boolean);

        return (
          <div key={step.key} className="flex items-center gap-2">
            {index > 0 && (
              <span className="text-xs text-[#e9cf9d]" aria-hidden="true">
                /
              </span>
            )}
            <span className="max-w-full truncate rounded-lg border border-[#dfc27c]/65 bg-[#fff6df]/10 px-2 py-0.5 text-[11px] font-semibold leading-4 text-[#fff3d5] shadow-sm sm:px-2.5 sm:text-xs">
              {modelLabel(model)} {step.label}
              {metric && (
                <span
                  className="ml-2 text-[#ffd77f]"
                  title={new Date(metric.timestamp).toLocaleTimeString()}
                >
                  {formatMetricName(metric.name)} {Math.round(metric.value)}ms
                </span>
              )}
            </span>
          </div>
        );
      })}
    </div>
  );
}
