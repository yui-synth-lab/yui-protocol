import type { FacilitatorLog } from './consensus.js';

// Language options (defined in the foundation layer; templates re-export this)
export type Language = 'en' | 'ja';

export interface ModelConfig {
  provider: 'openai' | 'anthropic' | 'gemini' | 'ollama' | 'gemini-cli' | 'custom';
  model: string;
  finalizerModel?: string; // Model to use when agent is selected as finalizer
}

export interface Agent {
  id: string;
  name: string;
  furigana: string;
  style: "logical" | "critical" | "intuitive" | "meta" | "emotive" | "analytical";
  priority: "precision" | "breadth" | "depth" | "balance";
  memoryScope: "local" | "session" | "cross-session";
  personality: string;
  preferences: string[];
  tone: string;
  communicationStyle: string;
  avatar?: string;
  color?: string;
  isSummarizer?: boolean;
  references?: string[];
  reasoning?: string;
  assumptions?: string[];
  approach?: string;
  modelConfig?: ModelConfig; // Model configuration for this agent
  finalizerTargets?: {
    temperature?: number;
    topP?: number;
    repetitionPenalty?: number;
    presencePenalty?: number;
    frequencyPenalty?: number;
    topK?: number;
    nudgeWeight?: number;
  };
  // Enhanced personality fields for more concrete expression
  specificBehaviors?: string;
  thinkingPatterns?: string;
  interactionPatterns?: string;
  decisionProcess?: string;
  disagreementStyle?: string;
  agreementStyle?: string;
  expertise?: string[]; // Areas of expertise for this agent
  finalizerFocus?: string; // Focus area description when acting as a collaborative finalizer (v2.0)
}

/** エージェント応答の基本メタ情報 */
export interface ResponseMetadata {
  reasoning?: string;
  confidence?: number;
  references?: string[];
  stageData?: StageData;
}

/** 投票関連（v1 output-generation / v2 ファイナライザ投票） */
export interface VoteMetadata {
  voteFor?: string;
  voteReasoning?: string;
  voteSection?: string;
  votingType?: string;
  votingResults?: any[];
  selectedFinalizer?: string;
  selectedFinalizerName?: string;
}

/** ファシリテーター関連（v2.0） */
export interface FacilitatorMetadata {
  facilitatorAction?: string;
  facilitatorReasoning?: string;
  isFacilitatorAction?: boolean;
  consensusLevel?: number;
  roundNumber?: number;
  participationBalance?: Record<string, number>;
  priority?: number;
  wordCountTarget?: string;
  endingGuidance?: string;
  topic_shift?: boolean;
  recommendedActionCount?: number;
  totalSuggestedActions?: number;
  hasDynamicInstruction?: boolean;
}

/** 収束・ラウンド進行（v2.0） */
export interface ConvergenceMetadata {
  convergenceReason?: 'natural_consensus' | 'max_rounds' | 'facilitator_decision' | 'high_satisfaction';
  isFinalOutput?: boolean;
  round?: number;
  agentsReady?: number;
  totalAgents?: number;
}

/** 協調ファイナライズ（v2.0） */
export interface CollaborationMetadata {
  collaborativeFinalize?: boolean;
  finalizerIndex?: number;
  totalFinalizers?: number;
  finalizerRole?: string;
  coFinalizers?: string[];
  messageType?: string;
  collaborationType?: string;
  expectedSteps?: number;
  currentStep?: number;
  totalSteps?: number;
  contributorName?: string;
  contributorRole?: string;
  participantCount?: number;
  participants?: string[];
  totalContributions?: number;
}

/** Initial Thought の発言順 */
export interface SpeakingOrderMetadata {
  speakingOrder?: number;
  totalSpeakers?: number;
  previousSpeakers?: string[];
}

/** 出力ファイル */
export interface OutputFileMetadata {
  outputFileName?: string;
  sequenceOutputFiles?: { [sequenceNumber: number]: string };
}

