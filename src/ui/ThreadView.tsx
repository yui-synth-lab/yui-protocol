import React, { useState, useEffect, useRef } from 'react';
import { Session, Message, DialogueStage, Language, Agent } from '../types/index.js';
import MessagesView from './MessagesView.js';
import StageIndicator from './StageIndicator.js';
import { Socket } from 'socket.io-client';
import * as api from './api/client';
import { createSessionSocket } from './api/socket';

interface ThreadViewProps {
  session: Session;
  availableAgents: Agent[];
  onSessionUpdate: (session: Session) => void;
  testOverrides?: {
    isCreatingSession?: boolean;
    realtimeSessionId?: string;
  };
}

const ThreadView: React.FC<ThreadViewProps> = ({ session, availableAgents, onSessionUpdate, testOverrides }) => {
  const [userPrompt, setUserPrompt] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [messages, setMessages] = useState<Message[]>(session.messages);
  const [currentStage, setCurrentStage] = useState<DialogueStage | null>(null);
  const [language, setLanguage] = useState<Language>(session.language || 'en');
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [showContinueButton, setShowContinueButton] = useState(false);
  const [shouldAutoScroll, setShouldAutoScroll] = useState(true);
  const [showAgentsOnly, setShowAgentsOnly] = useState(false);
  // Track if we are waiting to auto-start a new sequence
  const [pendingAutoStartPrompt, setPendingAutoStartPrompt] = useState<string | null>(null);
  // Track if we have already loaded session data to prevent infinite loops
  const [hasLoadedSessionData, setHasLoadedSessionData] = useState(false);

  // Refs
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // テスト用オーバーライド
  const isCreatingSession = testOverrides?.isCreatingSession ?? false;
  const realtimeSessionId = testOverrides?.realtimeSessionId ?? session.id;

  // Initialize WebSocket connection
  useEffect(() => {
    const newSocket = createSessionSocket();

    newSocket.on('connect', () => {
      console.log('[WebSocket] Connected to server');
      setIsConnected(true);
      
      // Join the session room
      newSocket.emit('join-session', session.id);
    });

    newSocket.on('disconnect', () => {
      console.log('[WebSocket] Disconnected from server');
      setIsConnected(false);
    });

    newSocket.on('stage-start', (data: { sessionId: string; stage: string; timestamp: string }) => {
      console.log(`[WebSocket] Stage started: ${data.stage}`);
      setCurrentStage(data.stage as DialogueStage);
    });

    newSocket.on('stage-progress', (data: { sessionId: string; stage: string; message: Message; timestamp: string }) => {
      console.log(`[WebSocket] Stage progress: ${data.stage}`, data.message);
      setMessages(prev => [...prev, data.message]);
    });

    newSocket.on('stage-complete', (data: { sessionId: string; stage: string; result: any; timestamp: string }) => {
      console.log(`[WebSocket] Stage completed: ${data.stage}`, data.result);
      setCurrentStage(data.stage as DialogueStage);
      reloadSessionData();
    });

    newSocket.on('stage-error', (data: { sessionId: string; stage: string; error: string; timestamp: string }) => {
      console.error(`[WebSocket] Stage error: ${data.stage}`, data.error);
      setIsProcessing(false);
    });

    newSocket.on('session-complete', (data: { sessionId: string; timestamp: string }) => {
      console.log(`[WebSocket] Session completed: ${data.sessionId}`);
      setIsProcessing(false);
      setCurrentStage(null);
      reloadSessionData();
    });

    newSocket.on('session-error', (data: { sessionId: string; error: string }) => {
      console.error(`[WebSocket] Session error: ${data.sessionId}`, data.error);
      setIsProcessing(false);
    });

    setSocket(newSocket);

    return () => {
      newSocket.disconnect();
    };
  }, [session.id]);

  // Update messages when session changes
  useEffect(() => {
    console.log(`[UI] Session change effect triggered - session.id: ${session.id}`);
    
    // Check if session has full data (agents and messages)
    const hasFullData = session.agents && session.agents.length > 0 && session.messages;
    
    // Only load session data if we haven't loaded it yet and the session is missing data
    if (!hasFullData && !hasLoadedSessionData) {
      console.log(`[UI] Session ${session.id} missing full data, loading details...`);
      setHasLoadedSessionData(true);
      reloadSessionData();
    } else if (hasFullData) {
      // Reset the flag when we have full data
      setHasLoadedSessionData(false);
    }
    
    console.log(`[UI] Session sequenceNumber: ${session.sequenceNumber}`);
    console.log(`[UI] Session messages count: ${session.messages.length}`);
    
    setMessages(session.messages);
    setCurrentStage(session.currentStage || null);
    setLanguage(session.language || 'en');

    setIsProcessing(false);
    setUserPrompt('');

    console.log(`[UI] Session change reset completed for new session`);
  }, [session.id, session.agents, session.currentStage, session.language]);

  // Reset the loaded flag when session ID changes
  useEffect(() => {
    setHasLoadedSessionData(false);
  }, [session.id]);

  // Check if all stages are completed
  useEffect(() => {
    const completedStages = session.stageHistory?.filter(h => h.endTime) || [];
    const hasProgress = completedStages.length > 0 || (session.messages && session.messages.length > 1);
    const isCompleted = session?.status === 'completed' || completedStages.length >= 8;
    setShowContinueButton(hasProgress && !isCompleted);
  }, [session.messages, session.stageHistory, session.status]);

  // Auto-resize textarea: prefer native CSS field-sizing: content (Modern Web Guidance)
  useEffect(() => {
    if (typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('field-sizing', 'content')) {
      return;
    }
    if (textareaRef.current) {
      const textarea = textareaRef.current;
      textarea.style.height = 'auto';
      const newHeight = Math.min(textarea.scrollHeight, 120);
      textarea.style.height = `${newHeight}px`;
    }
  }, [userPrompt]);

  const resetTextareaHeight = () => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const notifySessionUpdate = (updatedSession: Session) => {
    onSessionUpdate(updatedSession);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userPrompt.trim() || isProcessing || !socket || !isConnected) return;

    const promptToSend = userPrompt.trim();
    setUserPrompt('');
    setIsProcessing(true);
    setShouldAutoScroll(true);

    const userMessage: Message = {
      id: `user-${Date.now()}`,
      agentId: 'user',
      content: promptToSend,
      timestamp: new Date(),
      role: 'user'
    };

    if (session.status !== 'completed') {
      setMessages(prev => [...prev, userMessage]);
    }

    try {
      if (session.status === 'completed') {
        if (await api.startNewSequence(session.id, promptToSend)) {
          // セッション情報をリロードし、emitはuseEffectで新しいsession.idで行う
          setPendingAutoStartPrompt(promptToSend);
          await reloadSessionData();
        } else {
          throw new Error('Failed to start new sequence');
        }
        return;
      }
      socket.emit('start-session-execution', {
        sessionId: session.id,
        userPrompt: promptToSend
      });
      console.log(`[UI] Started session execution for session: ${session.id}`);
    } catch (error) {
      console.error('Error starting session execution:', error);
      setIsProcessing(false);
    } finally {
      resetTextareaHeight();
    }
  };

  // Effect: when pendingAutoStartPrompt is set and session.sequenceNumber has changed, emit start-session-execution
  useEffect(() => {
    if (pendingAutoStartPrompt && socket && isConnected) {
      // 新しいシーケンスが始まった直後はsession.statusがactive、sequenceNumberが増えている
      socket.emit('start-session-execution', {
        sessionId: session.id,
        userPrompt: pendingAutoStartPrompt
      });
      console.log(`[UI] Auto-started session execution for new sequence: ${session.id}`);
      setPendingAutoStartPrompt(null);
    }
  }, [session.id, session.sequenceNumber, pendingAutoStartPrompt, socket, isConnected]);

  const handleSendPrompt = async (prompt: string) => {
    if (!prompt.trim() || isProcessing || !socket || !isConnected) return;
    setUserPrompt('');
    setIsProcessing(true);
    setShouldAutoScroll(true);

    const userMessage: Message = {
      id: `user-${Date.now()}`,
      agentId: 'user',
      content: prompt,
      timestamp: new Date(),
      role: 'user'
    };

    if (session.status !== 'completed') {
      setMessages(prev => [...prev, userMessage]);
    }

    try {
      if (session.status === 'completed') {
        if (await api.startNewSequence(session.id, prompt)) {
          setPendingAutoStartPrompt(prompt);
          await reloadSessionData();
        } else {
          throw new Error('Failed to start new sequence');
        }
        return;
      }
      socket.emit('start-session-execution', {
        sessionId: session.id,
        userPrompt: prompt
      });
      console.log(`[UI] Started session execution for session: ${session.id}`);
    } catch (error) {
      console.error('Error starting session execution:', error);
      setIsProcessing(false);
    } finally {
      resetTextareaHeight();
    }
  };

  const reloadSessionData = async () => {
    try {
      console.log(`[UI] Reloading session data for: ${session.id}`);

      const sessionData = await api.fetchSession(session.id);
      if (sessionData) {
        notifySessionUpdate(sessionData);
        // Reset the flag after successfully loading session data
        setHasLoadedSessionData(false);
      }
    } catch (error) {
      console.error(`[UI] Error reloading session data:`, error);
      // Reset the flag on error as well
      setHasLoadedSessionData(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      // IME-safe enter-to-submit (Modern Web Guidance: ime-safe-enter-submit)
      if (e.nativeEvent.isComposing || e.keyCode === 229) {
        return;
      }
      handleSubmit(e);
    }
  };

  const stages: DialogueStage[] = [
    'individual-thought',
    'mutual-reflection',
    'mutual-reflection-summary',
    'conflict-resolution',
    'conflict-resolution-summary',
    'synthesis-attempt',
    'synthesis-attempt-summary',
    'output-generation',
    'finalize'
  ];

  return (
    <div className="flex flex-col h-full">
      {/* Header - Fixed at top */}
      <div className="flex-shrink-0 border-b border-[var(--yui-border)] px-5 py-3.5 yui-surface">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold tracking-tight text-[var(--yui-ink)] truncate">{session.title}</h1>
            <p className="text-xs text-[var(--yui-ink-subtle)] truncate mt-0.5">
              {session.agents.map(agent => agent.name).join(', ')}
            </p>
          </div>
          <div className="flex items-center gap-3 flex-shrink-0">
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
            <div className="flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full ${isConnected ? 'bg-[var(--yui-sage)]' : 'bg-[var(--yui-danger)]'}`} />
              <span className="text-xs text-[var(--yui-ink-muted)]">
                {isConnected ? 'Connected' : 'Disconnected'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Stage Indicator - Fixed below header */}
      <div className="flex-shrink-0 border-b border-[var(--yui-border)] px-5 py-3 yui-surface-subtle">
        <StageIndicator
          currentStage={currentStage}
          complete={session.status === 'completed'}
        />
      </div>

      {/* Messages - Scrollable area */}
      <div className="flex-1 min-h-0 overflow-hidden">
        <MessagesView
          session={session}
          availableAgents={availableAgents}
          messages={messages}
          currentStage={currentStage}
          shouldAutoScroll={shouldAutoScroll}
          onScroll={setShouldAutoScroll}
          protocolVersion="1.0"
          showAgentsOnly={showAgentsOnly}
        />
      </div>

      {/* Input Area - Soft dock at bottom */}
      <div className="flex-shrink-0 border-t border-[var(--yui-border)] px-4 py-3 yui-surface">
        <div className="max-w-3xl mx-auto">
          <form onSubmit={handleSubmit} className="flex items-end gap-2.5 yui-card rounded-2xl p-2">
            <label htmlFor="v1-prompt-input" className="sr-only">
              Dialogue prompt
            </label>
            <textarea
              id="v1-prompt-input"
              ref={textareaRef}
              value={userPrompt}
              onChange={(e) => setUserPrompt(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Enter your prompt... (Enter to send, Shift+Enter for new line)"
              className="yui-auto-textarea flex-1 bg-transparent px-3 py-2 text-sm text-[var(--yui-ink)] placeholder:text-[var(--yui-ink-subtle)] border-0 focus:outline-none"
              rows={1}
              disabled={isProcessing || !isConnected}
            />
            <button
              type="submit"
              disabled={!userPrompt.trim() || isProcessing || !isConnected}
              className="px-4 py-2 text-sm font-medium bg-[var(--yui-accent)] text-white rounded-xl hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity"
            >
              {isProcessing ? 'Processing...' : 'Send'}
            </button>
          </form>

          {showContinueButton && (
            <div className="mt-2">
              <button
                type="button"
                onClick={() => handleSendPrompt('Continue from previous session')}
                disabled={isProcessing || !isConnected}
                className="px-4 py-1.5 text-xs font-medium bg-[var(--yui-sage-soft)] text-[var(--yui-ink)] border border-[var(--yui-border-strong)] rounded-full hover:opacity-85 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity"
              >
                Continue Session
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ThreadView;