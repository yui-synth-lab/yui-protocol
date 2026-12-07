import React from 'react';
import { Agent } from '../types/index';

interface AgentSelectorProps {
  agents: Agent[];
  availableAgents: Agent[];
}

const AgentSelector: React.FC<AgentSelectorProps> = ({ agents, availableAgents }) => {
  const getStyleLabel = (style: string) => {
    const styleLabels = {
      'logical': '🧠 Logical',
      'critical': '⚡ Critical',
      'intuitive': '🎨 Intuitive',
      'meta': '🔍 Meta',
      'emotive': '💭 Emotive',
      'analytical': '🔮 Analytical'
    };
    return styleLabels[style as keyof typeof styleLabels] || style;
  };

  const getPriorityLabel = (priority: string) => {
    const priorityLabels = {
      'precision': '🎯 Precision',
      'breadth': '🌐 Breadth',
      'depth': '🔍 Depth',
      'balance': '⚖️ Balance'
    };
    return priorityLabels[priority as keyof typeof priorityLabels] || priority;
  };

  const getMemoryScopeLabel = (memoryScope: string) => {
    const memoryLabels = {
      'local': '📝 Local',
      'session': '📚 Session',
      'cross-session': '🌍 Cross-Session'
    };
    return memoryLabels[memoryScope as keyof typeof memoryLabels] || memoryScope;
  };

  return (
    <div className="yui-surface p-4 h-full flex flex-col rounded-2xl border">
      <h3 className="text-sm font-semibold tracking-wide text-[var(--yui-ink)] mb-3 flex-shrink-0">Active Agents</h3>

      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="space-y-2.5">
          {agents.map((agent) => {
            const tint = agent.color || '#5B7DB1';
            return (
              <div
                key={agent.id}
                className="flex items-start p-3.5 rounded-2xl border border-[var(--yui-border)] transition-colors"
                style={{
                  background: `color-mix(in oklch, ${tint} 9%, var(--yui-surface-elevated))`
                }}
              >
                <span
                  className="w-9 h-9 rounded-full mr-3 mt-0.5 flex-shrink-0 flex items-center justify-center text-lg"
                  style={{
                    background: `color-mix(in oklch, ${tint} 18%, var(--yui-surface-solid))`
                  }}
                >
                  {agent.avatar}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-sm tracking-wide flex items-center gap-1.5 text-[var(--yui-ink)]">
                    <span className="w-2 h-2 rounded-full inline-block flex-shrink-0" style={{ backgroundColor: tint }} />
                    <span>{agent.name}</span>
                    {agent.furigana && (
                      <span className="ml-0.5 text-xs font-normal text-[var(--yui-ink-subtle)]">（{agent.furigana}）</span>
                    )}
                  </div>
                  <div className="text-xs mt-1.5 leading-relaxed font-normal text-[var(--yui-ink-muted)]">
                    {agent.personality}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {agents.length === 0 && (
          <p className="text-xs text-[var(--yui-ink-subtle)] text-center py-6">
            No agents selected for this session.
          </p>
        )}
      </div>

      <div className="mt-3 pt-3 border-t border-[var(--yui-border)] flex-shrink-0">
        <h4 className="text-xs font-medium text-[var(--yui-ink-muted)] mb-2">Yui Protocol Agent Types</h4>
        <div className="text-xs text-[var(--yui-ink-subtle)] space-y-1">
          <p><strong>Styles:</strong> Logical, Critical, Intuitive, Meta, Emotive, Analytical</p>
          <p><strong>Priorities:</strong> Precision, Breadth, Depth, Balance</p>
          <p><strong>Memory:</strong> Local, Session, Cross-Session</p>
        </div>
      </div>
    </div>
  );
};

export default AgentSelector; 