/** Message.metadata の合成型。グループ分けは型整理のためで、実行時形状は従来と同一 */
export type MessageMetadata = ResponseMetadata &
  VoteMetadata &
  FacilitatorMetadata &
  ConvergenceMetadata &
  CollaborationMetadata &
  SpeakingOrderMetadata &
  OutputFileMetadata & {
    additionalInfo?: string;
  };

export interface Message {
  id: string;
  agentId: string;
  content: string;
  timestamp: Date;
  role: 'user' | 'agent' | 'system' | 'facilitator' | 'consensus' | 'assistant';
  stage?: DialogueStage;
  sequenceNumber?: number;
  metadata?: MessageMetadata;
}

export interface Session {
  id: string;
  title: string;
  agents: Agent[];
  messages: Message[];
  createdAt: Date;
  updatedAt: Date;
  status: 'active' | 'completed' | 'paused' | 'concluded';
  currentStage?: DialogueStage;
  stageHistory: StageHistory[];
  stageSummaries?: StageSummary[];
  outputFileName?: string;
  sequenceOutputFiles?: { [sequenceNumber: number]: string };
  sequenceNumber?: number;
  language: Language;
  version: '1.0' | '2.0';
  messageCount?: number;
  agentCount?: number;
  consensusHistory?: SessionConsensusSnapshot[];
  metadata?: {
    totalRounds?: number;
    finalConsensus?: number;
    [key: string]: any;
  };
}

export interface AgentResponse {
  agentId: string;
  content: string;
  summary?: string;
  reasoning?: string;
  confidence?: number;
  references?: string[];
  stage?: DialogueStage;
  stageData?: StageData;
  metadata?: VoteMetadata;
}

export interface CollaborationResult {
  sessionId: string;
  finalDecision?: string;
  consensus?: number;
  reasoningTrace: Message[];
  summary?: string;
  stageResults: StageResult[];
}

// Yui Protocol specific types
export type DialogueStage =
  | 'individual-thought'
  | 'mutual-reflection'
  | 'mutual-reflection-summary'
  | 'conflict-resolution'
  | 'conflict-resolution-summary'
  | 'synthesis-attempt'
  | 'synthesis-attempt-summary'
  | 'output-generation'
  | 'finalize'
  | 'facilitator'
  | 'voting';

export interface StageHistory {
  stage: DialogueStage;
  startTime: Date;
  endTime?: Date;
  agentResponses: AgentResponse[];
  conflicts?: Conflict[];
  synthesis?: SynthesisAttempt;
  sequenceNumber?: number;
}

export interface StageResult {
  stage: DialogueStage;
  agentResponses: AgentResponse[];
  conflicts?: Conflict[];
  synthesis?: SynthesisAttempt;
  duration: number;
}

export interface Conflict {
  id: string;
  agents: string[];
  description: string;
  severity: 'low' | 'medium' | 'high';
  resolution?: string;
}

export interface ConflictResolution {
  conflicts: Conflict[];
  votes: { [agentId: string]: string };
  arguments: { [agentId: string]: string };
}

export interface SynthesisAttempt {
  consensus: number;
  unifiedPerspective?: string;
  remainingDisagreements?: string[];
  confidence: number;
}

export interface IndividualThought {
  agentId: string;
  content: string;
  summary?: string;
  reasoning: string;
  assumptions: string[];
  approach: string;
}

export interface MutualReflection {
  agentId: string;
  content: string;
  summary?: string;
  reflections: {
    targetAgentId: string;
    reaction: string;
    agreement: boolean;
    questions: string[];
  }[];
}

export interface DialogueLog {
  sessionId: string;
  timestamp: Date;
  query: string;
  stages: {
    stage1: IndividualThought[];
    stage2: MutualReflection[];
    stage3: ConflictResolution;
    stage4: SynthesisAttempt;
    stage5: AgentResponse;
  };
  metadata: {
    participants: Agent[];
    duration: number;
    consensusLevel: number;
  };
}

export interface StageSummary {
  stage: DialogueStage;
  summary: {
    speaker: string;
    position: string;
  }[];
  timestamp: Date;
  stageNumber: number;
  sequenceNumber?: number;
}

