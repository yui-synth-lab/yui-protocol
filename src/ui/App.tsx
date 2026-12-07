import React, { useState, useEffect, useRef } from 'react';
import ThreadView from './ThreadView';
import DynamicThreadView from './DynamicThreadView';
import { Session, Agent } from '../types/index';
import * as api from './api/client';
import {
  ThemePreference,
  loadThemePreference,
  applyThemePreference,
  nextThemePreference
} from './theme';
import {
  BrowserRouter as Router,
  Routes,
  Route,
  useParams,
  useNavigate,
  useLocation
} from 'react-router-dom';
// @ts-ignore
import imgUrl from './images/YuiProtocol.png';

// Native <dialog> navigation drawer (Modern Web Guidance: navigation-drawer)
const Menu: React.FC<{
  sessions: Session[];
  currentSession: Session | null;
  onSelectSession: (session: Session) => void;
  onCreateSession: (title: string, agentIds: string[], language: 'ja' | 'en', version: '1.0' | '2.0') => void;
  availableAgents: Agent[];
  isOpen: boolean;
  onClose: () => void;
}> = ({ sessions, currentSession, onSelectSession, onCreateSession, availableAgents, isOpen, onClose }) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [activeTab, setActiveTab] = useState<'sessions' | 'agents'>('sessions');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newSessionTitle, setNewSessionTitle] = useState('');
  const [language, setLanguage] = useState<'ja' | 'en'>('ja');
  const [version, setVersion] = useState<'1.0' | '2.0'>('2.0');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen) {
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') {
          dialog.showModal();
        } else {
          dialog.setAttribute('open', '');
        }
      }
    } else if (dialog.open) {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    }
  }, [isOpen]);

  const handleCreateSession = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSessionTitle.trim()) return;
    onCreateSession(newSessionTitle, availableAgents.map(agent => agent.id), language, version);
    setNewSessionTitle('');
    setShowCreateForm(false);
  };

  if (!isOpen) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-label="Navigation menu"
      className="yui-drawer"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          onClose();
        }
      }}
    >
      <div className="p-5 h-full flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-medium tracking-wide text-[var(--yui-ink)]">Menu</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="p-2 text-[var(--yui-ink-muted)] hover:text-[var(--yui-ink)] hover:bg-[var(--yui-surface-subtle)] rounded-lg transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Tabs */}
        <div
          className="flex gap-1 mb-4 border-b border-[var(--yui-border)]"
          role="tablist"
          aria-label="Menu sections"
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End') {
              e.preventDefault();
              const nextTab =
                e.key === 'Home'
                  ? 'sessions'
                  : e.key === 'End'
                    ? 'agents'
                    : activeTab === 'sessions'
                      ? 'agents'
                      : 'sessions';
              setActiveTab(nextTab);
              const nextButton = document.getElementById(`menu-tab-${nextTab}`);
              nextButton?.focus();
            }
          }}
        >
          <button
            id="menu-tab-sessions"
            type="button"
            role="tab"
            aria-selected={activeTab === 'sessions'}
            aria-controls="menu-panel-sessions"
            tabIndex={activeTab === 'sessions' ? 0 : -1}
            onClick={() => setActiveTab('sessions')}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'sessions'
                ? 'border-[var(--yui-accent)] text-[var(--yui-accent-ink)]'
                : 'border-transparent text-[var(--yui-ink-muted)] hover:text-[var(--yui-ink)]'
            }`}
          >
            Sessions
          </button>
          <button
            id="menu-tab-agents"
            type="button"
            role="tab"
            aria-selected={activeTab === 'agents'}
            aria-controls="menu-panel-agents"
            tabIndex={activeTab === 'agents' ? 0 : -1}
            onClick={() => setActiveTab('agents')}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'agents'
                ? 'border-[var(--yui-accent)] text-[var(--yui-accent-ink)]'
                : 'border-transparent text-[var(--yui-ink-muted)] hover:text-[var(--yui-ink)]'
            }`}
          >
            Agents
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 min-h-0 overflow-y-auto pr-1">
          <div
            id="menu-panel-sessions"
            role="tabpanel"
            aria-labelledby="menu-tab-sessions"
            hidden={activeTab !== 'sessions'}
          >
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-medium text-[var(--yui-ink-muted)]">Sessions</h3>
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateForm(!showCreateForm);
                    if (showCreateForm) {
                      setNewSessionTitle('');
                    }
                  }}
                  className="text-xs font-medium px-3 py-1.5 rounded-full bg-[var(--yui-accent-soft)] text-[var(--yui-accent-ink)] hover:opacity-85 transition-opacity"
                >
                  {showCreateForm ? 'Cancel' : 'New'}
                </button>
              </div>

              {showCreateForm && (
                <form onSubmit={handleCreateSession} className="mb-4 p-3.5 rounded-2xl yui-surface-subtle border space-y-3">
                  <div>
                    <label htmlFor="drawer-session-title" className="block text-xs font-medium text-[var(--yui-ink-muted)] mb-1">
                      Session Title
                    </label>
                    <input
                      id="drawer-session-title"
                      type="text"
                      value={newSessionTitle}
                      onChange={(e) => setNewSessionTitle(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-[var(--yui-border-strong)] bg-[var(--yui-surface-elevated)] text-[var(--yui-ink)] rounded-xl"
                      placeholder="問いのタイトルを入力..."
                    />
                  </div>

                  <div>
                    <label htmlFor="drawer-session-lang" className="block text-xs font-medium text-[var(--yui-ink-muted)] mb-1">
                      Language
                    </label>
                    <select
                      id="drawer-session-lang"
                      value={language}
                      onChange={e => setLanguage(e.target.value as 'ja' | 'en')}
                      className="w-full px-3 py-2 text-sm border border-[var(--yui-border-strong)] bg-[var(--yui-surface-elevated)] text-[var(--yui-ink)] rounded-xl"
                    >
                      <option value="ja">日本語</option>
                      <option value="en">English</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="drawer-session-version" className="block text-xs font-medium text-[var(--yui-ink-muted)] mb-1">
                      Protocol Version
                    </label>
                    <select
                      id="drawer-session-version"
                      value={version}
                      onChange={e => setVersion(e.target.value as '1.0' | '2.0')}
                      className="w-full px-3 py-2 text-sm border border-[var(--yui-border-strong)] bg-[var(--yui-surface-elevated)] text-[var(--yui-ink)] rounded-xl"
                    >
                      <option value="1.0">v1.0 - Fixed 5-Stage Process</option>
                      <option value="2.0">v2.0 - Dynamic Consensus-Based Dialogue</option>
                    </select>
                  </div>

                  <button
                    type="submit"
                    disabled={!newSessionTitle.trim()}
                    className="w-full py-2 text-sm font-medium rounded-xl bg-[var(--yui-accent)] text-white hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed transition-opacity"
                  >
                    Create Session
                  </button>
                </form>
              )}

              <div className="space-y-1.5">
                {sessions.length === 0 ? (
                  <p className="text-xs text-[var(--yui-ink-subtle)] text-center py-6">No sessions yet.</p>
                ) : (
                  sessions.map((session) => {
                    const messageCount = session.messageCount !== undefined
                      ? session.messageCount
                      : (session.messages && Array.isArray(session.messages) ? session.messages.length : 0);
                    const agentCount = session.agentCount !== undefined
                      ? session.agentCount
                      : (session.agents && Array.isArray(session.agents) ? session.agents.length : 0);
                    const isSelected = currentSession?.id === session.id;

                    return (
                      <button
                        type="button"
                        key={session.id}
                        onClick={() => {
                          onSelectSession(session);
                          onClose();
                        }}
                        className={`w-full text-left p-3 transition-colors rounded-xl border ${
                          isSelected
                            ? 'bg-[var(--yui-accent-soft)] border-[var(--yui-border-strong)]'
                            : 'border-transparent hover:bg-[var(--yui-surface-subtle)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <h4 className="font-medium text-[var(--yui-ink)] text-sm truncate">{session.title}</h4>
                              <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                                session.version === '2.0'
                                  ? 'bg-[var(--yui-warm-soft)] text-[var(--yui-warm-ink)]'
                                  : 'bg-[var(--yui-accent-soft)] text-[var(--yui-accent-ink)]'
                              }`}>
                                v{session.version}
                              </span>
                            </div>
                            <p className="text-xs text-[var(--yui-ink-subtle)] mt-1">
                              {agentCount} agents • {messageCount} messages
                            </p>
                          </div>
                          <span className="text-[11px] text-[var(--yui-ink-subtle)] flex-shrink-0">
                            {new Date(session.updatedAt).toLocaleDateString()}
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
          </div>

          <div
            id="menu-panel-agents"
            role="tabpanel"
            aria-labelledby="menu-tab-agents"
            // biome-ignore lint/a11y/noNoninteractiveTabindex: WAI-ARIA APG requires focusable tabpanel when it has no interactive descendants
            tabIndex={0}
            hidden={activeTab !== 'agents'}
          >
              <h3 className="text-sm font-medium text-[var(--yui-ink-muted)] mb-3">Available Agents</h3>
              <div className="space-y-2.5">
                {availableAgents.map((agent) => {
                  const tint = agent.color || '#5B7DB1';
                  return (
                    <div
                      key={agent.id}
                      className="flex items-start p-3.5 rounded-2xl border border-[var(--yui-border)]"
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
                            <span className="text-xs font-normal text-[var(--yui-ink-subtle)]">（{agent.furigana}）</span>
                          )}
                        </div>
                        <div className="text-xs mt-1.5 leading-relaxed text-[var(--yui-ink-muted)]">
                          {agent.personality}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-4 pt-4 border-t border-[var(--yui-border)]">
                <h4 className="text-xs font-medium text-[var(--yui-ink-muted)] mb-2">Yui Protocol Agent Types</h4>
                <div className="text-xs text-[var(--yui-ink-subtle)] space-y-1">
                  <p><strong>Styles:</strong> Logical, Critical, Intuitive, Meta, Emotive, Analytical</p>
                  <p><strong>Priorities:</strong> Precision, Breadth, Depth, Balance</p>
                  <p><strong>Memory:</strong> Local, Session, Cross-Session</p>
                </div>
              </div>
          </div>
        </div>
      </div>
    </dialog>
  );
};

export function AppRoutes() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [availableAgents, setAvailableAgents] = useState<Agent[]>([]);
  const [showProcessInfo, setShowProcessInfo] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [protocolVersion, setProtocolVersion] = useState<'1.0' | '2.0'>('1.0');
  const [theme, setTheme] = useState<ThemePreference>(() => loadThemePreference());

  const handleCycleTheme = () => {
    const next = nextThemePreference(theme);
    setTheme(next);
    applyThemePreference(next);
  };

  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams();
  const sessionIdFromUrl = params.sessionId;

  // Get current session from URL
  const currentSession = sessionIdFromUrl 
    ? sessions.find(s => s.id === sessionIdFromUrl) || null
    : null;

  useEffect(() => {
    // Load available agents and sessions on component mount
    loadAvailableAgents();
    loadSessions();

    // Check screen size and set default visibility
    const checkScreenSize = () => {
      setShowProcessInfo(window.innerWidth >= 768); // md breakpoint
    };

    checkScreenSize();
    window.addEventListener('resize', checkScreenSize);

    return () => window.removeEventListener('resize', checkScreenSize);
  }, []);

  // Auto-switch protocol version when currentSession changes (e.g., on page reload)
  useEffect(() => {
    if (currentSession && currentSession.version) {
      console.log(`[App] Page reload - switching to session version: ${currentSession.version}`);
      setProtocolVersion(currentSession.version as '1.0' | '2.0');
    }
  }, [currentSession?.id, currentSession?.version]);

  const loadAvailableAgents = async () => {
    try {
      const agents = await api.fetchAgents();
      setAvailableAgents(agents);
    } catch (error) {
      console.error('Failed to load agents:', error);
    }
  };

  const loadSessions = async () => {
    try {
      const sessionsData = await api.fetchSessionSummaries();
      
      // Sort sessions by updatedAt in descending order only on initial load
      const sortedSessions = sessionsData.sort((a: any, b: any) => {
        const dateA = a.updatedAt instanceof Date ? a.updatedAt : new Date(a.updatedAt);
        const dateB = b.updatedAt instanceof Date ? b.updatedAt : new Date(b.updatedAt);
        return dateB.getTime() - dateA.getTime();
      });
      
      // Convert session summaries to Session objects with minimal data
      const sessionSummaries = sortedSessions.map((sessionData: any) => ({
        id: sessionData.id,
        title: sessionData.title,
        agents: [], // Will be loaded when session is selected
        messages: [], // Will be loaded when session is selected
        createdAt: new Date(sessionData.createdAt),
        updatedAt: new Date(sessionData.updatedAt),
        status: sessionData.status,
        currentStage: undefined,
        stageHistory: [],
        language: sessionData.language || 'en',
        version: sessionData.version || '1.0',
        messageCount: sessionData.messageCount || 0,
        agentCount: sessionData.agentCount || 0
      }));
      
      setSessions(sessionSummaries);

      // Auto-restore session from URL after loading sessions
      const sessionIdFromUrl = window.location.pathname.split('/').pop();
      if (sessionIdFromUrl && sessionIdFromUrl !== '' && sessionIdFromUrl.match(/^\d+$/)) {
        const sessionFromUrl = sessionSummaries.find((s: any) => s.id === sessionIdFromUrl);
        if (sessionFromUrl) {
          console.log(`[App] Restoring session from URL: ${sessionIdFromUrl}, version: ${sessionFromUrl.version}`);
          setProtocolVersion(sessionFromUrl.version as '1.0' | '2.0');

          // Load full session data immediately
          console.log(`[App] Loading full session data for: ${sessionIdFromUrl}`);
          selectSession(sessionFromUrl);
        }
      }
    } catch (error) {
      console.error('Failed to load sessions:', error);
    }
  };

  const createNewSession = async (title: string, selectedAgentIds: string[], language: string, version: '1.0' | '2.0') => {
    try {
      console.log('App: Creating session with:', { title, selectedAgentIds, language, version });
      
      const newSession = await api.createSession({ title, agentIds: selectedAgentIds, language, version });
      console.log('App: Received new session:', newSession);
      
      // Create the new session object
      const sessionToAdd = {
        id: newSession.id,
        title: newSession.title,
        agents: newSession.agents,
        createdAt: new Date(newSession.createdAt),
        messages: [],
        updatedAt: new Date(newSession.updatedAt),
        currentStage: undefined,
        stageHistory: [],
        status: 'active' as const,
        language: newSession.language || language || 'en',
        version: newSession.version || version || '1.0',
      };

      // Add new session to the beginning of the list (most recent first)
      setSessions(prev => [
        sessionToAdd,
        ...prev.map(s => ({ ...s, language: s.language || 'en', version: s.version || '1.0' }))
      ]);

      // Auto-select and switch to the new session
      console.log(`[App] Auto-selecting new session with version: ${sessionToAdd.version}`);
      setProtocolVersion(sessionToAdd.version as '1.0' | '2.0');
      setShowMenu(false);

      // Use selectSession to properly load full session data and navigate
      await selectSession(sessionToAdd);
    } catch (error) {
      console.error('Failed to create session:', error);
    }
  };

  const selectSession = async (session: Session) => {
    // Load full session data when selected
    try {
      const fullSessionData = await api.fetchSession(session.id);
      if (fullSessionData) {

        // Update the session in the list with full data
        setSessions(prev => prev.map(s => 
          s.id === session.id ? fullSessionData : s
        ));

        // Auto-switch protocol version based on session version
        if (fullSessionData.version) {
          console.log(`[App] Auto-switching protocol version from ${protocolVersion} to ${fullSessionData.version}`);
          setProtocolVersion(fullSessionData.version);
        } else {
          console.log('[App] No version found in session data, defaulting to 1.0');
          setProtocolVersion('1.0');
        }
      }
    } catch (error) {
      console.error('Failed to load session details:', error);
    }
    
    navigate(`/session/${session.id}`);
  };

  // Callback to handle session updates from ThreadView
  const handleSessionUpdate = async (updatedSession: Session) => {
    console.log(`[App] Handling session update for ${updatedSession.id} with ${updatedSession.messages?.length || 0} messages`);
    
    // Update sessions list without unnecessary sorting
    setSessions(prev => {
      const sessionIndex = prev.findIndex(s => s.id === updatedSession.id);
      if (sessionIndex === -1) {
        // Session not found, add it (shouldn't happen but just in case)
        console.log(`[App] Session not found, adding new session: ${updatedSession.id}`);
        return [...prev, updatedSession];
      }
      
      // Create a completely new sessions array to prevent reference issues
      const newSessions = prev.map((session, index) => {
        if (index === sessionIndex) {
          // Create a new session object with updated fields
          const updatedSessionData: Session = {
            id: session.id,
            title: session.title,
            agents: session.agents,
            createdAt: session.createdAt,
            language: session.language,
            version: session.version || '1.0',
            // Always update messages to ensure count is current
            messages: updatedSession.messages || session.messages,
            updatedAt: updatedSession.updatedAt || session.updatedAt,
            currentStage: updatedSession.currentStage !== undefined ? updatedSession.currentStage : session.currentStage,
            stageHistory: updatedSession.stageHistory || session.stageHistory,
            status: updatedSession.status || session.status
          };
          
          console.log(`[App] Updated session ${session.id}: ${session.messages?.length || 0} -> ${updatedSessionData.messages?.length || 0} messages`);
          return updatedSessionData;
        }
        // Return unchanged session
        return session;
      });
      
      return newSessions;
    });
  };

  const themeLabel = theme === 'system' ? 'System' : theme === 'light' ? 'Light' : 'Dark';

  return (
    <div className="h-dvh overflow-hidden">
      <div className="h-full flex flex-col">
        <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-4 h-full flex flex-col">
          <header className="flex-shrink-0 mb-3">
            <div className="flex items-center justify-between gap-3 mb-2">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={imgUrl}
                  alt="Yui Protocol"
                  className="w-9 h-9 rounded-full object-cover border border-[var(--yui-border)] flex-shrink-0"
                />
                <div className="min-w-0">
                  <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--yui-ink)] leading-tight">
                    Yui Protocol
                  </h1>
                  <p className="text-xs text-[var(--yui-ink-subtle)] truncate">
                    Multi-AI Collaborative Reasoning through Structured Dialogue
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-shrink-0">
                {/* Current Session Version Pill */}
                {currentSession && (
                  <div className="hidden sm:flex items-center gap-2 yui-surface border rounded-full px-3 py-1">
                    <span className="text-[11px] text-[var(--yui-ink-subtle)]">Current Session</span>
                    <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                      currentSession.version === '2.0'
                        ? 'bg-[var(--yui-warm-soft)] text-[var(--yui-warm-ink)]'
                        : 'bg-[var(--yui-accent-soft)] text-[var(--yui-accent-ink)]'
                    }`}>
                      v{currentSession.version || '1.0'}
                    </span>
                  </div>
                )}

                {/* Theme toggle (System / Light / Dark) — Modern Web Guidance: dark-mode-toggle */}
                <button
                  type="button"
                  onClick={handleCycleTheme}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-full yui-surface border text-[var(--yui-ink-muted)] hover:text-[var(--yui-ink)] transition-colors"
                  title={`Theme: ${themeLabel} (click to switch)`}
                  aria-label={`Color theme: ${themeLabel}`}
                >
                  {theme === 'light' ? (
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M12 3v2m0 14v2m9-9h-2M5 12H3m15.364 6.364-1.414-1.414M7.05 7.05 5.636 5.636m12.728 0-1.414 1.414M7.05 16.95l-1.414 1.414M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z" />
                    </svg>
                  ) : theme === 'dark' ? (
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79Z" />
                    </svg>
                  ) : (
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M12 3a9 9 0 1 0 0 18V3Z" />
                    </svg>
                  )}
                  <span className="hidden sm:inline">{themeLabel}</span>
                </button>

                {/* Menu toggle button */}
                <button
                  type="button"
                  onClick={() => setShowMenu(!showMenu)}
                  className="p-2 text-[var(--yui-ink-muted)] hover:text-[var(--yui-ink)] yui-surface border rounded-full transition-colors"
                  title="Open menu"
                  aria-label="Open menu"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M4 7h16M4 12h16M4 17h16" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Collapsible Process Info */}
            {protocolVersion === '1.0' ? (
              <div className="yui-surface border rounded-2xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowProcessInfo(!showProcessInfo)}
                  className="w-full px-3.5 py-2 text-left flex items-center justify-between hover:bg-[var(--yui-surface-subtle)] transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--yui-accent)]" />
                    <h3 className="text-xs font-medium text-[var(--yui-ink-muted)]">5-Stage Dialectic Process</h3>
                    <span className="hidden sm:inline text-[11px] text-[var(--yui-ink-subtle)]">Fixed 5-Stage Process</span>
                  </div>
                  <svg
                    className={`w-4 h-4 text-[var(--yui-ink-subtle)] transition-transform ${showProcessInfo ? 'rotate-180' : ''}`}
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>

                {showProcessInfo && (
                  <div className="px-3 pb-3 pt-1">
                    <div className="grid grid-cols-1 md:grid-cols-5 gap-2 text-xs">
                      <div className="p-2.5 rounded-xl bg-[var(--yui-accent-soft)] text-[var(--yui-ink)]">
                        <strong className="font-medium">1. Individual Thought</strong><br/>
                        <span className="text-[11px] text-[var(--yui-ink-muted)]">Agents think independently</span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[var(--yui-sage-soft)] text-[var(--yui-ink)]">
                        <strong className="font-medium">2. Mutual Reflection</strong><br/>
                        <span className="text-[11px] text-[var(--yui-ink-muted)]">Agents read and react to others</span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[var(--yui-warm-soft)] text-[var(--yui-ink)]">
                        <strong className="font-medium">3. Conflict Resolution</strong><br/>
                        <span className="text-[11px] text-[var(--yui-ink-muted)]">Highlight divergence and debate</span>
                      </div>
                      <div className="p-2.5 rounded-xl yui-surface-subtle border text-[var(--yui-ink)]">
                        <strong className="font-medium">4. Synthesis Attempt</strong><br/>
                        <span className="text-[11px] text-[var(--yui-ink-muted)]">Try to unify perspectives</span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[var(--yui-accent-soft)] text-[var(--yui-ink)]">
                        <strong className="font-medium">5. Output Generation</strong><br/>
                        <span className="text-[11px] text-[var(--yui-ink-muted)]">Final response with reasoning traces</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="yui-surface border rounded-2xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowProcessInfo(!showProcessInfo)}
                  className="w-full px-3.5 py-2 text-left flex items-center justify-between hover:bg-[var(--yui-surface-subtle)] transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--yui-warm)]" />
                    <h3 className="text-xs font-medium text-[var(--yui-ink-muted)]">Dynamic Consensus-Based Dialogue</h3>
                  </div>
                  <svg
                    className={`w-4 h-4 text-[var(--yui-ink-subtle)] transition-transform ${showProcessInfo ? 'rotate-180' : ''}`}
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>

                {showProcessInfo && (
                  <div className="px-3 pb-3 pt-1">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
                      <div className="p-2.5 rounded-xl bg-[var(--yui-accent-soft)] text-[var(--yui-ink)]">
                        <strong className="font-medium">Memory Hierarchy</strong><br/>
                        <span className="text-[11px] text-[var(--yui-ink-muted)]">Recent (full) → Summary (compressed) → Essence</span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[var(--yui-sage-soft)] text-[var(--yui-ink)]">
                        <strong className="font-medium">Consensus Tracking</strong><br/>
                        <span className="text-[11px] text-[var(--yui-ink-muted)]">Satisfaction levels, additional points, readiness</span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[var(--yui-warm-soft)] text-[var(--yui-ink)]">
                        <strong className="font-medium">Facilitator Actions</strong><br/>
                        <span className="text-[11px] text-[var(--yui-ink-muted)]">Deep dive, clarification, perspective shift, summarize</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </header>

          {/* Main Content */}
          <main className="flex-1 min-h-0 flex flex-col yui-card rounded-3xl overflow-hidden">
            <div className="flex-1 min-h-0 overflow-y-auto">
              {currentSession ? (
                (() => {
                  console.log(`[App] Rendering with protocolVersion: ${protocolVersion}, session.version: ${currentSession.version}`);
                  return protocolVersion === '1.0' ? (
                    <ThreadView session={currentSession} availableAgents={availableAgents} onSessionUpdate={handleSessionUpdate} />
                  ) : (
                    <DynamicThreadView session={currentSession} availableAgents={availableAgents} onSessionUpdate={handleSessionUpdate} />
                  );
                })()
              ) : (
                <div className="p-8 sm:p-12 text-center h-full flex flex-col items-center justify-center max-w-lg mx-auto">
                  <div className="w-12 h-12 rounded-full bg-[var(--yui-accent-soft)] text-[var(--yui-accent-ink)] flex items-center justify-center mb-5">
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                    </svg>
                  </div>
                  <h3 className="text-lg font-medium tracking-wide text-[var(--yui-ink)] mb-2">
                    No Session Selected
                  </h3>
                  <p className="text-[var(--yui-ink-muted)] mb-5 text-sm leading-relaxed">
                    Create a new session or select an existing one to start the Yui Protocol dialogue process.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowMenu(true)}
                    className="mb-6 px-5 py-2 text-xs font-medium rounded-full bg-[var(--yui-accent-soft)] text-[var(--yui-accent-ink)] border border-[var(--yui-border-strong)] hover:opacity-85 transition-opacity"
                  >
                    Open Sessions
                  </button>
                  <div className="text-xs text-[var(--yui-ink-subtle)] leading-relaxed">
                    <p><strong>Yui</strong> means to bind, to entangle. This protocol simulates conceptual binding through reasoning.</p>
                  </div>
                </div>
              )}
            </div>
          </main>
        </div>
      </div>

      {/* Menu Drawer Component */}
      <Menu
        sessions={sessions}
        currentSession={currentSession}
        onSelectSession={selectSession}
        onCreateSession={createNewSession}
        availableAgents={availableAgents}
        isOpen={showMenu}
        onClose={() => setShowMenu(false)}
      />
    </div>
  );
}

export default function App() {
  return (
    <Router>
      <Routes>
        <Route path="/session/:sessionId" element={<AppRoutes />} />
        <Route path="/" element={<AppRoutes />} />
      </Routes>
    </Router>
  );
} 