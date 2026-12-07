import React from 'react';
import { Session, DialogueStage } from '../types/index';
import StageIndicator from './StageIndicator';

interface ThreadHeaderProps {
  session: Session;
}

const ThreadHeader: React.FC<ThreadHeaderProps> = ({ session }) => {
  const mainStages: DialogueStage[] = [
    'individual-thought',
    'mutual-reflection',
    'conflict-resolution',
    'synthesis-attempt',
    'output-generation',
    'finalize'
  ];
  const currentSequenceNumber = session.sequenceNumber || 1;
  const completedStages = mainStages.reduce((count, stage) => {
    const found = session.stageHistory?.find(
      h => h.stage === stage && h.endTime && !h.stage.includes('summary') && h.sequenceNumber === currentSequenceNumber
    );
    return found ? count + 1 : count;
  }, 0);
  const totalStages = mainStages.length;

  return (
    <div className="yui-surface border-b px-5 py-3.5">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center space-x-4 min-w-0">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-tight text-[var(--yui-ink)] truncate">{session.title}</h2>
            <p className="text-xs text-[var(--yui-ink-subtle)] mt-0.5">
              {session.agents.length} agents • {completedStages}/{totalStages} stages completed
              {currentSequenceNumber > 1 && ` • Sequence ${currentSequenceNumber}`}
            </p>
          </div>
        </div>

        <StageIndicator
          currentStage={session.currentStage}
          complete={session.status === 'completed'}
        />
      </div>
    </div>
  );
};

export default ThreadHeader; 