export interface SummaryStage {
  stage: DialogueStage;
  summary: string;
  timestamp: Date;
  stageNumber: number;
  sequenceNumber?: number;
}

// Additional types for realtime-router
export interface StageData {
  agentId: string;
  content: string;
  reasoning?: string;
  confidence?: number;
  summary?: string;
  reflections?: {
    targetAgentId: string;
    reaction: string;
    agreement: boolean;
    questions: string[];
  }[];
  assumptions?: string[];
  approach?: string;
  conflicts?: Conflict[];
  analysis?: string;
  resolution?: string;
}

export interface AgentInstance {
  getAgent(): Agent;
  setSessionId(sessionId: string): void;
  setIsSummarizer(isSummarizer: boolean): void;
  stage1IndividualThought(prompt: string, context: Message[], language: Language): Promise<AgentResponse>;
  stage2MutualReflection(prompt: string, individualThoughts: IndividualThought[], context: Message[], AgentList: Agent[], language: Language): Promise<AgentResponse>;
  stage3ConflictResolution(conflicts: Conflict[], context: Message[], language: Language): Promise<AgentResponse>;
  stage4SynthesisAttempt(synthesisData: SynthesisData, context: Message[], language: Language): Promise<AgentResponse>;
  stage5OutputGeneration(finalData: FinalData, context: Message[], language: Language): Promise<AgentResponse>;
  stage5_1Finalize(votingResults: VotingResults, responses: AgentResponse[], context: Message[], language: Language): Promise<AgentResponse>;
}

export interface SynthesisData {
  query: string;
  individualThoughts: string[];
  mutualReflections: string[];
  conflictResolutions: string[];
  context: string;
}

export interface FinalData {
  query: string;
  finalData: {
    individualThoughts: string[];
    mutualReflections: string[];
    conflictResolutions: string[];
    synthesisAttempts: string[];
  };
  context: string;
}

export interface VotingResults {
  [agentId: string]: string;
}

export interface StageSummarizerOptions {
  language?: Language;
  maxSummaryLength?: number;
  includeConfidence?: boolean;
}

export type ProgressUpdate = { message?: Message; session?: Session };

export interface ProgressCallback {
  (update: ProgressUpdate): void;
}

export interface StageExecutionResult {
  stage: DialogueStage;
  agentResponses: AgentResponse[];
  duration: number;
}

export interface SummaryExecutionResult {
  responses: AgentResponse[];
}

export interface FinalizeExecutionResult {
  responses: AgentResponse[];
}

export interface ConflictDescriptionTemplates {
  diversePerspectives: string;
  agentApproaches: string;
  approachAnalysis: string;
  potentialConflicts: string;
  mutualUnderstanding: string;
  complementarySolutions: string;
  conflictDetails: string;
  rootCauseAnalysis: string;
  resolutionDirection: string;
  discussionFocus: string;
  understandingDifferences: string;
  conceptualTensions: string;
  valueConflicts: string;
  ideaContradictions: string;
  synthesisOpportunities: string;
  frameworkIntegration: string;
  conceptualResolution: string;
  ideaSynthesis: string;
  perspectiveIntegration: string;
  coreInsights: string;
  fundamentalQuestions: string;
  emergingDirections: string;
  unresolvedTensions: string;
  synthesisPossibilities: string;
  multiplePerspectives: string;
  noSignificantConflicts: string;
}

export interface ApproachAnalysis {
  agentId: string;
  approach: string;
  style: Agent['style'];
}

export interface PotentialConflict {
  type: string;
  description: string;
  agents: string[];
}

export interface AgentConsensusData {
  agentId: string;
  agentName: string;
  satisfaction: number; // 1-10
  additionalPoints: boolean;
  questions: string[];
  readyToMove: boolean;
  reasoning: string;
  timestamp: Date;
  parseStatus?: import('./consensus.js').ConsensusParseStatus;
  isFallback?: boolean;
}

export interface SessionConsensusSnapshot {
  round: number;
  timestamp: Date;
  overallConsensus: number;
  agentConsensus: AgentConsensusData[];
  facilitatorActions?: string[];
} 