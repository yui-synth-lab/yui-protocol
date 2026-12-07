import type { Message, AgentConsensusData } from './index.js';

export type ConsensusParseStatus = 'parsed' | 'recovered' | 'estimated' | 'fallback' | 'error';

export interface ConsensusIndicator {
  agentId: string;
  satisfactionLevel: number;     // 1-10
  hasAdditionalPoints: boolean;
  questionsForOthers: string[];
  readyToMove: boolean;
  reasoning: string;             // 納得度の理由
  parseStatus?: ConsensusParseStatus;
  isFallback?: boolean;
}

/** Explicit provenance for persisted history. */
export type VoteProvenance = 'valid' | 'estimated' | 'invalid' | 'unknown';
export function classifyVote(vote: Pick<ConsensusIndicator, 'parseStatus' | 'isFallback'>): VoteProvenance {
  if (vote.parseStatus === 'estimated') return 'estimated';
  if (vote.isFallback || vote.parseStatus === 'fallback' || vote.parseStatus === 'error') return 'invalid';
  if (vote.parseStatus === 'parsed' || vote.parseStatus === 'recovered' || vote.isFallback === false) return 'valid';
  return 'unknown';
}

/** Compatibility for callers of the live indicator API; persisted histories must use classifyVote. */
export function isUsableLiveVote(vote: ConsensusIndicator): boolean {
  const provenance = classifyVote(vote);
  return provenance === 'valid' || provenance === 'unknown';
}

export function wantsToContinue(vote: Pick<ConsensusIndicator, 'readyToMove' | 'hasAdditionalPoints'>): boolean {
  return !vote.readyToMove || vote.hasAdditionalPoints;
}

export function strictMajority(participants: number): number {
  return Math.floor(participants / 2) + 1;
}

export function summarizeHistoryVotes(votes: AgentConsensusData[]) {
  const valid = votes.filter(v => classifyVote(v) === 'valid');
  const threshold = strictMajority(votes.length);
  const continuing = valid.filter(v => wantsToContinue({ readyToMove: v.readyToMove, hasAdditionalPoints: v.additionalPoints })).length;
  return {
    valid,
    threshold,
    continuing,
    ready: valid.length - continuing,
    additional: valid.filter(v => v.additionalPoints).length,
    estimated: votes.filter(v => classifyVote(v) === 'estimated').length,
    invalid: votes.filter(v => classifyVote(v) === 'invalid').length,
    unknown: votes.filter(v => classifyVote(v) === 'unknown').length,
    canConvergeNormally: valid.length >= threshold && continuing < threshold
  };
}

export interface DialogueState {
  currentTopic: string;
  roundNumber: number;
  participantStates: ConsensusIndicator[];
  overallConsensus: number;
  suggestedActions: FacilitatorAction[];
  shouldContinue: boolean;
  recommendedActionCount?: number; // 1ラウンドで実行すべきアクション数（1-3）
}

/**
 * 動的インストラクション - 文脈に応じてAIが生成するメタ指示
 * 「問いを閉じず、矛盾を資源とする」プロジェクト哲学を反映
 */
export interface DynamicInstruction {
  content: string;           // 実際の指示テキスト
  tone: 'exploratory' | 'deconstructive' | 'integrative';
  ragDissonance?: {          // RAG類似性で発火した場合
    sourceSessionId: string;
    sourceConclusionSummary: string;
    similarityScore: number;
    deconstructionHint: string;
  };
  metadata?: {
    triggerReason: 'easy_consensus' | 'dialogue_gap' | 'rag_similarity' | 'topic_stagnation';
    generatedAt: Date;
  };
}

export interface FacilitatorAction {
  type: 'deep_dive' | 'clarification' | 'perspective_shift' | 'summarize' | 'conclude' | 'redirect';
  target?: string; // エージェントIDまたはトピック
  reason: string;
  priority: number; // 1-10
  dynamicInstruction?: DynamicInstruction; // v2.0: AI生成のメタ指示
}

export interface FacilitatorLog {
  sessionId: string;
  roundNumber: number;
  timestamp: Date;
  action: 'analysis' | 'decision' | 'intervention';
  decision: {
    type: string;
    reasoning: string;
    dataAnalyzed: {
      consensusLevels: Record<string, number>;
      overallConsensus: number;
      shouldContinue: boolean;
      topicDrift?: boolean;
    };
    suggestedActions: FacilitatorAction[];
    selectedAction?: FacilitatorAction;
  };
  executionDetails?: {
    success: boolean;
    errorMessage?: string;
    agentResponses?: string[];
  };
}

export interface DynamicRound {
  roundId: number;
  topic: string;
  messages: Message[];
  consensusData: ConsensusIndicator[];
  facilitatorActions: FacilitatorAction[];
  duration: number; // ms
}