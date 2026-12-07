import React, { useState, useRef, useEffect } from 'react';
import { Session, Agent, Message, AgentConsensusData } from '../types/index.js';
import MessagesView from './MessagesView.js';
import ConsensusIndicator from './ConsensusIndicator.js';
import { Socket } from 'socket.io-client';
import * as api from './api/client';
import { createSessionSocket } from './api/socket';

interface DynamicThreadViewProps {
  session: Session;
  availableAgents: Agent[];
  onSessionUpdate: (session: Session) => void;
}

const DynamicThreadView: React.FC<DynamicThreadViewProps> = ({
  session,
  availableAgents,
  onSessionUpdate
}) => {
  console.log('[DynamicThreadView] Rendering with session:', session?.id, 'agents:', availableAgents?.length);
  const [userPrompt, setUserPrompt] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [consensusLevel, setConsensusLevel] = useState(0);
  const [currentRound, setCurrentRound] = useState(0);
  const [participationBalance, setParticipationBalance] = useState<Record<string, number>>({});
  const [topicShift, setTopicShift] = useState(false);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [messages, setMessages] = useState<Message[]>(session.messages || []);
  const [consensusData, setConsensusData] = useState<AgentConsensusData[]>([]);
  const [showAgentsOnly, setShowAgentsOnly] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Update participation balance from messages
  useEffect(() => {
    if (messages && messages.length > 0) {

      // Calculate participation balance for recent messages (last 8 messages)
      const recentMessages = messages.slice(-8);
      const balance: Record<string, number> = {};

      // Initialize all agents with 0
      const allAgentIds = ['eiro-001', 'yui-000', 'hekito-001', 'yoga-001', 'kanshi-001'];
      allAgentIds.forEach(agentId => {
        balance[agentId] = 0;
      });

      // Count recent participation
      recentMessages.forEach(msg => {
        if (msg.agentId !== 'user' && msg.role === 'agent' && allAgentIds.includes(msg.agentId)) {
          balance[msg.agentId] = balance[msg.agentId] + 1;
        }
      });

      setParticipationBalance(balance);

      console.log(`[DynamicThreadView] Messages count: ${messages.length}, Recent messages: ${recentMessages.length}`);
      console.log(`[DynamicThreadView] Participation balance updated:`, balance);
      console.log(`[DynamicThreadView] Recent agent messages:`, recentMessages.filter(m => m.role === 'agent').map(m => `${m.agentId}: ${m.content.slice(0, 50)}...`));

      // Check for topic shift indicators
      const hasTopicShift = recentMessages.some(m => m.metadata?.topic_shift === true);
      setTopicShift(hasTopicShift);
    }
  }, [messages, currentRound]);

  // Initialize WebSocket connection
  useEffect(() => {
    const newSocket = createSessionSocket();

    newSocket.on('connect', () => {
      console.log('[WebSocket] Connected to server for v2.0');
      setIsConnected(true);
      newSocket.emit('join-session', session.id);
    });

    newSocket.on('disconnect', () => {
      console.log('[WebSocket] Disconnected from server');
      setIsConnected(false);
    });

    // v2.0 specific events
    newSocket.on('v2-round-start', (data: { sessionId: string; round: number; timestamp: string }) => {
      console.log(`[WebSocket] v2.0 Round ${data.round} started`);
      setCurrentRound(data.round);
    });

    newSocket.on('v2-consensus-update', (data: { sessionId: string; consensusLevel: number; round: number }) => {
      console.log(`[WebSocket] Consensus level: ${data.consensusLevel}`);
      setConsensusLevel(data.consensusLevel);
      // Update consensus data from session when new data arrives
      updateConsensusFromSession();
    });


    newSocket.on('v2-message', (data: { sessionId: string; message: Message; round: number }) => {
      console.log(`[WebSocket] New v2.0 message:`, data.message);
      setMessages(prev => [...prev, data.message]);
    });

    newSocket.on('v2-complete', (data: { sessionId: string; session: Session; totalRounds: number; finalConsensus: number }) => {
      console.log(`[WebSocket] v2.0 dialogue complete after ${data.totalRounds} rounds`);
      setIsProcessing(false);
      setMessages(data.session.messages || []);
      onSessionUpdate(data.session);
    });

    setSocket(newSocket);

    return () => {
      newSocket.disconnect();
    };
  }, [session.id, onSessionUpdate]);

  // Update messages when session changes
  useEffect(() => {
    setMessages(session.messages || []);
    updateConsensusFromSession();
  }, [session.messages, session.consensusHistory]);

  // Update consensus data from session
  const updateConsensusFromSession = (updatedSession?: Session) => {
    const sessionToUse = updatedSession || session;
    if (sessionToUse.consensusHistory && sessionToUse.consensusHistory.length > 0) {
      const latestSnapshot = sessionToUse.consensusHistory[sessionToUse.consensusHistory.length - 1];
      setConsensusData(latestSnapshot.agentConsensus);
      setConsensusLevel(latestSnapshot.overallConsensus);
    }
  };

  const startDynamicDialogue = async () => {
    if (!userPrompt.trim() || isProcessing || !socket) return;

    // Block input completely if session is concluded
    if (session.status === 'concluded') {
      return;
    }

    setIsProcessing(true);
    setCurrentRound(0);
    setConsensusLevel(0);
    setConsensusData([]);

    // Immediately add user message to UI
    const userMessage: Message = {
      id: `user-${Date.now()}`,
      agentId: 'user',
      content: userPrompt,
      timestamp: new Date(),
      role: 'user',
      sequenceNumber: 1
    };
    setMessages([userMessage]); // Show user message immediately

    try {
      // Start the dynamic dialogue via API
      await api.startDynamicDialogue(session.id, userPrompt, session.language || 'en');
      console.log('[DynamicThreadView] Dynamic dialogue started, listening for WebSocket updates...');
      setUserPrompt('');
      // Don't call onSessionUpdate here - wait for WebSocket completion
    } catch (error) {
      console.error('Error starting dynamic dialogue:', error);
      alert(error instanceof Error && error.message !== 'Failed to start dynamic dialogue'
        ? `Error: ${error.message}`
        : 'Failed to start dynamic dialogue. Please try again.');
      setIsProcessing(false);
    }
    // Don't set isProcessing(false) here - wait for WebSocket completion
  };

  const handleKeyPress = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      if (e.nativeEvent.isComposing || e.keyCode === 229) {
        return;
      }
      e.preventDefault();
      startDynamicDialogue();
    }
  };

  const adjustTextareaHeight = () => {
    // Prefer native CSS field-sizing: content (Modern Web Guidance)
    if (typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('field-sizing', 'content')) {
      return;
    }
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 144)}px`;
    }
  };

  console.log('[DynamicThreadView] About to render. Session ID:', session?.id, 'Messages:', messages?.length);

  // Error boundary check
  if (!session) {
    return (
      <div className="flex flex-col h-full items-center justify-center text-[var(--yui-danger)]">
        <h2>Error: No session provided</h2>
        <p>DynamicThreadView requires a valid session</p>
      </div>
    );
  }

  if (!availableAgents || availableAgents.length === 0) {
    return (
      <div className="flex flex-col h-full items-center justify-center text-[var(--yui-ink-muted)]">
        <h2>Loading...</h2>
        <p>Waiting for available agents</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">

      {/* Header with filter button */}
      <div className="flex-shrink-0 border-b border-[var(--yui-border)] yui-surface px-5 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="text-sm text-[var(--yui-ink)] font-medium truncate">{session.title}</div>
            <span
              className={`w-2 h-2 rounded-full flex-shrink-0 ${isConnected ? 'bg-[var(--yui-sage)]' : 'bg-[var(--yui-danger)]'}`}
              title={isConnected ? 'Connected' : 'Disconnected'}
            />
          </div>
          <button
            type="button"
            onClick={() => setShowAgentsOnly(!showAgentsOnly)}
            className={`px-3 py-1 text-xs font-medium rounded-full border transition-colors ${
              showAgentsOnly
                ? 'bg-[var(--yui-accent-soft)] text-[var(--yui-accent-ink)] border-[var(--yui-accent)]'
                : 'bg-[var(--yui-surface-subtle)] text-[var(--yui-ink-muted)] border-[var(--yui-border)] hover:text-[var(--yui-ink)]'
            }`}
            title={showAgentsOnly ? 'Show all messages' : 'Show AI agents only'}
          >
            {showAgentsOnly ? 'Agents Only' : 'All Messages'}
          </button>
        </div>
      </div>

      {/* Compact Status Bar */}
      {(isProcessing || currentRound > 0) && (
        <div className="bg-[var(--yui-warm-soft)] border-b border-[var(--yui-border)] px-5 py-2.5">
          <div className="flex items-center justify-between text-xs mb-2">
            <div className="flex items-center gap-3">
              {isProcessing ? (
                <span className="flex items-center gap-2 text-[var(--yui-warm-ink)] font-medium">
                  <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin inline-block" />
                  Round {currentRound}
                </span>
              ) : (
                <span className="text-[var(--yui-warm-ink)] font-medium">Round {currentRound} Complete</span>
              )}
            </div>
          </div>

          {/* Detailed Consensus Indicator */}
          {(consensusLevel > 0 || consensusData.length > 0) && (
            <ConsensusIndicator
              consensusData={consensusData}
              overallConsensus={consensusLevel}
              isExpanded={false}
            />
          )}
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        <MessagesView
          session={session}
          messages={messages}
          availableAgents={availableAgents}
          currentStage={null}
          shouldAutoScroll={true}
          protocolVersion="2.0"
          showAgentsOnly={showAgentsOnly}
        />
      </div>

      {/* Soft Floating Input Dock */}
      <div className="flex-shrink-0 border-t border-[var(--yui-border)] yui-surface px-4 py-3">
        <div className="max-w-3xl mx-auto">
          <div className="flex gap-2.5 items-end yui-card rounded-2xl p-2">
            <label htmlFor="v2-prompt-input" className="sr-only">
              Question or topic for dynamic dialogue
            </label>
            <textarea
              id="v2-prompt-input"
              ref={textareaRef}
              value={userPrompt}
              onChange={(e) => {
                setUserPrompt(e.target.value);
                adjustTextareaHeight();
              }}
              onKeyDown={handleKeyPress}
              placeholder={
                session.status === 'concluded'
                  ? '対話は完了しました。新しい入力はできません。'
                  : '問いをここに置いてください…'
              }
              className={`yui-auto-textarea flex-1 px-3 py-2 text-sm bg-transparent text-[var(--yui-ink)] placeholder:text-[var(--yui-ink-subtle)] border-0 focus:outline-none ${
                session.status === 'concluded' ? 'opacity-50 cursor-not-allowed' : ''
              }`}
              disabled={isProcessing || session.status === 'concluded'}
            />
            <button
              type="button"
              onClick={startDynamicDialogue}
              disabled={!userPrompt.trim() || isProcessing || session.status === 'concluded'}
              className={`px-4 py-2 text-sm font-medium rounded-xl transition-opacity disabled:opacity-40 disabled:cursor-not-allowed ${
                session.status === 'concluded'
                  ? 'bg-[var(--yui-surface-subtle)] text-[var(--yui-ink-subtle)]'
                  : session.status === 'completed'
                  ? 'bg-[var(--yui-warm)] text-white hover:opacity-90'
                  : 'bg-[var(--yui-accent)] text-white hover:opacity-90'
              }`}
            >
              {session.status === 'concluded'
                ? '完了'
                : isProcessing
                ? 'Processing...'
                : session.status === 'completed'
                  ? 'Continue'
                  : 'Start'
              }
            </button>
          </div>
          <div className="flex items-center justify-between mt-1.5 px-1 text-[11px] text-[var(--yui-ink-subtle)]">
            <span>v2.0 — Dynamic consensus-based dialogue</span>
            {session.status !== 'concluded' && <span>Cmd / Ctrl + Enter to submit</span>}
          </div>
          {session.status === 'concluded' && (
            <div className="mt-1 px-1 text-xs text-[var(--yui-sage)] font-medium">
              対話完了 — この議論は終了しました
            </div>
          )}
          {session.status === 'completed' && (
            <div className="mt-1 px-1 text-xs text-[var(--yui-warm-ink)] font-medium">
              対話完了 — 継続する場合は新しい議論になります
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default DynamicThreadView;